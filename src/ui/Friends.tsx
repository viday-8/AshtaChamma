import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCoins, coinText } from '../account/coins';
import {
  answerCoinAsk, answerFriend, askFriendForCoins, cancelCoinAsk, refreshFriends, removeFriend, requestFriend,
  inviteFriends, requestWatch, searchPlayers, sendCoinsTo, useFriends, waitingCount, type Found, type Friend, type Person, type Status,
} from '../account/friends';
import { useSession } from '../admin/session';
import { SEND_MIN, SEND_MIN_BALANCE } from '../net/coins';
import { useOverlayRoot } from './overlayRoot';
import { CoinIcon } from './Coins';
import { Ico } from './Ico';
import { goTo } from './appNav';
import { t } from '../i18n';

const STATUS_TEXT: Record<Status, string> = { offline: 'Offline', online: 'Online', lobby: 'In a lobby', playing: 'Playing' };

/** "last seen 5 min ago" in the player's language. */
export function lastSeenText(at: number | undefined, now = Date.now()): string {
  if (!at) return t('Offline');
  const min = Math.max(0, Math.floor((now - at) / 60000));
  if (min < 2) return t('Last seen just now');
  if (min < 60) return t('Last seen {n} min ago', { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t('Last seen {n} h ago', { n: h });
  const d = Math.floor(h / 24);
  return d === 1 ? t('Last seen yesterday') : t('Last seen {n} days ago', { n: d });
}

type Mode = { kind: 'send' | 'ask'; username: string } | null;

/** Find players by username, add friends, send coins to a friend, or ask a friend for coins. The admin only searches and sends, to any player. */
export function FriendsDialog({ onClose, admin = false, intent }: { onClose: () => void; admin?: boolean; /** Opened from the coins pop-up: only that action is offered on each friend. */ intent?: 'send' | 'ask' }) {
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
  const onlineCount = v.friends.filter((f) => (f.status ?? 'offline') !== 'offline').length;

  // Keep the lists fresh while the window is open (new requests from friends show up).
  useEffect(() => {
    void refreshFriends();
    const timer = window.setInterval(() => void refreshFriends(), 15000);
    return () => window.clearInterval(timer);
  }, []);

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

    const canSend = admin || balance > SEND_MIN_BALANCE;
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

  const Who = ({ p, status, seen }: { p: Person; status?: Status; seen?: number }) => (
    <span className="friend-who">
      <b>{status && <i className={`presence-dot is-${status}`} aria-hidden="true" />}{p.displayName}</b>
      <small>{!/^u_[a-f0-9]{24}$/.test(p.username) && <>@{p.username}</>}{(p as Friend).admin ? <> · {t('Admin')}</> : status && <> · {status === 'offline' ? lastSeenText(seen) : t(STATUS_TEXT[status])}</>}</small>
    </span>
  );
  const friendRow = (p: (typeof v.friends)[number]) => (
    <li key={p.username}>
      <Who p={p} status={p.status ?? 'offline'} seen={p.lastSeen} />
      <span className="friend-actions">
        {p.status === 'playing' && p.room && <button type="button" className="btn-small" onClick={() => { requestWatch(p.room!); onClose(); }}>👁 {t('Watch')}</button>}
        {admin && !p.added && <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => requestFriend(p.username), t('{who} is now your friend.', { who: p.username }))}>{t('Add friend')}</button>}
        {admin && p.added && <span className="friend-state">{t('Friends')}</span>}
        {!p.admin && intent !== 'ask' && <button type="button" className="btn-small" disabled={!canSend} title={canSend ? undefined : t('You can send coins once you have more than {n}.', { n: SEND_MIN_BALANCE })} onClick={() => open('send', p.username)}>{t('Send')}</button>}
        {!admin && !p.admin && intent !== 'send' && <button type="button" className="btn-small is-quiet" onClick={() => open('ask', p.username)}>{t('Borrow')}</button>}
        {!admin && !p.admin && !intent && <button type="button" className="btn-small is-quiet" aria-label={t('Remove {who}', { who: p.username })} title={t('Remove friend')} disabled={busy} onClick={() => void run(() => removeFriend(p.username), t('Removed {who}.', { who: p.username }))}><Ico name="x" size={14} /></button>}
      </span>
    </li>
  );
  const onlineFriends = v.friends.filter((f) => (f.status ?? 'offline') !== 'offline');
  const offlineFriends = v.friends.filter((f) => (f.status ?? 'offline') === 'offline').sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0));

  return createPortal(
    <div className="overlay coins-overlay" onClick={onClose}>
      <div className="overlay-card coins-card friends-card" role="dialog" aria-modal="true" aria-labelledby="friends-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={18} /></button>
        <div className="coins-balance">
          <CoinIcon size={32} />
          <div>
            <h2 id="friends-title">{t('Friends')}</h2>
            <p className="friends-sub">{admin ? t('Every signed-in player is in your list. Tap Add friend to appear in their list too.') : intent === 'send' ? (canSend ? t('Choose a friend to send coins to.') : t('You can send coins once you have more than {n}.', { n: SEND_MIN_BALANCE })) : intent === 'ask' ? t('Choose a friend to borrow coins from.') : t('You have {n} coins', { n: coinText(balance) })}</p>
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
                {admin && p.relation === 'none' && <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => requestFriend(p.username), t('{who} is now your friend.', { who: p.username }))}>{t('Add friend')}</button>}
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

        <section className="friend-block">
          <h3>{admin ? t('All players') : t('Your friends')} <small>({onlineCount} {t('online')} · {v.friends.length})</small></h3>
          {v.friends.length === 0 && <p className="friend-empty">{admin ? t('No players have signed up yet.') : t('No friends yet. Search a username above and tap Add.')}</p>}
          {onlineFriends.length > 0 && (
            <>
              <h4 className="friend-group">{t('Online now')}</h4>
              <ul className="friend-list">{onlineFriends.map(friendRow)}</ul>
            </>
          )}
          {offlineFriends.length > 0 && (
            <>
              <h4 className="friend-group">{t('Offline')}</h4>
              <ul className="friend-list">{offlineFriends.map(friendRow)}</ul>
            </>
          )}
        </section>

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

