/* Rytmix — живая лента постов из Telegram-канала (в стиле TG-чата) */
(function () {
  'use strict';

  var localHostnames = { localhost: 1, '127.0.0.1': 1, '[::1]': 1 };
  var rawApiBase = window.__API_BASE__ || '';
  var unresolved = rawApiBase.indexOf('__PORT_') === 0;
  var API = unresolved ? '' : rawApiBase;

  var list = document.getElementById('posts-list');
  if (!list) return;
  var status = document.getElementById('posts-status');
  var compact = list.getAttribute('data-compact') === 'true';
  var limit = compact ? 3 : 50;
  var meta = { author: 'Rytmix :Р', avatar: null };

  var EYE_ICON = '<svg class="ic " width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  var CLIP_ICON = '<svg class="ic " width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&' + 'amp;')
      .replace(/</g, '&' + 'lt;')
      .replace(/>/g, '&' + 'gt;')
      .replace(/"/g, '&' + 'quot;');
  }

  function fmtDay(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    } catch (e) { return ''; }
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function reactionsHtml(p) {
    if (!p.reactions || !p.reactions.length) return '';
    return '<div class="tg-msg__reactions">' + p.reactions.map(function (r) {
      return '<span class="tg-reaction">' + esc(r.emoji) + ' <b>' + esc(r.count) + '</b></span>';
    }).join('') + '</div>';
  }

  function msgHtml(p) {
    var avatar = meta.avatar
      ? '<img class="tg-msg__avatar" src="' + esc(meta.avatar) + '" alt="" loading="lazy">'
      : '<span class="tg-msg__avatar tg-msg__avatar--fallback">R</span>';
    var photo = p.photo
      ? '<div class="tg-msg__photo"><img src="' + esc(p.photo) + '" alt="Фото из поста" loading="lazy"></div>'
      : '';
    var thumb = (!p.photo && p.video_thumb)
      ? '<div class="tg-msg__photo"><img src="' + esc(p.video_thumb) + '" alt="Превью видео" loading="lazy"></div>' : '';
    var doc = p.document ? '<p class="tg-msg__text">' + CLIP_ICON + ' ' + esc(p.document) + '</p>' : '';
    var quote = (p.reply && p.reply.text)
      ? '<a class="tg-msg__reply" href="https://t.me/NeonBeatt/' + esc(p.reply.id) + '" target="_blank" rel="noopener noreferrer" style="display:block;border-left:3px solid var(--color-primary);padding:2px 10px;margin:4px 0 8px;color:var(--color-text-muted);font-size:.82em;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">↩ ' + esc(p.reply.text) + '</a>' : '';
    var video = p.video ? '<span class="tg-msg__video">▶</span>' : '';
    var views = p.views ? '<span class="tg-msg__views">' + EYE_ICON + ' ' + esc(p.views) + '</span>' : '';
    var text = p.text
      ? '<p class="tg-msg__text">' + esc(p.text).replace(/\n/g, '<br>') + '</p>'
      : (p.document ? '' : '<p class="tg-msg__text tg-msg__text--muted">Пост с ' + (p.video ? 'видео' : 'фото') + ' — смотри в Telegram</p>');
    return '<article class="tg-msg">' +
      avatar +
      '<div class="tg-msg__col">' +
      '<div class="tg-msg__bubble">' +
      '<span class="tg-msg__author">' + esc(meta.author) + '</span>' +
      quote + photo + thumb + text + doc +
      '<span class="tg-msg__meta">' + views + video + '<time>' + esc(fmtTime(p.date)) + '</time></span>' +
      '</div>' +
      reactionsHtml(p) +
      '</div>' +
      '</article>';
  }

  function dayKey(iso) {
    try {
      var d = new Date(iso);
      return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
    } catch (e) { return ''; }
  }

  function render(posts) {
    if (!posts.length) {
      list.innerHTML = '<div class="feed-empty">Постов пока нет — загляни позже :Р</div>';
      return;
    }
    var html = '';
    var lastDay = '';
    posts.slice(0, limit).forEach(function (p) {
      var day = p.date ? dayKey(p.date) : '';
      if (day && day !== lastDay) {
        lastDay = day;
        html += '<div class="tg-day">' + esc(fmtDay(p.date)) + '</div>';
      }
      html += msgHtml(p);
    });
    list.innerHTML = html;
  }

  function fail() {
    list.innerHTML = '<div class="feed-empty">Не получилось загрузить посты. Попробуй обновить страницу или загляни прямо в <a class="text-link" href="https://t.me/NeonBeatt" target="_blank" rel="noopener noreferrer">канал @NeonBeatt</a>.</div>';
  }

  function load() {
    fetch(API + '/api/posts', { headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) throw new Error('bad response');
        if (d.author) meta.author = d.author;
        if (d.avatar) meta.avatar = d.avatar;
        render(d.posts || []);
        if (status) {
          status.textContent = 'обновлено в ' + new Date().toLocaleTimeString('ru-RU');
        }
      })
      .catch(fail);
  }

  load();
  setInterval(load, 15000);
  // мгновенное обновление: сервер сообщает о новом посте по живому потоку
  if (window.EventSource) {
    try {
      var es = new EventSource(API + '/api/stream');
      es.addEventListener('posts', function () { load(); });
    } catch (e) { /* остаётся обычный опрос */ }
  }
})();
