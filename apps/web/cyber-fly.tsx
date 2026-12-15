import { useEffect, useRef } from 'react';
import { drawFly } from './cyber-fly-art';

type Point = { x: number; y: number };
type Motion = 'arrive' | 'run' | 'pause' | 'depart';
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const heading = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

function animate(canvas: HTMLCanvasElement, body: HTMLImageElement) {
  const context = canvas.getContext('2d')!;
  // Scale down once instead of resampling the full resolution texture every frame.
  const texture = document.createElement('canvas');
  texture.width = 128;
  texture.height = 192;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active = false;
  let frame = 0;
  let position = { x: 0, y: 0 };
  let angle = 0, lift = 1, stride = 0;
  let segment: { motion: Motion; from: Point; to: Point; angle: number; lift: number; start: number; duration: number };

  function move(motion: Motion, to: Point, duration: number, start: number) {
    segment = { motion, from: position, to, start, duration, angle, lift };
    canvas.dataset.motion = motion;
  }

  function run(now: number) {
    // Prefer short bursts near the periphery, away from the centre of the board.
    const margin = Math.min(innerWidth, innerHeight, 500) * .14;
    const clamp = (v: number, size: number) => Math.max(margin, Math.min(size - margin, v));
    let to: Point;
    for (let i = 0; ; i++) {
      const direction = Math.random() * 2 * Math.PI;
      const distance = 92 + Math.random() * Math.min(245, innerWidth * .5);
      to = {
        x: clamp(position.x + Math.sin(direction) * distance, innerWidth),
        y: clamp(position.y - Math.cos(direction) * distance, innerHeight),
      };
      const central = Math.abs(to.x / innerWidth - .5) < .24 && Math.abs(to.y / innerHeight - .5) < .23;
      if (i >= 8 || (!central && Math.hypot(to.x - position.x, to.y - position.y) > 78)) break;
    }
    move('run', to, 195 + Math.hypot(to.x - position.x, to.y - position.y) * 2.8, now);
  }

  function tick(now: number) {
    const { motion, from, to, start, duration } = segment;
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    let speed = 0;
    if (motion === 'arrive' || motion === 'depart') {
      const progress = motion === 'arrive' ? 1 - (1 - t) ** 2 : t * t;
      const arc = Math.sin(progress * Math.PI) * Math.min(85, innerHeight * .13);
      const next = { x: mix(from.x, to.x, progress), y: mix(from.y, to.y, progress) - arc };
      angle = segment.angle + turn(segment.angle, heading(position, next)) * smooth(Math.min(1, t * 4));
      position = next;
      lift = motion === 'arrive' ? segment.lift * (1 - smooth(t)) : mix(segment.lift, 1, smooth(Math.min(1, t * 2.7)));
    } else if (motion === 'run') {
      const progress = Math.max(0, (t - .17) / .83);
      const next = { x: mix(from.x, to.x, smooth(progress)), y: mix(from.y, to.y, smooth(progress)) };
      const delta = turn(segment.angle, heading(from, to));
      angle = segment.angle + delta * smooth(Math.min(1, t / .17));
      stride += Math.hypot(next.x - position.x, next.y - position.y) * .17;
      speed = t < .17 ? .4 * Math.sin(t * Math.PI / .17) : Math.sin(Math.PI * progress);
      position = next;
    } else {
      angle = segment.angle + .11 * Math.sin(2 * Math.PI * t);
    }
    drawFly(context, texture, now, stride, speed, lift);
    canvas.style.transform = `translate3d(${position.x}px,${position.y}px,0) translate(-50%,-50%) rotate(${angle}rad) scale(${1 + lift * .18})`;
    if (t === 1) {
      if (motion === 'depart') return stop();
      if (motion === 'run') move('pause', position, 180 + Math.random() * 480, now);
      else run(now);
    }
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.hidden = true;
    delete canvas.dataset.motion;
  }
  function update() {
    if (reduced.matches || !body.complete || !body.naturalWidth) return stop();
    if (active) {
      const right = frame ? position.x > innerWidth / 2 : Math.random() > .5;
      const landing = { x: innerWidth * (right ? .77 : .23), y: innerHeight * (.3 + Math.random() * .4) };
      if (!frame) {
        position = { x: right ? innerWidth + 135 : -135, y: innerHeight * .22 };
        angle = heading(position, landing);
        lift = 1;
      }
      move('arrive', landing, 595, performance.now());
      canvas.hidden = false;
      if (!frame) frame = requestAnimationFrame(tick);
    } else if (frame) {
      move('depart', { x: position.x > innerWidth / 2 ? innerWidth + 135 : -135, y: position.y * .42 }, 460, performance.now());
    }
  }
  reduced.addEventListener('change', update);
  body.onload = () => {
    const surface = texture.getContext('2d')!;
    surface.imageSmoothingQuality = 'high';
    surface.drawImage(body, 0, 0, texture.width, texture.height);
    update();
  };
  return {
    setThinking(value: boolean) { active = value; update(); },
    dispose() {
      body.onload = null;
      reduced.removeEventListener('change', update);
      stop();
    },
  };
}

export function CyberFly({ thinking }: { thinking: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fly = useRef<ReturnType<typeof animate> | undefined>(undefined);
  useEffect(() => {
    const image = new Image();
    fly.current = animate(canvas.current!, image);
    image.src = new URL('./art/cyberfly-body.webp', import.meta.url).href;
    return () => fly.current?.dispose();
  }, []);
  useEffect(() => fly.current?.setThinking(thinking), [thinking]);
  return <canvas className="cyber-fly" width={480} height={480} ref={canvas} aria-hidden="true" hidden />;
}
