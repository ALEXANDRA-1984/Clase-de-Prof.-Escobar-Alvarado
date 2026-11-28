import type { CameraOverlayConfig, MaskShape } from '../types/studio';

function buildRegularPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  rotationDeg: number
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  const rotRad = ((rotationDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < sides; i++) {
    const angle = rotRad + (i * 2 * Math.PI) / sides;
    points.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
  }
  return points;
}

function buildStarPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pointsCount: number,
  innerRatio: number,
  rotationDeg: number
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  const total = pointsCount * 2;
  const rotRad = ((rotationDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < total; i++) {
    const angle = rotRad + (i * Math.PI) / pointsCount;
    const scale = i % 2 === 0 ? 1 : innerRatio;
    points.push([cx + rx * scale * Math.cos(angle), cy + ry * scale * Math.sin(angle)]);
  }
  return points;
}

export function traceMaskPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  config: Pick<
    CameraOverlayConfig,
    'shape' | 'cornerRadius' | 'polygonSides' | 'polygonRotation' | 'starPoints' | 'starInnerRatio'
  >
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;

  ctx.beginPath();

  switch (config.shape) {
    case 'circle': {
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.closePath();
      return;
    }

    case 'rounded-square': {
      const minDim = Math.min(w, h);
      const r = Math.min(minDim / 2, (config.cornerRadius / 100) * minDim);
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, r);
      } else {
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
      }
      ctx.closePath();
      return;
    }

    case 'diamond': {
      const pts = buildRegularPolygonPoints(cx, cy, rx, ry, 4, config.polygonRotation);
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }

    case 'triangle': {
      const pts = buildRegularPolygonPoints(cx, cy, rx, ry, 3, config.polygonRotation);
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }

    case 'hexagon': {
      const pts = buildRegularPolygonPoints(cx, cy, rx, ry, 6, config.polygonRotation);
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }

    case 'octagon': {
      const pts = buildRegularPolygonPoints(cx, cy, rx, ry, 8, config.polygonRotation + 22.5);
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }

    case 'custom-polygon': {
      const sides = Math.max(3, Math.min(12, Math.round(config.polygonSides)));
      const pts = buildRegularPolygonPoints(cx, cy, rx, ry, sides, config.polygonRotation);
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }

    case 'star': {
      const pts = buildStarPoints(
        cx,
        cy,
        rx,
        ry,
        Math.max(4, Math.min(10, Math.round(config.starPoints))),
        config.starInnerRatio,
        config.polygonRotation
      );
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      return;
    }
  }
}

export function getShapePreviewSvgPoints(shape: MaskShape): {
  type: 'circle' | 'rect' | 'polygon';
  points?: string;
  rx?: number;
} {
  switch (shape) {
    case 'circle':
      return { type: 'circle' };
    case 'rounded-square':
      return { type: 'rect', rx: 6 };
    case 'diamond':
      return { type: 'polygon', points: '16,2 30,16 16,30 2,16' };
    case 'triangle':
      return { type: 'polygon', points: '16,3 29,28 3,28' };
    case 'hexagon':
      return { type: 'polygon', points: '16,2 28,9 28,23 16,30 4,23 4,9' };
    case 'octagon':
      return { type: 'polygon', points: '10,2 22,2 30,10 30,22 22,30 10,30 2,22 2,10' };
    case 'star':
      return {
        type: 'polygon',
        points: '16,2 20,11 30,12 22,19 24,29 16,24 8,29 10,19 2,12 12,11',
      };
    case 'custom-polygon':
      return { type: 'polygon', points: '16,2 29,12 24,28 8,28 3,12' };
  }
}
