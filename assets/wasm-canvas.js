(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var SIM_W = 216;
  var SIM_H = 90;
  var CELL_COUNT = SIM_W * SIM_H;
  var RGBA_LEN = CELL_COUNT * 4;

  var offscreen = document.createElement('canvas');
  offscreen.width = SIM_W;
  offscreen.height = SIM_H;
  var offCtx = offscreen.getContext('2d');
  var imageData = offCtx.createImageData(SIM_W, SIM_H);

  var exports = null;
  var stateLen = 0;
  var statePtr = 0;
  var rgbaPtr = 0;

  var width = 680;
  var height = 270;
  var simTime = 0;
  var seed = 20261228;
  var nextAmbientAt = 3.2;
  var ambientIdx = 0;

  var running = !reducedMotion;
  var rafId = 0;
  var lastTs = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var displayFps = 0;

  var lastPointer = null;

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
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    width = nextW;
    height = nextH;

    if (exports) render();
  }

  function render() {
    if (!exports) return;
    exports.wl_render(statePtr, stateLen, rgbaPtr, RGBA_LEN, SIM_W, SIM_H, isLightTheme() ? 1 : 0);
    var src = new Uint8ClampedArray(exports.memory.buffer, rgbaPtr, RGBA_LEN);
    imageData.data.set(src);
    offCtx.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, 0, 0, width, height);
  }

  function toGrid(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * SIM_W,
      y: ((ev.clientY - rect.top) / Math.max(rect.height, 1)) * SIM_H
    };
  }

  function dropInkBloom(gx, gy) {
    if (!exports) return;
    // Drop a rich sumi-e core plus 4 opposing vortex kicks so it blooms like ink in water
    exports.wl_splat(statePtr, stateLen, SIM_W, SIM_H, gx, gy, 0, 0, 12, 1.45, 0.95);
    for (var k = 0; k < 4; k++) {
      var ang = (k / 4) * Math.PI * 2 + simTime * 0.7;
      var ox = Math.cos(ang) * 5.0;
      var oy = Math.sin(ang) * 5.0;
      var fx = Math.cos(ang) * 20.0 - Math.sin(ang) * 14.0;
      var fy = Math.sin(ang) * 20.0 + Math.cos(ang) * 14.0;
      var a = k % 2 === 0 ? 0.95 : 0.25;
      var b = k % 2 === 0 ? 0.30 : 1.05;
      exports.wl_splat(statePtr, stateLen, SIM_W, SIM_H, gx + ox, gy + oy, fx, fy, 7.5, a, b);
    }
  }

  function injectAmbientPlume() {
    ambientIdx += 1;
    var side = ambientIdx % 2 === 0;
    var gx = side ? SIM_W * 0.16 : SIM_W * 0.84;
    var gy = SIM_H * (0.28 + 0.44 * (0.5 + 0.5 * Math.sin(ambientIdx * 2.1)));
    var fx = side ? 26.0 : -26.0;
    var fy = Math.cos(ambientIdx * 1.7) * 14.0;
    exports.wl_splat(
      statePtr,
      stateLen,
      SIM_W,
      SIM_H,
      gx,
      gy,
      fx,
      fy,
      11.0,
      side ? 1.1 : 0.45,
      side ? 0.4 : 1.15
    );
  }

  function frame(ts) {
    if (!running || document.hidden) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.032, Math.max(0.004, (ts - lastTs) / 1000));
    lastTs = ts;
    simTime += dt;

    if (simTime >= nextAmbientAt) {
      injectAmbientPlume();
      nextAmbientAt = simTime + 3.4;
    }

    exports.wl_step(statePtr, stateLen, SIM_W, SIM_H, dt, simTime);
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
    var pos = toGrid(ev);
    if (lastPointer) {
      var dx = pos.x - lastPointer.x;
      var dy = pos.y - lastPointer.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0.25) {
        var steps = Math.max(1, Math.min(5, Math.ceil(dist / 3.0)));
        var wave = 0.5 + 0.5 * Math.sin(simTime * 1.4);
        var amtA = (0.35 + wave * 0.45) / steps;
        var amtB = (0.35 + (1 - wave) * 0.45) / steps;
        var fx = Math.max(-34, Math.min(34, dx * 4.8));
        var fy = Math.max(-34, Math.min(34, dy * 4.8));
        for (var s = 1; s <= steps; s++) {
          var t = s / steps;
          exports.wl_splat(
            statePtr,
            stateLen,
            SIM_W,
            SIM_H,
            lastPointer.x + dx * t,
            lastPointer.y + dy * t,
            fx,
            fy,
            7.2,
            amtA,
            amtB
          );
        }
      }
    }
    lastPointer = pos;
    if (!running) {
      exports.wl_step(statePtr, stateLen, SIM_W, SIM_H, 0.016, simTime);
      render();
    }
  });

  canvas.addEventListener('pointerleave', function () {
    lastPointer = null;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    var pos = toGrid(ev);
    lastPointer = pos;
    dropInkBloom(pos.x, pos.y);
    if (!running) {
      exports.wl_step(statePtr, stateLen, SIM_W, SIM_H, 0.02, simTime);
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
    nextAmbientAt = 3.2;
    exports.wl_init(statePtr, stateLen, SIM_W, SIM_H, seed);
    for (var i = 0; i < 16; i++) {
      exports.wl_step(statePtr, stateLen, SIM_W, SIM_H, 0.02, i * 0.02);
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
        stateLen = exports.wl_state_len(SIM_W, SIM_H) >>> 0;
        statePtr = exports.blood_alloc(stateLen * 4, 16) >>> 0;
        rgbaPtr = exports.blood_alloc(RGBA_LEN, 16) >>> 0;
        if (!statePtr || !rgbaPtr) throw new Error('alloc failed');

        exports.wl_init(statePtr, stateLen, SIM_W, SIM_H, seed);
        // Warm initial frames so curling sumi-e ink plumes bloom immediately on load
        for (var i = 0; i < 18; i++) {
          exports.wl_step(statePtr, stateLen, SIM_W, SIM_H, 0.02, i * 0.02);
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
