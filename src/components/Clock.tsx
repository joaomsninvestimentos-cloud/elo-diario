import { useEffect, useState } from 'react';

const format = (date: Date) =>
  date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * Hora atual, discreta, sempre à vista.
 * Atualiza a cada 15 segundos e no instante da virada do minuto,
 * para não piscar (segundos) nem gastar bateria.
 */
export default function Clock({ className = 'clock' }: { className?: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = new Date();
      setNow(current);
      // acorda exatamente no começo do próximo minuto
      const delay = 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds());
      timer = setTimeout(tick, delay + 20);
    };
    const start = new Date();
    timer = setTimeout(tick, 60_000 - (start.getSeconds() * 1000 + start.getMilliseconds()) + 20);
    return () => clearTimeout(timer);
  }, []);

  return (
    <span className={className} aria-label="Hora atual" role="timer">
      <span aria-hidden="true">🕐</span> {format(now)}
    </span>
  );
}
