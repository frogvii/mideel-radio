# Radio

A radio station your friends run, at **radio.mideel.io**. A spare Spotify Premium
account (the "host") plays nonstop and hosts a Spotify Jam. Listeners hear it in
their own Spotify by joining the Jam, so Spotify handles the music licensing. This
site shows what's on and lets anyone add songs to the host's queue.

Three modes, each working on desktop and phone:

- **Normal**: mideel.io menu windows, following your Config window and text colors (loads `https://mideel.io/theme.js`).
- **Lounge**: big now-playing screen for a TV or spare monitor, with a QR code to request from a phone.
- **Visualizer**: full-screen visuals in the style of early-2000s media players. Thirteen original presets. They pulse to a simulated beat, because the audio plays inside Spotify, where the page can't hear it.

## How it works

- When nobody has requested anything, the host's **archive playlist** plays (shuffle + repeat on the host account).
- Requests go into Spotify's queue, which plays before the playlist continues.
- Limits: 3 requests per listener per hour, and no song that played in the last 2 hours (`REQUESTS_PER_HOUR`, `REPEAT_HOURS` in `wrangler.jsonc`). Listeners are known by the Mideel player cookie, or a radio cookie if they don't have one.

## Files

- `public/`: the page (`index.html`, `style.css`, `app.js`, `viz.js` visualizer engine)
- `src/worker.js`: `/api/*` and the `Station` Durable Object (host sign-in, request log, now-playing cache)
- `src/rules.js`: request limits, tested in `test/`
- `wrangler.jsonc`: Cloudflare settings

## One-time setup

### 1. Host account and Spotify app
1. Pick the spare **Spotify Premium** account that will be the station.
2. Signed in as that account, go to https://developer.spotify.com/dashboard and **Create app**.
   - APIs used: **Web API**.
   - Redirect URIs: `https://radio.mideel.io/api/admin/callback` and, for local testing, `http://127.0.0.1:8787/api/admin/callback`.
   - The app stays in Development Mode. That's fine: only the host account ever signs in.
3. Copy the **Client ID** into `SPOTIFY_CLIENT_ID` in `wrangler.jsonc`. Keep the **Client secret** for step 2.

### 2. Cloudflare
1. Workers & Pages > Create > Import a repository > `mideel-radio` (deploy command `npx wrangler deploy`). The first deploy attaches radio.mideel.io and creates the Station.
2. Settings > Variables and Secrets, add two secrets:
   - `SPOTIFY_CLIENT_SECRET`: from the Spotify app
   - `ADMIN_KEY`: any long random string

### 3. Connect the host
1. Open `https://radio.mideel.io/api/admin/login?key=YOUR_ADMIN_KEY` and sign in **as the host account**. You'll see "Station connected".
2. On a device that can stay on (a spare phone or PC, plugged in), signed in as the host: start the archive playlist, turn on shuffle and repeat, then **Start a Jam > Share > Copy link**.
3. Paste that link into `JAM_URL` in `wrangler.jsonc` and push. The "Listen in Spotify" button uses it.

If the host device stops playing, the site shows "off air" and requests pause until it plays again.

## Local testing

```
cp .dev.vars.example .dev.vars   # fill in the secret and an admin key
npx wrangler dev --port 8787
```
Then open http://127.0.0.1:8787/api/admin/login?key=... to connect. `npm test` runs the request-rule tests.

## Demo mode

Add `?demo` to the URL (for example `http://127.0.0.1:8787/?demo`) to run the page against a fake station in the browser: made-up songs, friends who request things, and buttons to skip, go off air, reset your request limit and try window colors. No Spotify app or host account needed. Without `?demo`, `public/demo.js` does nothing.
