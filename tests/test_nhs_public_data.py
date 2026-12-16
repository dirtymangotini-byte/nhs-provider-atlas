from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from atlas.ingest import nhs_public_data as loader


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _manifest_for(files: list[dict[str, object]], datasets: list[dict[str, object]]) -> dict[str, object]:
    return {
        "name": "nhs-public-data",
        "version": 1,
        "run_date": "2026-12-16T00:51:40Z",
        "license": "MIT",
        "dataset_path": "data/tidy",
        "raw_path": "data/raw",
        "raw_index_path": "data/raw/index.json",
        "dataset_format": "Parquet (zstd), one tidy long dataset partitioned by source and area",
        "raw_format": "Original downloaded files, one folder per source and period",
        "raw_summary": {},
        "raw_files": [],
        "dataset_sha256": "0" * 64,
        "dataset_bytes": sum(int(item["bytes"]) for item in files),
        "dataset_file_count": len(files),
        "dataset_files": files,
        "raw_file_count": 0,
        "rows": sum(int(item["rows"]) for item in files),
        "schema": loader.EXPECTED_SCHEMA,
        "schema_types": {column: "string" for column in loader.EXPECTED_SCHEMA},
        "source_count": 2,
        "sources": {
            "nhsbsa": {
                "status": "ok",
                "rows": sum(int(item["rows"]) for item in files if item["source"] == "nhsbsa"),
                "datasets": 1,
                "periods": ["2026-09"],
                "notes": [],
            },
            "nhs-digital": {
                "status": "unsourceable",
                "rows": 0,
                "datasets": 0,
                "periods": [],
                "notes": ["Blocked by a browser challenge"],
                "error": "HTTP 403",
            },
        },
        "datasets": datasets,
        "unsourceable": [
            {
                "source": "nhs-digital",
                "url": "https://digital.nhs.uk/data-and-information/publications/statistical",
                "error": "HTTP 403",
                "notes": ["Blocked by a browser challenge"],
            }
        ],
    }


