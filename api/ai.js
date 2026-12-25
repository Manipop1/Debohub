// ደቦ ሀብ — የ AI ረዳት (Gemini)። ቁልፉ በ Vercel env ውስጥ ብቻ ነው፦ GEMINI_KEY
const L = require("./_lib");
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const key = process.env.GEMINI_KEY;
  if (!key) return res.status(500).json({ error: { message: "AI not configured" } });
  if (L.limited("ai:" + L.ip(req), 15, 60000)) return res.status(429).json({ error: { message: "Too many requests" } });

  const { system = "", contents = [] } = L.body(req);
  const safe = (Array.isArray(contents) ? contents : []).slice(-8).map(c => ({
    role: c && c.role === "model" ? "model" : "user",
    parts: [{ text: String(((c && c.parts && c.parts[0]) || {}).text || "").slice(0, 2000) }]
  })).filter(c => c.parts[0].text);
  if (!safe.length) return res.status(400).json({ error: { message: "empty" } });

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: String(system).slice(0, 6000) }] },
        contents: safe,
        generationConfig: { temperature: 0.4, maxOutputTokens: 600 }
      })
    });
    const d = await r.json().catch(() => ({}));
    return res.status(r.status).json(d);
  } catch (e) {
    return res.status(502).json({ error: { message: "AI unavailable" } });
  }
};
