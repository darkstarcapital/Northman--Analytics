import React from 'react';
import { ExternalLink } from 'lucide-react';
import { isSafeHttpUrl } from '../../utils/northmanAiMath';

interface Props {
  content: string;
}

function renderInlineSegments(text: string, depth = 0): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Safe tokenizer: [label](url), **bold**, `code`
  const pattern = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[2] && match[3] && isSafeHttpUrl(match[3])) {
      nodes.push(
        <a
          key={`lnk-${depth}-${keyIdx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-nm-blue underline decoration-nm-blue/35 hover:opacity-80"
        >
          {match[2]}
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={`bld-${depth}-${keyIdx++}`} className="font-semibold text-nm-text-primary">
          {depth < 2 ? renderInlineSegments(match[4], depth + 1) : match[4]}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <code
          key={`cd-${depth}-${keyIdx++}`}
          className="rounded bg-nm-bg-elevated border border-nm-border-subtle px-1.5 py-0.5 font-mono text-[12.5px] text-nm-blue"
        >
          {match[5]}
        </code>
      );
    } else {
      nodes.push(match[0]);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function isTableDivider(line: string): boolean {
  const clean = line.trim();
  if (!clean.includes('|')) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?$/.test(clean);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function AiMarkdownRenderer({ content }: Props) {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      elements.push(
        <pre
          key={`pre-${i}`}
          className="my-3.5 overflow-x-auto rounded-lg border border-nm-border bg-nm-bg-elevated p-3.5 font-mono text-[12.5px] leading-relaxed text-nm-text-primary"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Residual Display Formula Block ($$...$$)
    if (trimmed.startsWith('$$')) {
      const mathLines: string[] = [trimmed.replace(/^\$\$/, '')];
      if (!trimmed.endsWith('$$') || trimmed === '$$') {
        i += 1;
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          mathLines.push(lines[i].trim());
          i += 1;
        }
        if (i < lines.length) {
          mathLines.push(lines[i].trim().replace(/\$\$$/, ''));
        }
      } else {
        mathLines[0] = mathLines[0].replace(/\$\$$/, '');
      }
      i += 1;
      const cleanFormula = mathLines
        .join(' ')
        .replace(/\\text\{([^}]*)\}/g, '$1')
        .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)')
        .replace(/\\times/g, '×')
        .replace(/\\div/g, '÷')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanFormula) {
        elements.push(
          <div
            key={`math-${i}`}
            className="my-3 overflow-x-auto rounded-lg border border-nm-border bg-nm-bg-elevated px-4 py-2.5 font-mono text-[13.5px] text-nm-text-primary"
          >
            {cleanFormula}
          </div>
        );
      }
      continue;
    }

    // Markdown Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = splitTableRow(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !isTableDivider(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div key={`tbl-${i}`} className="my-3.5 max-w-full overflow-x-auto rounded-lg border border-nm-border bg-nm-bg-card">
          <table className="w-full min-w-[360px] sm:min-w-[440px] border-collapse text-left text-[12.5px] sm:text-[13px]">
            <thead>
              <tr className="border-b border-nm-border bg-nm-bg-elevated">
                {headers.map((h, idx) => (
                  <th
                    key={`th-${idx}`}
                    className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-[11px] sm:text-[11.5px] font-semibold tracking-wide text-nm-text-secondary whitespace-nowrap"
                  >
                    {renderInlineSegments(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {rows.map((row, rIdx) => (
                <tr key={`tr-${rIdx}`} className="hover:bg-nm-bg-elevated/70 transition-colors">
                  {headers.map((_, cIdx) => {
                    const cell = row[cIdx] ?? '—';
                    const isNumeric = /^[-+₹$€£¥%.\d,\s()x]+$/.test(cell) && /\d/.test(cell);
                    const isUnavail = /\bUNAVAILABLE\b/i.test(cell);
                    return (
                      <td
                        key={`td-${rIdx}-${cIdx}`}
                        className={`px-2.5 sm:px-3.5 py-2 sm:py-2.5 align-top leading-relaxed ${
                          isNumeric
                            ? 'font-mono tabular-nums text-nm-text-primary font-medium whitespace-nowrap'
                            : 'text-nm-text-secondary'
                        } ${isUnavail ? 'text-nm-amber' : ''}`}
                      >
                        {renderInlineSegments(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length;
      const headingText = hMatch[2];
      const cls =
        level === 1
          ? 'mt-5 mb-2 text-[16.5px] sm:text-[18px] font-semibold tracking-tight text-nm-text-primary border-b border-nm-border-subtle pb-1.5'
          : level === 2
            ? 'mt-4 mb-1.5 text-[14.5px] sm:text-[15.5px] font-semibold tracking-tight text-nm-text-primary'
            : 'mt-3.5 mb-1 text-[13px] sm:text-[13.5px] font-semibold text-nm-green';
      elements.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineSegments(headingText)}
        </div>
      );
      i += 1;
      continue;
    }

    // Horizontal Rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="my-4 border-nm-border-subtle" />);
      i += 1;
      continue;
    }

    // Blockquote — Highlight Answer-First Direct Verdict/Conclusion callouts distinctly
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const joined = quoteLines.join(' ');
      const isDirectVerdict = /^\*\*(?:Direct Answer|Direct Verdict|Direct Conclusion):?\*\*/i.test(joined);

      if (isDirectVerdict) {
        const verdictBody = joined.replace(
          /^\*\*(Direct Answer|Direct Verdict|Direct Conclusion):?\*\*\s*/i,
          ''
        );
        const labelMatch = /^\*\*(Direct Answer|Direct Verdict|Direct Conclusion):?\*\*/i.exec(joined);
        const labelText = labelMatch ? labelMatch[1] : 'Direct Answer';
        elements.push(
          <div
            key={`bq-${i}`}
            className="my-2.5 rounded-lg border border-nm-green/35 bg-nm-green/[0.06] px-3.5 py-2.5 sm:px-4 sm:py-3"
          >
            <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-nm-green">
              {labelText}
            </div>
            <div className="text-[14px] sm:text-[14.5px] font-medium leading-[1.6] text-nm-text-primary">
              {renderInlineSegments(verdictBody)}
            </div>
          </div>
        );
      } else {
        elements.push(
          <blockquote
            key={`bq-${i}`}
            className="my-3 rounded-lg border border-nm-border bg-nm-bg-elevated px-3.5 py-2.5 text-[13.5px] sm:text-[14px] leading-relaxed text-nm-text-secondary"
          >
            {renderInlineSegments(joined)}
          </blockquote>
        );
      }
      continue;
    }

    // Unordered / Ordered List
    if (/^([-*•]|\d+[.)])\s+/.test(trimmed)) {
      const isOrdered = /^\d+[.)]\s+/.test(trimmed);
      const items: string[] = [];
      while (i < lines.length && /^([-*•]|\d+[.)])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^([-*•]|\d+[.)])\s+/, ''));
        i += 1;
      }
      const ListTag = isOrdered ? 'ol' : 'ul';
      elements.push(
        <ListTag
          key={`lst-${i}`}
          className={`my-3 space-y-2 pl-5 text-[15px] leading-[1.7] text-nm-text-primary ${
            isOrdered ? 'list-decimal marker:text-nm-text-muted' : 'list-disc marker:text-nm-green/80'
          }`}
        >
          {items.map((item, idx) => (
            <li key={`li-${idx}`}>{renderInlineSegments(item)}</li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Standard Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>\s*|```|[-*_]{3,}$)/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    elements.push(
      <p key={`p-${i}`} className="my-2.5 text-[15px] leading-[1.7] text-nm-text-primary">
        {renderInlineSegments(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-0.5">{elements}</div>;
}
