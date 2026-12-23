import { adminFromRequest, issueUserToken, sessionFromRequest, signToken, toBase64Url } from './adminAuth';
import { cleanFavouriteIds, cleanLayouts, LAYOUTS_MAX_CHARS, MemoryAccounts, playerList, registrationStats, cleanDisplayName, cleanUsername, credentialsFor, passwordProblem, registerUser, deleteAccount, ensureAdmin, getAccount, linkGoogle, signInWithGoogle, updateProfile, validateHistoryItem, validatePatch } from './accounts';
import { verifyGoogleIdToken } from './google';

const SECRET = 'a-test-secret-for-tokens';
const CLIENT = 'test-client.apps.googleusercontent.com';

/** Makes a Google-style ID token signed by a key made just for the test. */
async function googleToken(claims: Record<string, unknown>, kid = 'key-1') {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid } as JsonWebKey & { kid: string };
  const enc = new TextEncoder();
  const head = toBase64Url(enc.encode(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })));
  const body = toBase64Url(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(`${head}.${body}`));
  return { token: `${head}.${body}.${toBase64Url(sig)}`, loader: async () => [jwk] };
}

const NOW = 1_800_000_000_000;
const good = { iss: 'https://accounts.google.com', aud: CLIENT, exp: NOW / 1000 + 600, nonce: 'n-123', email: 'Player@Example.com', email_verified: true, name: 'Should Be Ignored', picture: 'https://x/y.png' };

describe('Google sign-in token', () => {
  it('gives the email (in lower case) and nothing else', async () => {
    const { token, loader } = await googleToken(good);
    const r = await verifyGoogleIdToken(token, 'n-123', { GOOGLE_CLIENT_ID: CLIENT }, NOW, loader);
    expect(r).toEqual({ ok: true, email: 'player@example.com' });
  });

  it('refuses a token for another app, an old one, a wrong nonce, an unverified email or a bad signature', async () => {
    const env = { GOOGLE_CLIENT_ID: CLIENT };
    for (const [claims, nonce] of [
      [{ ...good, aud: 'someone-else' }, 'n-123'],
      [{ ...good, exp: NOW / 1000 - 5 }, 'n-123'],
      [good, 'a-different-nonce'],
      [{ ...good, email_verified: false }, 'n-123'],
      [{ ...good, iss: 'https://evil.example' }, 'n-123'],
    ] as const) {
      const { token, loader } = await googleToken(claims as Record<string, unknown>);
      expect((await verifyGoogleIdToken(token, nonce, env, NOW, loader)).ok).toBe(false);
    }
    const a = await googleToken(good);
    const b = await googleToken(good); // signed by a different key, but the same key id
    expect((await verifyGoogleIdToken(a.token, 'n-123', env, NOW, b.loader)).ok).toBe(false);
  });

  it('says so when Google sign-in is not set up', async () => {
    const { token, loader } = await googleToken(good);
    const r = await verifyGoogleIdToken(token, 'n-123', {}, NOW, loader);
    expect(r.ok).toBe(false);
  });
});

describe('Tokens for players and the admin', () => {
  it('a player token identifies the player but never opens admin pages', async () => {
    const { token } = await issueUserToken(SECRET, 'u_abc');
    const request = new Request('https://x/', { headers: { authorization: `Bearer ${token}` } });
    const env = { ADMIN_USERNAME: 'boss', ADMIN_PASSWORD_HASH: 'x', ADMIN_TOKEN_SECRET: SECRET };
    expect(await sessionFromRequest(env, request)).toMatchObject({ uid: 'u_abc', role: 'user' });
    expect(await adminFromRequest(env, request)).toBeNull();
  });

  it('an admin token opens both', async () => {
    const token = await signToken({ user: 'boss', exp: Date.now() + 60_000, role: 'admin', uid: 'admin' }, SECRET);
    const request = new Request('https://x/', { headers: { authorization: `Bearer ${token}` } });
    const env = { ADMIN_USERNAME: 'boss', ADMIN_PASSWORD_HASH: 'x', ADMIN_TOKEN_SECRET: SECRET };
    expect(await adminFromRequest(env, request)).toBe('boss');
    expect((await sessionFromRequest(env, request))?.uid).toBe('admin');
  });
});

