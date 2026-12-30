// ደቦ ሀብ — ረዳት (host) ሲያጸድቅ ገንዘቡን ሰርቨሩ ያንቀሳቅሳል። ረዳቱ ባላንስ በእጁ መቀየር አይችልም።
// Env፦ FIREBASE_SA = የFirebase Service Account JSON (Project settings → Service accounts → Generate new private key)
const admin = require("firebase-admin");
const L = require("./_lib");

function app() {
  if (admin.apps.length) return admin.app();
  const sa = JSON.parse(process.env.FIREBASE_SA || "{}");
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, "\n");
  return admin.initializeApp({ credential: admin.credential.cert(sa), databaseURL: L.FB_URL });
}
const R100 = x => Math.round((parseFloat(x) || 0) * 100);
const nid = now => "n" + now.toString(36) + Math.random().toString(36).slice(2, 5);

function bonusProg(w, cents, uid, up, now, need) {
  if (!((+w.lock || 0) > 0)) return;
  const v = (+w.bvol || 0) + cents; up[`wallets/${uid}/bvol`] = v;
  if (v >= (+w.bneed || need)) {
    up[`wallets/${uid}/lock`] = 0;
    up[`ledger/${uid}/bunlock`] = { t: "bonus_unlock", amt: 0, ts: now, note: "Bonus unlocked" };
    up[`notices/${uid}/${nid(now)}`] = { ts: now, t: "🔓 Bonus", m: "🔓 " + (+w.lock / 100).toFixed(2) + " USDT bonus ተከፍቷል — አሁን ማውጣት ይችላሉ።", te: "🔓 Bonus", me: "🔓 " + (+w.lock / 100).toFixed(2) + " USDT bonus unlocked — you can withdraw it now.", go: "w" };
  }
}

async function role(db, uid) {
  if ((await db.ref("admins/" + uid).get()).val() === true) return "owner";
  const s = (await db.ref("staff/" + uid).get()).val();
  if (s && s.active !== false && s.role) return s.role;
  return "";
}

async function creditBuy(db, id, by) {
  const o = (await db.ref("orders/" + id).get()).val();
  if (!o) return { ok: false, error: "notfound" };
  if (o.status !== "pending") return { ok: false, error: "already" };
  if (!o.uid) return { ok: false, error: "nouser" };
  if (o.binanceId !== "WALLET") return { ok: false, error: "binance" };
  const cents = R100(o.usdt); if (!(cents > 0)) return { ok: false, error: "bad" };
  if ((await db.ref(`ledger/${o.uid}/${id}`).get()).exists()) return { ok: false, error: "dup" };
  const cfg = (await db.ref("settings").get()).val() || {};
  const w = (await db.ref("wallets/" + o.uid).get()).val() || {};
  const now = Date.now(), up = {}, bal = (+w.bal || 0) + cents;
  up[`orders/${id}/status`] = "acc"; up[`orders/${id}/decidedAt`] = now; up[`orders/${id}/credited`] = true; up[`orders/${id}/approvedBy`] = by;
  up[`wallets/${o.uid}/bal`] = bal; bonusProg(w, cents, o.uid, up, now, R100(cfg.bonusNeed || 50));
  up[`ledger/${o.uid}/${id}`] = { t: "buy", amt: cents, ts: now, note: "#" + (o.orderId || id) };
  if (o.seller) {
    const s = (await db.ref("staff/" + o.seller).get()).val() || {}, sold = +s.sold || 0, quota = +s.quota || 0;
    up[`staff/${o.seller}/sold`] = sold + cents;
    const tr = (await db.ref(`sellers/${o.seller}/trades`).get()).val(); up[`sellers/${o.seller}/trades`] = (+tr || 0) + 1;
    if ((await db.ref(`sellers/${o.seller}/active`).get()).exists()) up[`sellers/${o.seller}/remaining`] = Math.max(0, quota - sold - cents);
  }
  const pct = Number(cfg.refPct ?? 2);
  if (pct > 0) {
    const rb = (await db.ref(`users/${o.uid}/refBy`).get()).val();
    if (rb && typeof rb === "string") {
      const etb = parseFloat(String(o.etb).replace(/,/g, "")) || 0, amt = Math.round(etb * pct) / 100;
      if (amt > 0) up[`refEarn/${rb}/${id}`] = { amt, pct, orderId: o.orderId || id, from: o.userName || "", ts: now };
    }
  }
  up[`notices/${o.uid}/${nid(now)}`] = { ts: now, t: "✅ ግዢ ተጠናቋል", m: `✅ ግዢዎ #${o.orderId || id} (${o.usdt} USDT) ተረጋግጧል፤ USDT ወደ Debo Wallet ገብቷል።`, te: "✅ Buy completed", me: `✅ Your buy #${o.orderId || id} (${o.usdt} USDT) is confirmed. The USDT is now in your Debo Wallet.`, go: "w" };
  await db.ref().update(up);
  return { ok: true, bal, usdt: o.usdt, who: o.userName || "" };
}

