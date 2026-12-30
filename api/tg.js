// ደቦ ሀብ — ከተጠቃሚ ወደ ኦነር የሚላክ የቴሌግራም ማሳወቂያ (ግዢ፣ ሽያጭ፣ ደረሰኝ፣ ቻት፣ KYC...)
// Env፦ TG_TOKEN (የኦነር ቦት ቶከን — ግዴታ)
//       TG_CHAT (አማራጭ) — Owner Panel ላይ የተገናኙት Chat IDs (settings/tgChats) በራሳቸው ይጨመራሉ
// ሙከራ፦ Owner Panel → Telegram Bot → «🧪 የሰርቨር ፍተሻ» ({test:1}) ምን እንደተበላሸ በትክክል ያሳያል
const L = require("./_lib");

async function tgRaw(token, method, payload) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload || {})
    });
    const d = await r.json().catch(() => ({}));
    return d.ok ? { ok: true, result: d.result } : { ok: false, error: d.description || ("HTTP " + r.status) };
  } catch (e) { return { ok: false, error: "network: " + (e && e.message) }; }
}
async function photoRaw(token, chat, dataUrl, caption) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return { ok: false, error: "bad image" };
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 8 * 1024 * 1024) return { ok: false, error: "image too big" };
  try {
    const fd = new FormData();
    fd.append("chat_id", chat);
    fd.append("caption", String(caption || "").slice(0, 1000));
    fd.append("photo", new Blob([buf], { type: m[1] }), "receipt." + (m[1].split("/")[1] || "jpg").replace("jpeg", "jpg"));
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    return d.ok ? { ok: true } : { ok: false, error: d.description || ("HTTP " + r.status) };
  } catch (e) { return { ok: false, error: "network: " + (e && e.message) }; }
}

// የሚላክላቸው Chat IDs፦ Env TG_CHAT + Owner Panel ላይ የተገናኙ (Owner ሁልጊዜ፣ Admin የራሱ ሽያጭ ሲሆን ብቻ)
async function targets(seller) {
  const set = new Set(L.chatsOf(process.env.TG_CHAT));
  try {
    const r = await fetch(`${L.FB_URL}/settings/tgChats.json`);
    const c = r.ok ? (await r.json()) || {} : {};
    for (const id of Object.keys(c)) {
      const x = c[id]; if (!x || !/^-?\d{4,20}$/.test(id)) continue;
      const role = x.role || "owner";
      if (role === "owner" || (seller && role === "admin" && x.uid === seller)) set.add(id);
    }
  } catch (e) {}
  return [...set];
}

async function isStaff(uid, idToken) {
  if (await L.isAdmin(uid, idToken)) return true;
  try { const s = await L.dbGet("staff/" + uid, idToken); return !!(s && s.role && s.active !== false); } catch (e) { return false; }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const TG_TOKEN = (process.env.TG_TOKEN || "").trim();
  const idToken = L.bearer(req);
  const user = await L.verifyUser(idToken);
  if (!user) return res.status(401).json({ ok: false, error: "login" });
  const b = L.body(req);

  // ---- የአድሚን ፍተሻ ----
  if (b.test) {
    if (!(await isStaff(user.localId, idToken))) return res.status(403).json({ ok: false });
    const info = { token: !!TG_TOKEN, envChat: L.chatsOf(process.env.TG_CHAT), chats: [], bot: null, botError: "", recent: [] };
    if (!TG_TOKEN) return res.status(200).json({ ok: false, info, error: "TG_TOKEN missing" });
    const me = await tgRaw(TG_TOKEN, "getMe");
    if (!me.ok) { info.botError = me.error; return res.status(200).json({ ok: false, info, error: "bad token" }); }
    info.bot = me.result.username;
    const ids = await targets(null);
    let any = false;
    for (const id of ids) {
      const s = await tgRaw(TG_TOKEN, "sendMessage", { chat_id: id, text: "🧪 ደቦ ሀብ — የሰርቨር ሙከራ። ይህ ከደረሰዎት የግዢ ማሳወቂያ ይሰራል ✅" });
      info.chats.push({ id, ok: s.ok, error: s.error || "" });
      any = any || s.ok;
    }
    // ቦቱ ላይ /start ያደረጉ (Chat ID ለማግኘት)
    const up = await tgRaw(TG_TOKEN, "getUpdates", { limit: 50, timeout: 0 });
    if (up.ok) {
      const m = new Map();
      (up.result || []).forEach(u => { const c = (u.message || u.edited_message || u.my_chat_member || {}).chat; if (c) m.set(String(c.id), [c.first_name, c.last_name, c.title].filter(Boolean).join(" ") + (c.username ? " @" + c.username : "")); });
      info.recent = [...m.entries()].map(([id, name]) => ({ id, name }));
    }
    return res.status(200).json({ ok: any, info });
  }

  if (!TG_TOKEN) { console.error("tg: TG_TOKEN missing in Vercel env"); return res.status(500).json({ ok: false, error: "TG_TOKEN missing" }); }
  if (L.limited("tg:" + user.localId, 8, 60000)) return res.status(429).json({ ok: false });

  const { text = "", photo } = b;
  const seller = /^[\w-]{6,64}$/.test(String(b.seller || "")) ? String(b.seller) : "";
  const msg = String(text).replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, 3500);
  if (!msg && !photo) return res.status(400).json({ ok: false });

  const ids = await targets(seller);
  if (!ids.length) { console.error("tg: no chat — set TG_CHAT or connect a chat in Owner Panel"); return res.status(500).json({ ok: false, error: "no chat" }); }

  let ok = false; const errs = [];
  for (const chat of ids) {
    let r;
    if (photo) {
      if (msg.length > 1000) await tgRaw(TG_TOKEN, "sendMessage", { chat_id: chat, text: msg });
      r = await photoRaw(TG_TOKEN, chat, photo, msg.length > 1000 ? "🧾 " + msg.split("\n")[0].slice(0, 200) : msg);
      if (!r.ok) r = await tgRaw(TG_TOKEN, "sendMessage", { chat_id: chat, text: msg || "🧾 ደረሰኝ" });
    } else {
      r = await tgRaw(TG_TOKEN, "sendMessage", { chat_id: chat, text: msg, disable_web_page_preview: true });
    }
    if (r.ok) ok = true; else errs.push(chat + ": " + r.error);
  }
  if (errs.length) console.error("tg send failed:", errs.join(" | "));
  return res.status(ok ? 200 : 502).json({ ok, errors: errs });
};