describe('Accounts', () => {
  it('signing in with the same Google email opens the same account; only the email is kept', () => {
    const store = new MemoryAccounts();
    const first = signInWithGoogle(store, 'a@example.com', 1);
    const again = signInWithGoogle(store, 'a@example.com', 2);
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({ role: 'user', displayName: 'Player', avatar: null, contactEmail: null, googleEmail: 'a@example.com' });
  });

  it('lets the player choose a display name and a picture, apart from the login', () => {
    const store = new MemoryAccounts();
    const acc = signInWithGoogle(store, 'a@example.com', 1);
    const checked = validatePatch({ displayName: '  Asha   Rao  ', avatar: 'data:image/jpeg;base64,/9j/4AAQ', contactEmail: 'Asha@Mail.com' });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const saved = updateProfile(store, acc.id, checked.patch)!;
    expect(saved.displayName).toBe('Asha Rao');
    expect(saved.contactEmail).toBe('asha@mail.com');
    expect(saved.googleEmail).toBe('a@example.com'); // the login is untouched
  });

  it('refuses a bad name, a picture that is not an image, or a bad email', () => {
    expect(validatePatch({ displayName: '   ' }).ok).toBe(false);
    expect(validatePatch({ avatar: 'javascript:alert(1)' }).ok).toBe(false);
    expect(validatePatch({ avatar: `data:image/jpeg;base64,${'A'.repeat(50_000)}` }).ok).toBe(false);
    expect(validatePatch({ contactEmail: 'not an email' }).ok).toBe(false);
    expect(cleanDisplayName('<b>Hi</b>')).toBe('bHi/b');
  });

  it('the admin has an account with the username as the login name, and can link Google later', () => {
    const store = new MemoryAccounts();
    const admin = ensureAdmin(store, 'boss', 1);
    expect(admin).toMatchObject({ id: 'admin', role: 'admin', loginName: 'boss', displayName: 'boss', googleEmail: null });
    expect(linkGoogle(store, 'admin', 'boss@example.com').ok).toBe(true);
    // From then on, signing in with that Google email opens the admin account.
    expect(signInWithGoogle(store, 'boss@example.com', 2).role).toBe('admin');
  });

  it('one Google email belongs to one account', () => {
    const store = new MemoryAccounts();
    signInWithGoogle(store, 'a@example.com', 1);
    ensureAdmin(store, 'boss', 1);
    expect(linkGoogle(store, 'admin', 'a@example.com').ok).toBe(false);
  });

  it('deleting a player account removes it, but the admin account cannot be deleted', () => {
    const store = new MemoryAccounts();
    const acc = signInWithGoogle(store, 'a@example.com', 1);
    ensureAdmin(store, 'boss', 1);
    expect(deleteAccount(store, acc.id)).toBe(true);
    expect(getAccount(store, acc.id)).toBeNull();
    expect(deleteAccount(store, 'admin')).toBe(false);
  });

  it('keeps each player\'s game history apart, without duplicates', () => {
    const store = new MemoryAccounts();
    const a = signInWithGoogle(store, 'a@example.com', 1);
    const b = signInWithGoogle(store, 'b@example.com', 1);
    const item = validateHistoryItem({ id: 'g1', finishedAt: '2026-12-06T10:00:00Z', winnerName: 'Asha', seatNames: ['Asha', 'Ravi'], captures: [2, 1], turns: 40, mode: 'local' })!;
    store.addHistory(a.id, item);
    store.addHistory(a.id, item);
    expect(store.history(a.id)).toHaveLength(1);
    expect(store.history(b.id)).toHaveLength(0);
    expect(validateHistoryItem({ id: 'x', mode: 'weird' })).toBeNull();
  });
});

