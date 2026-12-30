// ደቦ ሀብ — ሰርቨሩ በራሱ የሚሰራው ጠባቂ (በየ 5 ደቂቃ በ cron-job.org ይጠራል)፦
//   https://debohub.com/api/watch?run=1
// 1) ራስ-ሰር Deposit፦ BEP-20 USDT በብሎክቼይን ተፈትሾ በራሱ Wallet ውስጥ ይገባል (Owner Panel ክፍት ባይሆንም)
// 2) አዲስ ግዢ/ሽያጭ/ማውጣት/KYC ሲኖር ለኦነር በቴሌግራም እና በስልክ ኖቲፊኬሽን ያሳውቃል (ከደንበኛው ስልክ ባይላክም)
// 3) በየቀኑ የሁሉንም ደንበኞች ባላንስ ቅጂ (backup) ወደ ኦነር ቴሌግራም ይልካል — ዳታቤዝ ቢበላሽ ማረጋገጫ ይኖራል
// Env፦ FIREBASE_SA (ግዴታ)፣ TG_TOKEN፣ (አማራጭ) CRON_SECRET
const L = require("./_lib");
const F = require("./_fb");

const USDT = "0x55d398326f99059fF775485246999027B3197955";
const TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const DEF_ADDR = "0x6ac6b4c22a8ff5debddc5b5baa4aa6316247c7d1";
const RPC = ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com", "https://bsc-dataseed1.defibit.io", "https://bsc-dataseed1.ninicoin.io", "https://1rpc.io/bnb"];
const CH = 2000, EXP = 3 * 3600 * 1000, E18 = 100000000000000n;
const f2 = n => (+n || 0).toFixed(2);
const nid = now => "n" + now.toString(36) + Math.random().toString(36).slice(2, 5);

