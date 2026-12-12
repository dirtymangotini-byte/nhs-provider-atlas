import { Link } from 'react-router-dom';
import type { MoverGroup } from '../api/types';
import { periodLabel } from '../lib/trusts';

function signed(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}`;
}

type Props = {
  groups: MoverGroup[];
  measureKey: string;
};

function MoverList({
  title,
  movers,
  tone,
}: {
  title: string;
  movers: MoverGroup['up'];
  tone: 'up' | 'down';
}) {
  return (
    <div className="mover-column">
      <h3 className="label">{title}</h3>
      {movers.length === 0 ? (
        <p className="fine">No trust moved on this measure.</p>
      ) : (
        <ol className={`mover-list ${tone}`}>
          {movers.map((mover) => (
            <li key={mover.code}>
              <Link to={`/trusts/${mover.code}`}>{mover.name}</Link>
              <span className="mover-change">
                {signed(mover.change)}
                <span className="mover-value">now {mover.value.toFixed(1)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The trusts that moved most, up and down, on one measure in the latest month. */
export function MoverTable({ groups, measureKey }: Props) {
  const group = groups.find((item) => item.key === measureKey);
  if (!group) return null;

  return (
    <section className="movers" aria-label={`Biggest movers on ${group.label}`}>
      <div className="chart-title">
        <h2 className="label">Biggest movers this month</h2>
        <span className="fine">
          {group.label} · {periodLabel(group.period)}
        </span>
      </div>
      <div className="mover-grid">
        <MoverList title="Biggest rises" movers={group.up} tone="up" />
        <MoverList title="Biggest falls" movers={group.down} tone="down" />
      </div>
    </section>
  );
}
