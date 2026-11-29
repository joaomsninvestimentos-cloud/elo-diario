import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import Clock from './Clock';

describe('Clock (hora sempre à vista)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mostra a hora no formato HH:MM', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 14, 7));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).toContain('14:07');
  });

  it('não mostra segundos', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 9, 3, 45));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).not.toContain('45');
  });

  it('vira o minuto sozinho', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 21, 59, 30));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).toContain('21:59');

    vi.setSystemTime(new Date(2026, 10, 28, 22, 0, 5));
    act(() => {
      vi.advanceTimersByTime(35_000);
    });
    expect(screen.getByRole('timer').textContent).toContain('22:00');
  });

  it('tem rótulo acessível', () => {
    render(<Clock />);
    expect(screen.getByLabelText('Hora atual')).toBeTruthy();
  });
});
