"""Build a provider snapshot and an honest change file.

The committed directory is a single point in time. This script writes a small
baseline for the site and can compare two full snapshots when they are
available. It never invents a previous snapshot or treats a missing row as a
closure.

Usage:
    python scripts/export_provider_changes.py
    python scripts/export_provider_changes.py --full-out /tmp/old.json
    python scripts/export_provider_changes.py --previous /tmp/old.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCHEMA = "atlas-provider-changes/1"
SNAPSHOT_SCHEMA = "atlas-provider-snapshot/1"
FIELDS = ("id", "ods_code", "cqc_location_id", "name", "type", "sector", "status", "region")


def _text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _row(record: dict[str, Any]) -> dict[str, Any]:
    return {field: _text(record.get(field)) for field in FIELDS}


def _key(record: dict[str, Any]) -> str:
    return str(record.get("id"))


def read_providers(directory: Path) -> list[dict[str, Any]]:
    """Read every committed directory file once, in a stable order."""

    records: list[dict[str, Any]] = []
    for path in sorted(directory.glob("*/*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        fields = payload.get("fields") or []
        positions = {name: index for index, name in enumerate(fields)}
        for raw in payload.get("rows") or []:
            record = {
                field: raw[positions[field]] if field in positions and positions[field] < len(raw) else None
                for field in FIELDS
            }
            if record.get("id") is None:
                continue
            records.append(_row(record))
    records.sort(key=_key)
    return records


def checksum(records: list[dict[str, Any]]) -> str:
    digest = hashlib.sha256()
    for record in records:
        line = json.dumps([record.get(field) for field in FIELDS], ensure_ascii=False, separators=(",", ":"))
        digest.update(line.encode("utf-8"))
        digest.update(b"\n")
    return f"sha256:{digest.hexdigest()}"


def _generated_at(directory: Path) -> str:
    index_path = directory / "index.json"
    if index_path.exists():
        payload = json.loads(index_path.read_text(encoding="utf-8"))
        value = payload.get("generated")
        if value:
            return str(value)
    return datetime.now(timezone.utc).date().isoformat()


def build_snapshot(directory: Path) -> dict[str, Any]:
    records = read_providers(directory)
    return {
        "schema": SNAPSHOT_SCHEMA,
        "generated_at": _generated_at(directory),
        "provider_count": len(records),
        "by_region": dict(sorted(Counter(record.get("region") or "No region" for record in records).items())),
        "by_type": dict(sorted(Counter(record.get("type") or "unknown" for record in records).items())),
        "checksum": checksum(records),
        "providers": records,
    }


def _summary(records: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "provider_count": len(records),
        "by_region": dict(sorted(Counter(record.get("region") or "No region" for record in records).items())),
        "by_type": dict(sorted(Counter(record.get("type") or "unknown" for record in records).items())),
        "checksum": checksum(records),
    }


def _change(kind: str, key: str, old: dict[str, Any] | None, new: dict[str, Any] | None) -> dict[str, Any]:
    current = new or old or {}
    return {
        "kind": kind,
        "key": key,
        "name": current.get("name") or f"Provider {key}",
        "old": old,
        "new": new,
    }


def diff_snapshots(previous: dict[str, Any], current: dict[str, Any]) -> list[dict[str, Any]]:
    """Compare identity fields. A missing row is not labelled as a closure."""

    if not isinstance(previous.get("providers"), list):
        raise ValueError(
            "The previous snapshot has no per-provider rows. "
            "Pass a full snapshot written with --full-out, not the compact baseline."
        )

    old_rows = {_key(row): _row(row) for row in previous["providers"] if row.get("id") is not None}
    new_rows = {_key(row): _row(row) for row in current["providers"] if row.get("id") is not None}
    changes: list[dict[str, Any]] = []

    for key in sorted(new_rows.keys() - old_rows.keys()):
        changes.append(_change("added", key, None, new_rows[key]))
    for key in sorted(old_rows.keys() - new_rows.keys()):
        changes.append(_change("removed", key, old_rows[key], None))

    for key in sorted(old_rows.keys() & new_rows.keys()):
        old = old_rows[key]
        new = new_rows[key]
        if old.get("status") != new.get("status"):
            kind = "closed" if new.get("status") == "closed" else "status_changed"
            changes.append(_change(kind, key, old, new))
        if old.get("name") != new.get("name"):
            changes.append(_change("renamed", key, old, new))
        if old.get("type") != new.get("type"):
            changes.append(_change("type_changed", key, old, new))
        if old.get("region") != new.get("region"):
            changes.append(_change("region_changed", key, old, new))

    return changes


def build_changes(directory: Path, previous_path: Path | None = None) -> dict[str, Any]:
    snapshot = build_snapshot(directory)
    summary = _summary(snapshot["providers"])
    previous: dict[str, Any] | None = None
    changes: list[dict[str, Any]] = []

    if previous_path is not None:
        previous_payload = json.loads(previous_path.read_text(encoding="utf-8"))
        previous = {
            "generated_at": previous_payload.get("generated_at"),
            "provider_count": previous_payload.get("provider_count"),
            "checksum": previous_payload.get("checksum"),
        }
        changes = diff_snapshots(previous_payload, snapshot)

    counts = Counter(change["kind"] for change in changes)
    return {
        "schema": SCHEMA,
        "generated_at": snapshot["generated_at"],
        "baseline": summary,
        "previous": previous,
        "comparison": {
            "available": previous is not None,
            "method": "identity fields compared by provider id",
            "note": (
                "A missing provider is reported as removed from the directory, not as closed. "
                "A closure needs a published closed status."
                if previous is not None
                else "The committed file stores counts and a checksum only. A full snapshot made with "
                "--full-out is needed to compare providers."
            ),
        },
        "summary": dict(sorted(counts.items())),
        "changes": changes,
        "note": (
            "Baseline only. No earlier snapshot is held, so no changes can be reported. "
            "The next run with a full previous snapshot will list additions, removals, "
            "closures, renames and type or region changes."
            if previous is None
            else "Changes compare two full provider snapshots by provider id. The atlas does not "
            "infer a closure from a missing row."
        ),
    }


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=root / "samples/public/data/directory")
    parser.add_argument("--out", type=Path, default=root / "samples/public/data/provider-changes.json")
    parser.add_argument("--previous", type=Path, help="Full snapshot written earlier with --full-out.")
    parser.add_argument("--full-out", type=Path, help="Write the full current snapshot for a future comparison.")
    args = parser.parse_args()

    payload = build_changes(args.directory, args.previous)
    write_json(args.out, payload)
    if args.full_out:
        write_json(args.full_out, build_snapshot(args.directory))
    print(
        f"Wrote {args.out} with {payload['baseline']['provider_count']:,} providers "
        f"and {len(payload['changes'])} changes."
    )


if __name__ == "__main__":
    main()
