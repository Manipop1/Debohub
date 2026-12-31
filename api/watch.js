// ደቦ ሀብ — ሰርቨሩ በራሱ የሚሰራው ጠባቂ (በየ 5 ደቂቃ በ cron-job.org ይጠራል)፦
//   https://debohub.com/api/watch?run=1
// 1) ራስ-ሰር Deposit፦ BEP-20 USDT በብሎክቼይን ተፈትሾ በራሱ Wallet ውስጥ ይገባል (Owner Panel ክፍት ባይሆንም)
// 2) አዲስ ግዢ/ሽያጭ/ማውጣት/KYC ሲኖር ለኦነር በቴሌግራም እና በስልክ ኖቲፊኬሽን ያሳውቃል (ከደንበኛው ስልክ ባይላክም)
// 3) በየቀኑ የሁሉንም ደንበኞች ባላንስ ቅጂ (backup) ወደ ኦነር ቴሌግራም ይልካል — ዳታቤዝ ቢበላሽ ማረጋገጫ ይኖራል
// Env፦ FIREBASE_SA (ግዴታ)፣ TG_TOKEN፣ (አማራጭ) CRON_SECRET
const L = require("./_lib");
const F = require("./_fb");
const E = require("./_esc");
const WD = require("./_wd");
const U = require("./ucode");

const USDT = "0x55d398326f99059fF775485246999027B3197955";
const TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const DEF_ADDR = "0x6ac6b4c22a8ff5debddc5b5baa4aa6316247c7d1";
const RPC = ["https://bsc-rpc.publicnode.com", "https://bsc.drpc.org", "https://binance.llamarpc.com", "https://bsc-dataseed.binance.org", "https://bsc-dataseed1.defibit.io", "https://bsc-dataseed1.ninicoin.io", "https://1rpc.io/bnb"];
const CH = 2000, EXP = 3 * 3600 * 1000, E18 = 100000000000000n;
const f2 = n => (+n || 0).toFixed(2);
const nid = now => "n" + now.toString(36) + Math.random().toString(36).slice(2, 5);
let DL = 0; // የብሎክቼይን ፍተሻ የጊዜ ገደብ
const left = () => DL - Date.now();
const LIM = {}; // እያንዳንዱ RPC የሚፈቅደው ከፍተኛ የብሎክ ብዛት (ከስህተቱ ይማራል)

