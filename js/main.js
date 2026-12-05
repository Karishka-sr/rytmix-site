/* Rytmix — shared UI behaviour */
(function () {
  'use strict';

  /* Mobile nav */
  var toggle = document.querySelector('[data-nav-toggle]');
  var links = document.getElementById('navlinks');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.getAttribute('data-open') === 'true';
      links.setAttribute('data-open', String(!open));
      toggle.setAttribute('aria-expanded', String(!open));
    });
  }

  /* FAQ accordion */
  document.querySelectorAll('[data-faq]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var answer = btn.parentElement.querySelector('.faq-item__a');
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      if (answer) answer.setAttribute('data-open', String(!open));
    });
  });

  /* Scroll reveal */
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.setAttribute('data-visible', 'true');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach(function (el) {
      io.observe(el);
    });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) {
      el.setAttribute('data-visible', 'true');
    });
  }
})();

/* ---------- Живой счёт очков в hero ---------- */
(function () {
  var el = document.getElementById('heroScore');
  if (!el) return;
  var score = 1280400;
  var fmt = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  setInterval(function () {
    var beat = [300, 300, 100, 300, 50, 300, 100, 300][Math.floor(Math.random() * 8)];
    score += beat;
    el.textContent = fmt(score);
  }, 650);
})();

/* ---------- Плавающий BoyKisser со случайными советами ---------- */
(function () {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bk-float';
  btn.setAttribute('aria-label', 'BoyKisser — случайный совет');
  btn.innerHTML = '<img src="./assets/bk/cat.png" alt="" width="56" height="43" loading="lazy">';

  var bubble = document.createElement('div');
  bubble.className = 'bk-float__bubble';
  bubble.hidden = true;

  var tips = [
    'пссс… тебе нравятся ритм-игры, да? :Р',
    'комбо не роняй — я слежу >:3',
    '300 — это не оценка, это стиль жизни',
    'на странице «Мемы» меня очень много. заходи, да?',
    'хочешь демо? жми «Играть в демо» на главной!',
    'расскажи про Rytmix другу — мне будет приятно (◕‿◕)',
    'кольцо сближения почти коснулось круга… жми!',
    'я котик из интернета, но верю в твой ранг SS',
    'v1.7 уже на подходе, я подглядывал в новости',
    'ты классный игрок, это факт. продолжаем :Р'
  ];
  var last = -1;

  btn.addEventListener('click', function () {
    var i;
    do { i = Math.floor(Math.random() * tips.length); } while (i === last);
    last = i;
    bubble.textContent = tips[i];
    bubble.hidden = false;
    btn.classList.add('bk-float--talking');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () {
      bubble.hidden = true;
      btn.classList.remove('bk-float--talking');
    }, 4200);
  });

  document.body.appendChild(bubble);
  document.body.appendChild(btn);
})();

/* ---------- Страница мемов: +300 за клик ---------- */
(function () {
  if (!document.getElementById('page-memes')) return;
  document.addEventListener('click', function (e) {
    if (e.target.closest('a, button')) return;
    var pop = document.createElement('span');
    pop.className = 'score-pop';
    pop.textContent = '+300';
    pop.style.left = (e.clientX - 20) + 'px';
    pop.style.top = (e.clientY - 30) + 'px';
    document.body.appendChild(pop);
    setTimeout(function () { pop.remove(); }, 900);
  });
})();