async function rpc(method, params) {
  let last;
  for (const u of RPC) {
    try {
      const c = new AbortController(), to = setTimeout(() => c.abort(), 9000);
      const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: c.signal });
      clearTimeout(to);
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || "rpc");
      return j.result;
    } catch (e) { last = e; }
  }
  throw last || new Error("rpc");
}
async function depAddr() {
  try {
    const d = await F.db("GET", "settings/depNets"), list = Array.isArray(d) ? d : Object.values(d || {});
    const b = list.find(n => n && n.addr && String(n.id || n.name || "").toLowerCase().includes("bsc"));
    if (b && /^0x[a-fA-F0-9]{40}$/.test(b.addr)) return b.addr.toLowerCase();
  } catch (e) {}
  return DEF_ADDR;
}
function bonusProg(w, cents, uid, up, now, need) {
  if (!((+w.lock || 0) > 0)) return;
  const v = (+w.bvol || 0) + cents; up[`wallets/${uid}/bvol`] = v;
  if (v >= (+w.bneed || need)) {
    up[`wallets/${uid}/lock`] = 0;
    up[`ledger/${uid}/bunlock`] = { t: "bonus_unlock", amt: 0, ts: now, note: "Bonus unlocked" };
    up[`notices/${uid}/${nid(now)}`] = { ts: now, t: "🔓 Bonus", m: "🔓 " + (+w.lock / 100).toFixed(2) + " USDT bonus ተከፍቷል — አሁን ማውጣት ይችላሉ።", te: "🔓 Bonus", me: "🔓 " + (+w.lock / 100).toFixed(2) + " USDT bonus unlocked — you can withdraw it now.", go: "w" };
  }
}
async function handleLog(l, out) {
  const key = l.transactionHash.slice(2) + "_" + parseInt(l.logIndex, 16), now = Date.now();
  if (await F.db("GET", "depDone/" + key).catch(() => null)) return;
  const val = BigInt(l.data), from = "0x" + String(l.topics[1]).slice(26), exact = (val % E18 === 0n), units = Number(val / E18);
  const unm = async why => { await F.claimOnce("depDone/" + key, { st: "unmatched", why, units, from, tx: l.transactionHash, ts: now }); out.unmatched++; };
  if (!exact || units <= 0 || units > 1e12) return unm("amount");
  const cl = await F.db("GET", "depAmt/" + units).catch(() => null);
  if (!cl || !cl.u || !cl.r) return unm("noreq");
  const rq = await F.db("GET", `depReq/${cl.u}/${cl.r}`).catch(() => null);
  if (!rq || rq.st !== "pending" || +rq.units !== units) return unm("req");
  if (!(await F.claimOnce("depDone/" + key, { st: "busy", ts: now }))) return;
  try {
    const w = (await F.db("GET", "wallets/" + cl.u)) || {}, cfg = (await F.db("GET", "settings").catch(() => null)) || {};
    const cents = Math.floor(units / 100), up = {}, k = "da" + now.toString(36) + Math.random().toString(36).slice(2, 5);
    bonusProg(w, cents, cl.u, up, now, Math.round((parseFloat(cfg.bonusNeed) || 50) * 100));
    up[`wallets/${cl.u}/bal`] = (+w.bal || 0) + cents;
    up[`ledger/${cl.u}/${k}`] = { t: "deposit", amt: cents, ts: now, note: "Auto · BEP-20" };
    up[`depReq/${cl.u}/${cl.r}/st`] = "done"; up[`depReq/${cl.u}/${cl.r}/decidedAt`] = now; up[`depReq/${cl.u}/${cl.r}/tx`] = l.transactionHash; up["depAmt/" + units] = null;
    up["depDone/" + key] = { st: "done", u: cl.u, r: cl.r, amt: cents, units, from, tx: l.transactionHash, ts: now, by: "server" };
    up[`notices/${cl.u}/${nid(now)}`] = { ts: now, t: "✅ USDT ገብቷል", m: "✅ " + f2(cents / 100) + " USDT ወደ Wallet ገብቷል (ራስ-ሰር ማስገባት)", te: "✅ USDT received", me: "✅ " + f2(cents / 100) + " USDT was added to your Wallet (auto deposit)", go: "w" };
    up[`audit/${now}-srv${Math.random().toString(36).slice(2, 6)}`] = { ts: now, by: "server", role: "server", act: "ራስ-ሰር Deposit", detail: (cl.u + " · " + f2(cents / 100) + " USDT · " + l.transactionHash).slice(0, 200) };
    await F.db("PATCH", "", up);
    out.credited++;
    const usr = await F.db("GET", "users/" + cl.u).catch(() => null) || {};
    await F.pushTo(cl.u, "ደቦ — USDT ገብቷል", "✅ " + f2(cents / 100) + " USDT ወደ Wallet ገብቷል", F.SITE + "/", "Debo — USDT received", "✅ " + f2(cents / 100) + " USDT was added to your Wallet");
    await F.tgOwner("⚡ ራስ-ሰር Deposit ገብቷል\n💰 " + f2(cents / 100) + " USDT (BEP-20)\n👤 " + (usr.name || "") + " " + (usr.phone || "") + "\n🔗 https://bscscan.com/tx/" + l.transactionHash);
  } catch (e) {
    await F.db("DELETE", "depDone/" + key).catch(() => {});
    throw e;
  }
}
async function scanChain(out) {
  if (await F.db("GET", "settings/autoDepOff").catch(() => null)) { out.chain = "off"; return; }
  const A = await depAddr(), topic = "0x" + "0".repeat(24) + A.slice(2);
  const latest = parseInt(await rpc("eth_blockNumber", []), 16) - 5;
  const sb = await F.db("GET", "depState/blk").catch(() => null);
  let from = sb ? (+sb + 1) : latest - 1500, n = 0;
  if (from < latest - 600000) from = latest - 600000;
  while (from <= latest && n < 15) {
    const to = Math.min(from + CH - 1, latest);
    const logs = await rpc("eth_getLogs", [{ address: USDT, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [TOPIC, null, topic] }]);
    for (const l of logs || []) await handleLog(l, out);
    await F.db("PUT", "depState/blk", to);
    from = to + 1; n++;
  }
  out.blk = latest; out.chain = "ok";
  // ጊዜው ያለፈባቸው (3 ሰዓት) ጥያቄዎች
  const C = (await F.db("GET", "depAmt").catch(() => null)) || {}, now = Date.now(), up = {};
  for (const [u, c] of Object.entries(C)) {
    if (!c || !(+c.ts) || now - c.ts < EXP) continue;
    const q = await F.db("GET", `depReq/${c.u}/${c.r}`).catch(() => null);
    if (q && q.st === "pending") up[`depReq/${c.u}/${c.r}/st`] = "expired";
    up["depAmt/" + u] = null;
  }
  if (Object.keys(up).length) await F.db("PATCH", "", up);
}

