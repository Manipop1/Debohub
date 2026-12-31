// ደቦ — የ Escrow ሞተር (በሰርቨር ላይ፣ በየደቂቃው + ትዕዛዝ ሲፈጠር ወዲያውኑ)
// ደንበኞች እርስ በርስ ሲገበያዩ፦ የሻጩ USDT ይቆለፋል → ገዢው ይከፍላል → ሻጩ «ልቀቅ» ሲል ለገዢው ይገባል።
// ድርብ ክፍያ እንዳይኖር እያንዳንዱ የገንዘብ እንቅስቃሴ በ ETag (compare-and-set) ይጠበቃል፤ በመሃል ቢቋረጥ በሚቀጥለው ዙር ይጨርሳል።
const crypto = require("crypto");
const L = require("./_lib");
const F = require("./_fb");

const PAY_MIN = 30;            // ገዢው ለመክፈል ያለው ጊዜ (ደቂቃ)
const LATE_MIN = 60;           // ከ «ከፍያለሁ» በኋላ ሻጩ ካልለቀቀ ኦነሩ የሚነገረው
const FINAL = { released: 1, returned: 1 };
const f2 = c => ((+c || 0) / 100).toFixed(2);

async function rawGet(path) {
  const r = await fetch(`${L.FB_URL}/${path}.json?access_token=${await F.token()}`, { headers: { "X-Firebase-ETag": "true" } });
  if (!r.ok) throw new Error("get " + path + " " + r.status);
  return { val: await r.json(), etag: r.headers.get("etag") };
}
async function rawPut(path, val, etag) {
  const r = await fetch(`${L.FB_URL}/${path}.json?access_token=${await F.token()}`, { method: "PUT", headers: { "content-type": "application/json", "if-match": etag }, body: JSON.stringify(val) });
  if (r.status === 412) return false;
  if (!r.ok) throw new Error("put " + path + " " + r.status);
  return true;
}
// በ ETag የተጠበቀ ለውጥ፦ fn(old) → new (ወይም undefined = አትቀይር)
async function cas(path, fn, tries) {
  for (let i = 0; i < (tries || 6); i++) {
    const { val, etag } = await rawGet(path);
    const nv = fn(val);
    if (nv === undefined) return { ok: false, val };
    if (await rawPut(path, nv, etag)) return { ok: true, val: nv, old: val };
  }
  throw new Error("busy " + path);
}
function note(u, am, en, go) {
  const now = Date.now(), id = "n" + now.toString(36) + crypto.randomBytes(2).toString("hex");
  return { [`notices/${u}/${id}`]: { ts: now, t: am.split(/[።\n]/)[0].trim().slice(0, 90), m: am.slice(0, 600), te: en.split(/[.\n]/)[0].trim().slice(0, 90), me: en.slice(0, 600), go: go || "h" } };
}
const push = (u, am, en) => F.pushTo(u, "ደቦ P2P", am, F.SITE + "/", "Debo P2P", en).catch(() => 0);

// የሻጩን wallet በአቶሚክ መንገድ መቀየር (ምልክቱ k ደግሞ እንዳይደገም)
async function walletApply(uid, delta, k) {
  let short = false;
  const r = await cas("wallets/" + uid, w => {
    w = w && typeof w === "object" ? w : {};
    if (w.escApplied && w.escApplied[k]) return undefined;           // ቀድሞ ተፈጽሟል
    const bal = Math.round(+w.bal || 0);
    if (delta < 0 && bal + delta < 0) { short = true; return undefined; }
    const now = Date.now(), keep = {};
    for (const [x, t] of Object.entries(w.escApplied || {})) if (now - (+t || 0) < 3 * 864e5) keep[x] = +t || now;   // የቆዩትን ምልክቶች (ከ3 ቀን በላይ) ያጸዳል
    keep[k] = now;
    return Object.assign({}, w, { bal: bal + delta, escApplied: keep });
  });
  if (r.ok) return "applied";
  return short ? "short" : "already";
}


// የማስታወቂያውን የቀረ መጠን ማስተካከል (ሲቆለፍ ይቀንሳል፣ ሲመለስ ይጨምራል) — አንዴ ብቻ
async function adAdjust(ad, delta, mark) {
  if (!(await F.claimOnce(`adDec/${ad}/${mark}`, Date.now()))) return false;
  await cas("ads/" + ad, a => {
    if (!a || typeof a !== "object") return undefined;                      // ማስታወቂያው ተሰርዟል
    const left = Math.max(0, Math.round(+a.usdtC || 0) + delta);
    const st = left <= 0 ? "done" : (a.status === "done" ? "active" : a.status);
    return Object.assign({}, a, { usdtC: left, status: st });
  }).catch(() => {});
  return true;
}

