// ደቦ — ራስ-ሰር ወጪ (Auto withdrawal) ከ «ሙቅ Wallet» (HOT_KEY በ Vercel env ብቻ)
// ጥበቃዎች፦ ማብሪያ/ማጥፊያ · በአንድ ጥያቄ ከፍተኛ · በቀን ለአንድ ደንበኛ · በቀን ለሁሉም · አዲስ አድራሻ 30 ደቂቃ ይጠብቃል
// ከፍተኛውን ያለፈ ወይም ጥርጣሬ ያለው ሁሉ እንደበፊቱ ለ Owner በእጅ ይቀራል። ድርብ መላክ እንዳይኖር ሁኔታው በ ETag ይያዛል።
const L = require("./_lib");
const F = require("./_fb");
const USDT = "0x55d398326f99059fF775485246999027B3197955";
const RPC = ["https://bsc-rpc.publicnode.com", "https://bsc.drpc.org", "https://bsc-dataseed.binance.org", "https://bsc-dataseed1.defibit.io", "https://1rpc.io/bnb"];
const ABI = ["function transfer(address to, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)"];
const f2 = c => ((+c || 0) / 100).toFixed(2);
let E_ = null; const ethers = () => (E_ = E_ || require("ethers"));

async function rawGet(path) {
  const r = await fetch(`${L.FB_URL}/${path}.json?access_token=${await F.token()}`, { headers: { "X-Firebase-ETag": "true" } });
  if (!r.ok) throw new Error("get " + r.status);
  return { val: await r.json(), etag: r.headers.get("etag") };
}
async function rawPut(path, val, etag) {
  const r = await fetch(`${L.FB_URL}/${path}.json?access_token=${await F.token()}`, { method: "PUT", headers: { "content-type": "application/json", "if-match": etag }, body: JSON.stringify(val) });
  if (r.status === 412) return false;
  if (!r.ok) throw new Error("put " + r.status);
  return true;
}
async function cas(path, fn) {
  for (let i = 0; i < 6; i++) {
    const { val, etag } = await rawGet(path); const nv = fn(val);
    if (nv === undefined) return { ok: false, val };
    if (await rawPut(path, nv, etag)) return { ok: true, val: nv, old: val };
  }
  throw new Error("busy " + path);
}
function provider() {
  const { JsonRpcProvider, FallbackProvider } = ethers();
  const ps = RPC.map((u, i) => ({ provider: new JsonRpcProvider(u, 56, { staticNetwork: true }), priority: i + 1, stallTimeout: 2500, weight: 1 }));
  return new FallbackProvider(ps, 56, { quorum: 1 });
}
function hot() {
  const k = String(process.env.HOT_KEY || "").trim();
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(k)) return null;
  return new (ethers().Wallet)(k.startsWith("0x") ? k : "0x" + k, provider());
}
const addrOf = d => { const m = String(d || "").match(/0x[a-fA-F0-9]{40}/); return m ? m[0] : ""; };
const isBsc = r => /bsc|bep\s*-?20|bnb/i.test(String(r.net || "") + " " + String(r.dest || ""));
async function cfg() {
  const a = (await F.db("GET", "settings/autoWd").catch(() => null)) || {};
  return { on: a.on === true, max: Math.round((+a.max || 50) * 100), userDay: Math.round((+a.userDay || 100) * 100), day: Math.round((+a.day || 500) * 100), newWaitMin: a.newWaitMin == null ? 30 : Math.max(0, +a.newWaitMin) };
}
async function status() {
  const w = hot(), c = await cfg();
  if (!w) return { ok: true, key: false, cfg: c };
  try {
    const p = w.provider, t = new (ethers().Contract)(USDT, ABI, p);
    const [bnb, usdt] = await Promise.all([p.getBalance(w.address), t.balanceOf(w.address)]);
    return { ok: true, key: true, addr: w.address, bnb: Number(ethers().formatEther(bnb)), usdt: Number(ethers().formatUnits(usdt, 18)), cfg: c };
  } catch (e) { return { ok: true, key: true, addr: w.address, err: e.message.slice(0, 120), cfg: c }; }
}

