import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "export_provider_changes.py"

spec = importlib.util.spec_from_file_location("export_provider_changes", SCRIPT)
module = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(module)

FIELDS = [
    "id",
    "ods_code",
    "cqc_location_id",
    "name",
    "type",
    "sector",
    "status",
    "region",
]


def write_directory(path: Path, rows: list[dict], generated: str = "2026-01-01") -> None:
    (path / "region").mkdir(parents=True)
    (path / "index.json").write_text(json.dumps({"generated": generated}), encoding="utf-8")
    values = [[row.get(field) for field in FIELDS] for row in rows]
    (path / "region" / "providers.json").write_text(
        json.dumps({"fields": FIELDS, "rows": values}), encoding="utf-8"
    )


def provider(key: int, name: str = "Alpha", **changes) -> dict:
    row = {
        "id": key,
        "ods_code": f"ODS{key}",
        "cqc_location_id": f"1-{key}",
        "name": name,
        "type": "hospital",
        "sector": "NHS",
        "status": "active",
        "region": "North West",
    }
    row.update(changes)
    return row


def test_baseline_has_no_invented_previous_or_changes(tmp_path: Path) -> None:
    directory = tmp_path / "current"
    write_directory(directory, [provider(1), provider(2)], generated="2026-02-02")

    payload = module.build_changes(directory)

    assert payload["generated_at"] == "2026-02-02"
    assert payload["baseline"]["provider_count"] == 2
    assert payload["previous"] is None
    assert payload["changes"] == []
    assert "Baseline only" in payload["note"]
    assert "No earlier snapshot" in payload["note"]
    assert payload["comparison"]["available"] is False


def test_diff_reports_each_identity_change_without_inventing_rows(tmp_path: Path) -> None:
    old_dir = tmp_path / "old"
    new_dir = tmp_path / "new"
    write_directory(
        old_dir,
        [
            provider(1, "Same"),
            provider(2, "Old name"),
            provider(3, "Type move", type="clinic"),
            provider(4, "Region move", region="North West"),
            provider(5, "Removed"),
            provider(6, "Closes"),
        ],
        generated="2026-01-01",
    )
    write_directory(
        new_dir,
        [
            provider(1, "Same"),
            provider(2, "New name"),
            provider(3, "Type move", type="hospital"),
            provider(4, "Region move", region="London"),
            provider(6, "Closes", status="closed"),
            provider(7, "Added"),
        ],
        generated="2026-02-01",
    )

    old_snapshot = module.build_snapshot(old_dir)
    previous_path = tmp_path / "old-snapshot.json"
    previous_path.write_text(json.dumps(old_snapshot), encoding="utf-8")
    payload = module.build_changes(new_dir, previous_path)

    kinds = sorted(change["kind"] for change in payload["changes"])
    assert kinds == ["added", "closed", "region_changed", "removed", "renamed", "type_changed"]
    assert payload["summary"] == {
        "added": 1,
        "closed": 1,
        "region_changed": 1,
        "removed": 1,
        "renamed": 1,
        "type_changed": 1,
    }
    assert payload["previous"]["generated_at"] == "2026-01-01"

    removed = next(change for change in payload["changes"] if change["kind"] == "removed")
    assert removed["key"] == "5"
    assert removed["new"] is None
    assert "not as closed" in payload["comparison"]["note"]

    added = next(change for change in payload["changes"] if change["kind"] == "added")
    assert added["key"] == "7"
    assert added["old"] is None


def test_compact_snapshot_cannot_be_used_to_invent_a_diff(tmp_path: Path) -> None:
    directory = tmp_path / "current"
    write_directory(directory, [provider(1)])
    compact = module._summary(module.read_providers(directory))

    try:
        module.diff_snapshots(compact, module.build_snapshot(directory))
    except ValueError as error:
        assert "no per-provider rows" in str(error)
    else:
        raise AssertionError("a compact summary must not produce a provider diff")
