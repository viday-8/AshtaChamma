import { cleanChatText, CHAT_MAX_LENGTH } from './chat';

describe('Chat text', () => {
  it('is tidied: trimmed, single spaces, and limited in length', () => {
    expect(cleanChatText('   hello    there  ')).toBe('hello there');
    expect(cleanChatText('   ')).toBe('');
    expect(cleanChatText('x'.repeat(CHAT_MAX_LENGTH + 20))).toHaveLength(CHAT_MAX_LENGTH);
  });
});
