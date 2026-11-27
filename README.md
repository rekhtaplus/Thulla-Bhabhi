# Thulla King: Bhabhi Card Game

Online multiplayer Bhabi Thulla card game. Ek hi code se Android aur iPhone dono ki app banti hai.

## Is mein kya hai

- **Quick Match:** 2 se 4 players. 4 poore hote hi game khud start, ya host 2-3 players ke saath bhi start kar sakta hai.
- **Private Room:** 6 huroof ka code, 2 se 6 players. Dosto ko code share karo.
- **Rematch:** usi room mein dobara khelo, code dobara dalne ki zaroorat nahi.
- **Bots:** lobby mein bot add karo. Koi player disconnect ho ya 2 baari time khatam ho jaye to bot us ki jagah khelta hai. Wapas aa ke "Main khelunga" dabao.
- **Offline practice:** 1 se 5 bots ke saath, internet ke baghair.
- **Turn timer:** 20 second.
- **Coins:** pehla bachne wala +100, baqi bachne wale +40, Bhabi 0. Naye player ko 500 coins.
- **Royal Classic design:** gehra makhmali table, sunehri border, classic patte. Poori app English mein, sirf game ke alfaaz (Thulla, Bhabi) Roman Urdu mein.
- **Store / Profile:** 5 tabs (Profile, Avatars, Emotes, Tables, Card Backs). 16 avatar finishes (naam ka pehla harf, qeemti pathar jaisa rang), 8 emotes, 5 table colours, 5 card backs. Kuch muft, baqi coins ya gems se.
- **Lucky Spin:** har 8 ghante muft spin, coins aur gems. Inaam server chunta hai.
- **Sort button** aur **Quick chat** (8 fixed lines).
- **Animations aur awaaz:** patte phentna, baantna, chaal, thulla. Thulla pe "Thullaaa!" ki awaaz: har khilari Profile mein Male ya Female voice chunta hai.

## Folder structure

```
bhabhi-thulla/
├── shared/             Game ke rules aur store (server aur app dono yahi files use karte hain)
│   ├── engine.js
│   └── catalog.js
├── server/             Game server (Cloudflare Worker + Durable Objects, free plan)
│   ├── src/index.js    Login, API, tables (RoomDO), profiles (UserDO), matchmaking (LobbyDO)
│   ├── src/logic.js    Rooms, bots, timer, coins
│   └── wrangler.jsonc
├── app/                Mobile app (Vite + Capacitor)
│   ├── src/main.js     Saari screens
│   ├── src/online.js   Server connection (HTTP + WebSocket)
│   ├── src/offline.js  Offline bots mode
│   └── src/server-config.js   Server ka address
└── .github/workflows   Push karte hi server deploy aur APK build
```

## Server kaise chalta hai

- Har table aik Durable Object hai. Game ki asli state wahan hai, players ko WebSocket se foran update jata hai.
- Bot ki chaal aur 20 second ka timer server ka alarm khud chalata hai, app band ho tab bhi.
- Quick Match: 8 second mein koi na aaye to aik aik kar ke bots aate hain, 4 hote hi game shuru.
- Login: pehli baar app server se aik ID aur signed token leti hai, phone mein save rehta hai.
- Free plan: 100,000 requests roz, 5GB. Limit poori ho to error aata hai, bill nahi.

## Setup (sirf phone se bhi ho jata hai)

1. Cloudflare account banayein (free, card nahi chahiye). **Workers & Pages** aik dafa kholein taake workers.dev subdomain ban jaye.
2. **My Profile > API Tokens > Create Token > "Edit Cloudflare Workers"** template se token banayein.
3. GitHub repo mein **Settings > Secrets and variables > Actions** mein do secrets: `CLOUDFLARE_API_TOKEN` aur `CLOUDFLARE_ACCOUNT_ID`.
4. `main` pe push karein. **Actions > Deploy server** chalega. Server ka address: `https://thulla-king.<aap-ka-subdomain>.workers.dev`
5. Wahi address **Variables** mein `SERVER_URL` naam se daal dein, phir APK workflow dobara chalayein. Ab APK online server se judegi.

