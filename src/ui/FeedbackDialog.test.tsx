import { act, fireEvent, render, screen } from '@testing-library/react';
import { FeedbackHost, openFeedback } from './FeedbackDialog';

type Handlers = {
  onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

let last: (Handlers & { started: boolean; lang: string }) | null = null;

class FakeRecognition implements Handlers {
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: Handlers['onresult'] = null;
  onend: Handlers['onend'] = null;
  onerror: Handlers['onerror'] = null;
  started = false;
  constructor() {
    last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.started = false;
    this.onend?.();
  }
  abort() {
    this.started = false;
  }
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  last = null;
});

function open(kind: 'report' | 'suggestion') {
  render(<FeedbackHost />);
  act(() => openFeedback(kind));
}

describe('Report a problem in fullscreen', () => {
  it('opens inside the fullscreen element, so it can be seen', () => {
    const fullscreen = document.createElement('main');
    document.body.appendChild(fullscreen);
    Object.defineProperty(document, 'fullscreenElement', { value: fullscreen, configurable: true });
    open('report');
    expect(fullscreen.contains(screen.getByRole('dialog'))).toBe(true);
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
    fullscreen.remove();
  });
});

describe('Report a problem', () => {
  it('asks for a short note and does not show what will be sent', () => {
    open('report');
    expect(screen.getByText('Tell us briefly what happened.')).toBeInTheDocument();
    expect(screen.queryByText(/What will be sent/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('has no microphone where the browser cannot listen', () => {
    open('report');
    expect(screen.queryByRole('button', { name: /Speak instead of typing/ })).toBeNull();
  });

  it('lets the player speak in English: each phrase is added to the text', () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    open('report');
    const mic = screen.getByRole('button', { name: 'Speak instead of typing' });
    fireEvent.click(mic);
    expect(last?.started).toBe(true);
    expect(last?.lang).toBe('en-IN');
    expect(screen.getByRole('button', { name: 'Stop listening' })).toHaveAttribute('aria-pressed', 'true');
    act(() => last!.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'the coin did not move' } }] }));
    act(() => last!.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'after I threw a three' } }] }));
    expect((screen.getByLabelText('What went wrong?') as HTMLTextAreaElement).value).toBe('the coin did not move after I threw a three');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }));
    expect(screen.getByRole('button', { name: 'Speak instead of typing' })).toBeInTheDocument();
  });

  it('says so when the microphone is not allowed', () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    open('report');
    fireEvent.click(screen.getByRole('button', { name: 'Speak instead of typing' }));
    act(() => last!.onerror!({ error: 'not-allowed' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Allow the microphone');
  });

  it('also works for an idea', () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    open('suggestion');
    expect(screen.getByRole('button', { name: 'Speak instead of typing' })).toBeInTheDocument();
  });
});
