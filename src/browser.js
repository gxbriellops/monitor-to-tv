import EventEmitter from 'node:events';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { normalizeUrl } from './bookmarks.js';

const PROFILE_DIR = path.resolve(process.cwd(), 'data/chrome-profile');
const CHROME_PATH = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const CURSOR_SCRIPT = `
(() => {
  if (window.__mtvCursorInit) return;
  window.__mtvCursorInit = true;
  const dot = document.createElement('div');
  dot.id = '__mtv_cursor';
  Object.assign(dot.style, {
    position: 'fixed',
    width: '20px',
    height: '20px',
    borderRadius: '50%',
    background: 'rgba(56, 189, 248, 0.85)',
    border: '2px solid #ffffff',
    boxShadow: '0 0 12px rgba(0,0,0,0.6)',
    pointerEvents: 'none',
    zIndex: '2147483647',
    transform: 'translate(-50%, -50%)',
    transition: 'opacity 0.25s ease',
    opacity: '0',
    left: '50vw',
    top: '50vh'
  });
  let hideTimer = null;
  window.__mtvMoveCursor = (x, y) => {
    if (!dot.isConnected && document.body) document.body.appendChild(dot);
    dot.style.left = x + 'px';
    dot.style.top = y + 'px';
    dot.style.opacity = '1';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { dot.style.opacity = '0'; }, 2500);
  };
  if (document.body) document.body.appendChild(dot);
  else document.addEventListener('DOMContentLoaded', () => document.body.appendChild(dot));
})();
`;

export class BrowserController extends EventEmitter {
  constructor(tvUrl) {
    super();
    this.tvUrl = tvUrl;
    this.context = null;
    this.activePage = null;
    this.cursor = { x: 640, y: 360 };
    this.viewport = { w: 1920, h: 1080 };
    this._viewportUpdatedAt = 0;
  }

  async launch() {
    if (process.env.NO_BROWSER === '1') {
      console.log('[browser] NO_BROWSER=1 — executando sem abrir o Chrome.');
      return;
    }

    this.context = await chromium.launchPersistentContext(PROFILE_DIR, {
      executablePath: CHROME_PATH,
      headless: false,
      viewport: null,
      ignoreDefaultArgs: ['--enable-automation'],
      args: [
        '--start-fullscreen',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-infobars'
      ]
    });

    this.context.on('close', () => {
      this.context = null;
      this.activePage = null;
      this.emitState();
    });

    await this.context.addInitScript(CURSOR_SCRIPT);

    this.context.on('page', (page) => {
      this._attachPageListeners(page);
      this.activePage = page;
      this._refreshViewport(page);
      this.emitState();
    });

    const pages = this.context.pages();
    this.activePage = pages[0] || (await this.context.newPage());
    this._attachPageListeners(this.activePage);

    await this.activePage.goto(this.tvUrl, { waitUntil: 'domcontentloaded' });
    await this._refreshViewport(this.activePage);
    this.emitState();
  }

  async relaunch() {
    if (!this.context) {
      await this.launch();
    }
  }

  async _refreshViewport(page) {
    if (!page || page.isClosed()) return;
    this._viewportUpdatedAt = Date.now();
    try {
      const dims = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
      if (dims && dims.w > 0 && dims.h > 0) {
        this.viewport = dims;
      }
    } catch {
      // keep cached viewport
    }
  }

  _attachPageListeners(page) {
    const notify = () => this.emitState();
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) notify();
    });
    page.on('load', () => {
      if (this.activePage === page) this._refreshViewport(page);
      notify();
    });
    page.on('close', () => {
      if (this.activePage === page) {
        const remaining = this.context?.pages().filter((p) => !p.isClosed()) || [];
        this.activePage = remaining[remaining.length - 1] || null;
        if (this.activePage) this._refreshViewport(this.activePage);
      }
      notify();
    });
  }

  async _ensureActivePage() {
    if (!this.context) return null;
    if (!this.activePage || this.activePage.isClosed()) {
      const pages = this.context.pages().filter((p) => !p.isClosed());
      this.activePage = pages[0] || (await this.context.newPage());
    }
    return this.activePage;
  }

  async getState() {
    if (!this.context) {
      return { connected: false, activeIndex: 0, currentUrl: '', currentTitle: 'Chrome desconectado', tabs: [] };
    }
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const tabs = await Promise.all(
      pages.map(async (p, index) => {
        let title = '';
        try {
          title = await p.title();
        } catch {
          title = p.url();
        }
        return {
          index,
          title: title || p.url() || 'Nova aba',
          url: p.url(),
          active: p === this.activePage
        };
      })
    );
    const active = tabs.find((t) => t.active) || tabs[0];
    return {
      connected: true,
      activeIndex: active ? active.index : 0,
      currentUrl: active ? active.url : '',
      currentTitle: active ? active.title : '',
      tabs
    };
  }

  async emitState() {
    const state = await this.getState();
    this.emit('state', state);
  }

  async navigate(input) {
    const page = await this._ensureActivePage();
    if (!page) return;
    const url = normalizeUrl(input);
    if (!url) return;
    await page.bringToFront();
    await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async goHome() {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.bringToFront();
    await page.goto(this.tvUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async goBack() {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async goForward() {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async reload() {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async newTab(url) {
    if (!this.context) return;
    const page = await this.context.newPage();
    this.activePage = page;
    await page.bringToFront();
    await page.goto(url ? normalizeUrl(url) : this.tvUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    this.emitState();
  }

  async switchTab(index) {
    if (!this.context) return;
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const target = pages[index];
    if (!target) return;
    this.activePage = target;
    await target.bringToFront();
    this._refreshViewport(target);
    this.emitState();
  }

  async closeTab(index) {
    if (!this.context) return;
    const pages = this.context.pages().filter((p) => !p.isClosed());
    const target = pages[index];
    if (!target) return;
    if (pages.length === 1) {
      await target.goto(this.tvUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
    } else {
      await target.close();
    }
    this.emitState();
  }

  async mouseMove(dx, dy) {
    const page = await this._ensureActivePage();
    if (!page) return;
    if (Date.now() - this._viewportUpdatedAt > 5000) {
      this._refreshViewport(page);
    }
    this.cursor.x = Math.max(0, Math.min(this.viewport.w - 1, this.cursor.x + dx));
    this.cursor.y = Math.max(0, Math.min(this.viewport.h - 1, this.cursor.y + dy));
    await page.mouse.move(this.cursor.x, this.cursor.y).catch(() => {});
    page.evaluate(({ x, y }) => window.__mtvMoveCursor?.(x, y), this.cursor).catch(() => {});
  }

  async mouseClick(button = 'left', clickCount = 1) {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.mouse.click(this.cursor.x, this.cursor.y, { button, clickCount });
  }

  async mouseScroll(dx = 0, dy = 0) {
    const page = await this._ensureActivePage();
    if (!page) return;
    await page.mouse.wheel(dx, dy);
  }

  async keyPress(key) {
    const page = await this._ensureActivePage();
    if (!page || !key) return;
    await page.keyboard.press(key);
  }

  async keyType(text) {
    const page = await this._ensureActivePage();
    if (!page || !text) return;
    await page.keyboard.type(text, { delay: 15 });
  }

  async close() {
    if (this.context) {
      await this.context.close().catch(() => {});
      this.context = null;
    }
  }
}
