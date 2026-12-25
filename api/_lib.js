// ደቦ ሀብ — የሰርቨር የጋራ ተግባራት። ሚስጥሮች በ Vercel Environment Variables ውስጥ ብቻ ናቸው።
const FB_KEY = process.env.FB_KEY || "AIzaSyC2aRYreA3BSwnyGNeeSabTdTDgDO8CMdE"; // የFirebase ዌብ ቁልፍ (ይፋ ቢሆን ችግር የለውም)
const FB_URL = process.env.FB_URL || "https://debo-p2p-default-rtdb.firebaseio.com";
const hits = new Map();

function body(req) {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b || {};
}
function bearer(req) {
  const h = req.headers.authorization || req.headers.Authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
// ቶከኑ እውነተኛ የገባ ተጠቃሚ መሆኑን በFirebase ያረጋግጣል
async function verifyUser(idToken) {
  if (!idToken) return null;
  try {
    const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FB_KEY, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken })
    });
    const j = await r.json();
    return (j.users && j.users[0]) || null;
  } catch (e) { return null; }
}
async function isAdmin(uid, idToken) {
  try {
    const r = await fetch(`${FB_URL}/admins/${encodeURIComponent(uid)}.json?auth=${idToken}`);
    if (!r.ok) return false;
    return (await r.json()) === true;
  } catch (e) { return false; }
}
async function dbGet(path, idToken) {
  const r = await fetch(`${FB_URL}/${path}.json?auth=${idToken}`);
  if (!r.ok) return null;
  return r.json();
}
// ቀላል ገደብ፦ በ ms ውስጥ ከ max በላይ አይፈቀድም
function limited(key, max, ms) {
  const now = Date.now(), arr = (hits.get(key) || []).filter(t => now - t < ms);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
function ip(req) {
  return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";
}
async function tgCall(token, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
  });
  const d = await r.json().catch(() => ({}));
  return !!d.ok;
}
async function tgPhoto(token, chat, dataUrl, caption) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return false;
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 8 * 1024 * 1024) return false;
  const fd = new FormData();
  fd.append("chat_id", chat);
  fd.append("caption", String(caption || "").slice(0, 1000));
  fd.append("photo", new Blob([buf], { type: m[1] }), "receipt." + (m[1].split("/")[1] || "jpg").replace("jpeg", "jpg"));
  const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: fd });
  const d = await r.json().catch(() => ({}));
  return !!d.ok;
}
const chatsOf = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);

module.exports = { FB_URL, body, bearer, verifyUser, isAdmin, dbGet, limited, ip, tgCall, tgPhoto, chatsOf };