// ከመጨረሻው ፍተሻ በኋላ የገቡ አዲስ ጥያቄዎች
async function since(path, last) {
  let d = null;
  try { d = await F.db("GET", path, undefined, 'orderBy="ts"&startAt=' + (last + 1) + "&limitToLast=60"); }
  catch (e) { const all = (await F.db("GET", path, undefined, 'orderBy="$key"&limitToLast=150').catch(() => null)) || {}; d = Object.fromEntries(Object.entries(all).filter(([, v]) => v && +v.ts > last)); }
  return Object.entries(d || {}).map(([id, v]) => Object.assign({ id }, v)).filter(v => v && +v.ts > last);
}
async function digest(out) {
  const now = Date.now();
  const last = +(await F.db("GET", "sys/watchTs").catch(() => 0)) || (now - 10 * 60e3);
  const lines = [], en = [];
  const ord = (await since("orders", last)).filter(o => o.status === "pending");
  ord.forEach(o => { lines.push(`🛒 ግዢ #${o.orderId || o.id} · ${o.usdt} USDT · ${o.etb || ""} ብር · ${o.userName || o.name || ""}`); en.push(`🛒 Buy #${o.orderId || o.id} · ${o.usdt} USDT · ${o.etb || ""} ETB`); });
  const so = (await since("sellOrders", last)).filter(o => !o.status || o.status === "pending");
  so.forEach(o => { lines.push(`💱 ሽያጭ #${o.id} · ${o.usdt} USDT · ${o.name || ""}`); en.push(`💱 Sell #${o.id} · ${o.usdt} USDT`); });
  const ky = (await since("kyc", last)).filter(k => k.status === "pending");
  ky.forEach(k => { lines.push(`🪪 KYC · ${k.name || ""}`); en.push(`🪪 KYC · ${k.name || ""}`); });
  const dp = (await since("disputes", last)).filter(d => !d.status || d.status === "open");
  dp.forEach(d => { lines.push(`⚠️ ቅሬታ/ክርክር · #${d.orderId || d.id} · ${String(d.reason || "").slice(0, 60)}`); en.push(`⚠️ Dispute · #${d.orderId || d.id}`); });
  // Wallet ማስገባት/ማውጣት (በእጅ)
  try {
    const wr = (await F.db("GET", "walletReq").catch(() => null)) || {};
    for (const [uid, rs] of Object.entries(wr)) for (const [rid, r] of Object.entries(rs || {})) {
      if (r && r.status === "pending" && +r.ts > last) { lines.push(`${r.type === "withdraw" ? "⬆️ ማውጣት" : "⬇️ ማስገባት"} · ${f2((+r.amt || 0) / 100)} USDT`); en.push(`${r.type === "withdraw" ? "⬆️ Withdrawal" : "⬇️ Deposit"} · ${f2((+r.amt || 0) / 100)} USDT`); }
    }
  } catch (e) {}
  await F.db("PUT", "sys/watchTs", now);
  out.newItems = lines.length;
  if (!lines.length) return;
  const text = "🔔 ደቦ — አዲስ ጥያቄዎች (" + lines.length + ")\n\n" + lines.slice(0, 25).join("\n") + (lines.length > 25 ? "\n…" : "") + "\n\n👉 https://debohub.com/owner";
  out.tg = await F.tgOwner(text);
  out.push = await F.pushOwners("ደቦ — አዲስ ጥያቄ (" + lines.length + ")", lines.slice(0, 3).join("\n"), F.SITE + "/owner", "Debo — new requests (" + en.length + ")", en.slice(0, 3).join("\n"));
}

