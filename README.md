# Spacewar

太陽系自由飛行與空戰模擬器 — a single-file 3D solar-system flight and combat simulator (Three.js), with online 2–4 player versus (free-for-all or A/B teams).

## Run

Open `solar-flight.html` in a modern browser (desktop or tablet), or use the GitHub Pages URL. An internet connection is needed to load Three.js (and PeerJS for P2P mode) from CDNs.

## Online versus

1. Player 1 opens 【多人連線對戰】 → 【建立房間】 and shares the room code (e.g. `SPACE-4829`).
2. Other players (up to 4 in total) enter the code and join.
3. The host picks free-for-all or teams, adjusts balance settings, and starts the match.

There are two connection modes. All players in a room must use the same one.

| Mode | Needs a server | Firewalls |
|---|---|---|
| 🌐 P2P (PeerJS + Google STUN) | No | Strict company / school / mobile networks may block it |
| 🛰 Server relay (WebSocket) | Yes, `server/server.js` | Works almost everywhere (plain HTTPS on port 443) |

## Relay server

`server/server.js` is a small Node.js server that:

- serves the game at `/`,
- relays game traffic over WebSocket at `/relay`,
- answers health checks at `/healthz`.

When players open the game from the server's own URL, the game detects the relay automatically and uses it, so no settings are needed. A game opened elsewhere (for example from GitHub Pages) can still use it by choosing 「伺服器中繼」 in the lobby and entering the server URL.

### Run locally

```bash
npm install
npm start
```

Then open `http://localhost:8080`. Set `PORT` to use another port.

### Deploy on Render (example)

1. Sign in at render.com with GitHub and create a **New → Blueprint** (or **Web Service**) from this repository.
2. Render reads `render.yaml`: build `npm install`, start `npm start`, health check `/healthz`.
3. After deploying, share the `https://<name>.onrender.com` URL with players.

Free instances sleep after a period of inactivity; the first visit afterwards can take about a minute to wake up. Any host that runs Node.js 18+ and supports WebSockets (Railway, Fly.io, a VPS, etc.) works the same way: run `npm install` and `npm start`, and put it behind HTTPS.

The server keeps no data. It limits message size and rate per connection, and each player can link to at most a few others.
