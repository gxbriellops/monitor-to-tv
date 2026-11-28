import EventEmitter from 'node:events';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { normalizeUrl } from './bookmarks.js';
import { listMonitors, getSettings } from './monitors.js';

const STANDBY_PROFILE_BASE = path.resolve(process.cwd(), 'data/chrome-standby-profile');
const X11_HELPER = path.resolve(process.cwd(), 'src/x11_input.py');
const CHROME_PATH = process.env.CHROME_PATH || '/usr/bin/google-chrome';

export class BrowserController extends EventEmitter {
  constructor(tvUrl, standbyUrl) {
    super();
    this.tvUrl = tvUrl;
    this.standbyUrl = standbyUrl;
    this.context = null; // truthy when TV mode is active
    this.inputProc = null;
    this.standbyProcs = [];
    this.currentUrl = '';
    this.currentTitle = 'Chrome (Modo Nativo)';
  }

  _ensureInputHelper() {
    if (process.env.NO_BROWSER === '1') return null;
    if (this.inputProc && !this.inputProc.killed) return this.inputProc;
    this.inputProc = spawn('python3', [X11_HELPER], { stdio: ['pipe', 'ignore', 'pipe'] });
    this.inputProc.on('exit', () => {
      this.inputProc = null;
    });
    return this.inputProc;
  }

  _sendInput(cmd) {
    const proc = this._ensureInputHelper();
    if (!proc || !proc.stdin.writable) return;
    proc.stdin.write(JSON.stringify(cmd) + '\n');
  }

  _pickMonitor(monitors, preferredName) {
    if (!monitors.length) return null;
    return (
      monitors.find((m) => m.name === preferredName) ||
      monitors.find((m) => m.primary) ||
      monitors[0]
    );
  }

  _openInRealChrome(url) {
    if (process.env.NO_BROWSER === '1') return;
    const proc = spawn(CHROME_PATH, [url], { detached: true, stdio: 'ignore' });
    proc.unref();
  }

  async launch() {
    if (process.env.NO_BROWSER === '1') {
      console.log('[browser] NO_BROWSER=1 — executando sem abrir o Chrome.');
      return;
    }

    this._ensureInputHelper();
    this.context = true;
    this.currentUrl = this.tvUrl;
    this.currentTitle = 'Monitor TV (Chrome)';
    this._openInRealChrome(this.tvUrl);

    const [settings, monitors] = await Promise.all([getSettings(), listMonitors()]);
    await this.syncStandby(settings, monitors);
    this.emitState();
  }

  async relaunch() {
    await this.launch();
  }

  closeStandby() {
    for (const proc of this.standbyProcs) {
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.standbyProcs = [];
  }

  async syncStandby(settingsArg, monitorsArg) {
    this.closeStandby();
    if (process.env.NO_BROWSER === '1' || !this.standbyUrl) return;
    const settings = settingsArg || (await getSettings());
    if (!settings.standbyEnabled) return;

    const monitors = monitorsArg || (await listMonitors());
    if (monitors.length < 2) return;

    const chosen = this._pickMonitor(monitors, settings.tvMonitor);
    const others = monitors.filter((m) => !chosen || m.name !== chosen.name);
    const url = `${this.standbyUrl}?theme=${encodeURIComponent(settings.standbyTheme || 'aurora')}`;

    others.forEach((m, idx) => {
      const proc = spawn(
        CHROME_PATH,
        [
          `--user-data-dir=${STANDBY_PROFILE_BASE}-${idx}`,
          `--app=${url}`,
          `--window-position=${m.x},${m.y}`,
          `--window-size=${m.width},${m.height}`,
          '--start-fullscreen',
          '--no-first-run',
          '--no-default-browser-check'
        ],
        { stdio: 'ignore' }
      );
      this.standbyProcs.push(proc);
    });
  }

  async applyDisplaySettings(settings) {
    if (process.env.NO_BROWSER === '1') return;
    const monitors = await listMonitors();
    await this.syncStandby(settings, monitors);
  }

  async getState() {
    return {
      connected: Boolean(this.context) || process.env.NO_BROWSER !== '1',
      activeIndex: 0,
      currentUrl: this.currentUrl,
      currentTitle: this.currentTitle,
      tabs: [
        {
          index: 0,
          title: this.currentTitle,
          url: this.currentUrl || this.tvUrl,
          active: true
        }
      ]
    };
  }

  async emitState() {
    const state = await this.getState();
    this.emit('state', state);
  }

  async navigate(input) {
    const url = normalizeUrl(input);
    if (!url) return;
    this.context = true;
    this.currentUrl = url;
    try {
      this.currentTitle = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      this.currentTitle = url;
    }
    this._openInRealChrome(url);
    this.emitState();
  }

  async goHome() {
    this.context = true;
    this.currentUrl = this.tvUrl;
    this.currentTitle = 'Monitor TV';
    this._openInRealChrome(this.tvUrl);
    this.emitState();
  }

  async goBack() {
    this._sendInput({ action: 'key', key: 'Alt+ArrowLeft' });
  }

  async goForward() {
    this._sendInput({ action: 'key', key: 'Alt+ArrowRight' });
  }

  async reload() {
    this._sendInput({ action: 'key', key: 'Control+r' });
  }

  async newTab(url) {
    if (url) {
      await this.navigate(url);
    } else {
      this._sendInput({ action: 'key', key: 'Control+t' });
    }
  }

  async switchTab() {
    this._sendInput({ action: 'key', key: 'Control+Tab' });
  }

  async closeTab() {
    this._sendInput({ action: 'key', key: 'Control+w' });
  }

  async mouseMove(dx, dy) {
    this._sendInput({ action: 'move', dx, dy });
  }

  async mouseClick(button = 'left', clickCount = 1) {
    this._sendInput({ action: 'click', button, clickCount });
  }

  async mouseScroll(dx = 0, dy = 0) {
    this._sendInput({ action: 'scroll', dx, dy });
  }

  async keyPress(key) {
    if (!key) return;
    this._sendInput({ action: 'key', key });
  }

  async keyType(text) {
    if (!text) return;
    this._sendInput({ action: 'type', text });
  }

  async close() {
    this.closeStandby();
    this.context = null;
    if (this.inputProc) {
      try {
        this.inputProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.inputProc = null;
    }
  }
}
