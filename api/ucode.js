// ደቦ ሀብ — የደንበኞች ቴሌግራም፦ ማገናኘት፣ የማረጋገጫ ኮድ፣ የመግቢያ ጥበቃ እና የማሳወቂያ ሳጥን (በሰርቨር)
// የደንበኞቹ ቦት ቶከን Owner Panel → «የተጠቃሚዎች Telegram Bot» ላይ የተቀመጠው ነው (secrets/tgUser)
//  POST {act:'link'}                 → ቦቱ ላይ /start ያሉትን ወዲያው ያገናኛል (Owner Panel ክፍት ባይሆንም)
//  POST {act:'status'}               → {linked, verified, lock}
//  POST {act:'send', lang}           → 6 አሃዝ ኮድ ወደ ደንበኛው ቴሌግራም
//  POST {act:'verify', code, lock?}  → ትክክል ከሆነ፦ ተረጋግጧል (tgVer/{uid})፤ lock = ሲገቡ ኮድ ይጠየቅ
//  POST {act:'outbox'}               → በወረፋ ያሉ የቴሌግራም ማሳወቂያዎችን ይልካል
const crypto = require("crypto");
const L = require("./_lib");
const F = require("./_fb");
const H = (code, uid) => crypto.createHash("sha256").update(String(code) + ":" + uid + ":debo-u").digest("hex");
const tx = (lang, am, en) => (lang === "en" ? en : am);

async function botToken() {
  const s = await F.db("GET", "secrets/tgUser").catch(() => null);
  return (s && s.token) || "";
}
async function tg(tok, method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${tok}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload || {}) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) { const e = new Error(d.description || "tg " + r.status); e.code = d.error_code; throw e; }
  return d.result;
}

// ቦቱ ላይ /start CODE ያሉትን ያገናኛል (Owner Panel የሚሰራውን ተመሳሳይ ስራ)
async function processLinks(tok) {
  let off = 0;
  try { const r = await F.db("GET", "secrets/tgUserOffset"); off = (r && +r.v) || 0; } catch (e) {}
  let ups;
  try { ups = await tg(tok, "getUpdates", { offset: off, limit: 50, timeout: 0, allowed_updates: ["message"] }); }
  catch (e) { if (e.code === 409) { try { await tg(tok, "deleteWebhook", { drop_pending_updates: false }); } catch (_) {} } return 0; }
  let max = off - 1, linked = 0;
  for (const u of ups || []) {
    max = Math.max(max, u.update_id);
    const m = u.message; if (!m || !m.chat || m.chat.type !== "private") continue;
    const chat = String(m.chat.id), t = String(m.text || "").trim();
    try {
      if (/^\/start/i.test(t)) {
        const code = (t.split(/\s+/)[1] || "").replace(/[^A-Za-z0-9]/g, "");
        if (code) {
          const lk = await F.db("GET", "tgLink/" + code).catch(() => null);
          if (lk && lk.uid && Date.now() - (+lk.ts || 0) < 2 * 3600e3) {
            const nm = [m.from && m.from.first_name, m.from && m.from.last_name].filter(Boolean).join(" ");
            const old = (await F.db("GET", "tgUsers/" + lk.uid).catch(() => null)) || {};
            await F.db("PUT", "tgUsers/" + lk.uid, { chat, name: nm, user: (m.from && m.from.username) || "", ts: Date.now(), prefs: old.prefs || null, lang: lk.lang || old.lang || null });
            await F.db("DELETE", "tgLink/" + code).catch(() => {});
            linked++;
            await tg(tok, "sendMessage", { chat_id: chat, text: lk.lang === "en"
              ? "✅ Connected!" + (lk.name ? " " + lk.name + "," : "") + "\n\nDebo order, payment, Wallet and support alerts will now come here. 🔔\n\nSend /stop to disconnect."
              : "✅ ተገናኝቷል!" + (lk.name ? " " + lk.name + "," : "") + "\n\nከዚህ በኋላ የደቦ ትዕዛዝ፣ ክፍያ፣ Wallet እና የአድሚን መልዕክት ማሳወቂያዎች ወደዚህ ይላካሉ። 🔔\n\nለማቋረጥ /stop ይላኩ።" }).catch(() => {});
          } else await tg(tok, "sendMessage", { chat_id: chat, text: "⚠️ ሊንኩ ጊዜው አልፎበታል — በደቦ አፕ ውስጥ «Telegram» ን እንደገና ይጫኑ።\n⚠️ This link has expired — tap «Telegram» in the Debo app again." }).catch(() => {});
        } else await tg(tok, "sendMessage", { chat_id: chat, text: "👋 ደቦ — debohub.com" }).catch(() => {});
      } else if (/^\/stop/i.test(t)) {
        const f = await F.db("GET", "tgUsers", undefined, 'orderBy="chat"&equalTo="' + chat + '"').catch(() => ({}));
        for (const k of Object.keys(f || {})) await F.db("DELETE", "tgUsers/" + k).catch(() => {});
        await tg(tok, "sendMessage", { chat_id: chat, text: "🔕 OK" }).catch(() => {});
      }
    } catch (e) {}
  }
  if ((ups || []).length) await F.db("PUT", "secrets/tgUserOffset", { v: max + 1, ts: Date.now() }).catch(() => {});
  return linked;
}

