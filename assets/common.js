(function () {
  const Q = window.QRMENU;
  const db = Q.db;

  try {
    const savedTheme = localStorage.getItem('qrmenu_theme');
    if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);
  } catch (_) {}

  Q.toggleTheme = function () {
    const current = document.documentElement.getAttribute('data-theme');
    const dark = current === 'dark' || (!current && matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('qrmenu_theme', next); } catch (_) {}
    return next;
  };

  Q.esc = function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  Q.safeUrl = function (value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const url = new URL(raw, location.href);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch (_) {
      return '';
    }
  };

  // Drops any photo that fails to load so a dead link never shows as a broken box.
  Q.watchImages = function (root) {
    const scope = root || document;
    scope.querySelectorAll('img[data-photo]').forEach(function (img) {
      const drop = function () { if (img.parentNode) img.remove(); };
      if (img.complete && img.naturalWidth === 0) { drop(); return; }
      img.addEventListener('error', drop);
    });
  };

  Q.slugify = function (value) {
    return String(value || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  };

  Q.normalizePhone = function (value) {
    return String(value || '').replace(/[^0-9]/g, '').slice(0, 15);
  };

  Q.money = function (value, currency) {
    const number = Number(value || 0);
    const text = Number.isInteger(number) ? number.toFixed(0) : number.toFixed(2);
    return Q.esc(currency || 'Rs') + ' ' + text;
  };

  Q.uid = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };

  Q.getOrCreateDeviceToken = function () {
    let token = '';
    try { token = localStorage.getItem('qrmenu_device_token') || ''; } catch (_) {}
    if (!token) {
      token = 'dev-' + Q.uid().replace(/-/g, '').slice(0, 20);
      try { localStorage.setItem('qrmenu_device_token', token); } catch (_) {}
    }
    return token;
  };

  Q.qs = function (name) {
    return new URLSearchParams(location.search).get(name) || '';
  };

  Q.toast = function (message, type) {
    let box = document.getElementById('toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast';
      box.className = 'toast';
      document.body.appendChild(box);
    }
    const item = document.createElement('div');
    item.className = 'toast-item ' + (type || 'info');
    item.textContent = message;
    box.appendChild(item);
    setTimeout(function () { item.remove(); }, 5000);
  };

  Q.checkConfig = function () {
    const bad = !Q.SUPABASE_URL || Q.SUPABASE_URL.includes('PASTE_') ||
      !Q.SUPABASE_ANON_KEY || Q.SUPABASE_ANON_KEY.includes('PASTE_');
    if (bad) {
      Q.toast('Add your Supabase URL and public key in assets/config.js first.', 'error');
      return false;
    }
    return true;
  };

  Q.setHTML = function (id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };

  Q.showError = function (id, message) {
    Q.setHTML(id, '<div class="empty-state error">' + Q.esc(message || 'Something went wrong.') + '</div>');
  };

  Q.loading = function (message) {
    return '<div class="loading"><span class="spinner"></span>' + Q.esc(message || 'Loading…') + '</div>';
  };

  Q.friendlyError = function (error) {
    if (!error) return 'Something went wrong. Please try again.';
    const message = String(error.message || error);
    if (/rate limit|too many requests/i.test(message)) return 'Too many requests. Please wait a moment and try again.';
    if (/duplicate|unique/i.test(message)) return 'This has already been saved.';
    if (/row-level security|permission denied|42501/i.test(message)) return 'You do not have permission for this action.';
    if (/failed to fetch|network|fetch/i.test(message)) return 'No internet connection. Your work will retry when you are back online.';
    if (/plan limit/i.test(message)) return message;
    return message;
  };

  Q.siteRoot = function () {
    let base = String(Q.SITE_BASE_URL || '').replace(/\/+$/, '');
    if (!base || base.includes('PASTE_')) {
      base = location.origin + location.pathname.replace(/\/[^/]*$/, '');
    }
    return base;
  };

  Q.menuUrl = function (slug, tableNumber) {
    return Q.siteRoot() + '/#' + slug + '-table-' + tableNumber;
  };

  Q.feedbackUrl = function (slug, orderId) {
    return Q.siteRoot() + '/#' + slug + '-feedback' + (orderId ? '-' + orderId : '');
  };

  Q.parseCustomerRoute = function () {
    const raw = String(location.hash || '').replace(/^#/, '').trim();
    if (!raw) return { type: 'none' };
    let match = raw.match(/^([a-z0-9]+(?:-[a-z0-9]+)*?)-table-(\d{1,3})$/);
    if (match) return { type: 'menu', slug: match[1], table: Number(match[2]) };
    match = raw.match(/^([a-z0-9]+(?:-[a-z0-9]+)*?)-feedback(?:-([0-9a-fA-F-]{36}))?$/);
    if (match) return { type: 'feedback', slug: match[1], orderId: match[2] || Q.qs('order') };
    match = raw.match(/^([a-z0-9]+(?:-[a-z0-9]+)*)$/);
    if (match) return { type: 'menu', slug: match[1], table: null };
    return { type: 'invalid', raw: raw };
  };

  Q.getProfile = async function () {
    const { data: userData } = await db.auth.getUser();
    if (!userData || !userData.user) return null;
    const { data } = await db.from('profiles').select('*').eq('id', userData.user.id).maybeSingle();
    return data || null;
  };

  Q.requireAuth = async function (allowedRoles) {
    const { data } = await db.auth.getSession();
    if (!data || !data.session) {
      location.href = 'login.html';
      return null;
    }
    const profile = await Q.getProfile();
    if (!profile) {
      document.body.innerHTML = '<main class="center-card"><h1>Account not ready</h1><p>Your login does not have a profile yet. Ask the platform owner to finish setup.</p></main>';
      return null;
    }
    if (allowedRoles && !allowedRoles.includes(profile.role)) {
      location.href = profile.role === 'super_admin' ? 'admin.html' : 'owner.html';
      return null;
    }
    return { session: data.session, profile: profile };
  };

  Q.getCafes = async function () {
    const { data, error } = await db.from('cafes').select('*').order('name', { ascending: true });
    if (error) throw error;
    return data || [];
  };

  Q.ymd = function (date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  Q.formatDate = function (value, withTime) {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', withTime
      ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { day: '2-digit', month: 'short', year: 'numeric' });
  };

  Q.rangeForFilter = function (filter, customFrom, customTo) {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let from = new Date(startToday);
    let to = new Date(startToday.getTime() + 86400000);
    if (filter === 'yesterday') {
      from = new Date(startToday.getTime() - 86400000);
      to = new Date(startToday.getTime());
    } else if (filter === '7d') {
      from = new Date(startToday.getTime() - 6 * 86400000);
    } else if (filter === '30d') {
      from = new Date(startToday.getTime() - 29 * 86400000);
    } else if (filter === 'custom' && customFrom && customTo) {
      from = new Date(customFrom + 'T00:00:00');
      to = new Date(customTo + 'T23:59:59');
    }
    return { from: from.toISOString(), to: to.toISOString() };
  };

  Q.debounce = function (fn, wait) {
    let timer;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, wait);
    };
  };

  Q.withTimeout = function (promise, ms) {
    let timer;
    const timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error('Request timed out')); }, ms);
    });
    return Promise.race([promise, timeout]).finally(function () { clearTimeout(timer); });
  };

  Q.escapeCsv = function (value) {
    const text = String(value == null ? '' : value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };

  Q.csvDownload = function (filename, rows) {
    const csv = rows.map(function (row) { return row.map(Q.escapeCsv).join(','); }).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };

  Q.copyText = async function (text) {
    try {
      await navigator.clipboard.writeText(text);
      Q.toast('Copied to clipboard.', 'success');
    } catch (_) {
      Q.toast('Copy failed. Select and copy manually.', 'error');
    }
  };

  Q.beep = function () {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.value = 0.05;
      osc.start();
      setTimeout(function () { osc.stop(); ctx.close(); }, 180);
    } catch (_) {}
  };

  document.addEventListener('DOMContentLoaded', function () {
    const btn = document.getElementById('themeBtn');
    if (btn) btn.addEventListener('click', function () { Q.toggleTheme(); });
  });
})();
