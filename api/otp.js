// ደቦ ሀብ — የኦነር ባለ ሁለት ደረጃ ጥበቃ (Telegram ኮድ)
// ሲበራ (settings/ownerOtpOn = true) የOwner ፈቃዶች በFirebase Rules ውስጥ ownerSess/{uid} ጊዜው ካላለፈ ብቻ ይሰራሉ።
// ስለዚህ ፓስወርዱ ቢሰረቅ እንኳ ያለ ቴሌግራም ኮድ ማንም የOwner ስራ መስራት አይችልም።
//  POST {act:'status'}              → {on, valid, exp}
//  POST {act:'send'}                → ኮዱን ወደ ኦነር ቴሌግራም ይልካል
//  POST {act:'verify', code, enable?} → ትክክል ከሆነ ለ12 ሰዓት ይከፍታል (enable: ጥበቃውን ማብራት/ማጥፋት)
const crypto = require("crypto");
const L = require("./_lib");
const F = require("./_fb");
const SESS = 12 * 3600e3;
const H = (code, uid) => crypto.createHash("sha256").update(String(code) + ":" + uid + ":debo").digest("hex");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
  try {
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const uid = user.localId;
    if ((await F.db("GET", "admins/" + uid).catch(() => null)) !== true) return res.status(403).json({ ok: false });
    const b = L.body(req), now = Date.now();
    const on = (await F.db("GET", "settings/ownerOtpOn").catch(() => null)) === true;
    const exp = +(await F.db("GET", "ownerSess/" + uid).catch(() => 0)) || 0;

    if (b.act === "status") return res.status(200).json({ ok: true, on, valid: exp > now, exp });

    if (b.act === "send") {
      if (L.limited("otp:" + uid, 4, 10 * 60e3)) return res.status(429).json({ ok: false, error: "wait" });
      const code = String(crypto.randomInt(100000, 1000000));
      await F.db("PUT", "sys/otp/" + uid, { h: H(code, uid), exp: now + 5 * 60e3, tries: 0 });
      const n = await F.tgOwner("🔐 ደቦ Owner Panel የመግቢያ ኮድ፦ " + code + "\n\n⏱ ለ5 ደቂቃ ብቻ ይሰራል።\n⚠️ እርስዎ ካልሞከሩ ፓስወርድዎን ወዲያውኑ ይቀይሩ።");
      return res.status(200).json({ ok: n > 0, sent: n, error: n ? "" : "telegram" });
    }

    if (b.act === "verify") {
      const rec = await F.db("GET", "sys/otp/" + uid).catch(() => null);
      if (!rec || rec.exp < now) return res.status(200).json({ ok: false, error: "expired" });
      if ((+rec.tries || 0) >= 5) return res.status(200).json({ ok: false, error: "tries" });
      if (rec.h !== H(String(b.code || "").trim(), uid)) {
        await F.db("PUT", `sys/otp/${uid}/tries`, (+rec.tries || 0) + 1);
        return res.status(200).json({ ok: false, error: "wrong" });
      }
      const up = { [`sys/otp/${uid}`]: null, [`ownerSess/${uid}`]: now + SESS };
      if (typeof b.enable === "boolean") up["settings/ownerOtpOn"] = b.enable ? true : null;
      up[`audit/${now}-otp${Math.random().toString(36).slice(2, 6)}`] = { ts: now, by: uid, role: "owner", act: typeof b.enable === "boolean" ? (b.enable ? "2FA በርቷል" : "2FA ጠፍቷል") : "2FA መግቢያ", detail: "" };
      await F.db("PATCH", "", up);
      return res.status(200).json({ ok: true, exp: now + SESS, on: typeof b.enable === "boolean" ? b.enable : on });
    }
    return res.status(400).json({ ok: false });
  } catch (e) {
    console.error("otp:", e.message);
    return res.status(500).json({ ok: false, error: e.message });
  }
};
