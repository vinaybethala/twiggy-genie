import { describe, expect, it } from 'vitest';
import { markdownToSpokenText } from './speech-text';

describe('markdownToSpokenText', () => {
  it('converts formatted assistant Markdown into clean spoken text without leaking symbols or tokens', () => {
    const raw =
      '### Recommendation\n- **Masala Dosa** (R001) — ₹180\nSee [menu](https://example.com) token `abcdef0123456789abcdef0123456789abcdef`';
    const spoken = markdownToSpokenText(raw);
    expect(spoken).toContain('Masala Dosa');
    expect(spoken).toContain('180 rupees');
    expect(spoken).not.toContain('**');
    expect(spoken).not.toContain('###');
    expect(spoken).not.toContain('https://');
    expect(spoken).not.toContain('R001');
    expect(spoken).not.toContain('abcdef0123456789abcdef0123456789abcdef');
  });
});
