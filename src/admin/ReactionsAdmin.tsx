import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { adminFetch, useAdminSession } from './session';
import { customClipUrl, gifSrc, setCatalog } from '../catalog/catalogStore';
import { playClip } from '../ui/sound';
import { SpeakerIcon } from '../ui/Reactions';
import { gainFor } from '../audio/loudness';
import { clipFade, clipUrl } from '../audio/clips';
import { CATALOG_LIMITS, type CatalogItem, type CatalogKind } from '../net/catalogTypes';
import { t } from '../i18n';
import { Ico } from '../ui/Ico';
import { Collapse } from '../ui/Collapse';

/** The longest clip that may be uploaded (a reaction should be a moment, not a song). */
const MAX_CLIP_SECONDS = CATALOG_LIMITS.maxClipSeconds;

type Answer = { ok: true; data: { items: CatalogItem[]; item?: CatalogItem | null } } | { ok: false; error: string };
interface ClipEditSettings {
  duration: number;
  trimStart: number;
  trimEnd: number;
  fadeInMs: number;
  fadeOutMs: number;
  volume: number;
}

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
          <Ico name="back" size={18} />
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
        defaultOpen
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
        onSaveClip={(item, settings) => send({ op: 'updateClip', id: item.id, settings })}
        onSaveGif={(item, url) => send({ op: 'setGif', id: item.id, url })}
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
  defaultOpen,
}: {
  defaultOpen?: boolean;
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
    <Collapse className="adm-card is-wide" title={title} note={`${items.filter((i) => i.enabled).length}/${items.length} ${t('shown')}`} defaultOpen={defaultOpen}>
      <form
        className="adm-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim() || busy) return;
          void onAdd(value).then((ok) => ok && setValue(''));
        }}
      >
        <input className="online-name-input" aria-label={placeholder} placeholder={placeholder} value={value} maxLength={maxLength ?? 24} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="btn-primary icon-only" aria-label={t('Add')} title={t('Add')} disabled={busy || !value.trim() || items.length >= limit}>
          <Ico name="plus" size={18} />
        </button>
      </form>
      <ul className={`adm-catalog kind-${kind}`}>
        {items.filter((i) => i.enabled).map((item) => (
          <ItemRow key={`${item.kind}:${item.id}`} item={item} busy={busy} onToggle={onToggle} onDelete={onDelete}>
            {render(item)}
          </ItemRow>
        ))}
      </ul>
      <HiddenList items={items.filter((i) => !i.enabled)} kind={kind}>
        {(item) => (
          <ItemRow key={`${item.kind}:${item.id}`} item={item} busy={busy} onToggle={onToggle} onDelete={onDelete}>
            {render(item)}
          </ItemRow>
        )}
      </HiddenList>
    </Collapse>
  );
}

