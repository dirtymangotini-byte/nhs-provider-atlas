import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { fetchManifest } from '../api/client';
import {
  citationText,
  downloadText,
  evidenceCsv,
  evidenceHtml,
  evidencePayload,
  figureSlug,
  openPrintWindow,
  type EvidenceFigure,
} from '../lib/evidence';
import '../pages/EvidencePage.css';

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  document.execCommand('copy');
  field.remove();
}

function valueLabel(value: EvidenceFigure['value'], unit: string): string {
  if (value === null || value === undefined || value === '') return 'Not held';
  return unit ? `${value} ${unit}` : String(value);
}

export function EvidenceButton({
  figure,
  label = 'Cite',
}: {
  figure: EvidenceFigure;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const titleId = useId();
  const noteId = useId();
  const { data: manifest } = useQuery({
    queryKey: ['manifest', 'evidence'],
    queryFn: fetchManifest,
    enabled: open,
    staleTime: Infinity,
    retry: false,
  });
  const atlas = manifest?.atlas ?? figure.atlas ?? null;
  const payload = evidencePayload(figure, atlas);

  useEffect(() => {
    if (!open) {
      setStatus('');
      if (wasOpen.current) triggerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="evidence-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${figure.name}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>

      {open && (
        <div
          className="evidence-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            ref={panelRef}
            className="evidence-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={noteId}
          >
            <div className="evidence-panel-head">
              <div>
                <p className="eyebrow">Figure evidence</p>
                <h2 id={titleId}>{figure.name}</h2>
              </div>
              <button
                type="button"
                className="evidence-close"
                onClick={() => setOpen(false)}
                ref={closeRef}
              >
                Close
              </button>
            </div>

            <p className="evidence-value">{valueLabel(figure.value, figure.unit)}</p>
            <p className="fine">
              {figure.period ?? 'Period not held'} · {figure.source || 'Source not held'}
            </p>

            <dl className="evidence-facts">
              <div>
                <dt>Numerator</dt>
                <dd>{figure.numerator ?? 'Not held'}</dd>
              </div>
              <div>
                <dt>Denominator</dt>
                <dd>{figure.denominator ?? 'Not held'}</dd>
              </div>
              <div>
                <dt>Source URL</dt>
                <dd>
                  {figure.sourceUrl ? (
                    <a href={figure.sourceUrl} target="_blank" rel="noreferrer">
                      Open the source ↗
                    </a>
                  ) : (
                    'Not held'
                  )}
                </dd>
              </div>
              <div>
                <dt>Atlas version</dt>
                <dd>
                  {atlas ? `v${atlas.version} · ${atlas.commit}` : 'Loading or not held'}
                </dd>
              </div>
            </dl>

            {figure.note && <p className="fine">{figure.note}</p>}
            <p className="fine" id={noteId}>
              A missing value is not held. The atlas does not infer it. The JSON and CSV record the
              source, period and build metadata.
            </p>

            <div className="evidence-actions">
              <button
                type="button"
                className="pc-button"
                onClick={() => {
                  downloadText(
                    `${figureSlug(figure)}-evidence.json`,
                    JSON.stringify(payload, null, 2),
                  );
                  setStatus('JSON downloaded.');
                }}
              >
                Download JSON
              </button>
              <button
                type="button"
                className="pc-button secondary"
                onClick={() => {
                  downloadText(
                    `${figureSlug(figure)}-evidence.csv`,
                    evidenceCsv(figure, atlas),
                    'text/csv;charset=utf-8',
                  );
                  setStatus('CSV downloaded.');
                }}
              >
                Download CSV
              </button>
              <button
                type="button"
                className="pc-button secondary"
                onClick={async () => {
                  try {
                    await copyText(citationText(figure, atlas));
                    setStatus('Citation copied.');
                  } catch {
                    setStatus('Could not copy. Select the text and copy it by hand.');
                  }
                }}
              >
                Copy citation
              </button>
              <button
                type="button"
                className="pc-button secondary"
                onClick={() => {
                  const opened = openPrintWindow(figure.name, evidenceHtml(payload));
                  setStatus(
                    opened
                      ? 'Print window opened. Choose Save as PDF to keep a copy.'
                      : 'The print window was blocked. Allow pop-ups and try again.',
                  );
                }}
              >
                Print or save as PDF
              </button>
            </div>
            <p className="fine" role="status">
              {status}
            </p>
            <p className="fine">
              PDF is made by your browser print dialog. This site does not generate a PDF on a
              server.
            </p>
          </section>
        </div>
      )}
    </>
  );
}
