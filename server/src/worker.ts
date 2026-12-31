import { SERVER_VERSION } from './version';
import type { CreateRoomResponse } from '../../src/net/protocol';
import type { RoomCreateRequest } from './roomCore';
import { GUEST_COINS, betProblem } from '../../src/net/coins';
import { LoginThrottle, TOKEN_LIFETIME_MS, adminFromRequest, issueUserToken, login, sessionFromRequest, signToken, type AdminEnv } from './adminAuth';
import { googleConfigured, verifyGoogleIdToken, type GoogleEnv } from './google';
import { PASSWORD_MAX, cleanEmail, cleanUsername, passwordProblem } from './accounts';
import { hashPassword, verifyPassword } from './adminAuth';
import type { Account, AuthResult } from '../../src/net/accountTypes';
import type { PlayerDetail, PlayerSummary } from '../../src/net/telemetryTypes';

export { GameRoom } from './GameRoom';
export { Presence } from './presence';
export { Telemetry } from './telemetry';
export { Accounts } from './accounts';
export { Catalog } from './catalog';

interface Env extends AdminEnv, GoogleEnv {
  ACCOUNTS: DurableObjectNamespace;
  GAME_ROOM: DurableObjectNamespace;
  PRESENCE: DurableObjectNamespace;
  TELEMETRY: DurableObjectNamespace;
  /** The built game (only in the deployed Worker; absent in local API development). */
  ASSETS?: Fetcher;
  CATALOG: DurableObjectNamespace;
}

const throttle = new LoginThrottle();
/** Reports and suggestions: a few an hour from one address, so nobody can flood the dashboard. */
const sendLog = new Map<string, number[]>();
const MAX_SENDS_PER_HOUR = 8;
const MAX_BODY_BYTES = 100_000;

const authLog = new Map<string, number[]>();
const MAX_AUTH_PER_HOUR = 30;

function authAllowed(ip: string, now: number): boolean {
  const recent = (authLog.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= MAX_AUTH_PER_HOUR) return false;
  recent.push(now);
  authLog.set(ip, recent);
  if (authLog.size > 5000) authLog.clear();
  return true;
}

function sendAllowed(ip: string, now: number): boolean {
  const recent = (sendLog.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= MAX_SENDS_PER_HOUR) return false;
  recent.push(now);
  sendLog.set(ip, recent);
  if (sendLog.size > 5000) sendLog.clear();
  return true;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alike characters
const ROOM_PATH = /^\/api\/rooms\/([A-Z2-9]{6})\/ws$/;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  });
}

function newRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** A private room's passcode: 6 characters, easy to read out loud. */
function newPasscode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/**
 * Reads the room the player set up. Standard: 2 to 4 players, all human. Team Up: 2 to 8 players
 * in a team layout (the layout is checked again in RoomCore).
 */
