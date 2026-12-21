/**
 * Draws the thobe figure on a canvas: the compositing of prototype/photo.js (tphCompose,
 * tphSleeve, tphDraw), ported as it is. Browser only.
 */
import type { Measure, Measurements } from '@/domain/measurements';
import {
  backButtons,
  basePhoto,
  bodyShape,
  dimensions,
  FLOOR_Y,
  frontButtons,
  IMAGE,
  imagesOf,
  luminance,
  PART_POSITION,
  partsOf,
  type Button,
  type Dimension,
  type ThobeLook,
} from './spec';

type Ctx = CanvasRenderingContext2D;
type Point = readonly [number, number];

const images = new Map<string, Promise<HTMLImageElement>>();

function loadImage(name: string): Promise<HTMLImageElement> {
  let found = images.get(name);
  if (!found) {
    found = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        images.delete(name);
        reject(new Error(`thobe image ${name} did not load`));
      };
      img.src = `/thobe/${name}.webp`;
    });
    images.set(name, found);
  }
  return found;
}

/** Loads the images a look needs (each once per page). */
export async function loadLook(look: ThobeLook): Promise<Map<string, HTMLImageElement>> {
  const names = imagesOf(look);
  const loaded = await Promise.all(names.map(loadImage));
  return new Map(names.map((n, i) => [n, loaded[i] as HTMLImageElement]));
}

function newCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = IMAGE.width;
  c.height = IMAGE.height;
  return c;
}

function context(c: HTMLCanvasElement): Ctx {
  const x = c.getContext('2d');
  if (!x) throw new Error('2D canvas is not available');
  return x;
}

/** A repeating weave, stripe, twill or linen (tphPat). */
function pattern(x: Ctx, kind: 'stripe' | 'twill' | 'wool' | 'linen', ink: string): CanvasPattern | null {
  const p = document.createElement('canvas');
  const px = context(p);
  if (kind === 'stripe') {
    p.width = 7;
    p.height = 4;
    px.fillStyle = ink;
    px.fillRect(0, 0, 1.2, 4);
  } else if (kind === 'twill') {
    p.width = 6;
    p.height = 6;
    px.strokeStyle = ink;
    px.lineWidth = 1;
    px.beginPath();
    px.moveTo(-1, 7);
    px.lineTo(7, -1);
    px.moveTo(-4, 4);
    px.lineTo(4, -4);
    px.moveTo(2, 10);
    px.lineTo(10, 2);
    px.stroke();
  } else if (kind === 'wool') {
    p.width = p.height = 48;
    let r = 7;
    for (let i = 0; i < 520; i++) {
      r = (r * 16807) % 2147483647;
      const a = r % 48;
      r = (r * 16807) % 2147483647;
      const b = r % 48;
      px.fillStyle = i % 2 ? ink : 'rgba(128,128,128,.10)';
      px.fillRect(a, b, 1.4, 1.4);
    }
  } else {
    p.width = 9;
    p.height = 9;
    px.fillStyle = ink;
    px.fillRect(0, 0, 9, 0.7);
    px.fillRect(0, 0, 0.7, 9);
    px.fillRect(4, 5, 5, 0.5);
  }
  return x.createPattern(p, 'repeat');
}

const composed = new Map<string, HTMLCanvasElement>();

const lookKey = (look: ThobeLook) =>
  [look.view, look.hex, ...Object.values(look.options), look.trimHex, look.buttonHex, look.pattern, look.cloth, look.monogram].join('|');

