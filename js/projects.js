/* Rytmix — живая доска проектов (SSE + запасной опрос) */
(function () {
  'use strict';
  var local = { localhost: 1, '127.0.0.1': 1, '[::1]': 1 };
  var raw = window.__API_BASE__ || '';
  var unresolved = raw.indexOf('__PORT_') === 0;
  var API = unresolved ? (local[location.hostname] ? '' : null) : raw;
  var board = document.getElementById('pjBoard');
  if (!board) return;

  var STATUS = { released: 'В релизе', dev: 'В разработке', paused: 'Отложено' };
  var KIND = { game: 'Игра', app: 'Приложение', site: 'Сайт', bot: 'Бот', other: 'Проект' };
  var ICONS = {
    game: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><rect x="2" y="6" width="20" height="12" rx="4"/>',
    app: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/>',
    other: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'
  };
  var els = {};          // slug -> element
  var data = {};         // slug -> project
  var filter = 'all';
  var firstLoad = true;
  var lastMsgAt = 0, lastServerTime = null, es = null, pollTimer = null, retryTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&' + 'amp;').replace(/</g, '&' + 'lt;').replace(/>/g, '&' + 'gt;').replace(/"/g, '&' + 'quot;');
  }
  function ago(iso) {
    if (!iso) return '';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'только что';
    if (s < 3600) return Math.floor(s / 60) + ' мин назад';
    if (s < 86400) return Math.floor(s / 3600) + ' ч назад';
    var d = Math.floor(s / 86400);
    return d < 30 ? d + ' дн назад' : new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }
  function fullDate(iso) {
    try { return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }

  /* «с кем разработка» хранится в desc строкой ::with::Текст */
  var WITH_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>';
  function splitDesc(desc) {
    var s = String(desc == null ? '' : desc);
    var m = s.match(/::with::([^\n]*)/);
    var w = m ? m[1].trim() : '';
    var clean = s.replace(/\s*::with::[^\n]*/, '').trim();
    return { desc: clean, with: w };
  }

  var TG_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.5 4.4 2.9 11.6c-1.3.5-1.3 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.1.8.7.8.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.2-15.2c.3-1.3-.5-1.9-1.4-1.4z"/></svg>';
  var ADM_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>';

  function cardHtml(p, open) {
    var le = p.last_event;
    var hist = (p.events || []).slice().reverse().map(function (e) {
      return '<li data-st="' + esc(e.status) + '"><b>' + esc(STATUS[e.status] || '') + '</b> · ' + (e.src === 'admin' ? 'вручную' : 'Telegram') +
        (e.text ? '<br>' + esc(e.text.length > 110 ? e.text.slice(0, 110) + '…' : e.text) : '') +
        '<time>' + esc(fullDate(e.date)) + '</time></li>';
    }).join('');
    var link = safeUrl(p.link);
    var postUrl = le && le.url ? le.url : '';
    var dw = splitDesc(p.desc);
    return '' +
      '<div class="pj-card__top">' +
      '<span class="pj-card__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[p.kind] || ICONS.other) + '</svg></span>' +
      '<div><h3 class="pj-card__name">' + esc(p.name) + '</h3>' +
      '<div class="pj-card__tags"><span class="pj-tag">' + esc(KIND[p.kind] || 'Проект') + '</span>' +
      (p.version ? '<span class="pj-tag pj-tag--ver">v' + esc(String(p.version).replace(/^v\s*/i, '')) + '</span>' : '') + '</div></div></div>' +
      (dw.desc ? '<p class="pj-card__desc">' + esc(dw.desc) + '</p>' : '') +
      (dw.with ? '<p class="pj-card__with">' + WITH_ICON + '<span>Разработка с:</span> <b>' + esc(dw.with) + '</b></p>' : '') +
      (le ? '<div class="pj-card__last"><time datetime="' + esc(le.date) + '" title="' + esc(fullDate(le.date)) + '" data-ago="' + esc(le.date) + '">' + esc(ago(le.date)) + '</time><span>' + esc(le.text || STATUS[le.status] || '') + '</span></div>' : '') +
      '<div class="pj-card__foot">' +
      '<span class="pj-src">' + (p.status_source === 'admin' ? ADM_ICON + 'статус от автора' : TG_ICON + 'из Telegram') + '</span>' +
      (postUrl ? '<a class="pj-link" href="' + esc(postUrl) + '" target="_blank" rel="noopener noreferrer">пост →</a>' : '') +
      (link ? '<a class="pj-link" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">открыть →</a>' : '') +
      (hist ? '<button class="pj-hist-btn" type="button" aria-expanded="' + (open ? 'true' : 'false') + '">История (' + p.events.length + ')</button>' : '') +
      '</div>' +
      (hist ? '<ol class="pj-hist">' + hist + '</ol>' : '');
  }

  function toast(html, status) {
    var box = document.getElementById('pjToasts');
    if (!box) return;
    var t = document.createElement('div');
    t.className = 'pj-toast';
    t.style.setProperty('--c', status === 'released' ? 'var(--pj-released)' : status === 'dev' ? 'var(--pj-dev)' : status === 'paused' ? 'var(--pj-paused)' : 'var(--color-primary)');
    t.innerHTML = html;
    box.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 320); }, 6000);
  }

  function setText(id, v) { var e = document.getElementById(id); if (e && e.textContent !== String(v)) e.textContent = v; }

  function updateCounts(counts, total) {
    setText('cntAll', total);
    setText('cntReleased', counts.released || 0);
    setText('cntDev', counts.dev || 0);
    setText('cntPaused', counts.paused || 0);
    ['released', 'dev', 'paused'].forEach(function (s) {
      var c = document.querySelector('[data-count="' + s + '"]');
      if (c) c.textContent = counts[s] || 0;
    });
  }

  function apply(snap) {
    var projects = snap.projects || [];
    var next = {};
    projects.forEach(function (p) { next[p.slug] = p; });
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // FLIP: запоминаем позиции до изменений
    var before = {};
    Object.keys(els).forEach(function (s) { before[s] = els[s].getBoundingClientRect(); });

    // удалённые
    Object.keys(els).forEach(function (s) {
      if (!next[s]) { els[s].remove(); delete els[s]; if (!firstLoad) toast('Проект <b>' + esc(data[s].name) + '</b> убран из списка'); }
    });

    var changed = [];
    projects.forEach(function (p) {
      var old = data[p.slug];
      var el = els[p.slug];
      var isNew = !el;
      if (isNew) {
        el = document.createElement('article');
        el.className = 'pj-card';
        el.dataset.slug = p.slug;
        el.addEventListener('click', function (ev) {
          var b = ev.target.closest('.pj-hist-btn');
          if (!b) return;
          var open = el.getAttribute('data-open') === 'true';
          el.setAttribute('data-open', String(!open));
          b.setAttribute('aria-expanded', String(!open));
        });
        els[p.slug] = el;
      }
      var open = el.getAttribute('data-open') === 'true';
      var sig = JSON.stringify([p.name, p.desc, p.status, p.status_source, p.version, p.link, p.updated, (p.events || []).length]);
      if (el.dataset.sig !== sig) {
        el.dataset.sig = sig;
        el.innerHTML = cardHtml(p, open);
      }
      el.dataset.status = p.status;
      var list = document.querySelector('[data-list="' + p.status + '"]');
      if (el.parentNode !== list) list.appendChild(el);
      if (!firstLoad) {
        if (isNew) { el.classList.add('is-new'); changed.push({ type: 'new', p: p }); }
        else if (old && old.status !== p.status) { el.classList.add('is-moved'); changed.push({ type: 'move', p: p, from: old.status }); }
        else if (old && old.updated !== p.updated) { changed.push({ type: 'upd', p: p }); }
      }
    });

    // порядок внутри колонок: свежие сверху
    ['released', 'dev', 'paused'].forEach(function (s) {
      var list = document.querySelector('[data-list="' + s + '"]');
      projects.filter(function (p) { return p.status === s; }).forEach(function (p) { list.appendChild(els[p.slug]); });
    });

    // FLIP-анимация перемещений
    if (!reduce) {
      Object.keys(els).forEach(function (s) {
        var b = before[s];
        if (!b) return;
        var a = els[s].getBoundingClientRect();
        var dx = b.left - a.left, dy = b.top - a.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          els[s].animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
        }
      });
    }
    setTimeout(function () { Object.keys(els).forEach(function (s) { els[s].classList.remove('is-new', 'is-moved'); }); }, 3200);

    changed.forEach(function (c) {
      if (c.type === 'new') toast('Новый проект: <b>' + esc(c.p.name) + '</b> · ' + STATUS[c.p.status], c.p.status);
      else if (c.type === 'move') toast('<b>' + esc(c.p.name) + '</b>: ' + STATUS[c.from] + ' → <b>' + STATUS[c.p.status] + '</b>', c.p.status);
      else toast('Обновление: <b>' + esc(c.p.name) + '</b>', c.p.status);
    });

    data = next;
    updateCounts(snap.counts || {}, projects.length);
    applyFilter();
    firstLoad = false;
    lastServerTime = snap.server_time;
    document.getElementById('pjError').hidden = true;
    renderMeta(snap);
  }

  function renderMeta(snap) {
    var tg = (snap && snap.tg) || {};
    var parts = ['канал проверяется каждые ' + (tg.poll_secs || 10) + ' с'];
    if (tg.error) parts.push('Telegram временно не отвечает, показываю последние данные');
    setText('pjMeta', parts.join(' · '));
  }

  function setLive(state, text) {
    var l = document.getElementById('pjLive');
    l.dataset.state = state;
    setText('pjLiveText', text);
  }

  function applyFilter() {
    board.dataset.filter = filter;
    document.querySelectorAll('.pj-chip').forEach(function (c) {
      c.setAttribute('aria-selected', String(c.dataset.filter === filter));
    });
  }
  document.getElementById('pjFilters').addEventListener('click', function (e) {
    var b = e.target.closest('.pj-chip');
    if (!b) return;
    filter = b.dataset.filter;
    applyFilter();
  });

  function showError() { document.getElementById('pjError').hidden = false; }

  function pollOnce() {
    if (API === null) return;
    fetch(API + '/api/projects', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) { lastMsgAt = Date.now(); apply(d); } else throw 0; })
      .catch(showError);
  }
  function startPolling() { if (!pollTimer) { pollOnce(); pollTimer = setInterval(pollOnce, 8000); } }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function connect() {
    if (API === null) { setLive('retry', 'нет связи'); showError(); return; }
    if (!window.EventSource) { setLive('retry', 'опрос'); startPolling(); return; }
    try { es = new EventSource(API + '/api/stream'); } catch (e) { startPolling(); return; }
    es.onopen = function () { setLive('live', 'live'); stopPolling(); };
    es.addEventListener('projects', function (ev) {
      try { var d = JSON.parse(ev.data); lastMsgAt = Date.now(); setLive('live', 'live'); stopPolling(); apply(d); } catch (e) { /* пропускаем битый пакет */ }
    });
    es.onerror = function () {
      setLive('retry', 'переподключение');
      startPolling();           // пока поток восстанавливается — обновляемся опросом
    };
  }

  // «N мин назад» обновляются сами
  setInterval(function () {
    document.querySelectorAll('[data-ago]').forEach(function (t) { t.textContent = ago(t.getAttribute('data-ago')); });
  }, 15000);

  // стартовый снимок сразу (не ждём SSE), затем живой поток
  pollOnce();
  connect();
})();
