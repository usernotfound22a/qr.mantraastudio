(function () {
  const Q = window.QRMENU;
  const db = Q.db;
  const ratings = { food: 0, service: 0, overall: 0 };
  let bound = false;

  function starHtml(group, value) {
    let html = '';
    for (let i = 1; i <= 5; i++) {
      html += '<span class="star ' + (i <= value ? 'on' : '') + '" data-group="' + group + '" data-value="' + i + '" aria-label="' + i + ' stars">★</span>';
    }
    return html;
  }

  function pausedHtml(cafe) {
    return '<div class="customer-header" style="background:' + Q.esc(cafe.brand_color || '#0f766e') + '">' +
      '<div class="brand-row"><img class="brand-logo" src="assets/logo-dark-128.png" alt="" width="34" height="34"><div><h1>' + Q.esc(cafe.name) + '</h1><p>Feedback</p></div></div></div>' +
      '<div class="card"><h2>Thank you for your interest</h2><p>This menu is temporarily unavailable. Please try again later.</p>' +
      '<a class="btn" href="index.html#">Back to menu list</a></div>';
  }

  function formHtml(cafe, orderId) {
    const logo = Q.safeUrl(cafe.logo_url);
    return '<div class="customer-header" style="background:' + Q.esc(cafe.brand_color || '#0f766e') + '">' +
      '<div class="brand-row">' +
      (logo ? '<img data-photo src="' + Q.esc(logo) + '" alt="">' : '<img class="brand-logo" src="assets/logo-dark-128.png" alt="" width="34" height="34">') +
      '<div><h1>' + Q.esc(cafe.name) + '</h1><p>Share your feedback' + (orderId ? ' for this order' : '') + '</p></div></div></div>' +
      '<div class="card"><form id="feedbackForm">' +
      '<div class="field"><label>Food rating</label><div class="stars" id="stars-food">' + starHtml('food', 0) + '</div></div>' +
      '<div class="field"><label>Service rating</label><div class="stars" id="stars-service">' + starHtml('service', 0) + '</div></div>' +
      '<div class="field"><label>Overall rating</label><div class="stars" id="stars-overall">' + starHtml('overall', 0) + '</div></div>' +
      '<div class="field"><label for="comment">Comment (optional)</label><textarea id="comment" maxlength="500" placeholder="What did you like? What can we improve?"></textarea><small id="commentCount">0 / 500</small></div>' +
      '<div class="grid two">' +
      '<div class="field"><label for="customerName">Name (optional)</label><input id="customerName" maxlength="80" autocomplete="name"></div>' +
      '<div class="field"><label for="customerPhone">Phone (optional)</label><input id="customerPhone" maxlength="20" inputmode="tel" autocomplete="tel"></div>' +
      '</div>' +
      '<button class="btn btn-primary btn-block" id="feedbackSubmit" type="submit">Send feedback</button>' +
      '<p class="muted small" style="margin-top:10px">One feedback per order per device. Please keep comments respectful.</p>' +
      '</form></div>';
  }

  function thankYouHtml(cafe) {
    return '<div class="customer-header" style="background:' + Q.esc(cafe.brand_color || '#0f766e') + '">' +
      '<div class="brand-row"><div class="brand-logo">✓</div><div><h1>' + Q.esc(cafe.name) + '</h1><p>Thank you</p></div></div></div>' +
      '<div class="card"><h2>Feedback received</h2><p>Thank you for helping ' + Q.esc(cafe.name) + ' improve.</p>' +
      '<a class="btn btn-primary" href="index.html#' + Q.esc(cafe.slug) + '">Back to menu</a></div>';
  }

  async function loadCafe(slug) {
    const { data, error } = await db.rpc('cafe_public_status', { p_slug: slug });
    if (error) throw error;
    return data && data[0] ? data[0] : null;
  }

  async function init(options) {
    options = options || {};
    if (!Q.checkConfig()) return;
    const route = Q.parseCustomerRoute();
    const slug = options.slug || Q.qs('cafe') || (route.slug || '');
    let orderId = options.orderId || Q.qs('order') || (route.orderId || '');
    if (orderId && !/^[0-9a-fA-F-]{36}$/.test(orderId)) orderId = '';

    const app = document.getElementById('app');
    if (!slug) {
      app.innerHTML = '<div class="empty-state error">Open the feedback link from your table card or order thank-you page.</div>';
      return;
    }

    app.innerHTML = Q.loading('Loading feedback form…');
    try {
      const cafe = await loadCafe(slug);
      if (!cafe) {
        app.innerHTML = '<div class="empty-state error">Cafe not found. Check the QR code and try again.</div>';
        return;
      }
      if (cafe.status !== 'active') {
        app.innerHTML = pausedHtml(cafe);
        return;
      }

      app.innerHTML = formHtml(cafe, orderId);
      Q.watchImages(app);
      ratings.food = 0;
      ratings.service = 0;
      ratings.overall = 0;

      if (!bound) {
        app.addEventListener('click', function (event) {
          const star = event.target.closest('.star');
          if (!star) return;
          const group = star.getAttribute('data-group');
          const value = Number(star.getAttribute('data-value'));
          ratings[group] = value;
          const container = document.getElementById('stars-' + group);
          if (container) container.innerHTML = starHtml(group, value);
        });
        bound = true;
      }

      const comment = document.getElementById('comment');
      comment.addEventListener('input', function () {
        document.getElementById('commentCount').textContent = comment.value.length + ' / 500';
      });

      document.getElementById('feedbackForm').addEventListener('submit', async function (event) {
        event.preventDefault();
        const submit = document.getElementById('feedbackSubmit');
        if (!ratings.food || !ratings.service || !ratings.overall) {
          Q.toast('Please choose all three ratings.', 'error');
          return;
        }
        submit.disabled = true;
        submit.textContent = 'Sending…';
        const payload = {
          cafe_id: cafe.id,
          order_id: orderId || null,
          device_token: Q.getOrCreateDeviceToken(),
          rating_food: ratings.food,
          rating_service: ratings.service,
          rating_overall: ratings.overall,
          comment: comment.value.trim().slice(0, 500),
          customer_name: document.getElementById('customerName').value.trim().slice(0, 80),
          customer_phone: document.getElementById('customerPhone').value.trim().slice(0, 20) || null
        };
        const { error: saveError } = await db.from('feedback').insert(payload);
        if (saveError) {
          if (/duplicate|unique/i.test(saveError.message)) {
            app.innerHTML = thankYouHtml(cafe);
            return;
          }
          Q.toast(Q.friendlyError(saveError), 'error');
          submit.disabled = false;
          submit.textContent = 'Send feedback';
          return;
        }
        app.innerHTML = thankYouHtml(cafe);
      });
    } catch (error) {
      app.innerHTML = '<div class="empty-state error">' + Q.esc(Q.friendlyError(error)) + '</div>';
    }
  }

  window.QFeedback = { init: init };

  if (!document.getElementById('cart-root')) init();
})();
