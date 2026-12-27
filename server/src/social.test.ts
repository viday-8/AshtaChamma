import { describe, expect, it } from 'vitest';
import { MemoryAccounts, recordGameWithRewards, registerUser } from './accounts';
import { MemoryCoins, getBalance } from './coins';
import { MemoryFriends, answerFriend, askCoins, friendsView, removeFriend, requestFriend, searchPlayers, sendCoins } from './friends';
import { MemorySocial, blockPlayer, blockedList, profileCard, recordGame, reportPlayer, unblockPlayer, type SocialCtx } from './social';

function world() {
  const accounts = new MemoryAccounts();
  const social = new MemorySocial();
  const c = { accounts, friends: new MemoryFriends(), coins: new MemoryCoins(), social };
  const sc: SocialCtx = {
    accounts, social,
    unfriend: (me, other) => { removeFriend(c, me, accounts.byId(other)!.username); },
    coins: (id) => getBalance(c.coins, id, 5),
    relation: (me, other) => { const l = c.friends.link(me, other); return !l ? 'none' : l.status === 'accepted' ? 'friend' : l.requester === me ? 'sent' : 'received'; },
  };
  const make = (username: string) => {
    const r = registerUser(accounts, { username, passwordHash: 'x', displayName: username.toUpperCase(), contactEmail: null }, 1);
    if (!r.ok) throw new Error(r.error);
    return r.account.id;
  };
  return { c, sc, make };
}

describe('blocking', () => {
  it('ends a friendship and stops requests, gifts and coin asks in both directions', () => {
    const { c, sc, make } = world();
    const a = make('anna'); const b = make('bala');
    requestFriend(c, a, 'bala', 1); answerFriend(c, b, 'anna', true, 2);
    expect(friendsView(c, a, 3).friends).toHaveLength(1);
    expect(blockPlayer(sc, a, 'bala', 4).ok).toBe(true);
    expect(friendsView(c, a, 5).friends).toHaveLength(0);
    expect(friendsView(c, b, 5).friends).toHaveLength(0);
    expect(requestFriend(c, a, 'bala', 6).ok).toBe(false);
    expect(requestFriend(c, b, 'anna', 6).ok).toBe(false);
    expect(sendCoins(c, b, 'anna', 50, 'k', 7).ok).toBe(false);
    expect(askCoins(c, b, 'anna', 50, 'i', 7).ok).toBe(false);
  });
  it('hides the blocker from the blocked player, and shows the blocked one as blocked', () => {
    const { c, sc, make } = world();
    const a = make('anna'); const b = make('bala');
    blockPlayer(sc, a, 'bala', 1);
    expect(searchPlayers(c, b, 'anna')).toEqual([]);
    expect(searchPlayers(c, a, 'bala')[0].relation).toBe('blocked');
    expect(profileCard(sc, b, 'anna').ok).toBe(false);
    expect(profileCard(sc, a, 'bala')).toMatchObject({ ok: true, card: { blocked: true } });
  });
  it('can be undone, and is listed', () => {
    const { c, sc, make } = world();
    const a = make('anna'); make('bala');
    blockPlayer(sc, a, 'bala', 1);
    expect(blockedList(sc, a).map((p) => p.username)).toEqual(['bala']);
    unblockPlayer(sc, a, 'bala');
    expect(blockedList(sc, a)).toEqual([]);
    expect(requestFriend(c, a, 'bala', 2).ok).toBe(true);
  });
  it('refuses to block yourself or an unknown name', () => {
    const { sc, make } = world();
    const a = make('anna');
    expect(blockPlayer(sc, a, 'anna', 1).ok).toBe(false);
    expect(blockPlayer(sc, a, 'nobody', 1).ok).toBe(false);
  });
});

describe('reporting', () => {
  it('stores a report with a reason and limits how many a player sends a day', () => {
    const { c, sc, make } = world();
    const a = make('anna'); make('bala');
    expect(reportPlayer(sc, a, 'bala', 'nonsense', '', 'r0', 1).ok).toBe(false);
    for (let i = 0; i < 5; i++) expect(reportPlayer(sc, a, 'bala', 'abuse', 'ABC234', `r${i}`, 10 + i).ok).toBe(true);
    expect(reportPlayer(sc, a, 'bala', 'abuse', '', 'r9', 20).ok).toBe(false);
    expect(c.social.allReports(10)).toHaveLength(5);
  });
});

describe('the profile card', () => {
  it('shows coins, games played, games won and how we are related', () => {
    const { c, sc, make } = world();
    const a = make('anna'); const b = make('bala');
    recordGame(c.social, [{ account: b, won: true }, { account: a, won: false }]);
    recordGame(c.social, [{ account: b, won: false }]);
    requestFriend(c, a, 'bala', 1);
    const r = profileCard(sc, a, 'bala');
    expect(r).toMatchObject({ ok: true, card: { username: 'bala', played: 2, won: 1, relation: 'sent', blocked: false } });
    expect(r.ok && r.card.coins).toBeGreaterThan(0);
  });
});

describe('XP', () => {
  it('adds up across games, never goes down, and is clamped for one game', () => {
    const s = new MemorySocial();
    recordGame(s, [{ account: 'a', won: true, xp: 40 }]);
    recordGame(s, [{ account: 'a', won: false, xp: -20 }, { account: 'b', won: false, xp: 99999 }]);
    expect(s.stats('a')).toEqual({ played: 2, won: 1, xp: 40, kills: 0, deaths: 0 });
    recordGame(s, [{ account: 'k', won: false, kills: 3, deaths: 1 }, { account: 'k', won: false, kills: 2, deaths: 4 }]);
    expect(s.stats('k')).toMatchObject({ kills: 5, deaths: 5 });
    expect(s.stats('b').xp).toBe(300);
    expect(s.stats('nobody').xp).toBe(0);
  });
});

describe('Level-up coins', () => {
  it('pays 500 coins for each level reached, once, and nothing for XP inside a level', () => {
    const s = new MemorySocial();
    const coins = new MemoryCoins();
    const base = getBalance(coins, 'p', 0);
    recordGameWithRewards(s, coins, [{ account: 'p', won: true, xp: 30 }], 1);
    expect(getBalance(coins, 'p', 2)).toBe(base);
    recordGameWithRewards(s, coins, [{ account: 'p', won: true, xp: 30 }], 3); // 60 XP: level 2
    expect(getBalance(coins, 'p', 4)).toBe(base + 500);
    recordGameWithRewards(s, coins, [{ account: 'p', won: true, xp: 150 }], 5); // 210 XP: levels 3 and 4 (level 3 starts at 115, level 4 at 195)
    expect(getBalance(coins, 'p', 6)).toBe(base + 500 + 1000);
  });
});
