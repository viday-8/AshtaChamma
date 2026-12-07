import { NEEDS_GAME, ROUTES, pathFor, routeName, type RouteName } from './routes';

describe('Screen addresses', () => {
  it('every screen has its own address and it maps back to the same screen', () => {
    for (const name of Object.keys(ROUTES) as RouteName[]) {
      if (name === 'lobby') continue; // the lobby shares the online address (with ?room=)
      expect(routeName(ROUTES[name]), name).toBe(name);
    }
    expect(new Set(Object.values(ROUTES).filter((p) => p !== '/online')).size).toBe(Object.keys(ROUTES).length - 2);
  });

  it('ignores a trailing slash and says nothing for an unknown address', () => {
    expect(routeName('/rules/')).toBe('rules');
    expect(routeName('/nope')).toBeNull();
    expect(routeName('/')).toBe('home');
  });

  it('keeps the room code in the address for the lobby and the online game only', () => {
    expect(pathFor('lobby', 'ABC234')).toBe('/online?room=ABC234');
    expect(pathFor('game', 'ABC234')).toBe('/game?room=ABC234');
    expect(pathFor('rules', 'ABC234')).toBe('/rules');
    expect(pathFor('game')).toBe('/game');
  });

  it('game and lobby are the screens that cannot be rebuilt from the address alone', () => {
    expect(NEEDS_GAME).toEqual(['game', 'lobby']);
  });
});
