(function () {
  const Q = window.QRMENU;
  const db = Q.db;
  const app = document.getElementById('adminApp');
  const nav = document.getElementById('adminNav');
  const tabs = ['overview', 'clients', 'plans', 'settings', 'audit'];
  const state = { profile: null, tab: 'overview', plans: [], search: '' };

  function activeTab() {
    const hash = (location.hash || '').replace('#', '').split('?')[0];
    return tabs.includes(hash) ? hash : 'overview';
  }

  function first(value) { return Array.isArray(value) ? value[0] : value || null; }
  function nullableNumber(value) {
    const text = String(value == null ? '' : value).trim();
    return text === '' ? null : Number(text);
  }
  function plusDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return Q.ymd(d);
  }

  async function init() {
    if (!Q.checkConfig()) return;
    const auth = await Q.requireAuth(['super_admin']);
    if (!auth) return;
    state.profile = auth.profile;
    document.getElementById('adminEmail').textContent = auth.profile.email || '';
    document.getElementById('logoutBtn').addEventListener('click', async function () {
      await db.auth.signOut();
      location.href = 'login.html';
    });
    window.addEventListener('hashchange', function () { render(); });
    state.plans = await loadPlans();
    await render();
  }

  async function loadPlans() {
    const { data, error } = await db.from('plans').select('*').order('sort_order', { ascending: true });
    if (error) throw error;
    state.plans = data || [];
    return state.plans;
  }

  async function render() {
    state.tab = activeTab();
    nav.querySelectorAll('.nav-link').forEach(function (link) {
      link.classList.toggle('active', link.getAttribute('href') === '#' + state.tab);
    });
    document.getElementById('pageTitle').textContent = {
      overview: 'Platform overview',
      clients: 'Clients & cafes',
      plans: 'Plans & limits',
      settings: 'Platform settings',
      audit: 'Audit log'
    }[state.tab];
    app.innerHTML = Q.loading('Loading ' + state.tab + '…');
    try {
      if (state.tab === 'overview') await renderOverview();
      else if (state.tab === 'clients') await renderClients();
      else if (state.tab === 'plans') await renderPlans();
      else if (state.tab === 'settings') await renderSettings();
      else if (state.tab === 'audit') await renderAudit();
    } catch (error) {
      Q.showError('adminApp', Q.friendlyError(error));
    }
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
    } else if (field.type === 'checkbox') {
      control = '<input type="checkbox" name="' + Q.esc(field.name) + '"' + (field.checked ? ' checked' : '') + '>';
    } else {
      control = '<input name="' + Q.esc(field.name) + '" type="' + (field.type || 'text') + '" value="' + Q.esc(value) + '"' +
        (field.required ? ' required' : '') + (field.min != null ? ' min="' + Q.esc(field.min) + '"' : '') +
        (field.step ? ' step="' + Q.esc(field.step) + '"' : '') + (field.placeholder ? ' placeholder="' + Q.esc(field.placeholder) + '"' : '') + '>';
    }
    return '<div class="field"><label>' + Q.esc(field.label) + '</label>' + control +
      (field.help ? '<small>' + Q.esc(field.help) + '</small>' : '') + '</div>';
  }

  function openModal(title, fields, onSubmit) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    overlay.id = 'modalBackdrop';
    overlay.innerHTML = '<div class="modal"><form id="adminModalForm"><div class="card-header"><h2>' + Q.esc(title) + '</h2>' +
      '<button class="btn btn-small" type="button" id="closeModal">Close</button></div>' +
      '<div class="grid two">' + fields.map(fieldHtml).join('') + '</div>' +
      '<div class="inline" style="justify-content:flex-end;margin-top:12px"><button class="btn btn-primary" type="submit">Save</button></div></form></div>';
    document.body.appendChild(overlay);
    overlay.querySelector('#closeModal').addEventListener('click', function () { overlay.remove(); });
    overlay.addEventListener('click', function (event) { if (event.target === overlay) overlay.remove(); });
    overlay.querySelector('#adminModalForm').addEventListener('submit', async function (event) {
      event.preventDefault();
      const submit = overlay.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.textContent = 'Saving…';
      const values = {};
      fields.forEach(function (field) {
        const input = overlay.querySelector('[name="' + field.name + '"]');
        values[field.name] = field.type === 'checkbox' ? input.checked : input.value;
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

  async function renderOverview() {
    const today = Q.rangeForFilter('today');
    const [tenantResult, cafeResult, ordersResult, subResult, auditResult] = await Promise.all([
      db.from('tenants').select('id,status,created_at'),
      db.from('cafes').select('id,name,slug,status,created_at'),
      db.from('orders').select('id,total_amount,status,created_at').gte('created_at', today.from).lte('created_at', today.to),
      db.from('subscriptions').select('id,plan_name,status,paid_until,monthly_price,cafes(name,slug)'),
      db.from('audit_log').select('id,action,target_type,target_id,created_at,actor_email').order('created_at', { ascending: false }).limit(6)
    ]);
    const cafes = cafeResult.data || [];
    const orders = ordersResult.data || [];
    const revenue = orders.reduce(function (sum, row) { return sum + Number(row.total_amount || 0); }, 0);
    const subs = subResult.data || [];
    const expiring = subs.filter(function (sub) {
      if (!sub.paid_until) return false;
      const days = Math.round((new Date(sub.paid_until + 'T00:00:00') - new Date(Q.ymd(new Date()) + 'T00:00:00')) / 86400000);
      return days <= 7;
    });

    app.innerHTML = '<div class="grid four">' +
      '<div class="kpi"><span>Clients</span><strong>' + (tenantResult.data || []).length + '</strong><small>' + (cafes.length) + ' cafe' + (cafes.length === 1 ? '' : 's') + '</small></div>' +
      '<div class="kpi"><span>Orders today</span><strong>' + orders.length + '</strong><small>Across all cafes</small></div>' +
      '<div class="kpi"><span>Revenue today</span><strong>' + Q.money(revenue, 'Rs') + '</strong><small>From saved orders</small></div>' +
      '<div class="kpi"><span>Active cafes</span><strong>' + cafes.filter(function (cafe) { return cafe.status === 'active'; }).length + '</strong><small>' + cafes.filter(function (cafe) { return cafe.status === 'paused'; }).length + ' paused</small></div>' +
      '</div><div class="grid two" style="margin-top:12px">' +
      '<div class="card"><div class="card-header"><h3>Expiring subscriptions</h3><a href="#clients">Manage clients</a></div>' +
      (expiring.length ? expiring.map(function (sub) {
        const cafe = first(sub.cafes);
        return '<div class="list-row"><span>' + Q.esc(cafe ? cafe.name : sub.plan_name) + '</span><span class="muted small">' + Q.esc(sub.paid_until) + ' · ' + Q.esc(sub.status) + '</span></div>';
      }).join('') : '<div class="empty-state">Nothing expiring in the next 7 days.</div>') + '</div>' +
      '<div class="card"><div class="card-header"><h3>Recent activity</h3><a href="#audit">All activity</a></div>' +
      ((auditResult.data || []).length ? (auditResult.data || []).map(function (row) {
        return '<div class="list-row"><span>' + Q.esc(row.action) + '</span><span class="muted small">' + Q.esc(Q.formatDate(row.created_at, true)) + '</span></div>';
      }).join('') : '<div class="empty-state">No activity yet.</div>') + '</div></div>' +
      '<div class="card" style="margin-top:12px"><div class="card-header"><h3>Quick actions</h3></div><div class="inline">' +
      '<a class="btn btn-primary" href="#clients">Onboard a client</a><a class="btn" href="#plans">Edit plans</a>' +
      '<a class="btn" href="#settings">Platform settings</a><a class="btn" href="#audit">Export audit log</a></div></div>';
  }

  async function clientsData() {
    const [cafeResult, profileResult] = await Promise.all([
      db.from('cafes').select('*,tenants(name,status,owner_user_id),subscriptions(plan_name,status,paid_until,monthly_price)').order('name', { ascending: true }),
      db.from('profiles').select('id,email,full_name,role,tenant_id')
    ]);
    if (cafeResult.error) throw cafeResult.error;
    if (profileResult.error) throw profileResult.error;
    const emails = {};
    (profileResult.data || []).forEach(function (profile) { emails[profile.id] = profile.email || profile.full_name || profile.id; });
    return (cafeResult.data || []).map(function (cafe) {
      const tenant = first(cafe.tenants);
      return Object.assign({}, cafe, {
        tenant_name: tenant ? tenant.name : '—',
        owner_email: tenant && tenant.owner_user_id ? emails[tenant.owner_user_id] || tenant.owner_user_id : '—',
        sub: first(cafe.subscriptions)
      });
    });
  }

  async function renderClients() {
    let rows = await clientsData();
    if (state.search) {
      const needle = state.search.toLowerCase();
      rows = rows.filter(function (row) {
        return [row.name, row.slug, row.tenant_name, row.owner_email].some(function (value) {
          return String(value || '').toLowerCase().includes(needle);
        });
      });
    }
    app.innerHTML = '<div class="card-header"><div><h2>Clients & cafes</h2><p class="muted small">Onboard clients, share support links, manage plans and cafe status.</p></div>' +
      '<button class="btn btn-primary" id="addClient">Onboard client</button></div>' +
      '<div class="field"><label for="clientSearch">Search</label><input id="clientSearch" placeholder="Cafe, slug, client or email" value="' + Q.esc(state.search) + '"></div>' +
      (rows.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Client / cafe</th><th>Owner</th><th>Plan</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
        rows.map(function (row) {
          return '<tr><td><strong>' + Q.esc(row.name) + '</strong><div class="muted small">' + Q.esc(row.tenant_name) + ' · <code>' + Q.esc(row.slug) + '</code></div></td>' +
            '<td>' + Q.esc(row.owner_email) + '</td>' +
            '<td>' + Q.esc(row.sub ? row.sub.plan_name : 'No plan') + (row.sub && row.sub.paid_until ? '<div class="muted small">' + Q.esc(row.sub.paid_until) + '</div>' : '') + '</td>' +
            '<td><span class="badge ' + Q.esc(row.status) + '">' + Q.esc(row.status) + '</span></td>' +
            '<td><div class="inline">' +
            '<a class="btn btn-small" href="owner.html?support=' + Q.esc(row.id) + '#orders">Support</a>' +
            '<a class="btn btn-small" href="index.html#' + Q.esc(row.slug) + '" target="_blank" rel="noopener">Menu</a>' +
            '<button class="btn btn-small" data-copy-link="' + Q.esc(Q.siteRoot() + '/#' + row.slug) + '">Copy link</button>' +
            '<button class="btn btn-small" data-paid="' + Q.esc(row.id) + '" data-name="' + Q.esc(row.name) + '">Mark paid</button>' +
            (row.status === 'active'
              ? '<button class="btn btn-small" data-pause="' + Q.esc(row.id) + '">Pause</button>'
              : '<button class="btn btn-small" data-activate="' + Q.esc(row.id) + '">Activate</button>') +
            '<button class="btn btn-small btn-danger" data-delete="' + Q.esc(row.id) + '" data-name="' + Q.esc(row.name) + '">Delete</button>' +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div></div>' : '<div class="empty-state">No clients match this search.</div>');

    document.getElementById('clientSearch').addEventListener('input', Q.debounce(function (event) {
      state.search = event.target.value.trim();
      render();
    }, 250));
    document.getElementById('addClient').addEventListener('click', openOnboarding);
    app.querySelectorAll('[data-copy-link]').forEach(function (button) {
      button.addEventListener('click', async function () {
        try { await navigator.clipboard.writeText(button.getAttribute('data-copy-link')); Q.toast('Menu link copied.'); }
        catch (_) { Q.toast('Copy failed. Select the link manually.', 'error'); }
      });
    });
    app.querySelectorAll('[data-pause]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Pause this cafe menu? Customers will see a friendly paused message.')) return;
        const { error } = await db.rpc('pause_cafe', { p_cafe_id: button.getAttribute('data-pause'), p_reason: 'Paused from admin dashboard' });
        if (error) Q.toast(Q.friendlyError(error), 'error');
        else { Q.toast('Cafe paused.'); render(); }
      });
    });
    app.querySelectorAll('[data-activate]').forEach(function (button) {
      button.addEventListener('click', async function () {
        const { error } = await db.rpc('activate_cafe', { p_cafe_id: button.getAttribute('data-activate') });
        if (error) Q.toast(Q.friendlyError(error), 'error');
        else { Q.toast('Cafe activated.'); render(); }
      });
    });
    app.querySelectorAll('[data-delete]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Delete ' + button.getAttribute('data-name') + ' and all of its menu, orders and feedback? This cannot be undone.')) return;
        const { error } = await db.rpc('delete_cafe', { p_cafe_id: button.getAttribute('data-delete') });
        if (error) Q.toast(Q.friendlyError(error), 'error');
        else { Q.toast('Cafe deleted.'); render(); }
      });
    });
    app.querySelectorAll('[data-paid]').forEach(function (button) {
      button.addEventListener('click', function () {
        const cafeId = button.getAttribute('data-paid');
        openModal('Mark payment — ' + button.getAttribute('data-name'), [
          { name: 'paid_until', label: 'Paid until', type: 'date', value: plusDays(30), required: true },
          { name: 'plan_id', label: 'Plan', type: 'select', value: '', options: [{ value: '', label: 'Keep current plan' }].concat(state.plans.map(function (plan) { return { value: plan.id, label: plan.name }; })) },
          { name: 'activate', label: 'Activate the cafe too', type: 'checkbox', checked: true }
        ], async function (values) {
          const { error } = await db.rpc('mark_paid', {
            p_cafe_id: cafeId,
            p_paid_until: values.paid_until,
            p_plan_id: values.plan_id || null,
            p_activate: values.activate
          });
          if (error) throw error;
          Q.toast('Payment recorded.');
          render();
        });
      });
    });
  }

  async function openOnboarding() {
    let templateOptions = [];
    const { data: templates } = await db.from('menu_templates').select('id,name').order('name', { ascending: true });
    templateOptions = [{ value: '', label: 'Starter cafe menu (default)' }].concat((templates || []).map(function (template) {
      return { value: template.id, label: template.name };
    }));
    const tempPassword = 'Temp-' + Q.uid().replace(/-/g, '').slice(0, 12) + 'aA!';
    openModal('Onboard new client', [
      { name: 'client_name', label: 'Client / business name', required: true, help: 'Example: Lakeside Cafe Pokhara' },
      { name: 'owner_name', label: 'Owner full name', required: true },
      { name: 'owner_email', label: 'Owner email', type: 'email', required: true },
      { name: 'password', label: 'Temporary password', value: tempPassword, help: 'Share this once with the owner.' },
      { name: 'cafe_name', label: 'First cafe name', required: true },
      { name: 'slug', label: 'QR link slug', required: true, help: 'Lowercase letters, numbers and hyphens only. Cannot be changed later.' },
      { name: 'whatsapp', label: 'WhatsApp number', required: true, help: 'Country code + number, digits only. Example: 9779801234567' },
      { name: 'table_count', label: 'Number of tables', type: 'number', min: 1, value: 8, required: true },
      { name: 'plan_id', label: 'Plan', type: 'select', value: '', options: [{ value: '', label: 'Basic' }].concat(state.plans.map(function (plan) { return { value: plan.id, label: plan.name }; })) },
      { name: 'paid_until', label: 'Paid until', type: 'date', value: plusDays(30), required: true },
      { name: 'template_id', label: 'Menu template', type: 'select', options: templateOptions }
    ], async function (values) {
      const slug = values.slug.trim().toLowerCase();
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error('Use lowercase letters, numbers and hyphens for the slug.');
      const whatsapp = values.whatsapp.replace(/\D/g, '');
      if (whatsapp.length < 8 || whatsapp.length > 15) throw new Error('WhatsApp number must have 8 to 15 digits.');
      const tableCount = Number(values.table_count);
      if (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > 999) throw new Error('Table count must be between 1 and 999.');

      let templatePayload = null;
      if (values.template_id) {
        const { data: template, error: templateError } = await db.from('menu_templates')
          .select('payload').eq('id', values.template_id).maybeSingle();
        if (templateError) throw templateError;
        if (template) templatePayload = template.payload;
      }

      const { data: adminData } = await db.auth.getSession();
      const adminSession = adminData && adminData.session;
      const { data: signup, error: signupError } = await db.auth.signUp({
        email: values.owner_email.trim(),
        password: values.password,
        options: { data: { full_name: values.owner_name.trim() } }
      });
      if (signupError) throw signupError;
      if (adminSession) {
        await db.auth.signOut();
        await db.auth.setSession({ access_token: adminSession.access_token, refresh_token: adminSession.refresh_token });
      }
      if (!signup || !signup.user) throw new Error('Owner account was created but not returned. Check Supabase email confirmation settings.');

      const { data: result, error: rpcError } = await db.rpc('create_client', {
        p_client_name: values.client_name.trim(),
        p_owner_user_id: signup.user.id,
        p_cafe_name: values.cafe_name.trim(),
        p_slug: slug,
        p_whatsapp: whatsapp,
        p_table_count: tableCount,
        p_plan_id: values.plan_id || null,
        p_paid_until: values.paid_until,
        p_template_payload: templatePayload
      });
      if (rpcError) throw rpcError;
      Q.toast('Client created. Temporary password: ' + values.password + ' · Menu: /#' + result.slug);
      render();
    });
  }

  async function renderPlans() {
    await loadPlans();
    app.innerHTML = '<div class="card-header"><div><h2>Plans & limits</h2><p class="muted small">Blank limits mean unlimited. Changes apply to the next add operation.</p></div>' +
      '<button class="btn btn-primary" id="addPlan">Add plan</button></div>' +
      (state.plans.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>Plan</th><th>Price</th><th>Limits</th><th>Active</th><th>Actions</th></tr></thead><tbody>' +
        state.plans.map(function (plan) {
          return '<tr><td><strong>' + Q.esc(plan.name) + '</strong><div class="muted small">' + Q.esc(plan.code) + '</div></td>' +
            '<td>' + Q.money(plan.monthly_price, 'Rs') + '</td>' +
            '<td><span class="muted small">' + [plan.max_cafes || '∞ cafes', plan.max_tables_per_cafe || '∞ tables', plan.max_items_per_cafe || '∞ items', plan.max_staff_per_tenant || '∞ staff'].join(' · ') + '</span></td>' +
            '<td><span class="badge ' + (plan.active ? 'active' : 'paused') + '">' + (plan.active ? 'active' : 'inactive') + '</span></td>' +
            '<td><div class="inline"><button class="btn btn-small" data-edit-plan="' + Q.esc(plan.id) + '">Edit</button>' +
            '<button class="btn btn-small btn-danger" data-del-plan="' + Q.esc(plan.id) + '" data-name="' + Q.esc(plan.name) + '">Delete</button></div></td></tr>';
        }).join('') + '</tbody></table></div></div>' : '<div class="empty-state">No plans found.</div>');
    document.getElementById('addPlan').addEventListener('click', function () { openPlanModal(null); });
    app.querySelectorAll('[data-edit-plan]').forEach(function (button) {
      button.addEventListener('click', function () {
        openPlanModal(state.plans.find(function (plan) { return plan.id === button.getAttribute('data-edit-plan'); }));
      });
    });
    app.querySelectorAll('[data-del-plan]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!confirm('Delete plan ' + button.getAttribute('data-name') + '? Cafes using it will keep their saved plan name.')) return;
        const { error } = await db.from('plans').delete().eq('id', button.getAttribute('data-del-plan'));
        if (error) Q.toast(Q.friendlyError(error), 'error');
        else { Q.toast('Plan deleted.'); render(); }
      });
    });
  }

  function openPlanModal(plan) {
    const fields = [
      { name: 'code', label: 'Code', value: plan ? plan.code : '', required: true, help: 'Example: basic, pro, growth' },
      { name: 'name', label: 'Name', value: plan ? plan.name : '', required: true },
      { name: 'monthly_price', label: 'Monthly price', type: 'number', min: 0, step: '0.01', value: plan ? plan.monthly_price : 0, required: true },
      { name: 'max_cafes', label: 'Max cafes per client', type: 'number', min: 1, value: plan ? plan.max_cafes : 1 },
      { name: 'max_tables_per_cafe', label: 'Max tables per cafe', type: 'number', min: 1, value: plan ? plan.max_tables_per_cafe : 15 },
      { name: 'max_items_per_cafe', label: 'Max items per cafe', type: 'number', min: 1, value: plan ? plan.max_items_per_cafe : 60 },
      { name: 'max_staff_per_tenant', label: 'Max staff per client', type: 'number', min: 1, value: plan ? plan.max_staff_per_tenant : 2 },
      { name: 'sort_order', label: 'Sort order', type: 'number', value: plan ? plan.sort_order : 99 },
      { name: 'analytics_enabled', label: 'Analytics included', type: 'checkbox', checked: plan ? plan.analytics_enabled : true },
      { name: 'feedback_enabled', label: 'Feedback included', type: 'checkbox', checked: plan ? plan.feedback_enabled : true },
      { name: 'active', label: 'Plan available', type: 'checkbox', checked: plan ? plan.active : true }
    ];
    openModal(plan ? 'Edit plan' : 'Add plan', fields, async function (values) {
      const row = {
        code: values.code.trim().toLowerCase().replace(/\s+/g, '-'),
        name: values.name.trim(),
        monthly_price: Number(values.monthly_price),
        max_cafes: nullableNumber(values.max_cafes),
        max_tables_per_cafe: nullableNumber(values.max_tables_per_cafe),
        max_items_per_cafe: nullableNumber(values.max_items_per_cafe),
        max_staff_per_tenant: nullableNumber(values.max_staff_per_tenant),
        sort_order: Number(values.sort_order || 0),
        analytics_enabled: values.analytics_enabled,
        feedback_enabled: values.feedback_enabled,
        active: values.active
      };
      let error;
      if (plan) ({ error } = await db.from('plans').update(row).eq('id', plan.id));
      else ({ error } = await db.from('plans').insert(row));
      if (error) throw error;
      Q.toast('Plan saved.');
      render();
    });
  }

  async function renderSettings() {
    const { data: settings, error } = await db.from('platform_settings').select('*').maybeSingle();
    if (error) throw error;
    const s = settings || {};
    app.innerHTML = '<div class="card"><div class="card-header"><h2>Platform settings</h2></div>' +
      '<div class="grid two">' +
      '<div class="field"><label for="grace">Subscription grace days</label><input id="grace" type="number" min="0" max="365" value="' + Q.esc(s.subscription_grace_days != null ? s.subscription_grace_days : 3) + '"><small>How long a cafe stays public after its paid date.</small></div>' +
      '<div class="field"><label for="orderLimit">Order rate limit</label><input id="orderLimit" type="number" min="0" value="' + Q.esc(s.order_rate_limit != null ? s.order_rate_limit : 12) + '"><small>Orders per device in the window. 0 disables ordering.</small></div>' +
      '<div class="field"><label for="orderWindow">Order window (minutes)</label><input id="orderWindow" type="number" min="1" value="' + Q.esc(s.order_rate_window_minutes != null ? s.order_rate_window_minutes : 10) + '"></div>' +
      '<div class="field"><label for="feedbackLimit">Feedback rate limit</label><input id="feedbackLimit" type="number" min="0" value="' + Q.esc(s.feedback_rate_limit != null ? s.feedback_rate_limit : 3) + '"><small>Feedback submissions per device in the window.</small></div>' +
      '<div class="field"><label for="feedbackWindow">Feedback window (minutes)</label><input id="feedbackWindow" type="number" min="1" value="' + Q.esc(s.feedback_rate_window_minutes != null ? s.feedback_rate_window_minutes : 60) + '"></div>' +
      '</div><button class="btn btn-primary" id="saveSettings">Save settings</button></div>' +
      '<div class="card" style="margin-top:12px"><div class="card-header"><h2>First super admin</h2></div>' +
      '<p class="small">Create the first login in Supabase Dashboard → Authentication → Users → Add user. Then run this in SQL Editor:</p>' +
      '<pre class="code-block">update public.profiles set role = \'super_admin\' where email = \'you@example.com\';</pre>' +
      '<p class="muted small">After that, use this admin dashboard to onboard every client. Do not make regular cafe owners super admins.</p></div>' +
      '<div class="card" style="margin-top:12px"><div class="card-header"><h2>Backup & exports</h2></div>' +
      '<p class="muted small">Use Supabase Dashboard → Database → Backups for scheduled backups. You can also export orders and feedback as CSV from the cafe owner dashboard.</p>' +
      '<div class="inline"><a class="btn" href="#audit">Audit log</a><a class="btn" href="#clients">Client list</a></div></div>';

    document.getElementById('saveSettings').addEventListener('click', async function () {
      const { error: rpcError } = await db.rpc('update_platform_settings', {
        p_grace_days: Number(document.getElementById('grace').value),
        p_order_rate_limit: Number(document.getElementById('orderLimit').value),
        p_order_window_minutes: Number(document.getElementById('orderWindow').value),
        p_feedback_rate_limit: Number(document.getElementById('feedbackLimit').value),
        p_feedback_window_minutes: Number(document.getElementById('feedbackWindow').value)
      });
      if (rpcError) Q.toast(Q.friendlyError(rpcError), 'error');
      else { Q.toast('Settings saved.'); render(); }
    });
  }

  async function renderAudit() {
    const { data, error } = await db.from('audit_log')
      .select('id,actor_email,action,target_type,target_id,details,created_at')
      .order('created_at', { ascending: false }).limit(300);
    if (error) throw error;
    const rows = data || [];
    app.innerHTML = '<div class="card-header"><div><h2>Audit log</h2><p class="muted small">Last 300 actions across the platform.</p></div>' +
      '<button class="btn btn-small" id="exportAudit">Export CSV</button></div>' +
      (rows.length ? '<div class="card"><div class="table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>' +
        rows.map(function (row) {
          return '<tr><td>' + Q.esc(Q.formatDate(row.created_at, true)) + '</td><td>' + Q.esc(row.actor_email || 'system') + '</td>' +
            '<td><strong>' + Q.esc(row.action) + '</strong></td><td>' + Q.esc(row.target_type || '') + ' ' + Q.esc(row.target_id || '') + '</td>' +
            '<td><code>' + Q.esc(JSON.stringify(row.details || {})) + '</code></td></tr>';
        }).join('') + '</tbody></table></div></div>' : '<div class="empty-state">No audit entries yet.</div>');
    document.getElementById('exportAudit').addEventListener('click', function () {
      const csv = [['When', 'Actor', 'Action', 'Target type', 'Target id', 'Details']];
      rows.forEach(function (row) {
        csv.push([row.created_at, row.actor_email || '', row.action, row.target_type || '', row.target_id || '', JSON.stringify(row.details || {})]);
      });
      Q.csvDownload('audit-log.csv', csv);
    });
  }

  init();
})();
