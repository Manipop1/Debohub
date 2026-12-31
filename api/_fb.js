// ደቦ ሀብ — የሰርቨር Firebase (Service Account)፣ የስልክ ኖቲፊኬሽን (Web Push) እና ቴሌግራም
// Env፦ FIREBASE_SA (የService Account JSON)፣ TG_TOKEN (የኦነር ቦት)
// የስልክ ኖቲፊኬሽን ቁልፎች (VAPID) በራሳቸው ተፈጥረው በ Firebase secrets/vapid ውስጥ ይቀመጣሉ — ምንም env አያስፈልግም
const crypto = require("crypto");
const L = require("./_lib");

const SITE = "https://debohub.com";
const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

/* ---------- Firebase በService Account ---------- */
let TOK = null;
function sa() {
  let s = {};
  try { s = JSON.parse(process.env.FIREBASE_SA || "{}"); } catch (e) { s = {}; }
  if (s.private_key) s.private_key = s.private_key.replace(/\\n/g, "\n");
  return s;
}
const hasSA = () => { const s = sa(); return !!(s.client_email && s.private_key); };
async function token() {
  if (TOK && TOK.exp > Date.now() + 60e3) return TOK.t;
  const s = sa();
  if (!s.client_email || !s.private_key) throw new Error("FIREBASE_SA missing");
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64u(JSON.stringify({ iss: s.client_email, scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = b64u(crypto.sign("RSA-SHA256", Buffer.from(head + "." + claim), s.private_key));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + head + "." + claim + "." + sig });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error("FIREBASE_SA: " + (j.error_description || j.error || r.status));
  TOK = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return TOK.t;
}
// Firebase custom token (ለደንበኛ የቴሌግራም ማረጋገጫ ክፍለ-ጊዜ) — claims በ Firebase Rules ውስጥ auth.token.* ሆነው ይነበባሉ
function customToken(uid, claims) {
  const s = sa();
  if (!s.client_email || !s.private_key) throw new Error("FIREBASE_SA missing");
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({ iss: s.client_email, sub: s.client_email, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: now, exp: now + 3600, uid, claims: claims || {} }));
  return head + "." + body + "." + b64u(crypto.sign("RSA-SHA256", Buffer.from(head + "." + body), s.private_key));
}
// Firebase Auth (አድሚን)፦ የደንበኛን ኢሜል «የተረጋገጠ» ማድረግ
async function setEmailVerified(uid) {
  const pid = sa().project_id; if (!pid) throw new Error("project_id missing");
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${pid}/accounts:update`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + await token() }, body: JSON.stringify({ localId: uid, emailVerified: true }) });
  if (!r.ok) throw new Error("auth " + r.status);
  return true;
}
// ሁሉንም መሳሪያዎች ከመለያው ያስወጣል (refresh token ዎችን ይሰርዛል)
async function revokeSessions(uid) {
  const t = await token(), p = sa().project_id;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${p}/accounts:update`, { method: "POST", headers: { authorization: "Bearer " + t, "content-type": "application/json" }, body: JSON.stringify({ localId: uid, validSince: String(Math.floor(Date.now() / 1000)) }) });
  if (!r.ok) throw new Error("revoke " + r.status);
  return true;
}
async function db(method, path, body, qs, headers) {
  const u = `${L.FB_URL}/${path}.json?access_token=${await token()}${qs ? "&" + qs : ""}`;
  const r = await fetch(u, { method, headers: Object.assign({ "content-type": "application/json" }, headers || {}), body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) { const e = new Error("db " + method + " " + path + " " + r.status); e.status = r.status; throw e; }
  return r.json();
}
// አንዴ ብቻ የሚጻፍ (ሌላ ሰው ቀድሞ ከጻፈው አይጽፍም) — ድርብ ክሬዲት እንዳይኖር
async function claimOnce(path, val) {
  const r = await fetch(`${L.FB_URL}/${path}.json?access_token=${await token()}`, { method: "PUT", headers: { "content-type": "application/json", "if-match": "null_etag" }, body: JSON.stringify(val) });
  return r.ok;
}

/* ---------- ሚናዎች ---------- */
async function staffOf(uid) {
  if ((await db("GET", "admins/" + uid).catch(() => null)) === true) return "owner";
  const s = await db("GET", "staff/" + uid).catch(() => null);
  return s && s.active !== false && s.role ? s.role : "";
}
async function ownerUids() {
  const a = (await db("GET", "admins").catch(() => null)) || {};
  const st = (await db("GET", "staff").catch(() => null)) || {};
  const out = Object.keys(a).filter(k => a[k] === true);
  for (const [u, s] of Object.entries(st)) if (s && s.active !== false && (s.role === "owner" || s.role === "host")) out.push(u);
  return [...new Set(out)];
}

/* ---------- VAPID (በራሱ ይፈጠራል) ---------- */
let VK = null;
async function vapid() {
  if (VK) return VK;
  let v = await db("GET", "secrets/vapid").catch(() => null);
  if (!v || !v.pub || !v.jwk) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const jwk = privateKey.export({ format: "jwk" });
    const pj = publicKey.export({ format: "jwk" });
    const pub = b64u(Buffer.concat([Buffer.from([4]), unb64u(pj.x), unb64u(pj.y)]));
    const nv = { pub, jwk, ts: Date.now() };
    if (await claimOnce("secrets/vapid", nv)) v = nv; else v = await db("GET", "secrets/vapid");
  }
  VK = v; return v;
}
function vapidAuth(endpoint, v) {
  const key = crypto.createPrivateKey({ key: v.jwk, format: "jwk" });
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claim = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:support@debohub.com" }));
  const sig = b64u(crypto.sign("sha256", Buffer.from(head + "." + claim), { key, dsaEncoding: "ieee-p1363" }));
  return `vapid t=${head}.${claim}.${sig}, k=${v.pub}`;
}
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
function encrypt(sub, payload) {
  const uaPub = unb64u(sub.p256dh), authSecret = unb64u(sub.auth);
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const asPub = ecdh.getPublicKey(), shared = ecdh.computeSecret(uaPub);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub, Buffer.from([1])]));
  const salt = crypto.randomBytes(16), prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
}
async function pushOne(sub, msg) {
  try {
    const v = await vapid();
    const r = await fetch(sub.endpoint, { method: "POST", headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high", Authorization: vapidAuth(sub.endpoint, v) }, body: encrypt(sub, JSON.stringify(msg)) });
    if (r.status === 404 || r.status === 410) return -1;
    if (!r.ok) console.error("push:", r.status, (await r.text()).slice(0, 150));
    return r.ok ? 1 : 0;
  } catch (e) { console.error("push failed:", e.message); return 0; }
}
// ለአንድ ተጠቃሚ በሁሉም ስልኮቹ ኖቲፊኬሽን
async function pushTo(uid, title, body, url, enTitle, enBody) {
  if (!uid || !/^[\w-]{6,64}$/.test(uid)) return 0;
  const subs = (await db("GET", "push/" + uid).catch(() => null)) || {};
  let n = 0;
  for (const [k, s] of Object.entries(subs)) {
    if (!s || !s.endpoint) continue;
    const en = s.lang === "en" && (enTitle || enBody);
    const ok = await pushOne(s, { title: String(en ? (enTitle || title) : title).slice(0, 80), body: String(en ? (enBody || body) : (body || "")).slice(0, 240), url: url || SITE + "/" });
    if (ok === -1) await db("DELETE", `push/${uid}/${k}`).catch(() => {}); else n += ok;
  }
  return n;
}
async function pushOwners(title, body, url, enTitle, enBody) {
  let n = 0;
  for (const u of await ownerUids()) n += await pushTo(u, title, body, url || SITE + "/owner", enTitle, enBody);
  return n;
}

/* ---------- ቴሌግራም ወደ ኦነር ---------- */
async function tgTargets() {
  const set = new Set(L.chatsOf(process.env.TG_CHAT));
  try {
    const r = await fetch(`${L.FB_URL}/settings/tgChats.json`);
    const c = r.ok ? (await r.json()) || {} : {};
    for (const id of Object.keys(c)) { const x = c[id]; if (x && /^-?\d{4,20}$/.test(id) && (x.role || "owner") === "owner") set.add(id); }
  } catch (e) {}
  return [...set];
}
async function tgOwner(text) {
  const tk = (process.env.TG_TOKEN || "").trim(); if (!tk) return 0;
  let n = 0;
  for (const chat of await tgTargets()) if (await L.tgCall(tk, "sendMessage", { chat_id: chat, text: String(text).slice(0, 3900), disable_web_page_preview: true })) n++;
  return n;
}
async function tgOwnerFile(name, content, caption) {
  const tk = (process.env.TG_TOKEN || "").trim(); if (!tk) return 0;
  let n = 0;
  for (const chat of await tgTargets()) {
    try {
      const fd = new FormData();
      fd.append("chat_id", chat); fd.append("caption", String(caption || "").slice(0, 1000));
      fd.append("document", new Blob([content], { type: "application/json" }), name);
      const r = await fetch(`https://api.telegram.org/bot${tk}/sendDocument`, { method: "POST", body: fd });
      if ((await r.json().catch(() => ({}))).ok) n++;
    } catch (e) {}
  }
  return n;
}

module.exports = { SITE, hasSA, token, customToken, setEmailVerified, revokeSessions, db, claimOnce, staffOf, ownerUids, vapid, pushTo, pushOwners, tgOwner, tgOwnerFile };