/** The recoloured thobe with its parts, trim, buttons and monogram, at image size (tphCompose). */
function compose(look: ThobeLook, img: Map<string, HTMLImageElement>): HTMLCanvasElement {
  const key = lookKey(look);
  const cached = composed.get(key);
  if (cached) return cached;

  const { width: W, height: H } = IMAGE;
  const o = look.options;
  const back = look.view === 'back';
  const tassel = o.collar === 'emirati' || o.collar === 'omani';
  const c = newCanvas();
  const x = context(c);
  const image = (name: string) => {
    const found = img.get(name);
    if (!found) throw new Error(`thobe image ${name} is not loaded`);
    return found;
  };

  x.drawImage(image(basePhoto(look)), 0, 0);
  for (const part of partsOf(look)) {
    const [px, py] = PART_POSITION[part];
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(image(`${part}_m`), px, py);
    x.globalCompositeOperation = 'lighter';
    x.drawImage(image(part), px, py);
  }

  const silhouette = newCanvas();
  context(silhouette).drawImage(c, 0, 0);
  // Contrast map: folds dark, flat cloth light.
  const detail = newCanvas();
  const dx = context(detail);
  dx.drawImage(silhouette, 0, 0);
  dx.globalCompositeOperation = 'multiply';
  dx.drawImage(silhouette, 0, 0);
  dx.drawImage(silhouette, 0, 0);
  dx.drawImage(silhouette, 0, 0);

  const lum = luminance(look.hex);
  const dark = lum < 0.5;
  const ink = dark ? 'rgba(255,255,255,.13)' : 'rgba(30,26,20,.10)';
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = look.hex;
  x.fillRect(0, 0, W, H);
  if (lum < 0.6) {
    x.globalAlpha = 0.75 * (1 - lum / 0.6);
    x.drawImage(silhouette, 0, 0);
    x.globalAlpha = 1;
  }
  const sheen = (lum < 0.4 ? 0.26 * (1 - lum / 0.4) : 0) + look.gloss * 0.3;
  if (sheen > 0.01) {
    x.globalCompositeOperation = 'screen';
    x.globalAlpha = Math.min(0.5, sheen);
    x.drawImage(detail, 0, 0);
    x.globalAlpha = 1;
  }
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(silhouette, 0, 0);
  x.globalCompositeOperation = 'source-atop';

  const fill = (p: CanvasPattern | null) => {
    if (!p) return;
    x.fillStyle = p;
    x.fillRect(0, 0, W, H);
  };
  if (look.pattern === 'stripe' || look.pattern === 'twill') fill(pattern(x, look.pattern, ink));
  if (look.cloth === 'wl') fill(pattern(x, 'wool', dark ? 'rgba(255,255,255,.07)' : 'rgba(30,26,20,.07)'));
  else if (look.cloth === 'ln') fill(pattern(x, 'linen', dark ? 'rgba(255,255,255,.09)' : 'rgba(30,26,20,.08)'));

  const hasTrim = o.trim === 'contrast' || o.trim === 'tone';
  const tone = o.trim === 'tone';
  const trimColour = tone ? (dark ? 'rgba(255,255,255,.42)' : 'rgba(60,50,36,.42)') : look.trimHex;

  /** Piping in the trim colour, or tone-on-tone embroidery (small diamonds between two stitched lines). */
  const run = (pts: readonly Point[], width = 2.2) => {
    x.strokeStyle = trimColour;
    x.fillStyle = trimColour;
    x.lineJoin = 'round';
    x.lineCap = 'round';
    if (tone) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i] as Point;
        const [bx, by] = pts[i + 1] as Point;
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 8));
        for (let k = 0; k <= n; k++) {
          const px = ax + ((bx - ax) * k) / n;
          const py = ay + ((by - ay) * k) / n;
          x.beginPath();
          x.moveTo(px, py - 2.6);
          x.lineTo(px + 2.2, py);
          x.lineTo(px, py + 2.6);
          x.lineTo(px - 2.2, py);
          x.closePath();
          x.fill();
        }
      }
      x.lineWidth = 0.8;
      x.setLineDash([3, 2.5]);
      for (const shift of [-4.2, 4.2]) {
        x.beginPath();
        pts.forEach(([px, py], i) => (i ? x.lineTo(px + shift, py) : x.moveTo(px + shift, py)));
        x.stroke();
      }
      x.setLineDash([]);
    } else {
      x.lineWidth = width;
      x.beginPath();
      pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
      x.stroke();
    }
  };

  const button = ([bx, by, r]: Button) => {
    const g = x.createRadialGradient(bx - r * 0.3, by - r * 0.35, r * 0.1, bx, by, r);
    g.addColorStop(0, 'rgba(255,255,255,.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,.28)');
    x.beginPath();
    x.arc(bx, by + 0.8, r + 0.6, 0, 7);
    x.fillStyle = 'rgba(0,0,0,.22)';
    x.fill();
    x.beginPath();
    x.arc(bx, by, r, 0, 7);
    x.fillStyle = look.buttonHex;
    x.fill();
    x.fillStyle = g;
    x.fill();
    if (r < 5.5) {
      x.fillStyle = 'rgba(0,0,0,.4)';
      for (const [qx, qy] of [
        [-1.2, -1.2],
        [1.2, -1.2],
        [-1.2, 1.2],
        [1.2, 1.2],
      ] as const) {
        x.beginPath();
        x.arc(bx + qx, by + qy, 0.55, 0, 7);
        x.fill();
      }
    }
  };

  if (!back) {
    // Trim along the placket, collar, pocket top and cuffs.
    if (hasTrim) {
      const xl = 361.5;
      const xr = 396;
      const top = 146;
      const cx = 378.7;
      if (!tassel) {
        if (o.placket === 'zip') {
          run([
            [cx - 5, top],
            [cx - 5, 452],
          ]);
          run([
            [cx + 5, top],
            [cx + 5, 452],
          ]);
        } else if (o.ptip === 'square') {
          run([
            [xl, top],
            [xl, 474],
            [xr, 474],
            [xr, top],
          ]);
        } else {
          run([
            [xl, top],
            [xl, 443],
            [cx, 459],
            [xr, 443],
            [xr, top],
          ]);
        }
      }
      if (o.collar === 'saudi' || o.collar === 'kuwaiti') {
        run(
          [
            [331, 110],
            [356, 153],
            [379, 119],
          ],
          2,
        );
        run(
          [
            [381, 119],
            [402, 153],
            [434, 110],
          ],
          2,
        );
      } else if (o.collar === 'stand') {
        run(
          [
            [331, 122],
            [345, 128],
            [360, 132],
            [380, 135],
            [405, 133],
            [420, 127],
            [434, 120],
          ],
          2,
        );
      } else if (o.collar === 'qatari') {
        run(
          [
            [319, 112.5],
            [362, 156],
            [375, 91],
          ],
          2,
        );
        run(
          [
            [379, 91],
            [396, 156],
            [448.5, 112.5],
          ],
          2,
        );
      } else if (o.collar === 'emirati') {
        run(
          o.cuff === 'wide'
            ? [
                [325, 114],
                [337.5, 131],
                [360, 142.5],
                [382.5, 145],
                [409, 139],
                [435, 124],
                [441, 114],
              ]
            : [
                [332, 124],
                [345, 142],
                [375, 151],
                [405, 148],
                [431, 135],
                [436, 122],
              ],
          2,
        );
      } else if (o.collar === 'omani') {
        run(
          [
            [330, 112.5],
            [335, 131],
            [352.5, 142.5],
            [375, 148],
            [401, 146],
            [431, 135],
            [442.5, 114],
          ],
          2,
        );
      }
      if (o.pocket !== 'none') {
        run(
          [
            [413, 236],
            [498, 236],
          ],
          2,
        );
      }
      if (o.cuff === 'kabak' || o.cuff === 'button') {
        run(
          [
            [166, 541],
            [219, 541],
          ],
          2,
        );
        run(
          [
            [540, 541],
            [594, 541],
          ],
          2,
        );
      }
    }
    frontButtons(o).forEach(button);
    if (o.side !== 'none') {
      x.strokeStyle = dark ? 'rgba(255,255,255,.22)' : 'rgba(40,34,26,.28)';
      x.lineWidth = 1.3;
      x.lineCap = 'round';
      for (const [x0, xc, x1] of [
        [260, 269, 258],
        [500, 491, 502],
      ] as const) {
        x.beginPath();
        x.moveTo(x0, 562);
        x.quadraticCurveTo(xc, 612, x1, 664);
        x.stroke();
      }
    }
    if (look.monogram) {
      x.font = '600 15px Georgia, serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillStyle = dark ? 'rgba(255,255,255,.72)' : 'rgba(40,36,30,.6)';
      x.fillText(look.monogram, 455, 279);
    }
  }
  if (o.hem === 'slit') {
    x.strokeStyle = dark ? 'rgba(255,255,255,.3)' : 'rgba(40,34,26,.38)';
    x.lineWidth = 1.5;
    x.lineCap = 'round';
    for (const [x0, x1, s] of [
      [210, 207, 1],
      [542, 545, -1],
    ] as const) {
      x.beginPath();
      x.moveTo(x0, 1012);
      x.lineTo(x1, 1088);
      x.stroke();
      x.globalCompositeOperation = 'destination-out';
      x.beginPath();
      x.moveTo(x1 - 5 * s, 1106);
      x.lineTo(x1 + 1.5 * s, 1052);
      x.lineTo(x1 + 7 * s, 1106);
      x.closePath();
      x.fill();
      x.globalCompositeOperation = 'source-atop';
    }
  }
  if (back && (o.cuff === 'kabak' || o.cuff === 'button')) {
    if (hasTrim) {
      run(
        [
          [166, 541],
          [218, 541],
        ],
        2,
      );
      run(
        [
          [539, 541],
          [592, 541],
        ],
        2,
      );
    }
    backButtons(o).forEach(button);
  }
  x.globalCompositeOperation = 'source-over';

  if (composed.size > 60) composed.clear();
  composed.set(key, c);
  return c;
}

