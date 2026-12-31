import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { WebSocket, WebSocketServer } from 'ws';
import { ClientMessage, ServerMessage } from './src/game/types';
import { SimRoomManager } from './src/game/simHost';

const PORT = Number(process.env.PORT) || 3000;
const TICK_RATE = 20;
const SNAPSHOT_INTERVAL_MS = 1000 / TICK_RATE;

const socketByClientId = new Map<string, WebSocket>();
let nextSocketId = 1;

function sendWs(ws: WebSocket | undefined, msg: ServerMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

const roomManager = new SimRoomManager(
  {
    sendToClient: (clientId, msg) => {
      sendWs(socketByClientId.get(clientId), msg);
    },
    broadcastRoom: (_roomId, clientIds, msg) => {
      const payload = JSON.stringify(msg);
      for (const cid of clientIds) {
        const ws = socketByClientId.get(cid);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    },
    onRoomsListChanged: (roomsList) => {
      const payload = JSON.stringify({ type: 'rooms_list', rooms: roomsList } satisfies ServerMessage);
      for (const ws of socketByClientId.values()) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    },
  },
  'ws'
);

// Seed default always-active rooms with 5v5 bots
roomManager.createRoom({
  id: 'bastion-1',
  name: 'Песчаный бастион #1',
  mode: 'competitive',
  difficulty: 'normal',
  roundsToWin: 5,
  isDefault: true,
});
roomManager.createRoom({
  id: 'warmup-mid',
  name: 'Разминка Mid 5×5',
  mode: 'deathmatch',
  difficulty: 'easy',
  roundsToWin: 10,
  isDefault: true,
});

// Start authoritative 20Hz simulation loop
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  roomManager.tickAll(dt, now, true);
}, SNAPSHOT_INTERVAL_MS);

function getLanUrls(port: number): string[] {
  const ifaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        urls.push(`${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

async function bootstrap() {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      rooms: roomManager.rooms.size,
      players: socketByClientId.size,
      lanUrls: getLanUrls(PORT),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.getRoomSummaries(), lanUrls: getLanUrls(PORT) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `ws_${Date.now().toString(36)}_${nextSocketId++}`;
    socketByClientId.set(clientId, ws);
    roomManager.registerClient(clientId, 'Боец');
    sendWs(ws, { type: 'rooms_list', rooms: roomManager.getRoomSummaries() });

    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(String(data)) as ClientMessage;
        roomManager.handleClientMessage(clientId, parsed);
      } catch {
        // Ignore malformed packets safely
      }
    });

    ws.on('close', () => {
      roomManager.unregisterClient(clientId);
      socketByClientId.delete(clientId);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = process.env.DIST_PATH
    ? path.resolve(process.env.DIST_PATH)
    : path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const host = process.env.HOST || '0.0.0.0';
  server.listen(PORT, host, () => {
    console.log(
      `STRIKEPOINT server running on http://${host === '0.0.0.0' ? 'localhost' : host}:${PORT} (WebSocket /ws)`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
