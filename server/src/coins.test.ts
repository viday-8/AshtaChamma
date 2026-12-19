import { MemoryCoins, claimInvite, credit, debit, getBalance } from './coins';
import { betProblem, splitPot, INVITE_COOLDOWN_MS, INVITE_REWARD, WELCOME_COINS } from '../../src/net/coins';

describe('The coin ledger', () => {
  it('a new account starts with the welcome coins, once', () => {
    const s = new MemoryCoins();
    expect(getBalance(s, 'a', 1)).toBe(WELCOME_COINS);
    expect(getBalance(s, 'a', 2)).toBe(WELCOME_COINS);
  });

  it('a stake is taken once, and never below zero', () => {
    const s = new MemoryCoins();
    expect(debit(s, 'a', 100, 'room1:0', 1)).toMatchObject({ ok: true, balance: 400 });
    expect(debit(s, 'a', 100, 'room1:0', 2)).toMatchObject({ ok: true, balance: 400, already: true });
    expect(debit(s, 'a', 450, 'room2:0', 3)).toMatchObject({ ok: false, balance: 400 });
    expect(getBalance(s, 'a', 4)).toBe(400);
  });

  it('a prize or refund is paid once even if asked twice', () => {
    const s = new MemoryCoins();
    debit(s, 'a', 100, 'r:0', 1);
    credit(s, 'a', 200, 'prize', 'r:0', 2);
    credit(s, 'a', 200, 'prize', 'r:0', 3);
    expect(getBalance(s, 'a', 4)).toBe(600);
    credit(s, 'a', 100, 'refund', 'r:0', 5);
    expect(getBalance(s, 'a', 6)).toBe(700);
  });

  it('the invite reward comes once per cooldown', () => {
    const s = new MemoryCoins();
    expect(claimInvite(s, 'a', 1000)).toMatchObject({ ok: true, balance: WELCOME_COINS + INVITE_REWARD });
    const again = claimInvite(s, 'a', 2000);
    expect(again.ok).toBe(false);
    expect(claimInvite(s, 'a', 1000 + INVITE_COOLDOWN_MS)).toMatchObject({ ok: true });
  });
});

describe('Bets and the pot', () => {
  it('checks the bet', () => {
    expect(betProblem(10, { guest: false, balance: 500 })).toBeNull();
    expect(betProblem(9, { guest: false, balance: 500 })).toMatch(/smallest/);
    expect(betProblem(100.5, { guest: false })).toMatch(/whole/);
    expect(betProblem(101, { guest: true })).toMatch(/account/);
    expect(betProblem(100, { guest: true })).toBeNull();
    expect(betProblem(600, { guest: false, balance: 500 })).toMatch(/enough/);
  });

  it('two players: the winner takes the whole pot', () => {
    expect(splitPot(200, [1, 0], 2)).toEqual({ 1: 200 });
  });

  it('three or four players: 60% to first, the rest to second, nothing to the others', () => {
    expect(splitPot(300, [2, 0, 1], 3)).toEqual({ 2: 180, 0: 120 });
    expect(splitPot(405, [3, 1, 0, 2], 4)).toEqual({ 3: 243, 1: 162 });
    // every coin is paid out
    const p = splitPot(333, [0, 1, 2], 3);
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBe(333);
  });
});
