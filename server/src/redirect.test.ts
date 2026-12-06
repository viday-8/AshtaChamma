import { describe, expect, it } from 'vitest';
import worker, { redirectTarget } from './redirect';

describe('Old address redirect', () => {
  it('keeps the path and query on the new address', () => {
    expect(redirectTarget('https://old.example.workers.dev/room/ABC?x=1', 'https://new.example.workers.dev/')).toBe(
      'https://new.example.workers.dev/room/ABC?x=1',
    );
  });

  it('sends pages with 301 and other calls with 308', async () => {
    const env = { NEW_ORIGIN: 'https://new.example.workers.dev' };
    const page = await worker.fetch(new Request('https://old.example.workers.dev/'), env);
    expect(page.status).toBe(301);
    expect(page.headers.get('location')).toBe('https://new.example.workers.dev/');
    const post = await worker.fetch(new Request('https://old.example.workers.dev/api/x', { method: 'POST' }), env);
    expect(post.status).toBe(308);
  });

  it('says so if the new address was never set', async () => {
    expect((await worker.fetch(new Request('https://old.example.workers.dev/'), {})).status).toBe(500);
  });
});
