'use client';

import type { ReactNode } from 'react';

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|\/(?!\/))/i;

/**
 * Lightweight, zero-dependency, XSS-safe Markdown renderer returning React nodes.
 * Never uses dangerouslySetInnerHTML. Supports paragraphs, bold, italics, inline
 * code, bullet lists, numbered lists, and safe links (http/https/mailto/relative).
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: [label](url), **bold**, __bold__, `code`, *italic*, _italic_
  const pattern =
    /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\n]+)\*|_([^_\n]+)_/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[1] !== undefined && match[2] !== undefined) {
      const label = match[1];
      const href = match[2];
      if (SAFE_URL_RE.test(href)) {
        const isExternal = /^https?:\/\//i.test(href);
        nodes.push(
          <a
            key={key}
            href={href}
            {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="font-medium text-brand-700 underline underline-offset-2 hover:text-brand-600"
          >
            {renderInline(label, key)}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (match[3] !== undefined || match[4] !== undefined) {
      const content = match[3] ?? match[4] ?? '';
      nodes.push(
        <strong key={key} className="font-semibold text-ink">
          {renderInline(content, key)}
        </strong>,
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {match[5]}
        </code>,
      );
    } else if (match[6] !== undefined || match[7] !== undefined) {
      const content = match[6] ?? match[7] ?? '';
      nodes.push(
        <em key={key} className="italic">
          {renderInline(content, key)}
        </em>,
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? '';
    const line = rawLine.trimEnd();

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Bullet list (- item or * item)
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      const key = `ul-${blockKey++}`;
      blocks.push(
        <ul key={key} className="my-1.5 ml-4 list-disc space-y-1 marker:text-brand-600">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="pl-0.5 leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Numbered list (1. item)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      const key = `ol-${blockKey++}`;
      blocks.push(
        <ol key={key} className="my-1.5 ml-4 list-decimal space-y-1 marker:font-medium marker:text-stone-500">
          {items.map((item, idx) => (
            <li key={`${key}-${idx}`} className="pl-0.5 leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Subtle heading (# / ## / ###) rendered cleanly without oversized text
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch?.[1]) {
      const key = `h-${blockKey++}`;
      blocks.push(
        <p key={key} className="mt-2 mb-1 font-semibold text-ink leading-snug">
          {renderInline(headingMatch[1], key)}
        </p>,
      );
      i += 1;
      continue;
    }

    // Paragraph (gather consecutive non-empty non-list lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^\s*[-*•]\s+/.test(lines[i] ?? '') &&
      !/^\s*\d+[.)]\s+/.test(lines[i] ?? '') &&
      !/^#{1,3}\s+/.test((lines[i] ?? '').trimEnd())
    ) {
      paraLines.push((lines[i] ?? '').trimEnd());
      i += 1;
    }
    const key = `p-${blockKey++}`;
    blocks.push(
      <p key={key} className="leading-relaxed">
        {paraLines.map((pl, idx) => (
          <span key={`${key}-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(pl, `${key}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="space-y-1.5 text-sm leading-relaxed">{blocks}</div>;
}
