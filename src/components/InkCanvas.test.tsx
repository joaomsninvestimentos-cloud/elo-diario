import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import InkCanvas from './InkCanvas';

const setup = (penOnly = true) => {
  const onChange = vi.fn();
  render(<InkCanvas ink={[]} onChange={onChange} color="#000" size={3} tool="pen" penOnly={penOnly} />);
  const canvas = document.querySelector('canvas') as HTMLCanvasElement;
  // jsdom não calcula layout: damos um tamanho ao canvas para o cálculo de ponto
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 400, height: 600, right: 400, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  canvas.setPointerCapture = () => undefined;
  return { canvas, onChange };
};

const strokeWith = (type: 'touch' | 'pen' | 'mouse') => {
  const { canvas, onChange } = setup();
  const fire = (name: string, x: number, pressure = 0.5) => {
    const event = new Event(name, { bubbles: true }) as PointerEvent;
    Object.defineProperties(event, {
      pointerId: { value: 1 },
      pointerType: { value: type },
      pressure: { value: pressure },
      clientX: { value: x },
      clientY: { value: 100 },
    });
    canvas.dispatchEvent(event);
  };
  fire('pointerdown', 20, 0.5);
  fire('pointermove', 80, 0.5);
  fire('pointerup', 80, 0.5);
  return onChange;
};

describe('InkCanvas — escrita com dedo e caneta capacitiva', () => {
  it('desenha no PRIMEIRO toque de dedo (bug do "nada aparece")', () => {
    const onChange = strokeWith('touch');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toHaveLength(1);
  });

  it('desenha com caneta capacitiva (o Android reporta como touch)', () => {
    const onChange = strokeWith('touch');
    const stroke = onChange.mock.calls[0][0][0];
    expect(stroke.points.length).toBeGreaterThan(1);
  });

  it('desenha com stylus ativa (pointerType pen) e usa a pressão', () => {
    const onChange = strokeWith('pen');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0][0].points[0].p).toBe(0.5);
  });

  it('desenha com mouse (teste no computador)', () => {
    const onChange = strokeWith('mouse');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('com a trava desligada, dedo desenha mesmo depois da caneta', () => {
    const onChange = vi.fn();
    render(<InkCanvas ink={[]} onChange={onChange} color="#000" size={3} tool="pen" penOnly={false} />);
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 600, right: 400, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    canvas.setPointerCapture = () => undefined;

    const fire = (name: string, type: string) => {
      const event = new Event(name, { bubbles: true }) as PointerEvent;
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        pointerType: { value: type },
        pressure: { value: 0.5 },
        clientX: { value: 50 },
        clientY: { value: 50 },
      });
      canvas.dispatchEvent(event);
    };

    fire('pointerdown', 'pen');
    fire('pointerup', 'pen');
    fire('pointerdown', 'touch');
    fire('pointermove', 'touch');
    fire('pointerup', 'touch');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('trava o dedo só depois que a caneta ativa foi usada', () => {
    const onChange = vi.fn();
    render(<InkCanvas ink={[]} onChange={onChange} color="#000" size={3} tool="pen" penOnly />);
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 600, right: 400, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    canvas.setPointerCapture = () => undefined;

    const fire = (name: string, type: string) => {
      const event = new Event(name, { bubbles: true }) as PointerEvent;
      Object.defineProperties(event, {
        pointerId: { value: 1 },
        pointerType: { value: type },
        pressure: { value: 0.5 },
        clientX: { value: 50 },
        clientY: { value: 50 },
      });
      canvas.dispatchEvent(event);
    };

    // caneta ativa primeiro
    fire('pointerdown', 'pen');
    fire('pointerup', 'pen');
    const afterPen = onChange.mock.calls.length;

    // agora o dedo é ignorado (palma)
    fire('pointerdown', 'touch');
    fire('pointerup', 'touch');
    expect(onChange.mock.calls.length).toBe(afterPen);
  });
});
