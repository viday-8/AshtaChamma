import { cleanChatText, CHAT_MAX_LENGTH } from './chat';

describe('Chat text', () => {
  it('is tidied: trimmed, single spaces, and limited in length', () => {
    expect(cleanChatText('   hello    there  ')).toBe('hello there');
    expect(cleanChatText('   ')).toBe('');
    expect(cleanChatText('x'.repeat(CHAT_MAX_LENGTH + 20))).toHaveLength(CHAT_MAX_LENGTH);
  });
});

import { cleanVoice, VOICE_MAX_MS, VOICE_MAX_B64 } from './chat';
describe('Voice notes', () => {
  const data = 'A'.repeat(400);
  it('accepts a short clip of a known audio type', () => {
    expect(cleanVoice({ mime: 'audio/mp4;codecs=mp4a.40.2', ms: 4200, data })).toEqual({ mime: 'audio/mp4;codecs=mp4a.40.2', ms: 4200, data });
    expect(cleanVoice({ mime: 'audio/webm;codecs=opus', ms: VOICE_MAX_MS + 400, data })?.ms).toBe(VOICE_MAX_MS); // timing slack is trimmed to 10 s
  });
  it('refuses anything else: other types, too long, too tiny, too big, not base64', () => {
    expect(cleanVoice({ mime: 'text/html', ms: 3000, data })).toBeNull();
    expect(cleanVoice({ mime: 'audio/webm', ms: VOICE_MAX_MS + 5000, data })).toBeNull();
    expect(cleanVoice({ mime: 'audio/webm', ms: 50, data })).toBeNull();
    expect(cleanVoice({ mime: 'audio/webm', ms: 3000, data: 'A'.repeat(VOICE_MAX_B64 + 1) })).toBeNull();
    expect(cleanVoice({ mime: 'audio/webm', ms: 3000, data: '<script>'.repeat(30) })).toBeNull();
    expect(cleanVoice(null)).toBeNull();
    expect(cleanVoice({ mime: 'audio/webm', ms: 'x', data })).toBeNull();
  });
});

import { cleanTyping, strongestTyping } from './chat';
describe('Typing signals', () => {
  it('accepts the three kinds and null, nothing else', () => {
    expect(cleanTyping('text')).toBe('text');
    expect(cleanTyping('voice')).toBe('voice');
    expect(cleanTyping('react')).toBe('react');
    expect(cleanTyping(null)).toBeNull();
    expect(cleanTyping('dance')).toBeNull();
    expect(cleanTyping(5)).toBeNull();
  });
  it('shows the most telling one when several are going on: speaking, then typing, then reacting', () => {
    expect(strongestTyping(['react', 'text'])).toBe('text');
    expect(strongestTyping(['text', 'voice', 'react'])).toBe('voice');
    expect(strongestTyping([null, null])).toBeNull();
    expect(strongestTyping([])).toBeNull();
  });
});