async function withdraw(db, uid, rid, txid, by, isOwner) {
  const r = (await db.ref(`walletReq/${uid}/${rid}`).get()).val();
  if (!r) return { ok: false, error: "notfound" };
  if (r.type !== "withdraw") return { ok: false, error: "type" };
  if (r.status !== "pending") return { ok: false, error: "already" };
  if (r.held) return { ok: false, error: "held" };
  const amt = Math.round(+r.amt || 0); if (!(amt > 0)) return { ok: false, error: "bad" };
  if ((await db.ref(`ledger/${uid}/w${rid}`).get()).exists()) return { ok: false, error: "dup" };
  const cfg = (await db.ref("settings").get()).val() || {}, lim = cfg.limits || {}, now = Date.now();
  if (lim.kycOnly && (await db.ref(`kyc/${uid}/status`).get()).val() !== "approved") return { ok: false, error: "kyc" };
  if (+lim.big > 0 && amt >= Math.round(lim.big * 100) && !isOwner) return { ok: false, error: "big" };
  if (+lim.daily > 0) {
    const Lg = (await db.ref("ledger/" + uid).get()).val() || {}, d0 = new Date(now); d0.setUTCHours(-3, 0, 0, 0); let s = 0;
    Object.values(Lg).forEach(e => { if (e && e.t === "withdraw" && (+e.ts || 0) >= d0.getTime()) s += -(+e.amt || 0); });
    if (s + amt > Math.round(lim.daily * 100)) return { ok: false, error: "limit" };
  }
  const fee = Math.round((cfg.wdFee != null && +cfg.wdFee >= 0 ? +cfg.wdFee : 1) * 100);
  const w = (await db.ref("wallets/" + uid).get()).val() || {};
  if ((+w.bal || 0) - (+w.lock || 0) < amt + fee) return { ok: false, error: "funds" };
  const up = {};
  up[`walletReq/${uid}/${rid}/status`] = "done"; up[`walletReq/${uid}/${rid}/decidedAt`] = now; up[`walletReq/${uid}/${rid}/approvedBy`] = by;
  if (txid) up[`walletReq/${uid}/${rid}/txid`] = String(txid).slice(0, 120);
  up[`wallets/${uid}/bal`] = (+w.bal || 0) - amt - fee;
  if (fee > 0) {
    up[`ledger/${uid}/f${rid}`] = { t: "fee", amt: -fee, ts: now, note: "Withdraw fee" };
    up[`feeLog/f${rid}`] = { t: "wd", uid, name: "", amt: fee, ref: rid, ts: now };
    const cf = (await db.ref("feeStats/wd").get()).val(); up["feeStats/wd"] = (+cf || 0) + fee;
  }
  up[`ledger/${uid}/w${rid}`] = { t: "withdraw", amt: -amt, ts: now, note: String(r.dest || "").slice(0, 60) };
  up[`notices/${uid}/${nid(now)}`] = { ts: now, t: "✅ ወጪ ሆኗል", m: "✅ " + (amt / 100).toFixed(2) + " USDT ወደ " + String(r.dest || "አድራሻዎ").slice(0, 120) + " ተልኳል።" + (txid ? " TxID: " + txid : ""), te: "✅ Withdrawal sent", me: "✅ " + (amt / 100).toFixed(2) + " USDT was sent to " + String(r.dest || "your address").slice(0, 120) + "." + (txid ? " TxID: " + txid : ""), go: "w" };
  await db.ref().update(up);
  return { ok: true, amt, dest: r.dest || "" };
}

async function listWithdraw(db) {
  const all = (await db.ref("walletReq").get()).val() || {}, out = [];
  for (const [uid, reqs] of Object.entries(all)) for (const [rid, r] of Object.entries(reqs || {}))
    if (r && r.type === "withdraw" && r.status === "pending" && !r.held) out.push({ uid, rid, amt: r.amt, dest: r.dest || "", net: r.net || "", ts: r.ts || 0, name: r.name || "" });
  return out.sort((a, b) => a.ts - b.ts).slice(0, 100);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!process.env.FIREBASE_SA) return res.status(500).json({ ok: false, error: "not configured" });
  const user = await L.verifyUser(L.bearer(req));
  if (!user) return res.status(401).json({ ok: false });
  if (L.limited("ap:" + user.localId, 40, 60000)) return res.status(429).json({ ok: false, error: "slow" });
  let db; try { db = app().database(); } catch (e) { return res.status(500).json({ ok: false, error: "sa" }); }
  const rl = await role(db, user.localId);
  if (rl !== "owner" && rl !== "host") return res.status(403).json({ ok: false, error: "role" });
  const { action, id, uid, rid, txid } = L.body(req);
  const by = { uid: user.localId, email: user.email || "", role: rl, ts: Date.now() };
  try {
    let out;
    if (action === "buy" && /^[\w-]{3,80}$/.test(id || "")) out = await creditBuy(db, id, by);
    else if (action === "withdraw" && /^[\w-]{6,64}$/.test(uid || "") && /^[\w-]{2,80}$/.test(rid || "")) out = await withdraw(db, uid, rid, txid, by, rl === "owner");
    else if (action === "list") out = { ok: true, items: await listWithdraw(db) };
    else return res.status(400).json({ ok: false, error: "bad" });
    if (out.ok && action !== "list") {
      await db.ref("audit/" + Date.now() + "-" + Math.random().toString(36).slice(2, 6)).set({ ts: Date.now(), by: by.uid, email: by.email, role: rl, act: action === "buy" ? "ግዢ ✅ (server)" : "ወጪ ✅ (server)", detail: (id || uid + "/" + rid) });
      const { TG_TOKEN, TG_CHAT } = process.env;
      if (TG_TOKEN && TG_CHAT && rl !== "owner") {
        const t = action === "buy" ? `✅ ረዳት ግዢ አጽድቋል\n🛒 #${id} · ${out.usdt} USDT · ${out.who}\n👤 ${by.email}` : `✅ ረዳት ወጪ አጽድቋል\n💸 ${(out.amt / 100).toFixed(2)} USDT → ${out.dest}\n👤 ${by.email}`;
        for (const c of L.chatsOf(TG_CHAT)) await L.tgCall(TG_TOKEN, "sendMessage", { chat_id: c, text: t }).catch(() => {});
      }
    }
    return res.status(200).json(out);
  } catch (e) { return res.status(500).json({ ok: false, error: "server" }); }
};
