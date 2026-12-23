/**
 * Converts formatted assistant Markdown responses into clean natural text
 * suitable for browser-native `speechSynthesis`.
 * Never speaks raw Markdown symbols, code blocks, URLs, confirmation tokens, or IDs.
 */
export function markdownToSpokenText(raw: string): string {
  return (
    raw
      // Remove fenced code blocks completely
      .replace(/```[\s\S]*?```/g, ' ')
      // Convert [label](url) -> label
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      // Strip raw URLs
      .replace(/https?:\/\/\S+/gi, ' ')
      // Remove inline code backticks while preserving plain words (skip long tokens/hashes)
      .replace(/`([^`]+)`/g, (_m, inner: string) =>
        inner.length >= 24 && /^[A-Za-z0-9_-]+$/.test(inner) ? ' ' : inner,
      )
      // Redact accidental long confirmation/JWT-like tokens
      .replace(/\b[A-Za-z0-9_-]{32,}\b/g, ' ')
      // Redact raw catalogue internal IDs like (R001) or [D0001] if wrapped
      .replace(/\(\s*[RD]\d{3,4}\s*\)/g, '')
      // Remove bold / italic / heading / bullet markers
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/_([^_\n]+)_/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*[-*•]\s+/gm, '')
      // Make currency read naturally for Indian English / Hindi voices
      .replace(/₹\s*(\d+(?:\.\d{1,2})?)/g, '$1 rupees')
      // Remove stray emojis/symbols that sound awkward
      .replace(/⚠️|⚠|★|✓|✔|→/g, ' ')
      // Normalize whitespace
      .replace(/\n+/g, '. ')
      .replace(/\.\s*\./g, '.')
      .replace(/\s+/g, ' ')
      .trim()
      // Cap spoken length to keep TTS crisp
      .slice(0, 1200)
  );
}
