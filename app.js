(function () {
  const WIDTH = 2400;
  const HEIGHT = 1500;

  // Canvases
  const traceCanvas = document.getElementById('trace-canvas');
  const traceCtx = traceCanvas.getContext('2d');
  const onionCanvas = document.getElementById('onion-canvas');
  const onionCtx = onionCanvas.getContext('2d');
  const drawCanvas = document.getElementById('draw-canvas');
  const drawCtx = drawCanvas.getContext('2d', { willReadFrequently: true });
  const previewCanvas = document.getElementById('preview-canvas');
  const previewCtx = previewCanvas.getContext('2d');

  const wrapper = document.getElementById('canvas-wrapper');
  const viewport = document.getElementById('canvas-viewport');

  // State
  const state = {
    tool: 'pen',
    prevTool: 'pen',
    color: '#111111',
    color2: '#4f8cff',
    gradient: false,
    opacity: 1.0,
    size: 5,
    smooth: true,
    wobble: true,
    onion: false,
    paintBehind: false,
    closeGaps: true,
    zoom: 0.72,
    panX: 0,
    panY: 0,
    isDrawing: false,
    isPanning: false,
    spaceDown: false,
    points: [],
    startPt: null,
    activeStamp: null,
    stampScale: 1.0,
    stampFlip: false,
    frames: [],
    currentFrame: 0,
    history: [],
    historyIdx: -1,
    traceImg: null,
    traceOpacity: 0.35,
    pendingTextPt: null,
    selection: null,
    marqueeStart: null,
    stabilizerPt: null,
    puppet: null,
    warp: null,
    bezier: null,
    customStamps: [],
  };

  const PALETTE = [
    '#111111', '#495057', '#adb5bd', '#ffffff',
    '#c92a2a', '#ff6b6b', '#e67700', '#fcc419',
    '#2b8a3e', '#69db7c', '#0b7285', '#4dabf7',
    '#1864ab', '#5f3dc4', '#ae3ec9', '#f06595',
    '#5c3d2e', '#a66d46', '#e0ac69', '#ffe3c2',
    '#ffd8a8', '#d0ebff', '#d3f9d8', '#fff3bf'
  ];

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  // Initialize palette
  function initPalette() {
    const container = document.getElementById('color-palette');
    PALETTE.forEach((hex, idx) => {
      const btn = document.createElement('button');
      btn.className = 'swatch' + (idx === 0 ? ' active' : '');
      btn.style.background = hex;
      if (hex === '#ffffff') btn.style.border = '1px solid #555';
      btn.title = hex;
      btn.addEventListener('click', () => setColor(hex, btn));
      container.appendChild(btn);
    });
    document.getElementById('custom-color').addEventListener('input', (e) => {
      setColor(e.target.value, null);
    });
    document.getElementById('custom-color2').addEventListener('input', (e) => {
      state.color2 = e.target.value;
    });
    document.getElementById('chk-gradient').addEventListener('change', (e) => {
      state.gradient = e.target.checked;
      document.getElementById('gradient-color2-row').classList.toggle('hidden', !state.gradient);
    });
    document.getElementById('brush-opacity').addEventListener('input', (e) => {
      state.opacity = Number(e.target.value) / 100;
      document.getElementById('opacity-val').textContent = e.target.value;
    });
  }

  function setColor(hex, activeBtn) {
    state.color = hex;
    document.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
    if (activeBtn) activeBtn.classList.add('active');
    document.getElementById('custom-color').value = hex;
    const mDot = document.getElementById('m-color-swatch');
    if (mDot) mDot.style.background = hex;
    if (state.tool === 'eraser') selectTool('pen');
  }

  // Tool selection
  function selectTool(toolName) {
    if (state.selection && toolName !== 'select') {
      commitSelection();
    }
    if (state.bezier && toolName !== 'bezier') {
      finishBezier(false);
    }
    if (state.tool !== 'eyedropper' && state.tool !== 'pan') {
      state.prevTool = state.tool;
    }
    state.tool = toolName;
    state.activeStamp = null;
    document.querySelectorAll('.tool-btn, .m-tool-btn').forEach(b => {
      if (b.dataset.tool) b.classList.toggle('active', b.dataset.tool === toolName);
    });
    document.querySelectorAll('.stamp-btn').forEach(b => b.classList.remove('active'));
    if (toolName === 'pan') viewport.style.cursor = 'grab';
    else if (toolName === 'eyedropper') viewport.style.cursor = 'copy';
    else viewport.style.cursor = 'crosshair';
    if (!state.selection) previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  }

  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => selectTool(btn.dataset.tool));
  });

  // Brush size
  const brushSlider = document.getElementById('brush-size');
  const sizeVal = document.getElementById('size-val');
  function setBrushSize(val) {
    state.size = Number(val);
    brushSlider.value = val;
    sizeVal.textContent = val;
    const mBadge = document.getElementById('m-size-badge');
    if (mBadge) mBadge.textContent = val + 'px';
  }
  brushSlider.addEventListener('input', (e) => setBrushSize(e.target.value));
  document.querySelectorAll('.size-dot').forEach(btn => {
    btn.addEventListener('click', () => setBrushSize(btn.dataset.size));
  });

  // Toggles
  document.getElementById('chk-smooth').addEventListener('change', (e) => state.smooth = e.target.checked);
  document.getElementById('chk-wobble').addEventListener('change', (e) => state.wobble = e.target.checked);
  document.getElementById('chk-paint-behind').addEventListener('change', (e) => {
    state.paintBehind = e.target.checked;
    drawCanvas.style.zIndex = '2';
    previewCanvas.style.zIndex = state.paintBehind ? '1' : '3';
    showToast(state.paintBehind ? 'Paint Behind Lines ON — color safely under outlines!' : 'Paint Behind Lines OFF');
  });
  document.getElementById('chk-close-gaps').addEventListener('change', (e) => state.closeGaps = e.target.checked);
  document.getElementById('chk-onion').addEventListener('change', (e) => {
    state.onion = e.target.checked;
    renderOnionSkin();
  });

  // Zoom & Pan
  function applyTransform() {
    wrapper.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    const pct = Math.round(state.zoom * 100) + '%';
    document.getElementById('zoom-label').textContent = pct;
    const mZoom = document.getElementById('m-zoom-label');
    if (mZoom) mZoom.textContent = pct;
  }
  function fitCanvas() {
    const rect = viewport.getBoundingClientRect();
    const scaleX = (rect.width - 40) / 1280;
    const scaleY = (rect.height - 40) / 720;
    state.zoom = Math.max(0.2, Math.min(1.5, Math.min(scaleX, scaleY)));
    state.panX = 0;
    state.panY = 0;
    applyTransform();
  }
  document.getElementById('btn-zoom-in').addEventListener('click', () => { state.zoom = Math.min(6, state.zoom * 1.25); applyTransform(); });
  document.getElementById('btn-zoom-out').addEventListener('click', () => { state.zoom = Math.max(0.2, state.zoom / 1.25); applyTransform(); });
  document.getElementById('btn-zoom-reset').addEventListener('click', fitCanvas);

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const oldZoom = state.zoom;
    const factor = e.deltaY > 0 ? 0.88 : 1.14;
    const newZoom = Math.max(0.2, Math.min(6, oldZoom * factor));
    if (newZoom === oldZoom) return;

    // Zoom toward the mouse cursor position
    const rect = viewport.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 + state.panX;
    const cy = rect.top + rect.height / 2 + state.panY;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const ratio = newZoom / oldZoom;
    state.panX -= dx * (ratio - 1);
    state.panY -= dy * (ratio - 1);
    state.zoom = newZoom;
    applyTransform();
  }, { passive: false });

  // Background toggle
  document.getElementById('btn-bg-white').addEventListener('click', (e) => {
    wrapper.classList.remove('checker');
    e.target.classList.add('active');
    document.getElementById('btn-bg-checker').classList.remove('active');
  });
  document.getElementById('btn-bg-checker').addEventListener('click', (e) => {
    wrapper.classList.add('checker');
    e.target.classList.add('active');
    document.getElementById('btn-bg-white').classList.remove('active');
  });

  // History (Undo/Redo)
  function pushHistory() {
    const maxHist = window.innerWidth <= 900 ? 15 : 35;
    const snap = drawCtx.getImageData(0, 0, WIDTH, HEIGHT);
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push(snap);
    if (state.history.length > maxHist) state.history.shift();
    state.historyIdx = state.history.length - 1;
    saveCurrentFrameSnapshot();
  }

  function undo() {
    if (state.historyIdx > 0) {
      state.historyIdx--;
      drawCtx.putImageData(state.history[state.historyIdx], 0, 0);
      saveCurrentFrameSnapshot();
    }
  }

  function redo() {
    if (state.historyIdx < state.history.length - 1) {
      state.historyIdx++;
      drawCtx.putImageData(state.history[state.historyIdx], 0, 0);
      saveCurrentFrameSnapshot();
    }
  }

  document.getElementById('btn-undo').addEventListener('click', undo);
  document.getElementById('btn-redo').addEventListener('click', redo);
  document.getElementById('btn-clear').addEventListener('click', () => {
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    pushHistory();
    showToast('Canvas cleared');
  });

  // Coordinate helper
  function getCanvasPoint(e) {
    const rect = drawCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  // Smooth stroke rendering
  function drawSmoothStroke(ctx, pts, color, size, isEraser) {
    if (pts.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalAlpha = state.opacity;
      if (state.paintBehind && ctx === drawCtx) {
        ctx.globalCompositeOperation = 'destination-over';
      }
      if (state.gradient && pts.length >= 2) {
        let minX = pts[0].x, maxX = pts[0].x, minY = pts[0].y, maxY = pts[0].y;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const grad = ctx.createLinearGradient(minX, minY, maxX === minX ? minX + 1 : maxX, maxY === minY ? minY + 1 : maxY);
        grad.addColorStop(0, color);
        grad.addColorStop(1, state.color2);
        ctx.strokeStyle = grad;
      } else {
        ctx.strokeStyle = color;
      }
    }

    if (pts.length === 1) {
      ctx.fillStyle = isEraser ? 'rgba(0,0,0,1)' : color;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (state.smooth && pts.length > 2) {
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    } else {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Shape drawing helper
  function drawShape(ctx, tool, p1, p2, wobbleAmt) {
    ctx.save();
    ctx.globalAlpha = state.opacity;
    if (state.paintBehind && ctx === drawCtx) {
      ctx.globalCompositeOperation = 'destination-over';
    }
    if (state.gradient) {
      const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x === p1.x ? p1.x + 1 : p2.x, p2.y === p1.y ? p1.y + 1 : p2.y);
      grad.addColorStop(0, state.color);
      grad.addColorStop(1, state.color2);
      ctx.strokeStyle = grad;
      ctx.fillStyle = grad;
    } else {
      ctx.strokeStyle = state.color;
      ctx.fillStyle = state.color;
    }
    ctx.lineWidth = state.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = state.wobble ? wobbleAmt : 0;

    if (tool === 'line') {
      DoodleStamps.drawWobblyLine(ctx, p1.x, p1.y, p2.x, p2.y, w);
    } else if (tool === 'dot') {
      const dragR = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const r = dragR > 4 ? dragR : Math.max(3, state.size * 1.1);
      ctx.fillStyle = state.color;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (tool === 'circle') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const r = Math.hypot(p2.x - p1.x, p2.y - p1.y) / 2;
      DoodleStamps.drawWobblyCircle(ctx, cx, cy, r, w, null);
    } else if (tool === 'rect') {
      DoodleStamps.drawPolyline(ctx, [
        [p1.x, p1.y], [p2.x, p1.y], [p2.x, p2.y], [p1.x, p2.y]
      ], w, true);
    } else if (tool === 'arrow') {
      DoodleStamps.drawWobblyLine(ctx, p1.x, p1.y, p2.x, p2.y, w);
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(16, state.size * 3.5);
      DoodleStamps.drawWobblyLine(
        ctx, p2.x, p2.y,
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6), w * 0.7
      );
      DoodleStamps.drawWobblyLine(
        ctx, p2.x, p2.y,
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6), w * 0.7
      );
    } else if (tool === 'bubble') {
      const x1 = Math.min(p1.x, p2.x), x2 = Math.max(p1.x, p2.x);
      const y1 = Math.min(p1.y, p2.y), y2 = Math.max(p1.y, p2.y);
      const bw = x2 - x1, bh = y2 - y1;
      if (bw > 10 && bh > 10) {
        const tailX = x1 + bw * 0.25;
        DoodleStamps.drawPolyline(ctx, [
          [x1, y1], [x2, y1], [x2, y2], [tailX + 24, y2],
          [tailX - 10, y2 + 28], [tailX, y2], [x1, y2]
        ], w, true, '#ffffff');
      }
    }
    ctx.restore();
  }

  // Flood fill (Paint Bucket)
  function hexToRgba(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
  }

  function dilateMask(src, r) {
    const hPass = new Uint8Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      const row = y * WIDTH;
      let count = 0;
      for (let x = 0; x <= r && x < WIDTH; x++) count += src[row + x];
      for (let x = 0; x < WIDTH; x++) {
        if (count > 0) hPass[row + x] = 1;
        if (x - r >= 0) count -= src[row + x - r];
        if (x + r + 1 < WIDTH) count += src[row + x + r + 1];
      }
    }
    const out = new Uint8Array(WIDTH * HEIGHT);
    for (let x = 0; x < WIDTH; x++) {
      let count = 0;
      for (let y = 0; y <= r && y < HEIGHT; y++) count += hPass[y * WIDTH + x];
      for (let y = 0; y < HEIGHT; y++) {
        if (count > 0) out[y * WIDTH + x] = 1;
        if (y - r >= 0) count -= hPass[(y - r) * WIDTH + x];
        if (y + r + 1 < HEIGHT) count += hPass[(y + r + 1) * WIDTH + x];
      }
    }
    return out;
  }

  function floodFill(startX, startY, fillHex) {
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sx >= WIDTH || sy < 0 || sy >= HEIGHT) return;

    const img = drawCtx.getImageData(0, 0, WIDTH, HEIGHT);
    const data = img.data;
    const fillCol = hexToRgba(fillHex);
    const idx0 = (sy * WIDTH + sx) * 4;
    const sr = data[idx0], sg = data[idx0 + 1], sb = data[idx0 + 2], sa = data[idx0 + 3];

    if (sr === fillCol[0] && sg === fillCol[1] && sb === fillCol[2] && sa === fillCol[3]) return;

    const tol = 45;
    const total = WIDTH * HEIGHT;
    const wall = new Uint8Array(total);
    for (let p = 0; p < total; p++) {
      const i = p * 4;
      const matches =
        Math.abs(data[i] - sr) <= tol &&
        Math.abs(data[i + 1] - sg) <= tol &&
        Math.abs(data[i + 2] - sb) <= tol &&
        Math.abs(data[i + 3] - sa) <= tol;
      if (!matches) wall[p] = 1;
    }

    const gapRadius = state.closeGaps ? 3 : 0;
    const barrier = gapRadius > 0 && !wall[sy * WIDTH + sx] ? dilateMask(wall, gapRadius) : wall;
    const startBlocked = barrier[sy * WIDTH + sx] === 1;
    const activeBarrier = startBlocked ? wall : barrier;

    const filled = new Uint8Array(total);
    const stack = [sy * WIDTH + sx];

    while (stack.length > 0) {
      const p = stack.pop();
      if (filled[p] || activeBarrier[p]) continue;
      filled[p] = 1;
      const x = p % WIDTH;
      const y = (p - x) / WIDTH;
      if (x > 0) stack.push(p - 1);
      if (x < WIDTH - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - WIDTH);
      if (y < HEIGHT - 1) stack.push(p + WIDTH);
    }

    // Expand filled region back into the dilated border (stopping at true walls)
    const finalMask = gapRadius > 0 && !startBlocked ? dilateMask(filled, gapRadius) : filled;
    const fillCol2 = hexToRgba(state.color2);
    const alpha = state.opacity;

    let minX = WIDTH, maxX = 0, minY = HEIGHT, maxY = 0;
    if (state.gradient) {
      for (let p = 0; p < total; p++) {
        if (finalMask[p] && !wall[p]) {
          const x = p % WIDTH;
          const y = (p - x) / WIDTH;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const span = Math.max(1, (maxX - minX) + (maxY - minY));

    for (let p = 0; p < total; p++) {
      if (finalMask[p] && !wall[p]) {
        const i = p * 4;
        let fr = fillCol[0], fg = fillCol[1], fb = fillCol[2];
        if (state.gradient) {
          const x = p % WIDTH;
          const y = (p - x) / WIDTH;
          const t = ((x - minX) + (y - minY)) / span;
          fr = Math.round(fillCol[0] + (fillCol2[0] - fillCol[0]) * t);
          fg = Math.round(fillCol[1] + (fillCol2[1] - fillCol[1]) * t);
          fb = Math.round(fillCol[2] + (fillCol2[2] - fillCol[2]) * t);
        }
        if (alpha < 1) {
          const dstA = data[i + 3] / 255;
          const outA = alpha + dstA * (1 - alpha);
          if (outA > 0) {
            data[i] = Math.round((fr * alpha + data[i] * dstA * (1 - alpha)) / outA);
            data[i + 1] = Math.round((fg * alpha + data[i + 1] * dstA * (1 - alpha)) / outA);
            data[i + 2] = Math.round((fb * alpha + data[i + 2] * dstA * (1 - alpha)) / outA);
            data[i + 3] = Math.round(outA * 255);
          }
        } else {
          data[i] = fr;
          data[i + 1] = fg;
          data[i + 2] = fb;
          data[i + 3] = 255;
        }
      }
    }
    drawCtx.putImageData(img, 0, 0);
  }

  // Stamp rendering helper
  function renderStampAt(ctx, stamp, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(state.stampScale * (state.stampFlip ? -1 : 1), state.stampScale);
    ctx.strokeStyle = '#111111';
    ctx.fillStyle = '#111111';
    ctx.lineWidth = Math.max(3, state.size * 0.85);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    stamp.draw(ctx, state.wobble ? 1.3 : 0);
    ctx.restore();
  }

  // Ramer-Douglas-Peucker path simplification (removes micro-jitters)
  function simplifyPoints(pts, epsilon) {
    if (pts.length < 3) return pts;
    const first = pts[0];
    const last = pts[pts.length - 1];
    let maxDist = 0;
    let index = 0;
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const lenSq = dx * dx + dy * dy;

    for (let i = 1; i < pts.length - 1; i++) {
      let dist;
      if (lenSq === 0) {
        dist = Math.hypot(pts[i].x - first.x, pts[i].y - first.y);
      } else {
        const t = Math.max(0, Math.min(1, ((pts[i].x - first.x) * dx + (pts[i].y - first.y) * dy) / lenSq));
        dist = Math.hypot(pts[i].x - (first.x + t * dx), pts[i].y - (first.y + t * dy));
      }
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > epsilon) {
      const left = simplifyPoints(pts.slice(0, index + 1), epsilon);
      const right = simplifyPoints(pts.slice(index), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  // Selection & Move helpers
  const selectionBar = document.getElementById('selection-bar');

  function getSelectionRotHandle(sel) {
    const cx = sel.x + sel.w / 2;
    const cy = sel.y + sel.h / 2;
    const dist = sel.h / 2 + 28;
    const a = (sel.angle || 0) - Math.PI / 2;
    return { x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist };
  }

  function getSelectionResizeHandle(sel) {
    const cx = sel.x + sel.w / 2;
    const cy = sel.y + sel.h / 2;
    const a = sel.angle || 0;
    const cos = Math.cos(a), sin = Math.sin(a);
    const hw = sel.w / 2, hh = sel.h / 2;
    return { x: cx + hw * cos - hh * sin, y: cy + hw * sin + hh * cos };
  }

  function renderSelectionPreview() {
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    const sel = state.selection;
    if (!sel) return;
    const cx = sel.x + sel.w / 2;
    const cy = sel.y + sel.h / 2;
    const a = sel.angle || 0;

    previewCtx.save();
    previewCtx.translate(cx, cy);
    previewCtx.rotate(a);
    previewCtx.drawImage(sel.canvas, -sel.w / 2, -sel.h / 2, sel.w, sel.h);
    previewCtx.strokeStyle = '#4f8cff';
    previewCtx.lineWidth = 2;
    previewCtx.setLineDash([6, 4]);
    previewCtx.strokeRect(-sel.w / 2, -sel.h / 2, sel.w, sel.h);
    previewCtx.setLineDash([]);

    // Rotate stem + handle (green dot above top-center)
    previewCtx.strokeStyle = '#3fb950';
    previewCtx.lineWidth = 2;
    previewCtx.beginPath();
    previewCtx.moveTo(0, -sel.h / 2);
    previewCtx.lineTo(0, -sel.h / 2 - 28);
    previewCtx.stroke();
    previewCtx.fillStyle = '#3fb950';
    previewCtx.strokeStyle = '#ffffff';
    previewCtx.beginPath();
    previewCtx.arc(0, -sel.h / 2 - 28, 8, 0, Math.PI * 2);
    previewCtx.fill();
    previewCtx.stroke();

    // Resize handle at bottom-right
    previewCtx.fillStyle = '#4f8cff';
    previewCtx.strokeStyle = '#ffffff';
    previewCtx.lineWidth = 2;
    previewCtx.fillRect(sel.w / 2 - 7, sel.h / 2 - 7, 14, 14);
    previewCtx.strokeRect(sel.w / 2 - 7, sel.h / 2 - 7, 14, 14);
    previewCtx.restore();
  }

  function commitSelection() {
    const sel = state.selection;
    if (!sel) return;
    drawCtx.save();
    drawCtx.translate(sel.x + sel.w / 2, sel.y + sel.h / 2);
    drawCtx.rotate(sel.angle || 0);
    drawCtx.drawImage(sel.canvas, -sel.w / 2, -sel.h / 2, sel.w, sel.h);
    drawCtx.restore();
    state.selection = null;
    selectionBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    pushHistory();
  }

  function deleteSelection() {
    if (!state.selection) return;
    state.selection = null;
    selectionBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    pushHistory();
    showToast('Selection deleted');
  }

  function duplicateSelection() {
    const sel = state.selection;
    if (!sel) return;
    // Stamp current selection down, then keep a shifted copy selected
    drawCtx.drawImage(sel.canvas, sel.x, sel.y, sel.w, sel.h);
    pushHistory();
    sel.x = Math.min(WIDTH - sel.w, sel.x + 24);
    sel.y = Math.min(HEIGHT - sel.h, sel.y + 24);
    renderSelectionPreview();
    showToast('Duplicated! Drag to move');
  }

  function flipSelectionHorizontal() {
    const sel = state.selection;
    if (!sel) return;
    const flipped = document.createElement('canvas');
    flipped.width = sel.canvas.width;
    flipped.height = sel.canvas.height;
    const fctx = flipped.getContext('2d');
    fctx.translate(flipped.width, 0);
    fctx.scale(-1, 1);
    fctx.drawImage(sel.canvas, 0, 0);
    sel.canvas = flipped;
    renderSelectionPreview();
  }

  function scaleSelection(factor) {
    const sel = state.selection;
    if (!sel) return;
    const cx = sel.x + sel.w / 2;
    const cy = sel.y + sel.h / 2;
    sel.w = Math.max(12, sel.w * factor);
    sel.h = Math.max(12, sel.h * factor);
    sel.x = cx - sel.w / 2;
    sel.y = cy - sel.h / 2;
    renderSelectionPreview();
  }

  document.getElementById('btn-sel-shrink').addEventListener('click', () => scaleSelection(0.85));
  document.getElementById('btn-sel-grow').addEventListener('click', () => scaleSelection(1.18));
  document.getElementById('btn-sel-rot-l').addEventListener('click', () => {
    if (!state.selection) return;
    state.selection.angle = (state.selection.angle || 0) - Math.PI / 12;
    renderSelectionPreview();
  });
  document.getElementById('btn-sel-rot-r').addEventListener('click', () => {
    if (!state.selection) return;
    state.selection.angle = (state.selection.angle || 0) + Math.PI / 12;
    renderSelectionPreview();
  });
  document.getElementById('btn-sel-warp').addEventListener('click', () => {
    const sel = state.selection;
    if (!sel) return;
    const off = document.createElement('canvas');
    off.width = Math.round(sel.w);
    off.height = Math.round(sel.h);
    off.getContext('2d').drawImage(sel.canvas, 0, 0, off.width, off.height);
    state.warp = {
      bx: sel.x,
      by: sel.y,
      bw: off.width,
      bh: off.height,
      srcCanvas: off,
      pins: [],
      draggingIdx: -1,
    };
    state.selection = null;
    selectionBar.classList.add('hidden');
    warpBar.classList.remove('hidden');
    renderWarp(previewCtx, true);
    showToast('Drop 4 pins on the corners of your image & drag them to fit your board!');
  });
  document.getElementById('btn-sel-dup').addEventListener('click', duplicateSelection);
  document.getElementById('btn-sel-flip').addEventListener('click', flipSelectionHorizontal);
  document.getElementById('btn-sel-del').addEventListener('click', deleteSelection);
  document.getElementById('btn-sel-done').addEventListener('click', commitSelection);

  document.getElementById('btn-select-all').addEventListener('click', () => {
    if (state.selection) commitSelection();
    const b = findDrawingBounds();
    if (!b) {
      showToast('Nothing drawn yet!');
      return;
    }
    selectTool('select');
    const imgData = drawCtx.getImageData(b.x, b.y, b.w, b.h);
    const off = document.createElement('canvas');
    off.width = b.w;
    off.height = b.h;
    off.getContext('2d').putImageData(imgData, 0, 0);
    drawCtx.clearRect(b.x, b.y, b.w, b.h);
    state.selection = { x: b.x, y: b.y, w: b.w, h: b.h, canvas: off, dragging: false, resizing: false, offsetX: 0, offsetY: 0 };
    selectionBar.classList.remove('hidden');
    renderSelectionPreview();
    showToast('Whole drawing selected! Drag to move or click Shrink / Grow.');
  });

  // Photopea-style Puppet Warp (Pin & Bend)
  const warpBar = document.getElementById('warp-bar');

  function findDrawingBounds() {
    const img = drawCtx.getImageData(0, 0, WIDTH, HEIGHT).data;
    let minX = WIDTH, minY = HEIGHT, maxX = -1, maxY = -1;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (img[(y * WIDTH + x) * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX) return null;
    const pad = 16;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(WIDTH - 1, maxX + pad);
    maxY = Math.min(HEIGHT - 1, maxY + pad);
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  function drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
    const denom = (sx0 - sx2) * (sy1 - sy2) - (sx1 - sx2) * (sy0 - sy2);
    if (Math.abs(denom) < 1e-4) return;
    const a = ((dx0 - dx2) * (sy1 - sy2) - (dx1 - dx2) * (sy0 - sy2)) / denom;
    const b = ((dy0 - dy2) * (sy1 - sy2) - (dy1 - dy2) * (sy0 - sy2)) / denom;
    const c = ((sx0 - sx2) * (dx1 - dx2) - (sx1 - sx2) * (dx0 - dx2)) / denom;
    const d = ((sx0 - sx2) * (dy1 - dy2) - (sx1 - sx2) * (dy0 - dy2)) / denom;
    const e = dx2 - a * sx2 - c * sy2;
    const f = dy2 - b * sx2 - d * sy2;

    const cx = (dx0 + dx1 + dx2) / 3;
    const cy = (dy0 + dy1 + dy2) / 3;
    const expand = (px, py) => {
      const len = Math.hypot(px - cx, py - cy) || 1;
      return [px + ((px - cx) / len) * 0.65, py + ((py - cy) / len) * 0.65];
    };
    const [ex0, ey0] = expand(dx0, dy0);
    const [ex1, ey1] = expand(dx1, dy1);
    const [ex2, ey2] = expand(dx2, dy2);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex0, ey0);
    ctx.lineTo(ex1, ey1);
    ctx.lineTo(ex2, ey2);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  function warpPoint(vx, vy, pins) {
    if (pins.length === 0) return [vx, vy];
    if (pins.length === 1) {
      return [vx + (pins[0].x - pins[0].rx), vy + (pins[0].y - pins[0].ry)];
    }
    let sumW = 0, sumX = 0, sumY = 0;
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i];
      const distSq = (vx - p.rx) * (vx - p.rx) + (vy - p.ry) * (vy - p.ry);
      const w = 1 / (distSq + 260);
      sumW += w;
      sumX += w * (p.x - p.rx);
      sumY += w * (p.y - p.ry);
    }
    return [vx + sumX / sumW, vy + sumY / sumW];
  }

  function renderWarp(targetCtx, showPins) {
    const wObj = state.warp;
    if (!wObj) return;
    if (targetCtx === previewCtx) targetCtx.clearRect(0, 0, WIDTH, HEIGHT);

    const { bx, by, bw, bh, srcCanvas, pins } = wObj;
    if (pins.length === 0) {
      targetCtx.drawImage(srcCanvas, bx, by);
    } else {
      const cols = 16, rows = 16;
      const verts = [];
      for (let r = 0; r <= rows; r++) {
        verts[r] = [];
        const sy = (r / rows) * bh;
        for (let c = 0; c <= cols; c++) {
          const sx = (c / cols) * bw;
          const [dx, dy] = warpPoint(bx + sx, by + sy, pins);
          verts[r][c] = { sx, sy, dx, dy };
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v00 = verts[r][c];
          const v10 = verts[r][c + 1];
          const v01 = verts[r + 1][c];
          const v11 = verts[r + 1][c + 1];
          drawTexturedTriangle(targetCtx, srcCanvas, v00.sx, v00.sy, v10.sx, v10.sy, v01.sx, v01.sy, v00.dx, v00.dy, v10.dx, v10.dy, v01.dx, v01.dy);
          drawTexturedTriangle(targetCtx, srcCanvas, v10.sx, v10.sy, v11.sx, v11.sy, v01.sx, v01.sy, v10.dx, v10.dy, v11.dx, v11.dy, v01.dx, v01.dy);
        }
      }
    }

    if (showPins) {
      targetCtx.save();
      for (const p of pins) {
        targetCtx.strokeStyle = 'rgba(230, 119, 0, 0.55)';
        targetCtx.lineWidth = 2;
        targetCtx.setLineDash([4, 3]);
        targetCtx.beginPath();
        targetCtx.moveTo(p.rx, p.ry);
        targetCtx.lineTo(p.x, p.y);
        targetCtx.stroke();
        targetCtx.setLineDash([]);

        targetCtx.fillStyle = '#e67700';
        targetCtx.strokeStyle = '#ffffff';
        targetCtx.lineWidth = 2.5;
        targetCtx.beginPath();
        targetCtx.arc(p.x, p.y, 8, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.stroke();
      }
      targetCtx.restore();
    }
  }

  document.getElementById('btn-spawn-warp').addEventListener('click', () => {
    if (state.selection) commitSelection();
    const bounds = findDrawingBounds();
    if (!bounds) {
      showToast('Draw something first, then click Puppet Warp!');
      return;
    }
    const off = document.createElement('canvas');
    off.width = bounds.w;
    off.height = bounds.h;
    off.getContext('2d').drawImage(drawCanvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h);
    drawCtx.clearRect(bounds.x, bounds.y, bounds.w, bounds.h);
    state.warp = {
      bx: bounds.x,
      by: bounds.y,
      bw: bounds.w,
      bh: bounds.h,
      srcCanvas: off,
      pins: [],
      draggingIdx: -1,
    };
    warpBar.classList.remove('hidden');
    renderWarp(previewCtx, true);
    showToast('Click to drop pins, then drag pins to bend!');
  });

  document.getElementById('btn-warp-reset').addEventListener('click', () => {
    if (!state.warp) return;
    state.warp.pins.forEach(p => { p.x = p.rx; p.y = p.ry; });
    renderWarp(previewCtx, true);
  });

  document.getElementById('btn-warp-bake').addEventListener('click', () => {
    if (!state.warp) return;
    renderWarp(drawCtx, false);
    state.warp = null;
    warpBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    pushHistory();
    showToast('Warped drawing stamped!');
  });

  document.getElementById('btn-warp-cancel').addEventListener('click', () => {
    if (!state.warp) return;
    drawCtx.drawImage(state.warp.srcCanvas, state.warp.bx, state.warp.by);
    state.warp = null;
    warpBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  });

  // Skeleton Rig (After Effects-style rigid cutout bones — zero disfigurement!)
  const puppetBar = document.getElementById('puppet-bar');
  const btnSkelCut = document.getElementById('btn-skel-cut');
  const btnSkelPivot = document.getElementById('btn-skel-pivot');
  const btnSkelPose = document.getElementById('btn-skel-pose');

  function setSkelMode(mode) {
    if (!state.puppet) return;
    state.puppet.mode = mode;
    btnSkelCut.classList.toggle('active', mode === 'cut');
    btnSkelPivot.classList.toggle('active', mode === 'pivot');
    btnSkelPose.classList.toggle('active', mode === 'pose');
    renderSkeletonPreview();
  }

  btnSkelCut.addEventListener('click', () => setSkelMode('cut'));
  btnSkelPivot.addEventListener('click', () => setSkelMode('pivot'));
  btnSkelPose.addEventListener('click', () => setSkelMode('pose'));

  function getHandlePos(part) {
    const len = 62;
    return {
      x: part.x + Math.cos(part.angle - Math.PI / 2) * len,
      y: part.y + Math.sin(part.angle - Math.PI / 2) * len,
    };
  }

  function renderSkeletonParts(targetCtx) {
    const skel = state.puppet;
    if (!skel) return;
    for (const part of skel.parts) {
      targetCtx.save();
      targetCtx.translate(part.x, part.y);
      targetCtx.rotate(part.angle);
      targetCtx.drawImage(part.canvas, -part.pivotLocalX, -part.pivotLocalY);
      targetCtx.restore();
    }
  }

  function renderSkeletonPreview(marqueeRect = null) {
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    const skel = state.puppet;
    if (!skel) return;

    renderSkeletonParts(previewCtx);

    // Draw cut marquee if dragging
    if (marqueeRect) {
      previewCtx.save();
      previewCtx.strokeStyle = '#ff922b';
      previewCtx.fillStyle = 'rgba(255, 146, 43, 0.12)';
      previewCtx.lineWidth = 2;
      previewCtx.setLineDash([6, 4]);
      previewCtx.fillRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      previewCtx.strokeRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      previewCtx.restore();
    }

    // Draw bone handles
    previewCtx.save();
    for (const part of skel.parts) {
      const h = getHandlePos(part);
      // Bone stick
      previewCtx.strokeStyle = part.isRoot ? '#4f8cff' : '#7950f2';
      previewCtx.lineWidth = 2.5;
      previewCtx.beginPath();
      previewCtx.moveTo(part.x, part.y);
      previewCtx.lineTo(h.x, h.y);
      previewCtx.stroke();

      // Rotate handle (green)
      if (skel.mode === 'pose') {
        previewCtx.fillStyle = '#3fb950';
        previewCtx.strokeStyle = '#ffffff';
        previewCtx.lineWidth = 2;
        previewCtx.beginPath();
        previewCtx.arc(h.x, h.y, 7.5, 0, Math.PI * 2);
        previewCtx.fill();
        previewCtx.stroke();
      }

      // Joint pivot dot
      previewCtx.fillStyle = part.isRoot ? '#4f8cff' : (skel.mode === 'pivot' ? '#ff922b' : '#7950f2');
      previewCtx.strokeStyle = '#ffffff';
      previewCtx.lineWidth = 2.5;
      previewCtx.beginPath();
      previewCtx.arc(part.x, part.y, 9, 0, Math.PI * 2);
      previewCtx.fill();
      previewCtx.stroke();
    }
    previewCtx.restore();
  }

  document.getElementById('btn-spawn-puppet').addEventListener('click', () => {
    if (state.selection) commitSelection();
    // Save backup of entire drawCanvas so Cancel restores cleanly
    const backup = document.createElement('canvas');
    backup.width = WIDTH;
    backup.height = HEIGHT;
    backup.getContext('2d').drawImage(drawCanvas, 0, 0);

    state.puppet = {
      mode: 'cut',
      parts: [],
      backupCanvas: backup,
      cutStart: null,
      activePart: null,
      dragType: null, // 'move' | 'rotate' | 'pivot'
      offsetX: 0,
      offsetY: 0,
    };
    puppetBar.classList.remove('hidden');
    setSkelMode('cut');
    showToast('Step 1: Drag boxes around body parts (Torso first, then Head/Arms/Legs)!');
  });

  document.getElementById('btn-skel-reset').addEventListener('click', () => {
    if (!state.puppet) return;
    for (const part of state.puppet.parts) {
      part.x = part.restX;
      part.y = part.restY;
      part.angle = 0;
    }
    renderSkeletonPreview();
    showToast('Pose reset!');
  });

  document.getElementById('btn-skel-pose-frame').addEventListener('click', () => {
    if (!state.puppet) return;
    // Render current drawCanvas + posed skeleton parts into a new frame in Poses tab
    const temp = document.createElement('canvas');
    temp.width = WIDTH;
    temp.height = HEIGHT;
    const tctx = temp.getContext('2d');
    tctx.drawImage(drawCanvas, 0, 0);
    renderSkeletonParts(tctx);
    state.frames.push({ dataUrl: temp.toDataURL() });
    renderFramesList();
    showToast(`Saved as Pose ${state.frames.length}! Keep posing or click Stamp & Close.`);
  });

  document.getElementById('btn-puppet-bake').addEventListener('click', () => {
    if (!state.puppet) return;
    renderSkeletonParts(drawCtx);
    state.puppet = null;
    puppetBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    pushHistory();
    showToast('Skeleton pose stamped!');
  });

  document.getElementById('btn-puppet-cancel').addEventListener('click', () => {
    if (!state.puppet) return;
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    drawCtx.drawImage(state.puppet.backupCanvas, 0, 0);
    state.puppet = null;
    puppetBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  });

  // Curve Pen (Illustrator-style Bezier straight & curved path tool)
  const bezierBar = document.getElementById('bezier-bar');

  function strokeBezierPath(ctx, anchors, closePath) {
    if (anchors.length < 2) return;
    ctx.save();
    ctx.globalAlpha = state.opacity;
    if (state.paintBehind && ctx === drawCtx) {
      ctx.globalCompositeOperation = 'destination-over';
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = state.size;

    if (state.gradient) {
      let minX = anchors[0].x, maxX = anchors[0].x, minY = anchors[0].y, maxY = anchors[0].y;
      for (const a of anchors) {
        if (a.x < minX) minX = a.x; if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y; if (a.y > maxY) maxY = a.y;
      }
      const grad = ctx.createLinearGradient(minX, minY, maxX === minX ? minX + 1 : maxX, maxY === minY ? minY + 1 : maxY);
      grad.addColorStop(0, state.color);
      grad.addColorStop(1, state.color2);
      ctx.strokeStyle = grad;
    } else {
      ctx.strokeStyle = state.color;
    }

    ctx.beginPath();
    ctx.moveTo(anchors[0].x, anchors[0].y);
    for (let i = 1; i < anchors.length; i++) {
      const prev = anchors[i - 1];
      const curr = anchors[i];
      ctx.bezierCurveTo(prev.outX, prev.outY, curr.inX, curr.inY, curr.x, curr.y);
    }
    if (closePath && anchors.length >= 2) {
      const last = anchors[anchors.length - 1];
      const first = anchors[0];
      ctx.bezierCurveTo(last.outX, last.outY, first.inX, first.inY, first.x, first.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderBezierPreview() {
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    const bez = state.bezier;
    if (!bez) return;

    strokeBezierPath(previewCtx, bez.anchors, false);

    // Rubber-band preview to cursor
    if (!bez.dragMode && bez.hoverPt && bez.anchors.length >= 1) {
      const last = bez.anchors[bez.anchors.length - 1];
      previewCtx.save();
      previewCtx.strokeStyle = 'rgba(79, 140, 255, 0.7)';
      previewCtx.lineWidth = Math.max(2, state.size * 0.6);
      previewCtx.setLineDash([6, 4]);
      previewCtx.beginPath();
      previewCtx.moveTo(last.x, last.y);
      previewCtx.bezierCurveTo(last.outX, last.outY, bez.hoverPt.x, bez.hoverPt.y, bez.hoverPt.x, bez.hoverPt.y);
      previewCtx.stroke();
      previewCtx.restore();
    }

    // Draw anchor points and Bezier handles
    previewCtx.save();
    for (let i = 0; i < bez.anchors.length; i++) {
      const a = bez.anchors[i];
      if (a.inX !== a.x || a.inY !== a.y || a.outX !== a.x || a.outY !== a.y) {
        previewCtx.strokeStyle = '#4f8cff';
        previewCtx.lineWidth = 1.5;
        previewCtx.beginPath();
        previewCtx.moveTo(a.inX, a.inY);
        previewCtx.lineTo(a.outX, a.outY);
        previewCtx.stroke();

        previewCtx.fillStyle = '#ffffff';
        previewCtx.strokeStyle = '#4f8cff';
        previewCtx.beginPath();
        previewCtx.arc(a.inX, a.inY, 4.5, 0, Math.PI * 2);
        previewCtx.fill(); previewCtx.stroke();
        previewCtx.beginPath();
        previewCtx.arc(a.outX, a.outY, 4.5, 0, Math.PI * 2);
        previewCtx.fill(); previewCtx.stroke();
      }
      previewCtx.fillStyle = i === 0 ? '#3fb950' : '#4f8cff';
      previewCtx.strokeStyle = '#ffffff';
      previewCtx.lineWidth = 2;
      previewCtx.fillRect(a.x - 5, a.y - 5, 10, 10);
      previewCtx.strokeRect(a.x - 5, a.y - 5, 10, 10);
    }
    previewCtx.restore();
  }

  function finishBezier(closePath) {
    if (!state.bezier) return;
    if (state.bezier.anchors.length >= 2) {
      strokeBezierPath(drawCtx, state.bezier.anchors, closePath);
      pushHistory();
    }
    state.bezier = null;
    bezierBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  }

  document.getElementById('btn-bez-undo').addEventListener('click', () => {
    if (!state.bezier) return;
    state.bezier.anchors.pop();
    if (state.bezier.anchors.length === 0) {
      state.bezier = null;
      bezierBar.classList.add('hidden');
    }
    renderBezierPreview();
  });
  document.getElementById('btn-bez-close').addEventListener('click', () => finishBezier(true));
  document.getElementById('btn-bez-finish').addEventListener('click', () => finishBezier(false));
  document.getElementById('btn-bez-cancel').addEventListener('click', () => {
    state.bezier = null;
    bezierBar.classList.add('hidden');
    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  });

  // Touch-friendly hit radius helper
  function hitRad(e, base = 12) {
    return e && e.pointerType === 'touch' ? Math.max(24, base * 2) : base;
  }

  // Mobile UI Controls & Sheets (Canva / ibisPaint style)
  const toolDockEl = document.querySelector('.tool-dock');
  const rightPanelEl = document.querySelector('.right-panel');
  const mobileMenuSheet = document.getElementById('mobile-menu-sheet');

  function closeAllMobileSheets() {
    toolDockEl.classList.remove('mobile-brush-open');
    rightPanelEl.classList.remove('mobile-open');
    if (mobileMenuSheet) mobileMenuSheet.classList.add('hidden');
  }

  document.getElementById('m-color-btn').addEventListener('click', () => {
    const wasOpen = toolDockEl.classList.contains('mobile-brush-open');
    closeAllMobileSheets();
    if (!wasOpen) toolDockEl.classList.add('mobile-brush-open');
  });
  document.getElementById('m-stamps-btn').addEventListener('click', () => {
    const wasOpen = rightPanelEl.classList.contains('mobile-open');
    closeAllMobileSheets();
    if (!wasOpen) rightPanelEl.classList.add('mobile-open');
  });
  document.getElementById('m-menu').addEventListener('click', () => {
    const wasOpen = !mobileMenuSheet.classList.contains('hidden');
    closeAllMobileSheets();
    if (!wasOpen) mobileMenuSheet.classList.remove('hidden');
  });
  document.getElementById('m-menu-close').addEventListener('click', closeAllMobileSheets);
  document.getElementById('m-brush-close').addEventListener('click', closeAllMobileSheets);
  document.getElementById('m-right-close').addEventListener('click', closeAllMobileSheets);

  // Mobile bottom dock tool buttons
  document.querySelectorAll('.m-tool-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAllMobileSheets();
      selectTool(btn.dataset.tool);
    });
  });
  document.getElementById('m-select-all').addEventListener('click', () => {
    closeAllMobileSheets();
    document.getElementById('btn-select-all').click();
  });

  // Mobile top bar buttons
  document.getElementById('m-undo').addEventListener('click', undo);
  document.getElementById('m-redo').addEventListener('click', redo);
  document.getElementById('m-fit').addEventListener('click', fitCanvas);
  document.getElementById('m-insert-img').addEventListener('click', () => {
    closeAllMobileSheets();
    document.getElementById('btn-insert-img').click();
  });
  document.getElementById('m-export').addEventListener('click', () => {
    closeAllMobileSheets();
    document.getElementById('btn-export-trans').click();
  });

  // Mobile Menu Sheet synced controls
  const syncCheck = (mId, dId) => {
    const mEl = document.getElementById(mId);
    const dEl = document.getElementById(dId);
    mEl.addEventListener('change', () => { dEl.checked = mEl.checked; dEl.dispatchEvent(new Event('change')); });
    dEl.addEventListener('change', () => { mEl.checked = dEl.checked; });
  };
  syncCheck('m-chk-smooth', 'chk-smooth');
  syncCheck('m-chk-wobble', 'chk-wobble');
  syncCheck('m-chk-behind', 'chk-paint-behind');
  syncCheck('m-chk-gaps', 'chk-close-gaps');
  syncCheck('m-chk-onion', 'chk-onion');

  const mBgToggle = document.getElementById('m-bg-toggle');
  mBgToggle.addEventListener('click', () => {
    const isChecker = wrapper.classList.toggle('checker');
    mBgToggle.textContent = isChecker ? '🏁 Canvas: Transparent' : '⬜ Canvas: White';
    document.getElementById('btn-bg-checker').classList.toggle('active', isChecker);
    document.getElementById('btn-bg-white').classList.toggle('active', !isChecker);
  });
  document.getElementById('m-trace').addEventListener('click', () => { closeAllMobileSheets(); document.getElementById('btn-trace-upload').click(); });
  document.getElementById('m-save').addEventListener('click', () => { closeAllMobileSheets(); document.getElementById('btn-save-proj').click(); });
  document.getElementById('m-open').addEventListener('click', () => { closeAllMobileSheets(); document.getElementById('btn-load-proj').click(); });
  document.getElementById('m-export-white').addEventListener('click', () => { closeAllMobileSheets(); document.getElementById('btn-export-white').click(); });
  document.getElementById('m-clear').addEventListener('click', () => { closeAllMobileSheets(); document.getElementById('btn-clear').click(); });

  // Auto-close right drawer on mobile when launching a rig/warp
  ['btn-spawn-rig', 'btn-spawn-puppet', 'btn-spawn-warp'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => rightPanelEl.classList.remove('mobile-open'));
  });

  // Free panning + Multi-touch Pinch-to-Zoom / 2-Finger Pan / 2-Finger Tap Undo
  let lastPan = null;
  let panPointerId = null;
  const activePointers = new Map();
  let lastPinchDist = null;
  let lastPinchMid = null;
  let multiTouchStartTime = 0;
  let multiTouchMaxCount = 0;
  let multiTouchMoved = false;

  function getTwoPointers() {
    const vals = [...activePointers.values()];
    return [vals[0], vals[1]];
  }

  // Use capture phase on viewport so multi-touch & pan are handled BEFORE drawCanvas sees them
  viewport.addEventListener('pointerdown', (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size >= 2) {
      // Cancel any single-finger draw/pan/select immediately
      state.isDrawing = false;
      state.isPanning = false;
      panPointerId = null;
      lastPan = null;
      state.points = [];
      state.marqueeStart = null;
      if (state.selection) {
        state.selection.dragging = false;
        state.selection.resizing = false;
        state.selection.rotating = false;
      }
      if (!state.selection && !state.puppet && !state.warp && !state.bezier) {
        previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      }
      multiTouchMaxCount = Math.max(multiTouchMaxCount, activePointers.size);
      if (activePointers.size === 2) {
        multiTouchStartTime = Date.now();
        multiTouchMoved = false;
        const [p1, p2] = getTwoPointers();
        lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        lastPinchMid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      }
      e.stopPropagation();
      return;
    }

    if (state.spaceDown || e.button === 1 || state.tool === 'pan') {
      state.isPanning = true;
      panPointerId = e.pointerId;
      lastPan = { x: e.clientX, y: e.clientY };
      viewport.style.cursor = 'grabbing';
      try { viewport.setPointerCapture(e.pointerId); } catch {}
      e.stopPropagation();
    }
  }, { capture: true });

  viewport.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size === 2 && lastPinchDist && lastPinchMid) {
      const [p1, p2] = getTwoPointers();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      if (Math.hypot(mid.x - lastPinchMid.x, mid.y - lastPinchMid.y) > 6 || Math.abs(dist - lastPinchDist) > 6) {
        multiTouchMoved = true;
      }

      // Pan by midpoint delta
      state.panX += mid.x - lastPinchMid.x;
      state.panY += mid.y - lastPinchMid.y;

      // Zoom around pinch midpoint (guard against tiny pinch distances)
      if (dist > 15 && lastPinchDist > 15) {
        const oldZoom = state.zoom;
        const scaleStep = Math.max(0.85, Math.min(1.18, dist / lastPinchDist));
        const newZoom = Math.max(0.2, Math.min(6, oldZoom * scaleStep));
        if (newZoom !== oldZoom) {
          const rect = viewport.getBoundingClientRect();
          const cx = rect.left + rect.width / 2 + state.panX;
          const cy = rect.top + rect.height / 2 + state.panY;
          const ratio = newZoom / oldZoom;
          state.panX -= (mid.x - cx) * (ratio - 1);
          state.panY -= (mid.y - cy) * (ratio - 1);
          state.zoom = newZoom;
        }
      }

      lastPinchDist = dist;
      lastPinchMid = mid;
      applyTransform();
      e.stopPropagation();
      return;
    }

    if (state.isPanning && lastPan && e.pointerId === panPointerId) {
      state.panX += e.clientX - lastPan.x;
      state.panY += e.clientY - lastPan.y;
      lastPan = { x: e.clientX, y: e.clientY };
      applyTransform();
      e.stopPropagation();
    }
  }, { capture: true });

  // Clean up pointers on window so a pointerId can NEVER get stuck as a ghost finger
  function handlePointerEnd(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      lastPinchDist = null;
      lastPinchMid = null;
    }
    if (activePointers.size === 0 && multiTouchMaxCount >= 2) {
      const elapsed = Date.now() - multiTouchStartTime;
      if (!multiTouchMoved && elapsed < 280) {
        if (multiTouchMaxCount === 2) { undo(); showToast('↩ Undo'); }
        else if (multiTouchMaxCount >= 3) { redo(); showToast('↪ Redo'); }
      }
      multiTouchMaxCount = 0;
    }
    if (state.isPanning && e.pointerId === panPointerId) {
      state.isPanning = false;
      panPointerId = null;
      lastPan = null;
      viewport.style.cursor = (state.tool === 'pan' || state.spaceDown) ? 'grab' : 'crosshair';
    }
  }

  window.addEventListener('pointerup', handlePointerEnd);
  window.addEventListener('pointercancel', handlePointerEnd);
  window.addEventListener('blur', () => {
    activePointers.clear();
    state.isPanning = false;
    panPointerId = null;
    lastPan = null;
  });

  drawCanvas.addEventListener('pointerdown', (e) => {
    if (activePointers.size >= 2 || state.spaceDown || e.button === 1 || state.tool === 'pan') return;
    // Close mobile popups when user starts drawing
    closeAllMobileSheets();

    const pt = getCanvasPoint(e);

    if (state.warp) {
      const pins = state.warp.pins;
      const hitIdx = pins.findIndex(p => Math.hypot(pt.x - p.x, pt.y - p.y) <= hitRad(e, 13));
      if (e.button === 2 && hitIdx !== -1) {
        pins.splice(hitIdx, 1);
        renderWarp(previewCtx, true);
        return;
      }
      if (hitIdx !== -1) {
        state.warp.draggingIdx = hitIdx;
      } else {
        pins.push({ rx: pt.x, ry: pt.y, x: pt.x, y: pt.y });
        state.warp.draggingIdx = pins.length - 1;
        renderWarp(previewCtx, true);
      }
      drawCanvas.setPointerCapture(e.pointerId);
      return;
    }

    if (state.puppet) {
      const skel = state.puppet;
      if (skel.mode === 'cut') {
        skel.cutStart = pt;
        drawCanvas.setPointerCapture(e.pointerId);
        return;
      }
      if (skel.mode === 'pivot') {
        const hit = [...skel.parts].reverse().find(p => Math.hypot(pt.x - p.x, pt.y - p.y) <= hitRad(e, 14));
        if (hit) {
          skel.activePart = hit;
          skel.dragType = 'pivot';
          drawCanvas.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (skel.mode === 'pose') {
        // Check rotate handle first
        const rotHit = [...skel.parts].reverse().find(p => {
          const h = getHandlePos(p);
          return Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRad(e, 13);
        });
        if (rotHit) {
          skel.activePart = rotHit;
          skel.dragType = 'rotate';
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
        // Check pivot dot or inside part
        const moveHit = [...skel.parts].reverse().find(p => Math.hypot(pt.x - p.x, pt.y - p.y) <= hitRad(e, 15));
        if (moveHit) {
          skel.activePart = moveHit;
          skel.dragType = 'move';
          skel.offsetX = pt.x - moveHit.x;
          skel.offsetY = pt.y - moveHit.y;
          drawCanvas.setPointerCapture(e.pointerId);
        }
      }
      return;
    }

    if (state.activeStamp) {
      renderStampAt(drawCtx, state.activeStamp, pt.x, pt.y);
      pushHistory();
      return;
    }

    if (state.tool === 'select') {
      if (state.selection) {
        const sel = state.selection;
        const rHit = hitRad(e, 14);
        const rotH = getSelectionRotHandle(sel);
        if (Math.hypot(pt.x - rotH.x, pt.y - rotH.y) <= rHit) {
          sel.rotating = true;
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
        const resH = getSelectionResizeHandle(sel);
        if (Math.hypot(pt.x - resH.x, pt.y - resH.y) <= rHit) {
          sel.resizing = true;
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
        // Check inside selection box (in rotated local coords)
        const cx = sel.x + sel.w / 2, cy = sel.y + sel.h / 2;
        const a = -(sel.angle || 0);
        const lx = (pt.x - cx) * Math.cos(a) - (pt.y - cy) * Math.sin(a);
        const ly = (pt.x - cx) * Math.sin(a) + (pt.y - cy) * Math.cos(a);
        if (Math.abs(lx) <= sel.w / 2 && Math.abs(ly) <= sel.h / 2) {
          sel.dragging = true;
          sel.offsetX = pt.x - sel.x;
          sel.offsetY = pt.y - sel.y;
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
        // Clicked outside: place current selection and start new marquee
        commitSelection();
      }
      state.isDrawing = true;
      state.marqueeStart = pt;
      drawCanvas.setPointerCapture(e.pointerId);
      return;
    }

    if (state.tool === 'fill') {
      floodFill(pt.x, pt.y, state.color);
      pushHistory();
      return;
    }

    if (state.tool === 'eyedropper') {
      const px = Math.max(0, Math.min(WIDTH - 1, Math.floor(pt.x)));
      const py = Math.max(0, Math.min(HEIGHT - 1, Math.floor(pt.y)));
      let d = drawCtx.getImageData(px, py, 1, 1).data;
      if (d[3] === 0 && state.traceImg) {
        const td = traceCtx.getImageData(px, py, 1, 1).data;
        if (td[3] > 0) d = td;
      }
      const toHex = (n) => n.toString(16).padStart(2, '0');
      const hex = d[3] === 0 ? '#ffffff' : `#${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`;
      setColor(hex, null);
      showToast(`💧 Picked ${hex}`);
      selectTool(state.prevTool || 'pen');
      return;
    }

    if (state.tool === 'bezier') {
      if (!state.bezier) {
        state.bezier = { anchors: [], dragMode: null, dragIdx: -1, hoverPt: null };
        bezierBar.classList.remove('hidden');
      }
      const anchors = state.bezier.anchors;

      // 1. Check existing Bezier handles (in/out)
      const rHit = hitRad(e, 10);
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        if ((a.inX !== a.x || a.inY !== a.y) && Math.hypot(pt.x - a.inX, pt.y - a.inY) <= rHit) {
          state.bezier.dragMode = 'moveIn';
          state.bezier.dragIdx = i;
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
        if ((a.outX !== a.x || a.outY !== a.y) && Math.hypot(pt.x - a.outX, pt.y - a.outY) <= rHit) {
          state.bezier.dragMode = 'moveOut';
          state.bezier.dragIdx = i;
          drawCanvas.setPointerCapture(e.pointerId);
          return;
        }
      }

      // 2. Check existing anchor points
      const hitIdx = anchors.findIndex(a => Math.hypot(pt.x - a.x, pt.y - a.y) <= hitRad(e, 11));
      if (hitIdx !== -1) {
        const a = anchors[hitIdx];
        // Right-click or Alt+Click toggles Straight Corner <-> Smooth Curve
        if (e.button === 2 || e.altKey) {
          const isStraight = (a.inX === a.x && a.inY === a.y && a.outX === a.x && a.outY === a.y);
          if (!isStraight) {
            a.inX = a.x; a.inY = a.y; a.outX = a.x; a.outY = a.y;
          } else {
            const prev = anchors[hitIdx - 1] || a;
            const next = anchors[hitIdx + 1] || a;
            const dx = (next.x - prev.x) * 0.22 || 30;
            const dy = (next.y - prev.y) * 0.22;
            a.inX = a.x - dx; a.inY = a.y - dy;
            a.outX = a.x + dx; a.outY = a.y + dy;
          }
          renderBezierPreview();
          return;
        }
        // Clicking green first anchor closes & finishes shape
        if (hitIdx === 0 && anchors.length >= 3) {
          finishBezier(true);
          return;
        }
        state.bezier.dragMode = 'moveAnchor';
        state.bezier.dragIdx = hitIdx;
        drawCanvas.setPointerCapture(e.pointerId);
        return;
      }

      // 3. Add new anchor point
      anchors.push({ x: pt.x, y: pt.y, inX: pt.x, inY: pt.y, outX: pt.x, outY: pt.y });
      state.bezier.dragMode = 'new';
      state.bezier.dragIdx = anchors.length - 1;
      renderBezierPreview();
      drawCanvas.setPointerCapture(e.pointerId);
      return;
    }

    if (state.tool === 'text') {
      state.pendingTextPt = pt;
      const pop = document.getElementById('text-popover');
      pop.classList.remove('hidden');
      const inp = document.getElementById('text-input');
      inp.value = '';
      inp.focus();
      return;
    }

    state.isDrawing = true;
    state.startPt = pt;
    state.points = [pt];
    if (state.tool === 'steady') {
      state.stabilizerPt = { x: pt.x, y: pt.y };
    }
    drawCanvas.setPointerCapture(e.pointerId);
  });

  drawCanvas.addEventListener('pointermove', (e) => {
    if (state.isPanning || activePointers.size >= 2) return;

    const pt = getCanvasPoint(e);

    if (state.warp) {
      if (state.warp.draggingIdx !== -1) {
        const pin = state.warp.pins[state.warp.draggingIdx];
        pin.x = pt.x;
        pin.y = pt.y;
        renderWarp(previewCtx, true);
      }
      return;
    }

    if (state.puppet) {
      const skel = state.puppet;
      if (skel.mode === 'cut' && skel.cutStart) {
        const x = Math.min(skel.cutStart.x, pt.x);
        const y = Math.min(skel.cutStart.y, pt.y);
        const w = Math.abs(pt.x - skel.cutStart.x);
        const h = Math.abs(pt.y - skel.cutStart.y);
        renderSkeletonPreview({ x, y, w, h });
        return;
      }
      if (skel.activePart) {
        const part = skel.activePart;
        if (skel.dragType === 'pivot') {
          // Move pivot point without moving pixels
          const dx = pt.x - part.x;
          const dy = pt.y - part.y;
          const cos = Math.cos(-part.angle);
          const sin = Math.sin(-part.angle);
          part.pivotLocalX += dx * cos - dy * sin;
          part.pivotLocalY += dx * sin + dy * cos;
          part.x = pt.x;
          part.y = pt.y;
          part.restX = pt.x;
          part.restY = pt.y;
          renderSkeletonPreview();
        } else if (skel.dragType === 'rotate') {
          part.angle = Math.atan2(pt.y - part.y, pt.x - part.x) + Math.PI / 2;
          renderSkeletonPreview();
        } else if (skel.dragType === 'move') {
          const newX = pt.x - skel.offsetX;
          const newY = pt.y - skel.offsetY;
          const dx = newX - part.x;
          const dy = newY - part.y;
          part.x = newX;
          part.y = newY;
          if (part.isRoot) {
            for (const other of skel.parts) {
              if (other !== part) {
                other.x += dx;
                other.y += dy;
              }
            }
          }
          renderSkeletonPreview();
        }
      }
      return;
    }

    if (state.activeStamp) {
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      previewCtx.save();
      previewCtx.globalAlpha = 0.55;
      renderStampAt(previewCtx, state.activeStamp, pt.x, pt.y);
      previewCtx.restore();
      return;
    }

    if (state.tool === 'bezier' && state.bezier) {
      const bez = state.bezier;
      const a = bez.anchors[bez.dragIdx];
      if (bez.dragMode && a) {
        if (bez.dragMode === 'new' || bez.dragMode === 'moveOut') {
          a.outX = pt.x;
          a.outY = pt.y;
          if (!e.altKey) {
            a.inX = 2 * a.x - pt.x;
            a.inY = 2 * a.y - pt.y;
          }
        } else if (bez.dragMode === 'moveIn') {
          a.inX = pt.x;
          a.inY = pt.y;
          if (!e.altKey) {
            a.outX = 2 * a.x - pt.x;
            a.outY = 2 * a.y - pt.y;
          }
        } else if (bez.dragMode === 'moveAnchor') {
          const dx = pt.x - a.x;
          const dy = pt.y - a.y;
          a.x = pt.x; a.y = pt.y;
          a.inX += dx; a.inY += dy;
          a.outX += dx; a.outY += dy;
        }
      } else {
        bez.hoverPt = pt;
      }
      renderBezierPreview();
      return;
    }

    if (state.tool === 'select') {
      const sel = state.selection;
      if (sel && sel.rotating) {
        const cx = sel.x + sel.w / 2, cy = sel.y + sel.h / 2;
        sel.angle = Math.atan2(pt.y - cy, pt.x - cx) + Math.PI / 2;
        renderSelectionPreview();
        return;
      }
      if (sel && sel.dragging) {
        sel.x = pt.x - sel.offsetX;
        sel.y = pt.y - sel.offsetY;
        renderSelectionPreview();
        return;
      }
      if (sel && sel.resizing) {
        sel.w = Math.max(16, pt.x - sel.x);
        sel.h = Math.max(16, pt.y - sel.y);
        renderSelectionPreview();
        return;
      }
      if (state.isDrawing && state.marqueeStart) {
        previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
        const x = Math.min(state.marqueeStart.x, pt.x);
        const y = Math.min(state.marqueeStart.y, pt.y);
        const w = Math.abs(pt.x - state.marqueeStart.x);
        const h = Math.abs(pt.y - state.marqueeStart.y);
        previewCtx.save();
        previewCtx.strokeStyle = '#4f8cff';
        previewCtx.fillStyle = 'rgba(79, 140, 255, 0.1)';
        previewCtx.lineWidth = 2;
        previewCtx.setLineDash([6, 4]);
        previewCtx.fillRect(x, y, w, h);
        previewCtx.strokeRect(x, y, w, h);
        previewCtx.restore();
        return;
      }
      return;
    }

    if (!state.isDrawing) return;

    if (state.tool === 'pen' || state.tool === 'eraser') {
      state.points.push(pt);
      if (state.tool === 'eraser') {
        drawSmoothStroke(drawCtx, state.points.slice(-2), state.color, state.size * 2.2, true);
      } else {
        previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
        drawSmoothStroke(previewCtx, state.points, state.color, state.size, false);
      }
    } else if (state.tool === 'steady') {
      const radius = 18;
      const sp = state.stabilizerPt;
      const d = Math.hypot(pt.x - sp.x, pt.y - sp.y);
      if (d > radius) {
        sp.x = pt.x - ((pt.x - sp.x) / d) * radius;
        sp.y = pt.y - ((pt.y - sp.y) / d) * radius;
        state.points.push({ x: sp.x, y: sp.y });
      }
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      drawSmoothStroke(previewCtx, state.points, state.color, state.size, false);
      // Draw subtle stabilizer tether so user feels the smooth lag
      previewCtx.save();
      previewCtx.strokeStyle = 'rgba(79, 140, 255, 0.65)';
      previewCtx.lineWidth = 1.5;
      previewCtx.beginPath();
      previewCtx.moveTo(sp.x, sp.y);
      previewCtx.lineTo(pt.x, pt.y);
      previewCtx.stroke();
      previewCtx.fillStyle = '#4f8cff';
      previewCtx.beginPath();
      previewCtx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
      previewCtx.fill();
      previewCtx.restore();
    } else {
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      drawShape(previewCtx, state.tool, state.startPt, pt, 0);
    }
  });

  drawCanvas.addEventListener('pointerup', (e) => {
    if (state.isPanning) {
      state.isPanning = false;
      lastPan = null;
      return;
    }

    if (state.warp) {
      state.warp.draggingIdx = -1;
      return;
    }

    if (state.puppet) {
      const skel = state.puppet;
      if (skel.mode === 'cut' && skel.cutStart) {
        const pt = getCanvasPoint(e);
        const x = Math.max(0, Math.floor(Math.min(skel.cutStart.x, pt.x)));
        const y = Math.max(0, Math.floor(Math.min(skel.cutStart.y, pt.y)));
        const w = Math.min(WIDTH - x, Math.ceil(Math.abs(pt.x - skel.cutStart.x)));
        const h = Math.min(HEIGHT - y, Math.ceil(Math.abs(pt.y - skel.cutStart.y)));
        skel.cutStart = null;
        if (w > 8 && h > 8) {
          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          off.getContext('2d').drawImage(drawCanvas, x, y, w, h, 0, 0, w, h);
          drawCtx.clearRect(x, y, w, h);
          const isRoot = skel.parts.length === 0;
          skel.parts.push({
            canvas: off,
            pivotLocalX: w / 2,
            pivotLocalY: h / 2,
            x: x + w / 2,
            y: y + h / 2,
            restX: x + w / 2,
            restY: y + h / 2,
            angle: 0,
            isRoot,
          });
          showToast(isRoot
            ? 'Torso/Root cut! Cut more parts, or click 🎯 Set Joint / 🔄 Pose.'
            : `Part ${skel.parts.length} cut! Click 🎯 Set Joint to place shoulder/hip, or 🔄 Pose.`);
        }
        renderSkeletonPreview();
      }
      skel.activePart = null;
      skel.dragType = null;
      return;
    }

    if (state.tool === 'bezier' && state.bezier) {
      state.bezier.dragMode = null;
      state.bezier.dragIdx = -1;
      renderBezierPreview();
      return;
    }

    if (state.tool === 'select') {
      if (state.selection && (state.selection.dragging || state.selection.resizing || state.selection.rotating)) {
        state.selection.dragging = false;
        state.selection.resizing = false;
        state.selection.rotating = false;
        return;
      }
      if (state.isDrawing && state.marqueeStart) {
        state.isDrawing = false;
        const pt = getCanvasPoint(e);
        const x = Math.max(0, Math.floor(Math.min(state.marqueeStart.x, pt.x)));
        const y = Math.max(0, Math.floor(Math.min(state.marqueeStart.y, pt.y)));
        const w = Math.min(WIDTH - x, Math.ceil(Math.abs(pt.x - state.marqueeStart.x)));
        const h = Math.min(HEIGHT - y, Math.ceil(Math.abs(pt.y - state.marqueeStart.y)));
        state.marqueeStart = null;
        previewCtx.clearRect(0, 0, WIDTH, HEIGHT);

        if (w > 6 && h > 6) {
          const imgData = drawCtx.getImageData(x, y, w, h);
          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          off.getContext('2d').putImageData(imgData, 0, 0);
          drawCtx.clearRect(x, y, w, h);
          state.selection = { x, y, w, h, canvas: off, dragging: false, resizing: false, offsetX: 0, offsetY: 0 };
          selectionBar.classList.remove('hidden');
          renderSelectionPreview();
        }
        return;
      }
    }

    if (!state.isDrawing) return;
    state.isDrawing = false;
    const pt = getCanvasPoint(e);

    previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    if (state.tool === 'pen') {
      drawSmoothStroke(drawCtx, state.points, state.color, state.size, false);
    } else if (state.tool === 'steady') {
      if (state.stabilizerPt) state.points.push({ x: state.stabilizerPt.x, y: state.stabilizerPt.y });
      const cleaned = simplifyPoints(state.points, 2.2);
      const prevSmooth = state.smooth;
      state.smooth = true;
      drawSmoothStroke(drawCtx, cleaned, state.color, state.size, false);
      state.smooth = prevSmooth;
      state.stabilizerPt = null;
    } else if (state.tool !== 'eraser') {
      drawShape(drawCtx, state.tool, state.startPt, pt, 1.5);
    }
    pushHistory();
  });

  drawCanvas.addEventListener('dblclick', () => {
    if (state.tool === 'bezier' && state.bezier) {
      // Remove duplicate anchor added by the second click of dblclick
      if (state.bezier.anchors.length > 2) state.bezier.anchors.pop();
      finishBezier(false);
    }
  });

  drawCanvas.addEventListener('contextmenu', (e) => {
    if (state.puppet || state.warp || state.bezier) e.preventDefault();
  });

  drawCanvas.addEventListener('pointerleave', () => {
    if (state.activeStamp) previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  });

  // Text Tool Popover
  function commitText() {
    const val = document.getElementById('text-input').value.trim();
    const size = document.getElementById('text-size').value;
    if (val && state.pendingTextPt) {
      drawCtx.save();
      drawCtx.fillStyle = state.color;
      drawCtx.font = `bold ${size}px "Comic Sans MS", "Segoe Print", cursive, sans-serif`;
      drawCtx.textBaseline = 'middle';
      drawCtx.fillText(val, state.pendingTextPt.x, state.pendingTextPt.y);
      drawCtx.restore();
      pushHistory();
    }
    document.getElementById('text-popover').classList.add('hidden');
  }
  document.getElementById('btn-text-ok').addEventListener('click', commitText);
  document.getElementById('btn-text-cancel').addEventListener('click', () => {
    document.getElementById('text-popover').classList.add('hidden');
  });
  document.getElementById('text-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitText();
    if (e.key === 'Escape') document.getElementById('text-popover').classList.add('hidden');
  });

  // Custom Reusable Stamps (My Saved Parts / Heads — persisted in localStorage)
  const CUSTOM_STAMPS_KEY = 'doodleStudio.customStamps.v1';

  function loadCustomStamps() {
    try {
      const raw = localStorage.getItem(CUSTOM_STAMPS_KEY);
      state.customStamps = raw ? JSON.parse(raw) : [];
    } catch {
      state.customStamps = [];
    }
    renderCustomStamps();
  }

  function persistCustomStamps() {
    try {
      localStorage.setItem(CUSTOM_STAMPS_KEY, JSON.stringify(state.customStamps));
    } catch {
      showToast('Storage full — delete old custom stamps to save more.');
    }
  }

  function renderCustomStamps() {
    const grid = document.getElementById('stamp-grid-custom');
    grid.innerHTML = '';
    if (state.customStamps.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1;font-size:11px;color:var(--text-muted);padding:4px 0;">Draw a head/character & click <b>+ Save</b> to reuse it across scenes!</div>';
      return;
    }
    state.customStamps.forEach((item, idx) => {
      const wrap = document.createElement('div');
      wrap.style.position = 'relative';
      const btn = document.createElement('button');
      btn.className = 'stamp-btn';
      btn.style.width = '100%';
      btn.innerHTML = `<img src="${item.dataUrl}" style="width:42px;height:42px;object-fit:contain;background:#fff;border-radius:4px;" alt="${item.name}" /><span>${item.name}</span>`;
      btn.addEventListener('click', () => {
        const img = new Image();
        img.onload = () => {
          state.activeStamp = {
            name: item.name,
            draw(ctx) {
              ctx.drawImage(img, -item.w / 2, -item.h / 2, item.w, item.h);
            }
          };
          document.querySelectorAll('.stamp-btn').forEach(b => b.classList.remove('active'));
          document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          closeAllMobileSheets();
          showToast(`Click canvas to place "${item.name}"`);
        };
        img.src = item.dataUrl;
      });

      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Delete saved stamp';
      del.style.cssText = 'position:absolute;top:2px;right:2px;width:18px;height:18px;padding:0;font-size:12px;line-height:1;background:rgba(0,0,0,0.6);color:#fff;border-radius:50%;';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        state.customStamps.splice(idx, 1);
        persistCustomStamps();
        renderCustomStamps();
      });

      wrap.appendChild(btn);
      wrap.appendChild(del);
      grid.appendChild(wrap);
    });
  }

  let pendingStampCanvas = null;

  document.getElementById('btn-save-custom-stamp').addEventListener('click', () => {
    let cropCanvas = null;
    if (state.selection) {
      cropCanvas = state.selection.canvas;
    } else {
      const b = findDrawingBounds();
      if (!b) {
        showToast('Draw something (or select a head with Select/Move) first!');
        return;
      }
      cropCanvas = document.createElement('canvas');
      cropCanvas.width = b.w;
      cropCanvas.height = b.h;
      cropCanvas.getContext('2d').drawImage(drawCanvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    }
    pendingStampCanvas = cropCanvas;
    const pop = document.getElementById('stamp-name-popover');
    const inp = document.getElementById('stamp-name-input');
    inp.value = `Part ${state.customStamps.length + 1}`;
    pop.classList.remove('hidden');
    inp.focus();
    inp.select();
  });

  function commitCustomStampName() {
    const pop = document.getElementById('stamp-name-popover');
    const name = document.getElementById('stamp-name-input').value.trim();
    pop.classList.add('hidden');
    if (!name || !pendingStampCanvas) {
      pendingStampCanvas = null;
      return;
    }
    const maxDim = 260;
    const scale = Math.min(1, maxDim / Math.max(pendingStampCanvas.width, pendingStampCanvas.height));
    const w = Math.round(pendingStampCanvas.width * scale);
    const h = Math.round(pendingStampCanvas.height * scale);

    state.customStamps.push({
      name: name.slice(0, 14),
      w,
      h,
      dataUrl: pendingStampCanvas.toDataURL('image/png'),
    });
    pendingStampCanvas = null;
    persistCustomStamps();
    renderCustomStamps();
    showToast(`Saved "${name}" to My Saved Parts!`);
  }

  document.getElementById('btn-stamp-name-ok').addEventListener('click', commitCustomStampName);
  document.getElementById('btn-stamp-name-cancel').addEventListener('click', () => {
    pendingStampCanvas = null;
    document.getElementById('stamp-name-popover').classList.add('hidden');
  });
  document.getElementById('stamp-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitCustomStampName();
    if (e.key === 'Escape') {
      pendingStampCanvas = null;
      document.getElementById('stamp-name-popover').classList.add('hidden');
    }
  });

  // Stamps Panel
  function initStamps() {
    const map = [
      ['chars', 'stamp-grid-chars'],
      ['faces', 'stamp-grid-faces'],
      ['props', 'stamp-grid-props'],
    ];
    for (const [key, elId] of map) {
      const grid = document.getElementById(elId);
      DoodleStamps.STAMPS[key].forEach(stamp => {
        const btn = document.createElement('button');
        btn.className = 'stamp-btn';
        btn.innerHTML = `<span class="stamp-emoji">${stamp.icon}</span><span>${stamp.name}</span>`;
        btn.addEventListener('click', () => {
          state.activeStamp = stamp;
          document.querySelectorAll('.stamp-btn').forEach(b => b.classList.remove('active'));
          document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          closeAllMobileSheets();
          showToast(`Click canvas to place "${stamp.name}"`);
        });
        grid.appendChild(btn);
      });
    }

    document.getElementById('stamp-scale').addEventListener('input', (e) => {
      state.stampScale = Number(e.target.value) / 100;
      document.getElementById('stamp-scale-val').textContent = e.target.value;
    });
    document.getElementById('chk-stamp-flip').addEventListener('change', (e) => {
      state.stampFlip = e.target.checked;
    });
  }

  // Poseable Stickman Rig
  const rig = new DoodleStamps.StickmanRig(document.getElementById('rig-overlay'));
  document.getElementById('btn-spawn-rig').addEventListener('click', () => {
    rig.show();
    document.getElementById('rig-bar').classList.remove('hidden');
  });
  document.getElementById('rig-hair').addEventListener('change', (e) => rig.hair = e.target.checked);
  document.getElementById('rig-face').addEventListener('change', (e) => rig.face = e.target.value);
  document.getElementById('btn-rig-cancel').addEventListener('click', () => {
    rig.hide();
    document.getElementById('rig-bar').classList.add('hidden');
  });
  document.getElementById('btn-rig-bake').addEventListener('click', () => {
    rig.bakeToCanvas(drawCtx, Math.max(4, state.size), state.wobble ? 1.4 : 0);
    rig.hide();
    document.getElementById('rig-bar').classList.add('hidden');
    pushHistory();
    showToast('Stickman stamped!');
  });

  // Right Panel Tabs
  document.querySelectorAll('.panel-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
    });
  });

  // Frames / Poses
  function initFrames() {
    state.frames = [{ dataUrl: drawCanvas.toDataURL() }];
    state.currentFrame = 0;
    renderFramesList();
  }

  function saveCurrentFrameSnapshot() {
    if (state.frames[state.currentFrame]) {
      state.frames[state.currentFrame].dataUrl = drawCanvas.toDataURL();
      renderFramesList();
    }
  }

  function loadFrame(idx) {
    state.currentFrame = idx;
    const img = new Image();
    img.onload = () => {
      drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
      drawCtx.drawImage(img, 0, 0);
      state.history = [drawCtx.getImageData(0, 0, WIDTH, HEIGHT)];
      state.historyIdx = 0;
      renderOnionSkin();
      renderFramesList();
    };
    img.src = state.frames[idx].dataUrl;
  }

  function renderOnionSkin() {
    onionCtx.clearRect(0, 0, WIDTH, HEIGHT);
    if (!state.onion || state.currentFrame === 0) return;
    const prev = state.frames[state.currentFrame - 1];
    if (!prev) return;
    const img = new Image();
    img.onload = () => {
      onionCtx.save();
      onionCtx.globalAlpha = 0.25;
      onionCtx.drawImage(img, 0, 0);
      onionCtx.restore();
    };
    img.src = prev.dataUrl;
  }

  function renderFramesList() {
    const list = document.getElementById('frames-list');
    document.getElementById('frame-count').textContent = state.frames.length;
    list.innerHTML = '';
    state.frames.forEach((f, i) => {
      const card = document.createElement('div');
      card.className = 'frame-card' + (i === state.currentFrame ? ' active' : '');
      card.innerHTML = `
        <img class="frame-thumb" src="${f.dataUrl}" alt="Pose ${i + 1}" />
        <div class="frame-meta"><strong>Pose ${i + 1}</strong></div>
        ${state.frames.length > 1 ? '<button class="frame-del" title="Delete Pose">🗑</button>' : ''}
      `;
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('frame-del')) {
          state.frames.splice(i, 1);
          const next = Math.min(state.currentFrame, state.frames.length - 1);
          loadFrame(next);
        } else if (i !== state.currentFrame) {
          loadFrame(i);
        }
      });
      list.appendChild(card);
    });
  }

  document.getElementById('btn-frame-add').addEventListener('click', () => {
    const blank = document.createElement('canvas');
    blank.width = WIDTH; blank.height = HEIGHT;
    state.frames.push({ dataUrl: blank.toDataURL() });
    loadFrame(state.frames.length - 1);
  });

  document.getElementById('btn-frame-dup').addEventListener('click', () => {
    saveCurrentFrameSnapshot();
    const copyUrl = state.frames[state.currentFrame].dataUrl;
    state.frames.splice(state.currentFrame + 1, 0, { dataUrl: copyUrl });
    loadFrame(state.currentFrame + 1);
    showToast('Pose duplicated!');
  });

  // Insert Image onto Drawing (as movable/resizable/warpable selection)
  function insertImageObj(img) {
    if (state.selection) commitSelection();
    selectTool('select');
    const maxDim = 520;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(20, Math.round(img.width * scale));
    const h = Math.max(20, Math.round(img.height * scale));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d').drawImage(img, 0, 0, w, h);

    // Center inside the 1280x720 artboard area
    const x = Math.round(WIDTH / 2 - w / 2);
    const y = Math.round(HEIGHT / 2 - h / 2);
    state.selection = { x, y, w, h, canvas: off, dragging: false, resizing: false, offsetX: 0, offsetY: 0 };
    selectionBar.classList.remove('hidden');
    renderSelectionPreview();
    showToast('Image inserted! Drag to move, resize, or click 📌 Warp to fit a board!');
  }

  document.getElementById('btn-insert-img').addEventListener('click', () => {
    document.getElementById('insert-img-input').click();
  });
  document.getElementById('insert-img-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => insertImageObj(img);
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  // Also support pasting an image from clipboard (Ctrl+V)
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => insertImageObj(img);
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
        break;
      }
    }
  });

  // Trace Photo Overlay
  function renderTrace() {
    traceCtx.clearRect(0, 0, WIDTH, HEIGHT);
    if (!state.traceImg) return;
    const img = state.traceImg;
    const scale = Math.min(WIDTH / img.width, HEIGHT / img.height) * 0.9;
    const w = img.width * scale;
    const h = img.height * scale;
    traceCtx.save();
    traceCtx.globalAlpha = state.traceOpacity;
    traceCtx.drawImage(img, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
    traceCtx.restore();
  }

  document.getElementById('btn-trace-upload').addEventListener('click', () => {
    document.getElementById('trace-file-input').click();
  });
  document.getElementById('trace-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        state.traceImg = img;
        document.getElementById('trace-controls').classList.remove('hidden');
        renderTrace();
        showToast('Photo loaded! Trace over it with your pen.');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });
  document.getElementById('trace-opacity').addEventListener('input', (e) => {
    state.traceOpacity = Number(e.target.value) / 100;
    renderTrace();
  });
  document.getElementById('btn-trace-clear').addEventListener('click', () => {
    state.traceImg = null;
    renderTrace();
    document.getElementById('trace-controls').classList.add('hidden');
  });

  // Export & Save/Load
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.getElementById('btn-export-trans').addEventListener('click', () => {
    const b = findDrawingBounds();
    if (!b) {
      showToast('Draw something first!');
      return;
    }
    const crop = document.createElement('canvas');
    crop.width = b.w;
    crop.height = b.h;
    crop.getContext('2d').drawImage(drawCanvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    crop.toBlob((blob) => {
      downloadBlob(blob, `doodle-pose-${state.currentFrame + 1}-transparent.png`);
      showToast('Exported tightly-cropped transparent PNG!');
    }, 'image/png');
  });

  document.getElementById('btn-export-white').addEventListener('click', () => {
    const temp = document.createElement('canvas');
    temp.width = WIDTH; temp.height = HEIGHT;
    const tctx = temp.getContext('2d');
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 0, WIDTH, HEIGHT);
    tctx.drawImage(drawCanvas, 0, 0);
    temp.toBlob((blob) => {
      downloadBlob(blob, `doodle-pose-${state.currentFrame + 1}.png`);
      showToast('Exported white-background PNG!');
    }, 'image/png');
  });

  document.getElementById('btn-copy-png').addEventListener('click', async () => {
    try {
      const blob = await new Promise(res => drawCanvas.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('Copied transparent PNG to clipboard!');
    } catch {
      showToast('Clipboard copy requires localhost (use start.bat) or Export PNG');
    }
  });

  document.getElementById('btn-save-proj').addEventListener('click', () => {
    saveCurrentFrameSnapshot();
    const payload = JSON.stringify({ version: 1, frames: state.frames });
    downloadBlob(new Blob([payload], { type: 'application/json' }), 'my-character.doodle.json');
    showToast('Project saved!');
  });

  document.getElementById('btn-load-proj').addEventListener('click', () => {
    document.getElementById('proj-file-input').click();
  });
  document.getElementById('proj-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (Array.isArray(data.frames) && data.frames.length > 0) {
          state.frames = data.frames;
          loadFrame(0);
          showToast('Project loaded!');
        }
      } catch {
        showToast('Invalid project file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.code === 'Space') {
      state.spaceDown = true;
      viewport.style.cursor = 'grab';
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (state.selection) commitSelection();
      undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (state.selection) commitSelection();
      redo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      if (state.selection) {
        e.preventDefault();
        duplicateSelection();
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection) {
      e.preventDefault();
      deleteSelection();
    } else if (e.key === 'Enter' && state.selection) {
      e.preventDefault();
      commitSelection();
    } else if (e.key === 'Enter' && state.bezier) {
      e.preventDefault();
      finishBezier(false);
    } else if (e.key === 'Escape' && state.bezier) {
      e.preventDefault();
      state.bezier = null;
      bezierBar.classList.add('hidden');
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    } else if (e.key.toLowerCase() === 'v') selectTool('select');
    else if (e.key.toLowerCase() === 'h') selectTool('pan');
    else if (e.key.toLowerCase() === 'b') selectTool('pen');
    else if (e.key.toLowerCase() === 's') selectTool('steady');
    else if (e.key.toLowerCase() === 'p') selectTool('bezier');
    else if (e.key.toLowerCase() === 'e') selectTool('eraser');
    else if (e.key.toLowerCase() === 'g') selectTool('fill');
    else if (e.key.toLowerCase() === 'i') selectTool('eyedropper');
    else if (e.key.toLowerCase() === 'l') selectTool('line');
    else if (e.key.toLowerCase() === 'd') selectTool('dot');
    else if (e.key.toLowerCase() === 'c') selectTool('circle');
    else if (e.key.toLowerCase() === 'r') selectTool('rect');
    else if (e.key.toLowerCase() === 'a') selectTool('arrow');
    else if (e.key.toLowerCase() === 't') selectTool('text');
    else if (e.key === '[') setBrushSize(Math.max(1, state.size - 2));
    else if (e.key === ']') setBrushSize(Math.min(40, state.size + 2));
    else if (e.key === '=' || e.key === '+') { state.zoom = Math.min(6, state.zoom * 1.25); applyTransform(); }
    else if (e.key === '-') { state.zoom = Math.max(0.2, state.zoom / 1.25); applyTransform(); }
    else if (e.key === '0') fitCanvas();
    else if (e.key === 'ArrowLeft') { state.panX += (e.shiftKey ? 140 : 50); applyTransform(); }
    else if (e.key === 'ArrowRight') { state.panX -= (e.shiftKey ? 140 : 50); applyTransform(); }
    else if (e.key === 'ArrowUp') { state.panY += (e.shiftKey ? 140 : 50); applyTransform(); }
    else if (e.key === 'ArrowDown') { state.panY -= (e.shiftKey ? 140 : 50); applyTransform(); }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      state.spaceDown = false;
      viewport.style.cursor = 'crosshair';
    }
  });

  // Boot
  initPalette();
  loadCustomStamps();
  initStamps();
  initFrames();
  pushHistory();
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  // Register offline PWA Service Worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
