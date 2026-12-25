// ደቦ ሀብ — ከተጠቃሚ ወደ ኦነር የሚላክ የቴሌግራም ማሳወቂያ (ትዕዛዝ፣ ክፍያ፣ ደረሰኝ፣ ቻት)
// Env፦ TG_TOKEN (የኦነር ቦት)፣ TG_CHAT (የኦነር Chat ID፣ ብዙ ከሆነ በኮማ)
const L = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const { TG_TOKEN, TG_CHAT } = process.env;
  if (!TG_TOKEN || !TG_CHAT) return res.status(500).json({ ok: false, error: "not configured" });

  const user = await L.verifyUser(L.bearer(req));
  if (!user) return res.status(401).json({ ok: false });
  if (L.limited("tg:" + user.localId, 6, 60000)) return res.status(429).json({ ok: false });

  const { text = "", photo } = L.body(req);
  const msg = String(text).replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").slice(0, 3500);
  if (!msg && !photo) return res.status(400).json({ ok: false });

  let ok = false;
  for (const chat of L.chatsOf(TG_CHAT)) {
    try {
      if (photo) {
        if (msg.length > 1000) await L.tgCall(TG_TOKEN, "sendMessage", { chat_id: chat, text: msg });
        const sent = await L.tgPhoto(TG_TOKEN, chat, photo, msg.length > 1000 ? "🧾 " + msg.split("\n")[0].slice(0, 200) : msg);
        ok = sent || ok;
      } else {
        ok = (await L.tgCall(TG_TOKEN, "sendMessage", { chat_id: chat, text: msg, disable_web_page_preview: true })) || ok;
      }
    } catch (e) {}
  }
  return res.status(ok ? 200 : 502).json({ ok });
};