// በየቀኑ (ከጠዋቱ 2 ሰዓት በኋላ በኢትዮጵያ ሰዓት) የባላንስ ቅጂ ወደ ቴሌግራም
async function backup(out) {
  const now = Date.now(), et = new Date(now + 3 * 3600e3), day = et.toISOString().slice(0, 10);
  if (et.getUTCHours() < 8) return;
  if ((await F.db("GET", "sys/backupDay").catch(() => null)) === day) return;
  if (!(process.env.TG_TOKEN || "").trim()) return;
  await F.db("PUT", "sys/backupDay", day);
  const [w, users, wr] = await Promise.all([F.db("GET", "wallets").catch(() => ({})), F.db("GET", "users", undefined, "shallow=false").catch(() => ({})), F.db("GET", "walletReq").catch(() => ({}))]);
  const rows = []; let total = 0;
  for (const [uid, x] of Object.entries(w || {})) {
    const bal = +((x || {}).bal) || 0; if (!bal && !(+((x || {}).lock))) continue;
    const u = (users || {})[uid] || {};
    total += bal;
    rows.push({ uid, name: u.name || "", phone: u.phone || u.realPhone || "", usdt: +(bal / 100).toFixed(2), bonusLocked: +((+((x || {}).lock) || 0) / 100).toFixed(2) });
  }
  rows.sort((a, b) => b.usdt - a.usdt);
  const pend = [];
  for (const [uid, rs] of Object.entries(wr || {})) for (const [rid, r] of Object.entries(rs || {})) if (r && r.status === "pending") pend.push({ uid, rid, type: r.type, usdt: +((+r.amt || 0) / 100).toFixed(2), ts: new Date(+r.ts || 0).toISOString() });
  const file = JSON.stringify({ site: "debohub.com", date: day, createdAt: new Date(now).toISOString(), customers: rows.length, totalUSDT: +(total / 100).toFixed(2), wallets: rows, pendingWalletRequests: pend }, null, 1);
  out.backup = await F.tgOwnerFile(`debo-balances-${day}.json`, file, `🗄 የደቦ ዕለታዊ የባላንስ ቅጂ — ${day}\n👥 ${rows.length} ደንበኞች · 💰 ${f2(total / 100)} USDT\nዳታቤዝ ቢበላሽ ይህ ፋይል ማረጋገጫ ነው — ያስቀምጡት።`);
}

module.exports = async (req, res) => {
  const q = req.query || {};
  // ---- የኦነር ፍተሻ ----
  if (q.test) {
    const idToken = L.bearer(req), user = await L.verifyUser(idToken);
    if (!user || !(await L.isAdmin(user.localId, idToken))) return res.status(403).json({ ok: false });
    const info = { sa: F.hasSA(), tg: !!(process.env.TG_TOKEN || "").trim(), db: false, last: null, chain: "" };
    if (info.sa) {
      try { info.last = await F.db("GET", "sys/watchLast"); info.db = true; } catch (e) { info.dbError = e.message; }
    }
    try { info.block = parseInt(await rpc("eth_blockNumber", []), 16); info.chain = "ok"; } catch (e) { info.chain = e.message; }
    return res.status(200).json({ ok: info.sa && info.db, info });
  }
  if (!q.run) return res.status(400).json({ ok: false });
  if (process.env.CRON_SECRET && q.key !== process.env.CRON_SECRET) return res.status(403).json({ ok: false });
  if (!F.hasSA()) { console.error("watch: FIREBASE_SA missing"); return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" }); }

  const out = { credited: 0, unmatched: 0, newItems: 0, errors: [] }, now = Date.now();
  try {
    const lr = +(await F.db("GET", "sys/watchRun").catch(() => 0)) || 0;
    if (now - lr < 60e3) return res.status(200).json({ ok: true, skipped: "too soon" });
    await F.db("PUT", "sys/watchRun", now);
  } catch (e) { return res.status(500).json({ ok: false, error: e.message }); }

  for (const [name, fn] of [["chain", scanChain], ["digest", digest], ["backup", backup]]) {
    try { await fn(out); } catch (e) { out.errors.push(name + ": " + e.message); console.error("watch " + name + ":", e.message); }
  }
  await F.db("PUT", "sys/watchLast", { ts: now, credited: out.credited, unmatched: out.unmatched, newItems: out.newItems, blk: out.blk || 0, chain: out.chain || "", errors: out.errors.slice(0, 5) }).catch(() => {});
  return res.status(200).json(Object.assign({ ok: !out.errors.length }, out));
};