// የሻጭ ስታቲስቲክስ (የተጠናቀቁ ግብይቶች እና መቶኛ) — አንዴ ብቻ
async function stat(uid, key, mark) {
  if (!(await F.claimOnce(`statMark/${uid}/${mark}`, Date.now()))) return;
  await cas("sellerStats/" + uid, x => { x = x && typeof x === "object" ? x : {}; return Object.assign({}, x, { [key]: (+x[key] || 0) + 1, ts: Date.now() }); }).catch(() => {});
}
// ===== መቆለፍ (ትዕዛዝ ሲፈጠር) =====
async function lock(ad, b, o, e) {
  const c = Math.round(+o.usdtC), s = o.seller, now = Date.now();
  if (!(c > 0) || !s || s === b) return "skip";
  const k = "L" + crypto.createHash("sha1").update(ad + "|" + b + "|" + o.ts).digest("hex").slice(0, 12);
  // 1) የ escrow ቦታውን መያዝ (ሌላ ሂደት ቀድሞ ከያዘው አይደገምም)
  const claimed = await cas(`escrow/${ad}/${b}`, old => {
    if (old && old.k === k) return undefined;
    if (old && old.st && !FINAL[old.st]) return undefined;                // ሌላ ገና ያላለቀ escrow አለ
    return { st: "locking", usdtC: c, seller: s, buyer: b, ts: now, ots: +o.ts || now, k };
  });
  const cur = claimed.ok ? claimed.val : claimed.val;
  if (!cur || cur.k !== k || cur.st !== "locking") return "busy";
  if (claimed.ok && claimed.old && FINAL[claimed.old.st]) await F.db("PUT", `escrowLog/${ad}_${b}_${claimed.old.ts || now}`, claimed.old).catch(() => {});
  // 2) ከሻጩ ላይ መቀነስ
  const w = await walletApply(s, -c, k);
  if (w === "short") {
    const up = { [`escrow/${ad}/${b}`]: null, [`adOrders/${ad}/${b}/status`]: "rejected", [`adOrders/${ad}/${b}/why`]: "seller_balance" };
    Object.assign(up, note(b, "❌ ትዕዛዙ አልተሳካም — የሻጩ USDT በቂ አይደለም፤ ሌላ ማስታወቂያ ይምረጡ", "❌ Order failed — the seller does not have enough USDT; please choose another ad"));
    await F.db("PATCH", "", up);
    return "short";
  }
  // 3) ተቆልፏል
  const up = { [`escrow/${ad}/${b}/st`]: "held", [`escrow/${ad}/${b}/heldAt`]: now, [`ledger/${s}/${k}`]: { t: "esc_hold", amt: -c, ts: now, note: "ለትዕዛዝ በ Escrow ተቆልፏል" } };
  Object.assign(up, note(b, `🔒 ${f2(c)} USDT በ Escrow ተቆልፏል — አሁን በደህና መክፈል ይችላሉ። ሻጩ ብሩ መድረሱን ሲያረጋግጥ USDT በራሱ ወደ Wallet ይገባል።`, `🔒 ${f2(c)} USDT is locked in escrow — you can now pay safely. When the seller confirms your payment, the USDT goes into your Wallet automatically.`));
  Object.assign(up, note(s, `🆕 አዲስ ትዕዛዝ፦ ${f2(c)} USDT በ Escrow ተቆልፏል። ብሩ ወደ ሂሳብዎ ሲገባ ብቻ «ልቀቅ» ይጫኑ።`, `🆕 New order: ${f2(c)} USDT is locked in escrow. Only tap «Release» once the money is in your account.`));
  await F.db("PATCH", "", up);
  await adAdjust(ad, -c, k);
  await stat(s, "total", k);
  push(s, `🆕 አዲስ ትዕዛዝ — ${f2(c)} USDT`, `🆕 New order — ${f2(c)} USDT`);
  return "held";
}

