(function () {
  const Q = window.QRMENU;
  const db = Q.db;
  const app = document.getElementById('ownerApp');
  const nav = document.getElementById('ownerNav');
  const supportCafeId = Q.qs('support');
  const tabs = ['overview', 'orders', 'menu', 'feedback', 'qr', 'profile', 'settings', 'staff'];

  const state = {
    profile: null,
    cafes: [],
    cafe: null,
    tab: 'overview',
    channel: null,
    filter: 'today',
    customFrom: '',
    customTo: '',
    statusFilter: 'all',
    orders: []
  };

  function supportMode() { return Boolean(supportCafeId); }
  function isOwner() { return state.profile && state.profile.role === 'owner'; }
  function isStaff() { return state.profile && state.profile.role === 'staff'; }
  function canEditMenu() { return isOwner() && !supportMode(); }
  function canManageStaff() { return isOwner() && !supportMode(); }
  function canReadFeedback() { return !isStaff(); }
  function activeTab() {
    const hash = (location.hash || '').replace('#', '').split('?')[0];
    return tabs.includes(hash) ? hash : 'overview';
  }

  async function init() {
    if (!Q.checkConfig()) return;
    const auth = await Q.requireAuth(['owner', 'staff', 'super_admin']);
    if (!auth) return;
    state.profile = auth.profile;

    document.getElementById('logoutBtn').addEventListener('click', async function () {
      await db.auth.signOut();
      location.href = 'login.html';
    });

    if (isStaff()) {
      ['overview', 'menu', 'feedback', 'qr', 'profile', 'settings', 'staff'].forEach(function (name) {
        const link = nav.querySelector('[href="#' + name + '"]');
        if (link) link.style.display = 'none';
      });
      if (activeTab() !== 'orders') location.hash = '#orders';
    }

    if (supportMode()) {
      const banner = document.getElementById('supportBanner');
      banner.innerHTML = '<div class="notice warn">Platform owner support view. Menu and staff changes are read-only here.</div>';
      const link = nav.querySelector('[href="#staff"]');
      if (link) link.style.display = 'none';
    }

    document.getElementById('pageTitle').textContent = isStaff() ? 'Orders — staff view' : 'Cafe dashboard';
    window.addEventListener('hashchange', function () { render(); });
    await loadCafes();
    await render();
  }

  async function loadCafes() {
    let cafes = await Q.getCafes();
    if (supportMode()) {
      cafes = cafes.filter(function (cafe) { return cafe.id === supportCafeId; });
      if (!cafes.length) {
        app.innerHTML = '<div class="empty-state error">That cafe was not found or you no longer have access to it.</div>';
        state.cafes = [];
        return;
      }
    }
    state.cafes = cafes;
    if (!cafes.length) {
      app.innerHTML = '<div class="empty-state">No cafe is assigned to this account yet. Ask the platform owner to finish setup.</div>';
      return;
    }
    let savedId = '';
    try { savedId = localStorage.getItem('qrmenu_owner_cafe') || ''; } catch (_) {}
    const chosen = cafes.find(function (cafe) { return cafe.id === savedId; }) || cafes[0];
    if (state.cafe && state.cafe.id === chosen.id) {
      state.cafe = chosen;
      return;
    }
    state.cafe = chosen;
    try { localStorage.setItem('qrmenu_owner_cafe', chosen.id); } catch (_) {}
    setupRealtime();
    renderBranch();
  }

  function renderBranch() {
    const box = document.getElementById('branchBox');
    if (!state.cafe) { box.textContent = ''; return; }
    if (supportMode() || state.cafes.length === 1) {
      box.innerHTML = '<span class="muted small">' + Q.esc(state.cafe.name) + ' · <code>' + Q.esc(state.cafe.slug) + '</code></span>';
      return;
    }
    box.innerHTML = '<div class="inline"><label class="muted small" for="branchSelect">Branch</label>' +
      '<select id="branchSelect">' + state.cafes.map(function (cafe) {
        return '<option value="' + Q.esc(cafe.id) + '"' + (cafe.id === state.cafe.id ? ' selected' : '') + '>' + Q.esc(cafe.name) + '</option>';
      }).join('') + '</select></div>';
    document.getElementById('branchSelect').addEventListener('change', async function (event) {
      state.cafe = state.cafes.find(function (cafe) { return cafe.id === event.target.value; }) || state.cafes[0];
      try { localStorage.setItem('qrmenu_owner_cafe', state.cafe.id); } catch (_) {}
      await loadCafes();
      await render();
    });
  }

  function setupRealtime() {
    if (state.channel) db.removeChannel(state.channel);
    if (!state.cafe) return;
    state.channel = db.channel('owner-orders-' + state.cafe.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: 'cafe_id=eq.' + state.cafe.id }, function () {
        Q.beep();
        Q.toast('New order received.', 'success');
        if (state.tab === 'orders' || state.tab === 'overview') render();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'cafe_id=eq.' + state.cafe.id }, function () {
        if (state.tab === 'orders' || state.tab === 'overview') render();
      })
      .subscribe();
  }

  async function render() {
    state.tab = activeTab();
    nav.querySelectorAll('.nav-link').forEach(function (link) {
      link.classList.toggle('active', link.getAttribute('href') === '#' + state.tab);
    });
    if (!state.cafe) return;
    app.innerHTML = Q.loading('Loading ' + state.tab + '…');
    try {
      if (state.tab === 'overview') await renderOverview();
      else if (state.tab === 'orders') await renderOrders();
      else if (state.tab === 'menu') await renderMenu();
      else if (state.tab === 'feedback') await renderFeedback();
      else if (state.tab === 'qr') await renderQr();
      else if (state.tab === 'profile') await renderProfile();
      else if (state.tab === 'settings') await renderSettings();
      else if (state.tab === 'staff') await renderStaff();
    } catch (error) {
      Q.showError('ownerApp', Q.friendlyError(error));
    }
  }

  function filterBar(includeStatus) {
    const options = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Custom']];
    return '<div class="inline" style="margin-bottom:12px">' +
      '<div class="field" style="min-width:150px"><label for="filterRange">Period</label><select id="filterRange">' +
      options.map(function (item) {
        return '<option value="' + item[0] + '"' + (state.filter === item[0] ? ' selected' : '') + '>' + item[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label for="customFrom">From</label><input id="customFrom" type="date" value="' + Q.esc(state.customFrom) + '"></div>' +
      '<div class="field"><label for="customTo">To</label><input id="customTo" type="date" value="' + Q.esc(state.customTo) + '"></div>' +
      (includeStatus ? '<div class="field" style="min-width:140px"><label for="statusFilter">Status</label><select id="statusFilter">' +
        [['all', 'All statuses'], ['new', 'New'], ['preparing', 'Preparing'], ['served', 'Served'], ['cancelled', 'Cancelled']].map(function (item) {
          return '<option value="' + item[0] + '"' + (state.statusFilter === item[0] ? ' selected' : '') + '>' + item[1] + '</option>';
        }).join('') + '</select></div>' : '') +
      '<button class="btn btn-small" id="applyFilter" type="button">Apply</button></div>';
  }

  function bindFilter(includeStatus) {
    document.getElementById('applyFilter').addEventListener('click', function () {
      state.filter = document.getElementById('filterRange').value;
      state.customFrom = document.getElementById('customFrom').value;
      state.customTo = document.getElementById('customTo').value;
      if (includeStatus) state.statusFilter = document.getElementById('statusFilter').value;
      render();
    });
  }

  async function renderOverview() {
    const range = Q.rangeForFilter(state.filter, state.customFrom, state.customTo);
    const { data: orders, error } = await db.from('orders')
      .select('id,total_amount,status,created_at,order_type,table_number,customer_token')
      .eq('cafe_id', state.cafe.id)
      .gte('created_at', range.from)
      .lte('created_at', range.to)
      .order('created_at', { ascending: false });
    if (error) throw error;

    const total = orders.reduce(function (sum, row) { return sum + Number(row.total_amount || 0); }, 0);
    const newCount = orders.filter(function (row) { return row.status === 'new'; }).length;
    const avgOrder = orders.length ? total / orders.length : 0;

    let topItems = [];
    if (orders.length) {
      const ids = orders.map(function (row) { return row.id; });
      const { data: lines, error: lineError } = await db.from('order_items')
        .select('name,quantity,line_total')
        .in('order_id', ids);
      if (lineError) throw lineError;
      const totals = {};
      (lines || []).forEach(function (line) {
        if (!totals[line.name]) totals[line.name] = { name: line.name, qty: 0, revenue: 0 };
        totals[line.name].qty += Number(line.quantity || 0);
        totals[line.name].revenue += Number(line.line_total || 0);
      });
      topItems = Object.values(totals).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 5);
    }

    let feedbackNote = '<span class="muted small">Feedback is visible to cafe owners only.</span>';
    if (canReadFeedback()) {
      const { data: feedback, error: feedbackError } = await db.from('feedback')
        .select('rating_overall,comment,created_at')
        .eq('cafe_id', state.cafe.id)
        .gte('created_at', range.from)
        .lte('created_at', range.to);
      if (!feedbackError && feedback && feedback.length) {
        const avgRating = feedback.reduce(function (sum, row) { return sum + Number(row.rating_overall || 0); }, 0) / feedback.length;
        feedbackNote = '<strong>' + avgRating.toFixed(1) + ' / 5</strong> from ' + feedback.length + ' review' + (feedback.length === 1 ? '' : 's');
      } else {
        feedbackNote = '<strong>0</strong> reviews in this period';
      }
    }

    let subscriptionNote = '';
    if (!isStaff()) {
      const { data: sub } = await db.from('subscriptions').select('plan_name,status,paid_until').eq('cafe_id', state.cafe.id).maybeSingle();
      subscriptionNote = sub
        ? '<div class="kpi"><span>Subscription</span><strong>' + Q.esc(sub.plan_name) + '</strong><small>' + Q.esc(sub.status) + ' · paid until ' + Q.esc(sub.paid_until || '—') + '</small></div>'
        : '<div class="kpi"><span>Subscription</span><strong>Not set</strong><small>Ask the platform owner to add a plan.</small></div>';
    }

    app.innerHTML = filterBar(false) +
      '<div class="grid four">' +
      '<div class="kpi"><span>Orders</span><strong>' + orders.length + '</strong><small>' + newCount + ' need attention</small></div>' +
      '<div class="kpi"><span>Revenue</span><strong>' + Q.money(total, state.cafe.currency) + '</strong><small>Avg ' + Q.money(avgOrder, state.cafe.currency) + '</small></div>' +
      '<div class="kpi"><span>Feedback</span><strong>' + feedbackNote + '</strong></div>' +
      subscriptionNote + '</div>' +
      '<div class="grid two" style="margin-top:12px"><div class="card"><div class="card-header"><h3>Top items</h3><a href="#orders">View orders</a></div>' +
      (topItems.length ? topItems.map(function (item) {
        return '<div class="list-row"><span>' + Q.esc(item.name) + '</span><span class="muted small">' + item.qty + ' sold · ' + Q.money(item.revenue, state.cafe.currency) + '</span></div>';
      }).join('') : '<div class="empty-state">No items sold in this period.</div>') + '</div>' +
      '<div class="card"><div class="card-header"><h3>Latest orders</h3><a href="#orders">All orders</a></div>' +
      (orders.length ? orders.slice(0, 6).map(function (order) {
        return '<div class="list-row"><span>#' + Q.esc(order.id.slice(0, 8).toUpperCase()) + ' · ' + Q.esc(order.table_number ? 'Table ' + order.table_number : 'Takeaway') + '</span>' +
          '<span class="badge ' + Q.esc(order.status) + '">' + Q.esc(order.status) + '</span></div>';
      }).join('') : '<div class="empty-state">No orders yet.</div>') + '</div></div>';
    bindFilter(false);
  }

  function optionsText(value) {
    let options = value;
    if (typeof options === 'string') {
      try { options = JSON.parse(options); } catch (_) { options = []; }
    }
    if (!Array.isArray(options)) return '';
    return options.map(function (option) { return option && option.name ? option.name : ''; }).filter(Boolean).join(', ');
  }

  async function renderOrders() {
    const range = Q.rangeForFilter(state.filter, state.customFrom, state.customTo);
    let query = db.from('orders')
      .select('*,order_items(*)')
      .eq('cafe_id', state.cafe.id)
      .gte('created_at', range.from)
      .lte('created_at', range.to)
      .order('created_at', { ascending: false });
    if (state.statusFilter !== 'all') query = query.eq('status', state.statusFilter);
    const { data, error } = await query;
    if (error) throw error;
    state.orders = data || [];

    app.innerHTML = filterBar(true) +
      '<div class="card-header"><div><h2>Orders</h2><p class="muted small">New orders appear here automatically.</p></div>' +
      '<div class="inline"><button class="btn btn-small" id="refreshOrders" type="button">Refresh</button>' +
      '<button class="btn btn-small" id="exportOrders" type="button">Export CSV</button></div></div>' +
      (state.orders.length ? '<div class="grid two">' + state.orders.map(function (order) {
        const lines = order.order_items || [];
        return '<article class="card order-card"><div class="card-header"><div><strong>#' + Q.esc(order.id.slice(0, 8).toUpperCase()) + '</strong>' +
          '<div class="muted small">' + Q.esc(Q.formatDate(order.created_at, true)) + '</div></div>' +
          '<span class="badge ' + Q.esc(order.status) + '">' + Q.esc(order.status) + '</span></div>' +
          '<div class="muted small">' + Q.esc(order.table_number ? 'Table ' + order.table_number + (order.table_name && order.table_name !== 'Table ' + order.table_number ? ' — ' + order.table_name : '') : 'Takeaway') +
          ' · ' + Q.esc(order.customer_token.slice(0, 8)) + '</div>' +
          '<div style="margin:10px 0">' + lines.map(function (line) {
            return '<div class="list-row"><span>' + Q.esc(line.quantity) + ' × ' + Q.esc(line.name) +
              (optionsText(line.options_json) ? ' <span class="muted small">(' + Q.esc(optionsText(line.options_json)) + ')</span>' : '') + '</span>' +
              '<span>' + Q.money(line.line_total, order.currency) + '</span></div>';
          }).join('') + '</div>' +
          (order.note ? '<p class="notice">' + Q.esc(order.note) + '</p>' : '') +
          '<div class="card-header"><strong>' + Q.money(order.total_amount, order.currency) + '</strong><div class="inline">' +
          (order.status === 'new' ? '<button class="btn btn-small btn-primary" data-status="preparing" data-order="' + Q.esc(order.id) + '">Start preparing</button>' : '') +
          (order.status === 'preparing' ? '<button class="btn btn-small btn-primary" data-status="served" data-order="' + Q.esc(order.id) + '">Mark served</button>' : '') +
          (['new', 'preparing'].includes(order.status) ? '<button class="btn btn-small btn-danger" data-status="cancelled" data-order="' + Q.esc(order.id) + '">Cancel</button>' : '') +
          '</div></div></article>';
      }).join('') + '</div>' : '<div class="empty-state">No orders in this period.</div>');

    bindFilter(true);
    document.getElementById('refreshOrders').addEventListener('click', function () { render(); });
    document.getElementById('exportOrders').addEventListener('click', function () {
      const rows = [['Order', 'Date', 'Type', 'Table', 'Status', 'Total', 'Items', 'Note']];
      state.orders.forEach(function (order) {
        const items = (order.order_items || []).map(function (line) {
          return line.quantity + 'x ' + line.name + (optionsText(line.options_json) ? ' (' + optionsText(line.options_json) + ')' : '');
        }).join('; ');
        rows.push([order.id, order.created_at, order.order_type, order.table_number || '', order.status, order.total_amount, items, order.note || '']);
      });
      Q.csvDownload('orders-' + state.cafe.slug + '.csv', rows);
    });
    app.querySelectorAll('[data-status]').forEach(function (button) {
      button.addEventListener('click', async function () {
        button.disabled = true;
        const { error: updateError } = await db.from('orders')
          .update({ status: button.getAttribute('data-status') })
          .eq('id', button.getAttribute('data-order'));
        if (updateError) Q.toast(Q.friendlyError(updateError), 'error');
        else { Q.toast('Order updated.'); render(); }
      });
    });
  }

  function fieldHtml(field) {
    const value = field.value == null ? '' : String(field.value);
    let control;
    if (field.type === 'select') {
      control = '<select name="' + Q.esc(field.name) + '"' + (field.required ? ' required' : '') + '>' +
        (field.options || []).map(function (option) {
          return '<option value="' + Q.esc(option.value) + '"' + (String(option.value) === value ? ' selected' : '') + '>' + Q.esc(option.label) + '</option>';
        }).join('') + '</select>';
    } else if (field.type === 'textarea') {
      control = '<textarea name="' + Q.esc(field.name) + '"' + (field.required ? ' required' : '') + '>' + Q.esc(value) + '</textarea>';
    } else if (field.type === 'file') {
      const preview = field.preview ? Q.safeUrl(field.preview) : '';
      control = '<div class="image-field"><img class="image-preview" src="' + Q.esc(preview) + '" alt=""' + (preview ? '' : ' hidden') + '>' +
        '<input id="modal-' + Q.esc(field.name) + '" name="' + Q.esc(field.name) + '" type="file"' +
        (field.accept ? ' accept="' + Q.esc(field.accept) + '"' : '') + '></div>';
    } else if (field.type === 'checkbox') {
      control = '<input type="checkbox" name="' + Q.esc(field.name) + '"' + (field.checked ? ' checked' : '') + '>';
    } else {
      control = '<input name="' + Q.esc(field.name) + '" type="' + (field.type || 'text') + '" value="' + Q.esc(value) + '"' +
        (field.required ? ' required' : '') + (field.min != null ? ' min="' + Q.esc(field.min) + '"' : '') +
        (field.step ? ' step="' + Q.esc(field.step) + '"' : '') + (field.placeholder ? ' placeholder="' + Q.esc(field.placeholder) + '"' : '') + '>';
    }
    return '<div class="field"><label for="modal-' + Q.esc(field.name) + '">' + Q.esc(field.label) + '</label>' + control +
      (field.help ? '<small>' + Q.esc(field.help) + '</small>' : '') + '</div>';
  }

  function openModal(title, fields, onSubmit) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    overlay.id = 'modalBackdrop';
    overlay.innerHTML = '<div class="modal"><form id="modalForm"><div class="card-header"><h2>' + Q.esc(title) + '</h2>' +
      '<button class="btn btn-small" type="button" id="closeModal">Close</button></div>' +
      fields.map(fieldHtml).join('') +
      '<div class="inline" style="justify-content:flex-end"><button class="btn btn-primary" type="submit">Save</button></div></form></div>';
    document.body.appendChild(overlay);
    overlay.querySelector('#closeModal').addEventListener('click', function () { overlay.remove(); });
    overlay.addEventListener('click', function (event) { if (event.target === overlay) overlay.remove(); });
    overlay.querySelectorAll('input[type="file"]').forEach(function (input) {
      input.addEventListener('change', function () {
        const preview = input.closest('.field') && input.closest('.field').querySelector('.image-preview');
        const file = input.files && input.files[0];
        if (!preview || !file) return;
        const url = URL.createObjectURL(file);
        preview.onload = function () { URL.revokeObjectURL(url); };
        preview.src = url;
        preview.hidden = false;
      });
    });
    overlay.querySelector('#modalForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const submit = overlay.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.textContent = 'Saving…';
      const values = {};
      fields.forEach(function (field) {
        const input = overlay.querySelector('[name="' + field.name + '"]');
        values[field.name] = field.type === 'checkbox' ? input.checked : (field.type === 'file' ? (input.files && input.files[0]) || null : input.value);
      });
      try {
        await onSubmit(values);
        overlay.remove();
      } catch (error) {
        Q.toast(Q.friendlyError(error), 'error');
        submit.disabled = false;
        submit.textContent = 'Save';
      }
    });
  }

  function readImageFile(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
      image.src = url;
    });
  }

  async function uploadMenuImage(file) {
    if (!file) return '';
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type || '')) throw new Error('Choose a JPG, PNG or WebP image.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller.');
    const image = await readImageFile(file);
    const max = 1600;
    const scale = Math.min(1, max / image.naturalWidth, max / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare that image.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
    if (!blob) throw new Error('Could not prepare that image.');
    const path = state.cafe.id + '/' + Date.now() + '-' + Q.uid().replace(/-/g, '').slice(0, 10) + '.jpg';
    const { error } = await db.storage.from('menu-images').upload(path, blob, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
      upsert: false
    });
    if (error) throw error;
    const { data } = db.storage.from('menu-images').getPublicUrl(path);
    return data.publicUrl;
  }

  function isImageUrl(url) {
    if (!/^https?:\/\//i.test(url)) return Promise.resolve(false);
    return new Promise(function (resolve) {
      const probe = new Image();
      const done = function (ok) { clearTimeout(timer); probe.onload = probe.onerror = null; resolve(ok); };
      const timer = setTimeout(function () { done(false); }, 12000);
      probe.onload = function () { done(true); };
      probe.onerror = function () { done(false); };
      probe.src = url;
    });
  }

  async function resolvePhotoUrl(values, currentUrl) {
    if (values.photo_file) return uploadMenuImage(values.photo_file);
    const pasted = String(values.photo_url || '').trim();
    if (!pasted) return null;
    if (currentUrl && pasted === currentUrl) return pasted;
    if (!(await isImageUrl(pasted))) {
      throw new Error('That link does not load as an image. Upload a file, or paste a direct image link (it must open as a picture on its own).');
    }
    return pasted;
  }

  async function loadMenuData() {
    const { data, error } = await db.from('categories')
      .select('id,name_en,name_ne,sort_order,active,items(id,name_en,name_ne,description_en,description_ne,price,photo_url,available,sort_order,item_options(id,kind,group_name,name_en,name_ne,price_extra,sort_order,active))')
      .eq('cafe_id', state.cafe.id);
    if (error) throw error;
    return (data || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); }).map(function (category) {
      return Object.assign({}, category, {
        items: (category.items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); })
      });
    });
  }

  async function renderMenu() {
    const categories = await loadMenuData();
    if (!canEditMenu()) {
      app.innerHTML = '<div class="notice">' + (supportMode() ? 'Read-only support view.' : 'Staff accounts can only manage orders.') + '</div>';
    }
    const addCat = canEditMenu() ? '<button class="btn btn-small btn-primary" id="addCategory" type="button">Add category</button>' : '';
    const html = '<div class="card-header"><div><h2>Menu</h2><p class="muted small">Changes appear on the customer menu instantly.</p></div>' + addCat + '</div>' +
      (categories.length ? categories.map(function (category) {
        return '<section class="card" style="margin-bottom:12px"><div class="card-header"><div><h3>' + Q.esc(category.name_en) +
          (category.name_ne ? ' · ' + Q.esc(category.name_ne) : '') + '</h3><span class="muted small">' + category.items.length + ' items</span></div>' +
          (canEditMenu() ? '<div class="inline"><button class="btn btn-small" data-edit-cat="' + Q.esc(category.id) + '">Edit</button>' +
            '<button class="btn btn-small btn-danger" data-del-cat="' + Q.esc(category.id) + '">Delete</button>' +
            '<button class="btn btn-small btn-primary" data-add-item="' + Q.esc(category.id) + '">Add item</button></div>' : '') + '</div>' +
          (category.items.length ? category.items.map(function (item) {
            const photo = Q.safeUrl(item.photo_url);
            return '<div class="list-row" style="align-items:flex-start">' +
              (photo ? '<img class="menu-thumb" data-photo src="' + Q.esc(photo) + '" alt="">' : '') +
              '<div style="flex:1"><strong>' + Q.esc(item.name_en) + '</strong>' +
              (item.name_ne ? ' · ' + Q.esc(item.name_ne) : '') +
              '<div class="muted small">' + Q.money(item.price, state.cafe.currency) + ' · ' + (item.available ? 'available' : 'sold out') + '</div>' +
              ((item.item_options || []).length ? '<div class="inline" style="margin-top:6px">' + item.item_options.map(function (option) {
                return '<span class="tag">' + Q.esc(option.name_en) + (Number(option.price_extra) > 0 ? ' +' + Q.money(option.price_extra, state.cafe.currency) : '') +
                  (canEditMenu() ? ' <button type="button" data-del-option="' + Q.esc(option.id) + '" aria-label="Delete option">×</button>' : '') + '</span>';
              }).join('') + '</div>' : '') + '</div>' +
              (canEditMenu() ? '<div class="inline">' +
                '<button class="btn btn-small" data-toggle-item="' + Q.esc(item.id) + '" data-available="' + (item.available ? 'true' : 'false') + '">' + (item.available ? 'Sold out' : 'Available') + '</button>' +
                '<button class="btn btn-small" data-edit-item="' + Q.esc(item.id) + '">Edit</button>' +
                '<button class="btn btn-small" data-add-option="' + Q.esc(item.id) + '">Option</button>' +
                '<button class="btn btn-small btn-danger" data-del-item="' + Q.esc(item.id) + '">Delete</button></div>' : '') + '</div>';
          }).join('') : '<div class="empty-state">No items in this category.</div>') + '</section>';
      }).join('') : '<div class="empty-state">No menu yet. Add a category to start.</div>');
    app.innerHTML = html;
    Q.watchImages(app);

    const categoryById = function (id) { return categories.find(function (category) { return category.id === id; }); };
    const itemLookup = {};
    categories.forEach(function (category) {
      (category.items || []).forEach(function (item) { itemLookup[item.id] = { item: item, category: category }; });
    });

    if (!canEditMenu()) return;
    document.getElementById('addCategory').addEventListener('click', function () {
      openModal('Add category', [
        { name: 'name_en', label: 'English name', required: true },
        { name: 'name_ne', label: 'Nepali name (optional)' },
        { name: 'sort_order', label: 'Sort order', type: 'number', value: 0 }
      ], async function (values) {
        const { error: saveError } = await db.from('categories').insert({
          tenant_id: state.cafe.tenant_id, cafe_id: state.cafe.id,
          name_en: values.name_en.trim(), name_ne: values.name_ne.trim() || null,
          sort_order: Number(values.sort_order || 0)
        });
        if (saveError) throw saveError;
        Q.toast('Category added.'); render();
      });
    });
    app.querySelectorAll('[data-edit-cat]').forEach(function (button) {
      button.addEventListener('click', function () {
        const category = categoryById(button.getAttribute('data-edit-cat'));
        openModal('Edit category', [
          { name: 'name_en', label: 'English name', value: category.name_en, required: true },
          { name: 'name_ne', label: 'Nepali name', value: category.name_ne || '' },
          { name: 'sort_order', label: 'Sort order', type: 'number', value: category.sort_order },
          { name: 'active', label: 'Visible to customers', type: 'checkbox', checked: category.active }
        ], async function (values) {
          const { error: saveError } = await db.from('categories').update({
            name_en: values.name_en.trim(), name_ne: values.name_ne.trim() || null,
            sort_order: Number(values.sort_order || 0), active: values.active
          }).eq('id', category.id);
          if (saveError) throw saveError;
          Q.toast('Category saved.'); render();
        });
      });
    });
    app.querySelectorAll('[data-del-cat]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Delete this category and all items inside it?')) return;
        const { error: deleteError } = await db.from('categories').delete().eq('id', button.getAttribute('data-del-cat'));
        if (deleteError) Q.toast(Q.friendlyError(deleteError), 'error');
        else { Q.toast('Category deleted.'); render(); }
      });
    });
    app.querySelectorAll('[data-add-item]').forEach(function (button) {
      button.addEventListener('click', function () {
        const categoryId = button.getAttribute('data-add-item');
        openModal('Add item', [
          { name: 'name_en', label: 'English name', required: true },
          { name: 'name_ne', label: 'Nepali name' },
          { name: 'description_en', label: 'English description', type: 'textarea' },
          { name: 'description_ne', label: 'Nepali description', type: 'textarea' },
          { name: 'price', label: 'Price', type: 'number', min: 0, step: '0.01', required: true },
          { name: 'photo_file', label: 'Upload image', type: 'file', accept: 'image/jpeg,image/png,image/webp', help: 'JPG, PNG or WebP up to 10 MB. Uploading replaces the photo URL.' },
          { name: 'photo_url', label: 'Or paste an image URL', type: 'url', placeholder: 'https://', help: 'Must be a direct link that opens as a picture on its own.' },
          { name: 'sort_order', label: 'Sort order', type: 'number', value: 0 },
          { name: 'available', label: 'Available now', type: 'checkbox', checked: true }
        ], async function (values) {
          const photoUrl = await resolvePhotoUrl(values, null);
          const { error: saveError } = await db.from('items').insert({
            tenant_id: state.cafe.tenant_id, cafe_id: state.cafe.id, category_id: categoryId,
            name_en: values.name_en.trim(), name_ne: values.name_ne.trim() || null,
            description_en: values.description_en.trim(), description_ne: values.description_ne.trim() || null,
            price: Number(values.price), photo_url: photoUrl,
            sort_order: Number(values.sort_order || 0), available: values.available
          });
          if (saveError) throw saveError;
          Q.toast('Item added.'); render();
        });
      });
    });
    app.querySelectorAll('[data-edit-item]').forEach(function (button) {
      button.addEventListener('click', function () {
        const found = itemLookup[button.getAttribute('data-edit-item')];
        const item = found.item;
        openModal('Edit item', [
          { name: 'name_en', label: 'English name', value: item.name_en, required: true },
          { name: 'name_ne', label: 'Nepali name', value: item.name_ne || '' },
          { name: 'description_en', label: 'English description', type: 'textarea', value: item.description_en || '' },
          { name: 'description_ne', label: 'Nepali description', type: 'textarea', value: item.description_ne || '' },
          { name: 'price', label: 'Price', type: 'number', min: 0, step: '0.01', value: item.price, required: true },
          { name: 'photo_file', label: 'Replace image', type: 'file', accept: 'image/jpeg,image/png,image/webp', preview: item.photo_url || '', help: 'Upload a new image, or leave empty to keep the current one.' },
          { name: 'photo_url', label: 'Or paste an image URL', type: 'url', value: item.photo_url || '', help: 'Must be a direct link that opens as a picture on its own.' },
          { name: 'sort_order', label: 'Sort order', type: 'number', value: item.sort_order },
          { name: 'available', label: 'Available now', type: 'checkbox', checked: item.available }
        ], async function (values) {
          const photoUrl = await resolvePhotoUrl(values, item.photo_url || '');
          const { error: saveError } = await db.from('items').update({
            name_en: values.name_en.trim(), name_ne: values.name_ne.trim() || null,
            description_en: values.description_en.trim(), description_ne: values.description_ne.trim() || null,
            price: Number(values.price), photo_url: photoUrl,
            sort_order: Number(values.sort_order || 0), available: values.available
          }).eq('id', item.id);
          if (saveError) throw saveError;
          Q.toast('Item saved.'); render();
        });
      });
    });
    app.querySelectorAll('[data-toggle-item]').forEach(function (button) {
      button.addEventListener('click', async function () {
        const next = button.getAttribute('data-available') !== 'true';
        const { error: updateError } = await db.from('items').update({ available: next }).eq('id', button.getAttribute('data-toggle-item'));
        if (updateError) Q.toast(Q.friendlyError(updateError), 'error');
        else render();
      });
    });
    app.querySelectorAll('[data-del-item]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Delete this item and its options?')) return;
        const { error: deleteError } = await db.from('items').delete().eq('id', button.getAttribute('data-del-item'));
        if (deleteError) Q.toast(Q.friendlyError(deleteError), 'error');
        else { Q.toast('Item deleted.'); render(); }
      });
    });
    app.querySelectorAll('[data-add-option]').forEach(function (button) {
      button.addEventListener('click', function () {
        const itemId = button.getAttribute('data-add-option');
        openModal('Add option', [
          { name: 'kind', label: 'Type', type: 'select', value: 'size', options: [{ value: 'size', label: 'Size (choose one)' }, { value: 'addon', label: 'Add-on (choose many)' }] },
          { name: 'group_name', label: 'Group name', value: 'Size', help: 'Example: Size, Extra, Spice level' },
          { name: 'name_en', label: 'English name', required: true },
          { name: 'name_ne', label: 'Nepali name' },
          { name: 'price_extra', label: 'Extra price', type: 'number', min: 0, step: '0.01', value: 0 },
          { name: 'sort_order', label: 'Sort order', type: 'number', value: 0 },
          { name: 'active', label: 'Active', type: 'checkbox', checked: true }
        ], async function (values) {
          const { error: saveError } = await db.from('item_options').insert({
            tenant_id: state.cafe.tenant_id, cafe_id: state.cafe.id, item_id: itemId,
            kind: values.kind, group_name: values.group_name.trim() || values.kind,
            name_en: values.name_en.trim(), name_ne: values.name_ne.trim() || null,
            price_extra: Number(values.price_extra || 0), sort_order: Number(values.sort_order || 0), active: values.active
          });
          if (saveError) throw saveError;
          Q.toast('Option added.'); render();
        });
      });
    });
    app.querySelectorAll('[data-del-option]').forEach(function (button) {
      button.addEventListener('click', async function () {
        const { error: deleteError } = await db.from('item_options').delete().eq('id', button.getAttribute('data-del-option'));
        if (deleteError) Q.toast(Q.friendlyError(deleteError), 'error');
        else render();
      });
    });
  }

  async function renderFeedback() {
    if (!canReadFeedback()) {
      app.innerHTML = '<div class="empty-state">Feedback is available to cafe owners only.</div>';
      return;
    }
    const { data, error } = await db.from('feedback')
      .select('id,rating_food,rating_service,rating_overall,comment,customer_name,customer_phone,order_id,created_at')
      .eq('cafe_id', state.cafe.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const rows = data || [];
    const avg = rows.length ? rows.reduce(function (sum, row) { return sum + Number(row.rating_overall); }, 0) / rows.length : 0;
    app.innerHTML = '<div class="card-header"><div><h2>Feedback</h2><p class="muted small">Average overall rating: <strong>' + avg.toFixed(1) + ' / 5</strong> from ' + rows.length + ' reviews</p></div>' +
      '<button class="btn btn-small" id="exportFeedback">Export CSV</button></div>' +
      (rows.length ? rows.map(function (row) {
        return '<article class="card" style="margin-bottom:10px"><div class="card-header"><div><strong>' + '★'.repeat(row.rating_overall) + '</strong>' +
          '<div class="muted small">' + Q.esc(row.customer_name || 'Anonymous') + ' · ' + Q.esc(Q.formatDate(row.created_at, true)) + '</div></div>' +
          '<span class="muted small">Food ' + row.rating_food + ' · Service ' + row.rating_service + '</span></div>' +
          (row.comment ? '<p>' + Q.esc(row.comment) + '</p>' : '<p class="muted">No comment.</p>') +
          (row.order_id ? '<a class="small" href="index.html#' + Q.esc(state.cafe.slug) + '-feedback-' + Q.esc(row.order_id) + '">Order feedback link</a>' : '') + '</article>';
      }).join('') : '<div class="empty-state">No feedback yet.</div>');
    document.getElementById('exportFeedback').addEventListener('click', function () {
      const csv = [['Date', 'Food', 'Service', 'Overall', 'Name', 'Phone', 'Comment', 'Order']];
      rows.forEach(function (row) {
        csv.push([row.created_at, row.rating_food, row.rating_service, row.rating_overall, row.customer_name || '', row.customer_phone || '', row.comment || '', row.order_id || '']);
      });
      Q.csvDownload('feedback-' + state.cafe.slug + '.csv', csv);
    });
  }

  async function renderQr() {
    const { data, error } = await db.from('cafe_tables').select('id,number,name,qr_token').eq('cafe_id', state.cafe.id).order('number', { ascending: true });
    if (error) throw error;
    const tables = data || [];
    app.innerHTML = '<div class="card-header"><div><h2>QR codes</h2><p class="muted small">Print these and place them on tables. Keep table numbers the same so QR codes never need replacing.</p></div>' +
      '<div class="inline"><button class="btn btn-small" id="printQr">Print sheet</button>' +
      (canEditMenu() ? '<button class="btn btn-small btn-primary" id="addTable">Add table</button>' : '') + '</div></div>' +
      (tables.length ? '<div class="qr-grid">' + tables.map(function (table) {
        const url = Q.menuUrl(state.cafe.slug, table.number);
        return '<div class="qr-card" data-url="' + Q.esc(url) + '"><strong>Table ' + Q.esc(table.number) + '</strong>' +
          (table.name ? '<div class="muted small">' + Q.esc(table.name) + '</div>' : '') +
          '<img id="qr-' + Q.esc(table.id) + '" alt="QR for table ' + Q.esc(table.number) + '">' +
          '<div class="muted small" style="word-break:break-all">' + Q.esc(url) + '</div>' +
          '<div class="inline" style="justify-content:center"><button class="btn btn-small" data-copy="' + Q.esc(url) + '">Copy</button>' +
          '<button class="btn btn-small" data-download-qr="' + Q.esc(table.id) + '">PNG</button>' +
          (canEditMenu() ? '<button class="btn btn-small btn-danger" data-del-table="' + Q.esc(table.id) + '">Delete</button>' : '') + '</div></div>';
      }).join('') + '</div>' : '<div class="empty-state">No tables yet. Add a table to print QR codes.</div>');

    if (typeof QRCode === 'undefined') {
      Q.toast('QR library did not load. Check your internet connection.', 'error');
    } else {
      for (const table of tables) {
        const url = Q.menuUrl(state.cafe.slug, table.number);
        QRCode.toDataURL(url, {
          width: 512,
          margin: 1,
          color: { dark: state.cafe.brand_color || '#0f766e', light: '#ffffff' }
        }).then(function (dataUrl) {
          const img = document.getElementById('qr-' + table.id);
          if (img) {
            img.src = dataUrl;
            img.setAttribute('data-qr', dataUrl);
          }
        }).catch(function () { Q.toast('Could not generate QR for table ' + table.number + '.', 'error'); });
      }
    }

    document.getElementById('printQr').addEventListener('click', function () { window.print(); });
    app.querySelectorAll('[data-copy]').forEach(function (button) {
      button.addEventListener('click', async function () {
        try {
          await navigator.clipboard.writeText(button.getAttribute('data-copy'));
          Q.toast('Link copied.');
        } catch (_) { Q.toast('Copy failed. Select the link manually.', 'error'); }
      });
    });
    app.querySelectorAll('[data-download-qr]').forEach(function (button) {
      button.addEventListener('click', function () {
        const img = document.getElementById('qr-' + button.getAttribute('data-download-qr'));
        if (!img || !img.src) { Q.toast('QR is not ready yet.', 'error'); return; }
        const a = document.createElement('a');
        a.href = img.src;
        a.download = 'qr-table-' + img.id.replace('qr-', '') + '.png';
        a.click();
      });
    });
    app.querySelectorAll('[data-del-table]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Delete this table? Its old QR link will stop working.')) return;
        const { error: deleteError } = await db.from('cafe_tables').delete().eq('id', button.getAttribute('data-del-table'));
        if (deleteError) Q.toast(Q.friendlyError(deleteError), 'error');
        else { Q.toast('Table deleted.'); render(); }
      });
    });
    if (canEditMenu()) {
      document.getElementById('addTable').addEventListener('click', function () {
        openModal('Add table', [
          { name: 'number', label: 'Table number', type: 'number', min: 1, required: true },
          { name: 'name', label: 'Display name (optional)', help: 'Example: Window seat' }
        ], async function (values) {
          const { error: insertError } = await db.from('cafe_tables').insert({
            tenant_id: state.cafe.tenant_id, cafe_id: state.cafe.id,
            number: Number(values.number), name: values.name.trim() || null
          });
          if (insertError) throw insertError;
          Q.toast('Table added.'); render();
        });
      });
    }
  }

  const PROFILE_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  function withScheme(value, base) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (base) return base + raw.replace(/^[@/]+/, '');
    return 'https://' + raw.replace(/^\/+/, '');
  }

  function imageFieldHtml(id, label, currentUrl, help, editable) {
    const url = Q.safeUrl(currentUrl);
    return '<div class="field"><label>' + label + '</label><div class="image-field">' +
      (url ? '<img class="image-preview" data-photo src="' + Q.esc(url) + '" alt="">'
 : '<div class="muted small">No ' + Q.esc(label.toLowerCase()) + ' yet.</div>') +
      (editable
        ? '<input id="' + id + 'File" type="file" accept="image/jpeg,image/png,image/webp">' +
          '<input id="' + id + 'Url" type="url" placeholder="…or paste an image link" value="' + Q.esc(currentUrl || '') + '">' +
          '<div><button class="btn btn-small btn-danger" type="button" id="' + id + 'Remove">Remove ' + Q.esc(label.toLowerCase()) + '</button></div>'
        : '') +
      '</div><small>' + help + '</small></div>';
  }

  function hoursRowHtml(day, entry, editable) {
    const open = entry && entry.open ? entry.open : '09:00';
    const close = entry && entry.close ? entry.close : '21:00';
    const closed = !entry;
    return '<div class="hours-row">' +
      '<strong>' + day + '</strong>' +
      '<label class="hours-closed"><input type="checkbox" data-hours-closed' + (closed ? ' checked' : '') +
      (editable ? '' : ' disabled') + '> Closed</label>' +
      '<input type="time" data-hours-open value="' + Q.esc(open) + '"' + (editable && !closed ? '' : ' disabled') + ' aria-label="' + day + ' opening time">' +
      '<input type="time" data-hours-close value="' + Q.esc(close) + '"' + (editable && !closed ? '' : ' disabled') + ' aria-label="' + day + ' closing time">' +
      '</div>';
  }

  async function renderProfile() {
    const cafe = state.cafe;
    const editable = canEditMenu();
    const savedHours = Array.isArray(cafe.opening_hours) ? cafe.opening_hours : [];
    const byDay = {};
    savedHours.forEach(function (entry) {
      if (entry && entry.day) byDay[String(entry.day).toLowerCase()] = entry;
    });

    app.innerHTML = (editable ? '' : '<div class="notice">' + (supportMode() ? 'Read-only support view.' : 'Business profile is available to cafe owners only.') + '</div>') +
      '<div class="card"><div class="card-header"><h2>Business profile</h2><span class="muted small">Shown to customers on your menu</span></div>' +
      '<div class="grid two">' +
      '<div class="field"><label for="pfTagline">Tagline</label><input id="pfTagline" maxlength="120" value="' + Q.esc(cafe.tagline || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="Fresh bread, proper coffee, no fuss."><small>Short line under your cafe name. 120 characters.</small></div>' +
      '<div class="field"><label for="pfAddress">Address</label><input id="pfAddress" maxlength="220" value="' + Q.esc(cafe.address || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="Lakeside, Pokhara"></div>' +
      '<div class="field"><label for="pfPhone">Phone</label><input id="pfPhone" inputmode="numeric" value="' + Q.esc(cafe.phone || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="9779801234567"><small>Digits only, country code included.</small></div>' +
      '<div class="field"><label for="pfEmail">Email</label><input id="pfEmail" type="email" value="' + Q.esc(cafe.email || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="hello@example.com"></div>' +
      '<div class="field"><label for="pfWebsite">Website</label><input id="pfWebsite" type="url" value="' + Q.esc(cafe.website || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="https://"></div>' +
      '<div class="field"><label for="pfInstagram">Instagram</label><input id="pfInstagram" value="' + Q.esc(cafe.instagram || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="@yourcafe"><small>Paste a link, or just the handle.</small></div>' +
      '<div class="field"><label for="pfFacebook">Facebook</label><input id="pfFacebook" value="' + Q.esc(cafe.facebook || '') + '"' + (editable ? '' : ' disabled') + ' placeholder="yourcafe"><small>Paste a link, or just the page name.</small></div>' +
      '</div>' +
      '<div class="field"><label for="pfDescription">About your cafe</label><textarea id="pfDescription" rows="4" maxlength="1200"' + (editable ? '' : ' disabled') + ' placeholder="What you serve, who it is for, what makes the place worth stopping at.">' + Q.esc(cafe.description || '') + '</textarea><small>Up to 1200 characters. Customers see this on the menu page.</small></div>' +
      '<div class="grid two">' +
      imageFieldHtml('pfLogo', 'Logo', cafe.logo_url, 'Shown at the top of your menu.', editable) +
      imageFieldHtml('pfBanner', 'Banner', cafe.banner_url, 'Wide photo behind your menu header.', editable) +
      '</div></div>' +

      '<div class="card" style="margin-top:12px"><div class="card-header"><h2>Opening hours</h2><span class="muted small">Leave a day closed to hide it</span></div>' +
      PROFILE_DAYS.map(function (day) { return hoursRowHtml(day, byDay[day.toLowerCase()], editable); }).join('') +
      '</div>' +

      (editable ? '<div style="margin-top:12px"><button class="btn btn-primary" id="saveProfile" type="button">Save business profile</button></div>' : '');

    Q.watchImages(app);
    if (!editable) return;

    app.querySelectorAll('.hours-row').forEach(function (row) {
      const closed = row.querySelector('[data-hours-closed]');
      const open = row.querySelector('[data-hours-open]');
      const close = row.querySelector('[data-hours-close]');
      closed.addEventListener('change', function () {
        open.disabled = closed.checked;
        close.disabled = closed.checked;
      });
    });

    ['pfLogo', 'pfBanner'].forEach(function (id) {
      const file = document.getElementById(id + 'File');
      const url = document.getElementById(id + 'Url');
      file.addEventListener('change', function () {
        const chosen = file.files && file.files[0];
        if (chosen) url.value = '';
      });
      url.addEventListener('input', function () {
        if (url.value.trim()) file.value = '';
      });
      document.getElementById(id + 'Remove').addEventListener('click', async function () {
        const column = id === 'pfLogo' ? 'logo_url' : 'banner_url';
        const { error } = await db.from('cafes').update(column === 'logo_url' ? { logo_url: null } : { banner_url: null }).eq('id', state.cafe.id);
        if (error) Q.toast(Q.friendlyError(error), 'error');
        else { Q.toast((column === 'logo_url' ? 'Logo' : 'Banner') + ' removed.'); await loadCafes(); render(); }
      });
    });

    document.getElementById('saveProfile').addEventListener('click', async function () {
      const button = this;
      button.disabled = true;
      button.textContent = 'Saving…';
      try {
        const phone = String(document.getElementById('pfPhone').value || '').replace(/\D/g, '');
        if (phone && (phone.length < 6 || phone.length > 15)) throw new Error('Phone must be 6 to 15 digits.');
        const email = String(document.getElementById('pfEmail').value || '').trim();
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('That email address does not look right.');

        const patch = {
          tagline: String(document.getElementById('pfTagline').value || '').trim().slice(0, 120) || null,
          description: String(document.getElementById('pfDescription').value || '').trim().slice(0, 1200) || null,
          address: String(document.getElementById('pfAddress').value || '').trim().slice(0, 220) || null,
          phone: phone || null,
          email: email || null,
          website: withScheme(document.getElementById('pfWebsite').value),
          instagram: withScheme(document.getElementById('pfInstagram').value, 'https://www.instagram.com/'),
          facebook: withScheme(document.getElementById('pfFacebook').value, 'https://www.facebook.com/')
        };

        for (const column of ['website', 'instagram', 'facebook']) {
          if (patch[column] && !/^https?:\/\//i.test(patch[column])) throw new Error('Links must start with http:// or https://');
        }

        for (const id of ['pfLogo', 'pfBanner']) {
          const column = id === 'pfLogo' ? 'logo_url' : 'banner_url';
          const chosen = document.getElementById(id + 'File').files[0];
          const pasted = String(document.getElementById(id + 'Url').value || '').trim();
          if (chosen) {
            patch[column] = await uploadMenuImage(chosen);
          } else if (pasted && pasted !== (cafe[column] || '')) {
            if (!(await isImageUrl(pasted))) throw new Error('That ' + (column === 'logo_url' ? 'logo' : 'banner') + ' link does not load as an image.');
            patch[column] = pasted;
          } else {
            patch[column] = cafe[column] || null;
          }
        }

        const openingHours = [];
        app.querySelectorAll('.hours-row').forEach(function (row) {
          if (row.querySelector('[data-hours-closed]').checked) return;
          const day = row.querySelector('strong').textContent;
          const open = row.querySelector('[data-hours-open]').value;
          const close = row.querySelector('[data-hours-close]').value;
          if (open && close) openingHours.push({ day: day, open: open, close: close });
        });
        patch.opening_hours = openingHours;

        const { error } = await db.from('cafes').update(patch).eq('id', state.cafe.id);
        if (error) throw error;
        Q.toast('Business profile saved.');
        await loadCafes();
        render();
      } catch (error) {
        Q.toast(Q.friendlyError(error), 'error');
        button.disabled = false;
        button.textContent = 'Save business profile';
      }
    });
  }

  async function renderSettings() {
    const { data: sub } = await db.from('subscriptions').select('plan_name,status,paid_until,monthly_price').eq('cafe_id', state.cafe.id).maybeSingle();
    const editable = canEditMenu();
    app.innerHTML = (editable ? '' : '<div class="notice">' + (supportMode() ? 'Read-only support view.' : 'Settings are available to cafe owners only.') + '</div>') +
      '<div class="card"><div class="card-header"><h2>Cafe settings</h2><span class="muted small">Slug cannot be changed</span></div>' +
      '<div class="grid two">' +
      '<div class="field"><label>QR link slug</label><input value="' + Q.esc(state.cafe.slug) + '" disabled><small>This never changes so printed QR codes keep working.</small></div>' +
      '<div class="field"><label>Cafe name</label><input id="setName" value="' + Q.esc(state.cafe.name) + '"' + (editable ? '' : ' disabled') + '></div>' +
      '<div class="field"><label>WhatsApp number</label><input id="setWhatsapp" value="' + Q.esc(state.cafe.whatsapp) + '"' + (editable ? '' : ' disabled') + '><small>Country code + number, digits only. Example: 9779801234567</small></div>' +
      '<div class="field"><label>Brand color</label><input id="setColor" type="color" value="' + Q.esc(state.cafe.brand_color) + '"' + (editable ? '' : ' disabled') + '></div>' +
      '<div class="field"><label>Currency</label><input id="setCurrency" value="' + Q.esc(state.cafe.currency) + '"' + (editable ? '' : ' disabled') + '></div>' +
      '<div class="field"><label>Menu language</label><select id="setLanguage"' + (editable ? '' : ' disabled') + '>' +
      '<option value="en"' + (state.cafe.language === 'en' ? ' selected' : '') + '>English first</option>' +
      '<option value="ne"' + (state.cafe.language === 'ne' ? ' selected' : '') + '>Nepali first</option></select></div>' +
      '</div>' +
      (editable ? '<button class="btn btn-primary" id="saveSettings" type="button">Save settings</button>' : '') +
      '<p class="muted small" style="margin-top:10px">Logo, banner, hours, address and contact details live under <a href="#profile">Business profile</a>.</p></div>' +
      '<div class="card" style="margin-top:12px"><div class="card-header"><h2>Plan</h2></div>' +
      '<p>' + (sub ? '<strong>' + Q.esc(sub.plan_name) + '</strong> · ' + Q.esc(sub.status) + ' · paid until ' + Q.esc(sub.paid_until || '—') + ' · ' + Q.money(sub.monthly_price, state.cafe.currency) + '/month' : 'No plan assigned yet.') + '</p>' +
      '<p class="muted small">Ask the platform owner to change your plan, paid date, or cafe status.</p></div>';

    if (!editable) return;
    document.getElementById('saveSettings').addEventListener('click', async function () {
      const { error: updateError } = await db.from('cafes').update({
        name: document.getElementById('setName').value.trim(),
        whatsapp: document.getElementById('setWhatsapp').value.replace(/\D/g, ''),
        brand_color: document.getElementById('setColor').value,
        currency: document.getElementById('setCurrency').value.trim().slice(0, 8),
        language: document.getElementById('setLanguage').value
      }).eq('id', state.cafe.id);
      if (updateError) Q.toast(Q.friendlyError(updateError), 'error');
      else {
        Q.toast('Settings saved.');
        await loadCafes();
        render();
      }
    });

    const { data: templates, error: templateError } = await db.from('menu_templates')
      .select('id,name,description,tenant_id');
    if (!templateError) {
      const usable = (templates || []).filter(function (template) { return !template.tenant_id || template.tenant_id === state.cafe.tenant_id; });
      if (usable.length) {
        app.insertAdjacentHTML('beforeend', '<div class="card" style="margin-top:12px"><div class="card-header"><h2>Menu templates</h2></div>' +
          '<div class="inline"><select id="templateSelect">' + usable.map(function (template) {
            return '<option value="' + Q.esc(template.id) + '">' + Q.esc(template.name) + '</option>';
          }).join('') + '</select><button class="btn btn-small btn-danger" id="applyTemplate">Replace menu with template</button></div>' +
          '<p class="muted small">This deletes the current menu for this cafe and creates the template items. Existing orders are not affected.</p></div>');
        document.getElementById('applyTemplate').addEventListener('click', async function () {
          if (!confirm('Replace the current menu with this template? This deletes every item in this menu, including any photos you have uploaded.')) return;
          const { error: rpcError } = await db.rpc('apply_template', {
            p_cafe_id: state.cafe.id,
            p_template_id: document.getElementById('templateSelect').value
          });
          if (rpcError) Q.toast(Q.friendlyError(rpcError), 'error');
          else { Q.toast('Template applied.'); render(); }
        });
      }
    }

    const others = state.cafes.filter(function (cafe) { return cafe.id !== state.cafe.id; });
    if (others.length) {
      app.insertAdjacentHTML('beforeend', '<div class="card" style="margin-top:12px"><div class="card-header"><h2>Clone from branch</h2></div>' +
        '<div class="inline"><select id="cloneSource">' + others.map(function (cafe) {
          return '<option value="' + Q.esc(cafe.id) + '">' + Q.esc(cafe.name) + '</option>';
        }).join('') + '</select><button class="btn btn-small btn-danger" id="cloneMenu">Replace menu with this branch</button></div>' +
        '<p class="muted small">This replaces the current cafe menu with a copy of the selected branch.</p></div>');
      document.getElementById('cloneMenu').addEventListener('click', async function () {
        if (!confirm('Replace this cafe menu with the selected branch?')) return;
        const { error: rpcError } = await db.rpc('clone_menu', {
          p_source_cafe_id: document.getElementById('cloneSource').value,
          p_target_cafe_id: state.cafe.id
        });
        if (rpcError) Q.toast(Q.friendlyError(rpcError), 'error');
        else { Q.toast('Menu cloned.'); render(); }
      });
    }
  }

  async function renderStaff() {
    if (!canManageStaff()) {
      app.innerHTML = '<div class="empty-state">' + (supportMode() ? 'Use the admin dashboard to manage staff.' : 'Staff management is available to cafe owners only.') + '</div>';
      return;
    }
    const { data, error } = await db.from('profiles')
      .select('id,email,full_name,role,created_at')
      .eq('tenant_id', state.cafe.tenant_id)
      .order('created_at', { ascending: true });
    if (error) throw error;
    app.innerHTML = '<div class="card-header"><div><h2>Staff accounts</h2><p class="muted small">Staff can see orders and update order status only.</p></div>' +
      '<button class="btn btn-small btn-primary" id="addStaff">Add staff</button></div>' +
      '<div class="card">' + (data || []).map(function (profile) {
        return '<div class="list-row"><div><strong>' + Q.esc(profile.full_name || profile.email || profile.id) + '</strong>' +
          '<div class="muted small">' + Q.esc(profile.email || '') + ' · ' + Q.esc(profile.role) + '</div></div>' +
          '<span class="muted small">' + Q.esc(Q.formatDate(profile.created_at)) + '</span></div>';
      }).join('') + '</div>' +
      '<p class="muted small">To remove a staff member, ask the platform owner. Staff log in at <a href="login.html">login.html</a>.</p>';

    document.getElementById('addStaff').addEventListener('click', function () {
      const tempPassword = 'Temp-' + Q.uid().replace(/-/g, '').slice(0, 12) + 'aA!';
      openModal('Add staff account', [
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'full_name', label: 'Full name', required: true },
        { name: 'password', label: 'Temporary password', value: tempPassword, help: 'Share this once, then ask them to change it after login.' }
      ], async function (values) {
        const { data: adminData } = await db.auth.getSession();
        const adminSession = adminData && adminData.session;
        const { data: signup, error: signupError } = await db.auth.signUp({
          email: values.email.trim(),
          password: values.password,
          options: { data: { full_name: values.full_name.trim() } }
        });
        if (signupError) throw signupError;
        if (adminSession) {
          await db.auth.signOut();
          await db.auth.setSession({ access_token: adminSession.access_token, refresh_token: adminSession.refresh_token });
        }
        if (!signup || !signup.user) throw new Error('Staff account created. Ask them to sign in once, then add them again.');
        const { error: assignError } = await db.rpc('assign_staff', {
          p_user_id: signup.user.id,
          p_tenant_id: state.cafe.tenant_id,
          p_role: 'staff'
        });
        if (assignError) throw assignError;
        Q.toast('Staff account added. Temporary password: ' + values.password);
        render();
      });
    });
  }

  init();
})();
