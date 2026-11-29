import { useEffect, useState } from 'react';

const formatTime = (date: Date) =>
  date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const formatDate = (date: Date) =>
  date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/**
 * Hora, minuto, segundo e data — sempre à vista.
 * Atualiza a cada segundo, alinhado ao relógio do aparelho.
 */
export default function Clock({ className = 'clock' }: { className?: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = new Date();
      setNow(current);
      // acorda no começo do próximo segundo
      timer = setTimeout(tick, 1000 - current.getMilliseconds() + 10);
    };
    timer = setTimeout(tick, 1000 - new Date().getMilliseconds() + 10);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span className={className} aria-label="Data e hora atual" role="timer">
      <span aria-hidden="true">🕐</span>{' '}
      <span className="clock-time">{formatTime(now)}</span>
      <span className="clock-date">{formatDate(now)}</span>
    </span>
  );
}
