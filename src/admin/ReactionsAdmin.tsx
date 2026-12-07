import { useCallback, useEffect, useRef, useState } from 'react';
import { adminFetch, useAdminSession } from './session';
import { setCatalog } from '../catalog/catalogStore';
import { playClip } from '../ui/sound';
import { SpeakerIcon } from '../ui/Reactions';
import { gainFor } from '../audio/loudness';
import { CATALOG_LIMITS, type CatalogItem, type CatalogKind } from '../net/catalogTypes';
import { t } from '../i18n';

/** The longest clip that may be uploaded (a reaction should be a moment, not a song). */
const MAX_CLIP_SECONDS = 20;

type Answer = { ok: true; data: { items: CatalogItem[]; item?: CatalogItem | null } } | { ok: false; error: string };

/** Turns the bytes of a file into text for sending (in pieces, so a big file does not overflow the call stack). */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** Reads an audio file the way the browser will play it: how long it is, and how loud (so its volume can be set). */
async function inspectAudio(bytes: ArrayBuffer): Promise<{ seconds: number; gain: number }> {
  const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('This browser cannot read audio files.');
  const ctx = new Ctor();
  try {
    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const data = decoded.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / decoded.numberOfChannels;
    }
    return { seconds: decoded.duration, gain: gainFor(mono, decoded.sampleRate) };
  } finally {
    void ctx.close();
  }
}

/** The Reactions screen (opened from the account menu, for the admin): the emojis, quick phrases and voice clips players can send. */
export function ReactionsPage({ onBack }: { onBack: () => void }) {
  const admin = useAdminSession();
  // Signed out (or not the admin): back to the start.
  useEffect(() => {
    if (!admin) onBack();
  }, [admin, onBack]);
  return (
    <main className="adm" aria-labelledby="reactions-title">
      <header className="adm-head">
        <button type="button" className="online-back" onClick={onBack} aria-label={t('Back')}>
          ‹ {t('Back')}
        </button>
        <h1 id="reactions-title">{t('Reactions')}</h1>
      </header>
      {admin && <ReactionsAdmin />}
    </main>
  );
}

/** The lists themselves: emojis, quick phrases and voice clips. */
export function ReactionsAdmin() {
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = (answer: Answer): boolean => {
    if (!answer.ok) {
      setError(answer.error);
      return false;
    }
    setError(null);
    setItems(answer.data.items);
    setCatalog(answer.data.items);
    return true;
  };

  const load = useCallback(async () => {
    const res = await adminFetch<{ items: CatalogItem[] }>('/api/admin/catalog');
    if (res.ok) {
      setItems(res.data.items);
      setCatalog(res.data.items);
    } else setError(res.error);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    const ok = apply(await adminFetch<{ items: CatalogItem[] }>('/api/admin/catalog', { body }));
    setBusy(false);
    return ok;
  };

  if (items === null) return <p className="muted">{error ?? t('Loading…')}</p>;
  const list = (kind: CatalogKind) => items.filter((i) => i.kind === kind);

  return (
    <>
      <p className="muted small">{t('Players can send these in online games. Take an item out of the list to hide it (you can put it back), or delete one you added. Players who are signed in can star up to 5 of each kind as favourites.')}</p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      {note && <p role="status" className="profile-saved">{note}</p>}

      <ItemsCard
        title={t('Emojis')}
        kind="emoji"
        items={list('emoji')}
        busy={busy}
        limit={CATALOG_LIMITS.emojis}
        placeholder={t('Add an emoji, like 🔥')}
        onAdd={(value) => send({ op: 'addEmoji', emoji: value })}
        onToggle={(item) => send({ op: 'setEnabled', kind: item.kind, id: item.id, enabled: !item.enabled })}
        onDelete={(item) => send({ op: 'delete', kind: item.kind, id: item.id })}
        render={(item) => <span className="adm-emoji">{item.text}</span>}
      />

      <ItemsCard
        title={t('Quick phrases')}
        kind="phrase"
        items={list('phrase')}
        busy={busy}
        limit={CATALOG_LIMITS.phrases}
        placeholder={t('Add a phrase (2 to 40 characters)')}
        maxLength={CATALOG_LIMITS.phraseMax}
        onAdd={(value) => send({ op: 'addPhrase', text: value })}
        onToggle={(item) => send({ op: 'setEnabled', kind: item.kind, id: item.id, enabled: !item.enabled })}
        onDelete={(item) => send({ op: 'delete', kind: item.kind, id: item.id })}
        render={(item) => <span>{item.text}</span>}
      />

      <VoiceCard
        items={list('voice')}
        busy={busy}
        onToggle={(item) => send({ op: 'setEnabled', kind: item.kind, id: item.id, enabled: !item.enabled })}
        onDelete={(item) => send({ op: 'delete', kind: item.kind, id: item.id })}
        onUploaded={(items2, label) => {
          setItems(items2);
          setCatalog(items2);
          setError(null);
          setNote(t('"{name}" was added.', { name: label }));
        }}
        onError={setError}
      />
    </>
  );
}

function ItemsCard({
  title,
  kind,
  items,
  busy,
  limit,
  placeholder,
  maxLength,
  onAdd,
  onToggle,
  onDelete,
  render,
}: {
  title: string;
  kind: CatalogKind;
  items: CatalogItem[];
  busy: boolean;
  limit: number;
  placeholder: string;
  maxLength?: number;
  onAdd: (value: string) => Promise<boolean>;
  onToggle: (item: CatalogItem) => Promise<boolean>;
  onDelete: (item: CatalogItem) => Promise<boolean>;
  render: (item: CatalogItem) => React.ReactNode;
}) {
  const [value, setValue] = useState('');
  return (
    <section className="adm-card is-wide">
      <h2>
        {title} <small className="muted">{items.filter((i) => i.enabled).length}/{items.length} {t('shown')}</small>
      </h2>
      <form
        className="adm-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim() || busy) return;
          void onAdd(value).then((ok) => ok && setValue(''));
        }}
      >
        <input className="online-name-input" aria-label={placeholder} placeholder={placeholder} value={value} maxLength={maxLength ?? 24} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="btn-primary" disabled={busy || !value.trim() || items.length >= limit}>
          {t('Add')}
        </button>
      </form>
      <ul className={`adm-catalog kind-${kind}`}>
        {items.map((item) => (
          <ItemRow key={`${item.kind}:${item.id}`} item={item} busy={busy} onToggle={onToggle} onDelete={onDelete}>
            {render(item)}
          </ItemRow>
        ))}
      </ul>
    </section>
  );
}

