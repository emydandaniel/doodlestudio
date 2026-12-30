(function () {
  const WIDTH = 2400;
  const HEIGHT = 1500;

  // Canvases
  const traceCanvas = document.getElementById('trace-canvas');
  const traceCtx = traceCanvas.getContext('2d');
  const onionCanvas = document.getElementById('onion-canvas');
  const onionCtx = onionCanvas.getContext('2d');
  const layersBelowCanvas = document.getElementById('layers-below-canvas');
  const layersBelowCtx = layersBelowCanvas.getContext('2d');
  const drawCanvas = document.getElementById('draw-canvas');
  const drawCtx = drawCanvas.getContext('2d', { willReadFrequently: true });
  const textLayerCanvas = document.getElementById('text-layer-canvas');
  const textLayerCtx = textLayerCanvas.getContext('2d');
  const layersAboveCanvas = document.getElementById('layers-above-canvas');
  const layersAboveCtx = layersAboveCanvas.getContext('2d');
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
    autoLayerObjects: false,
    autoLayerStrokes: false,
    touchOffset: true,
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
    editingTextId: null,
    selectedTextId: null,
    textDrag: null,
    selection: null,
    marqueeStart: null,
    lassoPoints: [],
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
      if (state.selection) {
        state.selection.opacity = state.opacity;
        renderSelectionPreview();
      }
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
    if (state.selectedTextId && toolName !== 'select' && toolName !== 'text') {
      clearSelectedText();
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
    drawCanvas.style.zIndex = '3';
    textLayerCanvas.style.zIndex = '4';
    previewCanvas.style.zIndex = state.paintBehind ? '2' : '6';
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

  // History (Undo/Redo — saves both pixels AND editable texts)
  function pushHistory() {
    const maxHist = window.innerWidth <= 900 ? 15 : 35;
    const snap = drawCtx.getImageData(0, 0, WIDTH, HEIGHT);
    const textsCopy = JSON.parse(JSON.stringify(getActiveLayerTexts()));
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push({ img: snap, texts: textsCopy });
    if (state.history.length > maxHist) state.history.shift();
    state.historyIdx = state.history.length - 1;
    saveCurrentFrameSnapshot();
  }

  function restoreHistoryEntry(entry) {
    if (!entry) return;
    if (entry.img) {
      drawCtx.putImageData(entry.img, 0, 0);
      const frame = state.frames[state.currentFrame];
      if (frame) {
        ensureFrameLayers(frame);
        frame.layers[frame.activeLayer].texts = JSON.parse(JSON.stringify(entry.texts || []));
      }
      renderActiveTexts();
    } else {
      drawCtx.putImageData(entry, 0, 0);
    }
    saveCurrentFrameSnapshot();
  }

  function undo() {
    if (state.historyIdx > 0) {
      state.historyIdx--;
      restoreHistoryEntry(state.history[state.historyIdx]);
    }
  }

  function redo() {
    if (state.historyIdx < state.history.length - 1) {
      state.historyIdx++;
      restoreHistoryEntry(state.history[state.historyIdx]);
    }
  }

  document.getElementById('btn-undo').addEventListener('click', undo);
  document.getElementById('btn-redo').addEventListener('click', redo);
  document.getElementById('btn-clear').addEventListener('click', () => {
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    const frame = state.frames[state.currentFrame];
    if (frame) {
      ensureFrameLayers(frame);
      frame.layers[frame.activeLayer].texts = [];
    }
    clearSelectedText();
    renderActiveTexts();
    pushHistory();
    showToast('Canvas cleared');
  });

  // Coordinate helper (supports Touch Offset precision cursor on phones)
  const touchCursorEl = document.getElementById('touch-cursor');
  const TOUCH_OFFSET_PX = 56;
  const OFFSET_TOOLS = new Set([
    'pen', 'steady', 'bezier', 'eraser', 'fill', 'eyedropper',
    'text', 'line', 'dot', 'circle', 'rect', 'arrow', 'curvedarrow', 'bubble', 'shadow'
  ]);

  function useTouchOffset(e) {
    return (
      state.touchOffset &&
      e && e.pointerType === 'touch' &&
      !state.isPanning &&
      !state.puppet &&
      !state.warp &&
      OFFSET_TOOLS.has(state.tool)
    );
  }

  function updateTouchCursor(e) {
    if (!touchCursorEl) return;
    if (useTouchOffset(e)) {
      touchCursorEl.style.left = `${e.clientX}px`;
      touchCursorEl.style.top = `${e.clientY - TOUCH_OFFSET_PX}px`;
      touchCursorEl.classList.remove('hidden');
    } else {
      touchCursorEl.classList.add('hidden');
    }
  }

  function hideTouchCursor() {
    if (touchCursorEl) touchCursorEl.classList.add('hidden');
  }

  function getCanvasPoint(e) {
    const rect = drawCanvas.getBoundingClientRect();
    const cy = useTouchOffset(e) ? e.clientY - TOUCH_OFFSET_PX : e.clientY;
    return {
      x: ((e.clientX - rect.left) / rect.width) * WIDTH,
      y: ((cy - rect.top) / rect.height) * HEIGHT,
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
    } else if (tool === 'curvedarrow') {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const curveOffset = Math.min(180, len * 0.28);
      const nx = dy / len;
      const ny = -dx / len;
      const cx = mx + nx * curveOffset;
      const cy = my + ny * curveOffset;

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(cx, cy, p2.x, p2.y);
      ctx.stroke();

      const angle = Math.atan2(p2.y - cy, p2.x - cx);
      const headLen = Math.max(18, state.size * 3.5);
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - headLen * Math.cos(angle - Math.PI / 6), p2.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - headLen * Math.cos(angle + Math.PI / 6), p2.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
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
    } else if (tool === 'shadow') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.max(8, Math.abs(p2.x - p1.x) / 2);
      const ry = Math.max(4, Math.abs(p2.y - p1.y) / 2);
      const shadowAlpha = state.opacity < 0.99 ? state.opacity : 0.28;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx);
      grad.addColorStop(0, `rgba(0, 0, 0, ${shadowAlpha})`);
      grad.addColorStop(0.8, `rgba(0, 0, 0, ${shadowAlpha * 0.7})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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
    previewCtx.save();
    previewCtx.globalAlpha = sel.opacity !== undefined ? sel.opacity : 1;
    previewCtx.drawImage(sel.canvas, -sel.w / 2, -sel.h / 2, sel.w, sel.h);
    previewCtx.restore();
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
    drawCtx.globalAlpha = sel.opacity !== undefined ? sel.opacity : 1;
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
    // Stamp current selection down with its exact rotation, size & opacity, then keep a shifted copy selected
    drawCtx.save();
    drawCtx.globalAlpha = sel.opacity !== undefined ? sel.opacity : 1;
    drawCtx.translate(sel.x + sel.w / 2, sel.y + sel.h / 2);
    drawCtx.rotate(sel.angle || 0);
    drawCtx.drawImage(sel.canvas, -sel.w / 2, -sel.h / 2, sel.w, sel.h);
    drawCtx.restore();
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
  function nudgeSelection(dx, dy) {
    if (!state.selection) return;
    state.selection.x += dx;
    state.selection.y += dy;
    renderSelectionPreview();
  }
  document.getElementById('btn-sel-nudge-l').addEventListener('click', () => nudgeSelection(-3, 0));
  document.getElementById('btn-sel-nudge-u').addEventListener('click', () => nudgeSelection(0, -3));
  document.getElementById('btn-sel-nudge-d').addEventListener('click', () => nudgeSelection(0, 3));
  document.getElementById('btn-sel-nudge-r').addEventListener('click', () => nudgeSelection(3, 0));
  document.getElementById('btn-sel-rmbg').addEventListener('click', () => {
    const sel = state.selection;
    if (!sel) return;
    const c = sel.canvas;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    // Edge flood-fill removal of white / near-white background so interior whites (eyes/teeth) stay intact!
    const w = c.width, h = c.height;
    const visited = new Uint8Array(w * h);
    const stack = [];
    const isLight = (i) => d[i + 3] > 0 && d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225;
    for (let x = 0; x < w; x++) {
      if (isLight(x * 4)) stack.push(x);
      if (isLight(((h - 1) * w + x) * 4)) stack.push((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      if (isLight((y * w) * 4)) stack.push(y * w);
      if (isLight((y * w + w - 1) * 4)) stack.push(y * w + w - 1);
    }
    while (stack.length > 0) {
      const p = stack.pop();
      if (visited[p]) continue;
      visited[p] = 1;
      const i = p * 4;
      if (!isLight(i)) continue;
      d[i + 3] = 0;
      const x = p % w, y = (p - x) / w;
      if (x > 0) stack.push(p - 1);
      if (x < w - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - w);
      if (y < h - 1) stack.push(p + w);
    }
    ctx.putImageData(img, 0, 0);
    renderSelectionPreview();
    showToast('✂️ White background removed (kept interior whites like eyes)!');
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

  function findDrawingBounds(sourceCanvas = drawCanvas) {
    const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    const img = sctx.getImageData(0, 0, WIDTH, HEIGHT).data;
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

  const mTouchOffsetEl = document.getElementById('m-chk-touch-offset');
  if (mTouchOffsetEl) {
    const savedOffset = localStorage.getItem('doodleStudio.touchOffset');
    state.touchOffset = savedOffset === null ? true : savedOffset === '1';
    mTouchOffsetEl.checked = state.touchOffset;
    mTouchOffsetEl.addEventListener('change', () => {
      state.touchOffset = mTouchOffsetEl.checked;
      localStorage.setItem('doodleStudio.touchOffset', state.touchOffset ? '1' : '0');
      if (!state.touchOffset) hideTouchCursor();
      showToast(state.touchOffset ? '👆 Finger Offset ON — cursor floats above finger' : '👆 Finger Offset OFF');
    });
  }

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
      try { viewport.setPointerCapture(e.pointerId); } catch { }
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
    updateTouchCursor(e);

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
      ensureFreshAutoLayer(true);
      renderStampAt(drawCtx, state.activeStamp, pt.x, pt.y);
      pushHistory();
      return;
    }

    if (state.tool === 'select') {
      const hitT = hitTestText(pt, e);
      if (hitT && !state.selection) {
        selectTextItem(hitT.item);
        state.textDrag = {
          mode: hitT.hitRotate ? 'rotate' : 'move',
          offsetX: pt.x - hitT.item.x,
          offsetY: pt.y - hitT.item.y,
        };
        drawCanvas.setPointerCapture(e.pointerId);
        return;
      }
      if (state.selectedTextId && !hitT) {
        clearSelectedText();
      }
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

    if (state.tool === 'lasso') {
      if (state.selection) commitSelection();
      state.isDrawing = true;
      state.lassoPoints = [pt];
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
        ensureFreshAutoLayer(false);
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
      const hitT = hitTestText(pt, e);
      if (hitT) {
        selectTextItem(hitT.item);
        openTextPopoverForEdit(hitT.item);
      } else {
        clearSelectedText();
        openTextPopoverNew(pt);
      }
      return;
    }

    if (state.tool !== 'eraser') {
      ensureFreshAutoLayer(false);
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
    if (state.isPanning || activePointers.size >= 2) {
      hideTouchCursor();
      return;
    }
    updateTouchCursor(e);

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

    if (state.tool === 'lasso' && state.isDrawing) {
      state.lassoPoints.push(pt);
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      if (state.lassoPoints.length > 1) {
        previewCtx.save();
        previewCtx.strokeStyle = '#4f8cff';
        previewCtx.fillStyle = 'rgba(79, 140, 255, 0.1)';
        previewCtx.lineWidth = 2;
        previewCtx.setLineDash([6, 4]);
        previewCtx.beginPath();
        previewCtx.moveTo(state.lassoPoints[0].x, state.lassoPoints[0].y);
        for (let i = 1; i < state.lassoPoints.length; i++) {
          previewCtx.lineTo(state.lassoPoints[i].x, state.lassoPoints[i].y);
        }
        previewCtx.closePath();
        previewCtx.fill();
        previewCtx.stroke();
        previewCtx.restore();
      }
      return;
    }

    if (state.tool === 'select') {
      if (state.textDrag && state.selectedTextId) {
        const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
        if (item) {
          if (state.textDrag.mode === 'rotate') {
            item.angle = Math.atan2(pt.y - item.y, pt.x - item.x) + Math.PI / 2;
          } else {
            item.x = pt.x - state.textDrag.offsetX;
            item.y = pt.y - state.textDrag.offsetY;
          }
          renderActiveTexts();
        }
        return;
      }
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
        // Compute resize in local rotated coords so resizing never jumps when rotated
        const cx = sel.x + sel.w / 2;
        const cy = sel.y + sel.h / 2;
        const a = -(sel.angle || 0);
        const lx = (pt.x - cx) * Math.cos(a) - (pt.y - cy) * Math.sin(a);
        const ly = (pt.x - cx) * Math.sin(a) + (pt.y - cy) * Math.cos(a);
        const newW = Math.max(20, Math.min(WIDTH, sel.w / 2 + lx));
        const newH = Math.max(20, Math.min(HEIGHT, sel.h / 2 + ly));
        const dW = newW - sel.w;
        const dH = newH - sel.h;
        // Keep top-left corner anchored in local space
        const shiftX = (dW / 2) * Math.cos(sel.angle || 0) - (dH / 2) * Math.sin(sel.angle || 0);
        const shiftY = (dW / 2) * Math.sin(sel.angle || 0) + (dH / 2) * Math.cos(sel.angle || 0);
        sel.w = newW;
        sel.h = newH;
        sel.x = cx + shiftX - sel.w / 2;
        sel.y = cy + shiftY - sel.h / 2;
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
    hideTouchCursor();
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

    if (state.tool === 'lasso' && state.isDrawing) {
      state.isDrawing = false;
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
      const pts = state.lassoPoints;
      state.lassoPoints = [];
      if (pts.length >= 3) {
        let minX = WIDTH, minY = HEIGHT, maxX = 0, maxY = 0;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const x = Math.max(0, Math.floor(minX));
        const y = Math.max(0, Math.floor(minY));
        const w = Math.min(WIDTH - x, Math.ceil(maxX - x));
        const h = Math.min(HEIGHT - y, Math.ceil(maxY - y));
        if (w > 6 && h > 6) {
          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          const octx = off.getContext('2d');
          octx.save();
          octx.beginPath();
          octx.moveTo(pts[0].x - x, pts[0].y - y);
          for (let i = 1; i < pts.length; i++) octx.lineTo(pts[i].x - x, pts[i].y - y);
          octx.closePath();
          octx.clip();
          octx.drawImage(drawCanvas, x, y, w, h, 0, 0, w, h);
          octx.restore();

          drawCtx.save();
          drawCtx.globalCompositeOperation = 'destination-out';
          drawCtx.beginPath();
          drawCtx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) drawCtx.lineTo(pts[i].x, pts[i].y);
          drawCtx.closePath();
          drawCtx.fill();
          drawCtx.restore();

          state.selection = { x, y, w, h, canvas: off, angle: 0, dragging: false, resizing: false, rotating: false, offsetX: 0, offsetY: 0 };
          selectTool('select');
          selectionBar.classList.remove('hidden');
          renderSelectionPreview();
        }
      }
      return;
    }

    if (state.tool === 'select') {
      if (state.textDrag) {
        state.textDrag = null;
        pushHistory();
        return;
      }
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

  drawCanvas.addEventListener('dblclick', (e) => {
    if (state.tool === 'bezier' && state.bezier) {
      // Remove duplicate anchor added by the second click of dblclick
      if (state.bezier.anchors.length > 2) state.bezier.anchors.pop();
      finishBezier(false);
      return;
    }
    if (state.tool === 'select' || state.tool === 'text') {
      const pt = getCanvasPoint(e);
      const hitT = hitTestText(pt, e);
      if (hitT) {
        selectTextItem(hitT.item);
        openTextPopoverForEdit(hitT.item);
      }
    }
  });

  drawCanvas.addEventListener('contextmenu', (e) => {
    if (state.puppet || state.warp || state.bezier) e.preventDefault();
  });

  drawCanvas.addEventListener('pointerleave', () => {
    hideTouchCursor();
    if (state.activeStamp) previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
  });
  drawCanvas.addEventListener('pointercancel', hideTouchCursor);

  // Editable Text Helpers
  const textBar = document.getElementById('text-bar');

  function getFontCss(fontKey, size) {
    if (fontKey === 'sans') return `bold ${size}px "Segoe UI", Arial, sans-serif`;
    if (fontKey === 'impact') return `bold ${size}px Impact, "Arial Black", sans-serif`;
    return `bold ${size}px "Comic Sans MS", "Segoe Print", cursive, sans-serif`;
  }

  function getActiveLayerTexts() {
    const frame = state.frames[state.currentFrame];
    if (!frame) return [];
    ensureFrameLayers(frame);
    return frame.layers[frame.activeLayer].texts;
  }

  function measureTextItem(ctx, item) {
    ctx.save();
    ctx.font = getFontCss(item.font || 'comic', item.size);
    const lines = String(item.text || '').split('\n');
    let maxW = 24;
    for (const line of lines) {
      const lw = ctx.measureText(line).width + 16;
      if (lw > maxW) maxW = lw;
    }
    const lineHeight = Number(item.size) * 1.25;
    const h = Math.max(24, lines.length * lineHeight);
    ctx.restore();
    return { w: maxW, h, lines, lineHeight };
  }

  function drawTextItem(ctx, item) {
    const { w, lines, lineHeight } = measureTextItem(ctx, item);
    const align = item.align || 'center';
    const startY = -((lines.length - 1) * lineHeight) / 2;
    let drawX = 0;
    if (align === 'left') drawX = -w / 2 + 8;
    else if (align === 'right') drawX = w / 2 - 8;

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle || 0);
    ctx.fillStyle = item.color || '#111111';
    ctx.font = getFontCss(item.font || 'comic', item.size);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    lines.forEach((line, idx) => {
      ctx.fillText(line, drawX, startY + idx * lineHeight);
    });
    ctx.restore();
  }

  function renderActiveTexts() {
    textLayerCtx.clearRect(0, 0, WIDTH, HEIGHT);
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    ensureFrameLayers(frame);
    const layer = frame.layers[frame.activeLayer];
    textLayerCanvas.style.opacity = layer.visible ? '1' : '0.15';
    for (const item of layer.texts) {
      drawTextItem(textLayerCtx, item);
    }

    if (state.selectedTextId) {
      const selItem = layer.texts.find(t => t.id === state.selectedTextId);
      if (selItem) {
        const { w, h } = measureTextItem(textLayerCtx, selItem);
        previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
        previewCtx.save();
        previewCtx.translate(selItem.x, selItem.y);
        previewCtx.rotate(selItem.angle || 0);
        previewCtx.strokeStyle = '#4f8cff';
        previewCtx.lineWidth = 2;
        previewCtx.setLineDash([6, 4]);
        previewCtx.strokeRect(-w / 2, -h / 2, w, h);
        previewCtx.setLineDash([]);
        // Green rotate handle
        previewCtx.strokeStyle = '#3fb950';
        previewCtx.beginPath();
        previewCtx.moveTo(0, -h / 2);
        previewCtx.lineTo(0, -h / 2 - 26);
        previewCtx.stroke();
        previewCtx.fillStyle = '#3fb950';
        previewCtx.strokeStyle = '#ffffff';
        previewCtx.beginPath();
        previewCtx.arc(0, -h / 2 - 26, 8, 0, Math.PI * 2);
        previewCtx.fill();
        previewCtx.stroke();
        previewCtx.restore();
      } else {
        clearSelectedText();
      }
    }
  }

  function clearSelectedText() {
    if (!state.selectedTextId) return;
    state.selectedTextId = null;
    state.textDrag = null;
    textBar.classList.add('hidden');
    if (!state.selection && !state.puppet && !state.warp && !state.bezier) {
      previewCtx.clearRect(0, 0, WIDTH, HEIGHT);
    }
  }

  function selectTextItem(item) {
    if (state.selection) commitSelection();
    state.selectedTextId = item.id;
    textBar.classList.remove('hidden');
    renderActiveTexts();
  }

  function hitTestText(pt, e) {
    const texts = getActiveLayerTexts();
    const rHit = hitRad(e, 14);
    if (state.selectedTextId) {
      const selItem = texts.find(t => t.id === state.selectedTextId);
      if (selItem) {
        const { h } = measureTextItem(textLayerCtx, selItem);
        const dist = h / 2 + 26;
        const a = (selItem.angle || 0) - Math.PI / 2;
        const rx = selItem.x + Math.cos(a) * dist;
        const ry = selItem.y + Math.sin(a) * dist;
        if (Math.hypot(pt.x - rx, pt.y - ry) <= rHit) {
          return { item: selItem, hitRotate: true };
        }
      }
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const item = texts[i];
      const { w, h } = measureTextItem(textLayerCtx, item);
      const a = -(item.angle || 0);
      const lx = (pt.x - item.x) * Math.cos(a) - (pt.y - item.y) * Math.sin(a);
      const ly = (pt.x - item.x) * Math.sin(a) + (pt.y - item.y) * Math.cos(a);
      if (Math.abs(lx) <= w / 2 + 8 && Math.abs(ly) <= h / 2 + 8) {
        return { item, hitRotate: false };
      }
    }
    return null;
  }

  function openTextPopoverNew(pt) {
    state.pendingTextPt = pt;
    state.editingTextId = null;
    const pop = document.getElementById('text-popover');
    document.getElementById('text-input').value = '';
    document.getElementById('text-color').value = state.color;
    document.getElementById('text-align').value = 'center';
    document.getElementById('btn-text-ok').textContent = 'Add';
    pop.classList.remove('hidden');
    document.getElementById('text-input').focus();
  }

  function openTextPopoverForEdit(item) {
    state.editingTextId = item.id;
    state.pendingTextPt = { x: item.x, y: item.y };
    const pop = document.getElementById('text-popover');
    const inp = document.getElementById('text-input');
    inp.value = item.text;
    document.getElementById('text-size').value = String(item.size);
    document.getElementById('text-font').value = item.font || 'comic';
    document.getElementById('text-align').value = item.align || 'center';
    document.getElementById('text-color').value = item.color || '#111111';
    document.getElementById('btn-text-ok').textContent = 'Save';
    pop.classList.remove('hidden');
    inp.focus();
  }

  // Text Tool Popover
  function commitText() {
    const val = document.getElementById('text-input').value.replace(/\r\n/g, '\n').trim();
    const size = Number(document.getElementById('text-size').value) || 44;
    const font = document.getElementById('text-font').value || 'comic';
    const align = document.getElementById('text-align').value || 'center';
    const color = document.getElementById('text-color').value || state.color;
    document.getElementById('text-popover').classList.add('hidden');
    if (!val) {
      state.editingTextId = null;
      return;
    }

    if (state.editingTextId) {
      const item = getActiveLayerTexts().find(t => t.id === state.editingTextId);
      if (item) {
        item.text = val;
        item.size = size;
        item.font = font;
        item.align = align;
        item.color = color;
        selectTextItem(item);
        pushHistory();
      }
      state.editingTextId = null;
      return;
    }

    if (state.pendingTextPt) {
      ensureFreshAutoLayer(true);
      const texts = getActiveLayerTexts();
      const newItem = {
        id: 'txt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        text: val,
        x: state.pendingTextPt.x,
        y: state.pendingTextPt.y,
        size,
        font,
        align,
        color,
        angle: 0,
      };
      texts.push(newItem);
      selectTextItem(newItem);
      pushHistory();
      const frame = state.frames[state.currentFrame];
      if (frame && frame.activeLayer < frame.layers.length - 1) {
        showToast('Tip: Move this layer Up (⬆) to show text above upper layers');
      }
    }
  }
  document.getElementById('btn-text-ok').addEventListener('click', commitText);
  document.getElementById('btn-text-cancel').addEventListener('click', () => {
    state.editingTextId = null;
    document.getElementById('text-popover').classList.add('hidden');
  });
  document.getElementById('text-input').addEventListener('keydown', (e) => {
    // Enter adds a new line; Ctrl+Enter (or Cmd+Enter) saves the text
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commitText();
    }
    if (e.key === 'Escape') {
      state.editingTextId = null;
      document.getElementById('text-popover').classList.add('hidden');
    }
  });

  // Text Selection Action Bar buttons
  document.getElementById('btn-tbar-edit').addEventListener('click', () => {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (item) openTextPopoverForEdit(item);
  });
  document.getElementById('btn-tbar-shrink').addEventListener('click', () => {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (!item) return;
    item.size = Math.max(14, Math.round(item.size * 0.85));
    renderActiveTexts();
    pushHistory();
  });
  document.getElementById('btn-tbar-grow').addEventListener('click', () => {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (!item) return;
    item.size = Math.min(200, Math.round(item.size * 1.18));
    renderActiveTexts();
    pushHistory();
  });
  document.getElementById('btn-tbar-rot-l').addEventListener('click', () => {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (!item) return;
    item.angle = (item.angle || 0) - Math.PI / 12;
    renderActiveTexts();
    pushHistory();
  });
  document.getElementById('btn-tbar-rot-r').addEventListener('click', () => {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (!item) return;
    item.angle = (item.angle || 0) + Math.PI / 12;
    renderActiveTexts();
    pushHistory();
  });
  function nudgeSelectedText(dx, dy) {
    const item = getActiveLayerTexts().find(t => t.id === state.selectedTextId);
    if (!item) return;
    item.x += dx;
    item.y += dy;
    renderActiveTexts();
    pushHistory();
  }
  document.getElementById('btn-tbar-nudge-l').addEventListener('click', () => nudgeSelectedText(-3, 0));
  document.getElementById('btn-tbar-nudge-u').addEventListener('click', () => nudgeSelectedText(0, -3));
  document.getElementById('btn-tbar-nudge-d').addEventListener('click', () => nudgeSelectedText(0, 3));
  document.getElementById('btn-tbar-nudge-r').addEventListener('click', () => nudgeSelectedText(3, 0));
  document.getElementById('btn-tbar-dup').addEventListener('click', () => {
    const texts = getActiveLayerTexts();
    const item = texts.find(t => t.id === state.selectedTextId);
    if (!item) return;
    const copy = { ...item, id: 'txt_' + Date.now(), x: item.x + 28, y: item.y + 28 };
    texts.push(copy);
    selectTextItem(copy);
    pushHistory();
    showToast('Text duplicated!');
  });
  document.getElementById('btn-tbar-bake').addEventListener('click', () => {
    const texts = getActiveLayerTexts();
    const idx = texts.findIndex(t => t.id === state.selectedTextId);
    if (idx === -1) return;
    drawTextItem(drawCtx, texts[idx]);
    texts.splice(idx, 1);
    clearSelectedText();
    renderActiveTexts();
    pushHistory();
    showToast('Text flattened to pixels!');
  });
  document.getElementById('btn-tbar-del').addEventListener('click', () => {
    const texts = getActiveLayerTexts();
    const idx = texts.findIndex(t => t.id === state.selectedTextId);
    if (idx === -1) return;
    texts.splice(idx, 1);
    clearSelectedText();
    renderActiveTexts();
    pushHistory();
    showToast('Text deleted');
  });
  document.getElementById('btn-tbar-done').addEventListener('click', clearSelectedText);

  // Custom Reusable Stamps (My Saved Parts / Heads — persisted in IndexedDB + multi-tab sync)
  const CUSTOM_STAMPS_KEY = 'doodleStudio.customStamps.v1';
  const stampsBC = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('doodleStudio_stamps') : null;

  function openStampsDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('doodleStudioDB', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('kv')) {
          req.result.createObjectStore('kv');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetStamps() {
    const db = await openStampsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(CUSTOM_STAMPS_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSetStamps(arr) {
    const db = await openStampsDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      const req = tx.objectStore('kv').put(arr, CUSTOM_STAMPS_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function loadCustomStamps() {
    try {
      let list = await idbGetStamps();
      if (!list) {
        // Migrate any existing stamps from localStorage
        const raw = localStorage.getItem(CUSTOM_STAMPS_KEY);
        list = raw ? JSON.parse(raw) : [];
        if (list.length > 0) await idbSetStamps(list);
      }
      state.customStamps = Array.isArray(list) ? list : [];
    } catch {
      try {
        const raw = localStorage.getItem(CUSTOM_STAMPS_KEY);
        state.customStamps = raw ? JSON.parse(raw) : [];
      } catch {
        state.customStamps = [];
      }
    }
    renderCustomStamps();
  }

  async function persistCustomStamps() {
    try {
      await idbSetStamps(state.customStamps);
      if (stampsBC) stampsBC.postMessage('updated');
    } catch {
      try {
        localStorage.setItem(CUSTOM_STAMPS_KEY, JSON.stringify(state.customStamps));
      } catch {
        showToast('Storage full — delete old custom stamps to save more.');
      }
    }
  }

  if (stampsBC) {
    stampsBC.onmessage = () => loadCustomStamps();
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
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          const latest = await idbGetStamps();
          if (Array.isArray(latest)) state.customStamps = latest;
        } catch {}
        state.customStamps.splice(idx, 1);
        await persistCustomStamps();
        renderCustomStamps();
      });

      wrap.appendChild(btn);
      wrap.appendChild(del);
      grid.appendChild(wrap);
    });
  }

  let pendingStampCanvas = null;

  document.getElementById('btn-save-custom-stamp').addEventListener('click', async () => {
    let cropCanvas = null;
    if (state.selection) {
      cropCanvas = state.selection.canvas;
    } else {
      const comp = await buildCompositeCanvasAsync();
      const b = findDrawingBounds(comp);
      if (!b) {
        showToast('Draw something (or select a head with Select/Move) first!');
        return;
      }
      cropCanvas = document.createElement('canvas');
      cropCanvas.width = b.w;
      cropCanvas.height = b.h;
      cropCanvas.getContext('2d').drawImage(comp, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    }
    pendingStampCanvas = cropCanvas;
    const pop = document.getElementById('stamp-name-popover');
    const inp = document.getElementById('stamp-name-input');
    inp.value = `Part ${state.customStamps.length + 1}`;
    pop.classList.remove('hidden');
    inp.focus();
    inp.select();
  });

  async function commitCustomStampName() {
    const pop = document.getElementById('stamp-name-popover');
    const name = document.getElementById('stamp-name-input').value.trim();
    pop.classList.add('hidden');
    if (!name || !pendingStampCanvas) {
      pendingStampCanvas = null;
      return;
    }
    // Keep full original pixel resolution & line thickness (no downscaling!)
    const w = pendingStampCanvas.width;
    const h = pendingStampCanvas.height;
    const dataUrl = pendingStampCanvas.toDataURL('image/png');
    pendingStampCanvas = null;

    // Pull latest from IndexedDB first so other open tabs are never overwritten
    try {
      const latest = await idbGetStamps();
      if (Array.isArray(latest)) state.customStamps = latest;
    } catch {}

    state.customStamps.push({
      name: name.slice(0, 14),
      w,
      h,
      dataUrl,
    });
    await persistCustomStamps();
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
    ensureFreshAutoLayer(true);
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

  // Frames / Poses & Layers
  function makeBlankDataUrl() {
    const c = document.createElement('canvas');
    c.width = WIDTH; c.height = HEIGHT;
    return c.toDataURL();
  }

  function ensureFrameLayers(frame) {
    if (!Array.isArray(frame.layers) || frame.layers.length === 0) {
      frame.layers = [{ name: 'Layer 1', dataUrl: frame.dataUrl || makeBlankDataUrl(), visible: true, texts: [] }];
      frame.activeLayer = 0;
    }
    for (const l of frame.layers) {
      if (!Array.isArray(l.texts)) l.texts = [];
    }
    if (typeof frame.activeLayer !== 'number' || frame.activeLayer >= frame.layers.length) {
      frame.activeLayer = 0;
    }
    return frame;
  }

  let otherLayerRenderSeq = 0;

  async function buildCompositeCanvasAsync() {
    const comp = document.createElement('canvas');
    comp.width = WIDTH; comp.height = HEIGHT;
    const cctx = comp.getContext('2d');
    const frame = state.frames[state.currentFrame];
    if (!frame) {
      cctx.drawImage(drawCanvas, 0, 0);
      return comp;
    }
    ensureFrameLayers(frame);
    const activeIdx = frame.activeLayer;
    // Load all non-active visible layers in parallel, then draw in EXACT bottom-to-top order (pixels + texts)
    const loaded = await Promise.all(
      frame.layers.map((layer, idx) => {
        if (!layer.visible) return Promise.resolve(null);
        if (idx === activeIdx) return Promise.resolve(drawCanvas);
        return loadImageAsync(layer.dataUrl);
      })
    );
    for (let idx = 0; idx < frame.layers.length; idx++) {
      const layer = frame.layers[idx];
      if (!layer.visible) continue;
      if (loaded[idx]) cctx.drawImage(loaded[idx], 0, 0);
      for (const t of layer.texts) drawTextItem(cctx, t);
    }
    return comp;
  }

  async function renderOtherLayers() {
    const mySeq = ++otherLayerRenderSeq;
    const frame = state.frames[state.currentFrame];
    if (!frame) {
      layersBelowCtx.clearRect(0, 0, WIDTH, HEIGHT);
      layersAboveCtx.clearRect(0, 0, WIDTH, HEIGHT);
      return;
    }
    ensureFrameLayers(frame);
    const activeIdx = frame.activeLayer;
    drawCanvas.style.opacity = frame.layers[activeIdx].visible ? '1' : '0.15';

    const loaded = await Promise.all(
      frame.layers.map((layer, idx) => {
        if (idx === activeIdx || !layer.visible) return Promise.resolve(null);
        return loadImageAsync(layer.dataUrl);
      })
    );
    if (mySeq !== otherLayerRenderSeq) return; // superseded by a newer render

    layersBelowCtx.clearRect(0, 0, WIDTH, HEIGHT);
    layersAboveCtx.clearRect(0, 0, WIDTH, HEIGHT);
    for (let idx = 0; idx < frame.layers.length; idx++) {
      const layer = frame.layers[idx];
      if (idx === activeIdx || !layer.visible) continue;
      const targetCtx = idx < activeIdx ? layersBelowCtx : layersAboveCtx;
      if (loaded[idx]) targetCtx.drawImage(loaded[idx], 0, 0);
      for (const t of layer.texts) drawTextItem(targetCtx, t);
    }
  }

  function renderLayersList() {
    const list = document.getElementById('layers-list');
    const frame = state.frames[state.currentFrame];
    if (!list || !frame) return;
    ensureFrameLayers(frame);
    document.getElementById('layer-count').textContent = frame.layers.length;
    list.innerHTML = '';

    // Show top-most layer first (like Photoshop/Illustrator)
    for (let i = frame.layers.length - 1; i >= 0; i--) {
      const l = frame.layers[i];
      const card = document.createElement('div');
      card.className = 'frame-card' + (i === frame.activeLayer ? ' active' : '');
      card.innerHTML = `
        <img class="frame-thumb" src="${l.dataUrl}" alt="${l.name}" />
        <div class="frame-meta">
          <strong>${l.name}${l.texts && l.texts.length ? ` <span title="${l.texts.length} editable text(s)" style="font-size:11px;opacity:0.8;">🔤${l.texts.length}</span>` : ''}</strong>
          <div style="display:flex;gap:4px;margin-top:4px;">
            <button class="mini-btn l-vis" title="Show/Hide">${l.visible ? '👁' : '🚫'}</button>
            ${i < frame.layers.length - 1 ? '<button class="mini-btn l-up" title="Move Up">⬆</button>' : ''}
            ${i > 0 ? '<button class="mini-btn l-down" title="Move Down">⬇</button>' : ''}
            ${frame.layers.length > 1 ? '<button class="mini-btn danger l-del" title="Delete Layer">🗑</button>' : ''}
          </div>
        </div>
      `;
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('l-vis')) {
          l.visible = !l.visible;
          renderOtherLayers();
          renderLayersList();
          saveCurrentFrameSnapshot();
        } else if (e.target.classList.contains('l-up')) {
          if (state.selection) commitSelection();
          saveActiveLayerToFrame();
          [frame.layers[i], frame.layers[i + 1]] = [frame.layers[i + 1], frame.layers[i]];
          if (frame.activeLayer === i) frame.activeLayer = i + 1;
          else if (frame.activeLayer === i + 1) frame.activeLayer = i;
          selectLayer(frame.activeLayer, false);
        } else if (e.target.classList.contains('l-down')) {
          if (state.selection) commitSelection();
          saveActiveLayerToFrame();
          [frame.layers[i], frame.layers[i - 1]] = [frame.layers[i - 1], frame.layers[i]];
          if (frame.activeLayer === i) frame.activeLayer = i - 1;
          else if (frame.activeLayer === i - 1) frame.activeLayer = i;
          selectLayer(frame.activeLayer, false);
        } else if (e.target.classList.contains('l-del')) {
          if (!confirm(`Delete "${l.name}"? This cannot be undone.`)) return;
          if (state.selection) commitSelection();
          frame.layers.splice(i, 1);
          const next = Math.min(frame.activeLayer, frame.layers.length - 1);
          selectLayer(next, false);
        } else if (i !== frame.activeLayer) {
          selectLayer(i, true);
        }
      });
      list.appendChild(card);
    }
  }

  function saveActiveLayerToFrame() {
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    ensureFrameLayers(frame);
    frame.layers[frame.activeLayer].dataUrl = drawCanvas.toDataURL();
  }

  async function selectLayer(idx, savePrev = true) {
    if (state.selection) commitSelection();
    clearSelectedText();
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    if (savePrev) saveActiveLayerToFrame();
    frame.activeLayer = idx;
    const img = await loadImageAsync(frame.layers[idx].dataUrl);
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    if (img) drawCtx.drawImage(img, 0, 0);
    const textsCopy = JSON.parse(JSON.stringify(frame.layers[idx].texts || []));
    state.history = [{ img: drawCtx.getImageData(0, 0, WIDTH, HEIGHT), texts: textsCopy }];
    state.historyIdx = 0;
    renderActiveTexts();
    await renderOtherLayers();
    renderLayersList();
  }

  function ensureFreshAutoLayer(isObject) {
    const enabled = isObject ? state.autoLayerObjects : state.autoLayerStrokes;
    if (!enabled) return;
    if (!findDrawingBounds(drawCanvas) && getActiveLayerTexts().length === 0) return;
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    saveActiveLayerToFrame();
    frame.layers.push({ name: `Layer ${frame.layers.length + 1}`, dataUrl: makeBlankDataUrl(), visible: true, texts: [] });
    frame.activeLayer = frame.layers.length - 1;
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    state.history = [{ img: drawCtx.getImageData(0, 0, WIDTH, HEIGHT), texts: [] }];
    state.historyIdx = 0;
    renderActiveTexts();
    renderOtherLayers();
    renderLayersList();
  }

  document.getElementById('chk-autolayer-obj').addEventListener('change', (e) => {
    state.autoLayerObjects = e.target.checked;
  });
  document.getElementById('chk-autolayer-stroke').addEventListener('change', (e) => {
    state.autoLayerStrokes = e.target.checked;
  });

  document.getElementById('btn-layer-add').addEventListener('click', () => {
    if (state.selection) commitSelection();
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    saveActiveLayerToFrame();
    frame.layers.push({ name: `Layer ${frame.layers.length + 1}`, dataUrl: makeBlankDataUrl(), visible: true, texts: [] });
    selectLayer(frame.layers.length - 1, false);
    showToast(`Added Layer ${frame.layers.length}!`);
  });

  function loadImageAsync(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  let isMergingLayers = false;
  document.getElementById('btn-layer-merge').addEventListener('click', async () => {
    if (isMergingLayers) return;
    const frame = state.frames[state.currentFrame];
    if (!frame || frame.activeLayer === 0) {
      showToast('Select a layer above Layer 1 to merge down');
      return;
    }
    const topName = frame.layers[frame.activeLayer].name;
    const botName = frame.layers[frame.activeLayer - 1].name;
    if (!confirm(`Merge "${topName}" down into "${botName}"?`)) return;
    isMergingLayers = true;
    try {
      // Commit any active selection FIRST so moved/pasted objects aren't lost!
      if (state.selection) commitSelection();
      const topIdx = frame.activeLayer;
      const botIdx = topIdx - 1;
      const c = document.createElement('canvas');
      c.width = WIDTH; c.height = HEIGHT;
      const ctx = c.getContext('2d');
      const botImg = await loadImageAsync(frame.layers[botIdx].dataUrl);
      if (botImg) ctx.drawImage(botImg, 0, 0);
      // Draw current active layer directly from drawCanvas (no async race!)
      ctx.drawImage(drawCanvas, 0, 0);

      frame.layers[botIdx].dataUrl = c.toDataURL();
      frame.layers[botIdx].visible = true;
      frame.layers[botIdx].texts = [
        ...(frame.layers[botIdx].texts || []),
        ...(frame.layers[topIdx].texts || [])
      ];
      frame.layers.splice(topIdx, 1);
      frame.activeLayer = botIdx;

      drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
      drawCtx.drawImage(c, 0, 0);
      state.history = [{ img: drawCtx.getImageData(0, 0, WIDTH, HEIGHT), texts: JSON.parse(JSON.stringify(frame.layers[botIdx].texts)) }];
      state.historyIdx = 0;

      renderActiveTexts();
      await renderOtherLayers();
      await saveCurrentFrameSnapshot();
      showToast('Merged layer down!');
    } finally {
      isMergingLayers = false;
    }
  });

  document.getElementById('btn-layer-merge-all').addEventListener('click', async () => {
    const frame = state.frames[state.currentFrame];
    if (!frame || frame.layers.length <= 1) {
      showToast('Only 1 layer exists');
      return;
    }
    if (!confirm(`Merge all ${frame.layers.length} layers into Layer 1?`)) return;
    if (state.selection) commitSelection();
    clearSelectedText();
    saveActiveLayerToFrame();
    // Merge pixels only across layers, while keeping all editable texts intact!
    const allTexts = [];
    for (const l of frame.layers) {
      if (l.visible && Array.isArray(l.texts)) allTexts.push(...l.texts);
    }
    const comp = await buildCompositeCanvasAsync();
    // Redraw pixels without texts onto layer 1 if we want texts to remain editable
    const pixComp = document.createElement('canvas');
    pixComp.width = WIDTH; pixComp.height = HEIGHT;
    const pctx = pixComp.getContext('2d');
    const loaded = await Promise.all(frame.layers.map((l, idx) => !l.visible ? null : (idx === frame.activeLayer ? drawCanvas : loadImageAsync(l.dataUrl))));
    for (const img of loaded) { if (img) pctx.drawImage(img, 0, 0); }

    frame.layers = [{ name: 'Layer 1', dataUrl: pixComp.toDataURL(), visible: true, texts: allTexts }];
    frame.activeLayer = 0;
    frame.dataUrl = comp.toDataURL();
    drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
    drawCtx.drawImage(pixComp, 0, 0);
    state.history = [{ img: drawCtx.getImageData(0, 0, WIDTH, HEIGHT), texts: JSON.parse(JSON.stringify(allTexts)) }];
    state.historyIdx = 0;
    renderActiveTexts();
    await renderOtherLayers();
    renderLayersList();
    renderFramesList();
    showToast('All visible layers merged into Layer 1!');
  });

  function initFrames() {
    const blank = drawCanvas.toDataURL();
    state.frames = [{ dataUrl: blank, layers: [{ name: 'Layer 1', dataUrl: blank, visible: true, texts: [] }], activeLayer: 0 }];
    state.currentFrame = 0;
    renderActiveTexts();
    renderOtherLayers();
    renderLayersList();
    renderFramesList();
  }

  const DRAFT_KEY = 'doodleStudio.autoDraft.v1';
  let autoSaveTimer = null;

  function scheduleAutoSave() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(async () => {
      try {
        const db = await openStampsDB();
        const payload = {
          currentFrame: state.currentFrame,
          frames: state.frames,
          savedAt: Date.now(),
        };
        await new Promise((resolve, reject) => {
          const tx = db.transaction('kv', 'readwrite');
          const req = tx.objectStore('kv').put(payload, DRAFT_KEY);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
      } catch {}
    }, 1200);
  }

  async function loadAutoDraft() {
    try {
      const db = await openStampsDB();
      const draft = await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(DRAFT_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (draft && Array.isArray(draft.frames) && draft.frames.length > 0) {
        state.frames = draft.frames;
        const idx = Math.max(0, Math.min(draft.currentFrame || 0, state.frames.length - 1));
        loadFrame(idx);
        showToast('⚡ Restored your last offline draft!');
        return true;
      }
    } catch {}
    return false;
  }

  async function saveCurrentFrameSnapshot() {
    const frame = state.frames[state.currentFrame];
    if (!frame) return;
    saveActiveLayerToFrame();
    const comp = await buildCompositeCanvasAsync();
    frame.dataUrl = comp.toDataURL();
    renderLayersList();
    renderFramesList();
    scheduleAutoSave();
  }

  function loadFrame(idx) {
    clearSelectedText();
    state.currentFrame = idx;
    const frame = ensureFrameLayers(state.frames[idx]);
    const img = new Image();
    img.onload = () => {
      drawCtx.clearRect(0, 0, WIDTH, HEIGHT);
      drawCtx.drawImage(img, 0, 0);
      const textsCopy = JSON.parse(JSON.stringify(frame.layers[frame.activeLayer].texts || []));
      state.history = [{ img: drawCtx.getImageData(0, 0, WIDTH, HEIGHT), texts: textsCopy }];
      state.historyIdx = 0;
      renderActiveTexts();
      renderOtherLayers();
      renderLayersList();
      renderOnionSkin();
      renderFramesList();
    };
    img.src = frame.layers[frame.activeLayer].dataUrl;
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
    const cur = state.frames[state.currentFrame];
    const clonedLayers = cur.layers.map(l => ({ ...l, texts: JSON.parse(JSON.stringify(l.texts || [])) }));
    state.frames.splice(state.currentFrame + 1, 0, {
      dataUrl: cur.dataUrl,
      layers: clonedLayers,
      activeLayer: cur.activeLayer,
    });
    loadFrame(state.currentFrame + 1);
    showToast('Pose duplicated!');
  });

  // Insert Image onto Drawing (keeps full crisp resolution!)
  function insertImageObj(img) {
    if (state.selection) commitSelection();
    ensureFreshAutoLayer(true);
    selectTool('select');

    // Keep full resolution up to canvas size (2400x1500) so re-imported PNGs never lose quality
    const capScale = Math.min(1, WIDTH / img.width, HEIGHT / img.height);
    const srcW = Math.max(20, Math.round(img.width * capScale));
    const srcH = Math.max(20, Math.round(img.height * capScale));
    const off = document.createElement('canvas');
    off.width = srcW;
    off.height = srcH;
    off.getContext('2d').drawImage(img, 0, 0, srcW, srcH);

    // Display at 1:1 original size (or fit nicely inside artboard if huge external photo)
    const dispScale = Math.min(1, 1100 / Math.max(srcW, srcH));
    const w = Math.round(srcW * dispScale);
    const h = Math.round(srcH * dispScale);

    // Center inside the 1280x720 artboard area
    const x = Math.round(WIDTH / 2 - w / 2);
    const y = Math.round(HEIGHT / 2 - h / 2);
    state.selection = { x, y, w, h, canvas: off, angle: 0, dragging: false, resizing: false, rotating: false, offsetX: 0, offsetY: 0 };
    selectionBar.classList.remove('hidden');
    renderSelectionPreview();
    showToast('Image inserted at full quality! Drag to move, resize, or click 📌 Warp.');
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

  document.getElementById('btn-export-trans').addEventListener('click', async () => {
    if (state.selection) commitSelection();
    const comp = await buildCompositeCanvasAsync();
    const b = findDrawingBounds(comp);
    if (!b) {
      showToast('Draw something first!');
      return;
    }
    const crop = document.createElement('canvas');
    crop.width = b.w;
    crop.height = b.h;
    crop.getContext('2d').drawImage(comp, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    crop.toBlob((blob) => {
      downloadBlob(blob, `doodle-pose-${state.currentFrame + 1}-transparent.png`);
      showToast('Exported tightly-cropped transparent PNG!');
    }, 'image/png');
  });

  document.getElementById('btn-export-white').addEventListener('click', async () => {
    if (state.selection) commitSelection();
    const comp = await buildCompositeCanvasAsync();
    const temp = document.createElement('canvas');
    temp.width = WIDTH; temp.height = HEIGHT;
    const tctx = temp.getContext('2d');
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 0, WIDTH, HEIGHT);
    tctx.drawImage(comp, 0, 0);
    temp.toBlob((blob) => {
      downloadBlob(blob, `doodle-pose-${state.currentFrame + 1}.png`);
      showToast('Exported white-background PNG!');
    }, 'image/png');
  });

  document.getElementById('btn-copy-png').addEventListener('click', async () => {
    try {
      if (state.selection) commitSelection();
      const comp = await buildCompositeCanvasAsync();
      const blob = await new Promise(res => comp.toBlob(res, 'image/png'));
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
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedTextId) {
      e.preventDefault();
      document.getElementById('btn-tbar-del').click();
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
    else if (e.key.toLowerCase() === 'q') selectTool('lasso');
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
  loadAutoDraft();
  window.addEventListener('resize', fitCanvas);

  // Register offline PWA Service Worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { });
  }

  // =========================================================================
  // AI Vector SVG Generator (Gemini writes <svg> with <g> layers -> Canvas!)
  // =========================================================================
  const aiKeyInput = document.getElementById('ai-api-key');
  const aiModelSelect = document.getElementById('ai-model');
  const aiModelsList = document.getElementById('ai-models-list');
  const aiLogEl = document.getElementById('ai-log');
  const aiRunBtn = document.getElementById('btn-ai-run');
  const aiStopBtn = document.getElementById('btn-ai-stop');
  const aiSvgSizeSelect = document.getElementById('ai-svg-size');
  let aiRefBase64 = null;
  let aiRefMime = null;
  let lastAiSvg = '';
  let aiAbortCtrl = null;

  aiKeyInput.value = localStorage.getItem('doodleStudio.geminiKey') || '';
  aiModelSelect.value = localStorage.getItem('doodleStudio.geminiModel') || 'gemini-2.5-flash';
  aiKeyInput.addEventListener('input', () => {
    localStorage.setItem('doodleStudio.geminiKey', aiKeyInput.value.trim());
  });
  aiModelSelect.addEventListener('input', () => {
    localStorage.setItem('doodleStudio.geminiModel', aiModelSelect.value.trim());
  });

  document.getElementById('btn-ai-load-models').addEventListener('click', async () => {
    const key = aiKeyInput.value.trim();
    if (!key) { showToast('Paste your API key first!'); return; }
    localStorage.setItem('doodleStudio.geminiKey', key);
    try {
      showToast('Loading available Gemini models...');
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Error ${res.status}`);
      const models = (data.models || [])
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => m.name.replace(/^models\//, ''))
        .filter(name => name.includes('gemini'));
      aiModelsList.innerHTML = '';
      models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m;
        aiModelsList.appendChild(opt);
      });
      showToast(`Loaded ${models.length} Gemini models! Click the model box to choose.`);
      logAi(`📋 Loaded ${models.length} models. Tip: use gemini-2.5-flash or gemini-2.5-pro (avoid flash-lite for drawing).`);
    } catch (err) {
      showToast('Failed to load models');
      logAi(`❌ ${err.message}`, true);
    }
  });

  function logAi(msg, isErr = false) {
    const div = document.createElement('div');
    div.textContent = msg;
    if (isErr) div.style.color = '#ff6b6b';
    aiLogEl.appendChild(div);
    aiLogEl.scrollTop = aiLogEl.scrollHeight;
  }

  document.getElementById('btn-ai-ref').addEventListener('click', () => {
    document.getElementById('ai-ref-input').click();
  });
  document.getElementById('ai-ref-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target.result;
      const [meta, b64] = dataUrl.split(',');
      aiRefMime = (meta.match(/data:(.*?);/) || [])[1] || 'image/png';
      aiRefBase64 = b64;
      const prev = document.getElementById('ai-ref-preview');
      prev.src = dataUrl;
      prev.classList.remove('hidden');
      document.getElementById('btn-ai-ref-clear').classList.remove('hidden');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });
  document.getElementById('btn-ai-ref-clear').addEventListener('click', () => {
    aiRefBase64 = null;
    aiRefMime = null;
    document.getElementById('ai-ref-preview').classList.add('hidden');
    document.getElementById('btn-ai-ref-clear').classList.add('hidden');
  });

  async function getCanvasWithTraceSnapshotBase64() {
    const comp = await buildCompositeCanvasAsync();
    const snap = document.createElement('canvas');
    snap.width = 960; snap.height = 540;
    const sctx = snap.getContext('2d');
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, 960, 540);
    // Draw Trace Photo at full clarity (if loaded) so AI can see & trace every detail
    if (state.traceImg) {
      const img = state.traceImg;
      const scale = Math.min(WIDTH / img.width, HEIGHT / img.height) * 0.9;
      const w = img.width * scale;
      const h = img.height * scale;
      const dx = (WIDTH - w) / 2 - 560;
      const dy = (HEIGHT - h) / 2 - 390;
      const k = 960 / 1280;
      sctx.drawImage(img, dx * k, dy * k, w * k, h * k);
    }
    sctx.drawImage(comp, 560, 390, 1280, 720, 0, 0, 960, 540);
    return snap.toDataURL('image/jpeg', 0.88).split(',')[1];
  }

  async function renderSvgStringToCanvas(svgStr, targetCtx, maxW, maxH, vbW, vbH) {
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = await loadImageAsync(url);
    URL.revokeObjectURL(url);
    if (!img) return false;
    const scale = Math.min(maxW / vbW, maxH / vbH);
    const rw = Math.round(vbW * scale);
    const rh = Math.round(vbH * scale);
    targetCtx.drawImage(img, Math.round(WIDTH / 2 - rw / 2), Math.round(HEIGHT / 2 - rh / 2), rw, rh);
    return true;
  }

  async function importSvgToLayers(svgCode) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgCode, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) throw new Error('No valid <svg> returned by AI');
    const viewBox = svgEl.getAttribute('viewBox') || '0 0 1000 700';
    const vbParts = viewBox.trim().split(/[\s,]+/).map(Number);
    const vbW = vbParts[2] > 0 ? vbParts[2] : 1000;
    const vbH = vbParts[3] > 0 ? vbParts[3] : 700;
    const targetW = Number(aiSvgSizeSelect.value) || 900;
    const targetH = targetW >= 1280 ? 720 : Math.round(targetW * 0.72);

    const defs = svgEl.querySelector('defs') ? svgEl.querySelector('defs').outerHTML : '';
    const groups = [...svgEl.children].filter(el => el.tagName.toLowerCase() === 'g');

    if (groups.length >= 2) {
      for (const g of groups) {
        const layerName = g.getAttribute('id') || 'AI Part';
        const frame = state.frames[state.currentFrame];
        const hasContent = findDrawingBounds(drawCanvas) !== null;
        if (hasContent) {
          saveActiveLayerToFrame();
          frame.layers.push({ name: layerName, dataUrl: makeBlankDataUrl(), visible: true });
          await selectLayer(frame.layers.length - 1, false);
        } else {
          frame.layers[frame.activeLayer].name = layerName;
        }
        const subSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${defs}${g.outerHTML}</svg>`;
        await renderSvgStringToCanvas(subSvg, drawCtx, targetW, targetH, vbW, vbH);
        pushHistory();
      }
      return groups.length;
    } else {
      const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${svgEl.innerHTML}</svg>`;
      await renderSvgStringToCanvas(fullSvg, drawCtx, targetW, targetH, vbW, vbH);
      pushHistory();
      return 1;
    }
  }

  aiStopBtn.addEventListener('click', () => {
    if (aiAbortCtrl) {
      aiAbortCtrl.abort();
      aiAbortCtrl = null;
      logAi('⏹ Stopped by user.');
    }
  });

  aiRunBtn.addEventListener('click', async () => {
    const apiKey = aiKeyInput.value.trim();
    const promptText = document.getElementById('ai-prompt').value.trim();
    const model = aiModelSelect.value.trim() || 'gemini-2.5-flash';
    if (!apiKey) { showToast('Paste your Gemini API key first!'); return; }
    if (!promptText) { showToast('Describe what you want AI to draw!'); return; }
    if (model.includes('lite')) {
      logAi('⚠️ Note: "flash-lite" is weak at SVG drawing. Switch to gemini-2.5-flash or gemini-2.5-pro for much better results!');
    }

    localStorage.setItem('doodleStudio.geminiKey', apiKey);
    localStorage.setItem('doodleStudio.geminiModel', model);
    aiLogEl.innerHTML = '';
    aiAbortCtrl = new AbortController();
    aiRunBtn.disabled = true;
    aiRunBtn.textContent = '⏳ Generating SVG...';
    aiStopBtn.classList.remove('hidden');

    try {
      const hasTrace = Boolean(state.traceImg);
      const compCheck = await buildCompositeCanvasAsync();
      const hasCanvasArt = findDrawingBounds(compCheck) !== null;
      const shouldMatchCanvas = hasTrace || hasCanvasArt;

      // Auto-select 1280x720 1:1 alignment when tracing a canvas/trace image
      if (shouldMatchCanvas && aiSvgSizeSelect.value !== '1280') {
        aiSvgSizeSelect.value = '1280';
      }

      const sysPrompt =
        `You are an expert 2D cartoon & stickman vector illustrator (like Adobe Illustrator).\n` +
        `Write clean, bold SVG code inside <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">...</svg>.\n` +
        `STRICT RULES:\n` +
        `1. Organize parts into top-level <g id="..."> groups (e.g. <g id="legs">, <g id="body">, <g id="arms">, <g id="head">, <g id="props">) so each part becomes its own editable layer!\n` +
        `2. ALWAYS use closed outlines (end paths with Z, or use rect/polygon/ellipse/circle) so every shape can be recolored cleanly with Paint Bucket Fill.\n` +
        `3. Use BOLD, thick cartoon outlines: stroke="#111111" stroke-width="6" to "10" (never thin 1-2px lines) with stroke-linecap="round" stroke-linejoin="round".\n` +
        `4. Any text/labels/signs MUST be large, bold, and clearly readable (font-size="28" or larger, font-weight="bold").\n` +
        `5. Keep background transparent (no background rect).\n` +
        `6. IMPORTANT: You are given an image of the current 1280x720 canvas (including any Trace Photo or inserted image). ` +
        `If the user asks to trace, redraw, or add to what is on the canvas, match the EXACT position and scale inside viewBox="0 0 1280 720" so your new layers align 1:1 with the canvas!\n` +
        `7. Output ONLY the <svg>...</svg> block.`;

      const parts = [{ text: promptText }];
      if (lastAiSvg && !aiRefBase64 && !hasTrace) {
        parts.push({ text: `Previous SVG you drew (edit/modify it if requested):\n${lastAiSvg}` });
      }
      if (shouldMatchCanvas) {
        const canvasSnap = await getCanvasWithTraceSnapshotBase64();
        parts.push({ text: hasTrace ? 'Current 1280x720 canvas WITH Trace Photo (trace/redraw at exact 1:1 position & scale):' : 'Current 1280x720 canvas (redraw/add at matching position & scale):' });
        parts.push({ inlineData: { mimeType: 'image/jpeg', data: canvasSnap } });
      }
      if (aiRefBase64) {
        parts.push({ text: 'Additional reference image:' });
        parts.push({ inlineData: { mimeType: aiRefMime, data: aiRefBase64 } });
      }

      logAi(`🧠 Generating bold SVG with ${model}...`);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: aiAbortCtrl.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sysPrompt }] },
            contents: [{ role: 'user', parts }]
          })
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `API error ${res.status}`);

      const rawText = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n');
      const match = rawText.match(/<svg[\s\S]*?<\/svg>/i);
      if (!match) throw new Error('Model did not return an <svg> block. Try gemini-2.5-flash or gemini-2.5-pro.');

      lastAiSvg = match[0];
      const count = await importSvgToLayers(lastAiSvg);
      logAi(`✅ Rendered SVG across ${count} editable layer(s)! You can move, recolor, erase, or rig each part.`);
    } catch (err) {
      if (err.name !== 'AbortError') logAi(`❌ ${err.message}`, true);
    } finally {
      aiAbortCtrl = null;
      aiRunBtn.disabled = false;
      aiRunBtn.textContent = '✨ Draw on Canvas';
      aiStopBtn.classList.add('hidden');
    }
  });
})();