describe('Username and password accounts', () => {
  it('make an account with a lower-case username; the display name defaults to it', () => {
    const store = new MemoryAccounts();
    const made = registerUser(store, { username: '  Asha.R_1 ', passwordHash: 'pbkdf2$1$aa$bb', displayName: '', contactEmail: '' }, 5);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.account).toMatchObject({ role: 'user', loginName: 'asha.r_1', displayName: 'asha.r_1', googleEmail: null, contactEmail: null });
  });

  it('keep the typed display name and a valid contact email', () => {
    const store = new MemoryAccounts();
    const made = registerUser(store, { username: 'ravi99', passwordHash: 'h', displayName: ' Ravi  K ', contactEmail: 'Ravi@Mail.com' }, 5);
    expect(made.ok && made.account).toMatchObject({ displayName: 'Ravi K', contactEmail: 'ravi@mail.com' });
  });

  it('refuse a username that is taken (in any capitals), too short, or has odd characters', () => {
    const store = new MemoryAccounts();
    expect(registerUser(store, { username: 'asha', passwordHash: 'h', displayName: '', contactEmail: '' }, 1).ok).toBe(true);
    expect(registerUser(store, { username: 'ASHA', passwordHash: 'h', displayName: '', contactEmail: '' }, 1).ok).toBe(false);
    expect(cleanUsername('ab')).toBeNull();
    expect(cleanUsername('has space')).toBeNull();
    expect(cleanUsername('a'.repeat(21))).toBeNull();
    expect(registerUser(store, { username: 'good_one', passwordHash: 'h', displayName: '', contactEmail: 'nope' }, 1).ok).toBe(false);
  });

  it('give back the stored hash for the right username only', () => {
    const store = new MemoryAccounts();
    registerUser(store, { username: 'asha', passwordHash: 'the-hash', displayName: '', contactEmail: '' }, 1);
    signInWithGoogle(store, 'g@example.com', 1);
    expect(credentialsFor(store, 'Asha')?.passwordHash).toBe('the-hash');
    expect(credentialsFor(store, 'nobody')).toBeNull();
    // A Google-only account has no password, so no username sign-in.
    expect(credentialsFor(store, 'google')).toBeNull();
  });

  it('need a password of at least 8 characters', () => {
    expect(passwordProblem('short')).toBeTruthy();
    expect(passwordProblem('long enough 1')).toBeNull();
    expect(passwordProblem(undefined)).toBeTruthy();
  });
});

describe('The players list for the admin', () => {
  const game = (id: string, finishedAt: string, seconds?: number) => validateHistoryItem({ id, finishedAt, winnerName: 'A', seatNames: ['A', 'B'], captures: [1, 0], turns: 30, mode: 'local', ...(seconds === undefined ? {} : { seconds }) })!;

  it('shows each registered player with games played, total time and last played, and leaves the admin out', () => {
    const store = new MemoryAccounts();
    ensureAdmin(store, 'boss', 1);
    const a = signInWithGoogle(store, 'a@example.com', 10);
    const b = registerUser(store, { username: 'ravi', passwordHash: 'h', displayName: 'Ravi', contactEmail: '' }, 20);
    if (!b.ok) throw new Error('register failed');
    store.addHistory(a.id, game('g1', '2026-12-01T10:00:00Z', 600));
    store.addHistory(a.id, game('g2', '2026-12-03T10:00:00Z', 300));
    store.addHistory(a.id, game('g3', '2026-12-02T10:00:00Z')); // no time recorded
    const list = playerList(store);
    expect(list).toHaveLength(2);
    const asha = list.find((p) => p.id === a.id)!;
    expect(asha).toMatchObject({ gamesPlayed: 3, totalSeconds: 900, method: 'google' });
    expect(asha.lastPlayedAt).toBe(Date.parse('2026-12-03T10:00:00Z'));
    expect(list.find((p) => p.id === b.account.id)).toMatchObject({ gamesPlayed: 0, totalSeconds: 0, method: 'username', loginName: 'ravi', lastPlayedAt: null });
  });

  it('counts registrations by how people sign in, and the new ones in a range', () => {
    const store = new MemoryAccounts();
    ensureAdmin(store, 'boss', 1);
    signInWithGoogle(store, 'a@example.com', 100);
    registerUser(store, { username: 'ravi', passwordHash: 'h', displayName: '', contactEmail: '' }, 200);
    registerUser(store, { username: 'meera', passwordHash: 'h', displayName: '', contactEmail: '' }, 300);
    expect(registrationStats(store, 150)).toEqual({ total: 3, google: 1, username: 2, newInRange: 2 });
  });

  it('keeps the time of a game and refuses an impossible one', () => {
    expect(game('x', '2026-12-01T10:00:00Z', 754).seconds).toBe(754);
    expect(validateHistoryItem({ id: 'x', finishedAt: '2026-12-01T10:00:00Z', winnerName: 'A', seatNames: [], captures: [], turns: 1, mode: 'local', seconds: 99_999_999 })?.seconds).toBeUndefined();
  });
});

