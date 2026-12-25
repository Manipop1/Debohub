# ደቦ ሀብ (DEBO Hub) — USDT P2P

## ፋይሎቹ
- `index.html` — የተጠቃሚዎች ዋና ገጽ
- `owner.html` — የኦነር/አድሚን ገጽ (`/owner` ላይ ይከፈታል)
- `api/tg.js` — ከተጠቃሚ ወደ ኦነር የቴሌግራም ማሳወቂያ (ትዕዛዝ፣ ደረሰኝ፣ ቻት)
- `api/notify.js` — አድሚን ሲመልስ ለተጠቃሚው በቴሌግራም ይደርሰዋል
- `api/ai.js` — የ AI ረዳት (Gemini) በሰርቨር በኩል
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

3. **Deploy** → ከዚያ **Settings → Domains** → `debohub.com` ጨምሩ።

## 4. Owner ፓነል
`owner.html` ውስጥ "🤖 Telegram Bot" ክፍል ላይ የተጠቃሚዎች ቦት ቶከን ሲያስገቡ የሚቀመጠው በ Firebase `secrets/` ውስጥ ነው (አድሚን ብቻ የሚያነበው)። በ Firebase Rules ውስጥ `secrets` ለአድሚን ብቻ መሆኑን ያረጋግጡ፦
```json
"secrets": { ".read": "auth != null && root.child('admins').child(auth.uid).val() === true",
             ".write": "auth != null && root.child('admins').child(auth.uid).val() === true" }
```
