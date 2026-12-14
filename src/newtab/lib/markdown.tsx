import { Fragment, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { normalizeUrl } from '../../shared/storage';

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'hr' }
  | { type: 'code'; lang: string; content: string }
  | { type: 'blockquote'; text: string }
  | { type: 'task'; checked: boolean; text: string; lineIndex: number }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; text: string };

export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern =
    /(`[^`]+`)|(\*\*[^*]+\*\*)|(\~\~[^~]+\~\~)|(\*[^*]+\*)|(\[([^\]]+)\]\(([^)]+)\))/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', value: input.slice(lastIdx, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2]) {
      tokens.push({ type: 'bold', value: match[2].slice(2, -2) });
    } else if (match[3]) {
      tokens.push({ type: 'strike', value: match[3].slice(2, -2) });
    } else if (match[4]) {
      tokens.push({ type: 'italic', value: match[4].slice(1, -1) });
    } else if (match[5]) {
      const label = match[6];
      const safeHref = normalizeUrl(match[7]);
      if (safeHref) {
        tokens.push({ type: 'link', label, href: safeHref });
      } else {
        tokens.push({ type: 'text', value: match[5] });
      }
    }

    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIdx) });
  }

  return tokens;
}

function isBlockBoundary(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('```')) return true;
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return true;
  if (/^(#{1,3})\s+(.+)$/.test(trimmed)) return true;
  if (trimmed === '>' || trimmed.startsWith('> ')) return true;
  if (/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.test(line)) return true;
  if (/^\s*[-*+]\s+/.test(line)) return true;
  if (/^\s*\d+\.\s+/.test(line)) return true;
  return false;
}

export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block (supports any language tag like c++, ts-node, js // comment, or empty)
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().split(/\s+/)[0] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: headingMatch[2] });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed === '>' || trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qt = lines[i].trim();
        if (qt === '>') {
          i++;
          continue;
        }
        if (qt.startsWith('> ')) {
          quoteLines.push(qt.slice(2));
          i++;
          continue;
        }
        break;
      }
      if (quoteLines.length > 0) {
        blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      }
      continue;
    }

    // Task checkbox item (- [ ] / - [x])
    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      blocks.push({
        type: 'task',
        checked: taskMatch[1].toLowerCase() === 'x',
        text: taskMatch[2],
        lineIndex: i,
      });
      i++;
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        /^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*[-*]\s+\[([ xX])\]\s+/.test(lines[i])
      ) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join contiguous plain text lines; guaranteed to consume at least 1 line)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length && !isBlockBoundary(lines[i])) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

export function toggleMarkdownCheckboxLine(source: string, lineIndex: number): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return source;
  const line = lines[lineIndex];
  if (/^\s*[-*]\s+\[ \]\s+/.test(line)) {
    lines[lineIndex] = line.replace('[ ]', '[x]');
  } else if (/^\s*[-*]\s+\[[xX]\]\s+/.test(line)) {
    lines[lineIndex] = line.replace(/\[[xX]\]/, '[ ]');
  }
  return lines.join('\n');
}

function renderInline(text: string): ReactNode {
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, idx) => {
    switch (tok.type) {
      case 'code':
        return (
          <code
            key={idx}
            className="rounded bg-black/28 px-1.5 py-0.5 font-mono text-[11px] text-white/95"
          >
            {tok.value}
          </code>
        );
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-white">
            {tok.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic text-white/92">
            {tok.value}
          </em>
        );
      case 'strike':
        return (
          <del key={idx} className="line-through opacity-65">
            {tok.value}
          </del>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-white/45 underline-offset-2 transition hover:decoration-white"
          >
            {tok.label}
          </a>
        );
      default:
        return <Fragment key={idx}>{tok.value}</Fragment>;
    }
  });
}

interface MarkdownPreviewProps {
  content: string;
  onToggleCheckbox?: (lineIndex: number) => void;
}

export function MarkdownPreview({ content, onToggleCheckbox }: MarkdownPreviewProps) {
  const blocks = parseMarkdownBlocks(content);

  if (blocks.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-white/60">
        Nothing written yet. Switch to Edit to start writing in Markdown.
      </p>
    );
  }

  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-white/90 select-text">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-base font-semibold tracking-tight text-white pt-1'
                : block.level === 2
                  ? 'text-sm font-semibold tracking-tight text-white pt-0.5'
                  : 'text-xs font-semibold uppercase tracking-wider text-white/85 pt-0.5';
            return (
              <div key={idx} className={cls}>
                {renderInline(block.text)}
              </div>
            );
          }
          case 'hr':
            return <hr key={idx} className="border-white/14" />;
          case 'code':
            return (
              <pre
                key={idx}
                className="glass-scroll overflow-x-auto rounded-xl bg-black/28 p-2.5 font-mono text-[11px] leading-snug text-white/92"
              >
                <code>{block.content}</code>
              </pre>
            );
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-white/35 pl-3 italic text-white/78"
              >
                {renderInline(block.text)}
              </blockquote>
            );
          case 'task':
            return (
              <div key={idx} className="flex items-start gap-2 py-0.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={block.checked}
                  onClick={() => onToggleCheckbox?.(block.lineIndex)}
                  className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded border transition ${
                    block.checked
                      ? 'border-white/90 bg-white/90 text-slate-900'
                      : 'border-white/55 text-transparent hover:border-white'
                  }`}
                >
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                </button>
                <span className={block.checked ? 'line-through opacity-55' : ''}>
                  {renderInline(block.text)}
                </span>
              </div>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc space-y-1 pl-4">
                {block.items.map((item, j) => (
                  <li key={j}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal space-y-1 pl-4">
                {block.items.map((item, j) => (
                  <li key={j}>{renderInline(item)}</li>
                ))}
              </ol>
            );
          case 'paragraph':
          default:
            return <p key={idx}>{renderInline(block.text)}</p>;
        }
      })}
    </div>
  );
}
