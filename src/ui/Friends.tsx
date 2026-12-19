import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCoins, coinText } from '../account/coins';
import {
  answerCoinAsk, answerFriend, askFriendForCoins, cancelCoinAsk, refreshFriends, removeFriend, requestFriend,
  searchPlayers, sendCoinsTo, useFriends, type Found, type Person,
} from '../account/friends';
import { SEND_MIN } from '../net/coins';
import { useOverlayRoot } from './overlayRoot';
import { CoinIcon } from './Coins';
import { Ico } from './Ico';
import { t } from '../i18n';

type Mode = { kind: 'send' | 'ask'; username: string } | null;

/** Find players by username, add friends, send coins to a friend, or ask a friend for coins. The admin only searches and sends, to any player. */
export function FriendsDialog({ onClose, admin = false }: { onClose: () => void; admin?: boolean }) {
  const root = useOverlayRoot();
  const v = useFriends();
  const { balance } = useCoins();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [amount, setAmount] = useState('50');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
  const key = useRef('');

  // Keep the lists fresh while the window is open (new requests from friends show up).
  useEffect(() => {
    if (admin) return;
    void refreshFriends();
    const timer = window.setInterval(() => void refreshFriends(), 15000);
    return () => window.clearInterval(timer);
  }, [admin]);

  // Search a moment after the last key.
  useEffect(() => {
    const text = q.trim().toLowerCase();
    if (text.length < 2) {
      setFound(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(async () => {
      const list = await searchPlayers(text);
      if (live) setFound(list);
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [q, v]);

  const run = async (job: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) => {
    if (busy) return;
    setBusy(true);
    const r = await job();
    setBusy(false);
    setNote(r.ok ? { text: done, good: true } : { text: t(r.error), good: false });
    return r.ok;
  };

  const n = Math.floor(Number(amount));
  const amountOk = Number.isFinite(n) && n >= SEND_MIN;
  const confirm = async () => {
    if (!mode || !amountOk) return;
    const who = mode.username;
    const ok = await run(
      () => (mode.kind === 'send' ? sendCoinsTo(who, n, key.current) : askFriendForCoins(who, n)),
      mode.kind === 'send' ? t('Sent {n} coins to {who}.', { n, who }) : t('Asked {who} for {n} coins.', { n, who }),
    );
    if (ok) setMode(null);
  };
  const open = (kind: 'send' | 'ask', username: string) => {
    key.current = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setMode({ kind, username });
    setNote(null);
  };

  const Who = ({ p }: { p: Person }) => (
    <span className="friend-who"><b>{p.displayName}</b><small>@{p.username}</small></span>
  );

  return createPortal(
    <div className="overlay coins-overlay" onClick={onClose}>
      <div className="overlay-card coins-card friends-card" role="dialog" aria-modal="true" aria-labelledby="friends-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={18} /></button>
        <div className="coins-balance">
          <CoinIcon size={32} />
          <div>
            <h2 id="friends-title">{admin ? t('Send coins to a player') : t('Friends')}</h2>
            <p className="friends-sub">{t('You have {n} coins', { n: coinText(balance) })}</p>
          </div>
        </div>

        <label className="friend-search">
          <span>{t('Find a player by username')}</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value.replace(/\s/g, ''))} placeholder={t('username')} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} />
        </label>
        {found && (
          <ul className="friend-list" aria-label={t('Search results')}>
            {found.length === 0 && <li className="friend-empty">{t('No player found with that username.')}</li>}
            {found.map((p) => (
              <li key={p.username}>
                <Who p={p} />
                {admin && <button type="button" className="btn-small" onClick={() => open('send', p.username)}>{t('Send')}</button>}
                {!admin && p.relation === 'none' && <button type="button" className="btn-small" disabled={busy} onClick={() => void run(() => requestFriend(p.username), t('Request sent to {who}.', { who: p.username }))}>{t('Add')}</button>}
                {!admin && p.relation === 'sent' && <span className="friend-state">{t('Requested')}</span>}
                {!admin && p.relation === 'received' && <button type="button" className="btn-small" disabled={busy} onClick={() => void run(() => answerFriend(p.username, true), t('You and {who} are friends.', { who: p.username }))}>{t('Accept')}</button>}
                {!admin && p.relation === 'friend' && <span className="friend-state">{t('Friends')}</span>}
              </li>
            ))}
          </ul>
        )}

        {!admin && (v.incoming.length > 0 || v.asksToMe.length > 0) && (
          <section className="friend-block">
            <h3>{t('Waiting for you')}</h3>
            <ul className="friend-list">
              {v.incoming.map((p) => (
                <li key={`f-${p.username}`}>
                  <Who p={p} />
                  <span className="friend-actions">
                    <button type="button" className="btn-small" disabled={busy} onClick={() => void run(() => answerFriend(p.username, true), t('You and {who} are friends.', { who: p.username }))}>{t('Accept')}</button>
                    <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => answerFriend(p.username, false), t('Request declined.'))}>{t('Decline')}</button>
                  </span>
                </li>
              ))}
              {v.asksToMe.map((a) => (
                <li key={`a-${a.id}`}>
                  <span className="friend-who"><b>{t('{who} asks for {n} coins', { who: a.displayName, n: a.amount })}</b><small>@{a.username}</small></span>
                  <span className="friend-actions">
                    <button type="button" className="btn-small" disabled={busy} onClick={() => void run(() => answerCoinAsk(a.id, true), t('Gave {n} coins to {who}.', { n: a.amount, who: a.username }))}>{t('Give')}</button>
                    <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => answerCoinAsk(a.id, false), t('Request declined.'))}>{t('Decline')}</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!admin && <section className="friend-block">
          <h3>{t('Your friends')} <small>({v.friends.length})</small></h3>
          {v.friends.length === 0 ? (
            <p className="friend-empty">{t('No friends yet. Search a username above and tap Add.')}</p>
          ) : (
            <ul className="friend-list">
              {v.friends.map((p) => (
                <li key={p.username}>
                  <Who p={p} />
                  <span className="friend-actions">
                    <button type="button" className="btn-small" onClick={() => open('send', p.username)}>{t('Send')}</button>
                    <button type="button" className="btn-small is-quiet" onClick={() => open('ask', p.username)}>{t('Borrow')}</button>
                    <button type="button" className="btn-small is-quiet" aria-label={t('Remove {who}', { who: p.username })} title={t('Remove friend')} disabled={busy} onClick={() => void run(() => removeFriend(p.username), t('Removed {who}.', { who: p.username }))}><Ico name="x" size={14} /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>}

        {mode && (
          <form className="friend-amount" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
            <label>
              <span>{mode.kind === 'send' ? t('Send coins to {who}', { who: mode.username }) : t('Ask {who} for coins', { who: mode.username })}</span>
              <input type="number" inputMode="numeric" min={SEND_MIN} step={10} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
            </label>
            <div className="friend-presets">
              {[50, 100, 200, 500].map((p) => <button key={p} type="button" className={`btn-small is-quiet${n === p ? ' is-on' : ''}`} onClick={() => setAmount(String(p))}>{p}</button>)}
            </div>
            <p className="friend-hint">
              {mode.kind === 'send'
                ? (admin ? t('A gift from the admin: no limit, and your coins never run out.') : t('A gift: the coins leave your balance now. You can send up to {n} more today.', { n: Math.max(0, v.cap - v.sentToday) }))
                : t('{who} chooses whether to give them. Nothing is taken until they accept.', { who: mode.username })}
            </p>
            <div className="friend-actions">
              <button type="submit" className="btn-primary" disabled={busy || !amountOk}>{mode.kind === 'send' ? t('Send') : t('Ask')}</button>
              <button type="button" className="btn-small is-quiet" onClick={() => setMode(null)}>{t('Cancel')}</button>
            </div>
            {!amountOk && <p className="friend-hint">{t('At least {n} coins.', { n: SEND_MIN })}</p>}
          </form>
        )}

        {!admin && (v.outgoing.length > 0 || v.myAsks.length > 0) && (
          <section className="friend-block">
            <h3>{t('Waiting for them')}</h3>
            <ul className="friend-list">
              {v.outgoing.map((p) => (
                <li key={`o-${p.username}`}>
                  <Who p={p} />
                  <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => removeFriend(p.username), t('Request taken back.'))}>{t('Cancel')}</button>
                </li>
              ))}
              {v.myAsks.map((a) => (
                <li key={`m-${a.id}`}>
                  <span className="friend-who"><b>{t('Asked {who} for {n} coins', { who: a.displayName, n: a.amount })}</b><small>@{a.username}</small></span>
                  <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => cancelCoinAsk(a.id), t('Request taken back.'))}>{t('Cancel')}</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {note && <p role="status" className={`coins-result${note.good ? ' is-good' : ''}`}>{note.text}</p>}
      </div>
    </div>,
    root,
  );
}
