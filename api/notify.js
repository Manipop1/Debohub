// ደቦ ሀብ — አድሚን መልዕክት ሲልክ ለተጠቃሚው በቴሌግራም ማሳወቂያ ይደርሰዋል
// Env፦ TG_USER_TOKEN (የተጠቃሚዎች ማሳወቂያ ቦት)፤ ከሌለ TG_TOKEN ይጠቀማል
const L = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const token = process.env.TG_USER_TOKEN || process.env.TG_TOKEN;
  if (!token) return res.status(500).json({ ok: false, error: "not configured" });

  const idToken = L.bearer(req);
  const admin = await L.verifyUser(idToken);
  if (!admin) return res.status(401).json({ ok: false });
  if (!(await L.isAdmin(admin.localId, idToken))) return res.status(403).json({ ok: false });
  if (L.limited("nt:" + admin.localId, 30, 60000)) return res.status(429).json({ ok: false });

  const { uid, text } = L.body(req);
  if (!uid || !/^[\w-]{6,64}$/.test(uid) || !text) return res.status(400).json({ ok: false });

  const link = await L.dbGet("tgUsers/" + uid, idToken);
  if (!link || !link.chat) return res.status(200).json({ ok: false, reason: "not linked" });

  const ok = await L.tgCall(token, "sendMessage", {
    chat_id: link.chat,
    text: "💬 ከደቦ ድጋፍ፦\n\n" + String(text).slice(0, 3000) + "\n\n👉 ለመመለስ በደቦ አፕ ውስጥ «ቻት» ይክፈቱ",
    disable_web_page_preview: true
  });
  return res.status(ok ? 200 : 502).json({ ok });
};
