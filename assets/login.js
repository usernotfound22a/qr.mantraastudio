(function () {
  const Q = window.QRMENU;
  const db = Q.db;
  const form = document.getElementById('loginForm');
  const message = document.getElementById('message');

  function say(text, type) {
    message.innerHTML = '<div class="notice ' + (type === 'error' ? 'warn' : '') + '">' + Q.esc(text) + '</div>';
  }

  async function redirectIfLoggedIn() {
    const { data } = await db.auth.getSession();
    if (!data || !data.session) return;
    const profile = await Q.getProfile();
    location.href = profile && profile.role === 'super_admin' ? 'admin.html' : 'owner.html';
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!Q.checkConfig()) return;
    const button = document.getElementById('loginBtn');
    button.disabled = true;
    button.textContent = 'Logging in…';
    say('Please wait…');
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const { error } = await db.auth.signInWithPassword({ email: email, password: password });
    if (error) {
      say(Q.friendlyError(error), 'error');
      button.disabled = false;
      button.textContent = 'Log in';
      return;
    }
    const profile = await Q.getProfile();
    if (!profile) {
      say('Your account does not have a profile yet. Ask the platform owner to finish setup.', 'error');
      await db.auth.signOut();
      button.disabled = false;
      button.textContent = 'Log in';
      return;
    }
    location.href = profile.role === 'super_admin' ? 'admin.html' : 'owner.html';
  });

  document.getElementById('resetBtn').addEventListener('click', async function () {
    const email = document.getElementById('email').value.trim();
    if (!email) {
      say('Enter your email first.', 'error');
      return;
    }
    const { error } = await db.auth.resetPasswordForEmail(email, {
      redirectTo: Q.siteRoot() + '/login.html'
    });
    if (error) say(Q.friendlyError(error), 'error');
    else say('If that email has an account, a reset link is on its way.');
  });

  redirectIfLoggedIn();
})();
