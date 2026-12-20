import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { downloadCsv } from '../lib/csv';

function clean(value: string | null | undefined, max = 320): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function tableRows(table: HTMLTableElement): { headers: string[]; rows: string[][] } {
  const headRow = table.querySelector('thead tr');
  const headers = headRow
    ? Array.from(headRow.querySelectorAll('th, td')).map((cell) => clean(cell.textContent, 240))
    : [];
  const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) => clean(cell.textContent, 400)),
  );
  if (headers.length === 0 && rows.length > 0) {
    headers.push(...rows[0]);
    rows.shift();
  }
  return { headers, rows };
}

function metaFor(table: HTMLTableElement) {
  const pageTitle = clean(document.querySelector('main h1')?.textContent, 160);
  const scope =
    table.closest<HTMLElement>(
      'section, article, .panel, .coverage-catchment, figure, .chart-block, .card, .data-section',
    ) ??
    table.closest<HTMLElement>('.table-wrap, .data-table-wrap')?.parentElement ??
    null;
  const heading =
    clean(scope?.querySelector('h2, h3, h4, .chart-title .label')?.textContent, 160) ||
    clean(table.querySelector('caption')?.textContent, 160) ||
    `${pageTitle || 'Atlas'} table`;
  const caption = clean(table.querySelector('caption')?.textContent, 320);

  const candidates: string[] = [];
  const push = (value: string | null | undefined) => {
    const text = clean(value, 320);
    if (text && text.length <= 320 && !candidates.includes(text) && text !== caption) candidates.push(text);
  };

  if (scope) {
    scope
      .querySelectorAll(
        '.chart-title .fine, figcaption, p, span, [class*="source"], [class*="period"], [class*="caption"], [class*="note"], [class*="meta"]',
      )
      .forEach((node) => {
        if (node.closest('table')) return;
        if (node.childElementCount > 6) return;
        const own = Array.from(node.childNodes)
          .filter((child) => child.nodeType === Node.TEXT_NODE)
          .map((child) => child.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        const cls = node.getAttribute('class') ?? '';
        const explicit = /source|src|period|published|refreshed|meta|note|caption/i.test(cls);
        if (
          explicit ||
          /^(sources?|period|published|quarter|extract|updated|refreshed|data|note|Q[1-4]|20\d\d)\b/i.test(own) ||
          /\b(published|updated|refreshed|quarter)\b/i.test(own)
        ) {
          push(node.textContent || own);
        }
      });
  }

  const cleanSource = (line: string) =>
    clean(line.replace(/^sources?\s*:\s*/i, '').replace(/^[.·\s]+/, ''), 300);
  const rawSource =
    candidates.find((line) => /^sources?\s*:/i.test(line) || /^sources?\b/i.test(line)) ??
    candidates.find((line) => /\bsource\b|published by|from the/i.test(line)) ??
    clean(scope?.querySelector('a[href^="http"]')?.textContent, 200) ??
    '';
  const source = cleanSource(rawSource);
  const titleFine = clean(scope?.querySelector('.chart-title .fine')?.textContent, 160);
  const period =
    (titleFine && /\b(Q[1-4]|20\d\d|published|quarter|month|year|refreshed|updated|to)\b/i.test(titleFine)
      ? titleFine
      : '') ||
    (candidates.find((line) => /^(period|published|quarter|extract|updated|refreshed|change in force)\b/i.test(line)) ??
      candidates.find((line) => /^Q[1-4]\b|^20\d\d\b/.test(line)) ??
      candidates.find((line) => /\b(20\d\d|Q[1-4])\b/.test(line) && !/^sources?\b/i.test(line)) ??
      '');

  return {
    filename: `${pageTitle || 'atlas'}-${heading}`,
    meta: {
      source: source || 'See the source note on this atlas page',
      period: period || 'As shown in the table and its caption',
      note: [caption, `Page: ${pageTitle || 'Provider Atlas'}`, `Table: ${heading}`].filter(Boolean).join(' · '),
    },
  };
}

/**
 * Adds a "Download CSV" action to any table that does not already have an
 * explicit one. The button exports the exact rendered rows and carries the
 * same source, period and build stamp. Data tables keep their own hand-written
 * buttons where the page knows a more precise source or period.
 */
export function AutoCsv() {
  const location = useLocation();

  useEffect(() => {
    const root = document.querySelector('main');
    if (!root) return;

    const scan = () => {
      const covered = new Set(
        Array.from(document.querySelectorAll<HTMLElement>('[data-csv-for]')).map(
          (node) => node.dataset.csvFor ?? '',
        ),
      );
      root.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
        if (table.dataset.csvAuto === '1') return;
        if (table.id && covered.has(table.id)) return;
        if (table.closest('[data-csv-skip]')) return;
        table.dataset.csvAuto = '1';

        const wrap = table.closest<HTMLElement>('.table-wrap, .data-table-wrap');
        const action = document.createElement('div');
        action.className = 'csv-action csv-auto-action';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'csv-button csv-auto-button';
        button.textContent = 'Download CSV';
        button.addEventListener('click', () => {
          const { headers, rows } = tableRows(table);
          const { filename, meta } = metaFor(table);
          downloadCsv(filename, headers, rows, meta);
        });
        action.appendChild(button);
        if (wrap && wrap.parentNode) {
          wrap.parentNode.insertBefore(action, wrap);
        } else if (table.parentNode) {
          table.parentNode.insertBefore(action, table);
        }
      });
    };

    const timers = [0, 120, 300, 600, 1000, 1600, 2500, 4000].map((delay) =>
      window.setTimeout(scan, delay),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [location.key, location.pathname, location.search]);

  return null;
}
