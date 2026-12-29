# 🐾 Party Animal

Mobile-first party games for 2–16 players, made for bars and clubs. One phone, passed around the group.
Next.js on Vercel with Postgres (Neon). See [ARCHITECTURE.md](./ARCHITECTURE.md).

## Games
| Game | Status |
| --- | --- |
| Truth or Dare (Newbies / Teen / Adult; internal id `children`) | ✅ Playable |
| 🏁 Animal Race (tap race, heats + final) | ✅ Playable |
| 🃏 Dragon Gate (射龍門, Animal coins) | ✅ Playable |
| 3 slots | 🔒 Coming soon |

## Roles
- **Anyone**: pick a game, enter names, play. Each game gets a room code.
- **Advanced player** (login): open a room by code, watch live, drag-and-drop edit the upcoming questions.
- **Admin** (login): everything above + manage advanced users (create, rename, disable), enable/disable games, list live rooms, audit log.
- v14 **My profile** (`/me`, advanced): game name, favourite animal, recovery email and a small picture. In rooms they create, they join as player 1 with that name/animal/picture. Forgot password → code by email (needs `RESEND_API_KEY` + `RESET_FROM`).
- v15 **Dragon Gate**: shoot the gate with Animal coins on one phone (starting-coins slider 100–1500, default 500; ante 20; bet in 20s up to min(your coins, the pot) or 🔥 Max; advanced players get a discreet 👁 used-cards view; the first player to hit 0 coins drinks and the game ends); server-side dealing and quiet blessed perks; 🎡 Party Star wheel at the end.
- v16 **Dragon Gate**: pick 🪙 Coins or 💵 Real bets (real bets on the table — cards, banners and TRY MY LUCK only, play until End); one-tap ⬇ Low / ⬆ High; 🍺 Get Drink & Hint wheel (true hints from the server); no card is reused in a game — when the pile runs out: Add new decks or End; next game: new decks or keep the current ones. v20.5: card faces in Quick Start and Named Players show rank and suit (hearts and diamonds red, spades and clubs black). In Quick Start every dealt gate stays; equal or consecutive gates allow only Miss or Post. v16.2: wheels ease down onto the server result and magnify the winner; slice labels no longer overlap. v16.3: cards fly in when dealt; wheels cruise for 10s with a countdown and TAP TO STOP, then ease down; the winner (and hint) stay until you tap them. v16.4: shooting card stays with a dramatic GOAL / MISS / DOUBLE / TRIPLE until you tap; then Pay or TRY MY LUCK (the wheel does not start before that); wheel odds float ±10% (min 5%, no % on screen, Everyone sits inside the slice); cruise accelerates and only decelerates after a tap; chicken out is a sip; end titles + Party Animal (most coins, or a wheel in Real bets) shoots first next game with quiet blessed perks.
- v17 **Languages + Drink Responsibly**: EN / 中 (Traditional Chinese, HK-friendly) / ไทย chips at the top of every page. Tap one language, or a second for bilingual in tap order (`GOAL! / 入門！`); max two; remembered in this browser; default EN. Player-facing UI, banners, wheels, Truth or Dare questions and drink texts are translated (custom admin wording stays as typed). Home heading is **Drink Responsibly**; default line is “Drink and play to become the party animal star!” (admin-editable, optional Chinese/Thai fields).

## Run locally
```bash
npm install
DATABASE_URL=postgres://... ADMIN_SETUP_SECRET=... COOKIE_INSECURE=1 npm run dev
```
`COOKIE_INSECURE=1` is only for plain-http localhost. Tables are created automatically on first request.
Create the first admin once at `/setup` (needs `ADMIN_SETUP_SECRET`).

## Adding a game
Add an entry in `lib/gameSlots.js` (replace a coming-soon slot) and create its page under `app/play/<game-id>/`. The 🎡 end-of-game Party Star wheel is on by default (`wheel: true`): use `components/party/useEndWheel.js` — see "Adding a game" in ARCHITECTURE.md.

## Drink Responsibly
Default home line: *Drink and play to become the party animal star!* (admin can change it). A sip is plenty and water always counts.
