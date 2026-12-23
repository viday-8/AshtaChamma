import { describe, expect, it } from 'vitest';
import { MemoryAccounts, registerUser } from './accounts';
import { MemoryCoins, credit, debit, getBalance, transfer } from './coins';
import { MemoryFriends, adminAddFriend, answerAsk, answerFriend, askCoins, cancelAsk, friendsView, removeFriend, requestFriend, searchPlayers, sendCoins } from './friends';
import { ADMIN_COINS, SEND_DAILY_CAP, WELCOME_COINS } from '../../src/net/coins';

function world() {
  const accounts = new MemoryAccounts();
  const c = { accounts, friends: new MemoryFriends(), coins: new MemoryCoins() };
  const make = (username: string) => {
    const r = registerUser(accounts, { username, passwordHash: 'x', displayName: username, contactEmail: null }, 1);
    if (!r.ok) throw new Error(r.error);
    return r.account.id;
  };
  return { c, make };
}
const befriend = (c: ReturnType<typeof world>['c'], a: string, b: string) => {
  requestFriend(c, a, c.accounts.byId(b)!.username, 1);
  answerFriend(c, b, c.accounts.byId(a)!.username, true, 2);
};

describe('the admin has unlimited coins', () => {
  it('shows the unlimited balance and is never charged or paid', () => {
    const s = new MemoryCoins();
    expect(getBalance(s, 'admin', 1)).toBe(ADMIN_COINS);
    expect(debit(s, 'admin', 500, 'r', 1)).toMatchObject({ ok: true, balance: ADMIN_COINS });
    expect(credit(s, 'admin', 500, 'prize', 'r', 1)).toMatchObject({ ok: true, balance: ADMIN_COINS });
    expect(getBalance(s, 'admin', 2)).toBe(ADMIN_COINS);
  });
  it('can send to a player without a limit, and the player gets the coins on top of the welcome gift', () => {
    const s = new MemoryCoins();
    expect(transfer(s, 'admin', 'u_x', 5000, 'a', 1).ok).toBe(true);
    expect(getBalance(s, 'u_x', 2)).toBe(WELCOME_COINS + 5000);
    expect(getBalance(s, 'admin', 2)).toBe(ADMIN_COINS);
  });
});

describe('sending coins', () => {
  it('moves coins once, even if the same request arrives twice', () => {
    const s = new MemoryCoins();
    expect(transfer(s, 'a', 'b', 100, 'k', 1)).toMatchObject({ ok: true, balance: WELCOME_COINS - 100 });
    expect(transfer(s, 'a', 'b', 100, 'k', 1)).toMatchObject({ ok: true, already: true });
    expect(getBalance(s, 'b', 2)).toBe(WELCOME_COINS + 100);
  });
  it('refuses too little, too much, yourself, and more than the daily cap', () => {
    const s = new MemoryCoins();
    expect(transfer(s, 'a', 'b', 5, 'k1', 1).ok).toBe(false);
    expect(transfer(s, 'a', 'b', 9999, 'k2', 1).ok).toBe(false);
    expect(transfer(s, 'a', 'a', 50, 'k3', 1).ok).toBe(false);
    credit(s, 'a', 5000, 'prize', 'p', 1);
    expect(transfer(s, 'a', 'b', SEND_DAILY_CAP, 'k4', 1).ok).toBe(true);
    expect(transfer(s, 'a', 'b', 10, 'k5', 2)).toMatchObject({ ok: false });
    expect(transfer(s, 'a', 'b', 10, 'k6', 25 * 60 * 60 * 1000).ok).toBe(true);
  });
});

describe('finding and adding friends', () => {
  it('finds players by the start of a username and never shows yourself', () => {
    const { c, make } = world();
    const me = make('asha');
    make('ashok');
    make('ravi');
    expect(searchPlayers(c, me, 'as').map((p) => p.username)).toEqual(['ashok']);
    expect(searchPlayers(c, me, 'a')).toEqual([]);
    expect(searchPlayers(c, me, 'ra v')).toEqual([]);
  });
  it('a request must be accepted before they are friends', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    expect(requestFriend(c, a, 'ravi', 1)).toMatchObject({ ok: true, relation: 'sent' });
    expect(friendsView(c, b, 2).incoming.map((p) => p.username)).toEqual(['asha']);
    expect(friendsView(c, a, 2).friends).toEqual([]);
    expect(searchPlayers(c, b, 'ash')[0].relation).toBe('received');
    expect(answerFriend(c, a, 'ravi', true, 2).ok).toBe(false); // the sender cannot accept their own request
    answerFriend(c, b, 'asha', true, 2);
    expect(friendsView(c, a, 3).friends.map((p) => p.username)).toEqual(['ravi']);
    expect(friendsView(c, b, 3).friends.map((p) => p.username)).toEqual(['asha']);
  });
  it('asking someone who already asked you makes you friends', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    requestFriend(c, a, 'ravi', 1);
    expect(requestFriend(c, b, 'asha', 2)).toMatchObject({ ok: true, relation: 'friend' });
  });
  it('unknown names and yourself are refused; removing ends the friendship', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    expect(requestFriend(c, a, 'nobody', 1).ok).toBe(false);
    expect(requestFriend(c, a, 'asha', 1).ok).toBe(false);
    befriend(c, a, b);
    removeFriend(c, b, 'asha');
    expect(friendsView(c, a, 3).friends).toEqual([]);
  });
});

