// ደቦ ሀብ — የኢሜል ማረጋገጫ ኮድ (6 አሃዝ)፣ በሚያምር ፕሮፌሽናል ኢሜል
// Env (አንዱን ብቻ)፦ RESEND_KEY  (resend.com — debohub.com ዶሜይኑ እዚያ መረጋገጥ አለበት)
//                 BREVO_KEY   (brevo.com — ላኪው ኢሜል እዚያ መረጋገጥ አለበት)
//      MAIL_FROM  (አማራጭ) ለምሳሌ፦  Debo Exchange <no-reply@debohub.com>
//  POST {act:'send', lang}      → ኮድ ወደ ደንበኛው ኢሜል ይልካል
//  POST {act:'verify', code}    → ትክክል ከሆነ ኢሜሉ በ Firebase Auth ውስጥ «የተረጋገጠ» ይሆናል
//  POST {act:'status'}
//  POST {act:'signin', did}    → ከአዲስ መሳሪያ ሲገባ፦ ኢሜል + ቴሌግራም + ኖቲፊኬሽን
//  POST {act:'lmap', id, pass} → በስልክ/Gmail ካርታ መግቢያ (ኢሜሉ ለደንበኛው አይገለጥም)
//  POST {act:'lchk', id}       → ይህ ስልክ/Gmail ተይዟል? (taken, mine)
//  POST {act:'logout'} / {act:'pw'} → የመውጫ / የይለፍ ቃል ለውጥ ማሳወቂያ
//  GET  ?secure=TOKEN          → «እኔ አይደለሁም»፦ ሁሉንም መሳሪያዎች ያስወጣል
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


