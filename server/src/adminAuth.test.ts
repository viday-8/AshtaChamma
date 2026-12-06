import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { LoginThrottle, adminFromRequest, hashPassword, login, signToken, verifyPassword, verifyToken } from './adminAuth';

const SECRET = 'test-secret-value';

describe('Admin password', () => {
  it('is stored as a salted hash, never as the password', async () => {
    const a = await hashPassword('correct horse', 2000);
    const b = await hashPassword('correct horse', 2000);
    expect(a).not.toContain('correct horse');
    expect(a).not.toBe(b); // a fresh salt each time
    expect(await verifyPassword('correct horse', a)).toBe(true);
    expect(await verifyPassword('wrong', a)).toBe(false);
  });

  it('refuses a stored value in the wrong form', async () => {
    expect(await verifyPassword('x', 'plain')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$5$aa$bb')).toBe(false);
  });
});

describe('Admin token', () => {
  it('is accepted until it expires and refused if changed', async () => {
    const token = await signToken({ user: 'viday', exp: 1000 }, SECRET);
    expect((await verifyToken(token, SECRET, 500))?.user).toBe('viday');
    expect(await verifyToken(token, SECRET, 2000)).toBeNull();
    expect(await verifyToken(token, 'another-secret', 500)).toBeNull();
    const sig = token.split('.')[1];
    const forged = `${btoa(JSON.stringify({ user: 'viday', exp: 9e12 })).replace(/=+$/, '')}.${sig}`;
    expect(await verifyToken(forged, SECRET, 500)).toBeNull();
  });
});

describe('Admin login', () => {
  it('says so when the server has no admin set up', async () => {
    const r = await login({}, 'a', 'b');
    expect(r.ok).toBe(false);
  });

  it('gives a token for the right username and password only, and the token opens admin requests', async () => {
    const env = { ADMIN_USERNAME: 'Viday', ADMIN_PASSWORD_HASH: await hashPassword('s3cret', 2000), ADMIN_TOKEN_SECRET: SECRET };
    expect((await login(env, 'viday', 'nope')).ok).toBe(false);
    expect((await login(env, 'someone', 's3cret')).ok).toBe(false);
    const ok = await login(env, ' viday ', 's3cret');
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const request = new Request('https://x/api/admin/summary', { headers: { authorization: `Bearer ${ok.token}` } });
    expect(await adminFromRequest(env, request)).toBe('Viday');
    expect(await adminFromRequest(env, new Request('https://x/'))).toBeNull();
  });
});

describe('The setup script', () => {
  it('makes hashes that the server accepts', async () => {
    // The same recipe as scripts/admin-setup.mjs.
    const salt = randomBytes(16);
    const hash = pbkdf2Sync('a long password', salt, 100_000, 32, 'sha256');
    const stored = `pbkdf2$100000$${salt.toString('hex')}$${hash.toString('hex')}`;
    expect(await verifyPassword('a long password', stored)).toBe(true);
    expect(await verifyPassword('another one', stored)).toBe(false);
  });
});

describe('Login throttle', () => {
  it('locks an address after five wrong tries and lets a good login clear it', () => {
    const t = new LoginThrottle();
    for (let i = 0; i < 5; i++) t.fail('1.2.3.4', 1000);
    expect(t.locked('1.2.3.4', 2000)).toBe(true);
    expect(t.locked('5.6.7.8', 2000)).toBe(false);
    expect(t.locked('1.2.3.4', 1000 + LoginThrottle.LOCK_MS + 1)).toBe(false);
    t.clear('1.2.3.4');
    expect(t.locked('1.2.3.4', 2000)).toBe(false);
  });
});
