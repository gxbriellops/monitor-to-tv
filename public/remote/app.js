let ws = null;
let currentState = { tabs: [], currentUrl: '', currentTitle: '' };
let bookmarks = [];
let editMode = false;
let editingBookmarkId = null;

const wsDot = document.getElementById('ws-dot');
const pageTitleEl = document.getElementById('page-title');
const pageUrlEl = document.getElementById('page-url');
const tabsCountEl = document.getElementById('tabs-count');
const urlForm = document.getElementById('url-form');
const urlInput = document.getElementById('url-input');
const relaunchBannerEl = document.getElementById('relaunch-banner');
const bookmarksListEl = document.getElementById('bookmarks-list');
const volumeLabelEl = document.getElementById('volume-label');
const toastEl = document.getElementById('toast');

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2000);
}

function send(type, payload = {}) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function updateStateUI(state) {
  currentState = state || currentState;
  pageTitleEl.textContent = currentState.currentTitle || 'Monitor TV';
  pageUrlEl.textContent = currentState.currentUrl || 'Pronto';
  tabsCountEl.textContent = String((currentState.tabs || []).length || 1);
  if (currentState.connected === false) {
    relaunchBannerEl.classList.remove('hidden');
  } else if (currentState.connected === true) {
    relaunchBannerEl.classList.add('hidden');
  }
  renderTabsModal();
}

function updateVolumeUI(vol) {
  if (!vol) return;
  if (vol.muted) {
    volumeLabelEl.textContent = 'Mudo';
  } else if (vol.volume !== null && vol.volume !== undefined) {
    volumeLabelEl.textContent = `${vol.volume}%`;
  }
}

function renderBookmarks() {
  bookmarksListEl.innerHTML = '';
  for (const b of bookmarks) {
    const card = document.createElement('div');
    card.className = 'bm-card';
    card.style.setProperty('--accent', b.color || '#38bdf8');
    card.onclick = () => {
      if (editMode) return;
      send('navigate', { url: b.url });
      showToast(`Abrindo ${b.title}`);
    };

    const title = document.createElement('div');
    title.className = 'bm-title';
    title.textContent = b.title;

    const url = document.createElement('div');
    url.className = 'bm-url';
    try {
      url.textContent = new URL(b.url).hostname.replace(/^www\./, '');
    } catch {
      url.textContent = b.url;
    }

    card.append(title, url);

    if (editMode) {
      const actions = document.createElement('div');
      actions.className = 'bm-actions';

      const editBtn = document.createElement('button');
      editBtn.className = 'bm-edit';
      editBtn.textContent = '✎';
      editBtn.onclick = (e) => {
        e.stopPropagation();
        openBookmarkModal(b);
      };

      const del = document.createElement('button');
      del.className = 'bm-delete';
      del.textContent = '×';
      del.onclick = async (e) => {
        e.stopPropagation();
        await fetch(`/api/bookmarks/${b.id}`, { method: 'DELETE' });
        showToast('Site removido');
      };

      actions.append(editBtn, del);
      card.appendChild(actions);
    }

    bookmarksListEl.appendChild(card);
  }
}

function renderTabsModal() {
  const list = document.getElementById('tabs-list');
  list.innerHTML = '';
  for (const tab of currentState.tabs || []) {
    const row = document.createElement('div');
    row.className = `tab-item${tab.active ? ' active' : ''}`;

    const info = document.createElement('div');
    info.className = 'tab-item-info';
    info.onclick = () => {
      send('tab:switch', { index: tab.index });
      document.getElementById('tabs-modal').classList.add('hidden');
    };

    const title = document.createElement('div');
    title.className = 'tab-item-title';
    title.textContent = tab.title;

    const url = document.createElement('div');
    url.className = 'tab-item-url';
    url.textContent = tab.url;

    info.append(title, url);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'tab-close';
    closeBtn.textContent = '×';
    closeBtn.onclick = () => send('tab:close', { index: tab.index });

    row.append(info, closeBtn);
    list.appendChild(row);
  }
}

function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => wsDot.classList.add('online');
  ws.onclose = () => {
    wsDot.classList.remove('online');
    setTimeout(connectWs, 1500);
  };
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'init') {
        updateStateUI(msg.payload.state);
        bookmarks = msg.payload.bookmarks || [];
        renderBookmarks();
        updateVolumeUI(msg.payload.volume);
      } else if (msg.type === 'state') {
        updateStateUI(msg.payload);
      } else if (msg.type === 'bookmarks') {
        bookmarks = msg.payload || [];
        renderBookmarks();
      } else if (msg.type === 'volume') {
        updateVolumeUI(msg.payload);
      }
    } catch {
      // ignore
    }
  };
}

// Navigation tabs
document.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('.nav-tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.panel).classList.add('active');
  };
});

// Top bar actions
document.getElementById('btn-home').onclick = () => {
  send('home');
  showToast('Tela inicial da TV');
};