/** The items taken out of the list. Show one again to put it back (and edit it); delete it to remove it for good. */
function HiddenList({ items, kind, children }: { items: CatalogItem[]; kind: CatalogKind; children: (item: CatalogItem) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="adm-hidden">
      <button type="button" className="adm-hidden-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Ico name="eyeOff" size={16} /> {t('Hidden')} ({items.length})
      </button>
      {open && <ul className={`adm-catalog kind-${kind} adm-hidden-list`}>{items.map((item) => children(item))}</ul>}
    </div>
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
      </span>
      <span className="adm-catalog-actions">
        {extra}
        <button type="button" className="icon-only" aria-label={item.enabled ? t('Hide {name}', { name: item.text }) : t('Show {name} again', { name: item.text })} disabled={busy} onClick={() => void onToggle(item)} title={item.enabled ? t('Hide: move it to the Hidden list') : t('Show again: put it back in the list')}>
          <Ico name={item.enabled ? 'eyeOff' : 'eye'} />
        </button>
        <button
          type="button"
          className="is-danger icon-only"
          disabled={busy}
          title={t('Delete')}
          aria-label={t('Delete {name}', { name: item.text })}
          onClick={() => {
            if (window.confirm(t('Delete "{name}" for good?', { name: item.text }))) void onDelete(item);
          }}
        >
          <Ico name="trash" />
        </button>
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
  onSaveClip,
  onSaveGif,
  onError,
}: {
  items: CatalogItem[];
  busy: boolean;
  onToggle: (item: CatalogItem) => Promise<boolean>;
  onDelete: (item: CatalogItem) => Promise<boolean>;
  onUploaded: (items: CatalogItem[], label: string) => void;
  onSaveClip: (item: CatalogItem, settings: ClipEditSettings) => Promise<boolean>;
  onSaveGif: (item: CatalogItem, url: string) => Promise<boolean>;
  onError: (message: string | null) => void;
}) {
  const [label, setLabel] = useState('');
  const [working, setWorking] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [gifId, setGifId] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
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
        body: { label: name, mime: chosen.type || 'audio/mpeg', data: toBase64(new Uint8Array(buffer)), gain, duration: seconds },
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
    <Collapse className="adm-card is-wide" title={t('Voice clips')} note={`${items.filter((i) => i.enabled).length}/${items.length} ${t('shown')}`}>
      <p className="muted small">{t('Upload an audio clip (mp3, m4a, wav or ogg, up to {s} seconds). Edit any clip to trim it, set fade-in and fade-out, and adjust its volume.', { s: MAX_CLIP_SECONDS })}</p>
      <div className="adm-add">
        <input className="online-name-input" aria-label={t('Name of the new clip')} placeholder={t('Name of the new clip')} value={label} maxLength={CATALOG_LIMITS.labelMax} onChange={(e) => setLabel(e.target.value)} />
        <label className={`btn-primary icon-only adm-file${working || busy ? ' is-disabled' : ''}`} title={working ? t('Uploading…') : t('Choose audio file')}>
          <Ico name="upload" size={18} />
          <span className="sr-only">{working ? t('Uploading…') : t('Choose audio file')}</span>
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
        {items.filter((i) => i.enabled).map((item) => (
          <Fragment key={item.id}>
            <ItemRow
              item={item}
              busy={busy}
              onToggle={onToggle}
              onDelete={onDelete}
              extra={
                <>
                  <button type="button" className={`icon-only adm-gif-btn${item.gif ? ' has-gif' : ''}`} aria-expanded={gifId === item.id} aria-label={t('GIF for {name}', { name: item.text })} title={item.gif ? t('Change or remove the GIF') : t('Add a GIF')} onClick={() => setGifId(gifId === item.id ? null : item.id)}>GIF</button>
                  <button type="button" className="adm-play" aria-label={t('Play {name}', { name: item.text })} title={t('Play')} onClick={() => playClip(item.id, 0, undefined, 'now')}>
                    <SpeakerIcon size={16} />
                  </button>
                  <button type="button" className="icon-only" disabled={busy || working} aria-expanded={editingId === item.id} aria-label={editingId === item.id ? t('Close editor') : t('Edit audio')} title={editingId === item.id ? t('Close editor') : t('Edit audio')} onClick={() => { setSavedNote(null); setEditingId((current) => current === item.id ? null : item.id); }}><Ico name={editingId === item.id ? 'x' : 'pencil'} /></button>
                </>
              }
            >
              <span>{item.text}</span>
            </ItemRow>
            {gifId === item.id && (
              <li className="adm-clip-editor-row">
                <GifEditor item={item} busy={busy || working} onSave={(url) => onSaveGif(item, url)} />
              </li>
            )}
            {editingId === item.id && (
              <li className="adm-clip-editor-row">
                <ClipEditor
                  item={item}
                  busy={busy || working}
                  onSave={async (settings) => {
                    setSavedNote(null);
                    const ok = await onSaveClip(item, settings);
                    if (ok) setSavedNote(t('Audio edits saved.'));
                    return ok;
                  }}
                  savedNote={savedNote}
                  onError={onError}
                />
              </li>
            )}
          </Fragment>
        ))}
      </ul>
      <HiddenList items={items.filter((i) => !i.enabled)} kind="voice">
        {(item) => (
          <ItemRow key={item.id} item={item} busy={busy} onToggle={onToggle} onDelete={onDelete}>
            <span>{item.text}</span>
          </ItemRow>
        )}
      </HiddenList>
    </Collapse>
  );
}

