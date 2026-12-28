(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SIM_W = 220;
  var SIM_H = 92;
  var CELL_COUNT = SIM_W * SIM_H;
  var RGBA_LEN = CELL_COUNT * 4;
  var DAMPING = 0.976;

  var offscreen = document.createElement('canvas');
  offscreen.width = SIM_W;
  offscreen.height = SIM_H;
  var offCtx = offscreen.getContext('2d');
  var imageData = offCtx.createImageData(SIM_W, SIM_H);

  var exports = null;
  var prevPtr = 0;
  var currPtr = 0;
  var nextPtr = 0;
  var rgbaPtr = 0;

  var width = 660;
  var height = 270;
  var simTime = 0;
  var nextDropAt = 2.6;
  var dropPhase = 0;

  var running = !reducedMotion;
  var rafId = 0;
  var lastTs = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var displayFps = 0;

  var lastPointer = null;
  var pointerDown = false;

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
    var nextW = Math.max(240, Math.round(rect.width || 660));
    var nextH = Math.max(180, Math.round(rect.height || 270));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(nextW * dpr);
    canvas.height = Math.round(nextH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    width = nextW;
    height = nextH;

    if (exports) render();
  }

  function render() {
    if (!exports) return;
    exports.wl_render(currPtr, CELL_COUNT, rgbaPtr, RGBA_LEN, SIM_W, SIM_H, simTime, isLightTheme() ? 1 : 0);
    var src = new Uint8ClampedArray(exports.memory.buffer, rgbaPtr, RGBA_LEN);
    imageData.data.set(src);
    offCtx.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, width, height);
  }

  function stepOnce() {
    exports.wl_step(prevPtr, CELL_COUNT, currPtr, CELL_COUNT, nextPtr, CELL_COUNT, SIM_W, SIM_H, simTime, DAMPING);
    var tmp = prevPtr;
    prevPtr = currPtr;
    currPtr = nextPtr;
    nextPtr = tmp;
  }

  function disturbAt(clientX, clientY, radius, strength) {
    if (!exports) return;
    var rect = canvas.getBoundingClientRect();
    var gx = ((clientX - rect.left) / Math.max(rect.width, 1)) * (SIM_W - 1);
    var gy = ((clientY - rect.top) / Math.max(rect.height, 1)) * (SIM_H - 1);
    exports.wl_disturb(currPtr, CELL_COUNT, SIM_W, SIM_H, gx, gy, radius, strength);
    return { x: gx, y: gy };
  }

  function dropAmbientRipple() {
    dropPhase += 1.91;
    var gx = SIM_W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(dropPhase * 1.13)));
    var gy = SIM_H * (0.22 + 0.56 * (0.5 + 0.5 * Math.cos(dropPhase * 0.87)));
    exports.wl_disturb(currPtr, CELL_COUNT, SIM_W, SIM_H, gx, gy, 6.5, -0.55);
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

    if (simTime >= nextDropAt) {
      dropAmbientRipple();
      nextDropAt = simTime + 3.4 + (Math.sin(dropPhase * 2.3) + 1) * 1.1;
    }

    stepOnce();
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

  canvas.addEventListener('pointermove', function (ev) {
    if (!exports) return;
    var rect = canvas.getBoundingClientRect();
    var gx = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * (SIM_W - 1);
    var gy = ((ev.clientY - rect.top) / Math.max(rect.height, 1)) * (SIM_H - 1);
    var strength = pointerDown ? -0.95 : -0.46;
    var radius = pointerDown ? 7.0 : 5.2;

    if (lastPointer) {
      var dx = gx - lastPointer.x;
      var dy = gy - lastPointer.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var steps = Math.max(1, Math.min(6, Math.ceil(dist / 3.5)));
      for (var s = 1; s <= steps; s++) {
        var t = s / steps;
        exports.wl_disturb(currPtr, CELL_COUNT, SIM_W, SIM_H, lastPointer.x + dx * t, lastPointer.y + dy * t, radius, strength * 0.72);
      }
    } else {
      exports.wl_disturb(currPtr, CELL_COUNT, SIM_W, SIM_H, gx, gy, radius, strength);
    }
    lastPointer = { x: gx, y: gy };
    if (!running) render();
  });

  canvas.addEventListener('pointerleave', function () {
    lastPointer = null;
    pointerDown = false;
  });

  canvas.addEventListener('pointerup', function () {
    pointerDown = false;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    pointerDown = true;
    lastPointer = disturbAt(ev.clientX, ev.clientY, 9.5, -1.65) || null;
    if (!running) {
      stepOnce();
      render();
    }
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
    simTime = 0;
    nextDropAt = 2.6;
    exports.wl_init(prevPtr, CELL_COUNT, currPtr, CELL_COUNT, SIM_W, SIM_H);
    for (var i = 0; i < 6; i++) stepOnce();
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

  window.addEventListener('themechange', function () {
    if (exports) render();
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
        prevPtr = exports.blood_alloc(CELL_COUNT * 4, 16) >>> 0;
        currPtr = exports.blood_alloc(CELL_COUNT * 4, 16) >>> 0;
        nextPtr = exports.blood_alloc(CELL_COUNT * 4, 16) >>> 0;
        rgbaPtr = exports.blood_alloc(RGBA_LEN, 16) >>> 0;
        if (!prevPtr || !currPtr || !nextPtr || !rgbaPtr) {
          throw new Error('alloc failed');
        }

        exports.wl_init(prevPtr, CELL_COUNT, currPtr, CELL_COUNT, SIM_W, SIM_H);
        // Warm several steps so ripples already fan softly on first paint.
        for (var i = 0; i < 8; i++) stepOnce();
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
