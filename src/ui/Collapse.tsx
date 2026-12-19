import { useId, useState } from 'react';
import { Ico, type IcoName } from './Ico';

/**
 * A section that opens and closes when its heading is clicked or touched. The content stays in the page while
 * closed (only hidden, so it cannot be tabbed into), which keeps typed text and makes the open/close smooth.
 * By convention the first section on a screen is open and the rest are closed.
 */
export function Collapse({
  title,
  icon,
  note,
  defaultOpen = false,
  className = '',
  level = 2,
  children,
}: {
  title: React.ReactNode;
  icon?: IcoName;
  /** Small text after the title (a count, for example). */
  note?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  level?: 2 | 3;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const Head = level === 3 ? 'h3' : 'h2';
  return (
    <section className={`collapse${open ? ' is-open' : ''} ${className}`.trim()}>
      <Head className="collapse-head">
        <button type="button" className="collapse-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {icon && <Ico name={icon} size={18} />}
          <span className="collapse-title">{title}</span>
          {note != null && <small className="collapse-note muted">{note}</small>}
          <span className="collapse-chev"><Ico name="chevronDown" size={18} /></span>
        </button>
      </Head>
      <div id={id} className="collapse-body" role="region">
        <div className="collapse-inner">{children}</div>
      </div>
    </section>
  );
}