// በወረፋ ያሉ ማሳወቂያዎችን ይልካል (እያንዳንዱን አንዴ ብቻ)
async function flushOutbox(tok, onlyUid) {
  const ob = (await F.db("GET", "tgOutbox", undefined, 'orderBy="$key"&limitToFirst=40').catch(() => null)) || {};
  let n = 0;
  for (const [id, it] of Object.entries(ob)) {
    if (!it || !it.uid) { await F.db("DELETE", "tgOutbox/" + id).catch(() => {}); continue; }
    if (onlyUid && it.uid !== onlyUid) continue;
    if (!(await F.claimOnce("sys/tgOut/" + id, Date.now()))) continue;
    await F.db("DELETE", "tgOutbox/" + id).catch(() => {});
    const c = await F.db("GET", "tgUsers/" + it.uid).catch(() => null);
    if (!c || !c.chat) continue;
    try { await tg(tok, "sendMessage", { chat_id: c.chat, text: String(it.text || "").slice(0, 900), disable_web_page_preview: true }); n++; }
    catch (e) { if (/blocked|deactivated|not found/i.test(e.message)) await F.db("DELETE", "tgUsers/" + it.uid).catch(() => {}); }
  }
  return n;
}

async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
  try {
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const uid = user.localId, b = L.body(req), now = Date.now(), lang = b.lang === "en" ? "en" : "am";
    const tok = await botToken();
    if (!tok) return res.status(200).json({ ok: false, error: "nobot" });

    if (b.act === "mklink") { // ማገናኛ ኮዱን ሰርቨሩ ራሱ ይፈጥራል (በገጹ Rules ላይ አይመሰረትም)
      if (L.limited("um:" + uid, 10, 10 * 60e3)) return res.status(429).json({ ok: false, error: "wait" });
      const v = await F.db("GET", "tgVer/" + uid).catch(() => null);
      if (v && v.lock) { // ጥበቃ ያለው አካውንት — ቴሌግራሙን መቀየር የሚችለው በተረጋገጠ ክፍለ-ጊዜ ብቻ
        let tg = 0; try { tg = +JSON.parse(Buffer.from(L.bearer(req).split(".")[1], "base64url").toString()).tgok || 0; } catch (e) {}
        if (!(tg > now)) return res.status(403).json({ ok: false, error: "locked" });
      }
      const code = crypto.randomBytes(9).toString("hex");
      await F.db("PUT", "tgLink/" + code, { uid, name: String(b.name || "").slice(0, 60), lang, ts: now });
      return res.status(200).json({ ok: true, code });
    }
    if (b.act === "link") {
      if (L.limited("ul:" + uid, 30, 60e3)) return res.status(429).json({ ok: false });
      const n = await processLinks(tok);
      const c = await F.db("GET", "tgUsers/" + uid).catch(() => null);
      return res.status(200).json({ ok: true, linked: !!(c && c.chat), n });
    }
    if (b.act === "outbox") {
      if (L.limited("uo:" + uid, 20, 60e3)) return res.status(429).json({ ok: false });
      return res.status(200).json({ ok: true, sent: await flushOutbox(tok) });
    }
    if (b.act === "status") {
      const [c, v] = await Promise.all([F.db("GET", "tgUsers/" + uid).catch(() => null), F.db("GET", "tgVer/" + uid).catch(() => null)]);
      return res.status(200).json({ ok: true, linked: !!(c && c.chat), verified: !!(v && v.ts), lock: !!(v && v.lock) });
    }
    if (b.act === "send") {
      if (L.limited("us:" + uid, 4, 10 * 60e3)) return res.status(429).json({ ok: false, error: "wait" });
      const c = await F.db("GET", "tgUsers/" + uid).catch(() => null);
      if (!c || !c.chat) return res.status(200).json({ ok: false, error: "notlinked" });
      const code = String(crypto.randomInt(100000, 1000000));
      await F.db("PUT", "sys/ucode/" + uid, { h: H(code, uid), exp: now + 5 * 60e3, tries: 0 });
      try {
        await tg(tok, "sendMessage", { chat_id: c.chat, text: tx(lang,
          "🔐 የደቦ ማረጋገጫ ኮድዎ፦ " + code + "\n\n⏱ ለ5 ደቂቃ ብቻ ይሰራል።\n⚠️ ይህን ኮድ ለማንም አይስጡ — የደቦ ሰራተኛም አይጠይቅዎትም።",
          "🔐 Your Debo verification code: " + code + "\n\n⏱ Valid for 5 minutes.\n⚠️ Never share this code — Debo staff will never ask for it.") });
      } catch (e) {
        if (/blocked|deactivated|not found/i.test(e.message)) { await F.db("DELETE", "tgUsers/" + uid).catch(() => {}); return res.status(200).json({ ok: false, error: "notlinked" }); }
        return res.status(200).json({ ok: false, error: "telegram" });
      }
      return res.status(200).json({ ok: true });
    }
    if (b.act === "reset") { // ደንበኛው ቴሌግራሙን ካጣ — ባለቤቱ ብቻ ጥበቃውን ያጠፋል
      if ((await F.db("GET", "admins/" + uid).catch(() => null)) !== true) return res.status(403).json({ ok: false });
      const t = String(b.uid || "").replace(/[.#$\[\]\/]/g, ""); if (!t) return res.status(400).json({ ok: false });
      await F.db("PATCH", "tgVer/" + t, { lock: false, reset: now });
      return res.status(200).json({ ok: true });
    }
    if (b.act === "verify") {
      const rec = await F.db("GET", "sys/ucode/" + uid).catch(() => null);
      if (!rec || rec.exp < now) return res.status(200).json({ ok: false, error: "expired" });
      if ((+rec.tries || 0) >= 5) return res.status(200).json({ ok: false, error: "tries" });
      if (rec.h !== H(String(b.code || "").trim(), uid)) {
        await F.db("PUT", `sys/ucode/${uid}/tries`, (+rec.tries || 0) + 1);
        return res.status(200).json({ ok: false, error: "wrong" });
      }
      const v = (await F.db("GET", "tgVer/" + uid).catch(() => null)) || {};
      const nv = { ts: v.ts || now, last: now, lock: typeof b.lock === "boolean" ? b.lock : !!v.lock };
      await F.db("PATCH", "", { [`sys/ucode/${uid}`]: null, [`tgVer/${uid}`]: nv });
      // ጥበቃ ሲበራ፦ ለዚህ ስልክ ብቻ የሚሰራ የ30 ቀን ፈቃድ (Firebase Rules ራሳቸው ያጣሩታል)
      const ctok = nv.lock ? F.customToken(uid, { tgok: now + 30 * 864e5 }) : null;
      return res.status(200).json({ ok: true, verified: true, lock: nv.lock, ctok });
    }
    return res.status(400).json({ ok: false });
  } catch (e) {
    console.error("ucode:", e.message);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
module.exports = handler;
module.exports.processLinks = processLinks;
module.exports.flushOutbox = flushOutbox;
module.exports.botToken = botToken;