/**
 * Longer or shorter sleeves: stretches the sleeve columns below the shoulder, blended to
 * nothing at the body's edge so the body is untouched (tphSleeve).
 */
function stretchSleeves(source: HTMLCanvasElement, key: string, ratio: number): HTMLCanvasElement {
  if (Math.abs(ratio - 1) < 0.015) return source;
  const k2 = `${key}|sl${ratio.toFixed(2)}`;
  const cached = composed.get(k2);
  if (cached) return cached;
  const c = newCanvas();
  const x = context(c);
  const Y0 = 150;
  const SH = 490;
  const CX = 759;
  x.drawImage(source, 0, 0);
  for (let i = 0; i < 246; i++) {
    const w = Math.max(0, Math.min(1, (246 - i) / 27));
    const k = 1 + (ratio - 1) * w;
    if (Math.abs(k - 1) < 0.002) continue;
    const h = i > 223 ? 391 : SH;
    for (const col of [i, CX - i]) {
      x.clearRect(col, Y0, 1, h * Math.max(k, 1) + (i > 223 ? 0 : 1));
      x.drawImage(source, col, Y0, 1, h, col, Y0, 1, h * k);
    }
  }
  if (composed.size > 60) composed.clear();
  composed.set(k2, c);
  return c;
}

/** A label on the figure: the measure's number in the list, its name and its value. */
export interface FigureLabel {
  measure: Measure;
  number: number;
  name: string;
  value: string;
}

