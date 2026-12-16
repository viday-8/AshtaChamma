import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import {
  LAYOUT_CHOICES, MAX_ALL, MAX_SCALE, MIN_ALL, MIN_SCALE, activePrefs, currentDevice, elementAt, groupOf, isCustomised, layoutCss, loadChoice, loadLayout,
  moveBy, presetPrefs, resetItems, saveChoice, saveLayout, scaleBy, setAll, setScale, ungroup, withGroup,
  type DeviceClass, type LayoutChoice, type LayoutPrefs,
} from './layoutPrefs';

/** Applies this device's saved layout to the game. Drawn all the time while a game is on screen. */
export function LayoutStyle() {
  const [css] = useState(() => layoutCss(activePrefs(currentDevice())));
  return css ? <style data-layout-style>{css}</style> : null;
}

const DEVICE_LABEL: Record<DeviceClass, string> = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };

/**
 * Customize layout: drag any control or card to where it suits you, pinch-free resize with the buttons,
 * select several (or group them) and move them together. Saved separately for each kind of device.
 */
export function LayoutEditor({ onDone }: { onDone: () => void }) {
  const device = useRef<DeviceClass>(currentDevice()).current;
  const [choice, setChoice] = useState<LayoutChoice>(() => loadChoice(device));
  const [prefs, setPrefs] = useState<LayoutPrefs>(() => activePrefs(device));
  const [selected, setSelected] = useState<string[]>([]);
  const [multi, setMulti] = useState(false);
  const [barTop, setBarTop] = useState(false);
  const live = useRef({ prefs, selected, multi });
  live.current = { prefs, selected, multi };

  useEffect(() => {
    document.body.classList.add('layout-editing');
    return () => document.body.classList.remove('layout-editing');
  }, []);

  /** Any change makes the layout the player's own (a ready-made one is copied, then changed). */
  const commit = (next: LayoutPrefs) => {
    saveLayout(device, next);
    saveChoice(device, 'custom');
    setChoice('custom');
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    let drag: { id: string; x: number; y: number; sx: number; sy: number; moved: boolean } | null = null;
    const inBar = (e: Event) => (e.target as Element | null)?.closest?.('.layout-toolbar') !== null;

    const down = (e: PointerEvent) => {
      if (inBar(e)) return;
      const id = elementAt(e.target as Element);
      // Everything else on the page is frozen while editing.
      e.preventDefault();
      e.stopPropagation();
      if (!id) {
        if (!live.current.multi) setSelected([]);
        return;
      }
      drag = { id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
      if (!live.current.multi && !live.current.selected.includes(id)) setSelected(withGroup(live.current.prefs, id));
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        if (live.current.multi && !live.current.selected.includes(drag.id)) {
          const add = withGroup(live.current.prefs, drag.id);
          live.current.selected = [...new Set([...live.current.selected, ...add])];
          setSelected(live.current.selected);
        }
      }
      const dx = ((e.clientX - drag.x) / window.innerWidth) * 100;
      const dy = ((e.clientY - drag.y) / window.innerHeight) * 100;
      drag.x = e.clientX;
      drag.y = e.clientY;
      const ids = live.current.selected;
      if (ids.length) setPrefs((p) => moveBy(p, ids, dx, dy));
      e.preventDefault();
    };
    const up = () => {
      if (!drag) return;
      const { id, moved } = drag;
      drag = null;
      if (!moved && live.current.multi) {
        const group = withGroup(live.current.prefs, id);
        setSelected((cur) => (cur.includes(id) ? cur.filter((x) => !group.includes(x)) : [...new Set([...cur, ...group])]));
      }
      if (moved) commitRef.current(live.current.prefs);
    };
    const swallow = (e: Event) => {
      if (inBar(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('click', swallow, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('keydown', esc);
    };
  }, [device, onDone]);

  const change = (next: LayoutPrefs) => {
    setPrefs(next);
    commit(next);
  };
  const pick = (next: LayoutChoice) => {
    setSelected([]);
    setChoice(next);
    saveChoice(device, next);
    if (next === 'custom') {
      const own = loadLayout(device);
      const start = isCustomised(own) ? own : prefs;
      saveLayout(device, start);
      setPrefs(start);
    } else {
      setPrefs(presetPrefs(next, device));
    }
  };
  const firstScale = prefs.items[selected[0]]?.scale ?? 1;
  const some = selected.length > 0;
  const inGroup = selected.some((id) => prefs.groups.some((g) => g.members.includes(id)));

  return (
    <>
      <style data-layout-style>{layoutCss(prefs, { selected })}</style>
      <div className={`layout-toolbar${barTop ? ' is-top' : ''}`} role="toolbar" aria-label={t('Customize layout')}>
        <p className="layout-hint">
          <strong>{t('Customize layout')}</strong> · {t(DEVICE_LABEL[device])}
          <br />
          {some ? t('{n} selected. Drag to move.', { n: selected.length }) : t('Drag anything to move it. Tap to select.')}
        </p>
        <div className="layout-row">
          <label>
            {t('Layout')}{' '}
            <select value={choice} onChange={(e) => pick(e.target.value as LayoutChoice)}>
              {LAYOUT_CHOICES.map((c) => (
                <option key={c.id} value={c.id}>{t(c.label)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Whole layout size')}
            <input type="range" min={MIN_ALL} max={MAX_ALL} step={0.05} value={prefs.all ?? 1} aria-label={t('Whole layout size')} onChange={(e) => change(setAll(prefs, Number(e.target.value)))} />
          </label>
          <label>
            {t('Selected size')}
            <input type="range" min={MIN_SCALE} max={MAX_SCALE} step={0.05} disabled={!some} value={firstScale} aria-label={t('Selected size')} onChange={(e) => change(setScale(prefs, selected, Number(e.target.value)))} />
          </label>
        </div>
        <div className="layout-buttons">
          <button type="button" aria-pressed={multi} className={multi ? 'is-on' : ''} onClick={() => setMulti((m) => !m)}>{t('Select several')}</button>
          <button type="button" disabled={selected.length < 2} onClick={() => change(groupOf(prefs, selected, `g${Date.now()}`))}>{t('Group')}</button>
          <button type="button" disabled={!inGroup} onClick={() => change(ungroup(prefs, selected))}>{t('Ungroup')}</button>
          <button type="button" disabled={!some} aria-label={t('Smaller')} onClick={() => change(scaleBy(prefs, selected, 0.9))}>A−</button>
          <button type="button" disabled={!some} aria-label={t('Bigger')} onClick={() => change(scaleBy(prefs, selected, 1.1))}>A+</button>
          <button type="button" disabled={!some} onClick={() => change(resetItems(prefs, selected))}>{t('Reset selected')}</button>
          <button type="button" disabled={!isCustomised(prefs)} onClick={() => { setSelected([]); change({ items: {}, groups: [] }); }}>{t('Reset all')}</button>
          <button type="button" aria-label={t('Move this bar')} onClick={() => setBarTop((b) => !b)}>⇅</button>
          <button type="button" className="btn-primary" onClick={onDone}>{t('Done')}</button>
        </div>
      </div>
    </>
  );
}
