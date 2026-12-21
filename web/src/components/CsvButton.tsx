import { downloadCsv, type CsvMeta } from '../lib/csv';

type Props = {
  filename: string;
  headers: string[];
  rows: unknown[][] | (() => unknown[][]);
  meta?: CsvMeta;
  label?: string;
};

/** Download exactly the figures shown on one chart or table, stamped with source and build. */
export function CsvButton({ filename, headers, rows, meta, label = 'Download CSV' }: Props) {
  return (
    <button
      type="button"
      className="csv-button"
      onClick={() => {
        const resolvedRows = typeof rows === 'function' ? rows() : rows;
        downloadCsv(filename, headers, resolvedRows, meta);
      }}
    >
      {label}
    </button>
  );
}

type TableProps = {
  tableId: string;
  filename: string;
  meta?: CsvMeta;
  label?: string;
};

/** Download the exact rows shown in a rendered table, with the same build stamp, source and period. */
export function CsvTableButton({
  tableId,
  filename,
  meta,
  label = 'Download CSV',
}: TableProps) {
  const onClick = () => {
    const table = document.getElementById(tableId);
    if (!table) return;
    const headRow = table.querySelector('thead tr');
    const headers = headRow
      ? Array.from(headRow.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
        )
      : [];
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) =>
      Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ),
    );
    downloadCsv(filename, headers, rows, meta);
  };
  return (
    <button type="button" className="csv-button" data-csv-for={tableId} onClick={onClick}>
      {label}
    </button>
  );
}
