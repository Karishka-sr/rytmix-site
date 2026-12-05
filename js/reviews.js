/* Rytmix — отзывы: регистрация, вход, отправка отзыва */
(function () {
  'use strict';

  var localHostnames = { localhost: 1, '127.0.0.1': 1, '[::1]': 1 };
  var rawApiBase = window.__API_BASE__ || '';
  var unresolved = rawApiBase.indexOf('__PORT_') === 0;
  if (unresolved && !localHostnames[location.hostname]) {
    throw new Error('Backend proxy placeholder was not rewritten');
  }
  var API = unresolved ? location.origin : rawApiBase;

  /* ---------- helpers ---------- */

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Токен входа: в памяти и (если браузер позволяет) в cookie, чтобы вход переживал перезагрузку */
  var token = '';
  try {
    var m = document.cookie.match(/(?:^|; )rx_tok=([^;]+)/);
    if (m) token = decodeURIComponent(m[1]);
  } catch (e) { /* cookie недоступны */ }
  function saveToken(t) {
    token = t || '';
    try {
      document.cookie = 'rx_tok=' + encodeURIComponent(token) + '; path=/; max-age=' + (token ? 2592000 : 0) + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) { /* ничего */ }
  }

  function api(path, opts) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return fetch(API + path, {
      method: 'GET',
      credentials: 'same-origin',
      headers: headers,
      ...opts,
    }).then(function (r) {
      return r.json().then(function (data) {
        return { ok: r.ok, status: r.status, data: data };
      }).catch(function () {
        return { ok: false, status: r.status, data: {} };
      });
    });
  }

  function post(path, body) {
    return api(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  function showMsg(el, text, isErr) {
    el.textContent = text;
    el.style.color = isErr ? 'var(--judge-miss)' : 'var(--judge-100)';
  }

  var USER_ICON = '<svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
  var HEART_ON = '<svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
  var HEART_OFF = '<svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
  var STAR_ON = '<svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.26 6.6.7-4.9 4.5 1.3 6.5L12 16.9l-5.9 3.1 1.3-6.5-4.9-4.5 6.6-.7z"/></svg>';
  var STAR_OFF = '<svg class="ic ic-star-off" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.26 6.6.7-4.9 4.5 1.3 6.5L12 16.9l-5.9 3.1 1.3-6.5-4.9-4.5 6.6-.7z"/></svg>';
  function starString(r) {
    var out = '';
    for (var i = 0; i < 5; i++) out += i < r ? STAR_ON : STAR_OFF;
    return out;
  }

  /* ---------- состояние ---------- */

  var me = null;
  var meAdmin = false;
  var meBanned = false;
  var meBanReason = '';
  var BAD = 'Плохой аккаунт:с';
  var ADMIN_TAG = ' <span class="admin-tag">(Админ)</span>';
  var authConfig = { google: false, github: false };

  /* ---------- auth UI ---------- */

  function setAuthUI() {
    var box = $('authBox');
    var panel = $('reviewPanel');
    if (me) {
      box.innerHTML =
        '<div style="display:flex;align-items:center;gap:var(--space-3);flex-wrap:wrap;">' +
        '<span class="code-chip">' + USER_ICON + ' ' + (meBanned ? '<span class="bad-nick">' + esc(BAD) + '</span>' : esc(me)) + (meAdmin ? ADMIN_TAG : '') + '</span>' +
        (meBanned ? '<div class="ban-label">' + (meBanReason ? '<span class="ban-label__why">' + esc(meBanReason) + '</span>' : '') + '<strong class="ban-label__word">БАНН!!</strong></div>' : '') +
        '<button class="btn btn--ghost" id="logoutBtn" style="min-height:36px;padding:0.4em 1em;">Выйти</button>' +
        '</div>';
      panel.setAttribute('data-hidden', meBanned ? 'true' : 'false');
      $('logoutBtn').addEventListener('click', function () {
        post('/api/logout', {}).then(function () { saveToken(''); refresh(); });
      });
    } else {
      var gBtn = authConfig.google
        ? '<a class="btn btn--ghost oauth-btn" href="' + esc(oauthUrl('google')) + '"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.9 2.7-2.4 3.8l-.1.1 3.6 2.8c2-1.9 3.9-4.7 3.9-8.6z"/><path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.6-2.9l-3.6-2.8c-1 .7-2.3 1.1-4 1.1-3.1 0-5.7-2-6.7-4.9l-.1.1-3.7 2.9C3.1 21.3 7.2 24 12 24z"/><path fill="#FBBC05" d="M5.3 14.5c-.2-.7-.4-1.5-.4-2.5s.2-1.8.4-2.5l-.1-.2-3.7-2.9C.4 8.1 0 10 0 12s.4 3.9 1.5 5.5l3.8-3z"/><path fill="#EA4335" d="M12 4.7c2.2 0 4.1.8 5.6 2.2l3.3-3.3C17.9 1.9 15.2 0 12 0 7.2 0 3.1 2.7 1.5 6.5l3.8 3C6.3 6.6 8.9 4.7 12 4.7z"/></svg> Войти через Google</a>'
        : '';
      var ghBtn = authConfig.github
        ? '<a class="btn btn--ghost oauth-btn" href="' + esc(oauthUrl('github')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.9 10.9c.6.1.8-.2.8-.6v-2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.4-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z"/></svg> Войти через GitHub</a>'
        : '';
      var note = (!authConfig.google || !authConfig.github)
        ? '<p class="auth-note">Вход через ' +
          (authConfig.google ? 'GitHub' : 'Google') +
          ' появится чуть позже — пока доступен ник + пароль.</p>'
        : '';
      box.innerHTML =
        '<div class="auth-card">' +
        '<h3 class="auth-card__title">Регистрация / вход</h3>' +
        '<div class="auth-oauth">' + gBtn + ghBtn + '</div>' +
        '<div class="auth-divider"><span>или через ник</span></div>' +
        '<form id="authForm" class="auth-form">' +
        '<label>Ник<input id="authNick" maxlength="20" autocomplete="username" placeholder="RytmixPlayer" required></label>' +
        '<label>Пароль<input id="authPass" type="password" maxlength="128" minlength="6" autocomplete="current-password" placeholder="минимум 6 символов" required></label>' +
        '<p class="auth-msg" id="authMsg" role="status"></p>' +
        '<div class="auth-form__row">' +
        '<button type="submit" class="btn btn--primary" id="authSubmit">Зарегистрироваться</button>' +
        '<button type="button" class="btn btn--ghost" id="authSwitch">У меня уже есть аккаунт</button>' +
        '</div></form>' + note + '</div>';
      panel.setAttribute('data-hidden', 'true');

      var isRegister = true;
      var form = $('authForm');
      var switchBtn = $('authSwitch');
      var submit = $('authSubmit');
      var msg = $('authMsg');

      switchBtn.addEventListener('click', function () {
        isRegister = !isRegister;
        submit.textContent = isRegister ? 'Зарегистрироваться' : 'Войти';
        switchBtn.textContent = isRegister ? 'У меня уже есть аккаунт' : 'Я здесь впервые';
      });

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var nick = $('authNick').value.trim();
        var pass = $('authPass').value;
        var path = isRegister ? '/api/register' : '/api/login';
        post(path, { nickname: nick, password: pass }).then(function (r) {
          if (r.ok && r.data.user) {
            saveToken(r.data.token);
            refresh();
            setTimeout(function () { var p = $('reviewPanel'); if (p && p.scrollIntoView) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 600);
          } else {
            showMsg(msg, (r.data && r.data.error) || 'Что-то пошло не так', true);
          }
        });
      });
    }
  }

  function oauthUrl(provider) {
    var back = encodeURIComponent(location.href);
    return API + '/auth/' + provider + '?back=' + back;
  }

  /* ---------- reviews list ---------- */

  function renderReviews(reviews) {
    var list = $('reviewsList');
    var countEl = $('reviewsCount');
    if (!reviews.length) {
      countEl.textContent = 'Пока ни одного отзыва — стань первым!';
      list.innerHTML =
        '<div class="review-item"><p class="review-item__text" style="color:var(--color-text-faint);">Здесь появится твой отзыв первым. Зарегистрируйся выше и расскажи, что думаешь о Rytmix!</p></div>';
      return;
    }
    countEl.textContent = 'Отзывов: ' + reviews.length;
    list.innerHTML = reviews.map(function (r) {
      return (
        '<div class="review-item">' +
        '<div class="review-item__head">' +
        '<span class=\"review-item__nick' + (r.banned ? ' is-bad' : '') + '\">' + USER_ICON + ' ' + esc(r.nickname) + (r.admin ? ADMIN_TAG : '') + '</span>' +
        '<span class="review-item__stars" aria-label="Оценка ' + r.rating + ' из 5">' + starString(r.rating) + '</span>' +
        '</div>' +
        (r.banned ? '<div class="ban-label">' + (r.ban_reason ? '<span class="ban-label__why">' + esc(r.ban_reason) + '</span>' : '') + '<strong class="ban-label__word">БАНН!!</strong></div>' : '') +
        '<p class="review-item__text">' + esc(r.text) + '</p>' +
        '<div class="review-item__foot">' +
        '<p class="review-item__date">' + esc(fmtDate(r.created_at)) + '</p>' +
        '<button type="button" class="like-btn' + (r.liked ? ' is-on' : '') + '" data-like="' + esc(r.id) + '" aria-pressed="' + (r.liked ? 'true' : 'false') + '" aria-label="Лайк">' +
        '<span class="like-btn__heart" aria-hidden="true">' + (r.liked ? HEART_ON : HEART_OFF) + '</span> <span class="like-btn__n">' + (r.likes || 0) + '</span></button>' +
        '</div>' +
        '<p class="admin-liked"' + (r.admin_liked ? '' : ' hidden') + '><svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg> Админ лайкнул этот отзыв — спасибо, что пользуешься сайтом!</p>' +
        '</div>'
      );
    }).join('');
  }

  var likeBusy = false;
  function likeMsg(text) {
    var el = $('likeMsg');
    if (!el) {
      el = document.createElement('p');
      el.id = 'likeMsg';
      el.setAttribute('role', 'status');
      el.className = 'like-msg';
      $('reviewsList').parentNode.insertBefore(el, $('reviewsList'));
    }
    el.textContent = text || '';
    clearTimeout(likeMsg._t);
    if (text) likeMsg._t = setTimeout(function () { el.textContent = ''; }, 4000);
  }

  $('reviewsList').addEventListener('click', function (ev) {
    var btn = ev.target.closest && ev.target.closest('[data-like]');
    if (!btn || likeBusy) return;
    if (!me) { likeMsg('Чтобы ставить лайки, войди или зарегистрируйся выше.'); return; }
    likeBusy = true;
    post('/api/reviews/' + encodeURIComponent(btn.getAttribute('data-like')) + '/like', {}).then(function (r) {
      likeBusy = false;
      if (!r.ok || !r.data.ok) { likeMsg((r.data && r.data.error) || 'Не получилось поставить лайк'); return; }
      btn.classList.toggle('is-on', r.data.liked);
      btn.setAttribute('aria-pressed', String(r.data.liked));
      btn.querySelector('.like-btn__heart').innerHTML = r.data.liked ? HEART_ON : HEART_OFF;
      btn.querySelector('.like-btn__n').textContent = r.data.likes;
      var note = btn.closest('.review-item').querySelector('.admin-liked');
      if (note) note.hidden = !r.data.admin_liked;
    }).catch(function () { likeBusy = false; });
  });

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }

  /* ---------- review form ---------- */

  function bindReviewForm() {
    var form = $('reviewForm');
    if (!form) return;
    var stars = form.querySelectorAll('.star-input button');
    var rating = 0;
    var msg = $('reviewMsg');

    stars.forEach(function (s) {
      s.addEventListener('click', function () {
        rating = Number(s.getAttribute('data-value'));
        stars.forEach(function (el) {
          var on = Number(el.getAttribute('data-value')) <= rating;
          el.innerHTML = on ? STAR_ON : STAR_OFF;
          el.setAttribute('aria-pressed', String(on));
        });
      });
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = $('reviewText').value.trim();
      if (!rating) {
        showMsg(msg, 'Поставь оценку: от 1 до 5 звёзд', true);
        return;
      }
      if (text.length < 2) {
        showMsg(msg, 'Напиши хоть пару слов :Р', true);
        return;
      }
      post('/api/reviews', { rating: rating, text: text }).then(function (r) {
        if (r.ok && r.data.ok) {
          $('reviewText').value = '';
          rating = 0;
          stars.forEach(function (el) {
            el.innerHTML = STAR_OFF;
            el.setAttribute('aria-pressed', 'false');
          });
          showMsg(msg, 'Спасибо! Отзыв опубликован', false);
          refresh();
        } else {
          showMsg(msg, (r.data && r.data.error) || 'Не получилось отправить', true);
        }
      });
    });
  }

  /* ---------- init / refresh ---------- */

  function refresh() {
    Promise.all([
      api('/api/me'),
      api('/api/auth-config'),
      api('/api/reviews'),
    ]).then(function (results) {
      me = results[0].data.user || null;
      meAdmin = !!results[0].data.admin;
      meBanned = !!results[0].data.banned;
      meBanReason = results[0].data.ban_reason || '';
      if (results[1].data && typeof results[1].data === 'object') {
        authConfig = {
          google: !!results[1].data.google,
          github: !!results[1].data.github,
        };
      }
      renderReviews((results[2].data && results[2].data.reviews) || []);
      setAuthUI();
    });
  }

  bindReviewForm();
  refresh();
})();
