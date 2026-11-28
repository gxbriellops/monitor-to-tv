import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_SETTINGS = {
  tvMonitor: null,
  standbyEnabled: false,
  standbyTheme: 'aurora'
};

export function parseXrandrMonitors(stdout) {
  const monitors = [];
  const lines = String(stdout || '').split('\n');
  for (const line of lines) {
    // Example: " 0: +*DP-2 1920/527x1080/296+1920+0  DP-2"
    const match = line.match(/^\s*\d+:\s+(\+\*?|\*?)(\S+)\s+(\d+)(?:\/\d+)?x(\d+)(?:\/\d+)?([+-]\d+)([+-]\d+)/);
    if (!match) continue;
    const [, flags, name, w, h, x, y] = match;
    monitors.push({
      name,
      primary: flags.includes('*'),
      width: Number(w),
      height: Number(h),
      x: Number(x),
      y: Number(y)
    });
  }
  return monitors;
}

export async function listMonitors() {
  try {
    const { stdout } = await execFileAsync('xrandr', ['--listmonitors'], { timeout: 3000 });
    return parseXrandrMonitors(stdout);
  } catch {
    return [];
  }
}

export async function getSettings() {
  try {
    const raw = await fs.readFile(SETTINGS_FILE, 'utf-8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(patch = {}) {
  const current = await getSettings();
  const next = {
    tvMonitor: patch.tvMonitor !== undefined ? patch.tvMonitor : current.tvMonitor,
    standbyEnabled: patch.standbyEnabled !== undefined ? Boolean(patch.standbyEnabled) : current.standbyEnabled,
    standbyTheme: patch.standbyTheme !== undefined ? String(patch.standbyTheme) : current.standbyTheme
  };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}