def _write_tidy(path: Path, rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data: dict[str, list[object]] = {column: [] for column in loader.EXPECTED_SCHEMA}
    for row in rows:
        for column in loader.EXPECTED_SCHEMA:
            data[column].append(row.get(column))
    table = pa.table(
        {
            column: pa.array(
                values,
                type=pa.float64() if column == "value" else pa.string(),
            )
            for column, values in data.items()
        }
    )
    pq.write_table(table, path)


def _fixture(tmp_path: Path) -> tuple[dict[str, object], Path]:
    tidy = tmp_path / "data" / "tidy" / "source=nhsbsa" / "area=hospital-prescribing-dispensed-in-the-community"
    hospital = tidy / "part-000.parquet"
    _write_tidy(
        hospital,
        [
            {
                "source": "nhsbsa",
                "area": "hospital-prescribing-dispensed-in-the-community",
                "dataset": "HOSPITAL_DISP_COMMUNITY_202609",
                "period": "2026-09",
                "period_start": "2026-09-01",
                "period_end": "2026-09-30",
                "period_type": "month",
                "org_code": "R0A00",
                "org_name": None,
                "geography_level": "trust",
                "metric": "TOTAL_ITEMS",
                "dimensions": '{"HOSPITAL_TRUST":"MANCHESTER EXAMPLE TRUST"}',
                "value": 12.0,
                "value_text": None,
                "unit": "count",
                "source_url": "https://example.test/hospital.csv",
                "source_file_sha256": "a" * 64,
                "fetched_at": "2026-12-15T22:46:16Z",
            },
            {
                "source": "nhsbsa",
                "area": "hospital-prescribing-dispensed-in-the-community",
                "dataset": "HOSPITAL_DISP_COMMUNITY_202609",
                "period": "2026-09",
                "period_start": "2026-09-01",
                "period_end": "2026-09-30",
                "period_type": "month",
                "org_code": "R0A00",
                "org_name": None,
                "geography_level": "trust",
                "metric": "TOTAL_ACTUAL_COST",
                "dimensions": '{"HOSPITAL_TRUST":"MANCHESTER EXAMPLE TRUST"}',
                "value": 15.5,
                "value_text": None,
                "unit": None,
                "source_url": "https://example.test/hospital.csv",
                "source_file_sha256": "a" * 64,
                "fetched_at": "2026-12-15T22:46:16Z",
            },
            {
                "source": "nhsbsa",
                "area": "hospital-prescribing-dispensed-in-the-community",
                "dataset": "HOSPITAL_DISP_COMMUNITY_202609",
                "period": "2026-09",
                "period_start": "2026-09-01",
                "period_end": "2026-09-30",
                "period_type": "month",
                "org_code": "ZZZ00",
                "org_name": None,
                "geography_level": "trust",
                "metric": "TOTAL_ITEMS",
                "dimensions": '{"HOSPITAL_TRUST":"UNKNOWN CODE TRUST"}',
                "value": 3.0,
                "value_text": None,
                "unit": "count",
                "source_url": "https://example.test/hospital.csv",
                "source_file_sha256": "a" * 64,
                "fetched_at": "2026-12-15T22:46:16Z",
            },
        ],
    )
    hcai = tmp_path / "data" / "tidy" / "source=ukhsa" / "area=healthcare-associated-infections" / "part-000.parquet"
    _write_tidy(
        hcai,
        [
            {
                "source": "ukhsa",
                "area": "healthcare-associated-infections",
                "dataset": "ukhsa-hcai-monthly",
                "period": "2026",
                "period_type": "year",
                "org_code": "R0A",
                "org_name": "MANCHESTER EXAMPLE TRUST",
                "geography_level": "trust",
                "metric": "Total cases",
                "dimensions": '{"Collection":"E. coli","sheet":"Table_2_raw_data"}',
                "value": 5.0,
                "source_url": "https://example.test/hcai.ods",
                "fetched_at": "2026-12-16T00:48:11Z",
            }
        ],
    )
    files = [
        {
            "path": "data/tidy/source=nhsbsa/area=hospital-prescribing-dispensed-in-the-community/part-000.parquet",
            "source": "nhsbsa",
            "area": "hospital-prescribing-dispensed-in-the-community",
            "rows": 3,
            "bytes": hospital.stat().st_size,
            "sha256": _sha(hospital),
        },
        {
            "path": "data/tidy/source=ukhsa/area=healthcare-associated-infections/part-000.parquet",
            "source": "ukhsa",
            "area": "healthcare-associated-infections",
            "rows": 1,
            "bytes": hcai.stat().st_size,
            "sha256": _sha(hcai),
        },
    ]
    datasets = [
        {
            "source": "nhsbsa",
            "area": "hospital-prescribing-dispensed-in-the-community",
            "dataset": "HOSPITAL_DISP_COMMUNITY_202609",
            "period": "2026-09",
            "rows": 3,
            "metrics": 2,
            "status": "ok",
            "note": "",
            "source_urls": ["https://example.test/hospital.csv"],
            "area_url": "",
        },
        {
            "source": "ukhsa",
            "area": "healthcare-associated-infections",
            "dataset": "ukhsa-hcai-monthly",
            "period": "2026",
            "rows": 1,
            "metrics": 1,
            "status": "ok",
            "note": "",
            "source_urls": ["https://example.test/hcai.ods"],
            "area_url": "",
        },
        {
            "source": "ons",
            "area": "ons",
            "dataset": "mid-year-pop-est",
            "period": "",
            "rows": 0,
            "metrics": 0,
            "status": "skipped_oversize",
            "note": "CSV is 68413226 bytes, over the file guard",
            "source_urls": ["https://example.test/mid-year.csv"],
            "area_url": "",
        },
    ]
    manifest = _manifest_for(files, datasets)
    manifest["sources"]["ukhsa"] = {
        "status": "ok",
        "rows": 1,
        "datasets": 1,
        "periods": ["2026"],
        "notes": [],
    }
    return manifest, tmp_path


def test_validate_manifest_rejects_schema_changes() -> None:
    manifest = _manifest_for(
        [
            {
                "path": "data/tidy/a.parquet",
                "source": "x",
                "area": "a",
                "rows": 1,
                "bytes": 1,
                "sha256": "0" * 64,
            }
        ],
        [
            {
                "source": "x",
                "area": "a",
                "dataset": "d",
                "period": "2026",
                "rows": 1,
                "metrics": 1,
                "status": "ok",
                "source_urls": [],
            }
        ],
    )
    loader.validate_manifest(manifest)

    changed = dict(manifest)
    changed["schema"] = list(loader.EXPECTED_SCHEMA) + ["new_column"]
    with pytest.raises(loader.ManifestSchemaError, match="new columns: new_column"):
        loader.validate_manifest(changed)

    missing = dict(manifest)
    missing.pop("dataset_files")
    with pytest.raises(loader.ManifestSchemaError, match="missing the field 'dataset_files'"):
        loader.validate_manifest(missing)

    wrong_version = dict(manifest)
    wrong_version["version"] = 2
    with pytest.raises(loader.ManifestSchemaError, match="supports version 1"):
        loader.validate_manifest(wrong_version)


def test_check_manifest_cli_fails_loudly_on_schema(tmp_path: Path) -> None:
    manifest = _manifest_for(
        [
            {
                "path": "data/tidy/a.parquet",
                "source": "x",
                "area": "a",
                "rows": 1,
                "bytes": 1,
                "sha256": "0" * 64,
            }
        ],
        [
            {
                "source": "x",
                "area": "a",
                "dataset": "d",
                "period": "2026",
                "rows": 1,
                "metrics": 1,
                "status": "ok",
                "source_urls": [],
            }
        ],
    )
    manifest["schema"] = list(loader.EXPECTED_SCHEMA)[:-1]
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps(manifest), encoding="utf-8")
    assert loader.main(["--manifest", str(path), "--check-only"]) == 2