import { cleanTargetPoints, cleanTimerMinutes } from '../../src/game/points';
function parseOnline(body: unknown): RoomCreateRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const visibility = b.visibility === 'public' ? 'public' : 'private';
  if (b.mode === 'standard') {
    const players = Number(b.players);
    if (![2, 3, 4].includes(players)) return null;
    return { totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false, visibility, roomId: '', lobby: { players, teamSize: 1, teamMode: false, timerMinutes: cleanTimerMinutes(b.timerMinutes), targetPoints: cleanTargetPoints(b.targetPoints) } };
  }
  if (b.mode === 'team') {
    const players = Number(b.players);
    const teamSize = Number(b.teamSize);
    if (!Number.isInteger(players) || !Number.isInteger(teamSize)) return null;
    return { totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false, visibility, roomId: '', lobby: { players, teamSize, teamMode: true, timerMinutes: cleanTimerMinutes(b.timerMinutes), targetPoints: cleanTargetPoints(b.targetPoints) } };
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const ip = request.headers.get('cf-connecting-ip') ?? 'local';
    const telemetry = env.TELEMETRY.get(env.TELEMETRY.idFromName('global'));
    const toTelemetry = async (path: string, init?: RequestInit): Promise<Response> => {
      const res = await telemetry.fetch(`https://telemetry${path}`, init);
      return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', ...CORS } });
    };
    const readBody = async (): Promise<string | null> => {
      const text = await request.text();
      return text.length > MAX_BODY_BYTES ? null : text;
    };

    // Who is behind this request, if they are signed in as a player. Their login token proves it; the app's own words are not trusted.
    const playerOf = async (): Promise<string | null> => {
      const me = await sessionFromRequest(env, request);
      return me && me.role === 'user' && /^u_[a-f0-9]{24}$/.test(me.uid) ? me.uid : null;
    };
    // The account whose coins are used: a player, or the admin. A WebSocket cannot send headers, so its login token may come in ?auth=.
    const coinAccount = async (): Promise<string | null> => {
      const auth = url.searchParams.get('auth');
      const me = await sessionFromRequest(env, auth ? new Request(request.url, { headers: { authorization: `Bearer ${auth}` } }) : request);
      if (!me) return null;
      if (me.role === 'admin') return 'admin';
      return /^u_[a-f0-9]{24}$/.test(me.uid) ? me.uid : null;
    };
    const callCoins = async (payload: Record<string, unknown>): Promise<Response> =>
      env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).fetch('https://accounts/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    // True when the owner (admin) is the one signed in on this request.
    const ownerSignedIn = async (): Promise<boolean> => {
      const me = await sessionFromRequest(env, request);
      return !!me && me.role === 'admin';
    };
    const accountsStub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'));
    /** The name this player signs in with: their username, or their Google email. */
    const loginLabel = async (id: string): Promise<string> => {
      const res = await accountsStub.fetch('https://accounts/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'get', id }) });
      const a = (await res.json().catch(() => null)) as Account | null;
      if (!a) return 'player';
      return a.loginName && a.loginName !== 'Google' ? a.loginName : (a.googleEmail ?? a.displayName);
    };

    // A signed-in person who is still using the game gets a fresh token before theirs runs out, so they are not signed out mid-use.
    if (url.pathname === '/api/auth/refresh' && request.method === 'POST') {
      const me = await sessionFromRequest(env, request);
      if (!me || !env.ADMIN_TOKEN_SECRET) return json({ error: 'Please sign in again.' }, 401);
      if (me.role === 'admin') {
        const expiresAt = Date.now() + TOKEN_LIFETIME_MS;
        return json({ token: await signToken({ user: me.user, exp: expiresAt, role: 'admin', uid: 'admin' }, env.ADMIN_TOKEN_SECRET), expiresAt, user: me.user, role: 'admin' });
      }
      const fresh = await issueUserToken(env.ADMIN_TOKEN_SECRET, me.uid);
      return json({ ...fresh, user: me.uid, role: 'user' });
    }

    // Which version is deployed, so an older page can ask its player to reload.
    if (url.pathname === '/api/version' && request.method === 'GET') {
      return new Response(JSON.stringify({ version: SERVER_VERSION }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
    }
    // The list of emojis, phrases and voice clips (the admin manages it), and the clips the admin uploaded.
    const catalog = env.CATALOG.get(env.CATALOG.idFromName('global'));
    const callCatalog = async (payload: Record<string, unknown>): Promise<Response> =>
      catalog.fetch('https://catalog/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    if (url.pathname === '/api/catalog' && request.method === 'GET') {
      const res = await callCatalog({ op: 'list' });
      return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30', ...CORS } });
    }
    // The site theme everyone gets (empty unless the admin published one).
    if (url.pathname === '/api/site-theme' && request.method === 'GET') {
      const res = await callCatalog({ op: 'theme' });
      return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=15', ...CORS } });
    }
    const gifMatch = url.pathname.match(/^\/api\/catalog\/gif\/([A-Za-z0-9_.-]{1,40})$/);
    if (gifMatch && request.method === 'GET') {
      const res = await callCatalog({ op: 'gif', id: gifMatch[1] });
      if (!res.ok) return json({ error: 'No such GIF.' }, 404);
      return new Response(res.body, { headers: { 'content-type': res.headers.get('content-type') ?? 'image/gif', 'cache-control': 'public, max-age=31536000, immutable', ...CORS } });
    }
    const clipMatch = url.pathname.match(/^\/api\/clips\/(c_[a-f0-9]{16})$/);
    if (clipMatch && request.method === 'GET') {
      const res = await callCatalog({ op: 'clip', id: clipMatch[1] });
      if (!res.ok) return json({ error: 'No such clip.' }, 404);
      return new Response(res.body, { headers: { 'content-type': res.headers.get('content-type') ?? 'audio/mpeg', 'cache-control': 'public, max-age=86400, immutable', ...CORS } });
    }

    // How many visits the game has had in total: shown to everyone on the home screen.
    if (url.pathname === '/api/visits' && request.method === 'GET') return toTelemetry('/visits');

    // Usage events from the app: anonymous, small, and they never block the game.
    if (url.pathname === '/api/events' && request.method === 'POST') {
      const text = await readBody();
      if (text === null) return json({ error: 'Too big.' }, 413);
      const who = await playerOf();
      const owner = who ? false : await ownerSignedIn();
      return toTelemetry(`/event${who ? `?account=${who}` : owner ? '?staff=1' : ''}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
    }

    // A bug report or a suggestion from a player.
    if ((url.pathname === '/api/report' || url.pathname === '/api/suggestion') && request.method === 'POST') {
      if (!sendAllowed(ip, Date.now())) return json({ error: 'You have sent a few already. Please try again later.' }, 429);
      const text = await readBody();
      if (text === null) return json({ error: 'That is too big to send.' }, 413);
      // A signed-in player is named in the report; anyone else is a guest.
      const who = await playerOf();
      const tag = who ? `?account=${who}&name=${encodeURIComponent(await loginLabel(who))}` : '';
      return toTelemetry(`${url.pathname === '/api/report' ? '/report' : '/suggestion'}${tag}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
    }

    // ───── Player accounts: Google sign-in (email only), the profile, and saved game history ─────
    const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'));
    const callAccounts = async (payload: Record<string, unknown>): Promise<{ status: number; data: unknown }> => {
      const res = await accounts.fetch('https://accounts/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      return { status: res.status, data: await res.json().catch(() => null) };
    };
    const tokenFor = async (account: Account): Promise<{ token: string; expiresAt: number } | null> => {
      if (!env.ADMIN_TOKEN_SECRET) return null;
      if (account.role === 'admin') {
        // The admin account signs in with Google only after the admin has linked it from the profile.
        const expiresAt = Date.now() + TOKEN_LIFETIME_MS;
        return { token: await signToken({ user: account.loginName, exp: expiresAt, role: 'admin', uid: 'admin' }, env.ADMIN_TOKEN_SECRET), expiresAt };
      }
      return issueUserToken(env.ADMIN_TOKEN_SECRET, account.id);
    };

    if (url.pathname === '/api/auth/config' && request.method === 'GET') {
      return json({ googleClientId: googleConfigured(env) ? env.GOOGLE_CLIENT_ID : null });
    }

    // Whether an XP boost (double XP) is on, for the Home banner and the game screen.
    if (url.pathname === '/api/boost' && request.method === 'GET') {
      const r = await callAccounts({ op: 'boost' });
      return new Response(JSON.stringify(r.data), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=15', ...CORS } });
    }
    // The admin's announcement, when there is one.
    if (url.pathname === '/api/broadcast' && request.method === 'GET') {
      const r = await callAccounts({ op: 'broadcast' });
      return new Response(JSON.stringify(r.data), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=15', ...CORS } });
    }
    // Create an account with a username and password.
    if (url.pathname === '/api/auth/register' && request.method === 'POST') {
      if (!authAllowed(ip, Date.now())) return json({ error: 'Too many tries. Please wait a while.' }, 429);
      if (!env.ADMIN_TOKEN_SECRET) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown; displayName?: unknown; contactEmail?: unknown } | null;
      const username = cleanUsername(body?.username);
      // Every account keeps an email address (used only to reach the player about their account, never for spam).
      if (!cleanEmail(body?.contactEmail)) return json({ error: 'Add your email address.' }, 400);
      if (!username) return json({ error: 'A username is 3 to 20 letters, numbers, dots or underscores.' }, 400);
      const problem = passwordProblem(body?.password);
      if (problem) return json({ error: problem }, 400);
      // The admin's username is reserved.
      if (env.ADMIN_USERNAME && username === env.ADMIN_USERNAME.trim().toLowerCase()) return json({ error: 'That username is taken. Try another one.' }, 409);
      const passwordHash = await hashPassword(String(body?.password).slice(0, PASSWORD_MAX));
      const made = await callAccounts({ op: 'register', username, passwordHash, displayName: body?.displayName, contactEmail: body?.contactEmail });
      if (made.status !== 201) return json(made.data, made.status);
      const account = made.data as Account;
      const issued = await tokenFor(account);
      if (!issued) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      const result: AuthResult = { ...issued, account };
      return json(result, 201);
    }

    // Sign in with a username and password: the same form for players and for the admin.
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      if (throttle.locked(ip)) return json({ error: 'Too many tries. Wait a few minutes and try again.' }, 429);
      if (!env.ADMIN_TOKEN_SECRET) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
      const username = typeof body?.username === 'string' ? body.username.trim().slice(0, 80) : '';
      const password = typeof body?.password === 'string' ? body.password.slice(0, PASSWORD_MAX) : '';
      if (!username || !password) return json({ error: 'Enter your username and password.' }, 400);
      const wrong = () => {
        throttle.fail(ip);
        return json({ error: 'That username or password is not right.' }, 401);
      };
      // The admin signs in here too.
      if (env.ADMIN_USERNAME && username.toLowerCase() === env.ADMIN_USERNAME.trim().toLowerCase()) {
        const admin = await login(env, username, password);
        if (!admin.ok) return admin.error.includes('not set up') ? json({ error: admin.error }, 503) : wrong();
        throttle.clear(ip);
        const account = (await callAccounts({ op: 'admin', username: admin.user })).data as Account;
        return json({ token: admin.token, expiresAt: admin.expiresAt, account } satisfies AuthResult);
      }
      const found = await callAccounts({ op: 'credentials', username });
      const creds = found.status === 200 ? (found.data as { account: Account; passwordHash: string }) : null;
      // Do the password work even when the name is unknown, so the time taken does not give it away.
      const good = await verifyPassword(password, creds?.passwordHash ?? 'pbkdf2$100000$00000000000000000000000000000000$00');
      if (!creds || !good) return wrong();
      throttle.clear(ip);
      const issued = await tokenFor(creds.account);
      if (!issued) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      return json({ ...issued, account: creds.account } satisfies AuthResult);
    }

    if (url.pathname === '/api/auth/google' && request.method === 'POST') {
      if (!authAllowed(ip, Date.now())) return json({ error: 'Too many sign-in tries. Please wait a while.' }, 429);
      if (!env.ADMIN_TOKEN_SECRET) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      const body = (await request.json().catch(() => null)) as { idToken?: unknown; nonce?: unknown } | null;
      const checked = await verifyGoogleIdToken(String(body?.idToken ?? ''), String(body?.nonce ?? ''), env);
      if (!checked.ok) return json({ error: checked.error }, 401);
      const found = await callAccounts({ op: 'google', email: checked.email });
      const account = found.data as Account;
      const issued = await tokenFor(account);
      if (!issued) return json({ error: 'Sign-in is not set up on this server yet.' }, 503);
      const result: AuthResult = { ...issued, account };
      return json(result);
    }

    if (url.pathname.startsWith('/api/me')) {
      const me = await sessionFromRequest(env, request);
      if (!me) return json({ error: 'Please sign in again.' }, 401);
      if (url.pathname === '/api/me' && request.method === 'GET') {
        const r = await callAccounts({ op: 'get', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/profile' && request.method === 'POST') {
        const patch = await request.json().catch(() => null);
        const r = await callAccounts({ op: 'update', id: me.uid, patch });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/link-google' && request.method === 'POST') {
        if (!authAllowed(ip, Date.now())) return json({ error: 'Too many tries. Please wait a while.' }, 429);
        const body = (await request.json().catch(() => null)) as { idToken?: unknown; nonce?: unknown } | null;
        const checked = await verifyGoogleIdToken(String(body?.idToken ?? ''), String(body?.nonce ?? ''), env);
        if (!checked.ok) return json({ error: checked.error }, 401);
        const r = await callAccounts({ op: 'link', id: me.uid, email: checked.email });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/favourites' && request.method === 'GET') {
        const r = await callAccounts({ op: 'favourites', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/favourites' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { kind?: unknown; ids?: unknown } | null;
        const r = await callAccounts({ op: 'setFavourites', id: me.uid, kind: body?.kind, ids: body?.ids });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/layouts' && request.method === 'GET') {
        const r = await callAccounts({ op: 'layouts', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/layouts' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { layouts?: unknown } | null;
        const r = await callAccounts({ op: 'setLayouts', id: me.uid, layouts: body?.layouts });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/history' && request.method === 'GET') {
        const r = await callAccounts({ op: 'history', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/daily' && request.method === 'GET') {
        const r = await callAccounts({ op: 'daily', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/streak' && request.method === 'POST') {
        const r = await callAccounts({ op: 'streak', id: me.uid });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/practice' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { won?: unknown; xp?: unknown; kills?: unknown; deaths?: unknown } | null;
        const r = await callAccounts({ op: 'practice', id: me.uid, won: body?.won === true, xp: body?.xp, kills: body?.kills, deaths: body?.deaths });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/history' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { items?: unknown } | null;
        const r = await callAccounts({ op: 'addHistory', id: me.uid, items: Array.isArray(body?.items) ? body.items : [] });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/me/delete' && request.method === 'POST') {
        const r = await callAccounts({ op: 'delete', id: me.uid });
        return json(r.data, r.status);
      }
      return json({ error: 'Not found.' }, 404);
    }

    // The admin login. Everything under /api/admin/ except this needs the token it returns.
    if (url.pathname === '/api/admin/login' && request.method === 'POST') {
      if (throttle.locked(ip)) return json({ error: 'Too many tries. Wait a few minutes and try again.' }, 429);
      const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
      if (!body) return json({ error: 'Send the username and password.' }, 400);
      const username = typeof body.username === 'string' ? body.username.slice(0, 80) : '';
      const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
      const result = await login(env, username, password);
      if (!result.ok) {
        throttle.fail(ip);
        return json({ error: result.error }, result.error.includes('not set up') ? 503 : 401);
      }
      throttle.clear(ip);
      const account = (await callAccounts({ op: 'admin', username: result.user })).data;
      return json({ token: result.token, expiresAt: result.expiresAt, user: result.user, account });
    }

    if (url.pathname.startsWith('/api/admin/')) {
      const admin = await adminFromRequest(env, request);
      if (!admin) return json({ error: 'Please log in again.' }, 401);
      if (url.pathname === '/api/admin/me') return json({ user: admin });
      if (url.pathname === '/api/admin/summary' && request.method === 'POST') {
        const input = (await request.json().catch(() => ({}))) as { range?: string; from?: number; to?: number; tz?: number; bucket?: number };
        const counts = await env.PRESENCE.get(env.PRESENCE.idFromName('global'))
          .fetch('https://presence/counts')
          .then((r) => r.json())
          .catch(() => null);
        const res = await telemetry.fetch('https://telemetry/summary', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ range: input.range, from: input.from, to: input.to, tz: input.tz, bucket: input.bucket, live: counts }) });
        const summary = (await res.json().catch(() => null)) as { from?: number; registered?: unknown } | null;
        if (!res.ok || !summary) return json({ error: 'Could not load the numbers.' }, 500);
        // Registered players come from the accounts, not from the usage events.
        summary.registered = (await callAccounts({ op: 'stats', since: summary.from ?? 0, until: (summary as { to?: number }).to ?? Date.now() })).data;
        return json(summary);
      }
      if (url.pathname === '/api/admin/boost' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { hours?: unknown } | null;
        const r = await callAccounts({ op: 'setBoost', hours: body?.hours });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/admin/broadcast' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { text?: unknown; hours?: unknown } | null;
        const r = await callAccounts({ op: 'setBroadcast', text: body?.text, hours: body?.hours });
        return json(r.data, r.status);
      }
      if (url.pathname === '/api/admin/pulse') {
        const [presence, pulse, accounts] = await Promise.all([
          env.PRESENCE.get(env.PRESENCE.idFromName('global')).fetch('https://presence/counts').then((r) => r.json()).catch(() => null),
          telemetry.fetch('https://telemetry/pulse').then((r) => r.json()).catch(() => null),
          callAccounts({ op: 'adminLive' }).then((r) => r.data).catch(() => null),
        ]);
        return json({ at: Date.now(), presence, pulse, accounts });
      }
      if (url.pathname === '/api/admin/players') {
        const r = await callAccounts({ op: 'players' });
        if (r.status !== 200) return json(r.data, r.status);
        // Add the time each player really spent in games, and when they were last seen.
        const stats = (await telemetry.fetch('https://telemetry/playstats').then((x) => x.json()).catch(() => ({}))) as Record<string, { seconds: number; last: number }>;
        const list = (r.data as PlayerSummary[]).map((p) => ({ ...p, playSeconds: stats[p.id]?.seconds ?? 0, lastSeenAt: stats[p.id]?.last ?? null }));
        return json(list);
      }
      if (url.pathname === '/api/admin/player') {
        const id = url.searchParams.get('id') ?? '';
        const tz = Number(url.searchParams.get('tz') ?? 0);
        const [acc, activity] = await Promise.all([
          callAccounts({ op: 'get', id }),
          telemetry.fetch('https://telemetry/player', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, tz }) }).then((x) => x.json().catch(() => null)),
        ]);
        if (acc.status !== 200 || !activity || (activity as { error?: string }).error) return json({ error: 'Player not found.' }, 404);
        const a = acc.data as Account;
        const detail = {
          id: a.id,
          displayName: a.displayName,
          loginName: a.loginName,
          method: a.loginName === 'Google' ? 'google' : 'username',
          emails: [...new Set([a.googleEmail, a.contactEmail].filter((e): e is string => !!e))],
          createdAt: a.createdAt,
          ...(activity as object),
        } as PlayerDetail;
        return json(detail);
      }
      if (url.pathname === '/api/admin/player-history') {
        const r = await callAccounts({ op: 'playerHistory', id: url.searchParams.get('id') ?? '' });
        return json(r.data, r.status);
      }
      // The emojis, phrases and voice clips players can send: the admin adds, takes out and deletes them here.
      if (url.pathname === '/api/admin/catalog' && request.method === 'GET') {
        const res = await callCatalog({ op: 'adminList' });
        return json(await res.json().catch(() => null), res.status);
      }
      if (url.pathname === '/api/admin/catalog' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return json({ error: 'Nothing to do.' }, 400);
        const op = body.op;
        if (op !== 'addEmoji' && op !== 'addPhrase' && op !== 'setEnabled' && op !== 'delete' && op !== 'updateClip' && op !== 'setGif') return json({ error: 'Not found.' }, 404);
        const res = await callCatalog({ op, emoji: body.emoji, text: body.text, kind: body.kind, id: body.id, enabled: body.enabled, settings: body.settings, url: body.url, event: body.event, clipId: body.clipId });
        return json(await res.json().catch(() => null), res.status);
      }
      // The site theme: only the admin reads the setting or changes it.
      if (url.pathname === '/api/admin/site-theme' && request.method === 'GET') {
        const res = await callCatalog({ op: 'adminTheme' });
        return json(await res.json().catch(() => null), res.status);
      }
      if (url.pathname === '/api/admin/site-theme' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return json({ error: 'Nothing to do.' }, 400);
        const res = await callCatalog({ op: 'setTheme', theme: body.theme, published: body.published });
        return json(await res.json().catch(() => null), res.status);
      }
      if (url.pathname === '/api/admin/clips' && request.method === 'POST') {
        const text = await request.text();
        if (text.length > 1_000_000) return json({ error: 'That clip is too big.' }, 413);
        const clip = (() => {
          try {
            return JSON.parse(text);
          } catch {
            return null;
          }
        })();
        const res = await callCatalog({ op: 'addClip', clip });
        return json(await res.json().catch(() => null), res.status);
      }
      if (url.pathname === '/api/admin/reports') return toTelemetry('/reports');
      if (url.pathname === '/api/admin/suggestions') return toTelemetry('/suggestions');
      if (url.pathname === '/api/admin/status' && request.method === 'POST') {
        return toTelemetry('/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() });
      }
      return json({ error: 'Not found.' }, 404);
    }

    if (url.pathname === '/api/presence' && (request.method === 'GET' || request.method === 'POST')) {
      const stub = env.PRESENCE.get(env.PRESENCE.idFromName('global'));
      if (request.method === 'GET') {
        const res = await stub.fetch('https://presence/counts');
        return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', ...CORS } });
      }
      const res = await stub.fetch('https://presence/beat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: await request.text(),
      });
      return new Response(null, { status: res.status, headers: CORS });
    }

    // Play coins: the balance, and the reward for sharing the game.
    if (url.pathname === '/api/coins' && request.method === 'GET') {
      const me = await coinAccount();
      if (!me) return json({ error: 'Sign in to see your coins.' }, 401);
      const res = await callCoins({ op: 'coins', id: me });
      return json(await res.json(), res.status);
    }
    if (url.pathname === '/api/coins/invite' && request.method === 'POST') {
      const me = await coinAccount();
      if (!me) return json({ error: 'Sign in to earn coins for sharing.' }, 401);
      const res = await callCoins({ op: 'coinInvite', id: me });
      return json(await res.json(), res.status);
    }

    // Friends: search by username, friend requests, sending coins and asking a friend for coins. Players only.
    const friendRoutes: Record<string, { method: string; op: string }> = {
      '/api/friends': { method: 'GET', op: 'f:list' },
      '/api/friends/search': { method: 'GET', op: 'f:search' },
      '/api/friends/request': { method: 'POST', op: 'f:request' },
      '/api/friends/answer': { method: 'POST', op: 'f:answer' },
      '/api/friends/remove': { method: 'POST', op: 'f:remove' },
      '/api/friends/invite': { method: 'POST', op: 'f:invite' },
      '/api/friends/invite/answer': { method: 'POST', op: 'f:inviteAnswer' },
      '/api/friends/beat': { method: 'POST', op: 'f:beat' },
      '/api/friends/block': { method: 'POST', op: 'f:block' },
      '/api/friends/unblock': { method: 'POST', op: 'f:unblock' },
      '/api/friends/blocked': { method: 'GET', op: 'f:blocked' },
      '/api/friends/report': { method: 'POST', op: 'f:report' },
      '/api/friends/profile': { method: 'GET', op: 'f:profile' },
      '/api/coins/send': { method: 'POST', op: 'f:send' },
      '/api/coins/ask': { method: 'POST', op: 'f:ask' },
      '/api/coins/ask/answer': { method: 'POST', op: 'f:askAnswer' },
      '/api/coins/ask/cancel': { method: 'POST', op: 'f:askCancel' },
    };
    const friendRoute = friendRoutes[url.pathname];
    if (friendRoute && request.method === friendRoute.method) {
      // Players use all of these; the admin can only search and send coins (to any username, no friendship needed).
      const adminOnly = friendRoute.op === 'f:search' || friendRoute.op === 'f:send' || friendRoute.op === 'f:list' || friendRoute.op === 'f:request' || friendRoute.op === 'f:remove' || friendRoute.op === 'f:profile';
      const me = (await playerOf()) ?? (adminOnly && (await ownerSignedIn()) ? 'admin' : null);
      if (!me) {
        // A signed-in owner on a page that needs a player account is not "signed out": 403, so the page keeps the login.
        if (await ownerSignedIn()) return json({ error: 'This needs a player account.' }, 403);
        return json({ error: 'Sign in with a player account to use friends.' }, 401);
      }
      const text = friendRoute.method === 'POST' ? await readBody() : '{}';
      if (text === null) return json({ error: 'Too large.' }, 413);
      const parsed = (() => { try { return JSON.parse(text || '{}') as Record<string, unknown>; } catch { return {}; } })();
      const payload = { ...parsed, q: url.searchParams.get('q') ?? parsed.q, username: parsed.username ?? url.searchParams.get('username') ?? undefined, op: friendRoute.op, id: me };
      const res = await callCoins(payload);
      return json(await res.json(), res.status);
    }

    // What a room's bet is (shown on the join screen before anyone commits).
    const infoMatch = url.pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})\/info$/);
    if (infoMatch && request.method === 'GET') {
      const res = await env.GAME_ROOM.get(env.GAME_ROOM.idFromName(infoMatch[1])).fetch('https://room/info');
      return json(await res.json().catch(() => ({})), res.status);
    }

    // The rooms people can join: public and private (a private one needs its passcode to enter). Never carries a passcode.
    if (url.pathname === '/api/rooms' && request.method === 'GET') {
      const res = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).fetch('https://accounts/rpc', { method: 'POST', body: JSON.stringify({ op: 'roomList' }) });
      return json(await res.json().catch(() => ({ rooms: [] })), 200);
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Send the room settings as JSON.' }, 400);
      }
      const setup = parseOnline(body);
      if (!setup) return json({ error: 'Those room settings are not valid.' }, 400);

      // Only a signed-in player creates a room. A guest can still join one (with its code or link) and play for fun.
      const account = await coinAccount();
      if (!account) return json({ error: 'Sign in to create a room. You can still join a room with its code or link.' }, 403);
      // A standard room always has a bet, checked here against the creator's balance.
      let bet: { stake: number; guestRoom: boolean } | undefined;
      if (!setup.lobby?.teamMode) {
        const stake = (body as { bet?: unknown }).bet;
        const balance = ((await (await callCoins({ op: 'coins', id: account })).json().catch(() => null)) as { balance?: number } | null)?.balance ?? 0;
        const problem = betProblem(stake, { guest: false, balance });
        if (problem) return json({ error: problem }, 400);
        bet = { stake: stake as number, guestRoom: false };
      }
      const roomId = newRoomCode();
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomId));
      const passcode = setup.visibility === 'public' ? undefined : newPasscode();
      const create: RoomCreateRequest = { ...setup, roomId, ...(bet ? { bet } : {}), ...(passcode ? { passcode } : {}) };
      let res: Response;
      try {
        res = await stub.fetch('https://room/create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(create),
        });
      } catch (e) {
        // Report the failure as a readable JSON reply (with CORS headers), not a bare network error.
        console.error('Room create failed', e);
        return json({ error: 'The room server failed to create the room. Try again in a moment.' }, 500);
      }
      if (!res.ok) {
        const detail = (await res.json().catch(() => null)) as { error?: string } | null;
        return json({ error: detail?.error ?? 'Could not create the room.' }, res.status);
      }
      const out: CreateRoomResponse = { roomId, ...(passcode ? { passcode } : {}) };
      return json(out, 201);
    }

    const match = url.pathname.match(ROOM_PATH);
    if (match) {
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(match[1]));
      // The room learns who this is from the Worker (a verified login), never from the page: any header the page sent is dropped.
      const forward = new Request('https://room/ws', request);
      forward.headers.delete('x-player-id');
      const account = await coinAccount();
      if (account) forward.headers.set('x-player-id', account);
      return stub.fetch(forward);
    }

    // A page address (/rules, /settings, /team-up/choose ...): hand back the game's page, and the game shows that screen.
    // Addresses that look like a file (/missing.js) stay a real "not found".
    if (env.ASSETS && (request.method === 'GET' || request.method === 'HEAD') && !url.pathname.startsWith('/api/') && !/\.[A-Za-z0-9]+$/.test(url.pathname)) {
      return env.ASSETS.fetch(new Request(new URL('/', url).toString(), request));
    }

    return json({ error: 'Not found.' }, 404);
  },
};
