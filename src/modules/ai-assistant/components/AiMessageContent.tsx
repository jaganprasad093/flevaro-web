'use client';

import React from 'react';
import { COLORS } from '@/core/components/theme/colors';
import type { DataCard } from '../types';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold" style={{ color: COLORS.text }}>
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded px-1.5 py-0.5 text-[12px] font-mono"
          style={{ backgroundColor: COLORS.primaryLight, color: COLORS.primaryDark }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function MarkdownBlock({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let tableRows: string[][] = [];
  let key = 0;

  const flushList = () => {
    if (!listItems.length) return;
    if (listOrdered) {
      elements.push(
        <ol key={key++} className="my-2 list-decimal space-y-1 pl-5 text-[14.5px] leading-relaxed">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
    } else {
      elements.push(
        <ul key={key++} className="my-2 list-disc space-y-1 pl-5 text-[14.5px] leading-relaxed marker:text-emerald-600">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  const flushTable = () => {
    if (tableRows.length < 2) {
      tableRows = [];
      return;
    }
    const header = tableRows[0];
    const body = tableRows.slice(1).filter((r) => !r.every((cell) => /^[-:\s]+$/.test(cell)));
    elements.push(
      <div
        key={key++}
        className="my-3 overflow-x-auto rounded-xl border bg-white"
        style={{ borderColor: COLORS.border }}
      >
        <table className="w-full min-w-[360px] text-left text-[13px]">
          <thead>
            <tr style={{ backgroundColor: COLORS.primaryXlight, borderBottom: `1px solid ${COLORS.border}` }}>
              {header.map((col, idx) => (
                <th key={idx} className="px-3 py-2 font-semibold" style={{ color: COLORS.primaryDark }}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="border-t transition-colors hover:bg-[#F3FBF7]/60"
                style={{ borderColor: '#E6F4EC' }}
              >
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2" style={{ color: COLORS.text }}>
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line.startsWith('|') && line.endsWith('|')) {
      flushList();
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      tableRows.push(cells);
      continue;
    } else if (tableRows.length) {
      flushTable();
    }

    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      elements.push(
        <h4 key={key++} className="mt-3 mb-1.5 text-[15px] font-bold" style={{ color: COLORS.primaryDark }}>
          {renderInline(line.slice(4))}
        </h4>
      );
      continue;
    }
    if (line.startsWith('## ')) {
      flushList();
      elements.push(
        <h3 key={key++} className="mt-3 mb-1.5 text-[16px] font-bold" style={{ color: COLORS.primaryDark }}>
          {renderInline(line.slice(3))}
        </h3>
      );
      continue;
    }
    if (line.startsWith('# ')) {
      flushList();
      elements.push(
        <h2 key={key++} className="mt-3 mb-2 text-[18px] font-bold" style={{ color: COLORS.primaryDark }}>
          {renderInline(line.slice(2))}
        </h2>
      );
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (listOrdered && listItems.length) flushList();
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      continue;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (orderedMatch) {
      if (!listOrdered && listItems.length) flushList();
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      continue;
    }

    flushList();
    elements.push(
      <p key={key++} className="my-1.5 text-[14.5px] leading-relaxed" style={{ color: COLORS.text }}>
        {renderInline(line)}
      </p>
    );
  }

  flushList();
  flushTable();

  return <div className="space-y-0.5">{elements}</div>;
}

export function AiMessageContent({
  content,
  dataCards,
}: {
  content: string;
  dataCards?: DataCard[];
}) {
  return (
    <div className="space-y-3">
      <MarkdownBlock content={content} />

      {dataCards && dataCards.length > 0 && (
        <div className="space-y-3 pt-1">
          {dataCards.map((card, idx) => {
            if (card.type === 'stats' && card.stats?.length) {
              return (
                <div
                  key={idx}
                  className="rounded-2xl border bg-white p-3.5 shadow-sm"
                  style={{ borderColor: COLORS.border }}
                >
                  {card.title && (
                    <div
                      className="mb-2.5 text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: COLORS.muted }}
                    >
                      {card.title}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {card.stats.map((stat, sIdx) => (
                      <div
                        key={sIdx}
                        className="rounded-xl px-3 py-2.5"
                        style={{ backgroundColor: COLORS.primaryXlight }}
                      >
                        <div className="text-[11px] font-medium" style={{ color: COLORS.muted }}>
                          {stat.label}
                        </div>
                        <div className="mt-0.5 text-[18px] font-bold leading-tight" style={{ color: COLORS.primaryDark }}>
                          {stat.value}
                        </div>
                        {stat.subtext && (
                          <div className="mt-0.5 text-[11px]" style={{ color: COLORS.secondary }}>
                            {stat.subtext}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (card.type === 'table' && card.table && card.table.rows.length > 0) {
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-2xl border bg-white shadow-sm"
                  style={{ borderColor: COLORS.border }}
                >
                  {card.table.title && (
                    <div
                      className="border-b px-4 py-2.5 text-[12px] font-bold"
                      style={{ borderColor: COLORS.border, color: COLORS.primaryDark, backgroundColor: COLORS.primaryXlight }}
                    >
                      {card.table.title}
                    </div>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[380px] text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b" style={{ borderColor: '#E6F4EC' }}>
                          {card.table.columns.map((col, cIdx) => (
                            <th
                              key={cIdx}
                              className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide"
                              style={{ color: COLORS.muted }}
                            >
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {card.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-t transition-colors hover:bg-[#F3FBF7]/60"
                            style={{ borderColor: '#F0F8F4' }}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`px-4 py-2 ${cIdx === 0 ? 'font-medium' : ''}`}
                                style={{ color: cIdx === 0 ? COLORS.text : COLORS.muted }}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }

            return null;
          })}
        </div>
      )}
    </div>
  );
}
