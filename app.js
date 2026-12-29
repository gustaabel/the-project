(() => {
  'use strict';

  const STORAGE_CUSTOM = 'deskplay_custom_games_v1';
  const STORAGE_FAVS = 'deskplay_favorites_v1';
  const STORAGE_RECENT = 'deskplay_recent_v1';

  const state = {
    baseGames: [],
    customGames: readJson(STORAGE_CUSTOM, []),
    favorites: new Set(readJson(STORAGE_FAVS, [])),
    recent: readJson(STORAGE_RECENT, []),
    view: 'games', // games | recent | favorites | proxy | json
    category: 'All',
    search: '',
    activeGameId: null,
    wideMode: false,
    proxyHistory: [],
    proxyCurrentUrl: '',
    proxyUseProxy: true,
  };

  // Elements
  const els = {
    brandLink: document.getElementById('brandLink'),
    navLinks: Array.from(document.querySelectorAll('.nav-link')),
    openAddModalBtn: document.getElementById('openAddModalBtn'),
    catalogView: document.getElementById('catalogView'),
    playerView: document.getElementById('playerView'),
    proxyView: document.getElementById('proxyView'),
    jsonView: document.getElementById('jsonView'),
    dockItems: Array.from(document.querySelectorAll('[data-dock-view]')),
    dockGames: document.getElementById('dockGames'),
    dockAddBtn: document.getElementById('dockAddBtn'),
    viewTitle: document.getElementById('viewTitle'),
    viewSubtitle: document.getElementById('viewSubtitle'),
    catalogSearchForm: document.getElementById('catalogSearchForm'),
    searchInput: document.getElementById('searchInput'),
    filterBar: document.getElementById('filterBar'),
    catalogCount: document.getElementById('catalogCount'),
    gamesGrid: document.getElementById('gamesGrid'),
    emptyState: document.getElementById('emptyState'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyText: document.getElementById('emptyText'),
    clearFilterBtn: document.getElementById('clearFilterBtn'),
    errorBanner: document.getElementById('errorBanner'),
    playerContainer: document.getElementById('playerContainer'),
    backToGridBtn: document.getElementById('backToGridBtn'),
    backToGridLabel: document.getElementById('backToGridLabel'),
    favoriteActiveBtn: document.getElementById('favoriteActiveBtn'),
    favoriteActiveLabel: document.getElementById('favoriteActiveLabel'),
    reloadFrameBtn: document.getElementById('reloadFrameBtn'),
    wideModeBtn: document.getElementById('wideModeBtn'),
    wideModeLabel: document.getElementById('wideModeLabel'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    frameShell: document.getElementById('frameShell'),
    frameMount: document.getElementById('frameMount'),
    playerTitle: document.getElementById('playerTitle'),
    playerSubline: document.getElementById('playerSubline'),
    playerDesc: document.getElementById('playerDesc'),
    toggleEmbedBtn: document.getElementById('toggleEmbedBtn'),
    deleteCustomBtn: document.getElementById('deleteCustomBtn'),
    embedBox: document.getElementById('embedBox'),
    embedCode: document.getElementById('embedCode'),
    copyEmbedBtn: document.getElementById('copyEmbedBtn'),
    upNextSection: document.getElementById('upNextSection'),
    upNextHeading: document.getElementById('upNextHeading'),
    upNextGrid: document.getElementById('upNextGrid'),
    proxyLaunchHead: document.getElementById('proxyLaunchHead'),
    proxyOmniboxForm: document.getElementById('proxyOmniboxForm'),
    proxyQueryInput: document.getElementById('proxyQueryInput'),
    proxyShortcuts: document.getElementById('proxyShortcuts'),
    proxyResultsWrap: document.getElementById('proxyResultsWrap'),
    proxyResultsMeta: document.getElementById('proxyResultsMeta'),
    openOnBraveLink: document.getElementById('openOnBraveLink'),
    proxyResultsList: document.getElementById('proxyResultsList'),
    proxyBrowser: document.getElementById('proxyBrowser'),
    proxyCloseBrowserBtn: document.getElementById('proxyCloseBrowserBtn'),
    proxyBackBtn: document.getElementById('proxyBackBtn'),
    proxyReloadBtn: document.getElementById('proxyReloadBtn'),
    proxyAddressForm: document.getElementById('proxyAddressForm'),
    proxyAddressInput: document.getElementById('proxyAddressInput'),
    proxyModeBtn: document.getElementById('proxyModeBtn'),
    proxyDirectLink: document.getElementById('proxyDirectLink'),
    proxyFrame: document.getElementById('proxyFrame'),
    jsonSummary: document.getElementById('jsonSummary'),
    jsonPreview: document.getElementById('jsonPreview'),
    copyJsonBtn: document.getElementById('copyJsonBtn'),
    downloadJsonBtn: document.getElementById('downloadJsonBtn'),
    resetCustomBtn: document.getElementById('resetCustomBtn'),
    addModal: document.getElementById('addModal'),
    addGameForm: document.getElementById('addGameForm'),
    closeAddModalBtn: document.getElementById('closeAddModalBtn'),
    cancelAddModalBtn: document.getElementById('cancelAddModalBtn'),
    inputTitle: document.getElementById('inputTitle'),
    inputCategory: document.getElementById('inputCategory'),
    inputIframe: document.getElementById('inputIframe'),
    inputControls: document.getElementById('inputControls'),
    inputThumb: document.getElementById('inputThumb'),
    inputDesc: document.getElementById('inputDesc'),
    formError: document.getElementById('formError'),
    toast: document.getElementById('toast'),
  };

  let toastTimer = null;

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
  }

  function allGames() {
    return [...state.baseGames, ...state.customGames];
  }

  function isSafeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const trimmed = rawUrl.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith('./') || trimmed.startsWith('/') || trimmed.startsWith('../')) {
      return !trimmed.startsWith('//');
    }
    try {
      const parsed = new URL(trimmed, window.location.origin);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  /**
   * Parses an iframe HTML string stored in games.json safely without raw innerHTML.
   * Returns a safe DOM <iframe> element or null if invalid.
   */
  function createSafeIframe(iframeInput, fallbackTitle) {
    const raw = (iframeInput || '').trim();
    if (!raw) return null;

    let src = '';
    let title = fallbackTitle || 'Embedded Game';
    let allow = 'fullscreen; gamepad';
    let referrerpolicy = '';
    let sandbox = '';

    if (/^<iframe\b/i.test(raw)) {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const parsed = doc.querySelector('iframe');
      if (!parsed) return null;
      src = parsed.getAttribute('src') || '';
      if (parsed.getAttribute('title')) title = parsed.getAttribute('title');
      if (parsed.getAttribute('allow')) allow = parsed.getAttribute('allow');
      if (parsed.getAttribute('referrerpolicy')) referrerpolicy = parsed.getAttribute('referrerpolicy');
      if (parsed.getAttribute('sandbox')) sandbox = parsed.getAttribute('sandbox');
    } else {
      src = raw;
    }

    if (!isSafeUrl(src)) return null;

    const frame = document.createElement('iframe');
    frame.src = src;
    frame.title = title;
    frame.allow = allow;
    if (referrerpolicy) frame.referrerPolicy = referrerpolicy;
    frame.setAttribute('allowfullscreen', '');
    frame.loading = 'eager';
    if (sandbox) {
      frame.setAttribute('sandbox', sandbox);
    }
    return frame;
  }

  function buildFallbackArt(kind, title, category) {
    const box = document.createElement('div');
    box.className = 'card-fallback';

    if (kind === 'memory') {
      box.innerHTML = `
        <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect width="400" height="300" fill="#0f0f14"/>
          <rect x="64" y="42" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="136" y="42" width="58" height="64" rx="6" fill="#f4f4f6" stroke="#c9c9ce" stroke-width="2"/>
          <polygon points="165,60 179,74 165,88 151,74" fill="#111115"/>
          <rect x="208" y="42" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="280" y="42" width="58" height="64" rx="6" fill="#272730" stroke="#9898a3" stroke-width="1.5"/>
          <circle cx="309" cy="74" r="12" fill="#e4e4eb"/>
          <rect x="64" y="118" width="58" height="64" rx="6" fill="#272730" stroke="#9898a3" stroke-width="1.5"/>
          <circle cx="93" cy="150" r="12" fill="#e4e4eb"/>
          <rect x="136" y="118" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="208" y="118" width="58" height="64" rx="6" fill="#f4f4f6" stroke="#c9c9ce" stroke-width="2"/>
          <polygon points="237,136 251,150 237,164 223,150" fill="#111115"/>
          <rect x="280" y="118" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="64" y="194" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="136" y="194" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="208" y="194" width="58" height="64" rx="6" fill="#1c1c24"/>
          <rect x="280" y="194" width="58" height="64" rx="6" fill="#1c1c24"/>
        </svg>`;
      return box;
    }

    if (kind === 'skyhop') {
      box.innerHTML = `
        <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect width="400" height="300" fill="#0d0e12"/>
          <rect y="226" width="400" height="74" fill="#15161d"/>
          <rect x="190" y="0" width="42" height="92" fill="#262832"/>
          <rect x="186" y="82" width="50" height="10" fill="#3b3e4c"/>
          <rect x="190" y="176" width="42" height="98" fill="#262832"/>
          <rect x="186" y="176" width="50" height="10" fill="#3b3e4c"/>
          <rect x="312" y="0" width="42" height="122" fill="#20222b"/>
          <rect x="308" y="112" width="50" height="10" fill="#353846"/>
          <rect x="312" y="204" width="42" height="70" fill="#20222b"/>
          <rect x="308" y="204" width="50" height="10" fill="#353846"/>
          <rect y="274" width="400" height="26" fill="#1e2028"/>
          <circle cx="116" cy="136" r="14" fill="#f4f4f6"/>
          <circle cx="121" cy="132" r="3.6" fill="#09090b"/>
        </svg>`;
      return box;
    }

    // Monochrome chrome-silver geometric cover art matched to the Zawad Games title
    const gid = `zg_${Math.random().toString(36).slice(2, 8)}`;
    const cat = (category || '').toLowerCase();
    let motif = `
      <circle cx="200" cy="100" r="44" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
      <circle cx="200" cy="100" r="64" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1" stroke-dasharray="4 6"/>
    `;
    if (cat === 'action') {
      motif = `
        <path d="M130 100 H270 M200 44 V156" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
        <polygon points="200,52 248,100 200,148 152,100" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
      `;
    } else if (cat === 'arcade') {
      motif = `
        <path d="M60 156 L140 52 M120 156 L200 52 M200 156 L280 52 M260 156 L340 52" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <rect x="148" y="64" width="104" height="72" rx="14" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      `;
    } else if (cat === 'sports') {
      motif = `
        <path d="M40 132 Q200 52 360 132" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="1"/>
        <path d="M90 152 Q200 84 310 152" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
        <circle cx="200" cy="100" r="46" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      `;
    }

    box.innerHTML = `
      <svg viewBox="0 0 400 250" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="${gid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#17171d"/>
            <stop offset="100%" stop-color="#0b0b0e"/>
          </linearGradient>
          <radialGradient id="${gid}_glow" cx="50%" cy="40%" r="58%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16"/>
            <stop offset="55%" stop-color="#c9c9ce" stop-opacity="0.06"/>
            <stop offset="100%" stop-color="#0b0b0e" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="${gid}_silver" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="100%" stop-color="#b8b8c2"/>
          </linearGradient>
        </defs>
        <rect width="400" height="250" fill="url(#${gid}_bg)"/>
        <rect width="400" height="250" fill="url(#${gid}_glow)"/>
        ${motif}
        <circle cx="200" cy="100" r="26" fill="url(#${gid}_silver)"/>
        <polygon points="193,89 213,100 193,111" fill="#09090b"/>
        <text x="200" y="168" text-anchor="middle" fill="#f4f4f6" font-family="Outfit, sans-serif" font-size="21" font-weight="600" letter-spacing="-0.3">${escapeXml((title || 'Game').slice(0, 22))}</text>
      </svg>`;
    return box;
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function slugify(text) {
    return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom-game';
  }

  function renderFilters() {
    els.filterBar.innerHTML = '';

    const categories = ['All', ...new Set(allGames().map(g => g.category).filter(Boolean))];
    if (!categories.includes(state.category)) state.category = 'All';

    categories.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `filter-tab${state.category === cat ? ' active' : ''}`;
      btn.setAttribute('aria-selected', String(state.category === cat));
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        state.category = cat;
        renderFilters();
        renderGrid();
      });
      els.filterBar.appendChild(btn);
    });
  }

  function filteredGames() {
    const games = allGames();
    const q = state.search.trim().toLowerCase();
    let list = games;

    if (state.view === 'recent') {
      const byId = new Map(games.map(g => [g.id, g]));
      list = state.recent.map(id => byId.get(id)).filter(Boolean);
    } else if (state.view === 'favorites') {
      list = games.filter(g => state.favorites.has(g.id));
    }

    if (state.category !== 'All') {
      list = list.filter(g => g.category === state.category);
    }

    if (q) {
      list = list.filter(g =>
        (g.title || '').toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q) ||
        (g.controls || '').toLowerCase().includes(q)
      );
    }

    return list;
  }

  function createGameCard(game) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'game-card';
    card.addEventListener('click', () => openGame(game.id));

    const media = document.createElement('div');
    media.className = 'card-media';

    if (game.thumbnail && isSafeUrl(game.thumbnail)) {
      const img = document.createElement('img');
      img.src = game.thumbnail;
      img.alt = `${game.title} thumbnail`;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        media.innerHTML = '';
        media.appendChild(buildFallbackArt(game.fallbackArt, game.title, game.category));
      }, { once: true });
      media.appendChild(img);
    } else {
      media.appendChild(buildFallbackArt(game.fallbackArt, game.title, game.category));
    }

    const body = document.createElement('div');
    body.className = 'card-body';

    const titleRow = document.createElement('div');
    titleRow.className = 'card-title-row';

    const title = document.createElement('h3');
    title.className = 'card-title';
    title.textContent = game.title;
    titleRow.appendChild(title);

    if (state.favorites.has(game.id)) {
      const fav = document.createElement('span');
      fav.className = 'card-fav-mark';
      fav.textContent = 'Saved';
      titleRow.appendChild(fav);
    }

    const metaRow = document.createElement('div');
    metaRow.className = 'card-meta-row';

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const parts = [game.category || 'Arcade', game.controls || 'Keyboard / Mouse'].filter(Boolean);
    parts.forEach((p, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        meta.appendChild(sep);
      }
      const s = document.createElement('span');
      s.textContent = p;
      meta.appendChild(s);
    });

    const launchCue = document.createElement('span');
    launchCue.className = 'card-launch';
    launchCue.setAttribute('aria-hidden', 'true');
    launchCue.textContent = 'Play →';

    metaRow.append(meta, launchCue);
    body.append(titleRow, metaRow);
    card.append(media, body);
    return card;
  }

  function syncDockState() {
    els.dockItems.forEach(item => {
      const isActive = !state.activeGameId && item.dataset.dockView === state.view;
      item.classList.toggle('active', isActive);
    });
    if (els.dockGames) {
      els.dockGames.querySelectorAll('.dock-game-tile').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.gameId === state.activeGameId);
      });
    }
  }

  function renderDockGames() {
    if (!els.dockGames) return;
    els.dockGames.innerHTML = '';
    allGames().slice(0, 5).forEach(game => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-item dock-game-tile${state.activeGameId === game.id ? ' active' : ''}`;
      btn.dataset.gameId = game.id;
      btn.setAttribute('aria-label', game.title);

      const initials = (game.title || 'G')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(w => w[0].toUpperCase())
        .join('') || 'G';

      const mark = document.createElement('span');
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = initials;

      const tip = document.createElement('span');
      tip.className = 'dock-tip';
      tip.textContent = game.title;

      btn.append(mark, tip);
      btn.addEventListener('click', () => openGame(game.id));
      els.dockGames.appendChild(btn);
    });
  }

  function renderGrid() {
    renderDockGames();
    syncDockState();

    els.searchInput.placeholder = 'Search games or press /';
    els.searchInput.value = state.search;

    if (state.view === 'recent') {
      els.viewTitle.textContent = 'Recently played';
      els.viewSubtitle.textContent = 'Pick up right where you left off. Recent history is saved only in this browser.';
    } else if (state.view === 'favorites') {
      els.viewTitle.textContent = 'Saved favorites';
      els.viewSubtitle.textContent = 'Your bookmarked games, stored locally for quick access between tabs.';
    } else {
      els.viewTitle.textContent = 'Instant browser games, zero blocks.';
      els.viewSubtitle.innerHTML = 'Launch any embedded game directly from <code>games.json</code> or paste an iframe snippet to expand your library.';
    }

    const list = filteredGames();
    els.catalogCount.textContent = `${list.length} ${list.length === 1 ? 'game' : 'games'}`;
    els.gamesGrid.innerHTML = '';

    if (list.length === 0) {
      els.gamesGrid.classList.add('hidden');
      els.emptyState.classList.remove('hidden');
      const hasAnyGames = allGames().length > 0;
      els.clearFilterBtn.classList.toggle('hidden', !hasAnyGames || (state.view !== 'games' && !state.search && state.category === 'All'));
      if (!hasAnyGames && state.view === 'games') {
        els.emptyTitle.textContent = 'No games in catalog yet';
        els.emptyText.textContent = 'Click Add Game to paste an iframe snippet, or add entries directly to games.json.';
      } else if (state.view === 'favorites' && state.favorites.size === 0) {
        els.emptyTitle.textContent = 'No favorites yet';
        els.emptyText.textContent = 'Open any game and click Save to pin it here.';
      } else if (state.view === 'recent' && state.recent.length === 0) {
        els.emptyTitle.textContent = 'No recent games';
        els.emptyText.textContent = 'Games you launch will appear here automatically.';
      } else {
        els.emptyTitle.textContent = 'No matching games';
        els.emptyText.textContent = 'Try clearing your search or switching categories.';
      }
      return;
    }

    els.gamesGrid.classList.remove('hidden');
    els.emptyState.classList.add('hidden');
    list.forEach(game => els.gamesGrid.appendChild(createGameCard(game)));
  }

  function renderJsonView() {
    const clean = allGames().map(({ custom, ...rest }) => rest);
    const jsonText = JSON.stringify(clean, null, 2);
    els.jsonPreview.textContent = jsonText;
    els.jsonSummary.textContent = `${clean.length} ${clean.length === 1 ? 'entry' : 'entries'}${state.customGames.length ? ` (${state.customGames.length} added locally)` : ''}`;
    els.resetCustomBtn.classList.toggle('hidden', state.customGames.length === 0);
  }

  function setView(view) {
    state.view = view;
    state.activeGameId = null;
    els.frameMount.innerHTML = '';
    els.playerView.classList.add('hidden');

    els.navLinks.forEach(link => {
      link.classList.toggle('active', link.dataset.view === view);
    });

    if (view === 'json') {
      els.catalogView.classList.add('hidden');
      els.proxyView.classList.add('hidden');
      els.jsonView.classList.remove('hidden');
      renderDockGames();
      renderJsonView();
    } else if (view === 'proxy') {
      els.catalogView.classList.add('hidden');
      els.jsonView.classList.add('hidden');
      els.proxyView.classList.remove('hidden');
      renderDockGames();
    } else {
      els.jsonView.classList.add('hidden');
      els.proxyView.classList.add('hidden');
      els.catalogView.classList.remove('hidden');
      renderFilters();
      renderGrid();
    }
    syncDockState();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function openGame(id) {
    const game = allGames().find(g => g.id === id);
    if (!game) return;

    state.activeGameId = game.id;
    state.recent = [game.id, ...state.recent.filter(item => item !== game.id)].slice(0, 12);
    saveJson(STORAGE_RECENT, state.recent);

    els.catalogView.classList.add('hidden');
    els.proxyView.classList.add('hidden');
    els.jsonView.classList.add('hidden');
    els.playerView.classList.remove('hidden');
    els.navLinks.forEach(link => link.classList.remove('active'));
    renderDockGames();
    syncDockState();

    els.backToGridLabel.textContent = 'All Games';
    els.favoriteActiveBtn.classList.remove('hidden');
    els.upNextHeading.textContent = 'More games';

    els.playerTitle.textContent = game.title;
    els.playerSubline.textContent = `${game.category || 'Arcade'} · ${game.controls || 'Keyboard / Mouse'}${game.custom ? ' · Added locally' : ''}`;
    els.playerDesc.textContent = game.description || '';
    els.embedCode.textContent = game.iframe;
    els.embedBox.classList.add('hidden');
    els.toggleEmbedBtn.setAttribute('aria-expanded', 'false');
    els.toggleEmbedBtn.textContent = 'View iframe';

    updateFavoriteButton(game.id);
    els.deleteCustomBtn.classList.toggle('hidden', !game.custom);

    mountIframe(game);

    // Up next grid (exclude current)
    els.upNextGrid.innerHTML = '';
    allGames()
      .filter(g => g.id !== game.id)
      .slice(0, 4)
      .forEach(g => els.upNextGrid.appendChild(createGameCard(g)));

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function mountIframe(game) {
    els.frameMount.innerHTML = '';
    const frame = createSafeIframe(game.iframe, game.title);
    if (frame) {
      els.frameMount.appendChild(frame);
    } else {
      const err = document.createElement('div');
      err.className = 'empty-state';
      err.style.height = '100%';
      err.style.border = 'none';
      err.style.borderRadius = '0';
      err.style.display = 'flex';
      err.style.flexDirection = 'column';
      err.style.justifyContent = 'center';
      err.innerHTML = '<h2>Invalid iframe URL</h2><p>This entry contains a blocked or malformed source URL.</p>';
      els.frameMount.appendChild(err);
    }
  }

  function updateFavoriteButton(gameId) {
    const saved = state.favorites.has(gameId);
    els.favoriteActiveBtn.setAttribute('aria-pressed', String(saved));
    els.favoriteActiveLabel.textContent = saved ? 'Saved' : 'Save';
  }

  async function loadGames() {
    let data = null;
    let fromPublicPrefix = false;
    let lastErr = null;

    for (const candidate of ['./games.json', './public/games.json']) {
      try {
        const res = await fetch(candidate, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = await res.json();
        if (!Array.isArray(parsed)) throw new Error('games.json must be a JSON array');
        data = parsed;
        fromPublicPrefix = candidate.startsWith('./public/');
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (data) {
      state.baseGames = fromPublicPrefix
        ? data.map(g => ({
            ...g,
            iframe: typeof g.iframe === 'string'
              ? g.iframe.replace(/src=(["'])\.\/games\//gi, 'src=$1./public/games/')
              : g.iframe,
          }))
        : data;
      els.errorBanner.classList.add('hidden');
    } else {
      els.errorBanner.textContent = `Could not load games.json (${lastErr ? lastErr.message : 'unknown error'}).`;
      els.errorBanner.classList.remove('hidden');
    }
    renderFilters();
    renderGrid();
  }

  // --- Brave Proxy Search & Built-in Proxy Browser ---
  function normalizeHttpUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const hasScheme = /^https?:\/\//i.test(trimmed);
    const looksLikeHost = !/\s/.test(trimmed) && (hasScheme || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed));
    if (!looksLikeHost) return null;
    const candidate = hasScheme ? trimmed : `https://${trimmed}`;
    return isSafeUrl(candidate) ? candidate : null;
  }

  function navigateProxyBrowser(url, pushHistory = true) {
    if (!isSafeUrl(url) || !/^https?:\/\//i.test(url)) {
      showToast('Enter a valid http or https URL');
      return;
    }
    if (pushHistory && state.proxyCurrentUrl && state.proxyCurrentUrl !== url) {
      state.proxyHistory.push(state.proxyCurrentUrl);
    }
    state.proxyCurrentUrl = url;
    els.proxyBackBtn.disabled = state.proxyHistory.length === 0;
    els.proxyAddressInput.value = url;
    els.proxyDirectLink.href = url;
    els.proxyBrowser.classList.remove('hidden');
    els.proxyResultsWrap.classList.add('hidden');
    els.proxyLaunchHead.classList.add('hidden');

    els.proxyFrame.src = state.proxyUseProxy
      ? `/api/proxy?url=${encodeURIComponent(url)}`
      : url;
  }

  function closeProxyBrowser() {
    els.proxyFrame.src = 'about:blank';
    els.proxyBrowser.classList.add('hidden');
    els.proxyLaunchHead.classList.remove('hidden');
    if (els.proxyResultsList.children.length > 0) {
      els.proxyResultsWrap.classList.remove('hidden');
    }
  }

  async function runBraveProxySearch(rawQuery) {
    const q = rawQuery.trim();
    if (!q) return;

    const maybeUrl = normalizeHttpUrl(q);
    if (maybeUrl) {
      navigateProxyBrowser(maybeUrl);
      return;
    }

    const braveUrl = `https://search.brave.com/search?q=${encodeURIComponent(q)}`;
    els.openOnBraveLink.href = braveUrl;
    els.proxyBrowser.classList.add('hidden');
    els.proxyLaunchHead.classList.remove('hidden');
    els.proxyResultsWrap.classList.remove('hidden');
    els.proxyResultsMeta.textContent = `Searching Brave Proxy for "${q}"...`;
    els.proxyResultsList.innerHTML = '';

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const results = Array.isArray(data.results) ? data.results : [];
      els.proxyResultsMeta.textContent = `${results.length} ${results.length === 1 ? 'result' : 'results'} · ${data.source || 'Brave Proxy'}`;
      if (results.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.innerHTML = '<h2>No results returned</h2><p>Try a broader search term or open Brave Search directly.</p>';
        els.proxyResultsList.appendChild(empty);
        return;
      }
      results.forEach(item => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'proxy-result-card';
        const urlSpan = document.createElement('span');
        urlSpan.className = 'proxy-result-url';
        urlSpan.textContent = item.displayUrl || item.url;
        const titleEl = document.createElement('h3');
        titleEl.className = 'proxy-result-title';
        titleEl.textContent = item.title;
        const snipEl = document.createElement('p');
        snipEl.className = 'proxy-result-snippet';
        snipEl.textContent = item.snippet || '';
        card.append(urlSpan, titleEl, snipEl);
        card.addEventListener('click', () => navigateProxyBrowser(item.url));
        els.proxyResultsList.appendChild(card);
      });
    } catch {
      els.proxyResultsMeta.textContent = 'Direct search proxy requires the Node server — use Open on Brave Search or enter a URL.';
    }
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast(label))
        .catch(() => showToast('Copy blocked by browser'));
    } else {
      showToast('Clipboard unavailable');
    }
  }

  // Event Bindings
  els.brandLink.addEventListener('click', e => {
    e.preventDefault();
    const brandText = els.brandLink.querySelector('.brand-text');
    if (brandText) {
      brandText.style.animation = 'none';
      void brandText.offsetWidth;
      brandText.style.animation = '';
    }
    setView('games');
  });

  els.navLinks.forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  els.dockItems.forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.dockView));
  });

  if (els.dockAddBtn) {
    els.dockAddBtn.addEventListener('click', openModal);
  }

  els.searchInput.addEventListener('input', e => {
    state.search = e.target.value;
    renderGrid();
  });

  if (els.catalogSearchForm) {
    els.catalogSearchForm.addEventListener('submit', e => {
      e.preventDefault();
      renderGrid();
    });
  }

  els.clearFilterBtn.addEventListener('click', () => {
    els.searchInput.value = '';
    state.search = '';
    state.category = 'All';
    renderFilters();
    renderGrid();
  });

  els.backToGridBtn.addEventListener('click', () => {
    setView(state.view === 'json' ? 'games' : state.view);
  });

  els.favoriteActiveBtn.addEventListener('click', () => {
    if (!state.activeGameId) return;
    if (state.favorites.has(state.activeGameId)) {
      state.favorites.delete(state.activeGameId);
      showToast('Removed from favorites');
    } else {
      state.favorites.add(state.activeGameId);
      showToast('Saved to favorites');
    }
    saveJson(STORAGE_FAVS, [...state.favorites]);
    updateFavoriteButton(state.activeGameId);
  });

  els.reloadFrameBtn.addEventListener('click', () => {
    const game = allGames().find(g => g.id === state.activeGameId);
    if (game) {
      mountIframe(game);
      showToast('Game reloaded');
    }
  });

  // Proxy Search & Browser events
  els.proxyOmniboxForm.addEventListener('submit', e => {
    e.preventDefault();
    runBraveProxySearch(els.proxyQueryInput.value);
  });

  els.proxyShortcuts.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.proxyUrl) {
      els.proxyQueryInput.value = btn.dataset.proxyUrl;
      navigateProxyBrowser(btn.dataset.proxyUrl);
    } else if (btn.dataset.proxyQuery) {
      els.proxyQueryInput.value = btn.dataset.proxyQuery;
      runBraveProxySearch(btn.dataset.proxyQuery);
    }
  });

  els.proxyCloseBrowserBtn.addEventListener('click', closeProxyBrowser);

  els.proxyBackBtn.addEventListener('click', () => {
    const prev = state.proxyHistory.pop();
    if (prev) navigateProxyBrowser(prev, false);
  });

  els.proxyReloadBtn.addEventListener('click', () => {
    if (state.proxyCurrentUrl) navigateProxyBrowser(state.proxyCurrentUrl, false);
  });

  els.proxyAddressForm.addEventListener('submit', e => {
    e.preventDefault();
    const url = normalizeHttpUrl(els.proxyAddressInput.value);
    if (url) navigateProxyBrowser(url);
    else runBraveProxySearch(els.proxyAddressInput.value);
  });

  els.proxyModeBtn.addEventListener('click', () => {
    state.proxyUseProxy = !state.proxyUseProxy;
    els.proxyModeBtn.setAttribute('aria-pressed', String(state.proxyUseProxy));
    els.proxyModeBtn.textContent = state.proxyUseProxy ? 'Proxy: On' : 'Proxy: Off';
    if (state.proxyCurrentUrl) navigateProxyBrowser(state.proxyCurrentUrl, false);
  });

  window.addEventListener('message', e => {
    if (!els.proxyFrame || e.source !== els.proxyFrame.contentWindow || !e.data) return;
    if (e.data.type === 'zg-proxy-navigate' && typeof e.data.url === 'string') {
      if (/^https?:\/\//i.test(e.data.url) && isSafeUrl(e.data.url)) {
        navigateProxyBrowser(e.data.url);
      }
    } else if (e.data.type === 'zg-proxy-url-sync' && typeof e.data.url === 'string') {
      if (/^https?:\/\//i.test(e.data.url) && isSafeUrl(e.data.url)) {
        state.proxyCurrentUrl = e.data.url;
        els.proxyAddressInput.value = e.data.url;
        els.proxyDirectLink.href = e.data.url;
      }
    }
  });

  els.wideModeBtn.addEventListener('click', () => {
    state.wideMode = !state.wideMode;
    els.playerContainer.classList.toggle('wide', state.wideMode);
    els.wideModeBtn.setAttribute('aria-pressed', String(state.wideMode));
    els.wideModeLabel.textContent = state.wideMode ? 'Standard' : 'Wide';
  });

  els.fullscreenBtn.addEventListener('click', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (els.frameShell.requestFullscreen) {
      els.frameShell.requestFullscreen().catch(() => showToast('Fullscreen unavailable'));
    }
  });

  els.toggleEmbedBtn.addEventListener('click', () => {
    const open = els.embedBox.classList.toggle('hidden') === false;
    els.toggleEmbedBtn.setAttribute('aria-expanded', String(open));
    els.toggleEmbedBtn.textContent = open ? 'Hide iframe' : 'View iframe';
  });

  els.copyEmbedBtn.addEventListener('click', () => {
    copyText(els.embedCode.textContent || '', 'Iframe snippet copied');
  });

  els.deleteCustomBtn.addEventListener('click', () => {
    if (!state.activeGameId) return;
    state.customGames = state.customGames.filter(g => g.id !== state.activeGameId);
    state.favorites.delete(state.activeGameId);
    state.recent = state.recent.filter(id => id !== state.activeGameId);
    saveJson(STORAGE_CUSTOM, state.customGames);
    saveJson(STORAGE_FAVS, [...state.favorites]);
    saveJson(STORAGE_RECENT, state.recent);
    showToast('Game removed');
    setView('games');
  });

  els.copyJsonBtn.addEventListener('click', () => {
    copyText(els.jsonPreview.textContent || '', 'games.json copied');
  });

  els.downloadJsonBtn.addEventListener('click', () => {
    const blob = new Blob([els.jsonPreview.textContent || '[]'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'games.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Downloaded games.json');
  });

  els.resetCustomBtn.addEventListener('click', () => {
    state.customGames = [];
    saveJson(STORAGE_CUSTOM, []);
    renderJsonView();
    showToast('Custom games cleared');
  });

  // Add Game Modal
  function openModal() {
    els.formError.classList.add('hidden');
    els.addGameForm.reset();
    els.addModal.showModal();
    els.inputTitle.focus();
  }

  function closeModal() {
    els.addModal.close();
  }

  els.openAddModalBtn.addEventListener('click', openModal);
  els.closeAddModalBtn.addEventListener('click', closeModal);
  els.cancelAddModalBtn.addEventListener('click', closeModal);
  els.addModal.addEventListener('click', e => {
    if (e.target === els.addModal) closeModal();
  });

  els.addGameForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = els.inputTitle.value.trim();
    const category = els.inputCategory.value;
    const rawInput = els.inputIframe.value.trim();
    const controls = els.inputControls.value.trim() || 'Keyboard / Mouse';
    const thumbnail = els.inputThumb.value.trim();
    const description = els.inputDesc.value.trim() || 'Custom embedded game.';

    if (!title) {
      els.formError.textContent = 'Please enter a game title.';
      els.formError.classList.remove('hidden');
      return;
    }

    const testFrame = createSafeIframe(rawInput, title);
    if (!testFrame) {
      els.formError.textContent = 'Enter a valid <iframe src="..."> tag or an http/https game URL.';
      els.formError.classList.remove('hidden');
      return;
    }

    const normalizedIframe = /^<iframe\b/i.test(rawInput)
      ? rawInput
      : `<iframe src="${testFrame.src}" title="${title.replace(/"/g, '&quot;')}" allow="fullscreen" referrerpolicy="no-referrer"></iframe>`;

    let id = slugify(title);
    const existingIds = new Set(allGames().map(g => g.id));
    if (existingIds.has(id)) id = `${id}-${Date.now().toString().slice(-4)}`;

    const newGame = {
      id,
      title,
      category,
      controls,
      description,
      thumbnail: isSafeUrl(thumbnail) ? thumbnail : '',
      aspect: '16 / 10',
      iframe: normalizedIframe,
      custom: true,
    };

    state.customGames.push(newGame);
    saveJson(STORAGE_CUSTOM, state.customGames);
    closeModal();
    showToast(`Added ${title}`);
    if (state.view === 'json') {
      renderJsonView();
    } else {
      renderFilters();
      openGame(newGame.id);
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', e => {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !els.addModal.open) {
      e.preventDefault();
      if (state.view === 'proxy') {
        els.proxyQueryInput.focus();
      } else {
        if (state.view === 'json' || state.activeGameId) setView('games');
        els.searchInput.focus();
      }
    } else if (e.key === 'Escape' && els.embedBox && !els.embedBox.classList.contains('hidden')) {
      els.embedBox.classList.add('hidden');
    }
  });

  // Achroma-style animated Aurora + interactive dot grid in Zawad Games colors
  function initAnimatedBackground() {
    const auroraCanvas = document.getElementById('auroraCanvas');
    const dotsCanvas = document.getElementById('dotsCanvas');
    if (!auroraCanvas || !dotsCanvas) return;

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, reach: 0, targetReach: 0, clientX: -9999, clientY: -9999 };

    // --- Interactive Cursor-Repelling Dot Grid (#dots) ---
    const dotsCtx = dotsCanvas.getContext('2d');
    const dotColor = 'rgba(228, 230, 238, 0.16)';
    const dotSpacing = 16;
    const dotRadius = 160;
    const dotGap = 18;
    const dotSpring = 0.035;
    let dots = [];
    let dotCols = 0;
    let dotRows = 0;
    let dotsW = 0;
    let dotsH = 0;
    let activeDots = new Set();
    let dotsRaf = 0;
    let prevDirty = null;
    const offscreenDots = document.createElement('canvas');
    const offscreenCtx = offscreenDots.getContext('2d');

    function resizeDots() {
      if (!dotsCtx || !offscreenCtx) return;
      dotsW = Math.max(0, Math.floor(window.innerWidth || 0));
      dotsH = Math.max(0, Math.floor(window.innerHeight || 0));
      dots = [];
      activeDots = new Set();
      prevDirty = null;
      dotRows = 0;
      dotCols = 0;
      if (dotsW <= 0 || dotsH <= 0) {
        dotsCanvas.width = 1;
        dotsCanvas.height = 1;
        dotsCtx.clearRect(0, 0, 1, 1);
        return;
      }
      dotsCanvas.width = dotsW;
      dotsCanvas.height = dotsH;
      offscreenDots.width = dotsW;
      offscreenDots.height = dotsH;
      for (let y = 8; y < dotsH; y += dotSpacing) {
        dotRows++;
        for (let x = 8; x < dotsW; x += dotSpacing) {
          dots.push({ ox: x, oy: y, x, y });
        }
      }
      dotCols = dotRows ? Math.round(dots.length / dotRows) : 0;
      offscreenCtx.clearRect(0, 0, dotsW, dotsH);
      offscreenCtx.fillStyle = dotColor;
      offscreenCtx.beginPath();
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        offscreenCtx.moveTo(d.ox + 1, d.oy);
        offscreenCtx.arc(d.ox, d.oy, 1, 0, Math.PI * 2);
      }
      offscreenCtx.fill();
      dotsCtx.clearRect(0, 0, dotsW, dotsH);
      if (offscreenDots.width > 0 && offscreenDots.height > 0) {
        dotsCtx.drawImage(offscreenDots, 0, 0);
      }
    }

    function stepDot(d) {
      const dx = d.ox - pointer.clientX;
      const dy = d.oy - pointer.clientY;
      let tx = d.ox;
      let ty = d.oy;
      const distSq = dx * dx + dy * dy;
      if (distSq < dotRadius * dotRadius) {
        const dist = Math.sqrt(distSq);
        const push = (1 - dist / dotRadius) * dotGap;
        tx = d.ox + (dist ? (dx / dist) * push : push);
        ty = d.oy + (dist ? (dy / dist) * push : 0);
      }
      const vx = (tx - d.x) * dotSpring;
      const vy = (ty - d.y) * dotSpring;
      d.x += vx;
      d.y += vy;
      if (Math.abs(vx) > 0.02 * dotSpring || Math.abs(vy) > 0.02 * dotSpring) return true;
      if (tx === d.ox && ty === d.oy) {
        d.x = d.ox;
        d.y = d.oy;
        return false;
      }
      return true;
    }

    function tickDots() {
      dotsRaf = 0;
      if (!dotsCtx || !dotCols || !dotRows) return;
      const nextActive = new Set();
      const c0 = Math.max(0, Math.floor((pointer.clientX - dotRadius - 8) / dotSpacing));
      const c1 = Math.min(dotCols - 1, Math.ceil((pointer.clientX + dotRadius - 8) / dotSpacing));
      const r0 = Math.max(0, Math.floor((pointer.clientY - dotRadius - 8) / dotSpacing));
      const r1 = Math.min(dotRows - 1, Math.ceil((pointer.clientY + dotRadius - 8) / dotSpacing));

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * dotCols + c;
          if (idx >= 0 && idx < dots.length) {
            if (stepDot(dots[idx])) nextActive.add(idx);
            activeDots.delete(idx);
          }
        }
      }
      activeDots.forEach(idx => {
        if (stepDot(dots[idx])) nextActive.add(idx);
      });
      activeDots = nextActive;

      let dirty = null;
      if (activeDots.size > 0) {
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        activeDots.forEach(idx => {
          const d = dots[idx];
          if (d.x < x0) x0 = d.x;
          if (d.ox < x0) x0 = d.ox;
          if (d.y < y0) y0 = d.y;
          if (d.oy < y0) y0 = d.oy;
          if (d.x > x1) x1 = d.x;
          if (d.ox > x1) x1 = d.ox;
          if (d.y > y1) y1 = d.y;
          if (d.oy > y1) y1 = d.oy;
        });
        dirty = {
          x0: Math.max(0, Math.floor(x0 - 3)),
          y0: Math.max(0, Math.floor(y0 - 3)),
          x1: Math.min(dotsW, Math.ceil(x1 + 3)),
          y1: Math.min(dotsH, Math.ceil(y1 + 3)),
        };
      }

      const box = dirty && prevDirty
        ? {
            x0: Math.min(dirty.x0, prevDirty.x0),
            y0: Math.min(dirty.y0, prevDirty.y0),
            x1: Math.max(dirty.x1, prevDirty.x1),
            y1: Math.max(dirty.y1, prevDirty.y1),
          }
        : dirty || prevDirty;

      if (box && box.x1 > box.x0 && box.y1 > box.y0) {
        const bw = box.x1 - box.x0;
        const bh = box.y1 - box.y0;
        dotsCtx.clearRect(box.x0, box.y0, bw, bh);
        const bc0 = Math.max(0, Math.floor((box.x0 - 8) / dotSpacing));
        const bc1 = Math.min(dotCols - 1, Math.ceil((box.x1 - 8) / dotSpacing));
        const br0 = Math.max(0, Math.floor((box.y0 - 8) / dotSpacing));
        const br1 = Math.min(dotRows - 1, Math.ceil((box.y1 - 8) / dotSpacing));
        dotsCtx.fillStyle = dotColor;
        dotsCtx.beginPath();
        for (let r = br0; r <= br1; r++) {
          for (let c = bc0; c <= bc1; c++) {
            const d = dots[r * dotCols + c];
            if (d) {
              dotsCtx.moveTo(d.x + 1, d.y);
              dotsCtx.arc(d.x, d.y, 1, 0, Math.PI * 2);
            }
          }
        }
        dotsCtx.fill();
      }
      prevDirty = dirty;
      if (activeDots.size > 0 && !document.hidden) {
        dotsRaf = requestAnimationFrame(tickDots);
      }
    }

    function wakeDots() {
      if (!reducedMotion && !dotsRaf && !document.hidden) {
        dotsRaf = requestAnimationFrame(tickDots);
      }
    }

    resizeDots();

    let onResizeAurora = null;
    let onVisibilityAurora = null;
    let resizeQueued = false;
    window.addEventListener('resize', () => {
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(() => {
        resizeQueued = false;
        if (onResizeAurora) onResizeAurora();
        resizeDots();
        wakeDots();
      });
    });

    window.addEventListener('mousemove', e => {
      pointer.clientX = e.clientX;
      pointer.clientY = e.clientY;
      pointer.tx = (e.clientX - window.innerWidth * 0.5) / Math.max(window.innerHeight, 1);
      pointer.ty = 1 - e.clientY / Math.max(window.innerHeight, 1);
      pointer.targetReach = 1;
      wakeDots();
    });

    window.addEventListener('mouseleave', () => {
      pointer.clientX = -9999;
      pointer.clientY = -9999;
      pointer.targetReach = 0;
      wakeDots();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !reducedMotion) {
        if (onVisibilityAurora) onVisibilityAurora();
        wakeDots();
      }
    });

    // --- WebGL Aurora Shader (#auroraCanvas) in Zawad Games colors ---
    const gl = auroraCanvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return;

    const vertSrc = `
      attribute vec2 aPosition;
      void main() {
        gl_Position = vec4(aPosition, 0.0, 1.0);
      }
    `;

    const fragSrc = `
      precision highp float;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform float uReveal;
      uniform vec3 uPointer;
      uniform vec3 uStops[3];

      vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
      vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
      vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

      float snoise(vec2 v) {
        const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
        vec2 i  = floor(v + dot(v, C.yy));
        vec2 x0 = v - i + dot(i, C.xx);
        vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        vec4 x12 = x0.xyxy + C.xxzz;
        x12.xy -= i1;
        i = mod289(i);
        vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
        vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
        m = m * m;
        m = m * m;
        vec3 x = 2.0 * fract(p * C.www) - 1.0;
        vec3 h = abs(x) - 0.5;
        vec3 ox = floor(x + 0.5);
        vec3 a0 = x - ox;
        m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
        vec3 g;
        g.x  = a0.x * x0.x + h.x * x0.y;
        g.yz = a0.yz * x12.xz + h.yz * x12.yw;
        return 130.0 * dot(m, g);
      }

      float smoother(float e0, float e1, float x) {
        float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
        return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
      }

      vec3 ramp(float u) {
        float t = clamp(u, 0.0, 1.0) * 2.0;
        if (t < 1.0) {
          float f = t * t * (3.0 - 2.0 * t);
          return mix(uStops[0], uStops[1], f);
        }
        float f = (t - 1.0);
        f = f * f * (3.0 - 2.0 * f);
        return mix(uStops[1], uStops[2], f);
      }

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 frag = gl_FragCoord.xy;
        float y = 1.0 - frag.y / uResolution.y;
        float u = frag.x / uResolution.x;
        float X = (frag.x - uResolution.x * 0.5) / uResolution.y;
        float t = uTime;
        float reach = uPointer.z * exp(-pow((X - uPointer.x) / 0.38, 2.0));

        vec3 glow = vec3(0.0);
        for (int k = 0; k < 2; k++) {
          float layer = float(k);
          float seed = layer * 13.7;
          float pace = t * (1.0 - layer * 0.18);
          float warp = snoise(vec2(X * 0.45 + pace * 0.02 + seed, pace * 0.05 + seed));
          float wave = snoise(vec2(X * 0.75 + warp * 0.35 - pace * 0.03 + seed, pace * 0.07 - seed)) * 0.72
                     + snoise(vec2(X * 1.6 + warp * 0.5 + pace * 0.04 - seed, pace * 0.1 + seed * 0.5)) * 0.28;
          float hem = 0.40 + layer * 0.08 + wave * 0.15 + reach * 0.08 * (layer < 0.5 ? 1.0 : 0.4);
          hem = mix(-0.22, hem, uReveal);
          float soft = (0.04 + 0.55 * 0.16) * (1.0 + layer * 0.9);
          float rise = hem - y;
          float low = -soft - 0.6 * 0.14;
          float high = 0.26 + soft * 0.6;
          float body = pow(smoother(low, high, rise), 1.86);
          float lobes = 0.86 + 0.14 * snoise(vec2(X * 0.9 - pace * 0.025 + seed, y * 0.3 + pace * 0.04));
          float alpha = body * lobes * (layer < 0.5 ? 1.0 : 0.38);
          alpha = clamp(alpha * (1.0 + reach * 0.25 * smoother(0.9, 0.0, abs(y - hem))), 0.0, 1.0);
          vec3 tint = ramp(u + 0.06 * sin(pace * 0.08 + layer * 2.3) + layer * 0.1 + max(rise, 0.0) * 0.06);
          glow = 1.0 - (1.0 - glow) * (1.0 - tint * alpha);
        }

        float fade = smoother(0.0, 0.7, uReveal) * 0.34;
        vec3 baseBg = vec3(0.031, 0.031, 0.039);
        vec3 col = baseBg + glow * fade;
        col += (hash(frag) - 0.5) / 255.0;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `;

    function compile(type, src) {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    }

    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPosition');
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(prog);

    const uRes = gl.getUniformLocation(prog, 'uResolution');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uReveal = gl.getUniformLocation(prog, 'uReveal');
    const uPtr = gl.getUniformLocation(prog, 'uPointer');
    const uStops = gl.getUniformLocation(prog, 'uStops[0]');

    // Monochrome silver-platinum palette matching the Zawad Games title (#ffffff -> #c9c9ce)
    gl.uniform3fv(uStops, new Float32Array([
      0.16, 0.17, 0.21,
      0.56, 0.58, 0.64,
      0.92, 0.93, 0.96,
    ]));

    function resizeAurora() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      auroraCanvas.width = Math.max(1, Math.floor((window.innerWidth || 1) * dpr));
      auroraCanvas.height = Math.max(1, Math.floor((window.innerHeight || 1) * dpr));
      gl.viewport(0, 0, auroraCanvas.width, auroraCanvas.height);
    }
    resizeAurora();
    onResizeAurora = resizeAurora;

    let startMs = performance.now();
    let elapsed = 0;
    let lastMs = startMs;
    let auroraRaf = 0;

    function drawAurora(now) {
      auroraRaf = 0;
      const dt = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
      lastMs = now;
      if (!reducedMotion) elapsed += dt * 0.6;

      pointer.x += (pointer.tx - pointer.x) * 0.08;
      pointer.y += (pointer.ty - pointer.y) * 0.08;
      pointer.reach += (pointer.targetReach - pointer.reach) * 0.06;

      const revealRaw = reducedMotion ? 1 : Math.min(1, (now - startMs) / 1100);
      const reveal = revealRaw * revealRaw * (3 - 2 * revealRaw);

      gl.uniform2f(uRes, auroraCanvas.width, auroraCanvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uReveal, reveal);
      gl.uniform3f(uPtr, pointer.x, pointer.y, pointer.reach);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (!reducedMotion && !document.hidden) {
        auroraRaf = requestAnimationFrame(drawAurora);
      }
    }

    onVisibilityAurora = () => {
      lastMs = performance.now();
      if (!auroraRaf) auroraRaf = requestAnimationFrame(drawAurora);
    };

    auroraRaf = requestAnimationFrame(drawAurora);
  }

  // Init
  loadGames();
  try {
    initAnimatedBackground();
  } catch {
    // Fallback CSS background remains active if canvas/WebGL initialization fails
  }
})();
