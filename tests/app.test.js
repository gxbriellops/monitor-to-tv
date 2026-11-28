import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { normalizeUrl } from '../src/bookmarks.js';

const TEST_PORT = 3498;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function waitForServer(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/info`);
      if (res.ok) return;
    } catch {
      // Servidor ainda iniciando
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Servidor não respondeu em ${url} dentro de ${timeoutMs}ms`);
}

describe('normalizeUrl', () => {
  it('mantém URLs que já possuem protocolo http/https', () => {
    assert.equal(normalizeUrl('https://www.youtube.com/watch?v=123'), 'https://www.youtube.com/watch?v=123');
    assert.equal(normalizeUrl('http://localhost:3000'), 'http://localhost:3000');
  });

  it('adiciona https:// em domínios sem protocolo', () => {
    assert.equal(normalizeUrl('netflix.com'), 'https://netflix.com');
    assert.equal(normalizeUrl('www.twitch.tv/directory'), 'https://www.twitch.tv/directory');
  });

  it('converte termos de busca em pesquisa do Google', () => {
    assert.equal(
      normalizeUrl('filmes de ficção'),
      'https://www.google.com/search?q=filmes%20de%20fic%C3%A7%C3%A3o'
    );
  });

  it('retorna string vazia para entradas vazias', () => {
    assert.equal(normalizeUrl('   '), '');
    assert.equal(normalizeUrl(''), '');
  });
});

describe('Servidor Monitor-to-TV (HTTP e WebSocket)', () => {
  let serverProc;

  before(async () => {
    serverProc = spawn(process.execPath, ['src/server.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        NO_BROWSER: '1'
      },
      stdio: 'ignore'
    });

    await waitForServer(BASE_URL);
  });

  after(async () => {
    if (!serverProc || serverProc.exitCode !== null) return;

    await new Promise((resolve) => {
      const killTimer = setTimeout(() => {
        if (serverProc.exitCode === null) {
          serverProc.kill('SIGKILL');
        }
      }, 3000);

      serverProc.once('close', () => {
        clearTimeout(killTimer);
        resolve();
      });

      serverProc.kill('SIGTERM');
    });
  });

  it('GET /api/info retorna remoteUrl e qrDataUrl PNG', async () => {
    const res = await fetch(`${BASE_URL}/api/info`);
    assert.equal(res.status, 200);

    const data = await res.json();
    assert.equal(data.port, TEST_PORT);
    assert.match(data.remoteUrl, new RegExp(`^http://.+:${TEST_PORT}/remote$`));
    assert.ok(
      typeof data.qrDataUrl === 'string' && data.qrDataUrl.startsWith('data:image/png;base64,'),
      'qrDataUrl deve ser uma imagem PNG em base64'
    );
  });

  it('GET /tv/ e GET /remote/ retornam HTTP 200', async () => {
    const [tvRes, remoteRes] = await Promise.all([
      fetch(`${BASE_URL}/tv/`),
      fetch(`${BASE_URL}/remote/`)
    ]);

    assert.equal(tvRes.status, 200);
    assert.equal(remoteRes.status, 200);
  });

  it('fluxo completo de /api/bookmarks (POST, PUT, DELETE)', async () => {
    // POST - cria bookmark
    const createRes = await fetch(`${BASE_URL}/api/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Site Teste',
        url: 'example.com'
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.ok(created.item?.id);
    assert.equal(created.item.title, 'Site Teste');
    assert.equal(created.item.url, 'https://example.com');
    assert.ok(created.bookmarks.some((b) => b.id === created.item.id));

    const id = created.item.id;

    // PUT - atualiza título e URL
    const updateRes = await fetch(`${BASE_URL}/api/bookmarks/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Site Atualizado',
        url: 'https://example.org/tv'
      })
    });
    assert.equal(updateRes.status, 200);
    const updated = await updateRes.json();
    assert.equal(updated.item.id, id);
    assert.equal(updated.item.title, 'Site Atualizado');
    assert.equal(updated.item.url, 'https://example.org/tv');

    // DELETE - remove bookmark
    const deleteRes = await fetch(`${BASE_URL}/api/bookmarks/${id}`, {
      method: 'DELETE'
    });
    assert.equal(deleteRes.status, 200);
    const deleted = await deleteRes.json();
    assert.ok(!deleted.bookmarks.some((b) => b.id === id));
  });

  it('WebSocket em /ws recebe evento init com bookmarks e state', async () => {
    const message = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws`);
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timeout aguardando mensagem init do WebSocket'));
      }, 5000);

      ws.once('message', (raw) => {
        clearTimeout(timeout);
        ws.close();
        try {
          resolve(JSON.parse(raw.toString()));
        } catch (err) {
          reject(err);
        }
      });

      ws.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert.equal(message.type, 'init');
    assert.ok(Array.isArray(message.payload?.bookmarks), 'payload.bookmarks deve ser um array');
    assert.equal(typeof message.payload?.state, 'object', 'payload.state deve ser um objeto');
    assert.notEqual(message.payload?.state, null);
  });
});