describe('the admin sending coins', () => {
  it('can send to any player by username without being friends; a player cannot', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    expect(sendCoins(c, a, 'ravi', 50, 'p1', 1).ok).toBe(false);
    expect(sendCoins(c, 'admin', 'ravi', 5000, 'g1', 1)).toMatchObject({ ok: true, balance: ADMIN_COINS });
    expect(getBalance(c.coins, b, 2)).toBe(WELCOME_COINS + 5000);
    expect(searchPlayers(c, 'admin', 'as').map((p) => p.username)).toEqual(['asha']);
    expect(sendCoins(c, 'admin', 'nobody', 50, 'g2', 1).ok).toBe(false);
  });
});

describe('sending and borrowing between friends', () => {
  it('only friends can send or ask', () => {
    const { c, make } = world();
    const a = make('asha');
    make('ravi');
    expect(sendCoins(c, a, 'ravi', 50, 'r', 1).ok).toBe(false);
    expect(askCoins(c, a, 'ravi', 50, 'x', 1).ok).toBe(false);
  });
  it('a friend can send coins', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    befriend(c, a, b);
    // With exactly the welcome 500 a player cannot send yet: sending needs more than 500.
    expect(sendCoins(c, a, 'ravi', 120, 'r0', 3)).toMatchObject({ ok: false });
    credit(c.coins, a, 300, 'prize', 'win', 2);
    expect(sendCoins(c, a, 'ravi', 120, 'r', 3)).toMatchObject({ ok: true, balance: WELCOME_COINS + 300 - 120 });
    expect(getBalance(c.coins, b, 4)).toBe(WELCOME_COINS + 120);
    expect(friendsView(c, a, 4).sentToday).toBe(120);
  });
  it('the admin is a friend of a player only after the admin adds them, and the player sees "Admin"', () => {
    const { c, make } = world();
    const a = make('asha');
    expect(friendsView(c, a, 1).friends).toEqual([]);
    expect(adminAddFriend(c, 'asha', 2)).toEqual({ ok: true });
    expect(friendsView(c, a, 3).friends).toEqual([{ username: 'admin', displayName: 'Admin', admin: true }]);
    expect(adminAddFriend(c, 'nobody', 4).ok).toBe(false);
  });
  it('a borrow request moves coins only when the friend accepts, and only once', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    befriend(c, a, b);
    expect(askCoins(c, a, 'ravi', 200, 'ask1', 3).ok).toBe(true);
    expect(askCoins(c, a, 'ravi', 50, 'ask2', 3).ok).toBe(false); // one waiting request per friend
    expect(friendsView(c, b, 4).asksToMe[0]).toMatchObject({ username: 'asha', amount: 200, id: 'ask1' });
    expect(getBalance(c.coins, a, 4)).toBe(WELCOME_COINS);
    expect(answerAsk(c, a, 'ask1', true, 4).ok).toBe(false); // the borrower cannot approve their own request
    expect(answerAsk(c, b, 'ask1', true, 5)).toMatchObject({ ok: true, balance: WELCOME_COINS - 200 });
    expect(getBalance(c.coins, a, 6)).toBe(WELCOME_COINS + 200);
    expect(answerAsk(c, b, 'ask1', true, 6).ok).toBe(false);
    expect(getBalance(c.coins, a, 7)).toBe(WELCOME_COINS + 200);
  });
  it('a declined or cancelled request moves nothing; an old one runs out', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    befriend(c, a, b);
    askCoins(c, a, 'ravi', 100, 'x1', 3);
    answerAsk(c, b, 'x1', false, 4);
    expect(getBalance(c.coins, a, 5)).toBe(WELCOME_COINS);
    askCoins(c, a, 'ravi', 100, 'x2', 5);
    expect(cancelAsk(c, a, 'x2').ok).toBe(true);
    expect(answerAsk(c, b, 'x2', true, 6).ok).toBe(false);
    askCoins(c, a, 'ravi', 100, 'x3', 7);
    expect(answerAsk(c, b, 'x3', true, 8 * 24 * 60 * 60 * 1000).ok).toBe(false);
  });
  it('accepting a loan the lender cannot afford leaves the request waiting', () => {
    const { c, make } = world();
    const a = make('asha');
    const b = make('ravi');
    befriend(c, a, b);
    debit(c.coins, b, 495, 'bet', 3);
    askCoins(c, a, 'ravi', 100, 'y', 4);
    expect(answerAsk(c, b, 'y', true, 5).ok).toBe(false);
    expect(friendsView(c, b, 6).asksToMe).toHaveLength(1);
  });
});