// ===== አዲስ መግቢያ ማሳወቂያ (New sign-in alert) =====
const KEYX = () => (process.env.FIREBASE_SA || "").slice(-48) + ":debo-secure";
const sign = v => crypto.createHmac("sha256", KEYX()).update(v).digest("base64url").slice(0, 32);
function secureToken(uid, key) { const exp = Date.now() + 7 * 864e5, v = `${uid}.${key}.${exp}`; return Buffer.from(v).toString("base64url") + "." + sign(v); }
function readToken(t) {
  const [a, h] = String(t || "").split("."); if (!a || !h) return null;
  const v = Buffer.from(a, "base64url").toString(); if (sign(v) !== h) return null;
  const [uid, key, exp] = v.split("."); if (!uid || +exp < Date.now()) return null; return { uid, key };
}
function device(ua) {
  ua = String(ua || "");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
  const m = (re) => { const x = ua.match(re); return x ? x[1] : ""; };
  let br = "", v = "";
  if (/Telegram/i.test(ua)) br = "Telegram";
  else if ((v = m(/Edg[A-Za-z]*\/(\d+)/))) br = "Edge";
  else if ((v = m(/OPR\/(\d+)/))) br = "Opera";
  else if ((v = m(/SamsungBrowser\/(\d+)/))) br = "Samsung Internet";
  else if ((v = m(/(?:Chrome|CriOS)\/(\d+)/))) br = "Chrome";
  else if ((v = m(/(?:Firefox|FxiOS)\/(\d+)/))) br = "Firefox";
  else if ((v = m(/Version\/(\d+).*Safari/))) br = "Safari";
  const b = br ? br + (v ? " " + v : "") : "";
  return { os, br: b, label: [b, os].filter(Boolean).join(" · ") || "Unknown device" };
}
const ST = {
  am: {
    K: {
      login: ["ወደ ደቦ መለያዎ ገብተዋል", "የደቦ መለያዎ አሁን ተከፍቷል። ዝርዝሩ ይኸው፦", "🔐 ወደ መለያዎ ገብተዋል", "ወደ ደቦ መለያዎ ገብተዋል"],
      newdev: ["አዲስ መግቢያ ተገኝቷል", "የደቦ መለያዎ አሁን ከአዲስ መሳሪያ ተከፍቷል። ዝርዝሩ ይኸው፦", "🔐 አዲስ መሳሪያ", "አዲስ መግቢያ ወደ ደቦ መለያዎ"],
      logout: ["ከመለያዎ ወጥተዋል", "ከደቦ መለያዎ አሁን ወጥተዋል። ዝርዝሩ ይኸው፦", "🚪 ከመለያዎ ወጥተዋል", "ከደቦ መለያዎ ወጥተዋል"],
      pw: ["የይለፍ ቃልዎ ተቀይሯል", "የደቦ መለያዎ የይለፍ ቃል አሁን ተቀይሯል። ዝርዝሩ ይኸው፦", "🔑 የይለፍ ቃል ተቀይሯል", "የደቦ የይለፍ ቃልዎ ተቀይሯል"]
    },
    subject: "አዲስ መግቢያ ወደ ደቦ መለያዎ", pre: "መለያዎ ከአዲስ መሳሪያ ተከፍቷል።", title: "አዲስ መግቢያ ተገኝቷል",
    body: "የደቦ መለያዎ አሁን ከአዲስ መሳሪያ ተከፍቷል። ዝርዝሩ ይኸው፦",
    dev: "መሳሪያ", ip: "IP አድራሻ", time: "ሰዓት", tz: "የኢትዮጵያ ሰዓት (EAT)",
    you: "እርስዎ ከሆኑ ምንም ማድረግ አያስፈልግዎትም።",
    notYou: "እርስዎ ካልሆኑ፣ ወዲያውኑ ከታች ያለውን ቁልፍ ይጫኑ። ሁሉም መሳሪያዎች ከመለያዎ ይወጣሉ፤ ከዚያ የይለፍ ቃልዎን ይቀይሩ።",
    btn: "እኔ አይደለሁም — መለያዬን ጠብቅ", foot: "USDT በብር — ቀላል፣ ፈጣን፣ ጥበቃ ያለው።", auto: "ይህ የደህንነት ማሳወቂያ በራሱ የተላከ ነው፤ መልስ አይላኩ።",
    push: ["🔐 አዲስ መግቢያ", d => `መለያዎ ከ ${d} ተከፍቷል። እርስዎ ካልሆኑ ኢሜልዎን ይመልከቱ።`],
    tg: (d, ip, t, k) => `${k}\n\nመሳሪያ፦ ${d}\nIP፦ ${ip}\nሰዓት፦ ${t}\n\nእርስዎ ካልሆኑ፣ በኢሜልዎ የተላከውን «እኔ አይደለሁም» ቁልፍ ይጫኑ ወይም ድጋፍን ያነጋግሩ።`,
    text: (d, ip, t, url, k) => `${k}\n\nመሳሪያ፦ ${d}\nIP፦ ${ip}\nሰዓት፦ ${t}\n\nእርስዎ ካልሆኑ ይህን ይክፈቱ፦ ${url}\n\nደቦ EXCHANGE — https://debohub.com`,
    done: ["መለያዎ ተጠብቋል", "ሁሉም መሳሪያዎች ከመለያዎ ወጥተዋል። አሁን ገብተው የይለፍ ቃልዎን ይቀይሩ፤ እርዳታ ካስፈለገዎ ድጋፍን ያነጋግሩ።", "ወደ ደቦ ይመለሱ"],
    bad: ["ሊንኩ አይሰራም", "ሊንኩ ጊዜው አልፏል ወይም ትክክል አይደለም። እባክዎ ድጋፍን ያነጋግሩ።", "ወደ ደቦ ይመለሱ"]
  },
  en: {
    K: {
      login: ["You signed in to Debo", "Your Debo account was just signed in to. Here are the details:", "🔐 You signed in", "You signed in to your Debo account"],
      newdev: ["New sign-in detected", "Your Debo account was just accessed from a new device. Here are the details:", "🔐 New device", "New sign-in to your Debo account"],
      logout: ["You signed out", "You just signed out of your Debo account. Here are the details:", "🚪 You signed out", "You signed out of your Debo account"],
      pw: ["Your password was changed", "The password of your Debo account was just changed. Here are the details:", "🔑 Password changed", "Your Debo password was changed"]
    },
    subject: "New sign-in to your Debo account", pre: "Your account was just opened on a new device.", title: "New sign-in detected",
    body: "Your Debo account was just accessed from a new device. Here are the details:",
    dev: "Device", ip: "IP address", time: "Time", tz: "East Africa Time (EAT)",
    you: "If this was you, there's nothing you need to do.",
    notYou: "If this wasn't you, press the button below right away. Every device will be signed out of your account; then change your password.",
    btn: "This wasn't me — secure my account", foot: "USDT with birr — simple, fast and protected.", auto: "This is an automated security alert; please don't reply.",
    push: ["🔐 New sign-in", d => `Your account was opened on ${d}. If this wasn't you, check your email.`],
    tg: (d, ip, t, k) => `${k}\n\nDevice: ${d}\nIP: ${ip}\nTime: ${t}\n\nIf this wasn't you, press "This wasn't me" in the email we sent, or contact support.`,
    text: (d, ip, t, url, k) => `${k}\n\nDevice: ${d}\nIP: ${ip}\nTime: ${t}\n\nIf this wasn't you, open: ${url}\n\nDebo EXCHANGE — https://debohub.com`,
    done: ["Your account is secured", "Every device has been signed out of your account. Sign in again and change your password; contact support if you need help.", "Back to Debo"],
    bad: ["This link doesn't work", "The link has expired or is not valid. Please contact support.", "Back to Debo"]
  }
};
const fmtTime = ms => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Addis_Ababa", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms)).replace(",", " ·");
function frame(lang, inner, pre) {
  const brand = lang === "en" ? "Debo" : "ደቦ";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f3ede3;font-family:'Noto Sans Ethiopic','Segoe UI',Roboto,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3ede3"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e7dccb">
<tr><td style="background:#0c5a2a;padding:20px 26px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
 <td><img src="${F.SITE}/favicon-192.png" width="40" height="40" alt="${brand}" style="display:block;border-radius:10px"></td>
 <td style="padding-left:12px;font-size:19px;font-weight:800;color:#fcdd09">${brand} <span style="color:#ffffff;letter-spacing:1px;font-family:'Segoe UI',Roboto,Arial,sans-serif;font-size:15px">EXCHANGE</span></td>
</tr></table></td></tr>
<tr><td style="font-size:0;line-height:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="5" style="background:#078930"></td><td height="5" style="background:#fcdd09"></td><td height="5" style="background:#da121a"></td></tr></table></td></tr>
${inner}
<tr><td style="padding:22px 26px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eee4d4"><tr><td style="padding-top:14px;font-size:12px;line-height:1.7;color:#8a7a66;text-align:center">
 <b style="color:#2a1608">${brand} EXCHANGE</b> · ${esc(ST[lang].foot)}<br><a href="${F.SITE}" style="color:#078930;text-decoration:none;font-weight:700">debohub.com</a> · <a href="https://t.me/Debo_hub" style="color:#078930;text-decoration:none;font-weight:700">Telegram</a><br>${esc(ST[lang].auto)}
</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}
function signinHtml(lang, name, d, ip, t, url, kind) {
  const s = ST[lang], kk = s.K[kind || "newdev"], row = (k, v) => `<tr><td style="padding:10px 14px;font-size:13px;color:#8a7a66;border-bottom:1px solid #f1e8d9;width:38%">${esc(k)}</td><td style="padding:10px 14px;font-size:14px;color:#2a1608;font-weight:700;border-bottom:1px solid #f1e8d9">${esc(v)}</td></tr>`;
  const inner = `<tr><td style="padding:28px 26px 6px">
 <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#2a1608">${esc(kk[0])}</h1>
 <p style="margin:0 0 4px;font-size:15px;line-height:1.6;color:#4a3a28">${T[lang].hi(name)}</p>
 <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#4a3a28">${esc(kk[1])}</p>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf6ee;border:1px solid #eee4d4;border-radius:12px;overflow:hidden">${row(s.dev, d)}${row(s.ip, ip)}${row(s.time, t + " · " + s.tz)}</table>
 <p style="margin:18px 0 6px;font-size:14px;line-height:1.6;color:#4a3a28">${esc(s.you)}</p>
 <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4a3a28">${esc(s.notYou)}</p>
 <table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td style="border-radius:12px;background:#c8102e"><a href="${url}" style="display:inline-block;padding:14px 22px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none">${esc(s.btn)}</a></td></tr></table>
</td></tr>`;
  return frame(lang, inner, kk[1]);
}
function securePage(lang, ok) {
  const s = ST[lang][ok ? "done" : "bad"], c = ok ? "#078930" : "#c8102e";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s[0])}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fbf3e6;font-family:'Noto Sans Ethiopic','Segoe UI',Roboto,Arial,sans-serif;color:#2a1608;padding:20px;box-sizing:border-box}
