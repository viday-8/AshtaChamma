import { adminFromRequest, issueUserToken, sessionFromRequest, signToken, toBase64Url } from './adminAuth';
import { MemoryAccounts, cleanDisplayName, deleteAccount, ensureAdmin, getAccount, linkGoogle, signInWithGoogle, updateProfile, validateHistoryItem, validatePatch } from './accounts';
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