document.getElementById('btn-save-current').onclick = async () => {
  if (!currentState.currentUrl || currentState.currentUrl.includes('/tv')) {
    showToast('Abra um site antes de salvar');
    return;
  }
  const res = await fetch('/api/bookmarks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: currentState.currentTitle,
      url: currentState.currentUrl
    })
  });
  if (res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    showToast(data && data.duplicate ? 'Site já está nos favoritos!' : 'Site salvo nos favoritos!');
  }
};

document.getElementById('btn-relaunch-tv').onclick = () => {
  send('browser:relaunch');
  showToast('Reabrindo Chrome da TV...');
};

// URL form
urlForm.onsubmit = (e) => {
  e.preventDefault();
  const val = urlInput.value.trim();
  if (!val) return;
  send('navigate', { url: val });
  urlInput.value = '';
  urlInput.blur();
  showToast('Abrindo na TV...');
};

// Bookmarks edit & add modal
document.getElementById('btn-edit-bookmarks').onclick = (e) => {
  editMode = !editMode;
  e.target.textContent = editMode ? 'Concluir' : 'Editar';
  renderBookmarks();
};

const bmModal = document.getElementById('bookmark-modal');
const bmModalTitle = document.getElementById('bm-modal-title');
const bmTitleInput = document.getElementById('bm-title');
const bmUrlInput = document.getElementById('bm-url');
const bmColorInput = document.getElementById('bm-color');

function openBookmarkModal(bookmark = null) {
  editingBookmarkId = bookmark ? bookmark.id : null;
  bmModalTitle.textContent = bookmark ? 'Editar Site' : 'Salvar Site';
  bmTitleInput.value = bookmark ? bookmark.title || '' : '';
  bmUrlInput.value = bookmark ? bookmark.url || '' : '';
  bmColorInput.value = bookmark && /^#[0-9a-fA-F]{6}$/.test(bookmark.color || '') ? bookmark.color : '#38bdf8';
  bmModal.classList.remove('hidden');
}

document.getElementById('btn-add-bookmark').onclick = () => openBookmarkModal(null);
document.getElementById('btn-cancel-bm').onclick = () => {
  editingBookmarkId = null;
  bmModal.classList.add('hidden');
};
document.getElementById('bookmark-form').onsubmit = async (e) => {
  e.preventDefault();
  const title = bmTitleInput.value.trim();
  const url = bmUrlInput.value.trim();
  const color = bmColorInput.value || '#38bdf8';
  if (!url) return;
  const isEditing = Boolean(editingBookmarkId);
  const endpoint = isEditing ? `/api/bookmarks/${editingBookmarkId}` : '/api/bookmarks';
  const method = isEditing ? 'PUT' : 'POST';
  const res = await fetch(endpoint, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, url, color })
  });
  if (res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      // ignore
    }
    bmTitleInput.value = '';
    bmUrlInput.value = '';
    bmColorInput.value = '#38bdf8';
    editingBookmarkId = null;
    bmModal.classList.add('hidden');
    if (!isEditing && data && data.duplicate) {
      showToast('Site já está nos favoritos!');
    } else {
      showToast(isEditing ? 'Site atualizado!' : 'Site salvo!');
    }
  }
};

// Tabs modal
const tabsModal = document.getElementById('tabs-modal');
document.getElementById('btn-tabs').onclick = () => {
  renderTabsModal();
  tabsModal.classList.remove('hidden');
};
document.getElementById('btn-close-tabs').onclick = () => tabsModal.classList.add('hidden');
document.getElementById('btn-new-tab').onclick = () => {
  send('tab:new');
  tabsModal.classList.add('hidden');
};

// Generic command & key buttons
document.querySelectorAll('[data-cmd]').forEach((btn) => {
  btn.onclick = () => send(btn.dataset.cmd);
});
document.querySelectorAll('[data-key]').forEach((btn) => {
  btn.onclick = () => send('key:press', { key: btn.dataset.key });
});

// Volume controls
document.getElementById('btn-vol-down').onclick = () => send('volume:down');
document.getElementById('btn-vol-up').onclick = () => send('volume:up');
document.getElementById('btn-vol-mute').onclick = () => send('volume:mute');

// Keyboard form
document.getElementById('kb-form').onsubmit = (e) => {
  e.preventDefault();
  const input = document.getElementById('kb-input');
  const text = input.value;
  if (!text) return;
  send('key:type', { text });
  input.value = '';
  showToast('Texto enviado');
};

// Touchpad logic
const touchpad = document.getElementById('touchpad');
let lastTouch = null;
let lastTwoFingerY = null;
let twoFingerScrollAccum = 0;
let moved = false;
let lastTapTime = 0;
let pendingDx = 0;
let pendingDy = 0;
let moveRafId = null;

function flushMouseMove() {
  moveRafId = null;
  if (pendingDx !== 0 || pendingDy !== 0) {
    send('mouse:move', { dx: pendingDx, dy: pendingDy });
    pendingDx = 0;
    pendingDy = 0;
  }
}

touchpad.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    lastTwoFingerY = null;
    moved = false;
  } else if (e.touches.length === 2) {
    lastTwoFingerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    lastTouch = null;
    moved = true;
  }
});

