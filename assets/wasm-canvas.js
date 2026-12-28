(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLS = 84;
  var ROWS = 22;
  var CELL_COUNT = COLS * ROWS;

  var GLYPH_MAP = {
    1: '✦',
    2: '·',
    3: '●'
  };

  var exports = null;
  var snowLen = 364;
  var snowPtr = 0;
  var charsPtr = 0;
  var stylesPtr = 0;
  var glowPtr = 0;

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

  var pointer = { x: COLS * 0.5, y: ROWS * 0.5, active: false };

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

  function colorFor(style, gNorm, light) {
    if (light) {
      // Crisp archival risograph winter card on warm paper (#ece5d8)
      switch (style) {
        case 1:  return { col: 'rgba(110, 128, 152, ' + (0.28 + gNorm * 0.42).toFixed(2) + ')', glow: 0 };
        case 2:  return { col: '#1c5940', glow: 0 };
        case 3:  return { col: '#287a58', glow: 0 };
        case 4:  return { col: '#5a8f7a', glow: 0 };
        case 5:  return { col: '#7a4f30', glow: 0 };
        case 6:  return { col: '#c27a00', glow: 6 };
        case 7:  return { col: '#b87400', glow: 4 * gNorm };
        case 8:  return { col: '#c42b38', glow: 4 * gNorm };
        case 9:  return { col: '#0969da', glow: 4 * gNorm };
        case 10: return { col: '#1a7f37', glow: 4 * gNorm };
        case 11: return { col: 'rgba(92, 114, 140, 0.42)', glow: 0 };
        case 12: return { col: 'rgba(72, 102, 138, 0.68)', glow: 0 };
        case 13: return { col: 'rgba(54, 86, 128, 0.88)', glow: 0 };
        case 14: return { col: 'rgba(110, 126, 145, ' + (0.45 + gNorm * 0.35).toFixed(2) + ')', glow: 0 };
        case 15: return { col: '#b87400', glow: 0 };
        case 16: return { col: '#b82532', glow: 0 };
        default: return { col: '#24292f', glow: 0 };
      }
    }

    // Cozy glowing winter midnight terminal (#0b111c)
    switch (style) {
      case 1:  return { col: 'rgba(195, 224, 255, ' + (0.28 + gNorm * 0.65).toFixed(2) + ')', glow: gNorm > 0.65 ? 5 : 0 };
      case 2:  return { col: '#1f5c43', glow: 0 };
      case 3:  return { col: '#2f8a63', glow: 0 };
      case 4:  return { col: 'rgba(130, 214, 182, ' + (0.62 + gNorm * 0.35).toFixed(2) + ')', glow: gNorm > 0.8 ? 4 : 0 };
      case 5:  return { col: '#946746', glow: 0 };
      case 6:  return { col: '#ffe27a', glow: 14 };
      case 7:  return { col: 'rgba(255, 214, 102, ' + (0.55 + gNorm * 0.45).toFixed(2) + ')', glow: 11 * gNorm };
      case 8:  return { col: 'rgba(255, 104, 122, ' + (0.55 + gNorm * 0.45).toFixed(2) + ')', glow: 11 * gNorm };
      case 9:  return { col: 'rgba(104, 224, 255, ' + (0.55 + gNorm * 0.45).toFixed(2) + ')', glow: 11 * gNorm };
      case 10: return { col: 'rgba(104, 245, 168, ' + (0.55 + gNorm * 0.45).toFixed(2) + ')', glow: 11 * gNorm };
      case 11: return { col: 'rgba(185, 212, 242, 0.34)', glow: 0 };
      case 12: return { col: 'rgba(215, 232, 252, 0.62)', glow: 0 };
      case 13: return { col: 'rgba(242, 248, 255, 0.92)', glow: 4 };
      case 14: return { col: 'rgba(195, 220, 248, ' + (0.42 + gNorm * 0.42).toFixed(2) + ')', glow: 0 };
      case 15: return { col: '#f5cb5c', glow: 4 };
      case 16: return { col: '#e85d6c', glow: 4 };
      default: return { col: '#e6edf3', glow: 0 };
    }
  }

  function computeAndRender(dt) {
    if (!exports) return;
    exports.wl_frame(
      snowPtr,
      snowLen,
      charsPtr,
      CELL_COUNT,
      stylesPtr,
      CELL_COUNT,
      glowPtr,
      CELL_COUNT,
      COLS,
      ROWS,
      dt,
      simTime,
      pointer.x,
      pointer.y,
      pointer.active ? 1.0 : 0.0
    );

    var chars = new Uint8Array(exports.memory.buffer, charsPtr, CELL_COUNT);
    var styles = new Uint8Array(exports.memory.buffer, stylesPtr, CELL_COUNT);
    var glow = new Uint8Array(exports.memory.buffer, glowPtr, CELL_COUNT);
    var light = isLightTheme();

    // Backdrop
    ctx.fillStyle = light ? '#ece5d8' : '#0b111c';
    ctx.fillRect(0, 0, width, height);

    // Subtle atmospheric halos behind the star topper and tree core
    if (!light) {
      var starHalo = ctx.createRadialGradient(
        width * 0.5, height * 0.14, 4,
        width * 0.5, height * 0.14, height * 0.34
      );
      starHalo.addColorStop(0, 'rgba(255, 224, 118, 0.22)');
      starHalo.addColorStop(1, 'rgba(255, 224, 118, 0)');
      ctx.fillStyle = starHalo;
      ctx.fillRect(0, 0, width, height);

      var treeHalo = ctx.createRadialGradient(
        width * 0.5, height * 0.56, 12,
        width * 0.5, height * 0.56, height * 0.58
      );
      treeHalo.addColorStop(0, 'rgba(56, 168, 120, 0.16)');
      treeHalo.addColorStop(1, 'rgba(56, 168, 120, 0)');
      ctx.fillStyle = treeHalo;
      ctx.fillRect(0, 0, width, height);
    } else {
      var paperHalo = ctx.createRadialGradient(
        width * 0.5, height * 0.45, 16,
        width * 0.5, height * 0.45, height * 0.65
      );
      paperHalo.addColorStop(0, 'rgba(255, 250, 238, 0.45)');
      paperHalo.addColorStop(1, 'rgba(255, 250, 238, 0)');
      ctx.fillStyle = paperHalo;
      ctx.fillRect(0, 0, width, height);
    }

    // Auto-fit crisp monospace grid inside viewport with clean padding
    var padX = 12;
    var padY = 8;
    var availW = Math.max(200, width - padX * 2);
    var availH = Math.max(160, height - padY * 2);
    var cellH = availH / ROWS;
    var cellW = availW / COLS;
    var fontSize = Math.min(cellH * 0.94, cellW / 0.61);
    var gridW = cellW * COLS;
    var gridH = cellH * ROWS;
    var startX = (width - gridW) * 0.5;
    var startY = (height - gridH) * 0.5;

    ctx.font = '500 ' + fontSize.toFixed(1) + 'px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Draw non-glowing glyphs first, then glowing star/ornament pass for razor clarity
    ctx.shadowBlur = 0;
    for (var y = 0; y < ROWS; y++) {
      var py = startY + (y + 0.5) * cellH;
      var row = y * COLS;
      for (var x = 0; x < COLS; x++) {
        var idx = row + x;
        var chCode = chars[idx];
        if (chCode === 32 || chCode === 0) continue;
        var st = styles[idx];
        var gNorm = glow[idx] / 255;
        var spec = colorFor(st, gNorm, light);
        if (spec.glow > 0.5) continue;

        ctx.fillStyle = spec.col;
        var glyph = GLYPH_MAP[chCode] || String.fromCharCode(chCode);
        ctx.fillText(glyph, startX + (x + 0.5) * cellW, py);
      }
    }

    // Selective bloom pass for topper star, ornaments, gifts, and foreground flakes
    for (var gy = 0; gy < ROWS; gy++) {
      var gpy = startY + (gy + 0.5) * cellH;
      var grow = gy * COLS;
      for (var gx = 0; gx < COLS; gx++) {
        var gidx = grow + gx;
        var gCode = chars[gidx];
        if (gCode === 32 || gCode === 0) continue;
        var gst = styles[gidx];
        var gg = glow[gidx] / 255;
        var gspec = colorFor(gst, gg, light);
        if (gspec.glow <= 0.5) continue;

        ctx.shadowColor = gspec.col;
        ctx.shadowBlur = gspec.glow;
        ctx.fillStyle = gspec.col;
        var gGlyph = GLYPH_MAP[gCode] || String.fromCharCode(gCode);
        ctx.fillText(gGlyph, startX + (gx + 0.5) * cellW, gpy);
      }
    }
    ctx.shadowBlur = 0;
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

  function toGrid(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * COLS,
      y: ((ev.clientY - rect.top) / Math.max(rect.height, 1)) * ROWS
    };
  }

  canvas.addEventListener('pointermove', function (ev) {
    var pos = toGrid(ev);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.active = true;
  });

  canvas.addEventListener('pointerleave', function () {
    pointer.active = false;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    var pos = toGrid(ev);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.active = true;
    exports.wl_burst(snowPtr, snowLen, COLS, ROWS, pos.x, pos.y);
    if (!running) computeAndRender(0.04);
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
    exports.wl_init(snowPtr, snowLen, COLS, ROWS, seed);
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
        snowLen = exports.wl_snow_len() >>> 0;
        snowPtr = exports.blood_alloc(snowLen * 4, 16) >>> 0;
        charsPtr = exports.blood_alloc(CELL_COUNT, 16) >>> 0;
        stylesPtr = exports.blood_alloc(CELL_COUNT, 16) >>> 0;
        glowPtr = exports.blood_alloc(CELL_COUNT, 16) >>> 0;
        if (!snowPtr || !charsPtr || !stylesPtr || !glowPtr) {
          throw new Error('alloc failed');
        }

        exports.wl_init(snowPtr, snowLen, COLS, ROWS, seed);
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