.c{max-width:420px;width:100%;background:#fff;border:1px solid #eadcc6;border-radius:20px;overflow:hidden;text-align:center}.b{height:6px;background:linear-gradient(90deg,#078930 0 33%,#fcdd09 33% 66%,#da121a 66%)}
.i{padding:30px 24px}.d{width:64px;height:64px;border-radius:50%;margin:0 auto 14px;background:${c};display:flex;align-items:center;justify-content:center}
h1{font-size:22px;margin:0 0 10px}p{font-size:15px;line-height:1.6;color:#5a4630;margin:0 0 22px}a{display:inline-block;background:#0c5a2a;color:#fff;text-decoration:none;font-weight:800;padding:13px 22px;border-radius:12px}</style></head>
<body><div class="c"><div class="b"></div><div class="i"><div class="d"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ok ? '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>' : '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="10"/>'}</svg></div>
<h1>${esc(s[0])}</h1><p>${esc(s[1])}</p><a href="${F.SITE}/">${esc(s[2])}</a></div></div></body></html>`;
}
async function secureGet(req, res) {
  const q = req.query || {}, lang = q.lang === "en" ? "en" : "am";
  res.setHeader("content-type", "text/html; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.setHeader("x-robots-tag", "noindex");
  const t = readToken(q.secure);
  if (!t || L.limited("sec:" + L.ip(req), 10, 10 * 60e3)) return res.status(200).send(securePage(lang, false));
  try {
    await F.revokeSessions(t.uid);
    const now = Date.now();
    await F.db("PATCH", "", { [`sys/devices/${t.uid}`]: null, [`sys/secured/${t.uid}`]: { ts: now, key: t.key } });
    F.tgOwner(`🚨 ደንበኛ «እኔ አይደለሁም» ብሎ መለያውን ጠብቋል\nUID: ${t.uid}\nሁሉም መሳሪያዎች ወጥተዋል — ደንበኛውን ያነጋግሩ።`).catch(() => {});
    return res.status(200).send(securePage(lang, true));
  } catch (e) { console.error("secure:", e.message); return res.status(200).send(securePage(lang, false)); }
}
async function notifyUser(user, kind, lang, dv, ip, key) {
  const uid = user.localId, s = ST[lang], kk = s.K[kind], tm = fmtTime(Date.now()), url = `${F.SITE}/api/ecode?secure=${secureToken(uid, key || "x")}&lang=${lang}`;
  const email = String(user.email || "").toLowerCase(), real = email && !FAKE.test(email);
  const u = await F.db("GET", "users/" + uid).catch(() => null) || {}, nm = (u.name || "").split(" ")[0];
  const out = { ok: true, alerted: kind, mail: false, tg: false, push: 0 };
  if (real && (process.env.RESEND_KEY || process.env.BREVO_KEY)) {
    try { await sendMail(email, kk[3], signinHtml(lang, nm, dv.label, ip, tm, url, kind), s.text(dv.label, ip, tm, url, kk[3])); out.mail = true; } catch (e) { console.error("alert mail:", e.message); }
  }
  try { out.push = await F.pushTo(uid, ST.am.K[kind][2], ST.am.K[kind][3] + " · " + dv.label, F.SITE + "/", ST.en.K[kind][2], ST.en.K[kind][3] + " · " + dv.label); } catch (e) {}
  try {
    const c = await F.db("GET", "tgUsers/" + uid).catch(() => null), bt = await F.db("GET", "secrets/tgUser").catch(() => null);
    if (c && c.chat && bt && bt.token) {
      const tl = c.lang === "en" ? "en" : c.lang === "am" ? "am" : lang;
      const r = await fetch(`https://api.telegram.org/bot${bt.token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: c.chat, text: ST[tl].tg(dv.label, ip, tm, ST[tl].K[kind][2] + " — " + ST[tl].K[kind][3]), disable_web_page_preview: true }) });
      out.tg = r.ok;
    }
  } catch (e) {}
  return out;
}
async function accountEvent(req, res, user, b, lang) {
  const uid = user.localId, kind = b.act === "pw" ? "pw" : "logout", now = Date.now();
  if (L.limited("ev:" + kind + ":" + uid, 3, 10 * 60e3)) return res.status(200).json({ ok: true, skip: 1 });
  if (kind === "pw" && !(+user.passwordUpdatedAt > now - 10 * 60e3)) return res.status(200).json({ ok: false, error: "nochange" });
  const dv = device(String(req.headers["user-agent"] || "").slice(0, 300)), ip = L.ip(req).slice(0, 60);
  return res.status(200).json(await notifyUser(user, kind, lang, dv, ip, "ev"));
}
async function signinAlert(req, res, user, b, lang) {
  const uid = user.localId, did = String(b.did || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
  if (did.length < 16) return res.status(200).json({ ok: false, error: "did" });
  if (L.limited("si:" + uid, 6, 10 * 60e3)) return res.status(200).json({ ok: true, skip: 1 });
  const ua = String(req.headers["user-agent"] || "").slice(0, 300), dv = device(ua), ip = L.ip(req).slice(0, 60), now = Date.now();
  const key = crypto.createHash("sha256").update(uid + ":" + did).digest("hex").slice(0, 24);
  const list = (await F.db("GET", "sys/devices/" + uid).catch(() => null)) || {};
  const fresh = b.ev === "login" && +user.lastLoginAt > now - 5 * 60e3;
  if (list[key]) {
    await F.db("PATCH", `sys/devices/${uid}/${key}`, { last: now, ip }).catch(() => {});
    if (fresh) return res.status(200).json(await notifyUser(user, "login", lang, dv, ip, key));
    return res.status(200).json({ ok: true, known: true });
  }
  const first = !Object.keys(list).length;
  await F.db("PUT", `sys/devices/${uid}/${key}`, { dev: dv.label, ip, first: now, last: now });
  const old = Object.entries(list).sort((a, z) => (z[1].last || 0) - (a[1].last || 0)).slice(19);
  if (old.length) await F.db("PATCH", "", Object.fromEntries(old.map(([k]) => [`sys/devices/${uid}/${k}`, null]))).catch(() => {});
  if (first && !fresh) return res.status(200).json({ ok: true, first: true });
  return res.status(200).json(await notifyUser(user, first ? "login" : "newdev", lang, dv, ip, key));
}


/* ---- ስልክ/Gmail → መግቢያ (loginMap ለሕዝብ አይነበብም፤ እዚህ በሰርቨር ብቻ) ---- */
const FBK = process.env.FB_KEY || "AIzaSyC2aRYreA3BSwnyGNeeSabTdTDgDO8CMdE";
function h53(s, sd) { let a = 0xdeadbeef ^ sd, b = 0x41c6ce57 ^ sd; for (let i = 0, c; i < s.length; i++) { c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return 4294967296 * (2097151 & b) + (a >>> 0); }
const mapKey = p => "p" + h53(p, 1).toString(36) + h53(p, 2).toString(36);
async function mapRate(req, max) {
  const ip = L.ip(req), k = crypto.createHash("sha256").update(ip + ":lm").digest("hex").slice(0, 20), now = Date.now();
  if (L.limited("lm:" + ip, Math.ceil(max / 3), 10 * 60e3)) return false;
  const path = "sys/rl/lm/" + k, cur = await F.db("GET", path).catch(() => null);
  const fresh = !cur || now - (+cur.t || 0) > 3600e3, n = fresh ? 1 : (+cur.n || 0) + 1;
  if (!fresh && n > max) return false;
  await F.db("PUT", path, { n, t: fresh ? now : +cur.t }).catch(() => {});
  return true;
}
async function mapApi(req, res, b) {
  const id = String(b.id || "").trim().toLowerCase();
  if (id.length < 5 || id.length > 120) return res.status(400).json({ ok: false });
  if (!(await mapRate(req, b.act === "lmap" ? 30 : 60))) return res.status(429).json({ ok: false, error: "TOO_MANY_ATTEMPTS_TRY_LATER" });
  const m = await F.db("GET", "loginMap/" + mapKey(id)).catch(() => null);
  if (b.act === "lchk") {
    let mine = false;
    if (m && m.u && L.bearer(req)) { const u = await L.verifyUser(L.bearer(req)).catch(() => null); mine = !!(u && u.localId === m.u); }
    return res.status(200).json({ ok: true, taken: !!(m && m.e), mine });
  }
  const pass = String(b.pass || "");
  if (!m || !m.e || !pass || pass.length > 200) return res.status(200).json({ ok: false, error: "INVALID_LOGIN_CREDENTIALS" });
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + FBK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: m.e, password: pass, returnSecureToken: true }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const msg = (d.error && d.error.message) || "ERR"; return res.status(200).json({ ok: false, error: /TOO_MANY/.test(msg) ? "TOO_MANY_ATTEMPTS_TRY_LATER" : /DISABLED/.test(msg) ? "USER_DISABLED" : "INVALID_LOGIN_CREDENTIALS" }); }
  return res.status(200).json({ ok: true, d });
}

async function handler(req, res) {
  if (req.method === "GET" && req.query && req.query.secure) return secureGet(req, res);
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
  try {
    { const b0 = L.body(req); if (b0 && (b0.act === "lmap" || b0.act === "lchk")) return await mapApi(req, res, b0); }
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const uid = user.localId, b = L.body(req), now = Date.now(), lang = b.lang === "en" ? "en" : "am";
    const email = String(user.email || "").toLowerCase(), real = email && !FAKE.test(email);
    const mailOn = !!(process.env.RESEND_KEY || process.env.BREVO_KEY);

    if (b.act === "signin") return signinAlert(req, res, user, b, lang);
    if (b.act === "logout" || b.act === "pw") return accountEvent(req, res, user, b, lang);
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
module.exports.signinHtml = signinHtml;
module.exports.securePage = securePage;
module.exports.device = device;