touchpad.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (e.touches.length === 2) {
    const avgY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    if (lastTwoFingerY !== null) {
      twoFingerScrollAccum += avgY - lastTwoFingerY;
      const stepPx = 18;
      if (Math.abs(twoFingerScrollAccum) >= stepPx) {
        const steps = Math.trunc(twoFingerScrollAccum / stepPx);
        twoFingerScrollAccum -= steps * stepPx;
        send('mouse:scroll', { dx: 0, dy: steps * 30 });
      }
    }
    lastTwoFingerY = avgY;
    moved = true;
  } else if (e.touches.length === 1 && lastTouch) {
    const t = e.touches[0];
    const dx = (t.clientX - lastTouch.x) * 1.8;
    const dy = (t.clientY - lastTouch.y) * 1.8;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      moved = true;
      pendingDx += dx;
      pendingDy += dy;
      if (!moveRafId) {
        moveRafId = requestAnimationFrame(flushMouseMove);
      }
    }
    lastTouch = { x: t.clientX, y: t.clientY };
  }
}, { passive: false });

touchpad.addEventListener('touchend', (e) => {
  if (e.touches.length === 0) {
    if (!moved) {
      const now = Date.now();
      const clickCount = now - lastTapTime < 300 ? 2 : 1;
      lastTapTime = now;
      send('mouse:click', { button: 'left', clickCount });
    }
    lastTouch = null;
    lastTwoFingerY = null;
  } else if (e.touches.length === 1) {
    lastTwoFingerY = null;
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
});

document.getElementById('btn-left-click').onclick = () => send('mouse:click', { button: 'left' });
document.getElementById('btn-right-click').onclick = () => send('mouse:click', { button: 'right' });

// Scroll strip logic
const scrollStrip = document.getElementById('scroll-strip');
let lastScrollY = null;
let stripScrollAccum = 0;
scrollStrip.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    lastScrollY = e.touches[0].clientY;
    stripScrollAccum = 0;
  }
});
scrollStrip.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (e.touches.length === 1 && lastScrollY !== null) {
    const y = e.touches[0].clientY;
    stripScrollAccum += y - lastScrollY;
    const stepPx = 14;
    if (Math.abs(stripScrollAccum) >= stepPx) {
      const steps = Math.trunc(stripScrollAccum / stepPx);
      stripScrollAccum -= steps * stepPx;
      send('mouse:scroll', { dx: 0, dy: steps * 30 });
    }
    lastScrollY = y;
  }
}, { passive: false });
scrollStrip.addEventListener('touchend', () => {
  lastScrollY = null;
  stripScrollAccum = 0;
});

// Monitor & Standby settings modal
const settingsModal = document.getElementById('settings-modal');
const cfgMonitor = document.getElementById('cfg-monitor');
const cfgStandby = document.getElementById('cfg-standby');
const cfgTheme = document.getElementById('cfg-theme');

document.getElementById('btn-settings').onclick = async () => {
  try {
    const res = await fetch('/api/monitors');
    const { monitors = [], settings = {} } = await res.json();
    cfgMonitor.innerHTML = '';
    if (!monitors.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Monitor padrão';
      cfgMonitor.appendChild(opt);
    } else {
      for (const m of monitors) {
        const opt = document.createElement('option');
        opt.value = m.name;
        opt.textContent = `${m.name} (${m.width}x${m.height})${m.primary ? ' ★ Principal' : ''}`;
        cfgMonitor.appendChild(opt);
      }
    }
    if (settings.tvMonitor) cfgMonitor.value = settings.tvMonitor;
    cfgStandby.checked = Boolean(settings.standbyEnabled);
    cfgTheme.value = settings.standbyTheme || 'aurora';
    settingsModal.classList.remove('hidden');
  } catch {
    showToast('Erro ao carregar monitores');
  }
};

document.getElementById('btn-cancel-settings').onclick = () => {
  settingsModal.classList.add('hidden');
};

document.getElementById('btn-power-off-tv').onclick = () => {
  send('browser:close');
  settingsModal.classList.add('hidden');
  showToast('Modo TV desligado');
};

document.getElementById('btn-stop-service').onclick = () => {
  if (!confirm('Encerrar o serviço Monitor-to-TV no PC? Para religar depois, use o atalho no computador.')) return;
  send('system:stop-service');
  settingsModal.classList.add('hidden');
  showToast('Encerrando serviço...');
};

document.getElementById('btn-poweroff-pc').onclick = () => {
  if (!confirm('Tem certeza que deseja encerrar o serviço e DESLIGAR o PC agora?')) return;
  send('system:poweroff');
  settingsModal.classList.add('hidden');
  showToast('Desligando o PC...');
};

document.getElementById('settings-form').onsubmit = async (e) => {
  e.preventDefault();
  const payload = {
    tvMonitor: cfgMonitor.value || null,
    standbyEnabled: cfgStandby.checked,
    standbyTheme: cfgTheme.value
  };
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    settingsModal.classList.add('hidden');
    showToast('Configuração de monitores aplicada!');
  } else {
    showToast('Erro ao aplicar configuração');
  }
};

connectWs();
