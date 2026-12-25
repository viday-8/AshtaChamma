import { base64ToBlob, pickRecorderType, problemOf } from './voiceAudio';

describe('voice recording helpers', () => {
  it('prefers mp4/AAC (plays everywhere), then WebM/Opus, and says none when nothing is supported', () => {
    expect(pickRecorderType(() => true)).toBe('audio/mp4');
    expect(pickRecorderType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus');
    expect(pickRecorderType(() => false)).toBeNull();
  });
  it('turns browser errors into a plain problem', () => {
    expect(problemOf({ name: 'NotAllowedError' })).toBe('blocked');
    expect(problemOf({ name: 'NotFoundError' })).toBe('nomic');
    expect(problemOf({ name: 'NotReadableError' })).toBe('busy');
    expect(problemOf(new Error('x'))).toBe('failed');
  });
  it('turns base64 back into the same bytes', async () => {
    const blob = base64ToBlob(btoa('hello voice'), 'audio/webm');
    expect(blob.type).toBe('audio/webm');
    expect(blob.size).toBe('hello voice'.length);
  });
});
