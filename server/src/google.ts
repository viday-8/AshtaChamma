import { fromBase64Url } from './adminAuth';

/**
 * Checks a "Sign in with Google" ID token and returns the person's email, and nothing else.
 *
 * The app asks Google for the `openid email` scope only, so the token holds no name or picture. Even
 * so, this code reads only the email (and whether Google has verified it): every other claim is
 * ignored and never stored.
 *
 * The token is checked properly: the signature against Google's public keys, who issued it, that it
 * was made for this app's client id, that it has not expired, and that its nonce is the one the app
 * made for this sign-in (so an old token cannot be replayed).
 */
export interface GoogleEnv {
  /** The OAuth client id from Google Cloud (public; not a secret). */
  GOOGLE_CLIENT_ID?: string;
  /** Only for tests: where to get the public keys. Normally Google's own address. */
  GOOGLE_JWKS_URL?: string;
}

const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const KEY_CACHE_MS = 60 * 60 * 1000;

type Jwk = JsonWebKey & { kid?: string };
let cache: { url: string; at: number; keys: Jwk[] } | null = null;

/** `fresh` asks for the keys again, ignoring the saved copy (Google changes its keys now and then). */
export type KeyLoader = (url: string, fresh?: boolean) => Promise<Jwk[]>;

async function loadKeys(url: string, fresh = false): Promise<Jwk[]> {
  if (!fresh && cache && cache.url === url && Date.now() - cache.at < KEY_CACHE_MS) return cache.keys;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not get the Google keys.');
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = body.keys ?? [];
  cache = { url, at: Date.now(), keys };
  return keys;
}

function parts(token: string): { header: Record<string, unknown>; payload: Record<string, unknown>; signed: string; signature: Uint8Array } | null {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const dec = new TextDecoder();
    return {
      header: JSON.parse(dec.decode(fromBase64Url(h))) as Record<string, unknown>,
      payload: JSON.parse(dec.decode(fromBase64Url(p))) as Record<string, unknown>,
      signed: `${h}.${p}`,
      signature: fromBase64Url(s),
    };
  } catch {
    return null;
  }
}

export function googleConfigured(env: GoogleEnv): boolean {
  return !!env.GOOGLE_CLIENT_ID;
}

export async function verifyGoogleIdToken(
  idToken: string,
  nonce: string,
  env: GoogleEnv,
  now: number = Date.now(),
  loader: KeyLoader = loadKeys,
): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  if (!googleConfigured(env)) return { ok: false, error: 'Google sign-in is not set up on this server yet.' };
  const bad = { ok: false as const, error: 'Google sign-in could not be checked. Please try again.' };
  if (!idToken || idToken.length > 4000 || !nonce || nonce.length > 200) return bad;
  const t = parts(idToken);
  if (!t || t.header.alg !== 'RS256' || typeof t.header.kid !== 'string') return bad;

  // Check the signature with the saved keys; if that fails, get Google's keys again once (they may have changed).
  const url = env.GOOGLE_JWKS_URL || GOOGLE_JWKS;
  const signedBy = async (fresh: boolean): Promise<boolean> => {
    try {
      const keys = await loader(url, fresh);
      const jwk = keys.find((k) => k.kid === t.header.kid);
      if (!jwk) return false;
      const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, t.signature, new TextEncoder().encode(t.signed));
    } catch {
      return false;
    }
  };
  if (!(await signedBy(false)) && !(await signedBy(true))) return bad;

  const c = t.payload;
  const exp = typeof c.exp === 'number' ? c.exp * 1000 : 0;
  if (!ISSUERS.includes(String(c.iss)) || c.aud !== env.GOOGLE_CLIENT_ID || exp < now) return bad;
  if (c.nonce !== nonce) return bad;
  if (c.email_verified !== true && c.email_verified !== 'true') return { ok: false, error: 'That Google email is not verified.' };
  const email = typeof c.email === 'string' ? c.email.trim().toLowerCase() : '';
  if (!/^[^\s@]{1,64}@[^\s@]{1,255}$/.test(email) || email.length > 254) return bad;
  return { ok: true, email };
}