/**
 * A GIF for one voice clip. Paste a link (a Tenor, Giphy or Imgur page link, or a picture link): the server downloads the
 * picture once, keeps it, and the preview shows the kept copy. Pasting adds it at once. An empty link removes the GIF.
 */
function GifEditor({ item, busy, onSave }: { item: CatalogItem; busy: boolean; onSave: (url: string) => Promise<boolean> }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [item.gif]);
  const add = (link: string) => {
    const text = link.trim();
    setNote(null);
    setLoading(true);
    void onSave(text).then((ok) => {
      setLoading(false);
      if (ok) { setUrl(''); setNote(text ? t('GIF added.') : t('GIF removed.')); }
      else setNote(t('This GIF could not be added. The reason is shown above.'));
    });
  };
  return (
    <form className="adm-gif-editor" onSubmit={(e) => { e.preventDefault(); if (url.trim() && !loading) add(url); }}>
      <label className="adm-gif-field">
        <span>{t('GIF link (Tenor, Giphy or a picture link)')}</span>
        <input
          className="online-name-input"
          inputMode="url"
          placeholder="https://tenor.com/…"
          value={url}
          maxLength={600}
          disabled={loading}
          onChange={(e) => { setUrl(e.target.value); setNote(null); }}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text').trim();
            if (/^https:\/\//i.test(text) && !loading) { e.preventDefault(); setUrl(text); add(text); }
          }}
        />
      </label>
      <button type="submit" className="btn-primary" disabled={busy || loading || !url.trim()}>{loading ? t('Downloading…') : t('Add GIF')}</button>
      {item.gif && <button type="button" className="btn-small is-quiet" disabled={busy || loading} onClick={() => add('')}>{t('Remove GIF')}</button>}
      {loading && <small className="muted" role="status">{t('Downloading the GIF…')}</small>}
      {item.gif && !broken && <img className="adm-gif-preview" src={gifSrc(item.gif)} alt={t('GIF preview')} onError={() => setBroken(true)} />}
      {item.gif && broken && <small className="adm-error">{t('The saved GIF could not be shown.')}</small>}
      {note && <small className="muted" role="status">{note}</small>}
    </form>
  );
}