// ===== አንድ ጥያቄ =====
async function one(uid, rid, all, C, W, why) {
  const p = `walletReq/${uid}/${rid}`, now = Date.now();
  const r = (all[uid] || {})[rid];
  if (!r || r.type !== "withdraw") return "skip";
  // የተቋረጠ መላክ፦ txHash ካለ ደረሰኙን ያረጋግጣል፤ ከሌለ በፍጹም እንደገና አይልክም (ለ Owner)
  if (r.status === "sending") return recover(uid, rid, r, W);
  if (r.status !== "pending" || r.held || r.manual) return "skip";
  const dest = addrOf(r.dest), amt = Math.round(+r.amt || 0);
  const skip = async (m) => { await F.db("PATCH", p, { manual: m }).catch(() => {}); return "manual:" + m; };
  if (!isBsc(r) || !dest) return skip("net");
  if (amt > C.max) return skip("max");
  const ks = await F.db("GET", `kyc/${uid}/status`).catch(() => null);
  if (ks !== "approved") return skip("kyc");
  const sec = await F.db("GET", `sys/secured/${uid}`).catch(() => null);
  if (sec && now - (+sec.ts || 0) < 3 * 864e5) return skip("secured");   // «እኔ አይደለሁም» ከተባለ 3 ቀን በእጅ
  const day = now - 864e5;
  const mine = Object.values(all[uid] || {}).filter(q => q && q.type === "withdraw");
  const uUsed = mine.filter(q => q.auto && q.status === "done" && (+q.decidedAt || 0) >= day).reduce((n, q) => n + (+q.amt || 0), 0);
  if (uUsed + amt > C.userDay) return skip("userDay");
  let pUsed = 0; Object.values(all).forEach(m => Object.values(m || {}).forEach(q => { if (q && q.type === "withdraw" && q.auto && q.status === "done" && (+q.decidedAt || 0) >= day) pUsed += +q.amt || 0; }));
  if (pUsed + amt > C.day) return skip("day");
  const known = mine.some(q => q !== r && q.status === "done" && addrOf(q.dest).toLowerCase() === dest.toLowerCase());
  if (!known && now - (+r.ts || 0) < C.newWaitMin * 60e3) return "wait-new";       // አዲስ አድራሻ፦ ደንበኛው ማሳወቂያውን አይቶ እንዲያስቆም ጊዜ
  // ክፍያ
  let fee = 100; try { const fv = await F.db("GET", "settings/wdFee"); fee = Math.round((fv != null && +fv >= 0 ? +fv : 1) * 100); } catch (e) {}
  // የሙቅ wallet ቀሪ
  const t = new (ethers().Contract)(USDT, ABI, W);
  const [hb, gas] = await Promise.all([t.balanceOf(W.address), W.provider.getBalance(W.address)]);
  if (hb < BigInt(amt) * 10n ** 16n) { await lowAlert("usdt", f2(amt)); return "hot-low"; }
  if (gas < 3n * 10n ** 14n) { await lowAlert("bnb"); return "gas-low"; }
  // 1) ጥያቄውን መያዝ፦ pending → sending (አንድ ሂደት ብቻ)
  const cl = await cas(p, q => (q && q.status === "pending" && !q.held && !q.manual) ? Object.assign({}, q, { status: "sending", sAt: now, auto: true }) : undefined);
  if (!cl.ok) return "busy";
  // 2) ከደንበኛው wallet መቀነስ (በቂ ካልሆነ ይመለሳል)
  let short = false;
  const wr = await cas("wallets/" + uid, w => {
    w = w && typeof w === "object" ? w : {};
    if (w.wdApplied && w.wdApplied[rid]) return undefined;
    const bal = Math.round(+w.bal || 0), lock = Math.round(+w.lock || 0);
    if (bal - lock < amt + fee) { short = true; return undefined; }
    return Object.assign({}, w, { bal: bal - amt - fee, wdApplied: Object.assign({}, w.wdApplied || {}, { [rid]: now }) });
  });
  if (!wr.ok && short) { await F.db("PATCH", p, { status: "pending", manual: "funds", auto: null }); return "manual:funds"; }
  // 3) መላክ
  let tx;
  try {
    tx = await t.transfer(dest, BigInt(amt) * 10n ** 16n);
  } catch (e) {
    // አልተላከም → ወደ wallet መመለስ፣ ለ Owner መተው
    await cas("wallets/" + uid, w => { w = w || {}; if (!(w.wdApplied && w.wdApplied[rid])) return undefined; const a = Object.assign({}, w.wdApplied); delete a[rid]; return Object.assign({}, w, { bal: Math.round(+w.bal || 0) + amt + fee, wdApplied: a }); }).catch(() => {});
    await F.db("PATCH", p, { status: "pending", manual: "send", autoErr: String(e.shortMessage || e.message).slice(0, 160), auto: null });
    F.tgOwner(`⚠️ ራስ-ሰር ወጪ አልተላከም — በእጅ ይመልከቱ\n${f2(amt)} USDT → ${dest}\n${String(e.shortMessage || e.message).slice(0, 120)}`).catch(() => {});
    return "send-failed";
  }
  await F.db("PATCH", p, { txHash: tx.hash });
  return finish(uid, rid, r, amt, fee, dest, tx.hash, why);
}
async function finish(uid, rid, r, amt, fee, dest, hash, why) {
  const now = Date.now(), nid = "n" + now.toString(36) + Math.random().toString(36).slice(2, 5);
  const up = {
    [`walletReq/${uid}/${rid}/status`]: "done", [`walletReq/${uid}/${rid}/decidedAt`]: now, [`walletReq/${uid}/${rid}/txid`]: hash,
    [`ledger/${uid}/w${rid}`]: { t: "withdraw", amt: -amt, ts: now, note: String(r.dest || "").slice(0, 60) },
    [`notices/${uid}/${nid}`]: { ts: now, t: "✅ ወጪ ሆኗል", m: `✅ ${f2(amt)} USDT ወደ ${dest} ተልኳል። TxID: ${hash}`, te: "✅ Withdrawal sent", me: `✅ ${f2(amt)} USDT was sent to ${dest}. TxID: ${hash}`, go: "w" }
  };
  if (fee > 0) {
    up[`ledger/${uid}/f${rid}`] = { t: "fee", amt: -fee, ts: now, note: "Withdraw fee" };
    up[`feeLog/f${rid}`] = { t: "wd", uid, name: "", amt: fee, ref: rid, ts: now };
  }
  await F.db("PATCH", "", up);
  if (fee > 0) await cas("feeStats/wd", v => (+v || 0) + fee).catch(() => {});
  F.pushTo(uid, "✅ ወጪ ሆኗል", `${f2(amt)} USDT ተልኳል`, F.SITE + "/", "✅ Withdrawal sent", `${f2(amt)} USDT sent`).catch(() => {});
  F.tgOwner(`🤖 ራስ-ሰር ወጪ ተልኳል\n${f2(amt)} USDT → ${dest}\nhttps://bscscan.com/tx/${hash}`).catch(() => {});
  return "sent";
}
async function recover(uid, rid, r, W) {
  const p = `walletReq/${uid}/${rid}`;
  if (r.txHash) {
    const rc = await W.provider.getTransactionReceipt(r.txHash).catch(() => null);
    if (rc && rc.status === 1) {
      let fee = 100; try { const fv = await F.db("GET", "settings/wdFee"); fee = Math.round((fv != null && +fv >= 0 ? +fv : 1) * 100); } catch (e) {}
      return finish(uid, rid, r, Math.round(+r.amt), fee, addrOf(r.dest), r.txHash);
    }
    if (rc && rc.status === 0 && !r.review) { await F.db("PATCH", p, { review: "tx-failed" }); F.tgOwner(`⚠️ ራስ-ሰር ወጪ በብሎክቼይን አልተሳካም — በእጅ ይመልከቱ\n${r.txHash}`).catch(() => {}); }
    return "wait-receipt";
  }
  if (Date.now() - (+r.sAt || 0) > 10 * 60e3 && !r.review) {
    await F.db("PATCH", p, { review: "no-hash" });
    F.tgOwner(`⚠️ ራስ-ሰር ወጪ መሃል ላይ ተቋርጧል (TxID የለም)። ደግሞ እንዳይላክ ቆሟል — Owner Panel ይመልከቱ\nUID ${uid} · ${f2(r.amt)} USDT`).catch(() => {});
  }
  return "review";
}
async function lowAlert(kind, need) {
  const k = "sys/hotLow/" + kind, last = await F.db("GET", k).catch(() => 0);
  if (Date.now() - (+last || 0) < 3 * 3600e3) return;
  await F.db("PUT", k, Date.now()).catch(() => {});
  F.tgOwner(kind === "bnb" ? "⛽ የሙቅ Wallet BNB (ለ gas) እያለቀ ነው — ራስ-ሰር ወጪ ቆሟል። ትንሽ BNB ይላኩ።" : `💧 የሙቅ Wallet USDT በቂ አይደለም (${need} USDT ያስፈልጋል) — ራስ-ሰር ወጪ ቆሟል፤ ጥያቄዎቹ በእጅ ይቀራሉ።`).catch(() => {});
}

async function tick(out, only) {
  const C = await cfg(), W = hot();
  if (!C.on || !W) { if (out) out.autoWd = !W ? "no-key" : "off"; return; }
  const all = (await F.db("GET", "walletReq").catch(() => null)) || {};
  const res = {}; let n = 0;
  for (const [uid, m] of Object.entries(all)) {
    for (const [rid, r] of Object.entries(m || {})) {
      if (only && (uid !== only[0] || rid !== only[1])) continue;
      if (!r || r.type !== "withdraw" || !(r.status === "pending" || r.status === "sending")) continue;
      if (r.status === "pending" && (r.held || r.manual)) continue;
      if (++n > 5) break;                                                            // በአንድ ዙር እስከ 5 (ለ nonce እና ጊዜ)
      try { const x = await one(uid, rid, all, C, W); res[x] = (res[x] || 0) + 1; } catch (e) { (out.errors = out.errors || []).push("wd " + rid + ": " + e.message); }
    }
  }
  if (out) out.autoWd = res;
  return res;
}
module.exports = { tick, status, addrOf, isBsc };
