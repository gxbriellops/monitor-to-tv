import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BOOKMARKS_FILE = path.join(DATA_DIR, 'bookmarks.json');

const DEFAULT_BOOKMARKS = [
  { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com', color: '#FF0000' },
  { id: 'netflix', title: 'Netflix', url: 'https://www.netflix.com', color: '#E50914' },
  { id: 'twitch', title: 'Twitch', url: 'https://www.twitch.tv', color: '#9146FF' },
  { id: 'primevideo', title: 'Prime Video', url: 'https://www.primevideo.com', color: '#00A8E1' },
  { id: 'disneyplus', title: 'Disney+', url: 'https://www.disneyplus.com', color: '#113CCF' },
  { id: 'google', title: 'Google', url: 'https://www.google.com', color: '#4285F4' }
];

const PALETTE = ['#E50914', '#2563EB', '#7C3AED', '#059669', '#D97706', '#DB2777', '#0891B2'];

export function normalizeUrl(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

async function ensureFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(BOOKMARKS_FILE);
  } catch {
    await fs.writeFile(BOOKMARKS_FILE, JSON.stringify(DEFAULT_BOOKMARKS, null, 2), 'utf-8');
  }
}

export async function getBookmarks() {
  await ensureFile();
  const raw = await fs.readFile(BOOKMARKS_FILE, 'utf-8');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_BOOKMARKS;
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

async function saveBookmarks(list) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(BOOKMARKS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  return list;
}

export async function addBookmark({ title, url, color }) {
  const normalized = normalizeUrl(url);
  if (!normalized) throw new Error('URL inválida');

  const list = await getBookmarks();
  const key = normalized.replace(/\/+$/, '');
  const existing = list.find((b) => normalizeUrl(b.url).replace(/\/+$/, '') === key);
  if (existing) {
    return { item: existing, bookmarks: list, duplicate: true };
  }

  let cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    try {
      cleanTitle = new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      cleanTitle = normalized;
    }
  }

  const item = {
    id: crypto.randomUUID().slice(0, 8),
    title: cleanTitle,
    url: normalized,
    color: color || PALETTE[list.length % PALETTE.length]
  };

  list.push(item);
  await saveBookmarks(list);
  return { item, bookmarks: list };
}

export async function updateBookmark(id, { title, url, color }) {
  const list = await getBookmarks();
  const idx = list.findIndex((b) => b.id === id);
  if (idx === -1) throw new Error('Site não encontrado');

  if (title !== undefined) list[idx].title = String(title).trim() || list[idx].title;
  if (url !== undefined) list[idx].url = normalizeUrl(url) || list[idx].url;
  if (color !== undefined) list[idx].color = color;

  await saveBookmarks(list);
  return { item: list[idx], bookmarks: list };
}

export async function deleteBookmark(id) {
  const list = await getBookmarks();
  const filtered = list.filter((b) => b.id !== id);
  await saveBookmarks(filtered);
  return filtered;
}