function ClipEditor({
  item,
  busy,
  onSave,
  savedNote,
  onError,
}: {
  item: CatalogItem;
  busy: boolean;
  onSave: (settings: ClipEditSettings) => Promise<boolean>;
  savedNote: string | null;
  onError: (message: string | null) => void;
}) {
  const [duration, setDuration] = useState(item.duration ?? 0);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [trimStart, setTrimStart] = useState(item.trimStart ?? 0);
  const [trimEnd, setTrimEnd] = useState(item.trimEnd ?? item.duration ?? 0);
  const [fadeInMs, setFadeInMs] = useState(item.fadeInMs ?? clipFade(item.id).in);
  const [fadeOutMs, setFadeOutMs] = useState(item.fadeOutMs ?? clipFade(item.id).out);
  const [volume, setVolume] = useState(item.volume ?? 1);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ handle: 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out'; pointerId: number } | null>(null);

  useEffect(() => {
    let active = true;
    const src = item.builtin ? (clipUrl(item.id) ?? '') : customClipUrl(item.id);
    if (!src) {
      onError(t('That audio file could not be loaded.'));
      return;
    }
    const audio = new Audio();
    const onMetadata = () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      setDuration(audio.duration);
      if (item.trimEnd === undefined) setTrimEnd(audio.duration);
    };
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', onMetadata);
    audio.src = src;

    const loadPeaks = async () => {
      const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const context = new Ctor();
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error('Audio could not be loaded.');
        const decoded = await context.decodeAudioData(await response.arrayBuffer());
        if (!active) return;
        setDuration(decoded.duration);
        if (item.trimEnd === undefined) setTrimEnd(decoded.duration);
        const count = 220;
        const peaks = Array.from({ length: count }, (_, n) => {
          const from = Math.floor((n * decoded.length) / count);
          const to = Math.max(from + 1, Math.floor(((n + 1) * decoded.length) / count));
          let peak = 0;
          const stride = Math.max(1, Math.floor((to - from) / 32));
          for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
            const samples = decoded.getChannelData(channel);
            for (let i = from; i < to; i += stride) peak = Math.max(peak, Math.abs(samples[i]));
          }
          return Math.max(0.035, Math.min(1, peak));
        });
        setWaveform(peaks);
      } catch {
        if (active) onError(t('The waveform could not be loaded.'));
      } finally {
        void context.close();
      }
    };
    void loadPeaks();
    return () => {
      active = false;
      audio.removeEventListener('loadedmetadata', onMetadata);
      audio.pause();
      audio.removeAttribute('src');
    };
  }, [item.builtin, item.id, item.trimEnd, onError]);

  const segmentSeconds = Math.max(0, trimEnd - trimStart);
  const maxFadeMs = Math.min(5000, Math.max(0, segmentSeconds * 1000 - 50));
  useEffect(() => {
    setFadeInMs((value) => Math.min(value, Math.max(0, maxFadeMs - fadeOutMs)));
    setFadeOutMs((value) => Math.min(value, Math.max(0, maxFadeMs - fadeInMs)));
  }, [maxFadeMs, fadeInMs, fadeOutMs]);

  const secondsAt = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !duration) return 0;
    return Math.max(0, Math.min(duration, ((clientX - rect.left) / rect.width) * duration));
  };
  const changeHandle = (handle: 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out', seconds: number) => {
    const time = Math.max(0, Math.min(duration, seconds));
    if (handle === 'trim-start') {
      const next = Math.min(time, trimEnd - 0.05);
      setTrimStart(next);
      const cap = Math.min(5000, Math.max(0, (trimEnd - next) * 1000 - 50));
      setFadeInMs((value) => Math.min(value, Math.max(0, cap - fadeOutMs)));
    } else if (handle === 'trim-end') {
      const next = Math.max(time, trimStart + 0.05);
      setTrimEnd(next);
      const cap = Math.min(5000, Math.max(0, (next - trimStart) * 1000 - 50));
      setFadeOutMs((value) => Math.min(value, Math.max(0, cap - fadeInMs)));
    } else if (handle === 'fade-in') {
      setFadeInMs(Math.min(5000, Math.max(0, Math.min((time - trimStart) * 1000, segmentSeconds * 1000 - fadeOutMs - 50))));
    } else {
      setFadeOutMs(Math.min(5000, Math.max(0, Math.min((trimEnd - time) * 1000, segmentSeconds * 1000 - fadeInMs - 50))));
    }
  };
  const handleDown = (handle: 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out', event: React.PointerEvent<SVGGElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { handle, pointerId: event.pointerId };
  };
  const timelineMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    changeHandle(dragRef.current.handle, secondsAt(event.clientX));
  };
  const timelineUp = (event: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };
  const handleKey = (handle: 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out', event: React.KeyboardEvent<SVGGElement>) => {
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const position = handle === 'trim-start' ? trimStart : handle === 'trim-end' ? trimEnd : handle === 'fade-in' ? trimStart + fadeInMs / 1000 : trimEnd - fadeOutMs / 1000;
    changeHandle(handle, position + direction * (event.shiftKey ? 0.25 : 0.05));
  };

  const x = (seconds: number) => duration ? (seconds / duration) * 1000 : 0;
  const leftX = x(trimStart);
  const rightX = x(trimEnd);
  const fadeInX = x(trimStart + fadeInMs / 1000);
  const fadeOutX = x(trimEnd - fadeOutMs / 1000);
  const gripGap = Math.min(26, Math.max(0, (rightX - leftX) / 4));
  const fadeInHandleX = Math.max(leftX + gripGap, Math.min(fadeInX, rightX - gripGap));
  const fadeOutHandleX = Math.max(leftX + gripGap, Math.min(fadeOutX, rightX - gripGap));
  const settings = { duration, trimStart, trimEnd, fadeInMs, fadeOutMs, volume };
  const playbackEdits = { ...settings, onPlayhead: setPlayhead };

  return (
    <div className="adm-clip-editor" role="group" aria-label={t('Edit audio for {name}', { name: item.text })}>
      {duration <= 0 ? (
        <p className="muted small">{t('Loading audio duration…')}</p>
      ) : (
        <>
          <div className="adm-wave-toolbar">
            <div className="adm-wave-legend">
              <span><i className="is-trim" />{t('Trim')}</span>
              <span><i className="is-fade" />{t('Fade')}</span>
            </div>
            <span className="muted small">{playhead === null ? `${duration.toFixed(2)}s` : `${playhead.toFixed(2)}s / ${duration.toFixed(2)}s`}</span>
          </div>
          <p className="muted small adm-wave-instructions">{t('Drag the gold edges to trim and the blue handles to set fades.')}</p>
          <div className="adm-wave-timeline">
            <svg
              ref={svgRef}
              className="adm-wave-svg"
              viewBox="0 0 1000 150"
              role="group"
              aria-label={t('Audio waveform editor')}
              onPointerMove={timelineMove}
              onPointerUp={timelineUp}
              onPointerCancel={timelineUp}
            >
              <defs>
                <linearGradient id="fadeInFill" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor="#57c4ee" stopOpacity="0.02" /><stop offset="100%" stopColor="#57c4ee" stopOpacity="0.4" /></linearGradient>
                <linearGradient id="fadeOutFill" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor="#57c4ee" stopOpacity="0.4" /><stop offset="100%" stopColor="#57c4ee" stopOpacity="0.02" /></linearGradient>
              </defs>
              <rect x="0" y="0" width="1000" height="120" rx="8" className="adm-wave-bg" />
              <rect x={leftX} y="0" width={Math.max(0, rightX - leftX)} height="120" className="adm-wave-selected" />
              {waveform.map((peak, index) => {
                const barX = (index / waveform.length) * 1000 + 1;
                const barWidth = Math.max(1, 1000 / waveform.length - 2);
                const height = 5 + peak * 84;
                return <rect key={index} x={barX} y={(96 - height) / 2 + 12} width={barWidth} height={height} rx="1" className="adm-wave-bar" />;
              })}
              <rect x="0" y="0" width={leftX} height="120" className="adm-wave-muted" />
              <rect x={rightX} y="0" width={Math.max(0, 1000 - rightX)} height="120" className="adm-wave-muted" />
              <rect x={leftX} y="0" width={Math.max(0, fadeInX - leftX)} height="120" fill="url(#fadeInFill)" />
              <rect x={fadeOutX} y="0" width={Math.max(0, rightX - fadeOutX)} height="120" fill="url(#fadeOutFill)" />
              {playhead !== null && <g className="adm-wave-playhead"><line x1={x(playhead)} y1="4" x2={x(playhead)} y2="110" /><circle cx={x(playhead)} cy="5" r="4" /></g>}
              <line x1="0" y1="110" x2="1000" y2="110" className="adm-wave-axis" />
              {Array.from({ length: 5 }, (_, index) => {
                const sec = (duration * index) / 4;
                return <g key={index}><line x1={index * 250} y1="112" x2={index * 250} y2="118" className="adm-wave-tick" /><text x={index * 250} y="139" textAnchor={index === 0 ? 'start' : index === 4 ? 'end' : 'middle'} className="adm-wave-time">{sec.toFixed(1)}s</text></g>;
              })}
              <g className="adm-wave-handle is-trim" role="slider" aria-label={t('Trim start')} aria-valuemin={0} aria-valuemax={Math.max(0, trimEnd - 0.05)} aria-valuenow={trimStart} tabIndex={0} onKeyDown={(event) => handleKey('trim-start', event)} onPointerDown={(event) => handleDown('trim-start', event)}>
                <rect x={leftX - 9} y="0" width="18" height="120" /><line x1={leftX} y1="0" x2={leftX} y2="120" /><path d={`M${leftX - 7} 0h14v15l-7 7-7-7z`} />
              </g>
              <g className="adm-wave-handle is-trim" role="slider" aria-label={t('Trim end')} aria-valuemin={Math.min(duration, trimStart + 0.05)} aria-valuemax={duration} aria-valuenow={trimEnd} tabIndex={0} onKeyDown={(event) => handleKey('trim-end', event)} onPointerDown={(event) => handleDown('trim-end', event)}>
                <rect x={rightX - 9} y="0" width="18" height="120" /><line x1={rightX} y1="0" x2={rightX} y2="120" /><path d={`M${rightX - 7} 0h14v15l-7 7-7-7z`} />
              </g>
              <g className="adm-wave-handle is-fade" role="slider" aria-label={t('Fade in')} aria-valuemin={trimStart} aria-valuemax={Math.max(trimStart, trimEnd - fadeOutMs / 1000)} aria-valuenow={trimStart + fadeInMs / 1000} tabIndex={0} onKeyDown={(event) => handleKey('fade-in', event)} onPointerDown={(event) => handleDown('fade-in', event)}>
                {fadeInHandleX !== fadeInX && <line x1={fadeInHandleX} y1="30" x2={fadeInX} y2="43" />}
                <circle cx={fadeInHandleX} cy="18" r="12" /><text x={fadeInHandleX} y="22" textAnchor="middle">↗</text>
              </g>
              <g className="adm-wave-handle is-fade" role="slider" aria-label={t('Fade out')} aria-valuemin={Math.min(trimEnd, trimStart + fadeInMs / 1000)} aria-valuemax={trimEnd} aria-valuenow={trimEnd - fadeOutMs / 1000} tabIndex={0} onKeyDown={(event) => handleKey('fade-out', event)} onPointerDown={(event) => handleDown('fade-out', event)}>
                {fadeOutHandleX !== fadeOutX && <line x1={fadeOutHandleX} y1="30" x2={fadeOutX} y2="43" />}
                <circle cx={fadeOutHandleX} cy="18" r="12" /><text x={fadeOutHandleX} y="22" textAnchor="middle">↘</text>
              </g>
            </svg>
          </div>
          <div className="adm-wave-values">
            <span>{t('Trim')} <b>{trimStart.toFixed(2)}s – {trimEnd.toFixed(2)}s</b></span>
            <span>{t('Fade in')} <b>{(fadeInMs / 1000).toFixed(2)}s</b></span>
            <span>{t('Fade out')} <b>{(fadeOutMs / 1000).toFixed(2)}s</b></span>
          </div>
          <label className="adm-clip-control">
            <span>{t('Volume')} <output>{Math.round(volume * 100)}%</output></span>
            <input type="range" min="0" max="2" step="0.05" value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
          </label>
          <div className="adm-clip-editor-actions">
            <button type="button" className="icon-only" aria-label={t('Preview')} title={t('Preview')} disabled={busy || segmentSeconds <= 0} onClick={() => playClip(item.id, 0, playbackEdits, 'now')}><Ico name="play" /></button>
            <button type="button" className="btn-primary icon-only" aria-label={t('Save edits')} title={t('Save edits')} disabled={busy || segmentSeconds <= 0} onClick={() => { onError(null); void onSave(settings); }}><Ico name="check" size={18} /></button>
          </div>
          {savedNote && <p role="status" className="profile-saved">{savedNote}</p>}
        </>
      )}
    </div>
  );
}
