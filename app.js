(() => {
  'use strict';

  const STORAGE_CUSTOM = 'deskplay_custom_games_v1';
  const STORAGE_FAVS = 'deskplay_favorites_v1';
  const STORAGE_RECENT = 'deskplay_recent_v1';
  const STORAGE_THEME = 'deskplay_theme_v1';

  const state = {
    baseGames: [],
    customGames: readJson(STORAGE_CUSTOM, []),
    favorites: new Set(readJson(STORAGE_FAVS, [])),
    recent: readJson(STORAGE_RECENT, []),
    view: 'games', // games | recent | favorites | json
    category: 'All',
    search: '',
    activeGameId: null,
    wideMode: false,
  };

  // Elements
  const els = {
    brandLink: document.getElementById('brandLink'),
    navLinks: Array.from(document.querySelectorAll('.nav-link')),
    openAddModalBtn: document.getElementById('openAddModalBtn'),
    catalogView: document.getElementById('catalogView'),
    playerView: document.getElementById('playerView'),
    jsonView: document.getElementById('jsonView'),
    viewTitle: document.getElementById('viewTitle'),
    viewSubtitle: document.getElementById('viewSubtitle'),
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
    upNextGrid: document.getElementById('upNextGrid'),
    jsonSummary: document.getElementById('jsonSummary'),
    jsonPreview: document.getElementById('jsonPreview'),
    copyJsonBtn: document.getElementById('copyJsonBtn'),
    downloadJsonBtn: document.getElementById('downloadJsonBtn'),
    resetCustomBtn: document.getElementById('resetCustomBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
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

  function buildFallbackArt(kind, title) {
    const box = document.createElement('div');
    box.className = 'card-fallback';

    if (kind === 'memory') {
      box.innerHTML = `
        <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect width="400" height="300" fill="#e9e6de"/>
          <rect x="64" y="42" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="136" y="42" width="58" height="64" rx="6" fill="#ffffff" stroke="#d9482a" stroke-width="2.5"/>
          <polygon points="165,60 179,74 165,88 151,74" fill="#d9482a"/>
          <rect x="208" y="42" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="280" y="42" width="58" height="64" rx="6" fill="#e3ede6" stroke="#8ab197" stroke-width="2"/>
          <circle cx="309" cy="74" r="12" fill="#2f7a4f"/>
          <rect x="64" y="118" width="58" height="64" rx="6" fill="#e3ede6" stroke="#8ab197" stroke-width="2"/>
          <circle cx="93" cy="150" r="12" fill="#2f7a4f"/>
          <rect x="136" y="118" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="208" y="118" width="58" height="64" rx="6" fill="#ffffff" stroke="#d9482a" stroke-width="2.5"/>
          <polygon points="237,136 251,150 237,164 223,150" fill="#d9482a"/>
          <rect x="280" y="118" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="64" y="194" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="136" y="194" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="208" y="194" width="58" height="64" rx="6" fill="#252b34"/>
          <rect x="280" y="194" width="58" height="64" rx="6" fill="#252b34"/>
        </svg>`;
      return box;
    }

    if (kind === 'skyhop') {
      box.innerHTML = `
        <svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect width="400" height="300" fill="#dce5ec"/>
          <rect y="226" width="400" height="74" fill="#c3d0da"/>
          <rect x="190" y="0" width="42" height="92" fill="#334652"/>
          <rect x="186" y="82" width="50" height="10" fill="#25353f"/>
          <rect x="190" y="176" width="42" height="98" fill="#334652"/>
          <rect x="186" y="176" width="50" height="10" fill="#25353f"/>
          <rect x="312" y="0" width="42" height="122" fill="#465966"/>
          <rect x="308" y="112" width="50" height="10" fill="#2f414d"/>
          <rect x="312" y="204" width="42" height="70" fill="#465966"/>
          <rect x="308" y="204" width="50" height="10" fill="#2f414d"/>
          <rect y="274" width="400" height="26" fill="#53626d"/>
          <circle cx="116" cy="136" r="14" fill="#d9482a"/>
          <circle cx="121" cy="132" r="3.6" fill="#ffffff"/>
          <circle cx="122.5" cy="132" r="1.6" fill="#18222e"/>
        </svg>`;
      return box;
    }

    // Clean typographic fallback matching the Zawad Games title palette
    const gid = `zg_${Math.random().toString(36).slice(2, 8)}`;
    box.innerHTML = `
      <svg viewBox="0 0 400 250" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="${gid}_bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#191517"/>
            <stop offset="100%" stop-color="#100e10"/>
          </linearGradient>
          <radialGradient id="${gid}_glow" cx="50%" cy="42%" r="55%">
            <stop offset="0%" stop-color="#e55b3c" stop-opacity="0.24"/>
            <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="#100e10" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="${gid}_accent" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#d9482a"/>
            <stop offset="100%" stop-color="#f59e0b"/>
          </linearGradient>
        </defs>
        <rect width="400" height="250" fill="url(#${gid}_bg)"/>
        <rect width="400" height="250" fill="url(#${gid}_glow)"/>
        <circle cx="200" cy="106" r="28" fill="url(#${gid}_accent)"/>
        <polygon points="193,94 214,106 193,118" fill="#ffffff"/>
        <text x="200" y="168" text-anchor="middle" fill="#f5f1ec" font-family="Outfit, sans-serif" font-size="21" font-weight="600" letter-spacing="-0.3">${escapeXml((title || 'Game').slice(0, 22))}</text>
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

  function applyTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
    els.themeToggleBtn.textContent = dark ? 'Light Mode' : 'Dark Mode';
    saveJson(STORAGE_THEME, dark ? 'dark' : 'light');
  }

  function renderFilters() {
    const categories = ['All', ...new Set(allGames().map(g => g.category).filter(Boolean))];
    if (!categories.includes(state.category)) state.category = 'All';

    els.filterBar.innerHTML = '';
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
      img.alt = `${game.title} game cover`;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        media.innerHTML = '';
        media.appendChild(buildFallbackArt(game.fallbackArt, game.title));
      }, { once: true });
      media.appendChild(img);
    } else {
      media.appendChild(buildFallbackArt(game.fallbackArt, game.title));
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
      fav.setAttribute('aria-label', 'Saved');
      fav.textContent = 'Saved';
      titleRow.appendChild(fav);
    }

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    const catSpan = document.createElement('span');
    catSpan.textContent = game.category || 'Arcade';
    const sep = document.createElement('span');
    sep.className = 'sep';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    const ctrlSpan = document.createElement('span');
    ctrlSpan.textContent = game.controls || 'Keyboard / Mouse';

    meta.append(catSpan, sep, ctrlSpan);
    body.append(titleRow, meta);
    card.append(media, body);
    return card;
  }

  function filteredGames() {
    let list = allGames();

    if (state.view === 'favorites') {
      list = list.filter(g => state.favorites.has(g.id));
    } else if (state.view === 'recent') {
      const map = new Map(list.map(g => [g.id, g]));
      list = state.recent.map(id => map.get(id)).filter(Boolean);
    }

    if (state.category !== 'All') {
      list = list.filter(g => g.category === state.category);
    }

    const q = state.search.trim().toLowerCase();
    if (q) {
      list = list.filter(g =>
        (g.title || '').toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q)
      );
    }

    return list;
  }

  function renderGrid() {
    if (state.view === 'recent') {
      els.viewTitle.textContent = 'Recently played';
      els.viewSubtitle.textContent = 'Pick up right where you left off. Recent history is saved only in this browser.';
    } else if (state.view === 'favorites') {
      els.viewTitle.textContent = 'Saved favorites';
      els.viewSubtitle.textContent = 'Your bookmarked games, stored locally for quick access between tabs.';
    } else {
      els.viewTitle.textContent = 'Instant browser games, zero blocks.';
      els.viewSubtitle.innerHTML = 'Every game loads directly inside a sandboxed iframe from <code>games.json</code>. Play locally or paste any embed snippet to expand your list.';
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
      els.jsonView.classList.remove('hidden');
      renderJsonView();
    } else {
      els.jsonView.classList.add('hidden');
      els.catalogView.classList.remove('hidden');
      renderFilters();
      renderGrid();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function openGame(id) {
    const game = allGames().find(g => g.id === id);
    if (!game) return;

    state.activeGameId = game.id;
    state.recent = [game.id, ...state.recent.filter(item => item !== game.id)].slice(0, 12);
    saveJson(STORAGE_RECENT, state.recent);

    els.catalogView.classList.add('hidden');
    els.jsonView.classList.add('hidden');
    els.playerView.classList.remove('hidden');
    els.navLinks.forEach(link => link.classList.remove('active'));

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
    setView('games');
  });

  els.navLinks.forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  els.searchInput.addEventListener('input', e => {
    state.search = e.target.value;
    renderGrid();
  });

  els.clearFilterBtn.addEventListener('click', () => {
    state.search = '';
    state.category = 'All';
    els.searchInput.value = '';
    renderFilters();
    renderGrid();
  });

  els.backToGridBtn.addEventListener('click', () => setView(state.view === 'json' ? 'games' : state.view));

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

  els.themeToggleBtn.addEventListener('click', () => {
    applyTheme(!document.documentElement.classList.contains('dark'));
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
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA' && !els.addModal.open) {
      e.preventDefault();
      if (state.view === 'json' || state.activeGameId) setView('games');
      els.searchInput.focus();
    } else if (e.key === 'Escape' && els.activeGameId === null && els.embedBox && !els.embedBox.classList.contains('hidden')) {
      els.embedBox.classList.add('hidden');
    }
  });

  // Init
  const savedTheme = readJson(STORAGE_THEME, 'light');
  applyTheme(savedTheme === 'dark');
  loadGames();
})();
