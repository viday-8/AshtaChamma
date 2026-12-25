import { strongestTyping, TYPING_BEAT_MS, type TypingKind } from '../net/chat';
import type { GameTransport } from '../net/transport';

/**
 * What this player is doing in the chat, told to the others ("typing…", "speaking…", "reacting…").
 * Several parts of the screen can be busy at once (the chat box, the mic, the reaction tray); this keeps
 * one signal for the room: the strongest of them, sent when it changes and repeated every couple of
 * seconds while it lasts, so the others' indicator fades by itself if this player's connection drops.
 */
export class TypingSignal {
  private sources = new Map<string, TypingKind | null>();
  private sent: TypingKind | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;

  constructor(private transport: GameTransport) {}

  set(source: string, kind: TypingKind | null): void {
    if (kind === null) this.sources.delete(source);
    else this.sources.set(source, kind);
    this.sync();
  }

  private sync(): void {
    const kind = strongestTyping([...this.sources.values()]);
    if (kind !== this.sent) {
      this.sent = kind;
      this.transport.sendTyping?.(kind);
    }
    if (kind && !this.beat) this.beat = setInterval(() => this.transport.sendTyping?.(this.sent), TYPING_BEAT_MS);
    if (!kind && this.beat) {
      clearInterval(this.beat);
      this.beat = null;
    }
  }
}

const signals = new WeakMap<GameTransport, TypingSignal>();

/** The one signal for this room's connection. */
export function typingSignalFor(transport: GameTransport): TypingSignal {
  let s = signals.get(transport);
  if (!s) {
    s = new TypingSignal(transport);
    signals.set(transport, s);
  }
  return s;
}
