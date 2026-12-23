import { useEffect, useState } from 'react';

/** A number that rolls up like a counter: every digit is a strip of 0 to 9 that slides into place. */
export function Odometer({ value }: { value: number }) {
  const text = Math.max(0, Math.floor(value)).toLocaleString('en-US');
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setRolled(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  const chars = [...text];
  return (
    <span className="odometer" role="text" aria-label={text}>
      {chars.map((ch, i) => {
        if (!/\d/.test(ch)) return <span key={i} className="odo-sep" aria-hidden="true">{ch}</span>;
        const d = Number(ch);
        // Digits further right roll more turns, like a real counter.
        const from = chars.length - i;
        return (
          <span key={i} className="odo-digit" aria-hidden="true">
            <span
              className="odo-strip"
              style={{ transform: `translateY(${rolled ? -d * 1.25 : 0}em)`, transitionDuration: `${0.9 + (chars.length - from) * 0.12 + d * 0.06}s` }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <i key={n}>{n}</i>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}
