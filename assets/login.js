(function () {
  const Q = window.QRMENU;
  const db = Q && Q.db;
  const form = document.getElementById('loginForm');
  const message = document.getElementById('message');
  const recoveryForm = document.getElementById('recoveryForm');
  const title = document.getElementById('loginTitle');
  const intro = document.getElementById('loginIntro');
  const resetBtn = document.getElementById('resetBtn');
  let recoveryMode = Boolean(window.__recovery);

  function say(text, type) {
    message.innerHTML = '<div class="notice ' + (type === 'error' ? 'warn' : '') + '">' + Q.esc(text) + '</div>';
  }

  function setButton(button, label, busy) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? 'Please wait…' : label;
  }

  function goToDashboard(profile) {
    location.href = profile && profile.role === 'super_admin' ? 'admin.html' : 'owner.html';
  }

  function showRecovery() {
    recoveryMode = true;
    if (title) title.textContent = 'Set a new password';
    if (intro) intro.hidden = true;
    if (form) form.hidden = true;
    if (resetBtn) resetBtn.hidden = true;
    if (recoveryForm) recoveryForm.hidden = false;
    message.innerHTML = '';
  }

  function showLogin() {
    recoveryMode = false;
    if (title) title.textContent = 'Log in';
    if (intro) intro.hidden = false;
    if (form) form.hidden = false;
    if (resetBtn) resetBtn.hidden = false;
    if (recoveryForm) recoveryForm.hidden = true;
    message.innerHTML = '';
  }

  async function redirectIfLoggedIn() {
    if (recoveryMode) return;
    const { data } = await db.auth.getSession();
    if (!data || !data.session) return;
    const profile = await Q.getProfile();
    goToDashboard(profile);
  }

  if (!db) {
    say('The login service could not load. Check your internet connection and reload the page.', 'error');
    return;
  }

  db.auth.onAuthStateChange(function (event) {
    if (event === 'PASSWORD_RECOVERY') showRecovery();
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!Q.checkConfig()) return;
    const button = document.getElementById('loginBtn');
    setButton(button, 'Log in', true);
    say('Please wait…');
    try {
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      const { error } = await db.auth.signInWithPassword({ email: email, password: password });
      if (error) {
        say(Q.friendlyError(error), 'error');
        setButton(button, 'Log in', false);
        return;
      }
      const profile = await Q.getProfile();
      if (!profile) {
        say('Your account does not have a profile yet. Ask the platform owner to finish setup.', 'error');
        await db.auth.signOut();
        setButton(button, 'Log in', false);
        return;
      }
      goToDashboard(profile);
    } catch (error) {
      say(Q.friendlyError(error), 'error');
      setButton(button, 'Log in', false);
    }
  });

  resetBtn.addEventListener('click', async function () {
    const email = document.getElementById('email').value.trim();
    if (!email) {
      say('Enter your email first.', 'error');
      return;
    }
    resetBtn.disabled = true;
    try {
      const { error } = await db.auth.resetPasswordForEmail(email, {
        redirectTo: Q.siteRoot() + '/login.html'
      });
      if (error) say(Q.friendlyError(error), 'error');
      else say('If that email has an account, a reset link is on its way. Open it here to set a new password.');
    } catch (error) {
      say(Q.friendlyError(error), 'error');
    }
    resetBtn.disabled = false;
  });

  if (recoveryForm) {
    recoveryForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const password = document.getElementById('newPassword').value;
      const confirm = document.getElementById('confirmPassword').value;
      if (password.length < 8) {
        say('Use at least 8 characters.', 'error');
        return;
      }
      if (password !== confirm) {
        say('The two passwords do not match.', 'error');
        return;
      }
      const button = document.getElementById('recoveryBtn');
      setButton(button, 'Set new password', true);
      try {
        const { data } = await db.auth.getSession();
        if (!data || !data.session) {
          say('This reset link has expired. Go back to log in and send a new reset email.', 'error');
          setButton(button, 'Set new password', false);
          return;
        }
        const { error } = await db.auth.updateUser({ password: password });
        if (error) {
          say(Q.friendlyError(error), 'error');
          setButton(button, 'Set new password', false);
          return;
        }
        say('Password updated. Taking you to your dashboard…');
        const profile = await Q.getProfile();
        setTimeout(function () { goToDashboard(profile); }, 800);
      } catch (error) {
        say(Q.friendlyError(error), 'error');
        setButton(button, 'Set new password', false);
      }
    });
  }

  const backToLogin = document.getElementById('backToLogin');
  if (backToLogin) {
    backToLogin.addEventListener('click', function () {
      if (location.hash || /type=recovery/.test(location.search)) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      showLogin();
    });
  }

  if (recoveryMode) showRecovery();
  else redirectIfLoggedIn();
})();
