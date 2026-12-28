(function () {
  var canvas = document.getElementById('wasm-canvas');
  var statusEl = document.getElementById('wasm-status');
  var toggleBtn = document.getElementById('wasm-toggle');
  var resetBtn = document.getElementById('wasm-reset');
  if (!canvas || !statusEl || !toggleBtn || !resetBtn) return;

  var ctx = canvas.getContext('2d');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var RING_OFFSET = 12;
  var DROP_OFFSET = 108;
  var DROP_COUNT = 4;

  var exports = null;
  var stateLen = 148;
  var ringCount = 24;
  var statePtr = 0;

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

  var pointer = { x: 340, y: 135, active: false, down: false };

  var STARS = [
    [0.07, 0.14, 1.3], [0.15, 0.30, 1.0], [0.23, 0.11, 1.5], [0.33, 0.25, 0.9],
    [0.42, 0.09, 1.1], [0.58, 0.12, 1.4], [0.66, 0.29, 0.9], [0.74, 0.10, 1.3],
    [0.82, 0.23, 1.0], [0.89, 0.34, 1.2], [0.94, 0.15, 0.9], [0.11, 0.50, 0.8],
    [0.91, 0.52, 0.9], [0.49, 0.21, 0.8]
  ];

  var MAGICULES = [
    [0.18, 0.14, 0.2, 0], [0.27, 0.21, 1.4, 1], [0.37, 0.17, 2.7, 0],
    [0.46, 0.24, 3.8, 1], [0.61, 0.19, 0.9, 1], [0.70, 0.15, 4.9, 0],
    [0.79, 0.23, 2.1, 1], [0.86, 0.16, 5.5, 0], [0.22, 0.11, 3.2, 1],
    [0.75, 0.13, 1.8, 0]
  ];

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

  function resize(reinit) {
    var rect = canvas.getBoundingClientRect();
    var nextW = Math.max(260, Math.round(rect.width || 680));
    var nextH = Math.max(200, Math.round(rect.height || 270));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(nextW * dpr);
    canvas.height = Math.round(nextH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var changed = Math.abs(nextW - width) > 20 || Math.abs(nextH - height) > 20;
    width = nextW;
    height = nextH;

    if (exports && (reinit || changed)) {
      exports.wl_init(statePtr, stateLen, width, height, seed >>> 0);
    }
    if (exports) render();
  }

  function drawCloud(cx, cy, s, light) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(-s * 0.82, s * 0.04, s * 0.34, Math.PI * 0.5, Math.PI * 1.62);
    ctx.arc(-s * 0.18, -s * 0.20, s * 0.50, Math.PI * 1.05, Math.PI * 1.88);
    ctx.arc(s * 0.46, -s * 0.04, s * 0.38, Math.PI * 1.15, Math.PI * 1.92);
    ctx.arc(s * 0.88, s * 0.12, s * 0.26, Math.PI * 1.35, Math.PI * 0.5);
    ctx.closePath();

    // Clean 2-tone cel cloud shading
    var grad = ctx.createLinearGradient(0, -s * 0.8, 0, s * 0.3);
    if (light) {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      grad.addColorStop(0.68, 'rgba(244, 250, 255, 0.94)');
      grad.addColorStop(1, 'rgba(216, 236, 250, 0.92)');
    } else {
      grad.addColorStop(0, 'rgba(46, 76, 120, 0.42)');
      grad.addColorStop(1, 'rgba(24, 44, 78, 0.18)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  function drawSparkle(x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBackdrop(light, floorY, cx, cy, br, squish) {
    if (light) {
      // Bright Tensura daytime sky
      var sky = ctx.createLinearGradient(0, 0, 0, floorY);
      sky.addColorStop(0, '#7cc6f8');
      sky.addColorStop(0.58, '#bde5fc');
      sky.addColorStop(1, '#eaf6fc');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, floorY + 2);

      // Soft cel-shaded anime clouds drifting gently
      drawCloud(width * 0.18 + Math.sin(simTime * 0.08) * 14, height * 0.27, height * 0.16, true);
      drawCloud(width * 0.80 + Math.cos(simTime * 0.06) * 12, height * 0.31, height * 0.15, true);
      drawCloud(width * 0.56 + Math.sin(simTime * 0.05 + 1.5) * 10, height * 0.16, height * 0.105, true);

      // Distant soft rolling hills (Tempest plains feel)
      ctx.fillStyle = 'rgba(182, 224, 206, 0.52)';
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.quadraticCurveTo(width * 0.22, floorY - height * 0.10, width * 0.48, floorY - height * 0.03);
      ctx.quadraticCurveTo(width * 0.78, floorY - height * 0.13, width, floorY - height * 0.04);
      ctx.lineTo(width, floorY + 1);
      ctx.closePath();
      ctx.fill();

      // Warm cream ground harmonizing with #F2EDE3
      var gnd = ctx.createLinearGradient(0, floorY, 0, height);
      gnd.addColorStop(0, '#e3e8df');
      gnd.addColorStop(0.18, '#ebe5d8');
      gnd.addColorStop(1, '#dfd7c7');
      ctx.fillStyle = gnd;
      ctx.fillRect(0, floorY, width, height - floorY);

      ctx.strokeStyle = 'rgba(130, 168, 152, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, floorY + 0.5);
      ctx.lineTo(width, floorY + 0.5);
      ctx.stroke();
    } else {
      // Tempest starry twilight sky
      var nSky = ctx.createLinearGradient(0, 0, 0, floorY);
      nSky.addColorStop(0, '#091224');
      nSky.addColorStop(0.55, '#122444');
      nSky.addColorStop(1, '#1d3c66');
      ctx.fillStyle = nSky;
      ctx.fillRect(0, 0, width, floorY + 2);

      // Subtle atmospheric horizon glow
      var haze = ctx.createRadialGradient(width * 0.5, floorY, 10, width * 0.5, floorY, width * 0.52);
      haze.addColorStop(0, 'rgba(72, 168, 232, 0.18)');
      haze.addColorStop(1, 'rgba(72, 168, 232, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, floorY);

      // Twinkling crisp stars
      for (var i = 0; i < STARS.length; i++) {
        var st = STARS[i];
        var tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(simTime * (1.5 + (i % 4) * 0.45) + i * 2.1));
        ctx.fillStyle = 'rgba(220, 240, 255, ' + (tw * 0.85).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(st[0] * width, st[1] * height, st[2], 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle distant twilight hill silhouette
      ctx.fillStyle = 'rgba(14, 28, 52, 0.72)';
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.quadraticCurveTo(width * 0.28, floorY - height * 0.08, width * 0.56, floorY - height * 0.025);
      ctx.quadraticCurveTo(width * 0.82, floorY - height * 0.095, width, floorY - height * 0.03);
      ctx.lineTo(width, floorY + 1);
      ctx.closePath();
      ctx.fill();

      // Moonlit ground plane
      var nGnd = ctx.createLinearGradient(0, floorY, 0, height);
      nGnd.addColorStop(0, '#13243e');
      nGnd.addColorStop(1, '#0b1424');
      ctx.fillStyle = nGnd;
      ctx.fillRect(0, floorY, width, height - floorY);

      ctx.strokeStyle = 'rgba(120, 198, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, floorY + 0.5);
      ctx.lineTo(width, floorY + 0.5);
      ctx.stroke();
    }

    // Ground cast shadow (light) or soft aqua caustic reflection (dark) directly under Rimuru
    var restY = floorY - br * 0.84;
    var lift = Math.max(0, Math.min(1, (restY - cy) / Math.max(height * 0.45, 1)));
    var shScale = (1 - lift * 0.46) * (1 + squish * 0.35);
    var shRx = br * 1.28 * shScale;
    var shRy = Math.max(6, br * 0.16 * shScale);

    ctx.save();
    var sg = ctx.createRadialGradient(cx, floorY + br * 0.08, 2, cx, floorY + br * 0.08, shRx);
    if (light) {
      sg.addColorStop(0, 'rgba(65, 118, 152, ' + (0.28 * (1 - lift * 0.4)).toFixed(3) + ')');
      sg.addColorStop(0.65, 'rgba(92, 138, 168, ' + (0.14 * (1 - lift * 0.4)).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(92, 138, 168, 0)');
    } else {
      sg.addColorStop(0, 'rgba(110, 212, 255, ' + (0.34 * (1 - lift * 0.45)).toFixed(3) + ')');
      sg.addColorStop(0.55, 'rgba(64, 155, 224, ' + (0.14 * (1 - lift * 0.45)).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(64, 155, 224, 0)');
    }
    ctx.translate(cx, floorY + br * 0.08);
    ctx.scale(1, shRy / shRx);
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, shRx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function traceSmoothRing(st) {
    var pts = [];
    for (var i = 0; i < ringCount; i++) {
      var b = RING_OFFSET + i * 4;
      pts.push({ x: st[b], y: st[b + 1] });
    }
    ctx.beginPath();
    var last = pts[ringCount - 1];
    var first = pts[0];
    ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
    for (var k = 0; k < ringCount; k++) {
      var p = pts[k];
      var next = pts[(k + 1) % ringCount];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) * 0.5, (p.y + next.y) * 0.5);
    }
    ctx.closePath();
  }

  function drawInnerCore(coreX, coreY, br, squish, light) {
    // Organic wavy inner fluid core modeled directly on the reference illustration
    var sx = 1 + squish * 0.45;
    var sy = 1 - squish * 0.32;
    var w = Math.sin(simTime * 1.45) * br * 0.04;

    ctx.save();
    ctx.translate(coreX, coreY);
    ctx.scale(sx, sy);

    ctx.beginPath();
    ctx.moveTo(-br * 0.62, -br * 0.34);
    ctx.bezierCurveTo(
      -br * 0.42, -br * 0.80,
      br * 0.48, -br * 0.78,
      br * 0.72, -br * 0.28 + w
    );
    ctx.bezierCurveTo(
      br * 0.86, br * 0.02,
      br * 0.66, br * 0.14,
      br * 0.48, br * 0.20
    );
    ctx.bezierCurveTo(
      br * 0.76, br * 0.32,
      br * 0.86, br * 0.68,
      br * 0.44, br * 0.76
    );
    ctx.bezierCurveTo(
      br * 0.02, br * 0.84,
      -br * 0.62, br * 0.82,
      -br * 0.90, br * 0.54
    );
    ctx.bezierCurveTo(
      -br * 1.12, br * 0.28,
      -br * 0.76, br * 0.08,
      -br * 0.40, br * 0.06 - w
    );
    ctx.bezierCurveTo(
      -br * 0.72, -br * 0.06,
      -br * 0.78, -br * 0.20,
      -br * 0.62, -br * 0.34
    );
    ctx.closePath();

    ctx.fillStyle = light ? 'rgba(138, 192, 236, 0.78)' : 'rgba(42, 134, 214, 0.62)';
    ctx.fill();

    // Small translucent pale core bubble on upper-right (direct reference detail)
    ctx.fillStyle = light ? 'rgba(218, 243, 255, 0.86)' : 'rgba(165, 232, 255, 0.52)';
    ctx.beginPath();
    ctx.ellipse(br * 0.38, -br * 0.35 + w * 0.5, br * 0.115, br * 0.072, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawEyes(cx, cy, br, vx, squish, happy, light) {
    // Signature Rimuru wide, razor-thin sleek curved black ink eyes
    var blinkCycle = simTime - Math.floor(simTime / 4.4) * 4.4;
    var blinking = blinkCycle > 4.24 && happy <= 0.01;
    var isHappy = happy > 0.01;

    var sx = 1 + squish * 0.35;
    var faceX = cx + Math.max(-br * 0.14, Math.min(br * 0.14, vx * 0.055));
    var faceY = cy + br * 0.04 + squish * br * 0.14;
    var tilt = Math.max(-0.14, Math.min(0.14, vx / (width * 0.45)));
    var ink = light ? '#0b1420' : '#09111c';
    var lineW = Math.max(1.8, br * 0.036);

    ctx.save();
    ctx.translate(faceX, faceY);
    ctx.rotate(tilt);

    if (isHappy) {
      // Soft feathered rosy anime cheek blush
      var blAlpha = Math.min(0.46, happy * 0.48);
      var blOffsets = [-br * 0.72 * sx, br * 0.72 * sx];
      for (var bi = 0; bi < 2; bi++) {
        var bx = blOffsets[bi];
        var by = br * 0.22;
        var brx = br * 0.22;
        var bg = ctx.createRadialGradient(bx, by, 1, bx, by, brx);
        bg.addColorStop(0, 'rgba(255, 118, 162, ' + blAlpha.toFixed(3) + ')');
        bg.addColorStop(1, 'rgba(255, 118, 162, 0)');
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(1, 0.56);
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, brx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Joyful wide curved anime arcs (⌒  ⌒)
      ctx.strokeStyle = ink;
      ctx.lineWidth = lineW * 1.15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-br * 0.78 * sx, br * 0.08);
      ctx.quadraticCurveTo(-br * 0.46 * sx, -br * 0.22, -br * 0.16 * sx, br * 0.08);
      ctx.moveTo(br * 0.16 * sx, br * 0.08);
      ctx.quadraticCurveTo(br * 0.46 * sx, -br * 0.22, br * 0.78 * sx, br * 0.08);
      ctx.stroke();
    } else if (blinking) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = lineW * 0.95;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-br * 0.76 * sx, br * 0.05);
      ctx.lineTo(-br * 0.16 * sx, br * 0.05);
      ctx.moveTo(br * 0.16 * sx, br * 0.05);
      ctx.lineTo(br * 0.76 * sx, br * 0.05);
      ctx.stroke();
    } else {
      // Faithful Rimuru calm eyes from reference: wide sweeping razor-thin angled strokes + inner crease ticks
      ctx.strokeStyle = ink;
      ctx.lineCap = 'round';

      // Left eye main sleek stroke
      ctx.lineWidth = lineW * 1.05;
      ctx.beginPath();
      ctx.moveTo(-br * 0.84 * sx, -br * 0.10);
      ctx.quadraticCurveTo(-br * 0.44 * sx, -br * 0.03, -br * 0.14 * sx, br * 0.14);
      ctx.stroke();

      // Right eye main sleek stroke
      ctx.beginPath();
      ctx.moveTo(br * 0.84 * sx, -br * 0.10);
      ctx.quadraticCurveTo(br * 0.44 * sx, -br * 0.03, br * 0.14 * sx, br * 0.14);
      ctx.stroke();

      // Delicate inner parallel crease ticks (signature Rimuru expression detail)
      ctx.lineWidth = Math.max(1.2, lineW * 0.72);
      ctx.beginPath();
      ctx.moveTo(-br * 0.24 * sx, br * 0.01);
      ctx.lineTo(-br * 0.14 * sx, br * 0.08);
      ctx.moveTo(br * 0.24 * sx, br * 0.01);
      ctx.lineTo(br * 0.14 * sx, br * 0.08);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawDroplets(st, light) {
    for (var d = 0; d < DROP_COUNT; d++) {
      var b = DROP_OFFSET + d * 6;
      if (st[b + 5] < 0.5) continue;
      var x = st[b];
      var y = st[b + 1];
      var r = st[b + 4];

      var dg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      if (light) {
        dg.addColorStop(0, '#eefaff');
        dg.addColorStop(0.65, '#bce6fa');
        dg.addColorStop(1, '#8cc8ef');
      } else {
        dg.addColorStop(0, '#d8f6ff');
        dg.addColorStop(0.55, '#6ec8f7');
        dg.addColorStop(1, '#2b88d8');
      }
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = light ? 'rgba(92, 166, 218, 0.55)' : 'rgba(180, 238, 255, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.ellipse(x - r * 0.32, y - r * 0.32, r * 0.28, r * 0.18, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMagicules(light) {
    for (var i = 0; i < MAGICULES.length; i++) {
      var m = MAGICULES[i];
      var rawY = 1 - (simTime * m[1] + m[2] * 0.17);
      var fy = rawY - Math.floor(rawY);
      var mx = m[0] * width + Math.sin(simTime * 1.1 + m[2]) * 10;
      var my = fy * height * 0.86 + height * 0.05;
      var pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(simTime * 2.8 + m[2]));
      var size = 3.2 + (i % 3) * 1.5;

      if (light) {
        drawSparkle(mx, my, size, '#ffffff', pulse * 0.72);
      } else {
        var col = m[3] === 0 ? '#ffe596' : '#a8efff';
        drawSparkle(mx, my, size * 1.15, col, pulse * 0.88);
      }
    }
  }

  function render() {
    if (!exports) return;
    var st = new Float32Array(exports.memory.buffer, statePtr, stateLen);
    var light = isLightTheme();
    var floorY = height * 0.785;

    var cx = st[0];
    var cy = st[1];
    var vx = st[2];
    var br = st[4];
    var squish = st[5];
    var happy = st[7];
    var coreX = st[8];
    var coreY = st[9];

    drawBackdrop(light, floorY, cx, cy, br, squish);

    // Subtle luminous outer aura in dark mode
    if (!light) {
      ctx.save();
      var aura = ctx.createRadialGradient(cx, cy, br * 0.4, cx, cy, br * 1.75);
      aura.addColorStop(0, 'rgba(98, 210, 255, 0.22)');
      aura.addColorStop(1, 'rgba(98, 210, 255, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, br * 1.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 1. Fill smooth translucent ice-blue Rimuru membrane
    ctx.save();
    traceSmoothRing(st);
    var bodyGrad = ctx.createRadialGradient(
      cx - br * 0.36, cy - br * 0.42, br * 0.12,
      cx, cy + br * 0.12, br * 1.48
    );
    if (light) {
      bodyGrad.addColorStop(0, 'rgba(232, 249, 255, 0.94)');
      bodyGrad.addColorStop(0.58, 'rgba(196, 234, 251, 0.91)');
      bodyGrad.addColorStop(1, 'rgba(166, 218, 246, 0.90)');
    } else {
      bodyGrad.addColorStop(0, 'rgba(190, 238, 255, 0.94)');
      bodyGrad.addColorStop(0.55, 'rgba(116, 206, 248, 0.91)');
      bodyGrad.addColorStop(1, 'rgba(66, 158, 224, 0.90)');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // 2. Clip inside smooth contour for inner fluid core, caustic bounce light, and specular ovals
    ctx.clip();

    drawInnerCore(coreX, coreY, br, squish, light);

    // Subtle translucent lower caustic light
    var rimGlow = ctx.createRadialGradient(cx, cy + br * 0.72, 4, cx, cy + br * 0.72, br * 1.15);
    if (light) {
      rimGlow.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
      rimGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    } else {
      rimGlow.addColorStop(0, 'rgba(170, 242, 255, 0.38)');
      rimGlow.addColorStop(1, 'rgba(170, 242, 255, 0)');
    }
    ctx.fillStyle = rimGlow;
    ctx.fillRect(cx - br * 1.6, cy - br * 1.3, br * 3.2, br * 2.6);

    // Large sweeping tilted pure-white anime highlight (upper-left curve, direct reference match)
    var hx1 = cx - br * 0.44 * (1 + squish * 0.3);
    var hy1 = cy - br * 0.56 * (1 - squish * 0.3);
    ctx.save();
    ctx.translate(hx1, hy1);
    ctx.rotate(-0.56);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.ellipse(0, 0, br * 0.58, br * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Smaller elongated pure-white oval below on the left edge
    var hx2 = cx - br * 1.07 * (1 + squish * 0.42);
    var hy2 = cy - br * 0.18 * (1 - squish * 0.32);
    ctx.save();
    ctx.translate(hx2, hy2);
    ctx.rotate(-1.32);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.beginPath();
    ctx.ellipse(0, 0, br * 0.25, br * 0.088, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // 3. Whisper-thin translucent colored anime contour (no heavy black outline)
    traceSmoothRing(st);
    ctx.strokeStyle = light ? 'rgba(98, 174, 224, 0.52)' : 'rgba(182, 238, 255, 0.58)';
    ctx.lineWidth = light ? 1.5 : 1.6;
    ctx.stroke();

    // 4. Iconic wide sleek Rimuru ink eyes
    drawEyes(cx, cy, br, vx, squish, happy, light);

    // 5. Bouncy translucent mini-droplets + drifting magicule sparkles
    drawDroplets(st, light);
    drawMagicules(light);
  }

  function stepOnce(dt) {
    exports.wl_step(
      statePtr,
      stateLen,
      width,
      height,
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
    pointer.x = ev.clientX - rect.left;
    pointer.y = ev.clientY - rect.top;
    pointer.active = true;
  }

  function frame(ts) {
    if (!running || document.hidden) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.035, Math.max(0.001, (ts - lastTs) / 1000));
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
  });

  canvas.addEventListener('pointerup', function () {
    pointer.down = false;
  });

  canvas.addEventListener('pointerdown', function (ev) {
    if (!exports) return;
    updatePointer(ev);
    pointer.down = true;
    exports.wl_bounce(statePtr, stateLen, width, height, pointer.x, pointer.y);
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
    exports.wl_init(statePtr, stateLen, width, height, seed);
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
    resizeTimer = window.setTimeout(function () { resize(false); }, 100);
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
        ringCount = exports.wl_ring_count() >>> 0;
        statePtr = exports.blood_alloc(stateLen * 4, 16) >>> 0;
        if (!statePtr) throw new Error('alloc failed');

        resize(true);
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
