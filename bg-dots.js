/**
 * Ambient moving-dot field background.
 * Lightweight, DPI-aware, zero-dependency canvas behind page content.
 * Echoes the simulator's traveller-dot motif in muted light-theme tints.
 * Respects prefers-reduced-motion: reduce (renders one static calm frame).
 */
(function () {
  'use strict';

  const canvas = document.createElement('canvas');
  canvas.id = 'bg-dots';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Palette matches the light warm-porcelain + deep ocean-blue theme
  // with subtle echoes of green (served), amber (waiting), coral (priced out).
  const COLORS = [
    'rgba(11, 93, 138, 0.16)',   // ocean blue accent
    'rgba(11, 93, 138, 0.10)',
    'rgba(21, 128, 61, 0.13)',   // muted served green
    'rgba(180, 83, 9, 0.12)',    // muted waiting amber
    'rgba(196, 62, 55, 0.11)',   // muted priced-out coral
    'rgba(20, 30, 38, 0.08)'     // soft slate charcoal
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let dots = [];
  let rafId = null;

  function pickCount() {
    const area = width * height;
    // Balanced density: ~24–62 subtle dots depending on viewport
    return Math.max(22, Math.min(60, Math.round(area / 28000)));
  }

  function createDot() {
    const r = 2.4 + Math.random() * 4.2;
    const speed = 0.12 + Math.random() * 0.24;
    const angle = Math.random() * Math.PI * 2;
    const shapeRoll = Math.random();
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      // Mostly soft circles, occasional subtle diamond for visual rhythm
      diamond: shapeRoll > 0.82
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const target = pickCount();
    if (dots.length === 0) {
      dots = Array.from({ length: target }, createDot);
    } else if (dots.length < target) {
      while (dots.length < target) dots.push(createDot());
    } else if (dots.length > target) {
      dots.length = target;
    }
  }

  function drawFrame() {
    ctx.clearRect(0, 0, width, height);

    // Subtle proximity hairlines between nearby dots
    const maxDist = 135;
    const maxDistSq = maxDist * maxDist;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < dots.length; i++) {
      const a = dots[i];
      for (let j = i + 1; j < dots.length; j++) {
        const b = dots[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < maxDistSq) {
          const alpha = (1 - Math.sqrt(dSq) / maxDist) * 0.055;
          ctx.strokeStyle = `rgba(11, 93, 138, ${alpha.toFixed(4)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Draw dots
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      ctx.fillStyle = d.color;
      if (d.diamond) {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-d.r * 0.85, -d.r * 0.85, d.r * 1.7, d.r * 1.7);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function step() {
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      d.x += d.vx;
      d.y += d.vy;
      // Wrap gently off-screen with margin
      const pad = 16;
      if (d.x < -pad) d.x = width + pad;
      else if (d.x > width + pad) d.x = -pad;
      if (d.y < -pad) d.y = height + pad;
      else if (d.y > height + pad) d.y = -pad;
    }
    drawFrame();
    rafId = window.requestAnimationFrame(step);
  }

  function handleVisibility() {
    if (prefersReduced) return;
    if (document.hidden && rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden && rafId === null) {
      rafId = window.requestAnimationFrame(step);
    }
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resize();
      if (prefersReduced) drawFrame();
    }, 120);
  });

  document.addEventListener('visibilitychange', handleVisibility);

  resize();
  drawFrame();
  if (!prefersReduced) {
    rafId = window.requestAnimationFrame(step);
  }
})();
