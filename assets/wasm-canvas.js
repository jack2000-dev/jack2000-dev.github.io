(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SIM_W = 850;
  var SIM_H = 340;
  var CELL_COUNT = SIM_W * SIM_H;
  var RGBA_LEN = CELL_COUNT * 4;

  var offscreen = document.createElement('canvas');
  offscreen.width = SIM_W;
  offscreen.height = SIM_H;
  var offCtx = offscreen.getContext('2d');
  var imageData = offCtx.createImageData(SIM_W, SIM_H);

  var exports = null;
  var stateLen = 80;
  var statePtr = 0;
  var rgbaPtr = 0;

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

  var pointer = { x: SIM_W * 0.5, y: SIM_H * 0.5, active: false, down: false };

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
    var nextW = Math.max(240, Math.round(rect.width || 680));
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
    exports.wl_render(
      statePtr,
      stateLen,
      rgbaPtr,
      RGBA_LEN,
      SIM_W,
      SIM_H,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0,
      isLightTheme() ? 1 : 0
    );
    var src = new Uint8ClampedArray(exports.memory.buffer, rgbaPtr, RGBA_LEN);
    imageData.data.set(src);
    offCtx.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, width, height);
  }

  function stepOnce(dt) {
    exports.wl_step(
      statePtr,
      stateLen,
      SIM_W,
      SIM_H,
      dt,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0,
      pointer.down ? 1.0 : 0.0
    );
  }

  function updatePointer(ev) {
    var rect = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * SIM_W;
    pointer.y = ((ev.clientY - rect.top) / Math.max(rect.height, 1)) * SIM_H;
    pointer.active = true;
  }

  function frame(ts) {
    if (!running || document.hidden) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.04, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    simTime += dt;

    stepOnce(dt);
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
    updatePointer(ev);
    if (!running && exports) {
      stepOnce(0.016);
      render();
    }
  });

  canvas.addEventListener('pointerleave', function () {
    pointer.active = false;
    pointer.down = false;
    if (!running && exports) render();
  });

  canvas.addEventListener('pointerup', function () {
    pointer.down = false;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    updatePointer(ev);
    pointer.down = true;
    exports.wl_bounce(statePtr, stateLen, SIM_W, SIM_H, pointer.x, pointer.y);
    if (!running) {
      stepOnce(0.032);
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
    seed = (seed + 104729) >>> 0;
    simTime = 0;
    exports.wl_init(statePtr, stateLen, SIM_W, SIM_H, seed);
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
        stateLen = exports.wl_state_len() >>> 0;
        statePtr = exports.blood_alloc(stateLen * 4, 16) >>> 0;
        rgbaPtr = exports.blood_alloc(RGBA_LEN, 16) >>> 0;
        if (!statePtr || !rgbaPtr) {
          throw new Error('alloc failed');
        }

        exports.wl_init(statePtr, stateLen, SIM_W, SIM_H, seed);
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
