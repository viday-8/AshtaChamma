/** The numbers the admin's home screen polls for, and the live "commentary" lines made from how they change. */
export interface PulseData {
  at: number;
  presence: { total: number; local: number; teamLocal: number; online: number; teamOnline: number } | null;
  pulse: {
    visitors: number;
    signedIn: number;
    guests: number;
    inGame: { total: number; online: number; vsBots: number; passAndPlay: number };
    gamesStarted15m: number;
    gamesFinished15m: number;
    recent: { ts: number; type: 'game_start' | 'game_over'; mode: string; players: number; humans: number }[];
  } | null;
  accounts: { registered: number; joinedToday: number; online: number; lobby: number; playing: number } | null;
}

export interface CommentaryLine {
  key: string;
  at: number;
  /** English text with {tokens}; shown through t(). */
  text: string;
  vars: Record<string, string | number>;
  tone: 'info' | 'good' | 'game';
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const kindOf = (mode: string, humans: number) => (mode === 'online' ? 'online' : humans <= 1 ? 'bot' : 'pass-and-play');

/** The first look: a short summary of how things stand. */
export function openingLines(d: PulseData): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const at = d.at;
  const p = d.pulse;
  if (p) {
    out.push({ key: `o-site-${at}`, at, tone: 'info', text: p.visitors === 0 ? 'Quiet right now: nobody else is on the site.' : '{n} on the site now: {signed} signed in, {guests} guests.', vars: { n: p.visitors, signed: p.signedIn, guests: p.guests } });
    if (p.inGame.total > 0) out.push({ key: `o-game-${at}`, at, tone: 'game', text: '{n} in a game: {online} online, {bots} against bots, {pass} pass and play.', vars: { n: p.inGame.total, online: p.inGame.online, bots: p.inGame.vsBots, pass: p.inGame.passAndPlay } });
  }
  if (d.accounts) {
    out.push({ key: `o-reg-${at}`, at, tone: 'info', text: '{n} registered players, {today} joined in the last 24 hours.', vars: { n: d.accounts.registered, today: d.accounts.joinedToday } });
    if (d.accounts.online + d.accounts.lobby + d.accounts.playing > 0) out.push({ key: `o-acc-${at}`, at, tone: 'info', text: 'Registered players on the game: {on} browsing, {lobby} in a lobby, {play} playing.', vars: { on: d.accounts.online, lobby: d.accounts.lobby, play: d.accounts.playing } });
  }
  return out;
}

/** What changed between two looks, in the voice of a commentator. */
export function commentate(prev: PulseData, cur: PulseData): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const at = cur.at;
  const add = (key: string, text: string, vars: CommentaryLine['vars'], tone: CommentaryLine['tone'] = 'info') => out.push({ key: `${key}-${at}`, at, text, vars, tone });
  const a = prev.pulse;
  const b = cur.pulse;
  if (a && b) {
    if (b.guests > a.guests) add('g+', plural(b.guests - a.guests, 'A new guest dropped in. {n} on the site now.', '{d} new guests dropped in. {n} on the site now.'), { n: b.visitors, d: b.guests - a.guests });
    if (b.signedIn > a.signedIn) add('s+', plural(b.signedIn - a.signedIn, 'A registered player came online. {n} on the site now.', '{d} registered players came online. {n} on the site now.'), { n: b.visitors, d: b.signedIn - a.signedIn }, 'good');
    if (b.visitors < a.visitors) add('v-', plural(a.visitors - b.visitors, 'One visitor left. {n} on the site now.', '{d} visitors left. {n} on the site now.'), { n: b.visitors, d: a.visitors - b.visitors });
    const seen = new Set(a.recent.map((r) => `${r.ts}${r.type}`));
    for (const r of b.recent) {
      if (seen.has(`${r.ts}${r.type}`)) continue;
      const kind = kindOf(r.mode, r.humans);
      if (r.type === 'game_start') add(`gs${r.ts}`, kind === 'online' ? 'An online game just started with {players} seats. {n} in games now.' : kind === 'bot' ? 'Someone just started a game against bots. {n} in games now.' : 'A pass and play game just started on one device. {n} in games now.', { players: r.players, n: b.inGame.total }, 'game');
      else add(`go${r.ts}`, kind === 'online' ? 'An online game just finished. {n} still in games.' : kind === 'bot' ? 'A game against bots just finished. {n} still in games.' : 'A pass and play game just finished. {n} still in games.', { n: b.inGame.total }, 'game');
    }
  }
  if (prev.accounts && cur.accounts) {
    if (cur.accounts.registered > prev.accounts.registered) add('reg', 'A new player just registered. {n} registered now.', { n: cur.accounts.registered }, 'good');
    if (cur.accounts.lobby > prev.accounts.lobby) add('lobby', '{n} registered players waiting in a lobby.', { n: cur.accounts.lobby }, 'game');
  }
  return out;
}
