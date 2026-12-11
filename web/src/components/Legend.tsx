import { TYPE_GROUPS, type TypeGroup } from '../lib/format';

type Props = {
  counts: Map<string, number>;
  hidden: Set<string>;
  onToggle: (groupId: string) => void;
};

export function Legend({ counts, hidden, onToggle }: Props) {
  const visible = TYPE_GROUPS.filter((group) => (counts.get(group.id) ?? 0) > 0);
  if (visible.length === 0) return null;

  return (
    <div className="legend" aria-label="Map legend">
      <div className="legend-title">Provider type · click to hide</div>
      {visible.map((group: TypeGroup) => (
        <button
          key={group.id}
          type="button"
          className="legend-item"
          aria-pressed={!hidden.has(group.id)}
          onClick={() => onToggle(group.id)}
        >
          <span className="swatch" style={{ background: group.colour }} aria-hidden="true" />
          <span>{group.label}</span>
          <span className="legend-count">{counts.get(group.id)?.toLocaleString('en-GB')}</span>
        </button>
      ))}
    </div>
  );
}
