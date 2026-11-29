import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import Clock from './Clock';

describe('Clock (data e hora sempre à vista)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mostra hora, minuto e segundo', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 14, 7, 9));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).toContain('14:07:09');
  });

  it('mostra a data com dia e mês', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 14, 7, 9));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).toContain('28/11');
  });

  it('conta os segundos sozinho', () => {
    vi.setSystemTime(new Date(2026, 10, 28, 21, 59, 58));
    render(<Clock />);
    expect(screen.getByRole('timer').textContent).toContain('21:59:58');

    vi.setSystemTime(new Date(2026, 10, 28, 22, 0, 2));
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    // o relógio anda junto com o tempo (segundos avançam sozinhos)
    expect(screen.getByRole('timer').textContent).toContain('22:00:');
  });

  it('tem rótulo acessível', () => {
    render(<Clock />);
    expect(screen.getByLabelText('Data e hora atual')).toBeTruthy();
  });
});
