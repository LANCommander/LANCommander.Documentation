// Festive snowfall overlay. Flakes drift down over the page and pile up along
// the bottom of the viewport. Disabled for visitors who prefer reduced motion.

import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

const COLUMN_WIDTH = 4; // px per heightmap column
const MAX_PILE = 48; // px, tallest the snow drift may grow
const SLUMP = 1.5; // px height difference neighbouring columns tolerate

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
}

function startSnow(): () => void {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    pointerEvents: 'none',
    zIndex: '9999',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;

  let width = 0;
  let height = 0;
  let pile = new Float32Array(0);
  let flakes: Flake[] = [];

  const makeFlake = (initial: boolean): Flake => {
    const r = 1 + Math.random() * 2.5;
    return {
      x: Math.random() * width,
      y: initial ? Math.random() * height : -r - Math.random() * 40,
      r,
      vy: 20 + r * 14 + Math.random() * 10,
      swayAmp: 10 + Math.random() * 25,
      swayFreq: 0.3 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.5 + Math.random() * 0.5,
    };
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Resample the existing drift so it survives resizes.
    const columns = Math.ceil(width / COLUMN_WIDTH) + 1;
    const next = new Float32Array(columns);
    if (pile.length > 0) {
      for (let i = 0; i < columns; i++) {
        next[i] = pile[Math.min(pile.length - 1, Math.floor((i / columns) * pile.length))];
      }
    }
    pile = next;

    const target = Math.min(200, Math.round(width / 10));
    while (flakes.length < target) flakes.push(makeFlake(true));
    flakes.length = target;
  };

  const settle = () => {
    // Let steep spots slide into neighbouring columns so the drift stays smooth.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < pile.length - 1; i++) {
        const diff = pile[i] - pile[i + 1];
        if (Math.abs(diff) > SLUMP) {
          const move = (diff - Math.sign(diff) * SLUMP) / 2;
          pile[i] -= move;
          pile[i + 1] += move;
        }
      }
    }
  };

  const land = (flake: Flake) => {
    const col = Math.floor(flake.x / COLUMN_WIDTH);
    const amount = (flake.r * flake.r) / COLUMN_WIDTH;
    for (let d = -1; d <= 1; d++) {
      const i = col + d;
      if (i >= 0 && i < pile.length) {
        pile[i] = Math.min(MAX_PILE, pile[i] + amount * (d === 0 ? 0.6 : 0.2));
      }
    }
  };

  const drawPile = () => {
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let i = 0; i < pile.length; i++) {
      ctx.lineTo(i * COLUMN_WIDTH, height - pile[i]);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, height - MAX_PILE, 0, height);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    gradient.addColorStop(1, 'rgba(214, 228, 245, 0.95)');
    ctx.fillStyle = gradient;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.shadowBlur = 0;
  };

  let frame = 0;
  let last = performance.now();
  let elapsed = 0;

  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += dt;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff';

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.vy * dt;
      const x = f.x + Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp;
      const col = Math.floor(x / COLUMN_WIDTH);
      const ground = height - (col >= 0 && col < pile.length ? pile[col] : 0);

      if (f.y + f.r >= ground) {
        if (x >= 0 && x <= width) land({...f, x});
        flakes[i] = makeFlake(false);
        continue;
      }

      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    settle();
    drawPile();
    frame = requestAnimationFrame(tick);
  };

  const onVisibility = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.remove();
  };
}

if (ExecutionEnvironment.canUseDOM) {
  const w = window as typeof window & {__lancommanderSnow?: boolean};
  if (!w.__lancommanderSnow) {
    w.__lancommanderSnow = true;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop: (() => void) | null = null;

    const sync = () => {
      if (reducedMotion.matches) {
        stop?.();
        stop = null;
      } else if (!stop) {
        stop = startSnow();
      }
    };

    reducedMotion.addEventListener('change', sync);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', sync, {once: true});
    } else {
      sync();
    }
  }
}