def test_download_verifies_sha256(tmp_path: Path) -> None:
    source = tmp_path / "source" / "data" / "tidy" / "part-000.parquet"
    source.parent.mkdir(parents=True)
    source.write_bytes(b"not a real parquet file")
    entry = {
        "path": "data/tidy/part-000.parquet",
        "source": "x",
        "area": "a",
        "rows": 1,
        "bytes": source.stat().st_size,
        "sha256": _sha(source),
    }
    cache = tmp_path / "cache"
    good = loader.fetch_files({"dataset_files": [entry]}, str(tmp_path / "source"), cache)
    assert good[entry["path"]].read_bytes() == b"not a real parquet file"

    bad = dict(entry)
    bad["sha256"] = "f" * 64
    with pytest.raises(loader.DownloadError, match="SHA-256 mismatch"):
        loader.fetch_files({"dataset_files": [bad]}, str(tmp_path / "source"), tmp_path / "cache2")

    wrong_size = dict(entry)
    wrong_size["bytes"] = 999
    with pytest.raises(loader.DownloadError, match="Size mismatch"):
        loader.fetch_files({"dataset_files": [wrong_size]}, str(tmp_path / "source"), tmp_path / "cache3")


def test_match_trust_code_does_not_guess() -> None:
    trusts = {"R0A": "Manchester University NHS Foundation Trust", "G6V2S": "North London"}
    assert loader.match_trust_code("R0A", trusts) == ("R0A", "exact")
    assert loader.match_trust_code("R0A00", trusts) == ("R0A", "suffix-00")
    assert loader.match_trust_code("G6V2S", trusts) == ("G6V2S", "exact")
    assert loader.match_trust_code("ZZZ00", trusts) == (None, None)
    assert loader.match_trust_code("ZZZ", trusts) == (None, None)


