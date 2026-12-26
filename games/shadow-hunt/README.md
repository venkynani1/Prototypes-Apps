# Shadow Hunt · Hexaware office battleground

A real-world, location-based team game for 50–60 people in squads of 4, finished in 45–60 minutes. Players need only a phone browser; nothing to install.

## How the game plays

1. **Lobby (before start).** Show the join QR on a screen. One player per squad taps **Create squad** and gets a 4-letter code. Teammates tap **Join squad** and enter it (max 4 per squad, configurable).
2. **Phase 1 · Loot & Solve (default 28 min).** On start, every squad gets a **secret start location**: its name, floor, photo, directions hint and rough GPS distance/direction (plus an "Open in Google Maps" link). Squads walk there, find the QR sticker, scan it and get **2 challenges** (configurable). Anyone in the squad can answer, one shot per question. When they finish, the **next location is revealed**. The app spreads squads so they don't all crowd one spot.
   - Each QR has many challenges. A squad never sees the same challenge twice, so one sticker serves every squad.
   - Scanning a spot that isn't your current target is rejected ("Wrong place").
   - Can't find it? **Skip** to a new spot for −10 points.
3. **Phase 2 · Combat (default 12 min).** Every phone shows the player's **badge QR**. Scan a rival's badge to knock them out for 2 minutes and steal 15 points from their squad. A teammate scanning a knocked player's badge revives them instantly. The same squad can't re-knock the same person within 5 minutes.
4. **Phase 3 · Final Circle (remaining time).** Everyone sees the final location. The first squad to scan its QR gets +60, then +45, +35, +25, +20, +15, +10, and +5 after that.
5. The big-screen **board** (`/#/board`) shows the live leaderboard, timer and a feed of every scan, knock and arrival.

Phases switch automatically by time. The organizer can also jump ahead ("Start combat now", "Open final circle", "End game").

## Organizer setup (do this the day before)

1. Open the app → **Organizer** → set a PIN.
2. **Locations tab → "＋ Add location here".** Walk to each spot, then:
   - type the name participants will see (e.g. "Cafeteria juice counter"), floor, block and a directions hint for newcomers;
   - take a photo of the spot (this is what newcomers navigate by);
   - GPS is captured automatically for 20 s (keeps the most accurate reading);
   - choose the type: **Start point** (squads begin here), **Challenge spot** or **Final circle** (exactly one).
   Aim for about one spot per 1–2 squads: for 15 squads, 6–8 start points plus 6–10 challenge spots.
3. **Challenges tab.** Tap **Load 40 starter challenges** (Java, Python, SQL, Git, web, cloud, logic, riddles), then add your own: Hexaware trivia, induction content, location-specific puzzles. Use **Bulk paste** for many at once:
   `question | option1; option2; option3 | answer | points | location name`
4. **Game tab → Print QR sheet.** Print, cut and stick each QR at its spot. Every card also shows a 6-letter code players can type if the camera fails.
5. Check the **Ready check** list and adjust timings in **Settings**.

On event day: open `/#/board` on the projector, let everyone join, then press **Start game**.

## Running it

### Demo (no setup)
```bash
npm install
npm run dev
```
With no Firebase keys the app runs in **demo mode**: data lives in that one browser (open several tabs to play-test).

### Real event: Firebase + Vercel
1. Firebase console → create a project → **Firestore Database** → create (production mode, region `asia-south1`).
2. Firestore → **Rules** → paste the contents of `firestore.rules` → Publish.
3. Project settings → **Your apps** → add a **Web app** → copy the config values.
4. Copy `.env.example` to `.env` and fill in the `VITE_FIREBASE_*` values (or add them as Environment Variables in Vercel).
5. Deploy to Vercel (framework: Vite). The QR codes use whatever domain the app is opened on, so **print the QR sheet from the deployed URL, not localhost**.

Camera scanning and GPS need HTTPS, which Vercel provides.

**Firebase usage:** the app is tuned for the free Spark plan at 60 players (players only subscribe to their own squad; the leaderboard loads when opened). If you also play-test heavily on the same day, switching to the Blaze plan costs only a few rupees.

## Notes & limits

- **Indoor GPS is rough (10–50 m).** It points newcomers to the right block. The photo and hint get them to the exact spot, and the QR proves they were there.
- **Security is event-grade, not bank-grade.** There is no login: answers and location codes are stored only as hashes, but a determined developer with browser dev-tools could still cheat or tamper. After the event, set the Firestore rules to `allow read, write: if false;`.
- **One player per phone.** Clearing browser data logs a player out; they can rejoin with their squad code.

## Project layout

```
src/lib/store.js        data layer (Firestore or demo localStorage)
src/lib/game.js         game rules: phases, scanning, answers, combat, final circle
src/lib/seed.js         starter challenge bank
src/pages/Admin.jsx     organizer: locations (GPS + photo), challenges, squads, game control
src/pages/Player.jsx    join, lobby, targets, challenges, combat badge, final
src/pages/Board.jsx     projector leaderboard + live feed
src/pages/PrintSheet.jsx printable QR cards
```