async function call1(u, method, params, ms) {
  const c = new AbortController(), to = setTimeout(() => c.abort(), Math.max(800, ms || 5000));
  try {
    const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: c.signal });
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || "rpc");
    return j.result;
  } finally { clearTimeout(to); }
}
async function rpc(method, params) {
  let last;
  for (const u of RPC) {
    if (DL && left() < 1200) break;
    try { return await call1(u, method, params, DL ? Math.min(5000, left() - 600) : 6000); } catch (e) { last = e; }
  }
  throw last || new Error("rpc timeout");
}
// በብዙ RPC፣ ገደባቸውን እየተማረ ሎጎችን ያመጣል። {logs, done} ይመልሳል (done = እስከ የተፈተሸው ብሎክ)
async function logsRange(from, to, topic) {
  let last;
  for (const u of RPC) {
    if (left() < 1500) break;
    let max = LIM[u] || (to - from + 1), a = from;
    const out = [];
    try {
      while (a <= to) {
        if (left() < 1200) return { logs: out, done: a - 1 };
        const b = Math.min(a + max - 1, to);
        try {
          const r = await call1(u, "eth_getLogs", [{ address: USDT, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics: [TOPIC, null, topic] }], Math.min(5000, left() - 600));
          out.push(...(r || [])); a = b + 1;
        } catch (e) {
          const m = /(\d+)\s*-\s*(\d+)\s*block/i.exec(e.message) || /(?:max(?:imum)?|limit(?:ed)?(?: to)?|up to)\D{0,25}?(\d{2,6})\s*block/i.exec(e.message) || /range[^\d]{0,30}(\d{2,6})/i.exec(e.message);
          const n = m ? +(m[2] || m[1]) : 0;
          if (n >= 10 && n < max) { max = n; LIM[u] = n; continue; }
          if (/range|too many|exceed|limit/i.test(e.message) && max > 50) { max = Math.max(50, Math.floor(max / 4)); LIM[u] = max; continue; }
          throw e;
        }
      }
      return { logs: out, done: to };
    } catch (e) {
      last = e;
      if (out.length || a > from) return { logs: out, done: a - 1 }; // ከፊሉ ተሳክቷል — ያለውን እናስቀምጥ
    }
  }
  throw last || new Error("rpc timeout");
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
// የደንበኛ የግል አድራሻ (any amount) — {addr: {u,i}}
let PA = {};
async function handlePersonal(l, out, to) {
  const key = l.transactionHash.slice(2) + "_" + parseInt(l.logIndex, 16), now = Date.now();
  if (await F.db("GET", "depDone/" + key).catch(() => null)) return;
  const pa = PA[to]; if (!pa || !pa.u) return;
  const val = BigInt(l.data), from = "0x" + String(l.topics[1]).slice(26), cents = Number(val / 10000000000000000n);
  const cfg = (await F.db("GET", "settings").catch(() => null)) || {}, min = 10; // የግል አድራሻ፦ ከ0.10 USDT በላይ ማንኛውም መጠን ይገባል
  if (cents < min || cents > 1e10) { await F.claimOnce("depDone/" + key, { st: "unmatched", why: "small", cents, u: pa.u, to, from, tx: l.transactionHash, ts: now }); out.unmatched++; return; }
  if (!(await F.claimOnce("depDone/" + key, { st: "busy", ts: now }))) return;
  try {
    const w = (await F.db("GET", "wallets/" + pa.u)) || {}, sw = (await F.db("GET", "depSweep/" + to).catch(() => null)) || {};
    const up = {}, k = "dp" + now.toString(36) + Math.random().toString(36).slice(2, 5);
    bonusProg(w, cents, pa.u, up, now, Math.round((parseFloat(cfg.bonusNeed) || 50) * 100));
    up[`wallets/${pa.u}/bal`] = (+w.bal || 0) + cents;
    up[`ledger/${pa.u}/${k}`] = { t: "deposit", amt: cents, ts: now, note: "Auto · BEP-20 · " + to.slice(0, 6) + "…" + to.slice(-4) };
    up["depDone/" + key] = { st: "done", u: pa.u, amt: cents, to, from, tx: l.transactionHash, ts: now, by: "server", personal: 1 };
    up["depSweep/" + to] = { u: pa.u, i: pa.i, due: (+sw.due || 0) + cents, n: (+sw.n || 0) + 1, last: now, swept: sw.swept || 0 };
    up[`notices/${pa.u}/${nid(now)}`] = { ts: now, t: "✅ USDT ገብቷል", m: "✅ " + f2(cents / 100) + " USDT ወደ Wallet ገብቷል (ራስ-ሰር ማስገባት)", te: "✅ USDT received", me: "✅ " + f2(cents / 100) + " USDT was added to your Wallet (auto deposit)", go: "w" };
    up[`audit/${now}-srv${Math.random().toString(36).slice(2, 6)}`] = { ts: now, by: "server", role: "server", act: "ራስ-ሰር Deposit (የግል አድራሻ)", detail: (pa.u + " · " + f2(cents / 100) + " USDT · " + l.transactionHash).slice(0, 200) };
    await F.db("PATCH", "", up);
    out.credited++;
    const usr = await F.db("GET", "users/" + pa.u).catch(() => null) || {};
    await F.pushTo(pa.u, "ደቦ — USDT ገብቷል", "✅ " + f2(cents / 100) + " USDT ወደ Wallet ገብቷል", F.SITE + "/", "Debo — USDT received", "✅ " + f2(cents / 100) + " USDT was added to your Wallet");
    await F.tgOwner("⚡ ራስ-ሰር Deposit ገብቷል (የግል አድራሻ)\n💰 " + f2(cents / 100) + " USDT (BEP-20)\n👤 " + (usr.name || "") + " " + (usr.phone || "") + "\n🏦 " + to + "\n🔗 https://bscscan.com/tx/" + l.transactionHash);
  } catch (e) {
    await F.db("DELETE", "depDone/" + key).catch(() => {});
    throw e;
  }
}
async function handleLog(l, out) {
  { const to = "0x" + String(l.topics[2] || "").slice(26).toLowerCase(); if (PA[to]) return handlePersonal(l, out, to); }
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
  DL = Date.now() + 22000;
  const A = await depAddr(), T = a => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
  PA = (await F.db("GET", "depAddrIdx").catch(() => null)) || {};
  const all = [T(A)].concat(Object.keys(PA).filter(a => /^0x[0-9a-f]{40}$/.test(a)).map(T)), groups = [];
  for (let g = 0; g < all.length; g += 150) groups.push(all.slice(g, g + 150));
  const latest = parseInt(await rpc("eth_blockNumber", []), 16) - 5;
  const sb = await F.db("GET", "depState/blk").catch(() => null);
  let from = sb ? (+sb + 1) : latest - 1500;
  if (from < latest - 30000) from = latest - 30000; // ከ3 ሰዓት በላይ የቆየ ጥያቄ ጊዜው ያልፋል
  while (from <= latest && left() > 1500) {
    const to = Math.min(from + CH - 1, latest);
    let done = to;
    for (const grp of groups) {
      const r = await logsRange(from, to, grp.length === 1 ? grp[0] : grp);
      for (const l of r.logs || []) await handleLog(l, out);
      done = Math.min(done, r.done);
      if (r.done < to) break;
    }
    if (done >= from) await F.db("PUT", "depState/blk", done);
    if (done < to) break;
    from = to + 1;
  }
  out.behind = Math.max(0, latest - from + 1);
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

// የደንበኞች ቴሌግራም፦ /start ማገናኘት እና የማሳወቂያ ወረፋ (Owner Panel ክፍት ባይሆንም)
async function tgUsers(out) {
  const tok = await U.botToken(); if (!tok) return;
  out.linked = await U.processLinks(tok);
  out.tgOut = await U.flushOutbox(tok);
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
    DL = 0; // ያለፈው ፍተሻ የጊዜ ገደብ እዚህ እንዳይቆጠር
    try { // ሁሉንም RPC በአንድ ጊዜ ይሞክራል — የመጀመሪያው የመለሰው ያሸንፋል
      const b = await Promise.any(RPC.map(u => call1(u, "eth_blockNumber", [], 7000)));
      info.block = parseInt(b, 16); info.chain = "ok";
    } catch (e) { info.chain = (e && e.errors && e.errors[0] && e.errors[0].message) || e.message; }
    return res.status(200).json({ ok: info.sa && info.db, info });
  }
  // ---- ባለቤቱ አንድን TxID በእጅ እንዲያስኬድ (ጠባቂው ካመለጠው) ----
  if (q.tx) {
    const idToken = L.bearer(req), user = await L.verifyUser(idToken);
    if (!user || !(await L.isAdmin(user.localId, idToken))) return res.status(403).json({ ok: false });
    const h = String(q.tx).trim().toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(h)) return res.status(200).json({ ok: false, why: "badtx" });
    DL = 0;
    let rc = null;
    try { rc = await Promise.any(RPC.map(u => call1(u, "eth_getTransactionReceipt", [h], 8000).then(r => r || Promise.reject(new Error("null"))))); } catch (e) {}
    if (!rc) return res.status(200).json({ ok: false, why: "notfound" });
    if (rc.status !== "0x1") return res.status(200).json({ ok: false, why: "failed" });
    PA = (await F.db("GET", "depAddrIdx").catch(() => null)) || {};
    const A = await depAddr(), out = { credited: 0, unmatched: 0, errors: [] }, items = [];
    for (const l of rc.logs || []) {
      if (String(l.address).toLowerCase() !== USDT.toLowerCase() || String(l.topics[0]).toLowerCase() !== TOPIC.toLowerCase()) continue;
      const to = "0x" + String(l.topics[2] || "").slice(26).toLowerCase(), key = l.transactionHash.slice(2) + "_" + parseInt(l.logIndex, 16);
      const amt = Number(BigInt(l.data) / 10000000000000000n) / 100, it = { to, amt, personal: !!PA[to], main: to === A.toLowerCase() };
      const prev = await F.db("GET", "depDone/" + key).catch(() => null);
      it.before = prev ? prev.st + (prev.why ? ":" + prev.why : "") : "";
      if (prev && prev.st === "done") { it.result = "already"; items.push(it); continue; }
      if (!it.personal && !it.main) { it.result = "notours"; items.push(it); continue; }
      if (prev && prev.st === "unmatched") await F.db("DELETE", "depDone/" + key).catch(() => {});
      const c0 = out.credited;
      try { await handleLog(l, out); } catch (e) { it.error = e.message; }
      it.result = out.credited > c0 ? "credited" : (it.error ? "error" : "unmatched");
      if (it.result === "unmatched") { const d = await F.db("GET", "depDone/" + key).catch(() => null); it.why = d && d.why; }
      items.push(it);
    }
    return res.status(200).json({ ok: true, items });
  }
  // ---- Escrow፦ ትዕዛዝ ሲፈጠር/ሲቀየር ወዲያውኑ (ገዢ ወይም ሻጭ) · ኦነር ክርክርን ሲፈታ ----
  if (q.esc) {
    if (!F.hasSA()) return res.status(500).json({ ok: false });
    const idToken = L.bearer(req), user = await L.verifyUser(idToken);
    if (!user) return res.status(401).json({ ok: false });
    const b = L.body(req) || {}, uid = user.localId, ad = String(b.ad || ""), by = String(b.b || "");
    try {
      if (b.act === "release" || b.act === "return" || b.act === "sweep") {
        if (!(await L.isAdmin(uid, idToken))) return res.status(403).json({ ok: false });
        if (b.act === "sweep") return res.status(200).json({ ok: true, res: await E.tick({}) });
        const okd = await E.settle(ad, by, b.act, "owner", true);
        return res.status(200).json({ ok: !!okd });
      }
      if (!(ad.startsWith(uid + "_") || by === uid)) return res.status(403).json({ ok: false });
      if (L.limited("esck:" + uid, 20, 60e3)) return res.status(429).json({ ok: false });
      return res.status(200).json({ ok: true, r: await E.kick(ad, by) });
    } catch (e) { console.error("esc:", e.message); return res.status(500).json({ ok: false, error: e.message }); }
  }
  // ---- ራስ-ሰር ወጪ፦ ደንበኛ ጥያቄ ሲልክ ወዲያው · Owner የሙቅ Wallet ሁኔታ ----
  if (q.wd || q.hot) {
    if (!F.hasSA()) return res.status(500).json({ ok: false });
    const idToken = L.bearer(req), user = await L.verifyUser(idToken);
    if (!user) return res.status(401).json({ ok: false });
    try {
      if (q.hot) { if (!(await L.isAdmin(user.localId, idToken))) return res.status(403).json({ ok: false }); return res.status(200).json(await WD.status()); }
      const b = L.body(req) || {}, rid = String(b.rid || "");
      if (!/^[\w-]{4,40}$/.test(rid)) return res.status(400).json({ ok: false });
      if (L.limited("wdk:" + user.localId, 6, 60e3)) return res.status(429).json({ ok: false });
      const out = {}; await WD.tick(out, [user.localId, rid]);
      return res.status(200).json({ ok: true, r: out.autoWd });
    } catch (e) { console.error("wd:", e.message); return res.status(500).json({ ok: false, error: e.message }); }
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

  for (const [name, fn] of [["escrow", E.tick], ["autoWd", WD.tick], ["chain", scanChain], ["digest", digest], ["tgUsers", tgUsers], ["backup", backup]]) {
    try { await fn(out); } catch (e) { out.errors.push(name + ": " + e.message); console.error("watch " + name + ":", e.message); }
  }
  await F.db("PUT", "sys/watchLast", { ts: now, credited: out.credited, unmatched: out.unmatched, newItems: out.newItems, blk: out.blk || 0, chain: out.chain || "", errors: out.errors.slice(0, 5) }).catch(() => {});
  return res.status(200).json(Object.assign({ ok: !out.errors.length }, out));
};
