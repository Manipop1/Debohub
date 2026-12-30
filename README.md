# ደቦ ሀብ (DEBO Hub) — USDT P2P

## ፋይሎቹ
- `index.html` — የተጠቃሚዎች ዋና ገጽ
- `owner.html` — የኦነር/አድሚን ገጽ (`/owner` ላይ ይከፈታል)
- `api/tg.js` — ከተጠቃሚ ወደ ኦነር የቴሌግራም ማሳወቂያ (ትዕዛዝ፣ ደረሰኝ፣ ቻት)
- `api/notify.js` — አድሚን ሲመልስ ለተጠቃሚው በቴሌግራም ይደርሰዋል
- `api/ai.js` — የ AI ረዳት (Gemini) በሰርቨር በኩል
- `api/watch.js` — ጠባቂ፦ ራስ-ሰር BEP-20 Deposit፣ ለኦነር የትዕዛዝ ማሳወቂያ፣ የዕለት ባላንስ ቅጂ (በ cron በየ5 ደቂቃ)
- `api/push.js` — የስልክ ኖቲፊኬሽን (Web Push)
- `api/otp.js` — የኦነር ባለ ሁለት ደረጃ ጥበቃ (የቴሌግራም ኮድ)
- `favicon*.png`, `favicon.ico`, `og-image.jpg`, `robots.txt`, `sitemap.xml` — ጉግል ሎጎውን እንዲያሳይ
- `sw.js` — መተግበሪያ ሆኖ እንዲጫን
- `vercel.json` — የደህንነት ሄደሮች

ማንኛውም ቶከን ወይም ቁልፍ በኮዱ ውስጥ የለም። ሁሉም በ Vercel ውስጥ በሚስጥር ይቀመጣሉ።

## 1. መጀመሪያ ቶከኖቹን ቀይሩ (አስፈላጊ!)
የድሮዎቹ ቶከኖች ተጋልጠው ስለነበር፦
1. ቴሌግራም → **@BotFather** → `/mybots` → ቦቱን ምረጡ → **API Token** → **Revoke current token** → አዲሱን ቶከን ኮፒ አድርጉ።
2. የተጠቃሚዎች ማሳወቂያ ቦትም ካለ እንደዛው ቀይሩት።
3. **aistudio.google.com** → API keys → የድሮውን ቁልፍ ሰርዙ → አዲስ ቁልፍ ፍጠሩ።

## 2. ወደ GitHub መጫን
1. github.com → **New repository** → ስም፦ `debohub` → **Create**
2. **uploading an existing file** → የዚፑን ውስጥ ፋይሎች በሙሉ (ከ `api` ፎልደር ጋር) ጎትተው አስገቡ → **Commit changes**

## 3. ወደ Vercel ማገናኘት
1. vercel.com → **Add New → Project** → `debohub` repo → **Import**
2. **Environment Variables** ውስጥ እነዚህን ጨምሩ፦

| ስም | እሴት |
|---|---|
| `TG_TOKEN` | አዲሱ የኦነር ቦት ቶከን |
| `TG_CHAT` | `7362297113` |
| `TG_USER_TOKEN` | የተጠቃሚዎች ቦት ቶከን (ከሌለ ባዶ ይተዉ) |
| `GEMINI_KEY` | አዲሱ የ Gemini ቁልፍ |
| `FIREBASE_SA` | የFirebase Service Account JSON ሙሉውን (ለረዳት ማጽደቅ) |

3. **Deploy** → ከዚያ **Settings → Domains** → `debohub.com` ጨምሩ።

## 4. Owner ፓነል
`owner.html` ውስጥ "🤖 Telegram Bot" ክፍል ላይ የተጠቃሚዎች ቦት ቶከን ሲያስገቡ የሚቀመጠው በ Firebase `secrets/` ውስጥ ነው (አድሚን ብቻ የሚያነበው)። በ Firebase Rules ውስጥ `secrets` ለአድሚን ብቻ መሆኑን ያረጋግጡ፦
```json
"secrets": { ".read": "auth != null && root.child('admins').child(auth.uid).val() === true",
             ".write": "auth != null && root.child('admins').child(auth.uid).val() === true" }
```

## 5. Firebase Rules
`database.rules.json` የተስተካከለው ሩል ነው። Firebase Console → Realtime Database → **Rules** ውስጥ ሙሉውን ለጥፈው **Publish** ይበሉ።

## 6. ረዳት (Support) አካውንት
1. Owner Panel → 👥 ሰራተኞች → አዲስ ሰራተኛ → ሚና፦ **ረዳት (Support)**።
2. ረዳቱ በ owner.html ይገባል፤ የሚያየው፦ ግዢ፣ ሽያጭ፣ KYC፣ ቻት፣ ተጠቃሚዎች፣ የወጪ ጥያቄዎች።
3. ረዳቱ የWallet ግዢ እና ወጪ ሲያጸድቅ ገንዘቡን **ሰርቨሩ** (`api/approve.js`) ያንቀሳቅሳል፤ ረዳቱ ባላንስ በእጁ መቀየር አይችልም።
4. ለዚህ `FIREBASE_SA` ያስፈልጋል፦ Firebase Console → ⚙️ Project settings → **Service accounts** → **Generate new private key** → የወረደውን JSON ሙሉ ይዘት ኮፒ አድርገው Vercel env ውስጥ `FIREBASE_SA` ብለው ይለጥፉ። ይህ ፋይል በጣም ሚስጥር ነው — ለማንም አይስጡ፣ GitHub ላይ አይጫኑ።

## 7. ጠባቂ (cron) — ግዴታ
cron-job.org → **Create cronjob** → URL፦ `https://debohub.com/api/watch?run=1` → **Every 5 minutes** → Create።
ይህ Owner Panel ክፍት ባይሆንም ራስ-ሰር Deposit ያስገባል፣ አዲስ ትዕዛዝ ሲኖር በቴሌግራምና በስልክ ያሳውቃል፣ በየቀኑ የባላንስ ቅጂ ይልካል።
`FIREBASE_SA` እና `TG_TOKEN` Vercel ውስጥ መኖር አለባቸው። ሁኔታውን Owner Panel → «ሰርቨር እና ጥበቃ» ላይ ይመልከቱ።
