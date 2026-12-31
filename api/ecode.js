// ደቦ ሀብ — የኢሜል ማረጋገጫ ኮድ (6 አሃዝ)፣ በሚያምር ፕሮፌሽናል ኢሜል
// Env (አንዱን ብቻ)፦ RESEND_KEY  (resend.com — debohub.com ዶሜይኑ እዚያ መረጋገጥ አለበት)
//                 BREVO_KEY   (brevo.com — ላኪው ኢሜል እዚያ መረጋገጥ አለበት)
//      MAIL_FROM  (አማራጭ) ለምሳሌ፦  Debo Exchange <no-reply@debohub.com>
//  POST {act:'send', lang}      → ኮድ ወደ ደንበኛው ኢሜል ይልካል
//  POST {act:'verify', code}    → ትክክል ከሆነ ኢሜሉ በ Firebase Auth ውስጥ «የተረጋገጠ» ይሆናል
//  POST {act:'status'}
const crypto = require("crypto");
const L = require("./_lib");
const F = require("./_fb");

const FAKE = /@(debo-phone\.app|debo\.p2p)$/i;
const esc = s => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hashOf = (uid, code) => crypto.createHash("sha256").update(uid + ":" + code + ":" + (process.env.FIREBASE_SA || "").slice(-40)).digest("hex");

const T = {
  am: {
    subject: c => `${c} — የደቦ ማረጋገጫ ኮድዎ`, pre: "ኢሜልዎን ለማረጋገጥ ይህን ኮድ ያስገቡ።",
    title: "ኢሜልዎን ያረጋግጡ", hi: n => (n ? `ሰላም ${esc(n)}፣` : "ሰላም፣"),
    body: "ወደ ደቦ እንኳን በደህና መጡ! መለያዎን ለማረጋገጥ ይህን ኮድ በመተግበሪያው ውስጥ ያስገቡ፦",
    exp: "ኮዱ ለ 10 ደቂቃ ብቻ ያገለግላል።",
    safeT: "ለደህንነትዎ", safe: "ይህን ኮድ ለማንም አያጋሩ። የደቦ ሰራተኞች ኮድዎን፣ የይለፍ ቃልዎን ወይም ሚስጥራዊ ቃላትዎን ፈጽሞ አይጠይቁም።",
    ign: "ይህን ኮድ እርስዎ ካልጠየቁ፣ ይህን ኢሜል ችላ ይበሉ — መለያዎ ደህና ነው።",
    foot: "USDT በብር — ቀላል፣ ፈጣን፣ ጥበቃ ያለው።", auto: "ይህ ኢሜል በራሱ የተላከ ነው፤ መልስ አይላኩ።",
    text: (c) => `የደቦ ማረጋገጫ ኮድዎ፦ ${c}\nኮዱ ለ 10 ደቂቃ ያገለግላል። ለማንም አያጋሩት።\n\nደቦ EXCHANGE — https://debohub.com`
  },
  en: {
    subject: c => `${c} is your Debo verification code`, pre: "Enter this code to verify your email.",
    title: "Verify your email", hi: n => (n ? `Hi ${esc(n)},` : "Hi,"),
    body: "Welcome to Debo! To confirm your account, enter this code in the app:",
    exp: "This code expires in 10 minutes.",
    safeT: "Keep it safe", safe: "Never share this code with anyone. Debo staff will never ask for your code, your password or your secret words.",
    ign: "If you didn't request this code, you can ignore this email — your account is safe.",
    foot: "USDT with birr — simple, fast and protected.", auto: "This is an automated email; please don't reply.",
    text: (c) => `Your Debo verification code: ${c}\nIt expires in 10 minutes. Never share it.\n\nDebo EXCHANGE — https://debohub.com`
  }
};

function emailHtml(code, name, lang) {
  const t = T[lang], digits = String(code).split("").map(d => `<td style="padding:0 4px"><div style="width:46px;height:58px;line-height:58px;border-radius:12px;background:#0f172a;border:1px solid #1e293b;color:#f5b301;font-size:30px;font-weight:800;font-family:'Segoe UI',Roboto,Arial,sans-serif;text-align:center">${d}</div></td>`).join("");
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(t.title)}</title></head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:'Noto Sans Ethiopic','Segoe UI',Roboto,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(t.pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,.08)">
<tr><td style="background:#060b16;padding:22px 28px">
 <table role="presentation" cellpadding="0" cellspacing="0"><tr>
  <td><img src="${F.SITE}/favicon-192.png" width="44" height="44" alt="Debo" style="display:block;border-radius:12px"></td>
  <td style="padding-left:12px;font-size:20px;font-weight:800;color:#f5b301">${lang === "en" ? "Debo" : "ደቦ"} <span style="color:#10b981;letter-spacing:1px;font-family:'Segoe UI',Roboto,Arial,sans-serif">EXCHANGE</span></td>
 </tr></table>