export interface DrawOptions {
  /** The person's measurements shape the figure, or those known so far; without them it has the reference size. */
  measurements: Partial<Measurements> | null;
  /** Dimension lines with these labels; none for a plain figure. */
  labels?: FigureLabel[];
  /** A close-up: [x0, y0, x1, y1] of the image, as fractions. */
  crop?: readonly [number, number, number, number];
  /** Font family for the labels (the page's). */
  font: string;
}

/** Draws the figure into a canvas of any size (tphDraw). */
export function drawFigure(target: HTMLCanvasElement, look: ThobeLook, img: Map<string, HTMLImageElement>, opts: DrawOptions): void {
  const shape = bodyShape(opts.crop ? null : opts.measurements, look.options);
  const sleeve = opts.measurements ? bodyShape(opts.measurements, look.options).sleeve : 1;
  const figure = stretchSleeves(compose(look, img), lookKey(look), sleeve);
  const x = context(target);
  const W = target.width;
  const H = target.height;
  const [cx0, cy0, cx1, cy1] = opts.crop ?? [0, 0, 1, 1];
  const f = shape.width;
  const sy = shape.height;
  const showDims = !!opts.labels?.length && !opts.crop;
  const dims: Dimension[] = dimensions(sleeve);

  x.clearRect(0, 0, W, H);
  x.save();
  // Unit space: the image is 1 × 1.
  x.scale(W / (cx1 - cx0), H / (cy1 - cy0));
  x.translate(-cx0, -cy0);
  if (!opts.crop) {
    // A soft shadow on the floor.
    const shadow = x.createRadialGradient(0.5, 0.955, 0, 0.5, 0.955, 0.3);
    shadow.addColorStop(0, 'rgba(0,0,0,.20)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    x.save();
    x.translate(0, 0.955);
    x.scale(1, 0.09);
    x.translate(0, -0.955);
    x.fillStyle = shadow;
    x.fillRect(0.1, 0.6, 0.8, 0.7);
    x.restore();
  }
  x.save();
  x.translate(0.5, FLOOR_Y);
  x.scale(f, sy);
  x.translate(-0.5, -FLOOR_Y);
  x.imageSmoothingQuality = 'high';
  x.drawImage(figure, 0, 0, 1, 1);
  if (showDims) {
    const u = 1 / W;
    const colour = '#C07F14';
    x.strokeStyle = colour;
    x.lineWidth = (1.6 * u) / f;
    x.setLineDash([6 * u, 5 * u]);
    for (const d of dims) {
      x.beginPath();
      x.moveTo(d.x1, d.y1);
      x.lineTo(d.x2, d.y2);
      x.stroke();
    }
    x.setLineDash([]);
    x.fillStyle = colour;
    for (const d of dims) {
      for (const [px, py] of [
        [d.x1, d.y1],
        [d.x2, d.y2],
      ] as const) {
        x.beginPath();
        x.arc(px, py, 3 * u, 0, 7);
        x.fill();
      }
    }
  }
  x.restore();
  x.restore();

  if (showDims && opts.labels) {
    // Small figures show "number · value"; large ones "name value".
    const shown = target.clientWidth || W;
    const small = shown < 420;
    const fs = small ? Math.min(W / 21, (10.5 * W) / shown) : Math.max(11, W / 52);
    x.font = `600 ${fs}px ${opts.font}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (const d of dims) {
      const label = opts.labels.find((l) => l.measure === d.measure);
      if (!label) continue;
      const text = small ? `${label.number} · ${label.value}` : `${label.name} ${label.value}`;
      const w = x.measureText(text).width + fs * 1.3;
      const h = fs * 1.75;
      const px = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, (0.5 + (d.labelX - 0.5) * f) * W));
      const py = (FLOOR_Y + (d.labelY - FLOOR_Y) * sy) * H;
      x.beginPath();
      x.roundRect(px - w / 2, py - h / 2, w, h, h / 2);
      x.fillStyle = '#FBF1DC';
      x.fill();
      x.strokeStyle = '#D9962B';
      x.lineWidth = 1;
      x.stroke();
      x.fillStyle = '#0C0C0D';
      x.fillText(text, px, py + 1);
    }
  }
}
