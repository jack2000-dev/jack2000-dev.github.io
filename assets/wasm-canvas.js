(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLS = 84;
  var ROWS = 34;
  var GRID_N = COLS * ROWS;
  var MAX_SEGS = 12000;
  var PULSE_LEN = 20;

  var exports = null;
  var levelCount = 11;
  var pulsesPtr = 0;
  var fieldPtr = 0;
  var segsPtr = 0;
  var countsPtr = 0;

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

  function drawBackdrop(light) {
    ctx.fillStyle = light ? '#ece5d8' : '#0f1521';
    ctx.fillRect(0, 0, width, height);

    // Subtle archival survey crosshair ticks
    var step = 68;
    var arm = 3.5;
    ctx.strokeStyle = light ? 'rgba(36, 41, 47, 0.11)' : 'rgba(139, 148, 158, 0.13)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    for (var gx = step * 0.5; gx < width; gx += step) {
      for (var gy = step * 0.5; gy < height; gy += step) {
        var x = Math.round(gx) + 0.5;
        var y = Math.round(gy) + 0.5;
        ctx.moveTo(x - arm, y);
        ctx.lineTo(x + arm, y);
        ctx.moveTo(x, y - arm);
        ctx.lineTo(x, y + arm);
      }
    }
    ctx.stroke();

    // Soft ambient radial glow beneath pointer when sculpting
    if (pointer.active) {
      var glow = ctx.createRadialGradient(pointer.x, pointer.y, 4, pointer.x, pointer.y, 130);
      if (light) {
        glow.addColorStop(0, 'rgba(9, 105, 218, 0.08)');
        glow.addColorStop(1, 'rgba(9, 105, 218, 0)');
      } else {
        glow.addColorStop(0, 'rgba(121, 192, 255, 0.10)');
        glow.addColorStop(1, 'rgba(121, 192, 255, 0)');
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }
  }

  function computeAndRender(dt) {
    if (!exports) return;
    exports.wl_contours(
      pulsesPtr,
      PULSE_LEN,
      fieldPtr,
      GRID_N,
      segsPtr,
      MAX_SEGS * 4,
      countsPtr,
      levelCount,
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

    var segs = new Float32Array(exports.memory.buffer, segsPtr, MAX_SEGS * 4);
    var counts = new Uint32Array(exports.memory.buffer, countsPtr, levelCount);
    var light = isLightTheme();

    drawBackdrop(light);

    ctx.lineCap = 'round';
    var offset = 0;

    for (var lv = 0; lv < levelCount; lv++) {
      var n = counts[lv];
      if (n > 0) {
        var isMajor = lv % 3 === 0;
        var isSummit = lv >= levelCount - 2;

        if (light) {
          if (isSummit) {
            ctx.strokeStyle = 'rgba(9, 105, 218, 0.88)';
            ctx.lineWidth = 1.5;
          } else if (isMajor) {
            ctx.strokeStyle = 'rgba(9, 105, 218, 0.56)';
            ctx.lineWidth = 1.25;
          } else {
            ctx.strokeStyle = 'rgba(48, 64, 84, 0.24)';
            ctx.lineWidth = 0.85;
          }
        } else {
          if (isSummit) {
            ctx.strokeStyle = 'rgba(165, 224, 255, 0.92)';
            ctx.lineWidth = 1.5;
          } else if (isMajor) {
            ctx.strokeStyle = 'rgba(121, 192, 255, 0.66)';
            ctx.lineWidth = 1.25;
          } else {
            ctx.strokeStyle = 'rgba(121, 192, 255, 0.22)';
            ctx.lineWidth = 0.85;
          }
        }

        ctx.beginPath();
        for (var i = 0; i < n; i++) {
          var b = (offset + i) * 4;
          ctx.moveTo(segs[b], segs[b + 1]);
          ctx.lineTo(segs[b + 2], segs[b + 3]);
        }
        ctx.stroke();
        offset += n;
      }
    }

    // Crisp minimal pointer reticle when hovering
    if (pointer.active) {
      ctx.strokeStyle = light ? 'rgba(9, 105, 218, 0.55)' : 'rgba(165, 224, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pointer.x - 6, pointer.y);
      ctx.lineTo(pointer.x + 6, pointer.y);
      ctx.moveTo(pointer.x, pointer.y - 6);
      ctx.lineTo(pointer.x, pointer.y + 6);
      ctx.stroke();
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
    exports.wl_pulse(
      pulsesPtr,
      PULSE_LEN,
      pointer.x / Math.max(width, 1),
      pointer.y / Math.max(height, 1),
      0.95
    );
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
        levelCount = exports.wl_level_count() >>> 0;
        pulsesPtr = exports.blood_alloc(PULSE_LEN * 4, 16) >>> 0;
        fieldPtr = exports.blood_alloc(GRID_N * 4, 16) >>> 0;
        segsPtr = exports.blood_alloc(MAX_SEGS * 16, 16) >>> 0;
        countsPtr = exports.blood_alloc(levelCount * 4, 16) >>> 0;
        if (!pulsesPtr || !fieldPtr || !segsPtr || !countsPtr) {
          throw new Error('alloc failed');
        }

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
