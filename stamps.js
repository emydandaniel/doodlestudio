// Hand-drawn style vector stamps & Poseable Stickman Rig
// Coordinates are centered around (0, 0) for stamps, roughly within [-100, 100].

(function (global) {
  // Helper to draw a slightly wobbly hand-drawn line between two points
  function drawWobblyLine(ctx, x1, y1, x2, y2, wobble = 1.6) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(2, Math.floor(dist / 16));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const nx = x1 + (x2 - x1) * t + (Math.random() - 0.5) * wobble * 2;
      const ny = y1 + (y2 - y1) * t + (Math.random() - 0.5) * wobble * 2;
      ctx.lineTo(nx, ny);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function drawWobblyCircle(ctx, cx, cy, r, wobble = 1.4, fill = null) {
    const steps = Math.max(36, Math.min(96, Math.round(r * 0.9)));
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wr = r + (Math.random() - 0.5) * wobble * 2;
      const x = cx + Math.cos(a) * wr;
      const y = cy + Math.sin(a) * wr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fill) {
      ctx.save();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
  }

  function drawPolyline(ctx, pts, wobble = 1.2, close = false, fill = null) {
    if (pts.length < 2) return;
    if (fill) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (close) ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < pts.length - 1; i++) {
      drawWobblyLine(ctx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], wobble);
    }
    if (close) {
      drawWobblyLine(ctx, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], wobble);
    }
  }

  function drawFaceExpression(ctx, cx, cy, r, mood, wobble = 1.0) {
    const eyeY = cy - r * 0.15;
    const eyeDX = r * 0.34;
    ctx.save();
    ctx.lineWidth = Math.max(2, ctx.lineWidth * 0.85);

    if (mood === 'derpy') {
      // Classic Sam O'Nella style uneven derpy eyes
      drawWobblyCircle(ctx, cx - eyeDX, eyeY, r * 0.14, wobble * 0.5, '#ffffff');
      drawWobblyCircle(ctx, cx + eyeDX, eyeY - 2, r * 0.18, wobble * 0.5, '#ffffff');
      // Pupils looking slightly different ways
      ctx.beginPath();
      ctx.arc(cx - eyeDX - 2, eyeY + 1, 2.5, 0, Math.PI * 2);
      ctx.arc(cx + eyeDX + 3, eyeY - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      drawWobblyLine(ctx, cx - r * 0.25, cy + r * 0.38, cx + r * 0.28, cy + r * 0.32, wobble);
    } else if (mood === 'happy') {
      ctx.beginPath();
      ctx.arc(cx - eyeDX, eyeY, 3.2, 0, Math.PI * 2);
      ctx.arc(cx + eyeDX, eyeY, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.15, r * 0.36, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (mood === 'shocked') {
      drawWobblyCircle(ctx, cx - eyeDX, eyeY, r * 0.19, wobble * 0.4, '#ffffff');
      drawWobblyCircle(ctx, cx + eyeDX, eyeY, r * 0.19, wobble * 0.4, '#ffffff');
      ctx.beginPath();
      ctx.arc(cx - eyeDX, eyeY, 2.2, 0, Math.PI * 2);
      ctx.arc(cx + eyeDX, eyeY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      drawWobblyCircle(ctx, cx, cy + r * 0.38, r * 0.2, wobble * 0.5, '#ffffff');
    } else if (mood === 'angry') {
      drawWobblyLine(ctx, cx - eyeDX - 7, eyeY - 8, cx - eyeDX + 6, eyeY - 2, wobble * 0.5);
      drawWobblyLine(ctx, cx + eyeDX + 7, eyeY - 8, cx + eyeDX - 6, eyeY - 2, wobble * 0.5);
      ctx.beginPath();
      ctx.arc(cx - eyeDX, eyeY + 2, 3, 0, Math.PI * 2);
      ctx.arc(cx + eyeDX, eyeY + 2, 3, 0, Math.PI * 2);
      ctx.fill();
      drawPolyline(ctx, [
        [cx - r * 0.3, cy + r * 0.44],
        [cx, cy + r * 0.28],
        [cx + r * 0.3, cy + r * 0.44]
      ], wobble * 0.6);
    } else if (mood === 'smug') {
      drawWobblyLine(ctx, cx - eyeDX - 6, eyeY, cx - eyeDX + 6, eyeY, wobble * 0.4);
      drawWobblyLine(ctx, cx + eyeDX - 6, eyeY, cx + eyeDX + 6, eyeY, wobble * 0.4);
      ctx.beginPath();
      ctx.arc(cx + 3, cy + r * 0.25, r * 0.3, 0.1 * Math.PI, 0.65 * Math.PI);
      ctx.stroke();
    } else if (mood === 'dead') {
      const s = 5;
      drawWobblyLine(ctx, cx - eyeDX - s, eyeY - s, cx - eyeDX + s, eyeY + s, wobble * 0.4);
      drawWobblyLine(ctx, cx - eyeDX + s, eyeY - s, cx - eyeDX - s, eyeY + s, wobble * 0.4);
      drawWobblyLine(ctx, cx + eyeDX - s, eyeY - s, cx + eyeDX + s, eyeY + s, wobble * 0.4);
      drawWobblyLine(ctx, cx + eyeDX + s, eyeY - s, cx + eyeDX - s, eyeY + s, wobble * 0.4);
      drawWobblyLine(ctx, cx - r * 0.25, cy + r * 0.38, cx + r * 0.25, cy + r * 0.38, wobble * 0.6);
      // Tongue sticking out
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy + r * 0.42, 5, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMessyHair(ctx, cx, cy, r, wobble = 1.2) {
    const strands = [
      [cx - r * 0.5, cy - r * 0.85, cx - r * 0.7, cy - r * 1.45],
      [cx - r * 0.15, cy - r * 0.95, cx - r * 0.25, cy - r * 1.55],
      [cx + r * 0.15, cy - r * 0.95, cx + r * 0.25, cy - r * 1.5],
      [cx + r * 0.5, cy - r * 0.85, cx + r * 0.8, cy - r * 1.35],
    ];
    strands.forEach(([x1, y1, x2, y2]) => drawWobblyLine(ctx, x1, y1, x2, y2, wobble));
  }

  const STAMPS = {
    chars: [
      {
        id: 'stickman-classic',
        name: 'Stick Guy',
        icon: '🧍',
        draw(ctx, w) {
          drawWobblyCircle(ctx, 0, -68, 24, w, '#ffffff');
          drawMessyHair(ctx, 0, -68, 24, w);
          drawFaceExpression(ctx, 0, -68, 24, 'derpy', w);
          drawWobblyLine(ctx, 0, -44, 0, 28, w); // torso
          drawWobblyLine(ctx, 0, -30, -38, -2, w); // L arm
          drawWobblyLine(ctx, 0, -30, 38, -5, w); // R arm
          drawWobblyLine(ctx, 0, 28, -26, 88, w); // L leg
          drawWobblyLine(ctx, 0, 28, 26, 88, w); // R leg
        }
      },
      {
        id: 'stickman-point',
        name: 'Pointing',
        icon: '👉',
        draw(ctx, w) {
          drawWobblyCircle(ctx, -10, -68, 24, w, '#ffffff');
          drawFaceExpression(ctx, -10, -68, 24, 'smug', w);
          drawWobblyLine(ctx, -10, -44, -6, 28, w);
          drawWobblyLine(ctx, -8, -28, -42, 4, w);
          drawWobblyLine(ctx, -8, -28, 56, -34, w); // pointing arm
          drawWobblyLine(ctx, -6, 28, -32, 88, w);
          drawWobblyLine(ctx, -6, 28, 24, 88, w);
        }
      },
      {
        id: 'stickman-panic',
        name: 'Panicking',
        icon: '😱',
        draw(ctx, w) {
          drawWobblyCircle(ctx, 0, -65, 25, w, '#ffffff');
          drawMessyHair(ctx, 0, -65, 25, w * 1.4);
          drawFaceExpression(ctx, 0, -65, 25, 'shocked', w);
          drawWobblyLine(ctx, 0, -40, 2, 28, w);
          drawPolyline(ctx, [[0, -25], [-34, -55], [-46, -85]], w);
          drawPolyline(ctx, [[0, -25], [34, -55], [46, -85]], w);
          drawPolyline(ctx, [[2, 28], [-25, 58], [-38, 86]], w);
          drawPolyline(ctx, [[2, 28], [28, 56], [42, 84]], w);
        }
      },
      {
        id: 'dog',
        name: 'Derpy Dog',
        icon: '🐶',
        draw(ctx, w) {
          // Body
          drawPolyline(ctx, [
            [-55, -10], [35, -10], [45, 25], [-45, 25], [-55, -10]
          ], w, false, '#f5e6cc');
          // Head
          drawWobblyCircle(ctx, 50, -30, 24, w, '#f5e6cc');
          // Snout
          drawPolyline(ctx, [[68, -34], [92, -26], [88, -12], [65, -15]], w, false, '#f5e6cc');
          // Nose
          ctx.save(); ctx.beginPath(); ctx.arc(90, -24, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          // Floppy Ear
          drawPolyline(ctx, [[36, -46], [22, -16], [38, -14], [44, -40]], w, false, '#c89d7c');
          // Derpy eye
          drawWobblyCircle(ctx, 56, -36, 6, w * 0.4, '#ffffff');
          ctx.save(); ctx.beginPath(); ctx.arc(57, -36, 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          // Legs
          drawWobblyLine(ctx, -40, 25, -45, 68, w);
          drawWobblyLine(ctx, -22, 25, -20, 68, w);
          drawWobblyLine(ctx, 22, 25, 20, 68, w);
          drawWobblyLine(ctx, 38, 25, 44, 68, w);
          // Wagging Tail
          drawPolyline(ctx, [[-55, -5], [-82, -28], [-76, -42]], w);
        }
      },
      {
        id: 'cat',
        name: 'Cat',
        icon: '🐱',
        draw(ctx, w) {
          // Body
          drawWobblyCircle(ctx, -10, 12, 34, w, '#f0f0f0');
          // Head
          drawWobblyCircle(ctx, 28, -32, 22, w, '#f0f0f0');
          // Ears
          drawPolyline(ctx, [[12, -48], [8, -72], [24, -54]], w, false, '#f0f0f0');
          drawPolyline(ctx, [[34, -54], [48, -72], [46, -46]], w, false, '#f0f0f0');
          // Face
          ctx.save();
          ctx.beginPath(); ctx.arc(22, -35, 2.5, 0, Math.PI * 2); ctx.arc(36, -35, 2.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          drawWobblyLine(ctx, 28, -28, 24, -23, w * 0.5);
          drawWobblyLine(ctx, 28, -28, 32, -23, w * 0.5);
          // Whiskers
          drawWobblyLine(ctx, 14, -29, -4, -32, w * 0.4);
          drawWobblyLine(ctx, 14, -25, -4, -22, w * 0.4);
          drawWobblyLine(ctx, 44, -29, 62, -32, w * 0.4);
          drawWobblyLine(ctx, 44, -25, 62, -22, w * 0.4);
          // Paws & Tail
          drawWobblyLine(ctx, 8, 42, 8, 62, w);
          drawWobblyLine(ctx, 22, 42, 22, 62, w);
          drawPolyline(ctx, [[-44, 15], [-74, -5], [-66, -45]], w);
        }
      },
      {
        id: 'bird',
        name: 'Bird',
        icon: '🐦',
        draw(ctx, w) {
          drawWobblyCircle(ctx, 0, 0, 28, w, '#bfe3ff');
          // Beak
          drawPolyline(ctx, [[26, -6], [50, 0], [26, 8]], w, true, '#ffbe3d');
          // Eye
          drawWobblyCircle(ctx, 12, -8, 5, w * 0.3, '#ffffff');
          ctx.save(); ctx.beginPath(); ctx.arc(13, -8, 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          // Wing
          drawPolyline(ctx, [[-12, -4], [-28, 14], [4, 16]], w, true, '#8ecaff');
          // Legs
          drawWobblyLine(ctx, -6, 28, -8, 52, w);
          drawWobblyLine(ctx, 8, 28, 10, 52, w);
        }
      },
      {
        id: 'fish',
        name: 'Fish',
        icon: '🐟',
        draw(ctx, w) {
          drawPolyline(ctx, [
            [-55, -24], [-25, 0], [-55, 24], [-55, -24]
          ], w, true, '#a8e6cf');
          drawWobblyCircle(ctx, 12, 0, 32, w, '#a8e6cf');
          drawWobblyCircle(ctx, 26, -8, 6, w * 0.3, '#ffffff');
          ctx.save(); ctx.beginPath(); ctx.arc(27, -8, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          drawWobblyLine(ctx, 32, 10, 42, 8, w * 0.5);
        }
      }
    ],
    faces: [
      { id: 'face-derpy', name: 'Derpy', icon: '🤪', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'derpy', w); } },
      { id: 'face-happy', name: 'Happy', icon: '😄', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'happy', w); } },
      { id: 'face-shocked', name: 'Shocked', icon: '😲', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'shocked', w); } },
      { id: 'face-angry', name: 'Angry', icon: '😠', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'angry', w); } },
      { id: 'face-smug', name: 'Smug', icon: '😏', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'smug', w); } },
      { id: 'face-dead', name: 'Dead', icon: '😵', draw(ctx, w) { drawWobblyCircle(ctx, 0, 0, 42, w, '#ffffff'); drawFaceExpression(ctx, 0, 0, 42, 'dead', w); } },
    ],
    props: [
      {
        id: 'prop-crown',
        name: 'Crown',
        icon: '👑',
        draw(ctx, w) {
          drawPolyline(ctx, [
            [-36, 20], [-42, -20], [-18, 0], [0, -30], [18, 0], [42, -20], [36, 20], [-36, 20]
          ], w, true, '#ffd43b');
        }
      },
      {
        id: 'prop-sword',
        name: 'Sword',
        icon: '⚔️',
        draw(ctx, w) {
          drawPolyline(ctx, [[-8, 16], [-8, -56], [0, -72], [8, -56], [8, 16]], w, true, '#d0d7de');
          drawWobblyLine(ctx, -26, 16, 26, 16, w);
          drawWobblyLine(ctx, 0, 16, 0, 46, w);
        }
      },
      {
        id: 'prop-money',
        name: 'Cash',
        icon: '💵',
        draw(ctx, w) {
          drawPolyline(ctx, [[-48, -24], [48, -24], [48, 24], [-48, 24]], w, true, '#8ce99a');
          ctx.save();
          ctx.font = 'bold 28px Comic Sans MS, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', 0, 2);
          ctx.restore();
        }
      },
      {
        id: 'prop-fire',
        name: 'Fire',
        icon: '🔥',
        draw(ctx, w) {
          drawPolyline(ctx, [
            [0, -56], [24, -18], [38, -26], [32, 24], [0, 40], [-32, 24], [-36, -12], [-16, -6], [0, -56]
          ], w, true, '#ff922b');
        }
      },
      {
        id: 'prop-tree',
        name: 'Tree',
        icon: '🌳',
        draw(ctx, w) {
          drawPolyline(ctx, [[-12, 60], [-10, -4], [10, -4], [12, 60]], w, true, '#a66d46');
          drawWobblyCircle(ctx, 0, -32, 42, w, '#69db7c');
        }
      },
      {
        id: 'prop-bang',
        name: 'Alert !?',
        icon: '❗',
        draw(ctx, w) {
          drawPolyline(ctx, [[-8, -48], [8, -48], [4, 14], [-4, 14]], w, true, '#ff6b6b');
          drawWobblyCircle(ctx, 0, 34, 8, w * 0.5, '#ff6b6b');
        }
      }
    ]
  };

  // Interactive Poseable Stickman Rig
  class StickmanRig {
    constructor(svgEl, onBake) {
      this.svg = svgEl;
      this.onBake = onBake;
      this.active = false;
      this.hair = true;
      this.face = 'derpy';
      this.dragging = null;
      this.resetJoints();
      this.bindEvents();
    }

    resetJoints() {
      const cx = 1200, cy = 740;
      this.joints = {
        head: { x: cx, y: cy - 120 },
        neck: { x: cx, y: cy - 75 },
        hip: { x: cx, y: cy + 35 },
        lElbow: { x: cx - 45, y: cy - 45 },
        lHand: { x: cx - 80, y: cy - 10 },
        rElbow: { x: cx + 45, y: cy - 45 },
        rHand: { x: cx + 80, y: cy - 10 },
        lKnee: { x: cx - 30, y: cy + 95 },
        lFoot: { x: cx - 45, y: cy + 160 },
        rKnee: { x: cx + 30, y: cy + 95 },
        rFoot: { x: cx + 45, y: cy + 160 },
      };
    }

    show() {
      this.active = true;
      this.resetJoints();
      this.svg.classList.remove('hidden');
      this.render();
    }

    hide() {
      this.active = false;
      this.svg.classList.add('hidden');
    }

    getSvgPoint(e) {
      const rect = this.svg.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2400,
        y: ((e.clientY - rect.top) / rect.height) * 1500,
      };
    }

    bindEvents() {
      this.svg.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        const key = e.target.getAttribute('data-joint');
        if (key) {
          this.dragging = key;
          this.svg.setPointerCapture(e.pointerId);
        }
      });

      this.svg.addEventListener('pointermove', (e) => {
        if (!this.active || !this.dragging) return;
        const pt = this.getSvgPoint(e);
        const dx = pt.x - this.joints[this.dragging].x;
        const dy = pt.y - this.joints[this.dragging].y;
        this.joints[this.dragging].x = pt.x;
        this.joints[this.dragging].y = pt.y;
        // Move head with neck for convenience
        if (this.dragging === 'neck') {
          this.joints.head.x += dx;
          this.joints.head.y += dy;
        }
        this.render();
      });

      this.svg.addEventListener('pointerup', () => {
        this.dragging = null;
      });
    }

    render() {
      const j = this.joints;
      const bones = [
        [j.neck, j.hip],
        [j.neck, j.lElbow], [j.lElbow, j.lHand],
        [j.neck, j.rElbow], [j.rElbow, j.rHand],
        [j.hip, j.lKnee], [j.lKnee, j.lFoot],
        [j.hip, j.rKnee], [j.rKnee, j.rFoot],
      ];

      let html = '';
      for (const [a, b] of bones) {
        html += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#111" stroke-width="6" stroke-linecap="round" />`;
      }
      // Head circle
      html += `<circle cx="${j.head.x}" cy="${j.head.y}" r="34" fill="#fff" stroke="#111" stroke-width="5" />`;
      // Joint handles
      for (const [key, pt] of Object.entries(j)) {
        const color = key === 'head' || key === 'hip' || key === 'neck' ? '#4f8cff' : '#ff6b6b';
        html += `<circle data-joint="${key}" cx="${pt.x}" cy="${pt.y}" r="13" fill="${color}" stroke="#fff" stroke-width="2.5" style="cursor:grab;touch-action:none" />`;
      }
      this.svg.innerHTML = html;
    }

    bakeToCanvas(ctx, strokeWidth, wobble) {
      const j = this.joints;
      ctx.save();
      ctx.strokeStyle = '#111111';
      ctx.fillStyle = '#111111';
      ctx.lineWidth = strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const bones = [
        [j.neck, j.hip],
        [j.neck, j.lElbow], [j.lElbow, j.lHand],
        [j.neck, j.rElbow], [j.rElbow, j.rHand],
        [j.hip, j.lKnee], [j.lKnee, j.lFoot],
        [j.hip, j.rKnee], [j.rKnee, j.rFoot],
      ];
      for (const [a, b] of bones) {
        drawWobblyLine(ctx, a.x, a.y, b.x, b.y, wobble);
      }

      drawWobblyCircle(ctx, j.head.x, j.head.y, 34, wobble, '#ffffff');
      if (this.hair) {
        drawMessyHair(ctx, j.head.x, j.head.y, 34, wobble);
      }
      drawFaceExpression(ctx, j.head.x, j.head.y, 34, this.face, wobble);
      ctx.restore();
    }
  }

  global.DoodleStamps = {
    STAMPS,
    StickmanRig,
    drawWobblyLine,
    drawWobblyCircle,
    drawPolyline,
  };
})(window);
