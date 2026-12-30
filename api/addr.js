// ደቦ ሀብ — ለእያንዳንዱ ደንበኛ የራሱ የ USDT (BEP-20) ማስገቢያ አድራሻ
// ሰርቨሩ የሚያውቀው «የሕዝብ ቁልፍ» (xpub) ብቻ ነው፦ አድራሻ መፍጠር እና የገባውን ማየት ይችላል፤ ገንዘብ ማውጣት አይችልም።
// ሚስጥራዊ ቃላቱ (seed) ከባለቤቱ ስልክ አይወጡም።
//  POST {}            → {ok, addr}  (የዚህ ደንበኛ አድራሻ፤ ከሌለ አዲስ ይሰጣል)
//  POST {act:'info'}  → ባለቤት ብቻ፦ {on, gas, count}
const L = require("./_lib");
const F = require("./_fb");

let HD = null;
function hd() { if (!HD) HD = require("ethers").HDNodeWallet; return HD; }
const derive = (xpub, i) => hd().fromExtendedKey(xpub).deriveChild(i).address.toLowerCase();

async function xpub() {
  const s = await F.db("GET", "secrets/depXpub").catch(() => null);
  const x = s && (s.x || s);
  return typeof x === "string" && /^xpub[1-9A-HJ-NP-Za-km-z]{100,}$/.test(x) ? x : "";
}

async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
  try {
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const uid = user.localId, b = L.body(req), now = Date.now();
    const X = await xpub();

    if (b.act === "info") {
      if ((await F.db("GET", "admins/" + uid).catch(() => null)) !== true) return res.status(403).json({ ok: false });
      if (!X) return res.status(200).json({ ok: true, on: false });
      const n = +(await F.db("GET", "sys/depNext").catch(() => 0)) || 1;
      return res.status(200).json({ ok: true, on: true, gas: derive(X, 0), count: n - 1 });
    }

    if (!X) return res.status(200).json({ ok: false, error: "off" });
    if ((await F.db("GET", "settings/autoDepOff").catch(() => null)) === true) return res.status(200).json({ ok: false, error: "off" });
    const have = await F.db("GET", "depAddrOf/" + uid).catch(() => null);
    if (have && have.a && have.x === X.slice(-12)) return res.status(200).json({ ok: true, addr: have.a });
    if (L.limited("ad:" + uid, 6, 10 * 60e3)) return res.status(429).json({ ok: false, error: "wait" });

    // አዲስ ቁጥር (0 ለክፍያ (gas) ዋሌት የተያዘ ነው) — እያንዳንዱ ቁጥር ለአንድ ደንበኛ ብቻ
    let i = Math.max(1, +(await F.db("GET", "sys/depNext").catch(() => 0)) || 1), got = 0;
    for (let k = 0; k < 25 && !got; k++, i++) if (await F.claimOnce("depIdx/" + i, { u: uid, ts: now })) got = i;
    if (!got) return res.status(500).json({ ok: false, error: "busy" });
    await F.db("PUT", "sys/depNext", got + 1).catch(() => {});
    const a = derive(X, got);
    await F.db("PATCH", "", { [`depAddrOf/${uid}`]: { a, i: got, ts: now, x: X.slice(-12) }, [`depAddrIdx/${a}`]: { u: uid, i: got, ts: now } });
    return res.status(200).json({ ok: true, addr: a });
  } catch (e) {
    console.error("addr:", e.message);
    return res.status(500).json({ ok: false, error: e.message });
  }
}
module.exports = handler;
module.exports.derive = derive;
