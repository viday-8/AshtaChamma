/**
 * The admin login. The server stores only a salted PBKDF2 hash of the password (as the secret
 * ADMIN_PASSWORD_HASH), never the password. A successful login returns a signed, expiring token.
 * Pure Web Crypto, so it works in a Worker and in tests.
 */
export const PBKDF2_ITERATIONS = 100_000; // the most Cloudflare Workers allow
export const TOKEN_LIFETIME_MS = 12 * 60 * 60 * 1000;

const enc = new TextEncoder();

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array {
  const pad = '='.repeat((4 - (text.length % 4)) % 4);
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toHex(bits);
}

/** Makes the stored form of a password: `pbkdf2$iterations$salt$hash`. */
export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iterations}$${toHex(salt)}$${await pbkdf2(password, salt, iterations)}`;
}

/** Compares in constant time, so the time taken does not give the answer away. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' || !iterations || !salt || !hash) return false;
  const n = Number(iterations);
  if (!Number.isInteger(n) || n < 1000 || n > 1_000_000) return false;
  return sameText(await pbkdf2(password, fromHex(salt), n), hash);
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export interface TokenPayload {
  user: string;
  exp: number;
  /** Who the token is for. Older admin tokens have no role: they are admin tokens. */
  role?: 'admin' | 'user';
  /** The account id (the admin's is 'admin'). */
  uid?: string;
}

export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const body = toBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${toBase64Url(sig)}`;
}

/** The payload of a genuine, unexpired token, or null. */
export async function verifyToken(token: string, secret: string, now: number = Date.now()): Promise<TokenPayload | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as TokenPayload;
    if (typeof payload.user !== 'string' || typeof payload.exp !== 'number' || payload.exp < now) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AdminEnv {
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD_HASH?: string;
  ADMIN_TOKEN_SECRET?: string;
}

export function adminConfigured(env: AdminEnv): boolean {
  return !!(env.ADMIN_USERNAME && env.ADMIN_PASSWORD_HASH && env.ADMIN_TOKEN_SECRET);
}

/** Checks a username and password against the secrets. Returns a token, or an error. */
export async function login(
  env: AdminEnv,
  username: string,
  password: string,
  now: number = Date.now(),
): Promise<{ ok: true; token: string; expiresAt: number; user: string } | { ok: false; error: string }> {
  if (!adminConfigured(env)) return { ok: false, error: 'Admin login is not set up on this server yet.' };
  // Always do the password work, so a wrong username takes as long as a wrong password.
  const passwordOk = await verifyPassword(password, env.ADMIN_PASSWORD_HASH!);
  const userOk = sameText(username.trim().toLowerCase(), env.ADMIN_USERNAME!.trim().toLowerCase());
  if (!passwordOk || !userOk) return { ok: false, error: 'That username or password is not right.' };
  const expiresAt = now + TOKEN_LIFETIME_MS;
  const user = env.ADMIN_USERNAME!;
  return { ok: true, token: await signToken({ user, exp: expiresAt, role: 'admin', uid: 'admin' }, env.ADMIN_TOKEN_SECRET!), expiresAt, user };
}

/** The person (admin or player) behind a request's Bearer token, or null. */
export async function sessionFromRequest(
  env: AdminEnv,
  request: Request,
  now: number = Date.now(),
): Promise<{ uid: string; role: 'admin' | 'user'; user: string } | null> {
  if (!env.ADMIN_TOKEN_SECRET) return null;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const payload = await verifyToken(token, env.ADMIN_TOKEN_SECRET, now);
  if (!payload) return null;
  const role = payload.role === 'user' ? 'user' : 'admin';
  return { uid: payload.uid ?? (role === 'admin' ? 'admin' : payload.user), role, user: payload.user };
}

/** The admin behind a request's Bearer token, or null. A player's token never opens admin pages. */
export async function adminFromRequest(env: AdminEnv, request: Request, now: number = Date.now()): Promise<string | null> {
  if (!adminConfigured(env)) return null;
  const session = await sessionFromRequest(env, request, now);
  return session && session.role === 'admin' ? session.user : null;
}

export const USER_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

/** The login token for a player's account (valid 30 days). */
export async function issueUserToken(secret: string, uid: string, now: number = Date.now()): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = now + USER_TOKEN_LIFETIME_MS;
  return { token: await signToken({ user: uid, exp: expiresAt, role: 'user', uid }, secret), expiresAt };
}

/** Slows down guessing: after 5 wrong tries from one address, wait 5 minutes. */
export class LoginThrottle {
  private tries = new Map<string, { count: number; until: number }>();
  static readonly MAX = 5;
  static readonly LOCK_MS = 5 * 60 * 1000;

  locked(key: string, now: number = Date.now()): boolean {
    const t = this.tries.get(key);
    return !!t && t.count >= LoginThrottle.MAX && t.until > now;
  }

  fail(key: string, now: number = Date.now()): void {
    const t = this.tries.get(key);
    const fresh = !t || t.until < now;
    this.tries.set(key, { count: fresh ? 1 : t!.count + 1, until: now + LoginThrottle.LOCK_MS });
  }

  clear(key: string): void {
    this.tries.delete(key);
  }
}
