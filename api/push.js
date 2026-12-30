// ደቦ ሀብ — የስልክ ኖቲፊኬሽን (Web Push)
//  GET  /api/push?vapid=1            → የስልኩ መመዝገቢያ የወል ቁልፍ
//  POST {kind:'orders'|'sellOrders', id}  → ትዕዛዝ ሲፈጠር ለኦነር፣ ኦነር ሲወስን ለደንበኛው
//  POST {uid, title, body, url}       → (ኦነር/ሰራተኛ ብቻ) ለአንድ ደንበኛ
//  POST {test:1}                      → (ኦነር/ሰራተኛ) ለራሱ ስልክ ሙከራ
const L = require("./_lib");
const F = require("./_fb");

const ST_EN = { acc: "✅ completed", accepted: "✅ completed", done: "✅ completed", completed: "✅ completed", paid: "✅ paid", released: "✅ released", rej: "❌ rejected", rejected: "❌ rejected", declined: "❌ rejected", processing: "⏳ in progress", sent: "📤 sent" };
const ST = {
  acc: "✅ ተጠናቋል", accepted: "✅ ተጠናቋል", done: "✅ ተጠናቋል", completed: "✅ ተጠናቋል", paid: "✅ ተከፍሏል", released: "✅ ተለቋል",
  rej: "❌ ውድቅ ሆኗል", rejected: "❌ ውድቅ ሆኗል", declined: "❌ ውድቅ ሆኗል", processing: "⏳ እየተሰራ ነው", sent: "📤 ተልኳል"
};

module.exports = async (req, res) => {
  try {
    if (req.method === "GET") {
      if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
      const v = await F.vapid();
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.status(200).json({ ok: true, key: v.pub });
    }
    if (req.method !== "POST") return res.status(405).json({ ok: false });
    if (!F.hasSA()) return res.status(500).json({ ok: false, error: "FIREBASE_SA missing" });
    const user = await L.verifyUser(L.bearer(req));
    if (!user) return res.status(401).json({ ok: false });
    const me = user.localId, b = L.body(req);
    if (L.limited("ps:" + me, 30, 60000)) return res.status(429).json({ ok: false });
    const role = await F.staffOf(me);

    if (b.test) {
      if (!role) return res.status(403).json({ ok: false });
      const n = await F.pushTo(me, "🔔 ደቦ — ሙከራ", "የስልክ ኖቲፊኬሽን በትክክል ይሰራል ✅", F.SITE + "/owner", "🔔 Debo — test", "Phone notifications work ✅");
      return res.status(200).json({ ok: n > 0, sent: n });
    }

    if (b.uid) {
      if (!role) return res.status(403).json({ ok: false });
      const n = await F.pushTo(String(b.uid), b.title || "ደቦ", b.body || "", b.url ? F.SITE + "/" + String(b.url).replace(/^\/+/, "") : F.SITE + "/", b.enTitle || "Debo", b.enBody || "");
      return res.status(200).json({ ok: true, sent: n });
    }

    const kind = b.kind === "sellOrders" ? "sellOrders" : b.kind === "orders" ? "orders" : "";
    const id = String(b.id || "");
    if (!kind || !/^[\w-]{3,64}$/.test(id)) return res.status(400).json({ ok: false });
    const o = await F.db("GET", `${kind}/${id}`).catch(() => null);
    if (!o) return res.status(200).json({ ok: false, error: "notfound" });
    const st = String(o.status || "pending");
    const once = `sys/pushSent/${kind}_${id}_${st.replace(/[^\w]/g, "")}`;
    if (!(await F.claimOnce(once, Date.now()))) return res.status(200).json({ ok: true, dup: true });

    let n = 0;
    if (me === o.uid && st === "pending") {
      const who = o.userName || o.name || "";
      const txt = kind === "orders"
        ? `🛒 አዲስ ግዢ፦ ${o.usdt || "?"} USDT · ${o.etb || ""} ብር${who ? " · " + who : ""}`
        : `💱 አዲስ ሽያጭ፦ ${o.usdt || "?"} USDT${who ? " · " + who : ""}`;
      const en = kind === "orders"
        ? `🛒 New buy: ${o.usdt || "?"} USDT · ${o.etb || ""} ETB${who ? " · " + who : ""}`
        : `💱 New sell: ${o.usdt || "?"} USDT${who ? " · " + who : ""}`;
      n = await F.pushOwners("ደቦ — አዲስ ትዕዛዝ", txt, F.SITE + "/owner", "Debo — new order", en);
    } else if (role && o.uid && ST[st]) {
      const what = kind === "orders" ? "ግዢዎ" : "ሽያጭዎ";
      const whatEn = kind === "orders" ? "Your buy" : "Your sell";
      n = await F.pushTo(o.uid, "ደቦ", `${what} #${o.orderId || id} (${o.usdt || ""} USDT) ${ST[st]}`, F.SITE + "/", "Debo", `${whatEn} #${o.orderId || id} (${o.usdt || ""} USDT) ${ST_EN[st] || ""}`);
    }
    return res.status(200).json({ ok: true, sent: n });
  } catch (e) {
    console.error("push api:", e.message);
    return res.status(500).json({ ok: false, error: e.message });
  }
};
