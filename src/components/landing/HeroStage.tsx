'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { tagLook } from './content';
import { useDesign, useReducedMotion, useSaid } from './DesignContext';
import s from './landing.module.css';

type View = 'front' | 'back';

/** A turn of the figure: 180° to show the other side, 360° to change designs in the show. */
interface Spin {
  start: number;
  total: number;
  duration: number;
  /** At 90°, the figure edge on */
  half: () => void;
  /** At 270° (a whole turn only) */
  late?: () => void;
  halfDone: boolean;
  lateDone: boolean;
}

/** Time between two turns of the show, in milliseconds. */
const SHOW_WAIT = 2300;

/**
 * The gold thread winding around the thobe, from the collar to the hem: drawn behind the
 * figure where it goes round the back, in front where it comes round the front. `grow` (0 to 1)
 * is how much of it is sewn; `phase` turns it.
 */
function drawHelix(back: CanvasRenderingContext2D, front: CanvasRenderingContext2D, width: number, height: number, grow: number, phase: number) {
  back.clearRect(0, 0, width, height);
  front.clearRect(0, 0, width, height);
  const steps = 240;
  const turns = 3.25;
  const cx = width / 2;
  const top = height * 0.07;
  const bottom = height * 0.95;
  const at = (u: number) => {
    const angle = Math.PI * 2 * turns * u + phase;
    const radius = width * (0.2 + 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.25)), 0.7));
    return { x: cx + radius * Math.cos(angle), y: top + (bottom - top) * u + Math.sin(angle) * height * 0.018, depth: Math.sin(angle), angle };
  };
  const sewn = grow <= 0 ? 0 : 1 - Math.pow(1 - grow, 3);
  const last = Math.floor(steps * sewn);
  for (let i = 0; i < last; i++) {
    const p = at(i / steps);
    const q = at((i + 1) / steps);
    const g = p.depth < 0 ? back : front;
    const near = (p.depth + 1) / 2;
    const shine = Math.pow(Math.max(0, Math.cos(p.angle - 0.9)), 6);
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(q.x, q.y);
    g.lineCap = 'round';
    g.lineWidth = 1.1 + 1.5 * near;
    g.strokeStyle = `rgb(${Math.round(196 + 52 * shine)},${Math.round(146 + 80 * shine)},${Math.round(48 + 120 * shine)})`;
    g.globalAlpha = 0.28 + 0.7 * near;
    g.stroke();
  }
  if (sewn > 0) {
    // The needle at the end of the thread.
    const p = at(last / steps);
    const q = at(Math.max(0, last - 2) / steps);
    const g = p.depth < 0 ? back : front;
    const a = Math.atan2(p.y - q.y, p.x - q.x) || Math.PI / 2;
    g.globalAlpha = 1;
    g.strokeStyle = '#E9E4DA';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20);
    g.stroke();
  }
}

/**
 * The hero's thobe: the tag's design on the product's figure, tilting with the pointer and
 * turning to show its back, a gold thread winding around it. Until the visitor picks something
 * on the tag, a show turns it through eight designs. With less motion asked for, it stands still.
 */
