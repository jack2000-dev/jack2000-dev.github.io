(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var PARTICLE_COUNT = 165;
  var LINK_DIST = 78;
  var LINK_DIST2 = LINK_DIST * LINK_DIST;

  var exports = null;
  var bufPtr = 0;
  var bufLen = 0;
  var stride = 5;
  var width = 660;
  var height = 270;
  var simTime = 0;
  var seed = 20261228;
  var rawKB = '—';

  var running = !reducedMotion;
  var rafId = 0;
  var lastTs = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var displayFps = 0;

  var pointer = { x: 0, y: 0, active: false };
  var ripples = [];

  function palette() {
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    if (dark) {
      return {
        bg: '#0f141e',
        lineRgb: '121, 192, 255',
        nodeBaseRgb: '139, 148, 158',
        nodeHotRgb: '121, 192, 255',
        rippleRgb: '121, 192, 255',
        lineAlpha: 0.24,
        grid: 'rgba(139, 148, 158, 0.045)'
      };
    }
    return {
      bg: '#ebe4d8',
      lineRgb: '9, 105, 218',
      nodeBaseRgb: '87, 96, 106',
      nodeHotRgb: '9, 105, 218',
      rippleRgb: '9, 105, 218',
      lineAlpha: 0.20,
      grid: 'rgba(36, 41, 47, 0.045)'
    };
  }

  function updateStatus() {
    if (!exports) return;
    var fpsText = running ? (displayFps ? displayFps + ' fps' : 'running') : 'paused';
    statusEl.textContent = 'blood → wasm · ' + rawKB + ' KB · ' + fpsText;
    toggleBtn.textContent = running ? 'pause' : 'play';
    toggleBtn.setAttribute('aria-pressed', String(!running));
  }

  function resize(reinit) {
    var rect = canvas.getBoundingClientRect();
    var nextW = Math.max(240, Math.round(rect.width || 660));
    var nextH = Math.max(200, Math.round(rect.height || 270));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(nextW * dpr);
    canvas.height = Math.round(nextH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var changed = Math.abs(nextW - width) > 24 || Math.abs(nextH - height) > 24;
    width = nextW;
    height = nextH;

    if (exports && (reinit || changed)) {
      exports.wl_init(bufPtr, bufLen, width, height, seed >>> 0);
      if (reducedMotion) {
        for (var i = 0; i < 8; i++) {
          exports.wl_step(bufPtr, bufLen, width, height, 0.016, i * 0.016, 0, 0, 0);
        }
      }
      render();
    }
  }

  function render() {
    if (!exports) return;
    var view = new Float32Array(exports.memory.buffer, bufPtr, bufLen);
    var p = palette();

    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle hairline coordinate grid for an editorial instrument feel.
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    var gridStep = 44;
    for (var gx = gridStep; gx < width; gx += gridStep) {
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, height);
    }
    for (var gy = gridStep; gy < height; gy += gridStep) {
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(width, gy + 0.5);
    }
    ctx.stroke();

    // Expanding click ripples.
    for (var r = ripples.length - 1; r >= 0; r--) {
      var rp = ripples[r];
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(' + p.rippleRgb + ', ' + (rp.alpha * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    // Proximity edges between particles.
    ctx.lineWidth = 0.85;
    for (var i = 0; i < PARTICLE_COUNT; i++) {
      var bi = i * stride;
      var xi = view[bi];
      var yi = view[bi + 1];
      var ei = view[bi + 4];
      for (var j = i + 1; j < PARTICLE_COUNT; j++) {
        var bj = j * stride;
        var dx = xi - view[bj];
        var dy = yi - view[bj + 1];
        var d2 = dx * dx + dy * dy;
        if (d2 < LINK_DIST2) {
          var t = 1 - Math.sqrt(d2) / LINK_DIST;
          var eBoost = 0.55 + (ei + view[bj + 4]) * 0.45;
          var alpha = Math.min(0.62, t * t * p.lineAlpha * eBoost * 1.45);
          ctx.strokeStyle = 'rgba(' + p.lineRgb + ', ' + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(xi, yi);
          ctx.lineTo(view[bj], view[bj + 1]);
          ctx.stroke();
        }
      }
    }

    // Particle nodes.
    for (var k = 0; k < PARTICLE_COUNT; k++) {
      var bk = k * stride;
      var x = view[bk];
      var y = view[bk + 1];
      var e = view[bk + 4];
      var radius = 1.15 + e * 1.55;
      var useHot = e > 0.32;
      ctx.fillStyle = useHot
        ? 'rgba(' + p.nodeHotRgb + ', ' + (0.42 + e * 0.55).toFixed(3) + ')'
        : 'rgba(' + p.nodeBaseRgb + ', ' + (0.42 + e * 0.35).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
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

    exports.wl_step(
      bufPtr,
      bufLen,
      width,
      height,
      dt,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0
    );

    for (var r = ripples.length - 1; r >= 0; r--) {
      var rp = ripples[r];
      rp.radius += dt * 210;
      rp.alpha -= dt * 1.35;
      if (rp.alpha <= 0) ripples.splice(r, 1);
    }

    render();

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

  function pointerCoords(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  canvas.addEventListener('pointermove', function (ev) {
    var pos = pointerCoords(ev);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.active = true;
  });

  canvas.addEventListener('pointerleave', function () {
    pointer.active = false;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    var pos = pointerCoords(ev);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.active = true;
    exports.wl_impulse(bufPtr, bufLen, pos.x, pos.y, 175, 115);
    ripples.push({ x: pos.x, y: pos.y, radius: 6, alpha: 1 });
    if (!running) render();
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
    ripples.length = 0;
    exports.wl_init(bufPtr, bufLen, width, height, seed);
    if (!running) {
      for (var i = 0; i < 6; i++) {
        exports.wl_step(bufPtr, bufLen, width, height, 0.016, i * 0.016, 0, 0, 0);
      }
    }
    render();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!document.hidden && running) {
      startLoop();
    }
  });

  // Re-render colors immediately when the page theme switches.
  window.addEventListener('themechange', function () {
    if (exports) render();
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resize(false);
    }, 120);
  });

  function loadWasm() {
    if (typeof WebAssembly === 'undefined') {
      statusEl.textContent = 'WebAssembly unavailable in this browser';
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
        rawKB = (bytes.byteLength / 1024).toFixed(1);
        return WebAssembly.instantiate(bytes, {});
      })
      .then(function (result) {
        exports = result.instance.exports;
        if (typeof exports.__wasm_call_ctors === 'function') {
          exports.__wasm_call_ctors();
        }
        stride = exports.wl_stride() >>> 0;
        bufLen = PARTICLE_COUNT * stride;
        bufPtr = exports.blood_alloc(bufLen * 4, 16) >>> 0;
        if (!bufPtr) throw new Error('blood_alloc failed');

        resize(true);
        // Warm the initial frame so edges and energies look natural immediately.
        for (var i = 0; i < 10; i++) {
          exports.wl_step(bufPtr, bufLen, width, height, 0.016, i * 0.016, 0, 0, 0);
        }
        render();
        updateStatus();
        if (running) startLoop();
      })
      .catch(function (err) {
        statusEl.textContent = 'wasm failed to load (' + err.message + ')';
        toggleBtn.disabled = true;
        resetBtn.disabled = true;
      });
  }

  loadWasm();
}());