/**
 * The Friends icon in the top bar of every screen (signed-in players only). It fades softly in and out while any friend
 * is in the game; a number shows requests waiting for you. Tapping opens the list: who is online first, then the rest
 * with when they were last seen.
 */
export function FriendsButton() {
  const session = useSession();
  const v = useFriends();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!session) return;
    void refreshFriends();
    const timer = window.setInterval(() => void refreshFriends(), 15000);
    return () => window.clearInterval(timer);
  }, [session]);
  if (!session) {
    // Guests see the icon too; it takes them to sign in, because friends need an account.
    return (
      <button type="button" className="icon-round friends-icon" onClick={() => goTo('login')} aria-label={t('Sign in to add friends')} title={t('Sign in to add friends')}>
        <Ico name="users" size={20} />
      </button>
    );
  }
  const waiting = waitingCount(v);
  const online = v.friends.filter((f) => (f.status ?? 'offline') !== 'offline').length;
  return (
    <>
      <button
        type="button"
        className={`icon-round friends-icon${online > 0 ? ' has-online' : ''}`}
        onClick={() => setOpen(true)}
        aria-label={t('Friends: {n} online', { n: online })}
        title={t('Friends')}
      >
        <Ico name="users" size={20} />
        {online > 0 && <i className="friends-pulse" aria-hidden="true" />}
        {waiting > 0 && <span className="coin-chip-dot" aria-label={t('{n} waiting', { n: waiting })}>{waiting}</span>}
      </button>
      {open && <FriendsDialog admin={session.role !== 'user'} onClose={() => setOpen(false)} />}
    </>
  );
}

/** In a lobby: pick friends who are online and invite them to this room. */
export function InviteFriendsDialog({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const root = useOverlayRoot();
  const v = useFriends();
  const [sent, setSent] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void refreshFriends();
    const timer = window.setInterval(() => void refreshFriends(), 6000);
    return () => window.clearInterval(timer);
  }, []);
  const list = [...v.friends].sort((a, b) => Number((b.status ?? 'offline') === 'online') - Number((a.status ?? 'offline') === 'online'));
  const invite = async (username: string) => {
    if (busy) return;
    setBusy(true);
    const r = await inviteFriends([username], roomId);
    setBusy(false);
    if (r.ok) {
      setSent((x) => [...x, username]);
      setNote(null);
    } else setNote(t(r.error));
  };
  return createPortal(
    <div className="overlay coins-overlay" onClick={onClose}>
      <div className="overlay-card coins-card friends-card" role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={18} /></button>
        <h2 id="invite-title">{t('Invite friends')}</h2>
        {list.length === 0 ? (
          <p className="friend-empty">{t('No friends yet. Add friends from the Friends icon at the top.')}</p>
        ) : (
          <ul className="friend-list">
            {list.map((p) => {
              const status: Status = p.status ?? 'offline';
              return (
                <li key={p.username}>
                  <span className="friend-who">
                    <b><i className={`presence-dot is-${status}`} aria-hidden="true" />{p.displayName}</b>
                    <small>@{p.username} · {t(STATUS_TEXT[status])}</small>
                  </span>
                  {sent.includes(p.username)
                    ? <span className="friend-state">{t('Invited')}</span>
                    : <button type="button" className="btn-small" disabled={busy || status !== 'online'} onClick={() => void invite(p.username)}>{t('Invite')}</button>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="friend-hint">{t('Only friends who are online (not in a game) can be invited. They see a message with a Join button.')}</p>
        {note && <p role="status" className="coins-result">{note}</p>}
      </div>
    </div>,
    root,
  );
}