// ===== መልቀቅ / መመለስ =====
async function settle(ad, b, mode, by, setOrder) {
  const now = Date.now();
  const claimed = await cas(`escrow/${ad}/${b}`, e => {
    if (!e || (e.st !== "held" && !(e.st === "settling" && e.mode === mode))) return undefined;
    if (e.st === "settling") return e;                                    // ያልተጨረሰ — እንጨርሰው
    return Object.assign({}, e, { st: "settling", mode, by: by || "auto", sAt: now, sk: (mode === "release" ? "R" : "B") + crypto.randomBytes(5).toString("hex") });
  });
  const e = claimed.val;
  if (!e || e.st !== "settling" || e.mode !== mode) return false;
  const c = Math.round(+e.usdtC), to = mode === "release" ? e.buyer : e.seller, k = e.sk;
  await walletApply(to, c, k);
  const up = {
    [`escrow/${ad}/${b}/st`]: mode === "release" ? "released" : "returned", [`escrow/${ad}/${b}/at`]: now,
    [`ledger/${to}/${k}`]: { t: mode === "release" ? "esc_in" : "esc_back", amt: c, ts: now, note: mode === "release" ? "ከ Escrow ተለቋል" : "ከ Escrow ተመልሷል" }
  };
  if (setOrder) up[`adOrders/${ad}/${b}/status`] = mode === "release" ? "released" : "cancelled";
  if (mode === "release") {
    Object.assign(up, note(e.buyer, `✅ ${f2(c)} USDT ከ Escrow ወደ Wallet ገብቷል — ግብይቱ ተጠናቋል።`, `✅ ${f2(c)} USDT moved from escrow into your Wallet — the trade is complete.`, "w"));
    Object.assign(up, note(e.seller, `✅ ትዕዛዙ ተጠናቋል — ${f2(c)} USDT ለገዢው ተለቋል።`, `✅ Order completed — ${f2(c)} USDT released to the buyer.`, "w"));
  } else {
    Object.assign(up, note(e.seller, `↩ ${f2(c)} USDT ከ Escrow ወደ Wallet ተመልሷል።`, `↩ ${f2(c)} USDT returned from escrow to your Wallet.`, "w"));
    Object.assign(up, note(e.buyer, "ትዕዛዙ ተሰርዟል — USDT ለሻጩ ተመልሷል።", "Order cancelled — the USDT went back to the seller."));
  }
  await F.db("PATCH", "", up);
  if (mode === "return" && e.k) await adAdjust(ad, c, e.k + "_r");
  if (mode === "release" && e.k) await stat(e.seller, "done", e.k + "_d");
  if (mode === "release") push(e.buyer, `✅ ${f2(c)} USDT ወደ Wallet ገብቷል`, `✅ ${f2(c)} USDT added to your Wallet`);
  return true;
}

