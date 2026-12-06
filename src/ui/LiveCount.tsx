import { t } from '../i18n';
/** A live number: "5 players in play now". Shows a quiet note when the server cannot be reached. */
export function LiveCount({ count, text }: { count: number | null | undefined; text: (n: number) => string }) {
  return (
    <p className="live-count" role="status" aria-live="polite">
      <span className="live-dot" aria-hidden="true" />
      {count === null || count === undefined ? t('Live count unavailable') : text(count)}
    </p>
  );
}

export const peopleNow = (noun: string) => (n: number) => `${n} ${n === 1 ? 'person' : 'people'} ${noun} now`;
