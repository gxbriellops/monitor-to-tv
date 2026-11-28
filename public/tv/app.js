const clockEl = document.getElementById('clock');
const dateEl = document.getElementById('date');
const gridEl = document.getElementById('bookmarks-grid');
const qrImgEl = document.getElementById('qr-img');
const remoteUrlEl = document.getElementById('remote-url');

function updateClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  dateEl.textContent = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function renderBookmarks(bookmarks) {
  gridEl.innerHTML = '';
  for (const b of bookmarks) {
    const host = getHostname(b.url);
    const card = document.createElement('a');
    card.className = 'app-card';
    card.href = b.url;
    card.style.setProperty('--accent', b.color || '#38bdf8');

    const iconWrap = document.createElement('div');
    iconWrap.className = 'app-icon';
    const img = document.createElement('img');
    img.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    img.alt = '';
    img.onerror = () => {
      iconWrap.textContent = (b.title || '?')[0].toUpperCase();
    };
    iconWrap.appendChild(img);

    const meta = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'app-title';
    title.textContent = b.title;
    const hostEl = document.createElement('div');
    hostEl.className = 'app-host';
    hostEl.textContent = host;
    meta.append(title, hostEl);

    card.append(iconWrap, meta);
    gridEl.appendChild(card);
  }
}

async function loadInfo() {
  try {
    const res = await fetch('/api/info');
    const data = await res.json();
    qrImgEl.src = data.qrDataUrl;
    remoteUrlEl.textContent = data.remoteUrl;
  } catch {
    remoteUrlEl.textContent = 'Erro ao carregar IP';
  }
}

function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'init' && msg.payload?.bookmarks) {
        renderBookmarks(msg.payload.bookmarks);
      } else if (msg.type === 'bookmarks') {
        renderBookmarks(msg.payload);
      }
    } catch {
      // ignore
    }
  };
  ws.onclose = () => setTimeout(connectWs, 2000);
}

updateClock();
setInterval(updateClock, 10000);
loadInfo();
connectWs();
