import type { Stroke, StrokePoint } from './types';

export const PAGE_WIDTH = 800;

export interface PenStyle {
  color: string;
  size: number;
}

export const PEN_COLORS = ['#1f2933', '#2563eb', '#dc2626', '#059669', '#7c3aed', '#b45309'];
export const PEN_SIZES = [2, 3.5, 6, 10];

const TAU = Math.PI * 2;

/** quanto o traço é suavizado: 0 deixa o tremor do dedo, 1 arredonda tudo */
export type Smoothing = 'off' | 'light' | 'strong';

export const SMOOTHING_LABEL: Record<Smoothing, string> = {
  off: 'Natural',
  light: 'Suave',
  strong: 'Muito suave',
};

/** filtro exponencial: cada ponto se aproxima do bruto sem perder o desenho */
const smoothPoints = (points: StrokePoint[], strength: number): StrokePoint[] => {
  if (strength <= 0 || points.length < 3) return points;
  const out: StrokePoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = out[out.length - 1];
    const current = points[i];
    out.push({
      x: prev.x + (current.x - prev.x) * (1 - strength),
      y: prev.y + (current.y - prev.y) * (1 - strength),
      p: prev.p + (current.p - prev.p) * (1 - strength * 0.5),
    });
  }
  out.push(points[points.length - 1]);
  return out;
};

/** Chaikin: transforma a linha "quebrada" em curva arredondada */
const chaikin = (points: StrokePoint[], passes = 1): StrokePoint[] => {
  let current = points;
  for (let pass = 0; pass < passes; pass += 1) {
    if (current.length < 3) return current;
    const next: StrokePoint[] = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, p: (a.p + b.p) / 2 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, p: (a.p + b.p) / 2 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
};

/** aplica a suavização escolhida a um traço novo (na hora de salvar) */
export const smoothStroke = (stroke: Stroke, smoothing: Smoothing): Stroke => {
  if (smoothing === 'off') return stroke;
  const strength = smoothing === 'light' ? 0.35 : 0.55;
  const filtered = smoothPoints(stroke.points, strength);
  const curved = chaikin(filtered, smoothing === 'strong' ? 2 : 1);
  const maxPoints = 1200;
  const step = Math.ceil(curved.length / maxPoints);
  const sampled = step > 1 ? curved.filter((_, index) => index % step === 0) : curved;
  return { ...stroke, points: sampled };
};

/** Pontos por traço — usado para amostrar a pressão suavemente. */
const pressureFactor = (p: number) => 0.45 + p * 0.85;

/**
 * Desenha um traço com largura variável conforme a pressão da caneta.
 * Cada segmento é um quadrilátero preenchido (em vez de stroke de largura fixa),
 * o que dá o efeito de tinta real e mantém a renderização barata.
 */
export const drawStroke = (
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  scale = 1,
) => {
  const pts = stroke.points;
  if (!pts.length) return;
  const base = stroke.size * scale;
  ctx.fillStyle = stroke.color;
  ctx.strokeStyle = stroke.color;

  if (pts.length === 1) {
    const r = (base * pressureFactor(pts[0].p)) / 2;
    ctx.beginPath();
    ctx.arc(pts[0].x * width, pts[0].y * height, Math.max(r, 0.7), 0, TAU);
    ctx.fill();
    return;
  }

  if (pts.length > 2) {
    // traço curvo: cada ponto vira controle de uma curva quadrática (sem quinas)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let from = { x: pts[0].x * width, y: pts[0].y * height };
    for (let i = 1; i < pts.length - 1; i += 1) {
      const control = { x: pts[i].x * width, y: pts[i].y * height };
      const to = {
        x: ((pts[i].x + pts[i + 1].x) / 2) * width,
        y: ((pts[i].y + pts[i + 1].y) / 2) * height,
      };
      ctx.beginPath();
      ctx.lineWidth = Math.max(base * pressureFactor(pts[i].p), 0.7);
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(control.x, control.y, to.x, to.y);
      ctx.stroke();
      from = to;
    }
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.lineWidth = Math.max(base * pressureFactor(last.p), 0.7);
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(last.x * width, last.y * height);
    ctx.stroke();
    return;
  }

  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const ax = a.x * width;
    const ay = a.y * height;
    const bx = b.x * width;
    const by = b.y * height;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;

    const wa = Math.max((base * pressureFactor(a.p)) / 2, 0.35);
    const wb = Math.max((base * pressureFactor(b.p)) / 2, 0.35);
    const nx = (-dy / len) * 0.5;
    const ny = (dx / len) * 0.5;

    ctx.beginPath();
    ctx.moveTo(ax + nx * wa * 2, ay + ny * wa * 2);
    ctx.lineTo(bx + nx * wb * 2, by + ny * wb * 2);
    ctx.lineTo(bx - nx * wb * 2, by - ny * wb * 2);
    ctx.lineTo(ax - nx * wa * 2, ay - ny * wa * 2);
    ctx.closePath();
    ctx.fill();

    if (i > 1) {
      // tampa as junções para o traço não ficar "serrilhado" em curvas
      ctx.beginPath();
      ctx.arc(ax, ay, wa, 0, TAU);
      ctx.fill();
    }
  }

  const last = pts[pts.length - 1];
  ctx.beginPath();
  ctx.arc(
    last.x * width,
    last.y * height,
    Math.max((base * pressureFactor(last.p)) / 2, 0.35),
    0,
    TAU,
  );
  ctx.fill();
};

export const renderInk = (
  canvas: HTMLCanvasElement,
  ink: Stroke[],
  scale = 1,
) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const stroke of ink) drawStroke(ctx, stroke, canvas.width, canvas.height, scale);
};

/** Gera uma miniatura PNG do desenho para usar como prévia na lista. */
export const inkToDataUrl = (ink: Stroke[], width = 320, height = 440): string | null => {
  if (!ink.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  renderInk(canvas, ink, width / PAGE_WIDTH);
  return canvas.toDataURL('image/png');
};

export const newStrokeId = () => crypto.randomUUID();

export const pointFromEvent = (
  event: PointerEvent,
  element: HTMLElement,
): StrokePoint => {
  const rect = element.getBoundingClientRect();
  const pressure = event.pointerType === 'pen' ? Math.max(event.pressure, 0.05) : 0.55;
  return {
    x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
    y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
    p: pressure,
  };
};
