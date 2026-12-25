/**
 * One voice at a time, for voice reactions and voice messages together. A new one never cuts the one that is
 * playing: it waits its turn and starts when the current one has finished. (Short, fixed list: if many pile
 * up, the oldest waiting ones are dropped, so the table is never talking about something from a minute ago.)
 */
export const MAX_WAITING = 5;

interface Job {
  start: (done: () => void) => (() => void) | void;
  /** Stops it early (the watchdog, or its owner went away). */
  stop?: () => void;
  /** If it has not finished by then it is cut, so one stuck clip cannot block the line for ever. */
  maxMs: number;
  onDrop?: () => void;
  finish?: () => void;
}

const waiting: Job[] = [];
let running: Job | null = null;

function pump(): void {
  if (running || waiting.length === 0) return;
  const job = waiting.shift()!;
  running = job;
  let ended = false;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  const done = () => {
    if (ended) return;
    ended = true;
    if (watchdog) clearTimeout(watchdog);
    if (running === job) running = null;
    pump();
  };
  job.finish = done;
  watchdog = setTimeout(() => {
    job.stop?.();
    done();
  }, job.maxMs);
  try {
    job.stop = job.start(done) ?? undefined;
  } catch {
    done();
  }
}

/** Puts a voice in the line. `start` must call `done` when it has finished (or failed); it may return a function that stops it early. */
export function enqueueAudio(start: Job['start'], maxMs = 15000, onDrop?: () => void): { cancel: () => void } {
  const job: Job = { start, maxMs, onDrop };
  while (waiting.length >= MAX_WAITING) waiting.shift()?.onDrop?.();
  waiting.push(job);
  pump();
  return {
    cancel() {
      const at = waiting.indexOf(job);
      if (at >= 0) { waiting.splice(at, 1); return; }
      if (running === job) {
        job.stop?.();
        job.finish?.();
      }
    },
  };
}

/** True while a voice is playing or waiting. */
export function audioBusy(): boolean {
  return running !== null || waiting.length > 0;
}

/** For tests. */
export function resetAudioQueue(): void {
  waiting.length = 0;
  running = null;
}