def test_build_all_keeps_real_rows_and_join_result(tmp_path: Path) -> None:
    manifest, base = _fixture(tmp_path)
    files = loader.fetch_files(manifest, str(base), tmp_path / "cache")
    out = tmp_path / "out"
    payloads = loader.build_all(manifest, files, out)

    assert (out / "overview.json").exists()
    overview = payloads["overview"]
    assert overview["manifest"]["rows"] == 4
    assert overview["totals"]["datasets"] == 3
    assert overview["gaps"][0]["kind"] == "unsourceable"
    assert any(gap["kind"] == "skipped_oversize" for gap in overview["gaps"])
    assert overview["joins"]["hcai"]["matched"] == 1
    assert overview["joins"]["hospital_prescribing"]["matched"] == 1
    assert overview["joins"]["hospital_prescribing"]["unmatched"] == ["ZZZ00"]

    nhsbsa = payloads["nhsbsa"]
    hospital = nhsbsa["hospital_prescribing"]
    assert hospital["matched_trusts"] == 1
    assert hospital["unmatched_trusts"] == 1
    matched = next(row for row in hospital["rows"] if row["published_code"] == "R0A00")
    assert matched["trust_code"] == "R0A"
    assert matched["items"] == 12.0
    assert matched["actual_cost_gbp"] == 15.5
    assert matched["source_url"] == "https://example.test/hospital.csv"
    assert matched["fetched_at"] == "2026-12-15T22:46:16Z"
    assert not any(row["published_code"] == "R0A00" and row["items"] == 0 for row in hospital["rows"])

    # No rows for the other areas: the builder writes empty lists, not invented figures.
    assert payloads["ukhsa"]["healthcare_infections"]["monthly"] == []
    assert payloads["ons"]["healthy_life_expectancy"]["rows"] == []
    assert (out / "nhs-digital.json").exists()
    assert payloads["nhs-digital"]["source"]["rows"] == 0


def test_read_report_validates_shape(tmp_path: Path) -> None:
    assert loader._read_report(str(tmp_path / "manifest.json")) == {}
    manifest = tmp_path / "manifest.json"
    manifest.write_text("{}", encoding="utf-8")
    (tmp_path / "report.json").write_text('{"sources": "not a list"}', encoding="utf-8")
    with pytest.raises(loader.ReportSchemaError, match="'sources' list"):
        loader._read_report(str(manifest))