export function HeroStage() {
  const t = useTranslations('landing.stage');
  const { design, playing, setPlaying, showNext } = useDesign();
  const say = useSaid();
  const still = useReducedMotion();
  const [view, setView] = useState<View>('front');
  const look = useMemo(() => tagLook(design, view), [design, view]);

  const box = useRef<HTMLDivElement>(null);
  const turn = useRef<HTMLDivElement>(null);
  const behind = useRef<HTMLCanvasElement>(null);
  const before = useRef<HTMLCanvasElement>(null);
  // What the animation reads on every frame without starting again.
  const live = useRef<{ playing: boolean; showNext: () => void; spin: ((total: number, half: () => void, late?: () => void) => boolean) | null }>({
    playing: false,
    showNext: () => {},
    spin: null,
  });
  useEffect(() => {
    live.current.playing = playing && !still;
    live.current.showNext = showNext;
  });

  useEffect(() => {
    const boxEl = box.current;
    const turnEl = turn.current;
    const backCanvas = behind.current;
    const frontCanvas = before.current;
    const back = backCanvas?.getContext('2d');
    const front = frontCanvas?.getContext('2d');
    if (!boxEl || !turnEl || !backCanvas || !frontCanvas || !back || !front) return;
    const shared = live.current;

    let width = 0;
    let height = 0;
    const size = () => {
      const r = backCanvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = r.width;
      height = r.height;
      for (const [canvas, g] of [
        [backCanvas, back],
        [frontCanvas, front],
      ] as const) {
        canvas.width = Math.round(r.width * ratio);
        canvas.height = Math.round(r.height * ratio);
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
    };

    if (still) {
      const drawStill = () => {
        size();
        drawHelix(back, front, width, height, 1, 1.1);
      };
      const resized = new ResizeObserver(drawStill);
      resized.observe(boxEl);
      return () => resized.disconnect();
    }

    const area = boxEl.closest<HTMLElement>('[data-hero]') ?? boxEl;
    const started = performance.now();
    let tiltX = 0;
    let tiltY = 0;
    let aimX = 0;
    let aimY = 0;
    let angle = 0;
    let spin: Spin | null = null;
    let nextShow = started + 4600;
    let visible = true;
    let frame = 0;

    shared.spin = (total, half, late) => {
      if (spin) return false;
      spin = { start: performance.now(), total, duration: total === 360 ? 2000 : 640, half, late, halfDone: false, lateDone: false };
      if (!frame) frame = requestAnimationFrame(tick);
      return true;
    };

    function tick(now: number) {
      frame = 0;
      if (!visible) return;
      tiltX += (aimX - tiltX) * 0.08;
      tiltY += (aimY - tiltY) * 0.08;
      if (!shared.playing) nextShow = Math.max(nextShow, now + 300);
      else if (!spin && now > nextShow) {
        shared.spin?.(
          360,
          () => setView('back'),
          () => {
            shared.showNext();
            setView('front');
          },
        );
      }
      let shown = 0;
      if (spin) {
        const k = Math.min(1, (now - spin.start) / spin.duration);
        const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const a = eased * spin.total;
        if (a >= 90 && !spin.halfDone) {
          spin.halfDone = true;
          spin.half();
        }
        if (a >= 270 && !spin.lateDone) {
          spin.lateDone = true;
          spin.late?.();
        }
        shown = a < 90 ? a : a < 270 ? a - 180 : a - 360;
        angle = a;
        if (k >= 1) {
          spin = null;
          angle = 0;
          nextShow = now + SHOW_WAIT;
        }
      }
      turnEl!.style.transform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${(tiltY + shown).toFixed(2)}deg)`;
      const grow = Math.min(1, (now - started - 500) / 2600);
      drawHelix(back!, front!, width, height, grow, now * 0.00042 + ((tiltY + angle) * Math.PI) / 180);
      frame = requestAnimationFrame(tick);
    }

    const aim = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const r = boxEl.getBoundingClientRect();
      aimY = Math.max(-1, Math.min(1, (e.clientX - r.x - r.width / 2) / (r.width * 1.4))) * 16;
      aimX = Math.max(-1, Math.min(1, (e.clientY - r.y - r.height / 2) / r.height)) * -6;
    };
    const rest = () => {
      aimX = 0;
      aimY = 0;
    };
    area.addEventListener('pointermove', aim);
    area.addEventListener('pointerleave', rest);
    const resized = new ResizeObserver(size);
    resized.observe(boxEl);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      if (visible && !frame) frame = requestAnimationFrame(tick);
    });
    seen.observe(boxEl);
    size();
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      shared.spin = null;
      area.removeEventListener('pointermove', aim);
      area.removeEventListener('pointerleave', rest);
      resized.disconnect();
      seen.disconnect();
    };
  }, [still]);

  const show = (side: View) => {
    if (playing) setPlaying(false);
    if (side === view) return;
    if (still || !live.current.spin?.(180, () => setView(side))) setView(side);
  };

  const toggleShow = () => {
    if (!playing && view === 'back') setView('front');
    setPlaying(!playing);
  };

  const said = say(design);

  return (
    <div className={s.stage}>
      <div ref={box} className={s.turnbox}>
        <canvas ref={behind} className={s.hx} aria-hidden="true" />
        <div ref={turn} className={s.turn}>
          <ThobeFigure look={look} measurements={null} label={`${t('figure')}: ${said}`} className={s.thobe} />
        </div>
        <canvas ref={before} className={s.hx} aria-hidden="true" />
      </div>
      <div className={s.views} role="group" aria-label={t('views')}>
        <button type="button" aria-pressed={view === 'front'} onClick={() => show('front')}>
          {t('front')}
        </button>
        <button type="button" aria-pressed={view === 'back'} onClick={() => show('back')}>
          {t('back')}
        </button>
      </div>
      {still ? null : (
        <button type="button" className={s.autobtn} onClick={toggleShow}>
          {playing ? t('pause') : t('play')}
        </button>
      )}
      <p className={s.said}>
        <small>{t('said')}</small>
        <span>{said}</span>
      </p>
    </div>
  );
}
