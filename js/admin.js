/* Rytmix — панель управления проектами */
(function () {
  'use strict';
  var local = { localhost: 1, '127.0.0.1': 1, '[::1]': 1 };
  var raw = window.__API_BASE__ || '';
  var unresolved = raw.indexOf('__PORT_') === 0;
  var API = unresolved ? "" : raw;

  var STATUS = { released: 'В релизе', dev: 'В разработке', paused: 'Отложено' };
  var KIND = { game: 'Игра', app: 'Приложение', site: 'Сайт', bot: 'Бот', other: 'Другое' };
  var token = null;            // только в памяти страницы
  var projects = [];
  var es = null;
  var pending = null;          // {t0} ждём подтверждения от публичного потока
  var pubVersion = null;

  var $ = function (id) { return document.getElementById(id); };
  /* «с кем разработка» хранится в desc строкой ::with::Текст */
  function splitDesc(desc) {
    var s = String(desc == null ? '' : desc);
    var m = s.match(/::with::([^\n]*)/);
    var w = m ? m[1].trim() : '';
    var clean = s.replace(/\s*::with::[^\n]*/, '').trim();
    return { desc: clean, with: w };
  }
  function mergeDesc(desc, withWhom) {
    var clean = splitDesc(desc).desc;
    var w = String(withWhom == null ? '' : withWhom).trim().replace(/[\n\r]+/g, ' ');
    return w ? (clean ? clean + '\n' : '') + '::with::' + w : clean;
  }
  var STAR_ON = '<svg class="ic " width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.26 6.6.7-4.9 4.5 1.3 6.5L12 16.9l-5.9 3.1 1.3-6.5-4.9-4.5 6.6-.7z"/></svg>';
  var STAR_OFF = '<svg class="ic ic-star-off" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.9 6.26 6.6.7-4.9 4.5 1.3 6.5L12 16.9l-5.9 3.1 1.3-6.5-4.9-4.5 6.6-.7z"/></svg>';
  function revStars(r) {
    var out = '';
    for (var i = 0; i < 5; i++) out += i < r ? STAR_ON : STAR_OFF;
    return out;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&' + 'amp;').replace(/</g, '&' + 'lt;').replace(/>/g, '&' + 'gt;').replace(/"/g, '&' + 'quot;'); }
  function ago(iso) {
    if (!iso) return '';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'только что';
    if (s < 3600) return Math.floor(s / 60) + ' мин назад';
    if (s < 86400) return Math.floor(s / 3600) + ' ч назад';
    return Math.floor(s / 86400) + ' дн назад';
  }
  function toast(html, status) {
    var box = $('admToasts');
    var t = document.createElement('div');
    t.className = 'pj-toast';
    t.style.setProperty('--c', status === 'released' ? 'var(--released)' : status === 'dev' ? 'var(--dev)' : status === 'paused' ? 'var(--paused)' : 'var(--color-primary)');
    t.innerHTML = html;
    box.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 320); }, 4500);
  }

  function api(method, path, body) {
    var opts = { method: method, headers: { 'Accept': 'application/json' } };
    if (token) opts.headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && path !== '/api/admin/login') { logout('Сессия закончилась, войди заново.'); throw new Error('401'); }
        if (!r.ok) { var e = new Error(d.detail || ('Ошибка ' + r.status)); e.userMessage = typeof d.detail === 'string' ? d.detail : 'Не получилось сохранить'; throw e; }
        return d;
      });
    });
  }
  function userErr(e) { return e && e.userMessage ? e.userMessage : 'Нет связи с сервером. Попробуй ещё раз.'; }

  /* ---------- вход / выход ---------- */
  $('loginForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var btn = $('loginBtn'), err = $('loginErr');
    err.hidden = true; btn.disabled = true; btn.textContent = 'Проверяю…';
    api('POST', '/api/admin/login', { key: $('keyInput').value }).then(function (d) {
      token = d.token;
      $('keyInput').value = '';
      $('loginView').hidden = true; $('appView').hidden = false;
      return load().then(connect).then(function () { loadCommunity().catch(function () {}); clearInterval(comTimer); comTimer = setInterval(function () { if (token) loadCommunity().catch(function () {}); }, 12000); });
    }).catch(function (e) {
      err.textContent = userErr(e); err.hidden = false;
    }).then(function () { btn.disabled = false; btn.textContent = 'Войти'; });
  });
  function logout(msg) {
    token = null; projects = []; clearInterval(comTimer);
    if (es) { es.close(); es = null; }
    $('appView').hidden = true; $('loginView').hidden = false;
    var err = $('loginErr');
    if (msg) { err.textContent = msg; err.hidden = false; } else err.hidden = true;
  }
  $('logoutBtn').addEventListener('click', function () { logout(); });

  /* ---------- данные ---------- */
  function load() {
    return api('GET', '/api/admin/projects').then(function (d) {
      projects = d.projects || [];
      pubVersion = d.version;
      render();
      renderPosts(d.recent_posts || []);
      stats(d.counts || {});
    });
  }
  function stats(c) {
    $('stReleased').textContent = c.released || 0;
    $('stDev').textContent = c.dev || 0;
    $('stPaused').textContent = c.paused || 0;
  }
  function renderPosts(list) {
    $('recentPosts').innerHTML = list.map(function (p) {
      var t = p.text || (p.document ? 'Файл: ' + p.document : p.video ? 'Видео' : 'Фото');
      return '<li><time>#' + esc(p.id) + ' · ' + esc(ago(p.date)) + '</time><span>' + esc(t.length > 140 ? t.slice(0, 140) + '…' : t) + '</span></li>';
    }).join('');
  }

  function segHtml(p) {
    var name = 'st-' + p.slug;
    return ['dev', 'released', 'paused'].map(function (s) {
      return '<label><input type="radio" name="' + esc(name) + '" value="' + s + '"' + (p.status === s ? ' checked' : '') + '><span>' + STATUS[s] + '</span></label>';
    }).join('');
  }

  function render() {
    var show = $('showHidden').checked;
    var list = projects.filter(function (p) { return show || !p.hidden; });
    $('projEmpty').hidden = list.length > 0;
    var box = $('projList');
    box.innerHTML = list.map(function (p) {
      var tgNote = '';
      var dw = splitDesc(p.desc);
      if (p.status_source === 'admin' && p.tg_status && p.tg_status !== p.status) {
        tgNote = '<p class="adm-item__hint">Telegram считает: <b>' + STATUS[p.tg_status] + '</b>.<button type="button" data-act="reset">К автоматическому</button></p>';
      } else if (p.status_source === 'admin' && p.origin !== 'admin') {
        tgNote = '<p class="adm-item__hint">Статус выставлен вручную.<button type="button" data-act="reset">К автоматическому</button></p>';
      }
      return '<article class="adm-item' + (p.hidden ? ' is-hidden' : '') + '" data-slug="' + esc(p.slug) + '" data-status="' + esc(p.status) + '">' +
        '<div class="adm-item__head"><h3 class="adm-item__name">' + esc(p.name) + '</h3><div class="adm-badges">' +
        '<span class="adm-badge">' + esc(KIND[p.kind] || 'Проект') + '</span>' +
        (p.version ? '<span class="adm-badge">v' + esc(String(p.version).replace(/^v\s*/i, '')) + '</span>' : '') +
        (p.origin === 'admin' ? '<span class="adm-badge adm-badge--admin">создан здесь</span>' : '<span class="adm-badge adm-badge--tg">из Telegram</span>') +
        (p.hidden ? '<span class="adm-badge">скрыт</span>' : '') + '</div></div>' +
        (dw.desc ? '<p class="adm-item__desc">' + esc(dw.desc) + '</p>' : '') +
        (dw.with ? '<p class="adm-item__with">Разработка с: <b>' + esc(dw.with) + '</b></p>' : '') +
        '<div class="adm-item__ctrl"><fieldset class="adm-seg" aria-label="Статус проекта ' + esc(p.name) + '">' + segHtml(p) + '</fieldset></div>' + tgNote +
        '<div class="adm-item__actions"><button class="adm-btn adm-btn--sm" type="button" data-act="edit">Изменить</button>' +
        '<button class="adm-btn adm-btn--sm" type="button" data-act="hide">' + (p.hidden ? 'Показать на сайте' : 'Скрыть с сайта') + '</button>' +
        (p.origin === 'admin' ? '<button class="adm-btn adm-btn--sm" type="button" data-act="delete">Удалить</button>' : '') + '</div>' +
        '</article>';
    }).join('');
  }
  $('showHidden').addEventListener('change', render);

  function flash(slug) {
    var el = document.querySelector('.adm-item[data-slug="' + slug + '"]');
    if (el) { el.classList.remove('is-saved'); void el.offsetWidth; el.classList.add('is-saved'); }
  }
  function mutate(promise, okMsg, slug, status) {
    pending = { t0: performance.now() };
    $('stSyncNote').textContent = 'отправляю…';
    return promise.then(function () {
      return load();
    }).then(function () {
      if (okMsg) toast(okMsg, status);
      if (slug) flash(slug);
    }).catch(function (e) {
      pending = null;
      if (e.message !== '401') toast(esc(userErr(e)));
      return load().catch(function () {});
    });
  }

  /* ---------- действия в списке ---------- */
  $('projList').addEventListener('change', function (ev) {
    var r = ev.target.closest('input[type=radio]');
    if (!r) return;
    var item = r.closest('.adm-item'), slug = item.dataset.slug;
    var p = projects.find(function (x) { return x.slug === slug; });
    mutate(api('PUT', '/api/admin/projects/' + encodeURIComponent(slug), { status: r.value, note: 'Статус изменён в панели' }),
      '<b>' + esc(p ? p.name : slug) + '</b> → ' + STATUS[r.value] + ' (уже на сайте)', slug, r.value);
  });
  $('projList').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var slug = b.closest('.adm-item').dataset.slug;
    var p = projects.find(function (x) { return x.slug === slug; });
    var act = b.dataset.act;
    if (act === 'edit') openEdit(p);
    else if (act === 'hide') mutate(api('PUT', '/api/admin/projects/' + encodeURIComponent(slug), { hidden: !p.hidden }), p.hidden ? 'Проект снова виден на сайте' : 'Проект скрыт с сайта');
    else if (act === 'reset') mutate(api('POST', '/api/admin/projects/' + encodeURIComponent(slug) + '/reset'), 'Теперь статус берётся из Telegram', slug);
    else if (act === 'delete') confirmBox('Удалить «' + p.name + '»?', 'Проект исчезнет с сайта и из панели. Это нельзя отменить.', function () {
      mutate(api('DELETE', '/api/admin/projects/' + encodeURIComponent(slug)), 'Проект удалён');
    });
  });

  /* ---------- добавление ---------- */
  $('addForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target, fd = new FormData(f), err = $('addErr');
    err.hidden = true;
    var body = { name: fd.get('name'), kind: fd.get('kind'), status: fd.get('status'), version: fd.get('version') || null, desc: mergeDesc(fd.get('desc') || '', fd.get('with') || ''), link: fd.get('link') || null };
    if (!body.version) delete body.version;
    if (!body.link) delete body.link;
    body.note = 'Проект добавлен в панели';
    api('POST', '/api/admin/projects', body).then(function (d) {
      f.reset();
      pending = { t0: performance.now() };
      return load().then(function () {
        toast('Добавлено: <b>' + esc(body.name) + '</b> · ' + STATUS[body.status] + ' (уже на сайте)', body.status);
        flash(d.slug);
      });
    }).catch(function (e) { if (e.message !== '401') { err.textContent = userErr(e); err.hidden = false; } });
  });

  /* ---------- диалоги ---------- */
  var editSlug = null;
  function openEdit(p) {
    editSlug = p.slug;
    var f = $('editForm');
    var dw = splitDesc(p.desc);
    f.elements.name.value = p.name || '';
    f.elements.kind.value = p.kind || 'other';
    f.elements.version.value = p.version || '';
    f.elements.desc.value = dw.desc;
    f.elements.with.value = dw.with;
    f.elements.link.value = p.link || '';
    $('editTitle').textContent = 'Изменить: ' + p.name;
    $('editErr').hidden = true;
    $('editDialog').showModal();
  }
  $('editCancel').addEventListener('click', function () { $('editDialog').close(); });
  $('editForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = ev.target.elements;
    var body = { name: f.name.value, kind: f.kind.value, version: f.version.value, desc: mergeDesc(f.desc.value, f.with.value), link: f.link.value };
    api('PUT', '/api/admin/projects/' + encodeURIComponent(editSlug), body).then(function () {
      $('editDialog').close();
      pending = { t0: performance.now() };
      return load().then(function () { toast('Сохранено, сайт обновлён'); flash(editSlug); });
    }).catch(function (e) { if (e.message !== '401') { $('editErr').textContent = userErr(e); $('editErr').hidden = false; } });
  });
  var confirmCb = null;
  function confirmBox(title, text, cb) {
    $('confirmTitle').textContent = title; $('confirmText').textContent = text; confirmCb = cb;
    $('confirmDialog').showModal();
  }
  $('confirmNo').addEventListener('click', function () { $('confirmDialog').close(); });
  $('confirmYes').addEventListener('click', function () { $('confirmDialog').close(); if (confirmCb) confirmCb(); });

  /* ---------- бэкап ---------- */
  $('exportBtn').addEventListener('click', function () {
    api('GET', '/api/admin/export').then(function (d) {
      var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'rytmix-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      toast('Бэкап скачан');
    }).catch(function (e) { if (e.message !== '401') toast(esc(userErr(e))); });
  });
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var data;
      try { data = JSON.parse(rd.result); } catch (e) { toast('Файл не похож на бэкап'); return; }
      mutate(api('POST', '/api/admin/import', data), 'Бэкап загружен');
    };
    rd.readAsText(file);
    ev.target.value = '';
  });

  /* ---------- отзывы и пользователи ---------- */
  var reviews = [], users = [], banTarget = null, comTimer = null;
  function fdate(iso) { try { return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function loadCommunity() {
    return Promise.all([api('GET', '/api/admin/reviews'), api('GET', '/api/admin/users')]).then(function (r) {
      reviews = r[0].reviews || []; users = r[1].users || [];
      renderCommunity();
    });
  }
  function renderCommunity() {
    $('revEmpty').hidden = reviews.length > 0;
    $('revList').innerHTML = reviews.map(function (x) {
      return '<article class="adm-item" data-rev="' + esc(x.id) + '">' +
        '<div class="adm-item__head"><h3 class="adm-item__name">' + esc(x.nickname) + '</h3>' +
        '<div class="adm-badges"><span class="adm-badge">' + revStars(x.rating) + '</span>' +
        (x.banned ? '<span class="adm-badge adm-badge--bad">в бане</span>' : '') +
        '<span class="adm-badge">' + esc(fdate(x.created_at)) + '</span></div></div>' +
        '<p class="adm-item__desc">' + esc(x.text) + '</p>' +
        '<div class="adm-item__actions"><button class="adm-btn adm-btn--danger" type="button" data-del-rev="' + esc(x.id) + '">Удалить отзыв</button></div>' +
        '</article>';
    }).join('');
    $('userEmpty').hidden = users.length > 0;
    $('userList').innerHTML = users.map(function (u) {
      return '<article class="adm-item' + (u.banned ? ' is-banned' : '') + '" data-user="' + esc(u.nick) + '">' +
        '<div class="adm-item__head"><h3 class="adm-item__name">' + esc(u.nick) + '</h3>' +
        '<div class="adm-badges">' + (u.admin ? '<span class="adm-badge adm-badge--yellow">Админ</span>' : '') +
        (u.banned ? '<span class="adm-badge adm-badge--bad">Плохой аккаунт:с</span>' : '') +
        '<span class="adm-badge">отзывов: ' + (u.reviews || 0) + '</span></div></div>' +
        (u.banned ? '<p class="adm-item__desc">' + (u.ban_reason ? esc(u.ban_reason) : '— причина не указана —') + '<br><strong class="adm-banword">БАНН!!</strong></p>' : '') +
        '<div class="adm-item__actions">' +
        (u.admin ? '<span class="adm-item__hint">Это ты, себя банить нельзя</span>' :
          u.banned ? '<button class="adm-btn" type="button" data-unban="' + esc(u.nick) + '">Разбанить</button><button class="adm-btn" type="button" data-ban="' + esc(u.nick) + '">Изменить метку</button>' :
          '<button class="adm-btn adm-btn--danger" type="button" data-ban="' + esc(u.nick) + '">Забанить</button>') +
        '</div></article>';
    }).join('');
  }
  $('comRefresh').addEventListener('click', function () { loadCommunity().then(function () { toast('Обновлено'); }).catch(function (e) { if (e.message !== '401') toast(esc(userErr(e))); }); });
  $('revList').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-del-rev]'); if (!b) return;
    var id = b.getAttribute('data-del-rev');
    confirmBox('Удалить отзыв?', 'Отзыв пропадёт с сайта сразу. Вернуть его будет нельзя.', function () {
      api('DELETE', '/api/admin/reviews/' + encodeURIComponent(id)).then(function () { toast('<b>Отзыв удалён</b>'); return loadCommunity(); })
        .catch(function (e) { if (e.message !== '401') toast(esc(userErr(e))); });
    });
  });
  $('userList').addEventListener('click', function (ev) {
    var ub = ev.target.closest('[data-unban]');
    if (ub) {
      var n = ub.getAttribute('data-unban');
      api('POST', '/api/admin/users/' + encodeURIComponent(n) + '/unban').then(function () { toast('<b>' + esc(n) + '</b> разбанен'); return loadCommunity(); })
        .catch(function (e) { if (e.message !== '401') toast(esc(userErr(e))); });
      return;
    }
    var bb = ev.target.closest('[data-ban]'); if (!bb) return;
    banTarget = bb.getAttribute('data-ban');
    var u = users.filter(function (x) { return x.nick === banTarget; })[0] || {};
    $('banTitle').textContent = (u.banned ? 'Метка для ' : 'Забанить ') + banTarget;
    $('banForm').elements.nick.value = banTarget; $('banForm').elements.nick.readOnly = true;
    $('banForm').elements.reason.value = u.ban_reason || '';
    $('banForm').elements.delete_reviews.checked = false;
    $('banErr').hidden = true;
    $('banDialog').showModal();
  });
  $('banByNick').addEventListener('click', function () {
    banTarget = '';
    $('banTitle').textContent = 'Забанить по нику';
    var f = $('banForm').elements;
    f.nick.value = ''; f.nick.readOnly = false; f.reason.value = ''; f.delete_reviews.checked = false;
    $('banErr').hidden = true;
    $('banDialog').showModal();
    f.nick.focus();
  });
  $('banCancel').addEventListener('click', function () { $('banDialog').close(); });
  $('banForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = $('banForm').elements;
    banTarget = f.nick.value.trim().replace(/^@/, '');
    if (!banTarget) { $('banErr').textContent = 'Впиши ник'; $('banErr').hidden = false; return; }
    api('POST', '/api/admin/users/' + encodeURIComponent(banTarget) + '/ban', { reason: f.reason.value, delete_reviews: f.delete_reviews.checked }).then(function () {
      $('banDialog').close(); toast('<b>' + esc(banTarget) + '</b> забанен'); return loadCommunity();
    }).catch(function (e) { if (e.message !== '401') { $('banErr').textContent = userErr(e); $('banErr').hidden = false; } });
  });

  /* ---------- живой поток: подтверждение, что сайт получил изменения ---------- */
  function setLive(state, text) { $('admLive').dataset.state = state; $('admLiveText').textContent = text; }
  function connect() {
    if (es) es.close();
    try { es = new EventSource(API + '/api/stream'); } catch (e) { setLive('retry', 'нет потока'); return; }
    es.onopen = function () { setLive('live', 'live'); };
    es.onerror = function () { setLive('retry', 'переподключение'); };
    es.addEventListener('projects', function (ev) {
      var d; try { d = JSON.parse(ev.data); } catch (e) { return; }
      setLive('live', 'live');
      var n = (d.projects || []).length;
      $('stSync').textContent = n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'проект' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? 'проекта' : 'проектов');
      $('stSync').parentNode.dataset.ok = 'true';
      if (pending) {
        $('stSyncNote').textContent = 'дошло за ' + Math.max(1, Math.round(performance.now() - pending.t0)) + ' мс';
        pending = null;
      } else {
        $('stSyncNote').textContent = 'синхронизировано';
      }
      if (token && d.version !== pubVersion) { pubVersion = d.version; load().catch(function () {}); }  // изменения из Telegram
    });
    es.addEventListener('posts', function () { if (token) load().catch(function () {}); });
  }
})();