function ItemRow({
  item,
  busy,
  onToggle,
  onDelete,
  children,
  extra,
}: {
  item: CatalogItem;
  busy: boolean;
  onToggle: (item: CatalogItem) => Promise<boolean>;
  onDelete: (item: CatalogItem) => Promise<boolean>;
  children: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <li className={`adm-catalog-item${item.enabled ? '' : ' is-off'}`}>
      <span className="adm-catalog-main">
        {children}
        <small className="muted">{item.builtin ? t('built in') : t('added by you')}</small>
      </span>
      <span className="adm-catalog-actions">
        {extra}
        <button type="button" aria-pressed={item.enabled} disabled={busy} onClick={() => void onToggle(item)} title={item.enabled ? t('Take out of the list') : t('Put back in the list')}>
          {item.enabled ? t('Shown') : t('Hidden')}
        </button>
        {!item.builtin && (
          <button
            type="button"
            className="is-danger"
            disabled={busy}
            aria-label={t('Delete {name}', { name: item.text })}
            onClick={() => {
              if (window.confirm(t('Delete "{name}" for good?', { name: item.text }))) void onDelete(item);
            }}
          >
            {t('Delete')}
          </button>
        )}
      </span>
    </li>
  );
}

function VoiceCard({
  items,
  busy,
  onToggle,
  onDelete,
  onUploaded,
  onError,
}: {
  items: CatalogItem[];
  busy: boolean;
  onToggle: (item: CatalogItem) => Promise<boolean>;
  onDelete: (item: CatalogItem) => Promise<boolean>;
  onUploaded: (items: CatalogItem[], label: string) => void;
  onError: (message: string | null) => void;
}) {
  const [label, setLabel] = useState('');
  const [working, setWorking] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const upload = async (chosen: File) => {
    onError(null);
    if (chosen.size > CATALOG_LIMITS.clipBytesMax) return onError(t('That clip is too big (at most {kb} KB). Use a shorter one.', { kb: Math.round(CATALOG_LIMITS.clipBytesMax / 1000) }));
    const name = label.trim() || chosen.name.replace(/\.[^.]+$/, '').trim();
    if (name.length < 2) return onError(t('Give the clip a name first.'));
    setWorking(true);
    try {
      const buffer = await chosen.arrayBuffer();
      const { seconds, gain } = await inspectAudio(buffer);
      if (seconds > MAX_CLIP_SECONDS) return onError(t('That clip is {s} seconds long. Use one of at most {max}.', { s: Math.round(seconds), max: MAX_CLIP_SECONDS }));
      const res = await adminFetch<{ items: CatalogItem[]; item: CatalogItem }>('/api/admin/clips', {
        body: { label: name, mime: chosen.type || 'audio/mpeg', data: toBase64(new Uint8Array(buffer)), gain },
      });
      if (!res.ok) return onError(res.error);
      setLabel('');
      onUploaded(res.data.items, name);
    } catch (e) {
      onError(e instanceof Error ? e.message : t('That file could not be read as audio.'));
    } finally {
      setWorking(false);
      if (file.current) file.current.value = '';
    }
  };

  return (
    <section className="adm-card is-wide">
      <h2>
        {t('Voice clips')} <small className="muted">{items.filter((i) => i.enabled).length}/{items.length} {t('shown')}</small>
      </h2>
      <p className="muted small">{t('Upload an audio clip (mp3, m4a, wav or ogg, up to {s} seconds). Its volume is set automatically so it is as loud as the others. The clips that play on their own (kills, revenge, first to the centre) are not listed here.', { s: MAX_CLIP_SECONDS })}</p>
      <div className="adm-add">
        <input className="online-name-input" aria-label={t('Name of the new clip')} placeholder={t('Name of the new clip')} value={label} maxLength={CATALOG_LIMITS.labelMax} onChange={(e) => setLabel(e.target.value)} />
        <label className={`btn-primary adm-file${working || busy ? ' is-disabled' : ''}`}>
          {working ? t('Uploading…') : t('Choose audio file')}
          <input
            ref={file}
            type="file"
            accept="audio/*"
            disabled={working || busy}
            aria-label={t('Choose audio file')}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) void upload(chosen);
            }}
          />
        </label>
      </div>
      <ul className="adm-catalog kind-voice">
        {items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            busy={busy}
            onToggle={onToggle}
            onDelete={onDelete}
            extra={
              <button type="button" className="adm-play" aria-label={t('Play {name}', { name: item.text })} title={t('Play')} onClick={() => playClip(item.id)}>
                <SpeakerIcon size={16} />
              </button>
            }
          >
            <span>{item.text}</span>
          </ItemRow>
        ))}
      </ul>
    </section>
  );
}
