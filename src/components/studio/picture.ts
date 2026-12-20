import { drawFigure, loadLook } from '@/components/thobe/compose';
import { lookOf } from '@/components/thobe/spec';
import type { DesignSpec } from '@/domain/catalog';
import { DESIGN_IMAGE } from '@/domain/image';
import type { Measurements } from '@/domain/measurements';

/**
 * The front view as the customer saw it, half size, kept with the approval: a PNG, which the
 * server reads and writes again. In the browser only; without measurements the figure has the
 * reference size, as the approval link shows it.
 */
export async function designPicture(spec: DesignSpec, measurements: Measurements | null): Promise<Blob | null> {
  const look = lookOf(spec, 'front');
  const canvas = document.createElement('canvas');
  canvas.width = DESIGN_IMAGE.width;
  canvas.height = DESIGN_IMAGE.height;
  const images = await loadLook(look);
  drawFigure(canvas, look, images, { measurements, font: getComputedStyle(document.body).fontFamily });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
