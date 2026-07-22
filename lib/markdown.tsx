// ============================================================================
// Markdown-lite renderer. The digest summary is model-authored markdown-lite
// (## / ### headings, **bold**, "- "/"* " bullets, blank-line paragraphs). We
// render it to real React nodes — never dangerouslySetInnerHTML on model text —
// so a stray tag or unbalanced ** can only ever show as literal characters.
// Supported: #/##/### headings, **bold** inline, unordered lists, paragraphs.
// ============================================================================

import { createElement } from 'react';
import type { ReactNode } from 'react';

// Parse **bold** into <strong> spans. A "**" with no matching closer (or an
// empty pair) is left as literal text, so unbalanced markup is always safe.
function renderInline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  let plainStart = 0;
  let n = 0;
  while (i < text.length) {
    if (text[i] === '*' && text[i + 1] === '*') {
      const close = text.indexOf('**', i + 2);
      if (close > i + 2) {
        if (plainStart < i) out.push(text.slice(plainStart, i));
        out.push(
          <strong key={`${keyBase}-b${n++}`} style={{ fontWeight: 700, color: 'var(--ink)' }}>
            {text.slice(i + 2, close)}
          </strong>,
        );
        i = close + 2;
        plainStart = i;
        continue;
      }
    }
    i++;
  }
  if (plainStart < text.length) out.push(text.slice(plainStart));
  return out;
}

export function Markdown({ text }: { text: string }): ReactNode {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let key = 0;

  const gapTop = (first: string) => (blocks.length ? first : 0);

  const flushPara = () => {
    if (para.length === 0) return;
    const base = `p${key++}`;
    blocks.push(
      <p key={base} style={{ margin: gapTop('10px 0 0'), lineHeight: 1.6, color: 'var(--ink-soft)' }}>
        {renderInline(para.join(' '), base)}
      </p>,
    );
    para = [];
  };

  const flushList = () => {
    if (list.length === 0) return;
    const items = list;
    const base = `u${key++}`;
    blocks.push(
      <ul key={base} style={{ margin: gapTop('10px 0 0'), padding: 0, listStyle: 'none' }}>
        {items.map((item, idx) => (
          <li
            key={idx}
            style={{ position: 'relative', paddingLeft: 18, margin: idx ? '5px 0 0' : 0, lineHeight: 1.55, color: 'var(--ink-soft)' }}
          >
            <span aria-hidden style={{ position: 'absolute', left: 2, top: 0, color: 'var(--brand)', fontWeight: 700 }}>
              •
            </span>
            {renderInline(item, `${base}-${idx}`)}
          </li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') {
      flushPara();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      flushList();
      const level = heading[1].length;
      const base = `h${key++}`;
      blocks.push(
        createElement(
          `h${level + 2}`, // # → h3, ## → h4, ### → h5
          {
            key: base,
            style: {
              margin: gapTop('14px 0 0'),
              fontWeight: 700,
              lineHeight: 1.3,
              letterSpacing: '-0.01em',
              color: 'var(--ink)',
              fontSize: level === 1 ? 17 : level === 2 ? 15.5 : 14,
            },
          },
          renderInline(heading[2], base),
        ),
      );
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      flushPara();
      list.push(bullet[1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();

  return <>{blocks}</>;
}