// ===== አንድ ትዕዛዝ ማስኬድ =====
const pmOf = a => [15, 30, 45, 60].includes(+(a && a.payMin)) ? +a.payMin : PAY_MIN;
async function one(ad, b, o, e, now, pm) {
  if (!o || !o.status || !(+o.usdtC > 0)) return "skip";
  const st = o.status;
  const fresh = !e || (FINAL[e.st] && (+o.ts || 0) > (+e.ots || +e.ts || 0));
  if (fresh) return (st === "pending" || st === "paid") ? lock(ad, b, o, e) : "skip";
  if (e.st === "locking") return now - (+e.ts || 0) > 20e3 ? lock(ad, b, o, e) : "wait";
  if (e.st === "settling") return settle(ad, b, e.mode, e.by, e.mode === "return");
  if (e.st !== "held") return "skip";
  if (st === "released") return settle(ad, b, "release", "seller", false);
  if (st === "cancelled") return settle(ad, b, "return", "buyer", false);
  if (st === "rejected") {
    if (o.paidAt) return dispute(ad, b, o, e, "seller_reject_after_paid");    // ከተከፈለ በኋላ ውድቅ = ክርክር
    return settle(ad, b, "return", "seller", false);
  }
  if (st === "pending" && now - (+o.ts || 0) > (pm || PAY_MIN) * 60e3) return settle(ad, b, "return", "timeout", true);
  if (st === "dispute") return dispute(ad, b, o, e, o.disputeBy || "party");
  if (st === "paid" && now - (+o.paidAt || +o.ts || 0) > LATE_MIN * 60e3 && !e.late) {
    await F.db("PATCH", `escrow/${ad}/${b}`, { late: now });
    F.tgOwner(`⏰ ደቦ P2P፦ ገዢው ከከፈለ ${LATE_MIN} ደቂቃ አልፏል፤ ሻጩ ገና አልለቀቀም\nትዕዛዝ፦ ${ad} / ${b}\n${f2(e.usdtC)} USDT · ${o.etb || ""} ብር\nOwner Panel → P2P ይመልከቱ።`).catch(() => {});
    await F.db("PATCH", "", note(e.seller, "⏰ ገዢው ከፍያለሁ ብሏል — ብሩ ደርሶዎት ከሆነ እባክዎ USDT ይልቀቁ፤ ካልደረሰዎ «ችግር አለ» ይጫኑ።", "⏰ The buyer says they paid — if you received the money please release the USDT; if not, tap «Report a problem».")).catch(() => {});
    return "late";
  }
  return "wait";
}
async function dispute(ad, b, o, e, why) {
  if (e.dispute) return "dispute";
  const now = Date.now();
  const up = { [`escrow/${ad}/${b}/dispute`]: { ts: now, why }, [`adOrders/${ad}/${b}/status`]: "dispute" };
  Object.assign(up, note(e.buyer, "⚖️ ትዕዛዙ ወደ ደቦ ቡድን ተልኳል። USDT በ Escrow ተጠብቆ ይቆያል፤ ቡድናችን ሁለቱንም ወገን አይቶ ይወስናል።", "⚖️ This order was sent to the Debo team. The USDT stays safe in escrow; our team will review both sides and decide."));
  Object.assign(up, note(e.seller, "⚖️ ትዕዛዙ ወደ ደቦ ቡድን ተልኳል። USDT በ Escrow ተጠብቆ ይቆያል፤ ቡድናችን ሁለቱንም ወገን አይቶ ይወስናል።", "⚖️ This order was sent to the Debo team. The USDT stays safe in escrow; our team will review both sides and decide."));
  await F.db("PATCH", "", up);
  F.tgOwner(`⚖️ ደቦ P2P ክርክር\nምክንያት፦ ${why}\nትዕዛዝ፦ ${ad} / ${b}\n${f2(e.usdtC)} USDT · ${o.etb || ""} ብር\nደረሰኝ፦ ${o.rc ? "አለ" : "የለም"}${o.txId ? " · TxID " + o.txId : ""}\nOwner Panel → P2P ውስጥ «ለገዢ ልቀቅ» ወይም «ለሻጭ መልስ» ይምረጡ።`).catch(() => {});
  return "dispute";
}

// ===== ሁሉንም ማስኬድ (cron) =====
async function tick(out) {
  const now = Date.now();
  let from = await F.db("GET", "settings/escrowFrom").catch(() => null);
  if (!from) { from = now; await F.db("PUT", "settings/escrowFrom", from).catch(() => {}); }
  const [OR, ES, AD] = await Promise.all([F.db("GET", "adOrders").catch(() => ({})), F.db("GET", "escrow").catch(() => ({})), F.db("GET", "ads").catch(() => ({}))]);
  let n = 0; const res = {};
  for (const [ad, x] of Object.entries(OR || {})) {
    if (!x || typeof x !== "object") continue;
    for (const [b, o] of Object.entries(x)) {
      if (!o || typeof o !== "object" || (+o.ts || 0) < from) continue;
      const e = (ES && ES[ad] && ES[ad][b]) || null;
      if (e && FINAL[e.st] && !((+o.ts || 0) > (+e.ots || +e.ts || 0))) continue;
      if (++n > 60) break;
      try { const r = await one(ad, b, o, e, now, pmOf(AD && AD[ad])); res[r] = (res[r] || 0) + 1; } catch (er) { (out.errors = out.errors || []).push("esc " + ad + "/" + b + ": " + er.message); }
    }
  }
  if (out) out.escrow = res;
  return res;
}
// አንድ ትዕዛዝ ብቻ (ትዕዛዝ ሲፈጠር/ሲቀየር ወዲያውኑ)
async function kick(ad, b) {
  if (!/^[\w-]{6,80}$/.test(ad) || !/^[\w-]{6,64}$/.test(b)) return "bad";
  const [o, e, a] = await Promise.all([F.db("GET", `adOrders/${ad}/${b}`).catch(() => null), F.db("GET", `escrow/${ad}/${b}`).catch(() => null), F.db("GET", `ads/${ad}`).catch(() => null)]);
  return one(ad, b, o, e, Date.now(), pmOf(a));
}
module.exports = { tick, kick, settle, lock, one, PAY_MIN };
