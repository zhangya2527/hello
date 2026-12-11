(function () {
  'use strict';
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('fx');
  var treeSvg = document.getElementById('treeSvg');
  var treeLayer = document.getElementById('treeLayer');
  var treeReflect = document.getElementById('treeReflect');
  var headline = document.getElementById('headline');
  var merryWrap = document.getElementById('merryWrap');
  var codeDeco = document.getElementById('codeDeco');
  var yearWrap = document.getElementById('yearWrap');
  var flashEl = document.getElementById('flash');
  var cityLights = document.getElementById('cityLights');
  var btnPause = document.getElementById('btnPause');
  var btnReplay = document.getElementById('btnReplay');
  var statusEl = document.getElementById('status');
  var spiral1 = document.getElementById('spiral1');
  var spiral2 = document.getElementById('spiral2');
  var detailEls = [].slice.call(document.querySelectorAll('[data-u]'));

  var ctx = null;
  try { ctx = canvas.getContext ? canvas.getContext('2d') : null; } catch (e) { ctx = null; }
  var hasCanvas = !!ctx;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = !!(reduceMQ && reduceMQ.matches);
  var staticMode = reduce || !hasCanvas;   // 完整静态画面降级
  var userStarted = false;

  var TAU = Math.PI * 2;
  var T = 19;                 // 一次性线性时间轴总长（秒）
  var W = 1, HH = 1, S = 1, horizon = 1, dpr = 1;
  var TG = { s: 1, ox: 0, oy: 0 };
  var t = 0, playing = false, ended = false, raf = 0, last = 0;
  var fired = {};
  var sparks = [], sparkPool = [], spiral = [], digitParts = [];
  var currentDigit = null, digCanvas = null, digCtx = null;
  var len1 = 0, len2 = 0;

  // 与生成好的 SVG 完全一致的螺旋几何（viewBox 0 0 400 520）
  var CX = 200, BASE_Y = 434, H = 380, BASE_R = 176, TURNS = 7.2, SQ = 0.30;
  function helix(u, ph) {
    var r = BASE_R * (1 - u) + 1.5, a = u * TAU * TURNS + ph;
    return { x: CX + r * Math.cos(a), y: BASE_Y - u * H + r * Math.sin(a) * SQ };
  }
  function toStage(p) { return { x: TG.ox + p.x * TG.s, y: TG.oy + p.y * TG.s }; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smooth(a, b, x) { var u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
  function lerp(a, b, u) { return a + (b - a) * u; }

  // 预渲染光点精灵：金 / 白 / 红 / 紫 / 青 / 绿
  var PALETTE = ['#ffd76a', '#fff6cf', '#ff6b7f', '#b98bff', '#66eaff', '#a9f5c8'];
  var sprites = [];
  if (hasCanvas) {
    sprites = PALETTE.map(function (color) {
      var s = document.createElement('canvas'); s.width = s.height = 64;
      var c = s.getContext('2d');
      var g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.18, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      return s;
    });
  }
  function dot(x, y, d, ci, a) {
    if (!sprites.length || a <= 0.003 || d <= 0) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(sprites[ci % sprites.length], x - d / 2, y - d / 2, d, d);
  }

  // ---------- 第一幕：沿螺旋上升并汇聚树尖的金色粒子 ----------
  function mkSpiral() {
    return {
      start: Math.random() * 6.2, dur: 3.4 + Math.random() * 2.4, gap: Math.random() * 1.1,
      phase: Math.random() * TAU, ci: Math.random() < .75 ? 0 : 1,
      size: 2 + Math.random() * 2.4, alpha: .55 + Math.random() * .45,
      jx: (Math.random() - .5) * 9, jy: (Math.random() - .5) * 9
    };
  }
  function resetSpiral() {
    for (var i = 0; i < spiral.length; i++) {
      spiral[i].start = Math.random() * 6.2;
      spiral[i].phase = Math.random() * TAU;
    }
  }
  function drawSpiral(t) {
    var act = 1 - smooth(9.9, 10.75, t);
    if (act <= 0) return;
    var stream = .16 + .84 * (1 - smooth(6.1, 7.7, t));   // 成形后趋于定格
    for (var i = 0; i < spiral.length; i++) {
      var p = spiral[i];
      if (t < p.start) continue;
      var u = (t - p.start) / p.dur;
      if (u > 1) { p.start = t + p.gap; p.phase = Math.random() * TAU; continue; }
      var q = toStage(helix(u, p.phase));
      var env = smooth(0, .06, u) * (1 - smooth(.88, 1, u));
      var a = p.alpha * env * stream * act;
      var d = p.size * 7 * (.7 + .5 * (1 - u)) * S + 3;
      dot(q.x + p.jx * S, q.y + p.jy * S, d, p.ci, a);
      var q2 = toStage(helix(Math.max(0, u - .012), p.phase));
      dot(q2.x + p.jx * S, q2.y + p.jy * S, d * .7, p.ci, a * .35);
      // 水面倒影：把树身光点镜像到海面
      var ryf = horizon + (horizon - q.y) * .5;
      if (q.y < horizon && ryf < HH * 1.03) dot(q.x, ryf, d * .72, p.ci, a * .24);
    }
    var flare = smooth(6.4, 7.05, t) * (1 - smooth(7.2, 8.6, t));
    if (flare > .001) {
      var st = toStage({ x: CX, y: 42 });
      dot(st.x, st.y, 90 * S + 40, 0, flare * .5 * act);
    }
  }

  // ---------- 拖尾流星 ----------
  var METEORS = [
    { at: 2.3, x0: -.08, y0: .12, x1: .52, y1: .02, dur: .9 },
    { at: 4.9, x0: .62, y0: .06, x1: 1.08, y1: .26, dur: .85 },
    { at: 8.1, x0: -.05, y0: .34, x1: .46, y1: .14, dur: .95 }
  ];
  function drawMeteors(t) {
    for (var i = 0; i < METEORS.length; i++) {
      var m = METEORS[i], p = (t - m.at) / m.dur;
      if (p < 0 || p > 1) continue;
      var e = p * p * (3 - 2 * p);
      var x = lerp(m.x0, m.x1, e) * W, y = lerp(m.y0, m.y1, e) * HH;
      var dx = (m.x1 - m.x0) * W, dy = (m.y1 - m.y0) * HH;
      var L = Math.sqrt(dx * dx + dy * dy) || 1, tail = Math.min(W, HH) * .22;
      var tx = x - dx / L * tail, ty = y - dy / L * tail;
      var g = ctx.createLinearGradient(tx, ty, x, y);
      g.addColorStop(0, 'rgba(255,215,120,0)');
      g.addColorStop(.65, 'rgba(255,225,150,.22)');
      g.addColorStop(1, 'rgba(255,255,230,.85)');
      ctx.globalAlpha = Math.sin(Math.PI * p);
      ctx.strokeStyle = g; ctx.lineWidth = 2.2 * S + .6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
      dot(x, y, 26 * S + 8, 1, Math.sin(Math.PI * p) * .8);
    }
  }

  // ---------- 光弧转场 ----------
  function drawTransition(t) {
    var a = 9.95, b = 11.0;
    if (t < a || t > b) return;
    var p = (t - a) / (b - a);
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    function arc() {
      ctx.beginPath(); ctx.moveTo(-20, HH * .68);
      ctx.quadraticCurveTo(W * .48, -HH * .12, W + 20, HH * .30);
    }
    ctx.strokeStyle = 'rgba(150,220,255,.10)'; ctx.lineWidth = 16 * S + 4;
    arc(); ctx.stroke();
    ctx.setLineDash([W * .28 + 60, W * 4]);
    ctx.lineDashOffset = -p * (W * 1.9);
    ctx.strokeStyle = 'rgba(255,240,190,.85)'; ctx.lineWidth = 3 * S + 1.2;
    arc(); ctx.stroke();
    ctx.setLineDash([]);
    var u = clamp(p, 0, 1), iu = 1 - u;
    var hx = iu * iu * (-20) + 2 * iu * u * (W * .48) + u * u * (W + 20);
    var hy = iu * iu * (HH * .68) + 2 * iu * u * (-HH * .12) + u * u * (HH * .30);
    dot(hx, hy, 90 * S + 30, 1, Math.sin(Math.PI * p) * .75);
  }

  // ---------- 金色粒子倒计时 3 / 2 / 1（含水面倒影） ----------
  var SLOTS = [['3', 11.0, 12.0], ['2', 12.0, 13.0], ['1', 13.0, 14.0]];
  function buildDigit(d) {
    if (!digCanvas) {
      digCanvas = document.createElement('canvas'); digCanvas.width = 220; digCanvas.height = 280;
      digCtx = digCanvas.getContext ? digCanvas.getContext('2d', { willReadFrequently: true }) : null;
    }
    if (!digCtx) return;
    digCtx.clearRect(0, 0, 220, 280);
    digCtx.fillStyle = '#fff';
    digCtx.font = 'bold 240px "DejaVu Serif", Georgia, serif';
    digCtx.textAlign = 'center'; digCtx.textBaseline = 'middle';
    digCtx.fillText(d, 110, 142);
    var data;
    try { data = digCtx.getImageData(0, 0, 220, 280).data; } catch (e) { return; }
    var pts = [];
    for (var y = 0; y < 280; y += 7) {
      for (var x = 0; x < 220; x += 7) {
        if (data[(y * 220 + x) * 4 + 3] > 110) pts.push([x - 110, y - 142]);
      }
    }
    for (var i = pts.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
    }
    var n = Math.min(110, pts.length);   // 沿用现有 110 粒子上限
    while (digitParts.length < n) digitParts.push({});
    digitParts.length = n;
    for (var k = 0; k < n; k++) {
      var q = digitParts[k], pt = pts[k];
      q.tx = pt[0]; q.ty = pt[1];
      q.sx = (Math.random() - .5) * W * .9;
      q.sy = (Math.random() - .5) * HH * .7;
      q.ci = Math.random() < .8 ? 0 : 1;
      q.w = 3 + Math.random() * 3;
    }
    currentDigit = d;
  }
  function drawCountdown(t) {
    var slot = null;
    for (var i = 0; i < SLOTS.length; i++) {
      if (t >= SLOTS[i][1] && t < SLOTS[i][2]) { slot = SLOTS[i]; break; }
    }
    if (!slot) return;
    var d = slot[0], local = (t - slot[1]) / (slot[2] - slot[1]);
    if (currentDigit !== d) buildDigit(d);
    var env = smooth(0, .14, local) * (1 - smooth(.72, 1, local));
    var ds = Math.min(W / 380, HH / 620), cy = HH * .55;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold ' + Math.round(240 * ds) + 'px "DejaVu Serif", Georgia, serif';
    ctx.globalAlpha = .42 * env;
    ctx.shadowColor = 'rgba(255,205,100,.85)'; ctx.shadowBlur = 26 * S + 8;
    ctx.fillText(d, W / 2, cy);
    ctx.shadowBlur = 0;
    var ry = horizon + (horizon - cy) * .55;
    ctx.save();
    ctx.translate(W / 2, ry); ctx.scale(1, -.5);
    ctx.globalAlpha = .12 * env;
    ctx.fillText(d, 0, 0);
    ctx.restore();
    var conv = smooth(0, .46, local), scatter = smooth(.72, 1, local);
    for (var k = 0; k < digitParts.length; k++) {
      var q = digitParts[k];
      var wob = (1 - conv) * 12 * S * Math.sin(t * 6 + k);
      var x = W / 2 + lerp(q.sx, q.tx * ds, conv) + wob + scatter * q.tx * ds * .25;
      var y = cy + lerp(q.sy, q.ty * ds, conv) + scatter * q.ty * ds * .18;
      var a = env * (.75 + .25 * Math.sin(t * 9 + k * 1.7));
      var sz = (q.w + 5) * S + 5;
      dot(x, y, sz, q.ci, a * .95);
      if (y < horizon) dot(x, horizon + (horizon - y) * .55, sz * .8, q.ci, a * .16);
    }
  }

  // ---------- 彩色球形 / 金色环形 / 瀑布烟花（含水面倒影） ----------
  var BURSTS = [
    { t: 14.05, x: .26, y: .34, c: 0, kind: 'sphere' },
    { t: 14.38, x: .70, y: .30, c: 2, kind: 'sphere' },
    { t: 14.72, x: .46, y: .25, c: 3, kind: 'sphere' },
    { t: 15.05, x: .80, y: .46, c: 4, kind: 'sphere' },
    { t: 15.38, x: .18, y: .44, c: 0, kind: 'sphere' },
    { t: 15.72, x: .60, y: .32, c: 3, kind: 'sphere' },
    { t: 16.05, x: .38, y: .42, c: 4, kind: 'sphere' },
    { t: 16.40, x: .50, y: .36, c: 0, kind: 'ring' },
    { t: 16.82, x: .28, y: .22, c: 0, kind: 'waterfall' },
    { t: 17.16, x: .72, y: .22, c: 0, kind: 'waterfall' },
    { t: 17.48, x: .50, y: .30, c: 0, kind: 'ring' },
    { t: 17.78, x: .50, y: .20, c: 0, kind: 'waterfall' }
  ];
  function spawnBurst(b) {
    var n = b.kind === 'sphere' ? 36 : 42;
    if (sparks.length + n > 220) n = Math.max(0, 220 - sparks.length);
    var x = b.x * W, y = b.y * HH;
    for (var i = 0; i < n; i++) {
      var s = sparkPool.pop() || {}, ang, sp;
      if (b.kind === 'sphere') {
        ang = Math.random() * TAU; sp = (155 + Math.random() * 55) * S;
        s.vx = Math.cos(ang) * sp; s.vy = Math.sin(ang) * sp - 18 * S;
        s.life = s.max = 1.15 + Math.random() * .6; s.g = 55 * S;
      } else if (b.kind === 'ring') {
        ang = (i / n) * TAU; sp = 215 * S;
        s.vx = Math.cos(ang) * sp; s.vy = Math.sin(ang) * sp * .86;
        s.life = s.max = 1.4 + Math.random() * .35; s.g = 40 * S;
      } else {
        s.vx = (Math.random() - .5) * 65 * S;
        s.vy = (55 + Math.random() * 120) * S;
        s.life = s.max = 1.5 + Math.random() * .7; s.g = 140 * S;
      }
      s.x = x + (Math.random() - .5) * 18 * S;
      s.y = y + (Math.random() - .5) * 14 * S;
      s.ci = (b.kind === 'waterfall' && Math.random() < .3) ? 1 : b.c;
      s.size = (b.kind === 'waterfall' ? 2.2 : 2.8) + Math.random() * 2.2;
      sparks.push(s);
    }
  }
  function drawSparks(t, dt) {
    for (var i = 0; i < BURSTS.length; i++) {
      if (t >= BURSTS[i].t && !fired[i]) { fired[i] = true; spawnBurst(BURSTS[i]); }
    }
    var fade = 1 - smooth(17.95, 18.9, t), drag = Math.pow(.986, dt * 60);
    for (var j = sparks.length - 1; j >= 0; j--) {
      var s = sparks[j];
      s.life -= dt;
      if (s.life <= 0 || s.y > HH * 1.12 || s.x < -W * .2 || s.x > W * 1.2) {
        sparkPool.push(s); sparks[j] = sparks[sparks.length - 1]; sparks.pop(); continue;
      }
      s.vx *= drag; s.vy = s.vy * drag + s.g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      var lr = s.life / s.max, a = fade * clamp(lr * 1.5, 0, 1) * .9;
      var d = (s.size * 3 + 2) * (.55 + .45 * lr) * S + 2;
      dot(s.x, s.y, d, s.ci, a);
      if (s.y < horizon) {
        dot(s.x, horizon + (horizon - s.y) * .45, d * .85, s.ci, a * .16);
      }
    }
  }
  // 每组烟花绽放瞬间的中心闪光
  function drawBurstFlashes(t) {
    for (var i = 0; i < BURSTS.length; i++) {
      var b = BURSTS[i], age = t - b.t;
      if (age < 0 || age > .42) continue;
      var k = 1 - age / .42;
      dot(b.x * W, b.y * HH, (110 * k + 24) * S + 12, b.c, k * .5);
    }
  }
  // 烟花在水面上的破碎倒影（横向光带，越远越淡）
  function drawWaterShimmer(t) {
    var fade = 1 - smooth(17.95, 18.9, t);
    for (var i = 0; i < BURSTS.length; i++) {
      var b = BURSTS[i], age = t - b.t;
      if (age < 0 || age > 1.8) continue;
      var a = (1 - age / 1.8) * fade * .28, x = b.x * W;
      for (var k = 0; k < 7; k++) {
        var yy = horizon + HH * (.012 + k * .028);
        var wd = HH * .105 * (1 - k / 8) * (b.kind === 'waterfall' ? 1.35 : 1)
               * (1 - age / 2.4) * (.72 + .28 * Math.abs(Math.sin(k * 2.3 + i)));
        ctx.globalAlpha = a * (1 - k / 8);
        ctx.fillStyle = PALETTE[b.c];
        ctx.fillRect(x - wd / 2 + Math.sin(k * 1.7 + i) * 5 * S, yy, Math.max(1, wd), 1.2 * S + .6);
      }
    }
  }

  // ---------- 时间轴驱动 ----------
  function renderDOM(t) {
    var g = smooth(.4, 6.9, t);
    if (len1) {
      spiral1.setAttribute('stroke-dasharray', len1);
      spiral2.setAttribute('stroke-dasharray', len2);
      spiral1.setAttribute('stroke-dashoffset', (len1 * (1 - g)).toFixed(1));
      spiral2.setAttribute('stroke-dashoffset', (len2 * (1 - g)).toFixed(1));
    }
    for (var i = 0; i < detailEls.length; i++) {
      var el = detailEls[i], u = parseFloat(el.getAttribute('data-u')) || 0;
      el.setAttribute('opacity', clamp((g - u * .82) * 5.5, 0, 1).toFixed(2));
    }
    var act1 = 1 - smooth(9.95, 10.75, t);
    treeLayer.style.opacity = act1.toFixed(3);
    treeReflect.style.opacity = (act1 * .7).toFixed(3);
    headline.style.opacity = (act1 * smooth(.15, 1.5, t)).toFixed(3);
    merryWrap.style.opacity = (act1 * smooth(1.0, 2.4, t)).toFixed(3);
    codeDeco.style.opacity = (act1 * .9 * smooth(0, 1.8, t)).toFixed(3);
    flashEl.style.opacity = (.62 * smooth(9.95, 10.42, t) * (1 - smooth(10.42, 10.95, t))).toFixed(3);
    cityLights.style.opacity = (.4 + .45 * smooth(10.3, 11.2, t)).toFixed(2);
    yearWrap.style.opacity = smooth(17.85, 18.55, t).toFixed(3);
  }
  function renderCanvas(t, dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, HH);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1;
    if (t < 10.8) { drawSpiral(t); drawMeteors(t); }
    drawTransition(t);
    drawCountdown(t);
    drawSparks(t, dt);
    if (t > 13.9 && t < 19) { drawBurstFlashes(t); drawWaterShimmer(t); }
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  function phaseOf(t) {
    if (t < 6.9)  return ['tree-grow', '第一幕：白色线框螺旋圣诞树由下往上生长，金色光粒子沿螺旋上升'];
    if (t < 9.95) return ['tree-hold', '第一幕：圣诞树已成形定格，树顶星与彩灯点亮'];
    if (t < 11.0) return ['transition', '转场：光弧划过，切换到跨年夜'];
    if (t < 12.0) return ['count-3', '第二幕：金色粒子倒计时 3'];
    if (t < 13.0) return ['count-2', '第二幕：金色粒子倒计时 2'];
    if (t < 14.0) return ['count-1', '第二幕：金色粒子倒计时 1'];
    if (t < 16.4) return ['fireworks-color', '第二幕：金、红、紫、青彩色球形烟花齐放'];
    if (t < 17.9) return ['fireworks-gold', '第二幕：金色环形与瀑布烟花，海面倒影'];
    return ['year-2027', '收尾：大号金色 2027 与水面倒影，淡出定格'];
  }
  function render(t, dt) {
    if (staticMode) { applyStatic(); return; }
    renderDOM(t);
    renderCanvas(t, dt);
    var ph = phaseOf(t);
    if (stage.dataset.phase !== ph[0]) { stage.dataset.phase = ph[0]; statusEl.textContent = ph[1]; }
  }
  function applyStatic() {
    spiral1.removeAttribute('stroke-dasharray'); spiral2.removeAttribute('stroke-dasharray');
    spiral1.setAttribute('stroke-dashoffset', '0'); spiral2.setAttribute('stroke-dashoffset', '0');
    for (var i = 0; i < detailEls.length; i++) detailEls[i].setAttribute('opacity', '1');
    treeLayer.style.opacity = '1'; treeReflect.style.opacity = '.7';
    headline.style.opacity = '1'; merryWrap.style.opacity = '1'; codeDeco.style.opacity = '.9';
    flashEl.style.opacity = '0'; cityLights.style.opacity = '.45'; yearWrap.style.opacity = '0';
    if (ctx) {
      ctx.clearRect(0, 0, W, HH);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1;
      for (var k = 0; k < 90; k++) {           // 静态画面也保留上升的金色光点
        var u = (k + .5) / 90, ph = (k * 2.39996) % TAU;
        var q = toStage(helix(u, ph));
        var sn = Math.sin(k * 2.1);
        var d = (10 + 6 * Math.sin(k * 1.3)) * S + 5;
        var a = .32 + .18 * sn * sn;
        dot(q.x, q.y, d, 0, a);
        var ryf = horizon + (horizon - q.y) * .5;
        if (q.y < horizon && ryf < HH * 1.03) dot(q.x, ryf, d * .72, 0, a * .24);
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    stage.dataset.phase = 'static';
    statusEl.textContent = '静态画面：完整的极光夜空与白色线框光螺旋圣诞树，可点击播放动画或重播。';
  }

  function finish() {
    render(T, 0);
    playing = false; ended = true;
    stage.dataset.phase = 'ended';
    statusEl.textContent = '动画结束并定格：金色 2027 与水面倒影。可点击重播。';
    sync();
  }
  function loop(now) {
    var dtRaw = last ? (now - last) / 1000 : 0;
    last = now;
    var dt = Math.min(dtRaw, .12);          // 物理步长上限，避免切标签回来后跳变
    if (playing) {
      // 时间轴按真实时钟线性推进：低帧率设备上仍约 19 秒结束
      t = Math.min(T, t + Math.min(dtRaw, .5));
      render(t, dt);
      if (t >= T) { finish(); return; }
    }
    raf = window.requestAnimationFrame(loop);
  }
  function sync() {
    var active = playing && !document.hidden;
    if (active && !raf) { last = 0; raf = window.requestAnimationFrame(loop); }
    if (!active && raf) { window.cancelAnimationFrame(raf); raf = 0; last = 0; }
    stage.classList.toggle('paused', !playing || staticMode);
    btnPause.disabled = false;
    if (staticMode) {
      btnPause.textContent = '播放动画'; btnPause.setAttribute('aria-pressed', 'false');
    } else if (ended) {
      btnPause.textContent = '已完成'; btnPause.disabled = true; btnPause.setAttribute('aria-pressed', 'false');
    } else {
      btnPause.textContent = playing ? '暂停' : '继续';
      btnPause.setAttribute('aria-pressed', String(!playing));
    }
  }
  function startFrom0() {
    staticMode = false; ended = false; t = 0; fired = {}; currentDigit = null;
    for (var i = 0; i < sparks.length; i++) sparkPool.push(sparks[i]);
    sparks.length = 0;
    resetSpiral();
    renderDOM(0);
    if (ctx) renderCanvas(0, 0);
    playing = true;
    stage.dataset.phase = '';   // 让首帧 render 写入分段状态文案
    sync();
  }
  function resize() {
    var r = stage.getBoundingClientRect();
    W = Math.max(1, r.width); HH = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);        // 沿用现有 DPR 上限
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(HH * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var tr = treeSvg.getBoundingClientRect();
    var sc = Math.min(tr.width / 400, tr.height / 520);
    TG.s = sc;
    TG.ox = tr.left - r.left + (tr.width - 400 * sc) / 2;
    TG.oy = tr.top - r.top + (tr.height - 520 * sc) / 2;
    S = Math.min(W, HH) / 800;
    horizon = HH * .78;
    var count = Math.min(110, Math.max(44, Math.round(W / 5)));   // 沿用现有粒子数上限
    while (spiral.length < count) spiral.push(mkSpiral());
    if (spiral.length > count) spiral.length = count;
    if (staticMode) applyStatic();
    else if (!playing) {
      render(t, 0);
      if (ended) {
        stage.dataset.phase = 'ended';
        statusEl.textContent = '动画结束并定格：金色 2027 与水面倒影。可点击重播。';
      }
    }
  }

  try {
    len1 = spiral1.getTotalLength ? spiral1.getTotalLength() : 0;
    len2 = spiral2.getTotalLength ? spiral2.getTotalLength() : 0;
  } catch (e) { len1 = len2 = 0; }

  btnPause.addEventListener('click', function () {
    userStarted = true;
    if (staticMode || ended) { startFrom0(); return; }
    playing = !playing; sync();
  });
  btnReplay.addEventListener('click', function () { userStarted = true; startFrom0(); });
  document.addEventListener('visibilitychange', sync);
  if (reduceMQ && reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function (e) {
      if (userStarted) return;
      if (e.matches) { staticMode = true; playing = false; resize(); sync(); }
      else { startFrom0(); }
    });
  }
  if (window.ResizeObserver) { new ResizeObserver(resize).observe(stage); }
  else { window.addEventListener('resize', resize); }

  resize();
  if (staticMode) { applyStatic(); }
  else { t = 0; playing = true; render(0, 0); }
  sync();
})();