Privacy policy: `https://thulla-king.<subdomain>.workers.dev/privacy.html`

Computer pe chalana ho to:

```bash
cd server && npm install && npx wrangler dev          # server: http://localhost:8787
cd app && npm install && VITE_SERVER_URL=http://localhost:8787 npm run dev
```

### 5. Android app (APK / AAB)

```bash
cd app
npx cap add android      # sirf pehli baar
npm run android          # build + Android Studio khul jayega
```

Game landscape mein chalti hai. Pehli baar `npx cap add android` ke baad `android/app/src/main/AndroidManifest.xml` mein `<activity` wali line mein ye add karein:
`android:screenOrientation="sensorLandscape"`

Android Studio mein:
- Test ke liye: phone USB se lagayein aur ▶ Run dabayein.
- Play Store ke liye: **Build > Generate Signed Bundle / APK > Android App Bundle (.aab)**. Keystore file aur password sambhal ke rakhein. Ye kho gaya to app update nahi kar payenge.

### 6. iPhone app

```bash
cd app
npx cap add ios          # sirf pehli baar, Mac pe
npm run ios              # Xcode khul jayega
```

Xcode mein target > General > Deployment Info mein sirf **Landscape Left** aur **Landscape Right** tick karein. Phir apna Apple Developer team select karein, phir **Product > Archive** se App Store Connect pe upload karein.

---

## Store pe dalne se pehle (zaroori)

1. **App ID badlein:** `app/capacitor.config.json` mein `com.yourcompany.bhabhithulla` ko apna unique ID karein (jaise `com.wrensi.bhabhithulla`). Store pe ek baar jaane ke baad ye badal nahi sakta.
2. **Developer accounts:** Google Play ($25 ek baar), Apple Developer ($99 saal ka).
3. **Privacy Policy page** chahiye (dono stores maangte hain). Is mein likhein ke app anonymous ID aur player ka naam save karti hai.
4. **Account delete ka option:** Apple aur Google dono maangte hain ke agar app account banati hai to delete karne ka tareeqa ho. Version 2 mein "Account delete karo" button add karna hai.
5. **Login:** Abhi anonymous login hai (phone badla to coins chale jayenge). Google login add karein to App Store ke rules ke mutabiq **Sign in with Apple** bhi dena hoga.
6. **Coins:** Abhi coins sirf khel ke hain, khareede ya bechay nahi ja sakte. Isay aise hi rakhein, warna real-money gambling ki policy lagti hai aur dono stores sakht hain. Agar coins bechne hon to sirf Google Play Billing / Apple In-App Purchase se, aur coins ko kabhi paison mein wapas na badlein.
7. **Chat:** Free text chat dalne par stores report/block/filter ka system maangte hain. Is liye abhi sirf fixed emojis hain.
8. **App icon aur splash screen:** `npx @capacitor/assets generate` se ek 1024x1024 icon se saare sizes ban jate hain.

## Version 2 ke liye ideas

- Google / Apple login aur account delete
- Weekly leaderboard
- Card back aur table themes
- Sound effects
- Push notification jab dost room mein invite kare
- Rewarded ads (game ke beech nahi, sirf "free coins" button pe)

## Tests

```bash
cd shared && npm test    # rules ke tests + random games
cd server && npm test    # rooms, bots, timer, quick match fill, leave, store
```

## Thulla ki awaaz (zaroori)

`app/public/sounds/` mein do mp3 files rakhein:
- `thulla_m.mp3` (mard ki awaaz)
- `thulla_f.mp3` (aurat ki awaaz)

1 se 3 second ki clip kaafi hai. Phone ke voice recorder se record kar ke kisi free app (jaise Audacity) se shuru aur aakhir ki khamoshi kaat dein. Jab tak files nahi, browser ki text-to-speech chalti hai, jo Android app ke andar aksar kaam nahi karti.

## Qeematein aur nayi cheezein

Saari store items aur qeematein `shared/catalog.js` mein hain (server aur app dono yahi file parhte hain).
