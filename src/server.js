import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import express from 'express';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { getBookmarks, addBookmark, updateBookmark, deleteBookmark } from './bookmarks.js';
import { getVolumeState, volumeUp, volumeDown, toggleMute } from './volume.js';
import { listMonitors, getSettings, saveSettings } from './monitors.js';
import { BrowserController } from './browser.js';

const PORT = Number(process.env.PORT || 3456);
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const app = express();
app.use(express.json());

app.use('/tv', express.static(path.join(PUBLIC_DIR, 'tv')));
app.use('/remote', express.static(path.join(PUBLIC_DIR, 'remote')));
app.use('/standby', express.static(path.join(PUBLIC_DIR, 'standby')));
app.get('/', (_req, res) => res.redirect('/remote'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const tvUrl = `http://127.0.0.1:${PORT}/tv`;
const standbyUrl = `http://127.0.0.1:${PORT}/standby`;
const browser = new BrowserController(tvUrl, standbyUrl);

function broadcast(type, payload) {
  const msg = JSON.stringify({ type, payload });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

browser.on('state', (state) => broadcast('state', state));

app.get('/api/info', async (_req, res) => {
  const ip = getLocalIp();
  const remoteUrl = `http://${ip}:${PORT}/remote`;
  const qrDataUrl = await QRCode.toDataURL(remoteUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' }
  });
  res.json({ ip, port: PORT, remoteUrl, qrDataUrl });
});

app.get('/api/state', async (_req, res) => {
  const [browserState, volume] = await Promise.all([browser.getState(), getVolumeState()]);
  res.json({ ...browserState, volume });
});

app.get('/api/bookmarks', async (_req, res) => {
  res.json(await getBookmarks());
});

app.post('/api/bookmarks', async (req, res) => {
  try {
    const result = await addBookmark(req.body || {});
    broadcast('bookmarks', result.bookmarks);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/bookmarks/:id', async (req, res) => {
  try {
    const result = await updateBookmark(req.params.id, req.body || {});
    broadcast('bookmarks', result.bookmarks);
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.delete('/api/bookmarks/:id', async (req, res) => {
  const bookmarks = await deleteBookmark(req.params.id);
  broadcast('bookmarks', bookmarks);
  res.json({ bookmarks });
});

app.post('/api/relaunch', async (_req, res) => {
  try {
    await browser.relaunch();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/monitors', async (_req, res) => {
  const [monitors, settings] = await Promise.all([listMonitors(), getSettings()]);
  res.json({ monitors, settings });
});

app.put('/api/settings', async (req, res) => {
  try {
    const settings = await saveSettings(req.body || {});
    broadcast('settings', settings);
    await browser.applyDisplaySettings(settings);
    res.json({ settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

wss.on('connection', async (ws) => {
  const [state, bookmarks, volume, settings] = await Promise.all([
    browser.getState(),
    getBookmarks(),
    getVolumeState(),
    getSettings()
  ]);
  ws.send(JSON.stringify({ type: 'init', payload: { state, bookmarks, volume, settings } }));

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const { type, payload = {} } = msg;
    try {
      switch (type) {
        case 'navigate':
          if (!browser.context) await browser.relaunch();
          await browser.navigate(payload.url);
          break;
        case 'home':
          if (!browser.context) await browser.relaunch();
          await browser.goHome();
          break;
        case 'back':
          await browser.goBack();
          break;
        case 'forward':
          await browser.goForward();
          break;
        case 'reload':
          await browser.reload();
          break;
        case 'tab:new':
          await browser.newTab(payload.url);
          break;
        case 'tab:switch':
          await browser.switchTab(payload.index);
          break;
        case 'tab:close':
          await browser.closeTab(payload.index);
          break;
        case 'mouse:move':
          await browser.mouseMove(Number(payload.dx || 0), Number(payload.dy || 0));
          break;
        case 'mouse:click':
          await browser.mouseClick(payload.button || 'left', Number(payload.clickCount || 1));
          break;
        case 'mouse:scroll':
          await browser.mouseScroll(Number(payload.dx || 0), Number(payload.dy || 0));
          break;
        case 'key:press':
          await browser.keyPress(payload.key);
          break;
        case 'key:type':
          await browser.keyType(payload.text);
          break;
        case 'volume:up': {
          const vol = await volumeUp(payload.step || 5);
          broadcast('volume', vol);
          break;
        }
        case 'volume:down': {
          const vol = await volumeDown(payload.step || 5);
          broadcast('volume', vol);
          break;
        }
        case 'volume:mute': {
          const vol = await toggleMute();
          broadcast('volume', vol);
          break;
        }
        case 'browser:relaunch':
          await browser.relaunch();
          break;
        case 'browser:close':
          await browser.close();
          await browser.emitState();
          break;
        case 'system:stop-service':
          await browser.close();
          execFile('systemctl', ['--user', 'stop', 'monitor-to-tv.service'], () => {
            process.exit(0);
          });
          break;
        case 'system:poweroff':
          await browser.close();
          execFile('systemctl', ['poweroff'], (err) => {
            if (err) console.error('[system] Erro ao desligar PC:', err.message);
          });
          execFile('systemctl', ['--user', 'stop', 'monitor-to-tv.service'], () => {});
          break;
      }
    } catch (err) {
      console.error(`[ws] Erro ao processar ${type}:`, err.message);
    }
  });
});

server.listen(PORT, '0.0.0.0', async () => {
  const ip = getLocalIp();
  console.log(`\n📺 Monitor-to-TV rodando!`);
  console.log(`   Tela TV:          http://localhost:${PORT}/tv`);
  console.log(`   Controle Celular: http://${ip}:${PORT}/remote\n`);
  if (process.env.AUTO_LAUNCH_BROWSER !== '0') {
    try {
      await browser.launch();
    } catch (err) {
      console.error('[browser] Falha ao abrir o Chrome:', err.message);
    }
  } else {
    console.log('[browser] AUTO_LAUNCH_BROWSER=0 — aguardando comando do celular para abrir a TV.');
  }
});

async function shutdown() {
  console.log('\nEncerrando Monitor-to-TV...');
  await browser.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