</td></tr>
<tr><td style="height:4px;background:linear-gradient(90deg,#10b981,#f5b301,#10b981);background-color:#10b981;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:32px 28px 8px">
 <h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;color:#0f172a">${esc(t.title)}</h1>
 <p style="margin:0 0 6px;font-size:15px;line-height:1.6;color:#334155">${t.hi(name)}</p>
 <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#334155">${esc(t.body)}</p>
 <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto"><tr>${digits}</tr></table>
 <p style="margin:16px 0 0;text-align:center;font-size:13px;color:#64748b">⏱ ${esc(t.exp)}</p>
</td></tr>
<tr><td style="padding:22px 28px 6px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:14px"><tr><td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#78350f"><b>🔒 ${esc(t.safeT)}</b><br>${esc(t.safe)}</td></tr></table>
 <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#64748b">${esc(t.ign)}</p>
</td></tr>
<tr><td style="padding:24px 28px 28px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e2e8f0"><tr><td style="padding-top:16px;font-size:12px;line-height:1.7;color:#94a3b8;text-align:center">
  <b style="color:#0f172a">${lang === "en" ? "Debo" : "ደቦ"} EXCHANGE</b> · ${esc(t.foot)}<br>
  <a href="${F.SITE}" style="color:#10b981;text-decoration:none;font-weight:700">debohub.com</a> · <a href="https://t.me/Debo_hub" style="color:#10b981;text-decoration:none;font-weight:700">Telegram</a><br>${esc(t.auto)}
 </td></tr></table>
</td></tr>
</table></td></tr></table></body></html>`;
}

async function sendMail(to, subject, html, text) {
  const from = process.env.MAIL_FROM || "Debo Exchange <no-reply@debohub.com>";
  if (process.env.RESEND_KEY) {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + process.env.RESEND_KEY.trim(), "content-type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, html, text }) });
    if (!r.ok) throw new Error("resend " + r.status + " " + (await r.text()).slice(0, 120));
    return true;
  }
  if (process.env.BREVO_KEY) {
    const m = from.match(/^(.*)<(.+)>$/), sender = m ? { name: m[1].trim(), email: m[2].trim() } : { email: from };
    const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": process.env.BREVO_KEY.trim(), "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ sender, to: [{ email: to }], subject, htmlContent: html, textContent: text }) });
    if (!r.ok) throw new Error("brevo " + r.status + " " + (await r.text()).slice(0, 120));
    return true;
  }
  throw new Error("nomail");
}

async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
  try {
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const uid = user.localId, b = L.body(req), now = Date.now(), lang = b.lang === "en" ? "en" : "am";
    const email = String(user.email || "").toLowerCase(), real = email && !FAKE.test(email);
    const mailOn = !!(process.env.RESEND_KEY || process.env.BREVO_KEY);

    if (b.act === "status") return res.status(200).json({ ok: true, email: real ? email : "", verified: !!user.emailVerified, mail: mailOn });
    if (!real) return res.status(200).json({ ok: false, error: "noemail" });
    if (user.emailVerified) return res.status(200).json({ ok: true, verified: true });

    if (b.act === "send") {
      if (!mailOn) return res.status(200).json({ ok: false, error: "nomail" });
      if (L.limited("es:" + uid, 4, 10 * 60e3) || L.limited("esip:" + L.ip(req), 12, 10 * 60e3)) return res.status(429).json({ ok: false, error: "wait" });
      const prev = await F.db("GET", "sys/ecode/" + uid).catch(() => null);
      if (prev && prev.at && now - prev.at < 55e3) return res.status(200).json({ ok: false, error: "wait", left: Math.ceil((55e3 - (now - prev.at)) / 1000) });
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
      const u = await F.db("GET", "users/" + uid).catch(() => null) || {};
      await F.db("PUT", "sys/ecode/" + uid, { h: hashOf(uid, code), exp: now + 10 * 60e3, tries: 0, at: now });
      const t = T[lang];
      await sendMail(email, t.subject(code), emailHtml(code, (u.name || "").split(" ")[0], lang), t.text(code));
      return res.status(200).json({ ok: true, sent: true, email });
    }

    if (b.act === "verify") {
      const code = String(b.code || "").replace(/\D/g, "");
      const st = await F.db("GET", "sys/ecode/" + uid).catch(() => null);
      if (!st || !st.h) return res.status(200).json({ ok: false, error: "nocode" });
      if (st.exp < now) return res.status(200).json({ ok: false, error: "expired" });
      if ((st.tries || 0) >= 5) return res.status(200).json({ ok: false, error: "locked" });
      if (code.length !== 6 || hashOf(uid, code) !== st.h) {
        await F.db("PATCH", "sys/ecode/" + uid, { tries: (st.tries || 0) + 1 });
        return res.status(200).json({ ok: false, error: "wrong", left: 4 - (st.tries || 0) });
      }
      await F.setEmailVerified(uid);
      await F.db("PATCH", "", { [`sys/ecode/${uid}`]: null, [`emailVer/${uid}`]: { ts: now, email } });
      return res.status(200).json({ ok: true, verified: true });
    }
    return res.status(400).json({ ok: false });
  } catch (e) {
    console.error("ecode:", e.message);
    return res.status(500).json({ ok: false, error: e.message === "nomail" ? "nomail" : "server" });
  }
}
module.exports = handler;
module.exports.emailHtml = emailHtml;