def test_nhs_digital_builder_keeps_cap_mirror_licence_and_gaps(tmp_path: Path) -> None:
    manifest, _ = _fixture(tmp_path)
    manifest["sources"]["nhs-digital"] = {
        "status": "ok",
        "rows": 100,
        "datasets": 2,
        "periods": ["2026-10"],
        "notes": [],
        "license": "Open Government Licence v3.0 (OGL)",
        "method": "playwright-chromium",
    }
    manifest["datasets"].extend(
        [
            {
                "source": "nhs-digital",
                "area": "series-ok",
                "dataset": "ok-file",
                "period": "2026-10",
                "rows": 100,
                "metrics": 2,
                "status": "ok",
                "note": "",
                "source_urls": ["https://files.digital.nhs.uk/ok.csv"],
                "area_url": "https://digital.nhs.uk/series-ok",
                "license": "Open Government Licence v3.0 (OGL)",
            },
            {
                "source": "nhs-digital",
                "area": "series-failed",
                "dataset": "csv-data-pack-2023-24-v2",
                "period": "2023-24",
                "rows": 0,
                "metrics": 0,
                "status": "failed",
                "note": "HTTP 503 browser challenge or access block",
                "source_urls": [
                    "https://files.digital.nhs.uk/4D/088189/CSV%20data%20pack%202023-24%20%28V2%29.zip"
                ],
                "area_url": "https://digital.nhs.uk/adult-social-care/2023-24",
            },
        ]
    )
    manifest["raw_files"] = [
        {
            "source": "nhs-digital",
            "url": "https://files.digital.nhs.uk/ok.csv",
            "fetched_at": "2026-12-16T02:44:40Z",
            "area": "series-ok",
        }
    ]
    report = {
        "sources": [
            {
                "source": "nhs-digital",
                "rows": 100,
                "datasets_recorded": 2,
                "row_cap": 100,
                "rows_capped": 42,
                "license": "Open Government Licence v3.0 (OGL)",
                "method": "playwright-chromium",
                "url": "https://digital.nhs.uk/data-and-information/publications/statistical",
                "discovery_proxy": {
                    "base": "https://nhsd-proxy.openprescribing.net",
                    "pages": 42,
                },
                "browser_requests": 311,
                "blocked": [
                    {
                        "url": "https://files.digital.nhs.uk/4D/088189/CSV%20data%20pack%202023-24%20%28V2%29.zip",
                        "reason": "HTTP 503 browser challenge or access block",
                    }
                ],
                "files": [
                    {
                        "url": "https://files.digital.nhs.uk/4D/088189/CSV%20data%20pack%202023-24%20%28V2%29.zip",
                        "file_name": "CSV%20data%20pack%202023-24%20%28V2%29.zip",
                        "status": "failed",
                        "bytes": 0,
                        "series": "series-failed",
                    }
                ],
                "series": [
                    {
                        "slug": "series-ok",
                        "title": "Series with rows",
                        "work_area": "test",
                        "series_url": "https://digital.nhs.uk/series-ok",
                        "edition_url": "https://digital.nhs.uk/series-ok/2026-10",
                        "period": "2026-10",
                        "status": "ok",
                        "rows": 100,
                        "files_found": 1,
                        "notes": [],
                    },
                    {
                        "slug": "nhse-ae-attendances-and-emergency-admissions",
                        "title": "A&E Attendances and Emergency Admissions",
                        "work_area": "hospital-activity",
                        "series_url": "https://digital.nhs.uk/ae",
                        "edition_url": "https://digital.nhs.uk/ae/feb-2026",
                        "period": "2026-02",
                        "status": "empty",
                        "rows": 0,
                        "files_found": 0,
                        "notes": [],
                    },
                ],
            }
        ]
    }

    payload = loader.build_nhs_digital(manifest, report)
    source = payload["source"]
    assert source["rows"] == 100
    assert source["row_cap"] == 100
    assert source["rows_capped"] == 42
    assert source["license"] == "Open Government Licence v3.0 (OGL)"
    assert source["last_fetch"] == "2026-12-16T02:44:40Z"
    assert source["series_with_rows"] == 1
    assert source["series_empty"] == 1
    assert any("OpenPrescribing mirror" in note for note in payload["notes"])
    assert any("future availability is not guaranteed" in note for note in payload["notes"])
    assert payload["gaps"]["blocked"][0]["title"] == "CSV data pack 2023-24 (V2).zip returned HTTP 503"
    assert len(payload["gaps"]["series_empty"]) == 1
    assert "points to NHS England" in payload["gaps"]["series_empty"][0]["note"]
    assert payload["datasets"][0]["last_fetch"] == "2026-12-16T02:44:40Z"

    # The overview carries the cap fields and adds the no-file series gap from the report.
    overview = loader.build_overview(
        manifest, loader.fetch_files(manifest, str(tmp_path), tmp_path / "cache"), loader._trust_directory(), report
    )
    nd_source = next(item for item in overview["sources"] if item["key"] == "nhs-digital")
    assert nd_source["rows"] == 100
    assert nd_source["row_cap"] == 100
    assert nd_source["rows_capped"] == 42
    assert any(gap["kind"] == "series_empty" for gap in overview["gaps"])
    assert any("future availability is not guaranteed" in note for note in nd_source["notes"])
