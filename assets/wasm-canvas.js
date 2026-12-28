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
  var BLOB_COUNT = 16;

  var offscreen = document.createElement('canvas');
  offscreen.width = SIM_W;
  offscreen.height = SIM_H;
  var offCtx = offscreen.getContext('2d');
  var imageData = offCtx.createImageData(SIM_W, SIM_H);

  var exports = null;
  var stride = 6;
  var blobLen = BLOB_COUNT * stride;
  var blobsPtr = 0;
  var rgbaPtr = 0;

  var width = 660;
  var height = 270;
  var simTime = 0;
  var seed = 20261228;

  var running = !reducedMotion;
  var rafId = 0;
  var lastTs = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var displayFps = 0;

  var pointer = { x: SIM_W * 0.5, y: SIM_H * 0.5, active: false };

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
    exports.wl_render(
      blobsPtr,
      blobLen,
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
      blobsPtr,
      blobLen,
      SIM_W,
      SIM_H,
      dt,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0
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
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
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
    if (!running && exports) render();
  });

  canvas.addEventListener('pointerleave', function () {
    pointer.active = false;
    if (!running && exports) render();
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    updatePointer(ev);
    exports.wl_pulse(blobsPtr, blobLen, pointer.x, pointer.y, 44.0);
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
    exports.wl_init(blobsPtr, blobLen, SIM_W, SIM_H, seed);
    for (var i = 0; i < 8; i++) {
      simTime += 0.025;
      stepOnce(0.025);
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
        stride = exports.wl_blob_stride() >>> 0;
        blobLen = BLOB_COUNT * stride;
        blobsPtr = exports.blood_alloc(blobLen * 4, 16) >>> 0;
        rgbaPtr = exports.blood_alloc(RGBA_LEN, 16) >>> 0;
        if (!blobsPtr || !rgbaPtr) {
          throw new Error('alloc failed');
        }

        exports.wl_init(blobsPtr, blobLen, SIM_W, SIM_H, seed);
        // Warm initial frames so slime bridges already form organically on first paint.
        for (var i = 0; i < 12; i++) {
          simTime += 0.025;
          stepOnce(0.025);
        }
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
