import { useEffect, useRef, useState } from 'react';
import { signOut, useSession } from '../admin/session';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LANGUAGES, t, type Language } from '../i18n';
import type { Account } from '../net/accountTypes';
import { chooseGuest, chosenDisplayName, createAccount, deleteMyAccount, fetchDaily, type DailyChallenges, pictureToAvatar, refreshAccount, saveProfile, signInWithPassword, startGoogle, useAccount } from './account';
import { Ico } from '../ui/Ico';
import { LevelBar, XpRing } from '../ui/LevelBar';

/* ───────── Small pieces ───────── */

/** Lifetime kill/death ratio (as in shooter games), with kills, deaths and games. */
/** Today's three challenges, with how far the player is and the coins each pays. */
export function DailyChallengesCard() {
  const [daily, setDaily] = useState<DailyChallenges | null>(null);
  useEffect(() => {
    let live = true;
    void fetchDaily().then((d) => { if (live) setDaily(d); });
    return () => { live = false; };
  }, []);
  if (!daily) return null;
  const hours = Math.max(1, Math.ceil((daily.resetsAt - Date.now()) / 3_600_000));
  return (
    <section className="daily-card" aria-label={t('Daily challenges')}>
      <header><b>{t('Daily challenges')}</b>{(daily.streak ?? 0) > 0 && <span className="daily-streak" title={t('Days in a row')}>🔥 {t('{n} day streak', { n: daily.streak ?? 0 })}</span>}<small>{t('New ones in {h} h', { h: hours })}</small></header>
      <ul>
        {daily.items.map((c) => (
          <li key={c.id} className={c.done ? 'is-done' : undefined}>
            <span className="daily-title">{c.done ? '✓ ' : ''}{t(c.title)}</span>
            <span className="daily-coins">+{c.coins} {t('coins')}</span>
            <span className="daily-bar" aria-hidden="true"><i style={{ width: `${(c.progress / c.target) * 100}%` }} /></span>
            <small className="daily-count">{c.progress}/{c.target}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function KdRow({ kills, deaths, played, won }: { kills: number; deaths: number; played: number; won: number }) {
  const kd = deaths === 0 ? (kills === 0 ? '0.00' : kills.toFixed(2)) : (kills / deaths).toFixed(2);
  return (
    <dl className="pcard-stats kd-row" aria-label={t('Kill/death ratio')}>
      <div><dt>{t('K/D')}</dt><dd>{kd}</dd></div>
      <div><dt>{t('Kills')}</dt><dd>{kills}</dd></div>
      <div><dt>{t('Deaths')}</dt><dd>{deaths}</dd></div>
      <div><dt>{t('Won')}</dt><dd>{won}/{played}</dd></div>
    </dl>
  );
}

/** The player's picture, or their first letter when they have not chosen one. */
export function Avatar({ src, name, size = 36 }: { src: string | null | undefined; name: string; size?: number }) {
  const letter = (name.trim().charAt(0) || '?').toUpperCase();
  return src ? (
    <img className="avatar" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="avatar avatar-letter" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.46 }}>
      {letter}
    </span>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.4z" />
      <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.8H1.8v3A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.6 14.6a7.2 7.2 0 0 1 0-4.6V7H1.8a12 12 0 0 0 0 10.7l3.8-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7l3.3-3.3A12 12 0 0 0 1.8 7l3.8 3C6.5 6.8 9 4.8 12 4.8z" />
    </svg>
  );
}

/** "Continue with Google": asks Google for the email only. If the server has no Google set up yet, it says so. */
export function GoogleButton({ mode, label }: { mode: 'login' | 'link'; label?: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="google-btn"
        onClick={async () => {
          setError(null);
          const r = await startGoogle(mode);
          if (r && !r.ok) setError(r.error);
        }}
      >
        <GoogleMark /> {label ?? t('Continue with Google')}
      </button>
      {error && (
        <p role="alert" className="online-error">
          {error}
        </p>
      )}
    </>
  );
}

/* ───────── The first question: sign in, or carry on as a guest ───────── */

export function WelcomeGate({ onGuest, onSignIn }: { onGuest: () => void; onSignIn: () => void }) {
  return (
    <div className="overlay welcome-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="overlay-card welcome-card">
        <h2 id="welcome-title">{t('Welcome')}</h2>
        <p className="muted">{t('Sign in to keep your game history. Only your email is kept, nothing else from Google.')}</p>
        <GoogleButton mode="login" />
        <button type="button" className="welcome-guest" onClick={onSignIn}>
          {t('Sign in or create an account')}
        </button>
        <button
          type="button"
          className="linkish"
          onClick={() => {
            chooseGuest();
            onGuest();
          }}
        >
          {t('Continue as guest')}
        </button>
      </div>
    </div>
  );
}

/** A password box with an eye button to show or hide what is typed. */
function PasswordField(props: { value: string; onChange: (v: string) => void; placeholder: string; label: string; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password-field">
      <input
        className="online-name-input"
        type={shown ? 'text' : 'password'}
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value}
        autoComplete={props.autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <button
        type="button"
        className="password-eye"
        aria-label={shown ? t('Hide password') : t('Show password')}
        title={shown ? t('Hide password') : t('Show password')}
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
}

/* ───────── Sign in / Create an account (one page, for everyone) ───────── */

export function SignInScreen({ onBack, onDone }: { onBack: () => void; onDone: (account: Account) => void }) {
  const [tab, setTab] = useState<'signin' | 'create'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creating = tab === 'create';

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const ready = !!username.trim() && !!password && (!creating || (password.length >= 8 && emailOk));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    const result = creating
      ? await createAccount({ username: username.trim(), password, displayName: displayName.trim(), contactEmail: email.trim() })
      : await signInWithPassword(username.trim(), password);
    setBusy(false);
    if (result.ok) onDone(result.account);
    else setError(result.error);
  };

  return (
    <main className="online">
      <section className="online-card" aria-labelledby="login-title">
        <button type="button" className="online-back" onClick={onBack} aria-label={t('Back')}>
          <Ico name="back" size={18} />
        </button>
        <h1 id="login-title">{creating ? t('Create an account') : t('Sign in')}</h1>

        <div className="signin-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!creating} className={!creating ? 'is-on' : ''} onClick={() => { setTab('signin'); setError(null); }}>
            {t('Sign in')}
          </button>
          <button type="button" role="tab" aria-selected={creating} className={creating ? 'is-on' : ''} onClick={() => { setTab('create'); setError(null); }}>
            {t('Create an account')}
          </button>
        </div>

        <GoogleButton mode="login" label={creating ? t('Sign up with Google') : t('Continue with Google')} />
        <p className="signin-or">{t('or with a username')}</p>

        <form className="online-form" onSubmit={submit}>
          {creating && (
            <input className="online-name-input" aria-label={t('Display name')} placeholder={t('Display name')} value={displayName} maxLength={24} autoComplete="nickname" onChange={(e) => setDisplayName(e.target.value)} />
          )}
          <input className="online-name-input" aria-label={t('Username')} placeholder={t('Username')} value={username} maxLength={80} autoComplete="username" autoCapitalize="none" onChange={(e) => setUsername(e.target.value)} />
          <PasswordField label={t('Password')} placeholder={creating ? t('Password (at least 8 characters)') : t('Password')} value={password} autoComplete={creating ? 'new-password' : 'current-password'} onChange={setPassword} />
          {creating && (
            <>
              <input className="online-name-input" type="email" inputMode="email" required aria-label={t('Email')} placeholder={t('Email')} value={email} maxLength={120} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
              <small className="muted">{t('We keep your email only to reach you about your account. We never spam.')}</small>
            </>
          )}
          <button type="submit" className="online-primary" disabled={busy || !ready}>
            {busy ? (creating ? t('Creating…') : t('Logging in…')) : creating ? t('Create account') : t('Sign in')}
          </button>
          {error && (
            <p role="alert" className="online-error">
              {error}
            </p>
          )}
        </form>

        <button
          type="button"
          className="linkish signin-guest"
          onClick={() => {
            chooseGuest();
            onBack();
          }}
        >
          {t('Continue as guest')}
        </button>
      </section>
    </main>
  );
}

/* ───────── Profile ───────── */

export function ProfileScreen({ onBack, onAnalytics, onReactions, onSignedOut }: { onBack: () => void; onAnalytics: () => void; onReactions?: () => void; onSignedOut: () => void }) {
  const session = useSession();
  const account = useAccount();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [language, setLanguageChoice] = useState<Language | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // Opening the profile always fetches the latest level and stats.
  useEffect(() => { void refreshAccount(); }, []);

  // Fill the form once, when the account arrives.
  useEffect(() => {
    if (account && !loaded) {
      setName(account.displayName);
      setContact(account.contactEmail ?? '');
      setAvatar(account.avatar);
      setLanguageChoice(account.language ?? null);
      setLoaded(true);
    }
  }, [account, loaded]);

  // Signed out (or the sign-in ran out): leave.
  useEffect(() => {
    if (!session) onSignedOut();
  }, [session, onSignedOut]);

  if (!account) {
    return (
      <main className="online">
        <section className="online-card">
          <p role="status">{t('Loading…')}</p>
        </section>
      </main>
    );
  }

  const isAdmin = account.role === 'admin';
  const dirty = name.trim() !== account.displayName || (contact.trim() || null) !== account.contactEmail || avatar !== account.avatar || language !== (account.language ?? null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const url = await pictureToAvatar(f);
    if (url) {
      setAvatar(url);
      setNote(null);
    } else setNote({ kind: 'error', text: t('That picture could not be used. Try another one.') });
  };

  const save = async () => {
    setBusy(true);
    setNote(null);
    const r = await saveProfile({ displayName: name, avatar, contactEmail: contact.trim() || null, language });
    setBusy(false);
    setNote(r.ok ? { kind: 'ok', text: 'Saved.' } : { kind: 'error', text: r.error });
  };

  return (
    <main className="online">
      <section className="online-card profile-card" aria-labelledby="profile-title">
        <header className="profile-head">
        <div className="profile-bar">
          <button type="button" className="online-back" onClick={onBack} aria-label={t('Back')}>
            <Ico name="back" size={18} />
          </button>
          <h1 id="profile-title">{t('Profile')}</h1>
        </div>

        <div className="profile-picture">
          <XpRing xp={account.xp ?? 0}><Avatar src={avatar} name={name || account.loginName} size={84} /></XpRing>
          <div className="profile-who">
            <strong className="profile-name">{name || account.loginName}</strong>
            <span className="profile-login">@{account.loginName}</span>
            <div className="profile-picture-actions">
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
            <button type="button" onClick={() => file.current?.click()}>
              {avatar ? t('Change picture') : t('Add a picture')}
            </button>
            {avatar && (
              <button type="button" onClick={() => setAvatar(null)}>
                {t('Remove')}
              </button>
            )}
            </div>
          </div>
        </div>

        <LevelBar xp={account.xp ?? 0} detail />
        </header>
        <div className="profile-scroll">
        <KdRow kills={account.kills ?? 0} deaths={account.deaths ?? 0} played={account.played ?? 0} won={account.won ?? 0} />
        <DailyChallengesCard />

        <label className="profile-field">
          <span>{t('Display name')}</span>
          <input className="online-name-input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        </label>

        <dl className="adm-profile">
          <dt>{t('Login name')}</dt>
          <dd>{account.loginName}</dd>
          {isAdmin && (
            <>
              <dt>{t('Role')}</dt>
              <dd>{t('Admin')}</dd>
            </>
          )}
          <dt>{t('Google email')}</dt>
          <dd className={account.googleEmail ? '' : 'muted'}>{account.googleEmail ?? t('Not linked')}</dd>
        </dl>
        {!account.googleEmail && <GoogleButton mode="link" label={t('Link Google')} />}

        <label className="profile-field">
          <span>{account.googleEmail ? t('Contact email (optional)') : t('Contact email')}</span>
          <input className="online-name-input" type="email" inputMode="email" value={contact} maxLength={120} autoComplete="email" onChange={(e) => setContact(e.target.value)} />
        </label>

        {!isAdmin && (
          <fieldset className="theme-picker language-picker profile-language">
            <legend>{t('Default language')}</legend>
            <button type="button" className={`theme-chip${language === null ? ' is-on' : ''}`} aria-pressed={language === null} onClick={() => setLanguageChoice(null)}>
              {t('Same as this device')}
            </button>
            {LANGUAGES.map((l) => (
              <button key={l.code} type="button" className={`theme-chip${language === l.code ? ' is-on' : ''}`} aria-pressed={language === l.code} onClick={() => setLanguageChoice(l.code)}>
                {l.label}
              </button>
            ))}
          </fieldset>
        )}

        {!isAdmin && (
          <p className="profile-danger">
            <button type="button" className="linkish" onClick={() => setAskDelete(true)}>
              {t('Delete my account')}
            </button>
          </p>
        )}
        </div>
        <footer className="profile-foot">
        {note && (
          <p role={note.kind === 'error' ? 'alert' : 'status'} className={note.kind === 'error' ? 'online-error' : 'profile-saved'}>
            {note.kind === 'ok' ? t(note.text) : note.text}
          </p>
        )}

        <div className="button-row">
          <button type="button" className="btn-primary" disabled={busy || !dirty || !name.trim()} onClick={() => void save()}>
            {busy ? t('Saving…') : t('Save')}
          </button>
          {isAdmin && (
            <button type="button" onClick={onAnalytics}>
              {t('Open analytics')}
            </button>
          )}
          {isAdmin && onReactions && (
            <button type="button" onClick={onReactions}>
              {t('Open reactions')}
            </button>
          )}
          <button type="button" onClick={signOut}>
            {t('Log out')}
          </button>
        </div>

        </footer>
      </section>

      {askDelete && (
        <ConfirmDialog
          title="Delete your account?"
          message="Your account and saved game history will be removed for good. Games on this device stay."
          confirmLabel="Delete account"
          danger
          onConfirm={async () => {
            setAskDelete(false);
            const r = await deleteMyAccount();
            if (!r.ok) setNote({ kind: 'error', text: r.error });
          }}
          onCancel={() => setAskDelete(false)}
        />
      )}
    </main>
  );
}

export { chosenDisplayName };
