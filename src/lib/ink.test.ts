import { describe, expect, it } from 'vitest';
import { drawStroke, smoothStroke } from './ink';
import type { Stroke } from './types';

const stroke = (points: Stroke['points']): Stroke => ({
  id: 's1',
  color: '#1f2933',
  size: 3,
  points,
});

describe('drawStroke', () => {
  it('não quebra com traço vazio', () => {
    const calls: unknown[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      beginPath: () => calls.push('begin'),
      arc: () => calls.push('arc'),
      fill: () => calls.push('fill'),
      moveTo: () => undefined,
      lineTo: () => undefined,
      closePath: () => undefined,
    } as unknown as CanvasRenderingContext2D;
    expect(() => drawStroke(ctx, stroke([]), 800, 1200)).not.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('desenha um ponto único como círculo proporcional à pressão', () => {
    const radii: number[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      beginPath: () => undefined,
      arc: (_x: number, _y: number, r: number) => radii.push(r),
      fill: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      closePath: () => undefined,
    } as unknown as CanvasRenderingContext2D;

    drawStroke(ctx, stroke([{ x: 0.5, y: 0.5, p: 0.2 }]), 800, 1200);
    drawStroke(ctx, stroke([{ x: 0.5, y: 0.5, p: 1 }]), 800, 1200);

    expect(radii).toHaveLength(2);
    expect(radii[1]).toBeGreaterThan(radii[0]);
  });

  it('mais pressão produz traço mais largo', () => {
    const widths: number[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      beginPath: () => undefined,
      arc: () => undefined,
      fill: () => undefined,
      moveTo: (x: number, y: number) => widths.push(Math.hypot(x - 400, y - 600)),
      lineTo: () => undefined,
      closePath: () => undefined,
    } as unknown as CanvasRenderingContext2D;

    drawStroke(
      ctx,
      stroke([
        { x: 0.5, y: 0.5, p: 0.1 },
        { x: 0.6, y: 0.5, p: 0.1 },
      ]),
      800,
      1200,
    );
    const light = Math.max(...widths);
    widths.length = 0;
    drawStroke(
      ctx,
      stroke([
        { x: 0.5, y: 0.5, p: 1 },
        { x: 0.6, y: 0.5, p: 1 },
      ]),
      800,
      1200,
    );
    expect(Math.max(...widths)).toBeGreaterThan(light);
  });
});

describe('smoothStroke (traço bonitinho)', () => {
  // tremor irregular, como o da mão (não um zigue-zague perfeito)
  const noise = [0.9, -1, 0.4, -0.6, 1, -0.3, 0.7, -0.9, 0.2, -0.5];
  const wobble = Array.from({ length: 40 }, (_, index) => ({
    x: 0.1 + index * 0.02,
    y: 0.5 + noise[index % noise.length] * 0.01,
    p: 0.5,
  }));

  /** "aspereza": soma das mudanças de direção — quanto menor, mais liso o traço */
  const roughness = (points: { y: number }[]) => {
    let sum = 0;
    for (let i = 1; i < points.length; i += 1) sum += Math.abs(points[i].y - points[i - 1].y);
    return sum;
  };

  it('reduz o tremor da mão', () => {
    const raw = stroke(wobble);
    const smooth = smoothStroke(raw, 'light');
    expect(roughness(smooth.points)).toBeLessThan(roughness(raw.points));
  });

  it('quanto maior a suavização, mais liso o traço', () => {
    const light = roughness(smoothStroke(stroke(wobble), 'light').points);
    const strong = roughness(smoothStroke(stroke(wobble), 'strong').points);
    expect(strong).toBeLessThanOrEqual(light);
  });

  it('"Natural" não altera nada', () => {
    const raw = stroke(wobble);
    expect(smoothStroke(raw, 'off')).toBe(raw);
  });

  it('mantém o começo e o fim do traço', () => {
    const smooth = smoothStroke(stroke(wobble), 'strong');
    expect(smooth.points[0].x).toBeCloseTo(wobble[0].x, 5);
    expect(smooth.points.at(-1)!.x).toBeCloseTo(wobble.at(-1)!.x, 5);
  });

  it('não explode o número de pontos', () => {
    const many = stroke(Array.from({ length: 900 }, (_, i) => ({ x: i / 900, y: 0.5, p: 0.5 })));
    expect(smoothStroke(many, 'strong').points.length).toBeLessThanOrEqual(1400);
  });

  it('traço de um ponto só não quebra', () => {
    const single = stroke([{ x: 0.5, y: 0.5, p: 0.5 }]);
    expect(smoothStroke(single, 'light').points).toHaveLength(1);
  });
});
