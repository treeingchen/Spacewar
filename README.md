# Spacewar

太陽系自由飛行與空戰模擬器 — a single-file 3D solar-system flight and combat simulator (Three.js), with an online two-player P2P versus mode (PeerJS / WebRTC).

## Run

Open `solar-flight.html` in a modern browser (desktop or tablet). An internet connection is needed to load Three.js and PeerJS from CDNs and for versus-mode matchmaking.

## Versus mode

1. Player 1 picks 【雙人連線對戰】 → 【建立房間】 and shares the room code (e.g. `SPACE-4829`).
2. Player 2 enters the code and joins. First to 3 kills wins.

Players do not need to be on the same network; only STUN is used (no TURN), so very strict firewalls may block the connection.
