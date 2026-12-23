// SOL-X 多人對戰中繼伺服器（WebSocket Relay）
// ---------------------------------------------------------------
// 1. 提供遊戲網頁：GET /  →  ../solar-flight.html
// 2. WebSocket 中繼：/relay  —  所有遊戲資料經由 HTTPS / WSS（443 埠）轉送，
//    不需要 WebRTC 直連，因此不受 NAT / 防火牆阻擋。
// 3. 健康檢查：GET /healthz ；遊戲用來偵測中繼：GET /solx-relay.json
//
// 通訊協定（JSON）：
//   reg   { op:'reg', id? }      註冊（房主指定房號 id；玩家不帶 id，由伺服器配發）
//   open  { op:'open', id }      註冊成功
//   conn  { op:'conn', to }      玩家要求連到房主 → 房主收到 { op:'conn', from }，玩家收到 { op:'opened', from }
//   d     { op:'d', to, d }      傳送資料（只能送給已連線的對象）→ 對方收到 { op:'d', from, d }
//   close { op:'close', to }     關閉連線 → 對方收到 { op:'close', from }
//   err   { op:'err', type, to? } 錯誤：unavailable-id / peer-unavailable / invalid-id / rate-limit
//   hb    { op:'hb' }            心跳：遊戲端每 4 秒送一次，伺服器原樣回覆
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = +process.env.PORT || 8080;
const GAME_FILE = path.join(__dirname, '..', 'solar-flight.html');
const MAX_LINKS = 6;          // 每個連線最多同時連到幾個對象（房主最多 3 位玩家，留一點餘裕）
const MAX_PEERS = 2000;       // 整台伺服器同時在線上限
const MSG_RATE = 160;         // 每秒訊息上限（狀態同步 25 次 × 3 位玩家轉發 ≈ 75 次）
const MSG_BURST = 400;
const ID_RE = /^[A-Za-z0-9_-]{4,48}$/;

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
  if (url === '/solx-relay.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ solx: true, v: 1, path: '/relay' }));
    return;
  }
  if (url === '/' || url === '/index.html' || url === '/solar-flight.html') {
    fs.readFile(GAME_FILE, (err, buf) => {
      if (err) { res.writeHead(500, { 'content-type': 'text/plain' }); res.end('game file missing'); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(buf);
    });
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
});

const wss = new WebSocketServer({ server, path: '/relay', maxPayload: 64 * 1024 });
const peers = new Map(); // id -> ws

const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const newId = () => { let id; do id = 'p-' + crypto.randomBytes(6).toString('hex'); while (peers.has(id)); return id; };

function unlink(ws, otherId, notify) {
  if (!ws.links.delete(otherId)) return;
  const t = peers.get(otherId);
  if (t) { t.links.delete(ws.id); if (notify) send(t, { op: 'close', from: ws.id }); }
}

wss.on('connection', ws => {
  if (peers.size >= MAX_PEERS) { ws.close(1013, 'server full'); return; }
  ws.id = null; ws.links = new Set(); ws.alive = true;
  ws.tokens = MSG_BURST; ws.tokT = Date.now(); ws.strikes = 0;
  ws.on('pong', () => { ws.alive = true; });

  ws.on('message', (raw, isBinary) => {
    // 流量限制（Token bucket）：避免被拿來濫發訊息
    const now = Date.now();
    ws.tokens = Math.min(MSG_BURST, ws.tokens + (now - ws.tokT) * MSG_RATE / 1000); ws.tokT = now;
    if (ws.tokens < 1) { if (++ws.strikes > 200) ws.close(1008, 'rate limit'); return; }
    ws.tokens -= 1;
    if (isBinary) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.op !== 'string') return;

    switch (m.op) {
      case 'reg': {
        if (ws.id) return;
        let id = m.id;
        if (id != null) {
          if (typeof id !== 'string' || !ID_RE.test(id)) { send(ws, { op: 'err', type: 'invalid-id' }); return; }
          if (peers.has(id)) { send(ws, { op: 'err', type: 'unavailable-id' }); return; }
        } else id = newId();
        ws.id = id; peers.set(id, ws);
        send(ws, { op: 'open', id });
        break;
      }
      case 'conn': {
        if (!ws.id || typeof m.to !== 'string') return;
        const t = peers.get(m.to);
        if (!t || t === ws || ws.links.size >= MAX_LINKS || t.links.size >= MAX_LINKS) { send(ws, { op: 'err', type: 'peer-unavailable', to: m.to }); return; }
        ws.links.add(t.id); t.links.add(ws.id);
        send(t, { op: 'conn', from: ws.id });
        send(ws, { op: 'opened', from: t.id });
        break;
      }
      case 'd': {
        if (!ws.id || typeof m.to !== 'string' || !ws.links.has(m.to)) return;
        send(peers.get(m.to), { op: 'd', from: ws.id, d: m.d });
        break;
      }
      case 'close': {
        if (ws.id && typeof m.to === 'string') unlink(ws, m.to, true);
        break;
      }
      case 'hb': send(ws, { op: 'hb' }); break; // 遊戲端心跳（偵測斷線用）
    }
  });

  ws.on('close', () => {
    for (const other of [...ws.links]) unlink(ws, other, true);
    if (ws.id && peers.get(ws.id) === ws) peers.delete(ws.id);
  });
  ws.on('error', () => { });
});

// 心跳：清掉已斷線的連線，也避免雲端平台因閒置而切斷 WebSocket
const beat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; try { ws.ping(); } catch (e) { }
  }
}, 25000);
wss.on('close', () => clearInterval(beat));

server.listen(PORT, () => console.log(`SOL-X relay listening on :${PORT}  (game: /  relay: /relay)`));