describe('Favourite emojis, phrases and clips', () => {
  it('keep at most 5 of each kind, no repeats, in the order chosen', () => {
    expect(cleanFavouriteIds(['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cleanFavouriteIds('nope')).toBeNull();
    expect(cleanFavouriteIds([1, '', 'x'.repeat(41), 'ok'])).toEqual(['ok']);
  });

  it('belong to each player, are kept by kind, and go when the account is deleted', () => {
    const store = new MemoryAccounts();
    expect(store.favourites('u1')).toEqual({ emoji: [], phrase: [], voice: [] });
    store.setFavourites('u1', 'emoji', ['😂', '👏']);
    store.setFavourites('u1', 'voice', ['flash']);
    store.setFavourites('u2', 'emoji', ['👍']);
    expect(store.favourites('u1')).toEqual({ emoji: ['😂', '👏'], phrase: [], voice: ['flash'] });
    expect(store.favourites('u2').emoji).toEqual(['👍']);
    store.setFavourites('u1', 'emoji', ['👏']);
    expect(store.favourites('u1').emoji).toEqual(['👏']);
    store.insert({ id: 'u1', role: 'user', username: 'a', passwordHash: 'h', email: null, contactEmail: null, displayName: 'A', avatar: null, loginName: 'a', createdAt: 1 });
    store.remove('u1');
    expect(store.favourites('u1')).toEqual({ emoji: [], phrase: [], voice: [] });
  });
});

describe('Game layouts on the account', () => {
  it('accept only a choice and a custom part, and not too much', () => {
    expect(cleanLayouts({ choice: { phone: 'lefty' }, custom: { phone: { items: {}, groups: [] } } })).toBe('{"choice":{"phone":"lefty"},"custom":{"phone":{"items":{},"groups":[]}}}');
    expect(cleanLayouts({})).toBe('{}');
    expect(cleanLayouts(null)).toBeNull();
    expect(cleanLayouts([])).toBeNull();
    expect(cleanLayouts({ choice: 'x' })).toBeNull();
    expect(cleanLayouts({ choice: {}, other: 1 })).toBeNull();
    expect(cleanLayouts({ custom: { phone: 'x'.repeat(LAYOUTS_MAX_CHARS) } })).toBeNull();
  });

  it('belong to each player and go when the account is deleted', () => {
    const store = new MemoryAccounts();
    expect(store.layouts('u1')).toBeNull();
    store.setLayouts('u1', '{"choice":{"phone":"thumb"}}');
    store.setLayouts('u2', '{"choice":{"phone":"large"}}');
    expect(store.layouts('u1')).toBe('{"choice":{"phone":"thumb"}}');
    store.insert({ id: 'u1', role: 'user', username: 'a', passwordHash: 'h', email: null, contactEmail: null, displayName: 'A', avatar: null, loginName: 'a', createdAt: 1 });
    store.remove('u1');
    expect(store.layouts('u1')).toBeNull();
    expect(store.layouts('u2')).toBe('{"choice":{"phone":"large"}}');
  });
});

describe('the default language on a profile', () => {
  it('accepts English, Telugu and Hindi, or none, and refuses anything else', () => {
    expect(validatePatch({ language: 'te' })).toMatchObject({ ok: true, patch: { language: 'te' } });
    expect(validatePatch({ language: 'hi' })).toMatchObject({ ok: true, patch: { language: 'hi' } });
    expect(validatePatch({ language: null })).toMatchObject({ ok: true, patch: { language: null } });
    expect(validatePatch({ language: 'fr' }).ok).toBe(false);
  });
  it('is kept on the account and returned with it', () => {
    const store = new MemoryAccounts();
    const made = registerUser(store, { username: 'asha', passwordHash: 'x', displayName: 'Asha', contactEmail: null }, 1);
    if (!made.ok) throw new Error('register failed');
    expect(made.account.language).toBeNull();
    expect(updateProfile(store, made.account.id, { language: 'te' })?.language).toBe('te');
    expect(getAccount(store, made.account.id)?.language).toBe('te');
  });
});
