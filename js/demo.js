/* Rytmix — браузерное демо в стиле osu! */
(function () {
  'use strict';

  var canvas = document.getElementById('game');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');

  var W = canvas.width;   // 960
  var H = canvas.height; // 600
  var DPR = 1;

  var COLORS = ['#ff66aa', '#4cc9ff', '#7ee08a', '#ffb340'];
  var JUDGE = {
    '300': '#66ccff',
    '100': '#7ee08a',
    '50': '#ffb340',
    'MISS': '#ff5c6e',
  };

  var APPROACH_MS = 1400; // время от появления до идеального момента
  var TOTAL = 30;
  var R = 44; // радиус круга

  var state = {
    running: false,
    startTime: 0,
    circles: [],      // {n, x, y, t}
    results: [],     // {n, x, y, judge, t}
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: { '300': 0, '100': 0, '50': 0, MISS: 0 },
    spawnIdx: 0,
    lastSpawn: 0,
    ended: false,
  };

  /* ---------- Звук (WebAudio, простые бипы) ---------- */
  var audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  function beep(freq, dur, gain, type) {
    if (!audioCtx) return;
    try {
      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.12, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(g).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }

  /* ---------- Утилиты ---------- */

  function rand(a, b) { return a + Math.random() * (b - a); }

  function fmt(n) { return n.toLocaleString('ru-RU'); }

  function resetState() {
    state.circles = [];
    state.results = [];
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.hits = { '300': 0, '100': 0, '50': 0, MISS: 0 };
    state.spawnIdx = 0;
    state.lastSpawn = 0;
    state.ended = false;
  }

  function makeCircle(n, t) {
    var margin = R + 70;
    return {
      n: n,
      x: rand(margin, W - margin),
      y: rand(margin + 40, H - margin),
      t: t, // идеальное время нажатия
      color: COLORS[n % COLORS.length],
    };
  }

  /* ---------- Игровая логика ---------- */

  function accuracy() {
    var total = state.hits['300'] + state.hits['100'] + state.hits['50'] + state.hits.MISS;
    if (total === 0) return 100;
    var got = state.hits['300'] * 300 + state.hits['100'] * 100 + state.hits['50'] * 50;
    return (got / (total * 300)) * 100;
  }

  function judgeWindow(dt) {
    var ad = Math.abs(dt);
    if (ad <= 55) return '300';
    if (ad <= 110) return '100';
    if (ad <= 190) return '50';
    return null; // слишком рано — игнор
  }

  function addScore(judge) {
    if (judge === 'MISS') { state.combo = 0; return; }
    state.combo++;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    var base = judge === '300' ? 300 : judge === '100' ? 100 : 50;
    state.score += base + Math.floor(base * state.combo / 10);
  }

  function pointerAt(ev) {
    var rect = canvas.getBoundingClientRect();
    var scaleX = W / rect.width;
    var scaleY = H / rect.height;
    var cx = (ev.clientX - rect.left) * scaleX;
    var cy = (ev.clientY - rect.top) * scaleY;
    return { x: cx, y: cy };
  }

  function hitTest(cx, cy, now) {
    // ищем ближайший активный круг под курсором, ближайший к идеальному моменту
    var best = null;
    for (var i = 0; i < state.circles.length; i++) {
      var c = state.circles[i];
      var d = Math.hypot(c.x - cx, c.y - cy);
      if (d <= R * 1.35) {
        var j = judgeWindow(c.t - now);
        if (j && (!best || Math.abs(c.t - now) < Math.abs(best.c.t - now))) {
          best = { c: c, judge: j };
        }
      }
    }
    if (best) {
      var res = { n: best.c.n, x: best.c.x, y: best.c.y, judge: best.judge, t: performance.now() };
      state.results.push(res);
      state.hits[best.judge]++;
      addScore(best.judge);
      state.circles.splice(state.circles.indexOf(best.c), 1);
      beep(best.judge === '300' ? 880 : best.judge === '100' ? 660 : 520, 0.09, 0.1, 'triangle');
      return true;
    }
    return false;
  }

  /* ---------- Отрисовка ---------- */

  function drawCircle(c, now) {
    var age = now - (c.t - APPROACH_MS);
    var p = Math.min(Math.max(age / APPROACH_MS, 0), 1.4);
    var ringR = R * (3.2 - 2.2 * Math.min(p, 1));
    var alpha = c.t - now < -190 ? 0.25 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    // внешнее свечение
    ctx.shadowColor = c.color;
    ctx.shadowBlur = 24;

    // подходящее кольцо
    ctx.beginPath();
    ctx.arc(c.x, c.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // круг
    var grad = ctx.createRadialGradient(c.x - R * 0.3, c.y - R * 0.35, R * 0.1, c.x, c.y, R);
    grad.addColorStop(0, lighten(c.color));
    grad.addColorStop(1, c.color);
    ctx.beginPath();
    ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff';
    ctx.stroke();

    // номер
    ctx.fillStyle = '#fff';
    ctx.font = '700 26px "Russo One", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c.n), c.x, c.y + 1);
    ctx.restore();
  }

  function lighten(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.min(255, ((n >> 16) & 255) + 70);
    var g = Math.min(255, ((n >> 8) & 255) + 70);
    var b = Math.min(255, (n & 255) + 70);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawResults(now) {
    for (var i = state.results.length - 1; i >= 0; i--) {
      var r = state.results[i];
      var age = now - r.t;
      if (age > 600) break;
      var a = 1 - age / 600;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = JUDGE[r.judge];
      ctx.font = '700 24px "Russo One", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.judge === 'MISS' ? 'MISS' : r.judge, r.x, r.y - R - 12 - age * 0.03);
      ctx.restore();
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);

    // фон-сетка
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (var gx = 40; gx < W; gx += 40) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (var gy = 40; gy < H; gy += 40) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // активные круги
    for (var i = 0; i < state.circles.length; i++) {
      drawCircle(state.circles[i], now);
    }
    drawResults(now);

    // комбо в углу
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.font = '700 64px "Russo One", "Arial Black", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(state.combo + 'x', 20, H - 24);
    ctx.restore();
  }

  function updateHud() {
    var el;
    if ((el = document.getElementById('hudScore'))) el.textContent = fmt(state.score);
    if ((el = document.getElementById('hudCombo'))) el.textContent = state.combo + '×';
    if ((el = document.getElementById('hudAcc'))) el.textContent = accuracy().toFixed(1).replace('.', ',') + '%';
    if ((el = document.getElementById('hudLeft'))) {
      var left = state.spawnIdx < TOTAL ? TOTAL - state.spawnIdx : state.circles.length;
      el.textContent = left;
    }
  }

  /* ---------- Цикл ---------- */

  var raf = null;
  function loop() {
    var now = performance.now();
    if (state.running) {
      // спавн
      if (state.spawnIdx < TOTAL && now - state.lastSpawn > (state.spawnIdx < 10 ? 1150 : 950)) {
        state.spawnIdx++;
        state.circles.push(makeCircle(state.spawnIdx, now + APPROACH_MS));
        state.lastSpawn = now;
      }
      // миссы
      for (var i = state.circles.length - 1; i >= 0; i--) {
        var c = state.circles[i];
        if (now - c.t > 190) {
          state.results.push({ n: c.n, x: c.x, y: c.y, judge: 'MISS', t: now });
          state.hits.MISS++;
          state.combo = 0;
          beep(160, 0.12, 0.08, 'sawtooth');
          state.circles.splice(i, 1);
        }
      }
      // конец
      if (state.spawnIdx >= TOTAL && state.circles.length === 0 && !state.ended) {
        state.ended = true;
        finishGame();
      }
    }
    draw(now);
    updateHud();
    raf = requestAnimationFrame(loop);
  }

  function rank() {
    var a = accuracy();
    if (a === 100) return 'SS';
    if (a >= 95) return 'S';
    if (a >= 90) return 'A';
    if (a >= 80) return 'B';
    if (a >= 70) return 'C';
    return 'D';
  }

  function finishGame() {
    state.running = false;
    var r = rank();
    var acc = accuracy().toFixed(1).replace('.', ',');
    showOverlay(
      'Ранг ' + r,
      'Счёт: ' + fmt(state.score) + ' · Точность: ' + acc + '% · Макс. комбо: ' + state.maxCombo + '×\n' +
      '300: ' + state.hits['300'] + ' · 100: ' + state.hits['100'] + ' · 50: ' + state.hits['50'] + ' · Мисс: ' + state.hits.MISS,
      'Играть ещё раз'
    );
  }

  /* ---------- Оверлей ---------- */

  var overlay = document.getElementById('overlay');
  var ovTitle = document.getElementById('ovTitle');
  var ovText = document.getElementById('ovText');
  var ovBtn = document.getElementById('ovBtn');

  function showOverlay(title, text, btn) {
    ovTitle.textContent = title;
    ovText.textContent = text;
    ovBtn.textContent = btn;
    overlay.setAttribute('data-hidden', 'false');
  }

  function startGame() {
    ensureAudio();
    resetState();
    overlay.setAttribute('data-hidden', 'true');
    state.running = true;
    state.lastSpawn = 0;
    state.spawnIdx = 0;
    // первый круг сразу
    state.spawnIdx = 1;
    state.circles.push(makeCircle(1, performance.now() + APPROACH_MS));
    state.lastSpawn = performance.now();
  }

  ovBtn.addEventListener('click', startGame);

  canvas.addEventListener('pointerdown', function (ev) {
    if (!state.running) return;
    ev.preventDefault();
    var p = pointerAt(ev);
    hitTest(p.x, p.y, performance.now());
  });

  raf = requestAnimationFrame(loop);
})();
