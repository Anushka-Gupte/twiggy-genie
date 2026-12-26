'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Renders inline Markdown safely (bold, italic, inline code, links) and strips
 * any stray unclosed `**` markers so raw Markdown syntax never leaks to users.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: [label](url), **bold**, __bold__, `code`, or *italic*
  const tokenRegex =
    /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+?)\*\*|__([^_]+?)__|`([^`]+?)`|\*([^*]+?)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plain = text.slice(lastIndex, match.index).replace(/\*\*/g, '');
      if (plain) nodes.push(plain);
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[2] && match[3]) {
      const label = match[2];
      const href = match[3].trim();
      if (href.startsWith('/')) {
        nodes.push(
          <Link
            key={key}
            href={href}
            className="text-[#F36B43] font-medium underline underline-offset-2 hover:text-[#D94E26]"
          >
            {label}
          </Link>,
        );
      } else if (/^https?:\/\//i.test(href)) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#F36B43] font-medium underline underline-offset-2 hover:text-[#D94E26]"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4] || match[5]) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#111111]">
          {match[4] ?? match[5]}
        </strong>,
      );
    } else if (match[6]) {
      nodes.push(
        <code
          key={key}
          className="rounded-md bg-[#F6EDE3] px-1.5 py-0.5 text-[12.5px] font-mono text-[#252525]"
        >
          {match[6]}
        </code>,
      );
    } else if (match[7]) {
      nodes.push(
        <em key={key} className="italic text-[#3F3A36]">
          {match[7]}
        </em>,
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex).replace(/\*\*/g, '');
    if (tail) nodes.push(tail);
  }

  return nodes;
}

interface ChatMarkdownProps {
  content: string;
}

/**
 * Lightweight, safe Markdown renderer tailored for Twiggy Genie conversational replies.
 * Supports headings, paragraphs, unordered/ordered lists, blockquotes, dividers, and inline styles.
 */
export function ChatMarkdown({ content }: ChatMarkdownProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-2.5 border-[#EAE0D5]" />);
      i += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const text = headingMatch[2]!;
      const cls =
        level <= 2
          ? 'font-display font-bold text-[16px] text-[#111111] mt-3 first:mt-0'
          : 'font-display font-bold text-[14.5px] text-[#111111] mt-2.5 first:mt-0';
      blocks.push(
        <h3 key={`h-${i}`} className={cls}>
          {renderInline(text, `h-${i}`)}
        </h3>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      const start = i;
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${start}`}
          className="border-l-2 border-[#F36B43]/60 pl-3 py-0.5 text-[13.5px] text-[#57534E] bg-[#FFF2E8]/60 rounded-r-lg"
        >
          {renderInline(quoteLines.join(' '), `q-${start}`)}
        </blockquote>,
      );
      continue;
    }

    // Unordered list (- , * , • )
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`} className="space-y-1.5 pl-4 list-disc marker:text-[#F36B43]">
          {items.map((item, idx) => (
            <li key={`li-${start}-${idx}`} className="text-[14.5px] leading-relaxed text-[#252525]">
              {renderInline(item, `li-${start}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${start}`}
          className="space-y-1.5 pl-5 list-decimal marker:text-[#F36B43] marker:font-semibold"
        >
          {items.map((item, idx) => (
            <li key={`oli-${start}-${idx}`} className="text-[14.5px] leading-relaxed text-[#252525]">
              {renderInline(item, `oli-${start}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Standard paragraph (join consecutive plain text lines)
    const paraLines: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+\.\s+|>|-{3,}|\*{3,}|_{3,})/.test((lines[i] ?? '').trim())
    ) {
      paraLines.push((lines[i] ?? '').trim());
      i += 1;
    }

    blocks.push(
      <p key={`p-${start}`} className="text-[14.5px] leading-relaxed text-[#252525]">
        {renderInline(paraLines.join(' '), `p-${start}`)}
      </p>,
    );
  }

  return <div className="space-y-2">{blocks}</div>;
}
