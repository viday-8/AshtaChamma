import { enqueueAudio, resetAudioQueue, MAX_WAITING } from './audioQueue';

describe('The voice line', () => {
  beforeEach(() => { resetAudioQueue(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it('plays one at a time, and a new voice waits for the one playing to finish', () => {
    const log: string[] = [];
    let finishA: () => void = () => {};
    enqueueAudio((done) => { log.push('A starts'); finishA = done; });
    enqueueAudio((done) => { log.push('B starts'); done(); });
    expect(log).toEqual(['A starts']); // B did not cut A off
    finishA();
    expect(log).toEqual(['A starts', 'B starts']);
  });

  it('keeps the order across many', () => {
    const log: string[] = [];
    const finish: (() => void)[] = [];
    for (const n of ['1', '2', '3']) enqueueAudio((done) => { log.push(n); finish.push(done); });
    expect(log).toEqual(['1']);
    finish[0](); expect(log).toEqual(['1', '2']);
    finish[1](); expect(log).toEqual(['1', '2', '3']);
  });

  it('drops the oldest waiting voices when too many pile up', () => {
    const started: number[] = [];
    const dropped: number[] = [];
    const finish: (() => void)[] = [];
    for (let i = 0; i < MAX_WAITING + 5; i++) enqueueAudio((done) => { started.push(i); finish.push(done); }, 15000, () => dropped.push(i));
    expect(started).toEqual([0]);
    expect(dropped.length).toBe(4);
    expect(dropped).toEqual([1, 2, 3, 4]);
  });

  it('does not let one stuck clip block the line for ever', () => {
    const log: string[] = [];
    enqueueAudio(() => { log.push('stuck'); }, 3000);
    enqueueAudio((done) => { log.push('next'); done(); });
    expect(log).toEqual(['stuck']);
    vi.advanceTimersByTime(3100);
    expect(log).toEqual(['stuck', 'next']);
  });

  it('can take a waiting voice out of the line, or stop the one playing', () => {
    const log: string[] = [];
    let stopped = false;
    const a = enqueueAudio(() => { log.push('A'); return () => { stopped = true; }; });
    const b = enqueueAudio((done) => { log.push('B'); done(); });
    const c = enqueueAudio((done) => { log.push('C'); done(); });
    b.cancel();
    a.cancel();
    expect(stopped).toBe(true);
    expect(log).toEqual(['A', 'C']);
    c.cancel();
  });
});
