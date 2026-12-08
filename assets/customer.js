(function () {
  const Q = window.QRMENU;
  const db = Q.db;
  const app = document.getElementById('app');
  const cartRoot = document.getElementById('cart-root');

  const state = {
    cafe: null,
    tables: [],
    table: null,
    categories: [],
    cart: [],
    orderType: 'dine_in',
    cartOpen: false
  };

  function plainMoney(value, currency) {
    const n = Number(value || 0);
    return (currency || 'Rs') + ' ' + (Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2));
  }

  function displayName(item) {
    const ne = String(item.name_ne || '').trim();
    const en = String(item.name_en || '');
    if (state.cafe && state.cafe.language === 'ne' && ne) return { main: ne, sub: en };
    return { main: en, sub: ne && ne !== en ? ne : '' };
  }

  function pausedHtml(cafe) {
    return '<div class="customer-header" style="background:' + Q.esc(cafe.brand_color || '#0f766e') + '">' +
      '<div class="brand-row"><img class="brand-logo" src="assets/logo-dark-128.png" alt="" width="34" height="34"><div><h1>' + Q.esc(cafe.name) + '</h1><p>Menu</p></div></div></div>' +
      '<div class="card"><h2>This menu is temporarily unavailable</h2>' +
      '<p>The cafe has paused its menu right now. Please try again in a little while.</p>' +
      '<a class="btn" href="index.html#">Back</a></div>';
  }

  function headerHtml() {
    const cafe = state.cafe;
    const logo = Q.safeUrl(cafe.logo_url);
    const banner = Q.safeUrl(cafe.banner_url);
    const tagline = String(cafe.tagline || '').trim();
    const subtitle = tagline || (cafe.currency || 'Rs') + ' · Scan. Order. Enjoy.';
    let options = '<option value="">Takeaway / no table</option>';
    state.tables.forEach(function (table) {
      options += '<option value="' + Q.esc(table.id) + '"' + (state.table && state.table.id === table.id ? ' selected' : '') + '>Table ' + Q.esc(table.number) + (table.name && table.name !== 'Table ' + table.number ? ' — ' + Q.esc(table.name) : '') + '</option>';
    });
    return '<div class="customer-header' + (banner ? ' has-banner' : '') + '" style="background:' + Q.esc(cafe.brand_color || '#0f766e') + '">' +
      (banner ? '<img class="header-banner" data-photo src="' + Q.esc(banner) + '" alt="">' : '') +
      '<div class="header-inner">' +
      '<div class="brand-row">' +
      (logo ? '<img data-photo src="' + Q.esc(logo) + '" alt="' + Q.esc(cafe.name) + ' logo">' : '<img class="brand-logo" src="assets/logo-dark-128.png" alt="" width="34" height="34">') +
      '<div style="flex:1"><h1>' + Q.esc(cafe.name) + '</h1><p>' + Q.esc(subtitle) + '</p></div></div>' +
      '<div class="field" style="margin:12px 0 0"><label for="tableSelect">Your table</label>' +
      '<select id="tableSelect">' + options + '</select></div></div></div>';
  }

  function infoHtml() {
    const cafe = state.cafe;
    const description = String(cafe.description || '').trim();
    const address = String(cafe.address || '').trim();
    const phone = String(cafe.phone || '').replace(/\D/g, '');
    const email = String(cafe.email || '').trim();
    const website = Q.safeUrl(cafe.website);
    const instagram = Q.safeUrl(cafe.instagram);
    const facebook = Q.safeUrl(cafe.facebook);
    const hours = Array.isArray(cafe.opening_hours) ? cafe.opening_hours : [];

    if (!description && !address && !phone && !email && !website && !instagram && !facebook && !hours.length) return '';

    let rows = '';
    if (address) rows += '<div class="info-row"><span>Address</span><span>' + Q.esc(address) + '</span></div>';
    if (hours.length) {
      rows += '<div class="info-row"><span>Hours</span><span>' + hours.map(function (entry) {
        return Q.esc(entry.day || '') + ' ' + Q.esc(entry.open || '') + '–' + Q.esc(entry.close || '');
      }).join('<br>') + '</span></div>';
    }
    if (phone) rows += '<div class="info-row"><span>Phone</span><a href="tel:' + Q.esc(phone) + '">' + Q.esc(phone) + '</a></div>';
    if (email) rows += '<div class="info-row"><span>Email</span><a href="mailto:' + Q.esc(email) + '">' + Q.esc(email) + '</a></div>';
    if (website) rows += '<div class="info-row"><span>Website</span><a href="' + Q.esc(website) + '" target="_blank" rel="noopener noreferrer">' + Q.esc(website.replace(/^https?:\/\//, '')) + '</a></div>';

    let socials = '';
    if (instagram) socials += '<a class="info-social" href="' + Q.esc(instagram) + '" target="_blank" rel="noopener noreferrer">Instagram</a>';
    if (facebook) socials += '<a class="info-social" href="' + Q.esc(facebook) + '" target="_blank" rel="noopener noreferrer">Facebook</a>';

    return '<details class="cafe-info">' +
      '<summary>About ' + Q.esc(cafe.name) + '</summary>' +
      '<div class="cafe-info-body">' +
      (description ? '<p>' + Q.esc(description) + '</p>' : '') +
      (rows ? '<div class="info-rows">' + rows + '</div>' : '') +
      (socials ? '<div class="info-socials">' + socials + '</div>' : '') +
      '</div></details>';
  }

  function optionsHtml(item) {
    const options = (item.item_options || []).filter(function (option) { return option.active !== false; });
    if (!options.length) return '';
    const groups = {};
    options.forEach(function (option) {
      const key = option.kind + '|' + (option.group_name || (option.kind === 'size' ? 'Size' : 'Extras'));
      if (!groups[key]) groups[key] = { kind: option.kind, name: option.group_name || (option.kind === 'size' ? 'Size' : 'Extras'), items: [] };
      groups[key].items.push(option);
    });
    return '<div class="option-groups">' + Object.keys(groups).map(function (key, index) {
      const group = groups[key];
      const inputName = 'opt-' + item.id + '-' + index;
      return '<div class="option-group"><span class="option-label">' + Q.esc(group.name) + '</span>' +
        group.items.map(function (option, optionIndex) {
          const label = displayName({ name_en: option.name_en, name_ne: option.name_ne });
          const extra = Number(option.price_extra || 0);
          const extraText = extra > 0 ? ' +' + plainMoney(extra, state.cafe.currency) : '';
          const checked = group.kind === 'size' && optionIndex === 0 ? ' checked' : '';
          return '<label class="option-pill"><input type="' + (group.kind === 'size' ? 'radio' : 'checkbox') +
            '" name="' + Q.esc(inputName) + '" data-item="' + Q.esc(item.id) + '" data-name="' + Q.esc(label.main) +
            '" data-extra="' + extra + '"' + checked + '> ' + Q.esc(label.main) + Q.esc(extraText) + '</label>';
        }).join('') + '</div>';
    }).join('') + '</div>';
  }

  function itemCardHtml(item) {
    const name = displayName(item);
    const photo = Q.safeUrl(item.photo_url);
    const available = item.available !== false;
    return '<article class="item-card' + (available ? '' : ' unavailable') + '" data-card="' + Q.esc(item.id) + '">' +
      '<div><div class="item-name">' + Q.esc(name.main) + '</div>' +
      (name.sub ? '<div class="muted small">' + Q.esc(name.sub) + '</div>' : '') +
      (item.description_en ? '<div class="item-desc">' + Q.esc(item.description_en) + '</div>' : '') +
      (item.description_ne && item.description_ne !== item.description_en ? '<div class="item-desc">' + Q.esc(item.description_ne) + '</div>' : '') +
      '</div>' +
      '<div class="item-price">' + Q.money(item.price, state.cafe.currency) + '</div>' +
      (photo ? '<img class="item-photo" data-photo src="' + Q.esc(photo) + '" alt="">' : '') +
      optionsHtml(item) +
      '<div class="full"><button class="btn btn-primary btn-small" data-add="' + Q.esc(item.id) + '"' + (available ? '' : ' disabled') + '>' +
      (available ? 'Add to order' : 'Sold out') + '</button></div></article>';
  }

  function renderMenu() {
    const cafe = state.cafe;
    let html = headerHtml() + infoHtml();
    if (!state.table) {
      html += '<div class="notice">No table selected. You can still order takeaway.</div>';
    }
    if (!state.categories.length) {
      html += '<div class="empty-state">No menu items are available right now.</div>';
    }
    state.categories.forEach(function (category) {
      const name = displayName({ name_en: category.name_en, name_ne: category.name_ne });
      html += '<section class="category-title"><h2>' + Q.esc(name.main) + '</h2>' +
        (name.sub ? '<span class="muted small">' + Q.esc(name.sub) + '</span>' : '') + '</section>';
      (category.items || []).forEach(function (item) { html += itemCardHtml(item); });
    });
    html += '<p class="muted small" style="text-align:center;margin-top:24px">Powered by QR Mantraa · ' + Q.esc(cafe.name) + '</p>';
    app.innerHTML = html;
    Q.watchImages(app);
    renderCartBar();
    renderCartPanel();
  }

  function cartTotal() {
    return state.cart.reduce(function (sum, line) { return sum + line.price * line.qty; }, 0);
  }

  function renderCartBar() {
    const count = state.cart.reduce(function (sum, line) { return sum + line.qty; }, 0);
    const old = document.getElementById('cartBar');
    if (old) old.remove();
    if (!count) return;
    const bar = document.createElement('div');
    bar.id = 'cartBar';
    bar.className = 'cart-bar no-print';
    bar.innerHTML = '<div class="cart-summary">' + count + ' item' + (count === 1 ? '' : 's') + ' · ' +
      Q.money(cartTotal(), state.cafe.currency) + '</div>' +
      '<button class="btn btn-primary" id="openCartBtn" type="button">View order</button>';
    document.body.appendChild(bar);
    document.getElementById('openCartBtn').addEventListener('click', function () {
      state.cartOpen = true;
      renderCartPanel();
    });
  }

  function renderCartPanel() {
    if (!state.cartOpen) {
      cartRoot.innerHTML = '';
      return;
    }
    let html = '<div class="cart-panel" id="cartPanel"><div class="cart-sheet">' +
      '<div class="card-header"><h2>Your order</h2><button class="btn btn-small" id="closeCartBtn" type="button">Close</button></div>' +
      '<div class="segmented" style="margin-bottom:12px">' +
      '<button type="button" data-type="dine_in" class="' + (state.orderType === 'dine_in' ? 'active' : '') + '"' + (state.table ? '' : ' disabled') + '>Dine in</button>' +
      '<button type="button" data-type="takeaway" class="' + (state.orderType === 'takeaway' ? 'active' : '') + '">Takeaway</button>' +
      '</div><div id="cartLines">';
    if (!state.cart.length) {
      html += '<div class="empty-state">Your cart is empty.</div>';
    }
    state.cart.forEach(function (line, index) {
      const optionsText = line.options.length ? line.options.map(function (o) { return o.name; }).join(', ') : '';
      html += '<div class="cart-item"><div class="cart-item-top"><div><strong>' + Q.esc(line.name) + '</strong>' +
        (optionsText ? '<div class="muted small">' + Q.esc(optionsText) + '</div>' : '') +
        '</div><strong>' + Q.money(line.price * line.qty, state.cafe.currency) + '</strong></div>' +
        '<div class="inline" style="margin-top:8px"><div class="qty">' +
        '<button type="button" data-qty="minus" data-index="' + index + '">−</button><span>' + line.qty + '</span>' +
        '<button type="button" data-qty="plus" data-index="' + index + '">+</button></div>' +
        '<button class="btn btn-small btn-danger" type="button" data-remove="' + index + '">Remove</button></div>' +
        '<div class="field" style="margin-top:8px"><input data-note="' + index + '" maxlength="300" placeholder="Note for this item" value="' + Q.esc(line.note || '') + '"></div>' +
        '</div>';
    });
    html += '</div><div style="margin-top:auto;padding-top:14px">' +
      '<div class="card-header"><span>Subtotal</span><strong>' + Q.money(cartTotal(), state.cafe.currency) + '</strong></div>' +
      '<button class="btn btn-primary btn-block" id="checkoutBtn" type="button"' + (state.cart.length ? '' : ' disabled') + '>Send order on WhatsApp</button>' +
      '<p class="muted small" style="margin-top:8px">We save your order first. If saving fails, the WhatsApp message still opens and we retry quietly.</p>' +
      '</div></div></div>';
    cartRoot.innerHTML = html;

    document.getElementById('closeCartBtn').addEventListener('click', function () {
      state.cartOpen = false;
      renderCartPanel();
    });
    cartRoot.querySelectorAll('[data-type]').forEach(function (button) {
      button.addEventListener('click', function () {
        state.orderType = button.getAttribute('data-type');
        renderCartPanel();
      });
    });
    cartRoot.querySelectorAll('[data-qty]').forEach(function (button) {
      button.addEventListener('click', function () {
        const index = Number(button.getAttribute('data-index'));
        if (button.getAttribute('data-qty') === 'plus') state.cart[index].qty = Math.min(99, state.cart[index].qty + 1);
        else state.cart[index].qty = Math.max(1, state.cart[index].qty - 1);
        renderCartPanel();
        renderCartBar();
      });
    });
    cartRoot.querySelectorAll('[data-remove]').forEach(function (button) {
      button.addEventListener('click', function () {
        state.cart.splice(Number(button.getAttribute('data-remove')), 1);
        renderCartPanel();
        renderCartBar();
      });
    });
    cartRoot.querySelectorAll('[data-note]').forEach(function (input) {
      input.addEventListener('input', function () {
        state.cart[Number(input.getAttribute('data-note'))].note = input.value.slice(0, 300);
      });
    });
    const checkout = document.getElementById('checkoutBtn');
    if (checkout) checkout.addEventListener('click', checkoutOrder);
  }

  function addToCart(itemId, card) {
    const item = findItem(itemId);
    if (!item || item.available === false) return;
    const options = [];
    card.querySelectorAll('input[type="radio"]:checked, input[type="checkbox"]:checked').forEach(function (input) {
      options.push({
        id: input.getAttribute('data-item'),
        name: input.getAttribute('data-name'),
        extra: Number(input.getAttribute('data-extra') || 0)
      });
    });
    const optionKey = options.map(function (o) { return o.id + ':' + o.extra; }).sort().join('|');
    const price = Number(item.price) + options.reduce(function (sum, o) { return sum + o.extra; }, 0);
    const key = itemId + '|' + optionKey;
    const existing = state.cart.find(function (line) { return line.key === key; });
    if (existing) existing.qty = Math.min(99, existing.qty + 1);
    else state.cart.push({
      key: key,
      item_id: itemId,
      name: displayName(item).main,
      name_ne: item.name_ne || '',
      price: price,
      qty: 1,
      options: options,
      note: ''
    });
    state.cartOpen = true;
    renderCartPanel();
    renderCartBar();
  }

  function findItem(id) {
    for (const category of state.categories) {
      const found = (category.items || []).find(function (item) { return item.id === id; });
      if (found) return found;
    }
    return null;
  }

  function draftOptions(item) {
    if (Array.isArray(item.options)) return item.options;
    try {
      const parsed = JSON.parse(item.options_json || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function orderMessage(payload) {
    const order = payload.order;
    const cafe = state.cafe;
    const table = state.table;
    const lines = ['*' + cafe.name + '*', 'Order #' + order.id.slice(0, 8).toUpperCase()];
    lines.push(table ? 'Table: ' + table.number + (table.name && table.name !== 'Table ' + table.number ? ' — ' + table.name : '') : 'Order type: Takeaway');
    lines.push('');
    payload.items.forEach(function (item) {
      const optionsList = draftOptions(item);
      const options = optionsList.length ? ' [' + optionsList.map(function (o) { return o.name; }).join(', ') + ']' : '';
      lines.push(item.qty + ' x ' + item.name + options + ' — ' + plainMoney(item.line_total, order.currency));
      if (item.note) lines.push('   Note: ' + item.note);
    });
    if (order.note) lines.push('', 'Note: ' + order.note);
    lines.push('', '*Total: ' + plainMoney(order.total_amount, order.currency) + '*', 'Please confirm this order. Thank you!');
    return lines.join('\n');
  }

  function makePayload() {
    const orderId = Q.uid();
    const combinedNotes = state.cart.map(function (line) { return line.note ? line.name + ': ' + line.note : ''; }).filter(Boolean).join(' | ').slice(0, 500);
    const order = {
      id: orderId,
      cafe_id: state.cafe.id,
      table_id: state.orderType === 'dine_in' && state.table ? state.table.id : null,
      order_type: state.orderType,
      note: combinedNotes,
      total_amount: cartTotal(),
      currency: state.cafe.currency || 'Rs',
      customer_token: 'cus-' + Q.uid().replace(/-/g, '').slice(0, 20),
      device_token: Q.getOrCreateDeviceToken()
    };
    const items = state.cart.map(function (line) {
      return {
        id: Q.uid(),
        order_id: orderId,
        item_id: line.item_id,
        name: line.name,
        name_ne: line.name_ne || null,
        price: line.price,
        quantity: line.qty,
        options_json: JSON.stringify(line.options),
        note: line.note || '',
        line_total: line.price * line.qty
      };
    });
    return { order: order, items: items };
  }

  function isDuplicate(error) {
    return Boolean(error) && (error.code === '23505' || /duplicate|unique/i.test(error.message || ''));
  }

  async function saveOrder(payload) {
    const orderResult = await db.from('orders').insert(payload.order);
    if (orderResult.error && !isDuplicate(orderResult.error)) throw orderResult.error;
    const itemResult = await db.from('order_items').insert(payload.items);
    if (itemResult.error && !isDuplicate(itemResult.error)) throw itemResult.error;
  }

  function queuePayload(payload) {
    let queued = [];
    try { queued = JSON.parse(localStorage.getItem('qrmenu_pending_orders') || '[]'); } catch (_) {}
    if (!queued.some(function (item) { return item.order.id === payload.order.id; })) queued.push(payload);
    try { localStorage.setItem('qrmenu_pending_orders', JSON.stringify(queued.slice(-30))); } catch (_) {}
  }

  async function flushPendingOrders() {
    if (!navigator.onLine) return;
    let queued = [];
    try { queued = JSON.parse(localStorage.getItem('qrmenu_pending_orders') || '[]'); } catch (_) {}
    if (!queued.length) return;
    const remaining = [];
    for (const payload of queued) {
      try {
        await saveOrder(payload);
      } catch (_) {
        remaining.push(payload);
      }
    }
    try { localStorage.setItem('qrmenu_pending_orders', JSON.stringify(remaining)); } catch (_) {}
  }

  function thankyouHtml(payload, saved, waUrl) {
    const id = payload.order.id;
    const feedback = Q.feedbackUrl(state.cafe.slug, id);
    return '<div class="customer-header" style="background:' + Q.esc(state.cafe.brand_color || '#0f766e') + '">' +
      '<div class="brand-row"><div class="brand-logo">✓</div><div><h1>' + Q.esc(state.cafe.name) + '</h1><p>Order sent</p></div></div></div>' +
      '<div class="card"><h2>Thank you!</h2>' +
      '<p>Your order number is <strong>#' + Q.esc(id.slice(0, 8).toUpperCase()) + '</strong> and the total is <strong>' +
      Q.money(payload.order.total_amount, payload.order.currency) + '</strong>.</p>' +
      (saved ? '<p class="success small">Your order was saved successfully.</p>' : '<p class="danger small">Your order could not be saved yet. It is saved on this device and will retry automatically.</p>') +
      '<div class="inline" style="margin-top:14px"><a class="btn btn-primary" href="' + Q.esc(waUrl) + '" target="_blank" rel="noopener">Open WhatsApp again</a>' +
      '<a class="btn" href="' + Q.esc(feedback) + '">Give feedback</a></div>' +
      '<div style="margin-top:14px"><a class="btn btn-small" href="index.html#' + Q.esc(state.cafe.slug) + (state.table ? '-table-' + state.table.number : '') + '">Order something else</a></div></div>';
  }

  async function checkoutOrder() {
    if (!state.cart.length) return;
    const button = document.getElementById('checkoutBtn');
    if (button) {
      button.disabled = true;
      button.textContent = 'Saving order…';
    }
    const payload = makePayload();
    const waUrl = 'https://wa.me/' + encodeURIComponent(state.cafe.whatsapp) + '?text=' + encodeURIComponent(orderMessage(payload));
    let saved = true;
    try {
      await Q.withTimeout(saveOrder(payload), 8000);
    } catch (_) {
      saved = false;
      queuePayload(payload);
    }
    state.cart = [];
    state.cartOpen = false;
    renderCartPanel();
    renderCartBar();
    app.innerHTML = thankyouHtml(payload, saved, waUrl);
    window.open(waUrl, '_blank', 'noopener');
    if (!saved) flushPendingOrders();
  }

  async function loadMenu(slug) {
    const { data: cafeRows, error: cafeError } = await db.rpc('cafe_public_status', { p_slug: slug });
    if (cafeError) throw cafeError;
    const cafe = cafeRows && cafeRows[0];
    if (!cafe) return { cafe: null };

    const tablesResult = await db.from('cafe_tables').select('id,number,name').eq('cafe_id', cafe.id).order('number', { ascending: true });
    if (tablesResult.error) throw tablesResult.error;

    const menuResult = await db.from('categories')
      .select('id,name_en,name_ne,sort_order,items(id,name_en,name_ne,description_en,description_ne,price,photo_url,available,sort_order,item_options(id,kind,group_name,name_en,name_ne,price_extra,sort_order,active))')
      .eq('cafe_id', cafe.id)
      .eq('active', true);
    if (menuResult.error) throw menuResult.error;

    const categories = (menuResult.data || []).map(function (category) {
      return Object.assign({}, category, {
        items: (category.items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); })
      });
    }).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });

    return { cafe: cafe, tables: tablesResult.data || [], categories: categories };
  }

  async function init() {
    if (!Q.checkConfig()) return;
    const route = Q.parseCustomerRoute();
    if (route.type === 'feedback') {
      QFeedback.init({ slug: route.slug, orderId: route.orderId || '' });
      return;
    }
    if (route.type === 'none' || route.type === 'invalid') {
      app.innerHTML = '<div class="center-card"><h1>QR Mantraa</h1><p>Open the QR code on your table to see the menu.</p>' +
        '<p class="muted small">Cafe owners can <a href="login.html">log in here</a>. New to QR Mantraa? <a href="landing.html">See how it works</a>.</p></div>';
      return;
    }

    const slug = route.slug;
    const cacheKey = 'qrmenu_cache_v2_' + slug;
    try { localStorage.removeItem('qrmenu_cache_' + slug); } catch (_) {}
    app.innerHTML = Q.loading('Loading menu…');
    flushPendingOrders();

    let data;
    try {
      data = await loadMenu(slug);
      try { localStorage.setItem(cacheKey, JSON.stringify(data)); } catch (_) {}
    } catch (error) {
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(cacheKey) || 'null'); } catch (_) {}
      if (!cached) {
        app.innerHTML = '<div class="empty-state error">' + Q.esc(Q.friendlyError(error)) + '</div>';
        return;
      }
      data = cached;
      Q.toast('Showing saved menu. Reconnect when you can.', 'error');
    }

    if (!data.cafe) {
      app.innerHTML = '<div class="empty-state error">Cafe not found. Check the QR code and try again.</div>';
      return;
    }
    if (data.cafe.status !== 'active') {
      app.innerHTML = pausedHtml(data.cafe);
      return;
    }

    state.cafe = data.cafe;
    state.tables = data.tables || [];
    state.categories = data.categories || [];
    state.table = route.table ? state.tables.find(function (table) { return table.number === route.table; }) || null : null;
    state.orderType = state.table ? 'dine_in' : 'takeaway';
    renderMenu();
  }

  app.addEventListener('click', function (event) {
    const add = event.target.closest('[data-add]');
    if (add) {
      addToCart(add.getAttribute('data-add'), add.closest('[data-card]'));
      return;
    }
  });

  app.addEventListener('change', function (event) {
    if (event.target.id !== 'tableSelect') return;
    const id = event.target.value;
    state.table = id ? state.tables.find(function (table) { return table.id === id; }) || null : null;
    state.orderType = state.table ? 'dine_in' : 'takeaway';
    if (state.cafe) {
      const hash = state.table ? state.cafe.slug + '-table-' + state.table.number : state.cafe.slug;
      history.replaceState(null, '', '#' + hash);
    }
  });

  window.addEventListener('online', flushPendingOrders);
  window.addEventListener('hashchange', function () {
    init();
  });

  init();
})();
