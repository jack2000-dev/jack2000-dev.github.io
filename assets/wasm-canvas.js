(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLS = 44;
  var ROWS = 22;
  var VERT_COUNT = COLS * ROWS;
  var PULSE_LEN = 20;

  var exports = null;
  var pulsesPtr = 0;
  var outPtr = 0;

  var width = 680;
  var height = 270;
  var simTime = 0;
  var seed = 20261228;

  var running = !reducedMotion;
  var rafId = 0;
  var lastTs = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var displayFps = 0;

  var pointer = { x: 340, y: 135, active: false };

  function isLightTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  function updateStatus() {
    if (!exports) return;
    var fpsText = running ? (displayFps ? displayFps + ' fps' : 'running') : 'paused';
    statusEl.textContent = fpsText;
    toggleBtn.textContent = running ? 'pause' : 'play';
    toggleBtn.setAttribute('aria-pressed', String(!running));
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var nextW = Math.max(260, Math.round(rect.width || 680));
    var nextH = Math.max(200, Math.round(rect.height || 270));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(nextW * dpr);
    canvas.height = Math.round(nextH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    width = nextW;
    height = nextH;

    if (exports) computeAndRender(0);
  }

  function computeAndRender(dt) {
    if (!exports) return;
    exports.wl_project(
      pulsesPtr,
      PULSE_LEN,
      outPtr,
      VERT_COUNT * 4,
      COLS,
      ROWS,
      width,
      height,
      dt,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0
    );

    var verts = new Float32Array(exports.memory.buffer, outPtr, VERT_COUNT * 4);
    var light = isLightTheme();
    var bgHex = light ? '#ece5d8' : '#0e1420';

    // Clean backdrop with a whisper-soft horizon glow
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, width, height);

    var haze = ctx.createRadialGradient(
      width * 0.5, height * 0.34, 12,
      width * 0.5, height * 0.34, width * 0.55
    );
    if (light) {
      haze.addColorStop(0, 'rgba(9, 105, 218, 0.075)');
      haze.addColorStop(1, 'rgba(9, 105, 218, 0)');
    } else {
      haze.addColorStop(0, 'rgba(88, 166, 255, 0.14)');
      haze.addColorStop(1, 'rgba(88, 166, 255, 0)');
    }
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    // Draw ribbons back-to-front with solid occlusion fills for crisp 3D depth
    for (var r = 0; r < ROWS; r++) {
      var rowBase = r * COLS;
      var depth = verts[rowBase * 4 + 2];

      // 1. Trace smooth quadratic curve across the row
      ctx.beginPath();
      var x0 = verts[rowBase * 4];
      var y0 = verts[rowBase * 4 + 1];
      ctx.moveTo(x0, y0);
      for (var c = 1; c < COLS - 1; c++) {
        var b = (rowBase + c) * 4;
        var bn = (rowBase + c + 1) * 4;
        var mx = (verts[b] + verts[bn]) * 0.5;
        var my = (verts[b + 1] + verts[bn + 1]) * 0.5;
        ctx.quadraticCurveTo(verts[b], verts[b + 1], mx, my);
      }
      var lastB = (rowBase + COLS - 1) * 4;
      ctx.lineTo(verts[lastB], verts[lastB + 1]);

      // 2. Occlude hidden background waves cleanly below the ridge
      ctx.save();
      ctx.lineTo(verts[lastB] + 8, height + 4);
      ctx.lineTo(x0 - 8, height + 4);
      ctx.closePath();
      ctx.fillStyle = bgHex;
      ctx.fill();
      ctx.restore();

      // 3. Crisp perspective ribbon line
      var lineAlpha = 0.14 + depth * 0.62;
      ctx.strokeStyle = light
        ? 'rgba(28, 72, 128, ' + (lineAlpha * 0.85).toFixed(3) + ')'
        : 'rgba(121, 192, 255, ' + lineAlpha.toFixed(3) + ')';
      ctx.lineWidth = 0.72 + depth * 0.62;
      ctx.stroke();

      // 4. Crisp dot-matrix intersection nodes brightening on wave crests
      for (var d = 0; d < COLS; d++) {
        var db = (rowBase + d) * 4;
        var vx = verts[db];
        var vy = verts[db + 1];
        var elev = verts[db + 3];
        var crest = Math.max(0, elev);
        var rad = 0.72 + depth * 0.78 + crest * 0.62;
        var dotAlpha = Math.min(1, 0.20 + depth * 0.58 + crest * 0.38);

        if (light) {
          ctx.fillStyle = crest > 0.28
            ? 'rgba(9, 105, 218, ' + dotAlpha.toFixed(3) + ')'
            : 'rgba(42, 58, 78, ' + (dotAlpha * 0.78).toFixed(3) + ')';
        } else {
          ctx.fillStyle = crest > 0.28
            ? 'rgba(182, 232, 255, ' + dotAlpha.toFixed(3) + ')'
            : 'rgba(121, 192, 255, ' + (dotAlpha * 0.76).toFixed(3) + ')';
        }
        ctx.beginPath();
        ctx.arc(vx, vy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function frame(ts) {
    if (!running || document.hidden) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    simTime += dt;

    computeAndRender(dt);

    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 0.5) {
      displayFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
      updateStatus();
    }

    rafId = window.requestAnimationFrame(frame);
  }

  function startLoop() {
    if (running && exports && !rafId && !document.hidden) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(frame);
    }
    updateStatus();
  }

  function updatePointer(ev) {
    var rect = canvas.getBoundingClientRect();
    pointer.x = ev.clientX - rect.left;
    pointer.y = ev.clientY - rect.top;
    pointer.active = true;
  }

  canvas.addEventListener('pointermove', function (ev) {
    updatePointer(ev);
    if (!running && exports) computeAndRender(0);
  });

  canvas.addEventListener('pointerleave', function () {
    pointer.active = false;
    if (!running && exports) computeAndRender(0);
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    updatePointer(ev);
    var ux = (pointer.x / Math.max(width, 1)) * 2 - 1;
    var uz = (pointer.y / Math.max(height, 1)) * 2 - 1;
    exports.wl_pulse(pulsesPtr, PULSE_LEN, ux, uz, 1.0);
    if (!running) computeAndRender(0.08);
  });

  toggleBtn.addEventListener('click', function () {
    running = !running;
    if (running) {
      startLoop();
    } else if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
      updateStatus();
    } else {
      updateStatus();
    }
  });

  resetBtn.addEventListener('click', function () {
    if (!exports) return;
    seed = (seed + 104729) >>> 0;
    simTime = 0;
    exports.wl_init(pulsesPtr, PULSE_LEN, seed);
    computeAndRender(0);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!document.hidden && running) {
      startLoop();
    }
  });

  window.addEventListener('themechange', function () {
    if (exports) computeAndRender(0);
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 100);
  });

  function load() {
    if (typeof WebAssembly === 'undefined') {
      statusEl.textContent = 'unavailable';
      toggleBtn.disabled = true;
      resetBtn.disabled = true;
      return;
    }

    fetch('./assets/visual.wasm')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then(function (bytes) {
        return WebAssembly.instantiate(bytes, {});
      })
      .then(function (result) {
        exports = result.instance.exports;
        if (typeof exports.__wasm_call_ctors === 'function') {
          exports.__wasm_call_ctors();
        }
        pulsesPtr = exports.blood_alloc(PULSE_LEN * 4, 16) >>> 0;
        outPtr = exports.blood_alloc(VERT_COUNT * 16, 16) >>> 0;
        if (!pulsesPtr || !outPtr) throw new Error('alloc failed');

        exports.wl_init(pulsesPtr, PULSE_LEN, seed);
        resize();
        updateStatus();
        if (running) startLoop();
      })
      .catch(function () {
        statusEl.textContent = 'unavailable';
        toggleBtn.disabled = true;
        resetBtn.disabled = true;
      });
  }

  load();
}());
