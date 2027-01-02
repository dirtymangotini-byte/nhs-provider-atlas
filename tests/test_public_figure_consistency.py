"""Regression checks: published figures, page data and source extracts agree.

The small source extracts in tests/fixtures/source are the published headline
rows from the NHS England October 2026 combined CSV, the September 2026
combined CSV and the October 2026 DM01 provider workbook. They are committed
so the checks run offline in CI and catch a page or data figure drifting away
from its published source.

Retired diagnostics headline: the old at-a-glance October 2026 figure
(1,835,222 waiting; 20.37% waiting 6+ weeks) came from the old analysis.py
sum over every diagnostics row that orgs.org_level classified as a trust by
its 3-character code. That set included independent providers with 3-character
codes (ADW and AY1 in the October DM01 workbook sample), so it is neither the
152 R-code NHS trust sum (1,722,219; 20.8%) nor published England (1,870,606;
20.41%). The earlier at-a-glance diagnostics points used the same provider-sum
method. Every point now uses the published England total from the corrected
NHS England monthly diagnostics time series. Do not reuse the provider sums.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "samples" / "public" / "data"
FIXTURES = ROOT / "tests" / "fixtures" / "source"
PAGES = ROOT / "web" / "src" / "pages"
PERIODS = ("2026-09", "2026-10")
CANCER_MEASURE = {
    "cancer_62d": "cancer_62d",
    "cancer_31d": "cancer_31d",
    "cancer_28d": "cancer_28_day",
}


def load(name: str) -> dict:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def read_cancer(period: str) -> dict[tuple[str, str], dict]:
    rows = {}
    with (FIXTURES / f"cancer_{period}.csv").open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            rows[(row["standard"], row["org_code"])] = {
                "total": float(row["total"]),
                "within": float(row["within"]),
                "performance_pct": float(row["performance_pct"]),
            }
    return rows


def test_cancer_headline_matches_source_and_every_page() -> None:
    glance = load("at-a-glance.json")
    cancer = load("cancer-standards.json")
    index = load("index.json")
    standards = load("standards-2027.json")

    assert cancer["period"] == "2026-10"
    assert cancer["checked"]["period"] == "2026-10"
    for definition in cancer["standards"]:
        assert definition["definition"]

    # The national series and every trust measure use the published all-cancer
    # headline row for each standard and month.
    for period in PERIODS:
        source = read_cancer(period)
        for source_key, measure_key in (("cancer_62d", "cancer_62d"), ("cancer_28d", "cancer_28d")):
            published = round(source[(source_key, "Total")]["performance_pct"], 2)
            measure = next(m for m in glance["measures"] if m["key"] == measure_key)
            point = next(p for p in measure["series"] if p["period"] == period)
            assert point["value"] == published, (period, source_key, point, published)
        for (source_key, code), entry in source.items():
            if code == "Total":
                continue
            trust_path = DATA / "trusts" / f"{code}.json"
            if not trust_path.exists():
                continue
            detail = json.loads(trust_path.read_text(encoding="utf-8"))
            measure_key = CANCER_MEASURE[source_key]
            measure = next((m for m in detail["measures"] if m["key"] == measure_key), None)
            assert measure is not None, (period, code, source_key)
            values = dict(measure["values"])
            expected = round(entry["performance_pct"], 1)
            assert values[period] == expected, (period, code, source_key, values.get(period), expected)

    # September at-a-glance uses the published England total (70.65), not the
    # sum of the trust rows (70.63).
    sep = read_cancer("2026-09")
    trust_rows = [value for (key, code), value in sep.items() if key == "cancer_62d" and code != "Total"]
    trust_sum = round(
        100 * sum(row["within"] for row in trust_rows) / sum(row["total"] for row in trust_rows), 2
    )
    glance_62d = next(m for m in glance["measures"] if m["key"] == "cancer_62d")
    sep_point = next(p for p in glance_62d["series"] if p["period"] == "2026-09")
    assert sep_point["value"] == round(sep[("cancer_62d", "Total")]["performance_pct"], 2)
    assert sep_point["value"] != trust_sum

    # Latest October page values match the source totals and trust rows.
    latest = read_cancer("2026-10")
    for item in cancer["national"]:
        assert item["held"] is True
        assert item["value"] == round(latest[(item["key"], "Total")]["performance_pct"], 1)
    for row in cancer["rows"]:
        for item in row["standards"]:
            source = latest.get((item["key"], row["code"]))
            if source is None:
                assert item["held"] is False
                assert item["value"] is None
                assert item["why"]
            else:
                assert item["held"] is True
                assert item["value"] == round(source["performance_pct"], 1), (row["code"], item["key"])

    # Teesside/Manchester checks: R0A agrees across every page and measure.
    r0a = next(row for row in cancer["rows"] if row["code"] == "R0A")
    r0a_values = {item["key"]: item["value"] for item in r0a["standards"]}
    assert r0a_values == {"cancer_28d": 83.7, "cancer_31d": 92.9, "cancer_62d": 78.7}
    detail = json.loads((DATA / "trusts" / "R0A.json").read_text(encoding="utf-8"))
    measures = {m["key"]: m for m in detail["measures"]}
    for measure_key, expected in (
        ("cancer_62d", 78.7),
        ("cancer_31d", 92.9),
        ("cancer_28_day", 83.7),
    ):
        assert measures[measure_key]["latest"] == expected
        assert measures[measure_key]["values"][-1][0] == "2026-10"
    trust_standards = {item["key"]: item for item in detail["standards"]}
    assert trust_standards["cancer_62d"]["value"] == 78.7
    assert trust_standards["cancer_28_day"]["value"] == 83.7

    # 31-day is held on standards-2027 with the same values as the cancer page.
    floors = {floor["key"]: floor for floor in standards["floors"]}
    assert floors["cancer_31d_94"]["held"] is True
    assert floors["cancer_31d_94"]["why"] is None
    summary = {item["floor_key"]: item for item in standards["summary"]}
    assert summary["cancer_31d_94"]["held"] is True
    rows_31d = [row for row in standards["rows"] if row["floor_key"] == "cancer_31d_94"]
    assert len(rows_31d) == 133 == summary["cancer_31d_94"]["trusts"]
    assert all(row["value"] is not None for row in rows_31d)
    for row in rows_31d:
        expected = round(latest[("cancer_31d", row["trust_code"])]["performance_pct"], 1)
        assert row["value"] == expected, (row["trust_code"], row["value"], expected)
        assert row["period"] == "2026-10"
    r0a_31d = next(row for row in rows_31d if row["trust_code"] == "R0A")
    assert r0a_31d["value"] == 92.9
    for row in standards["rows"]:
        if row["floor_key"] == "cancer_62d_80" and row["period"] == "2026-10":
            expected = round(latest[("cancer_62d", row["trust_code"])]["performance_pct"], 1)
            assert row["value"] == expected, (row["trust_code"], row["value"], expected)

    # England figures agree across at-a-glance, #/standards and cancer-standards.
    for source_key, rule_key, measure_key in (
        ("cancer_62d", "cancer_62d", "cancer_62d"),
        ("cancer_28d", "cancer_28_day", "cancer_28d"),
    ):
        published = round(latest[(source_key, "Total")]["performance_pct"], 2)
        measure = next(m for m in glance["measures"] if m["key"] == measure_key)
        rule = next(item for item in index["standards"] if item["key"] == rule_key)
        national = next(item for item in cancer["national"] if item["key"] == source_key)
        assert measure["latest"] == published
        assert rule["england"] == published
        assert round(rule["england"], 1) == national["value"]
        assert measure["period"] == "2026-10"
        assert rule["period"] == "2026-10-01"
        assert "all" in measure["label"].lower()

    assert glance["checked"]["date"] == "2026-12-28"
    assert glance["checked"]["period"] == "2026-10"
    cancer_page = (PAGES / "CancerStandardsPage.tsx").read_text(encoding="utf-8")
    assert "September 2026" not in cancer_page
    assert "monthLabel(data.period)" in cancer_page
    assert "all-cancers headline definition" in cancer_page
    assert "Last checked" in cancer_page


def test_diagnostics_published_england_not_trust_sum() -> None:
    fixture = json.loads((FIXTURES / "diagnostics_2026-10.json").read_text(encoding="utf-8"))
    england = fixture["england"]
    trust_rows = fixture["rows"]
    assert england["waiting"] == 1870606
    assert england["six_plus"] == 381746
    assert len(trust_rows) == 152
    assert sum(row["waiting"] for row in trust_rows.values()) == 1722219
    assert sum(row["six_plus"] for row in trust_rows.values()) == 358026
    assert fixture["other_providers"] == 305
    assert fixture["other_waiting"] == 148387
    assert fixture["other_six_plus"] == 23720

    glance = load("at-a-glance.json")
    index = load("index.json")
    diagnostics = load("diagnostics-tests.json")
    waiting = next(m for m in glance["measures"] if m["key"] == "diagnostic_waiting_list")
    six = next(m for m in glance["measures"] if m["key"] == "diagnostic_6_weeks")
    assert waiting["latest"] == england["waiting"]
    assert waiting["series"][-1]["period"] == "2026-10"
    assert six["latest"] == round(england["share_pct"], 2)
    assert round(six["latest"], 1) == 20.4
    rule = next(item for item in index["standards"] if item["key"] == "diagnostics_6_weeks")
    assert rule["england"] == round(england["share_pct"], 2)
    assert rule["period"] == "2026-10-01"

    national = diagnostics["national"]
    held = diagnostics["held_sum"]
    assert national["label"] == "England (published total)"
    assert national["waiting"] == england["waiting"]
    assert national["six_plus"] == england["six_plus"]
    assert round(national["six_week_share"], 1) == 20.4
    assert held["label"] == f"sum of the {len(diagnostics['rows'])} trusts held (not England)"
    assert "not england" in held["label"].lower()
    assert held["trusts"] == len(trust_rows) == len(diagnostics["rows"]) == 152
    assert held["waiting"] == sum(row["waiting"] for row in trust_rows.values()) == 1722219
    assert held["six_plus"] == sum(row["six_plus"] for row in trust_rows.values()) == 358026
    assert round(held["six_week_share"], 1) == 20.8
    assert diagnostics["gap"]["waiting"] == england["waiting"] - held["waiting"] == 148387
    assert diagnostics["gap"]["six_plus"] == england["six_plus"] - held["six_plus"] == 23720
    assert "not in this table" in diagnostics["gap"]["note"]
    assert diagnostics["checked"]["period"] == "2026-10"
    assert diagnostics["checked"]["date"] == "2026-12-28"

    for row in diagnostics["rows"]:
        source = trust_rows[row["code"]]
        assert row["waiting"] == source["waiting"]
        assert row["six_plus"] == source["six_plus"]
    for code, source in trust_rows.items():
        trust_path = DATA / "trusts" / f"{code}.json"
        if not trust_path.exists():
            continue
        detail = json.loads(trust_path.read_text(encoding="utf-8"))
        measures = {m["key"]: m for m in detail["measures"]}
        assert dict(measures["diagnostics_waiting_list"]["values"])["2026-10"] == source["waiting"]
        six_measure = measures.get("diagnostics_6_weeks")
        if source["waiting"]:
            assert six_measure is not None
            expected_share = round(100 * source["six_plus"] / source["waiting"], 1)
            assert dict(six_measure["values"])["2026-10"] == expected_share
        else:
            assert six_measure is None or "2026-10" not in dict(six_measure["values"])

    page = (PAGES / "DiagnosticsTestsPage.tsx").read_text(encoding="utf-8")
    assert "England was at" not in page
    assert "the published England figure was" in page
    assert "{shareText(data.national.six_week_share)}" in page
    assert "{data.held_sum.label}" in page
    assert "not\n              England" in page or "not England" in page
    assert "Last checked" in page


def test_retired_diagnostics_headline_is_not_reused() -> None:
    glance = load("at-a-glance.json")
    waiting = next(m for m in glance["measures"] if m["key"] == "diagnostic_waiting_list")
    six = next(m for m in glance["measures"] if m["key"] == "diagnostic_6_weeks")
    assert waiting["latest"] == 1870606
    assert round(six["latest"], 2) == 20.41
    waiting_by_period = {point["period"]: point["value"] for point in waiting["series"]}
    six_by_period = {point["period"]: point["value"] for point in six["series"]}
    assert waiting_by_period["2026-10"] != 1835222
    assert six_by_period["2026-10"] != 20.37
    report = (ROOT / "docs" / "nhs-at-a-glance.md").read_text(encoding="utf-8")
    assert "| 2026-10 | 1,835,222 |" not in report
    assert "| Diagnostics: patients waiting | 1,835,222 |" not in report


def test_diagnostics_all_months_use_published_england_totals() -> None:
    published = json.loads(
        (FIXTURES / "diagnostics_england_timeseries.json").read_text(encoding="utf-8")
    )
    glance = load("at-a-glance.json")
    report_copy = json.loads(
        (ROOT / "samples" / "at-a-glance.json").read_text(encoding="utf-8")
    )
    waiting = next(m for m in glance["measures"] if m["key"] == "diagnostic_waiting_list")
    six = next(m for m in glance["measures"] if m["key"] == "diagnostic_6_weeks")
    waiting_by_period = {point["period"]: point["value"] for point in waiting["series"]}
    six_by_period = {point["period"]: point["value"] for point in six["series"]}
    periods = list(published["waiting"])
    assert list(waiting_by_period) == periods
    assert list(six_by_period) == periods
    for period in periods:
        assert waiting_by_period[period] == published["waiting"][period], period
        assert six_by_period[period] == published["six_week_share_pct"][period], period

    report_copy_waiting = next(
        m for m in report_copy["measures"] if m["key"] == "diagnostic_waiting_list"
    )
    report_copy_six = next(
        m for m in report_copy["measures"] if m["key"] == "diagnostic_6_weeks"
    )
    assert report_copy_waiting["series"] == waiting["series"]
    assert report_copy_six["series"] == six["series"]
    assert waiting["change"] == -4272
    assert waiting["direction"] == "improving"
    assert six["change"] == -2.15

    report = (ROOT / "docs" / "nhs-at-a-glance.md").read_text(encoding="utf-8")
    assert "| Diagnostics: patients waiting | 1,870,606 | 2026-10 | -4,272 | improving |" in report
    for period in periods:
        assert f"| {period} | {published['waiting'][period]:,} |" in report, period
        share = published["six_week_share_pct"][period]
        assert f"| {period} | {share:.1f}% |" in report, period


def test_no_public_page_labels_a_trust_sum_as_england() -> None:
    diagnostics = load("diagnostics-tests.json")
    assert diagnostics["national"]["waiting"] != sum(row["waiting"] for row in diagnostics["rows"])
    assert diagnostics["national"]["six_plus"] != sum(row["six_plus"] for row in diagnostics["rows"])
    assert "not england" in diagnostics["held_sum"]["label"].lower()
    assert "sum of the 152 trusts held" in diagnostics["held_sum"]["label"].lower()

    # No page hard-codes the trust-sum counts as England.
    for path in PAGES.glob("*.tsx"):
        text = path.read_text(encoding="utf-8")
        assert "1,722,219" not in text
        assert "1722219" not in text
        assert "358,026" not in text
        assert "358026" not in text

    # Any England-labelled object with waiting and six-plus counts in the
    # checked data files must carry the published England values.
    england_waiting = diagnostics["national"]["waiting"]
    england_six = diagnostics["national"]["six_plus"]
    for name in (
        "at-a-glance.json",
        "diagnostics-tests.json",
        "index.json",
        "cancer-standards.json",
        "standards-2027.json",
    ):
        payload = load(name)

        def walk(node: object) -> None:
            if isinstance(node, dict):
                label = str(node.get("label", ""))
                if (
                    "england" in label.lower()
                    and "not england" not in label.lower()
                    and "waiting" in node
                    and "six_plus" in node
                ):
                    assert (node["waiting"], node["six_plus"]) == (england_waiting, england_six)
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)

        walk(payload)

def _canonical_metric_value(key: str, value: object) -> object:
    """Round to the published precision so page copies compare fairly."""
    percent_keys = {
        "ae_4h",
        "rtt_18_weeks",
        "cancer_62d",
        "cancer_28d",
        "cancer_31d",
        "diagnostic_6_weeks",
    }
    if key in percent_keys:
        return round(float(value), 1)
    return int(round(float(value)))


def test_same_metric_same_period_agrees_between_pages() -> None:
    """Any two pages that show the same metric for the same period must agree."""
    glance = load("at-a-glance.json")
    index = load("index.json")
    cancer = load("cancer-standards.json")
    diagnostics = load("diagnostics-tests.json")
    observations: dict[tuple[str, str], dict[str, object]] = {}

    def record(key: str, period: str, page: str, value: object) -> None:
        canonical = _canonical_metric_value(key, value)
        bucket = observations.setdefault((key, str(period)[:7]), {})
        if page in bucket:
            assert bucket[page] == canonical, (key, period, page)
        bucket[page] = canonical

    for measure in glance["measures"]:
        for point in measure.get("series") or []:
            record(measure["key"], point["period"], "at-a-glance", point["value"])

    standard_keys = {"cancer_28_day": "cancer_28d"}
    for item in index.get("standards") or []:
        key = standard_keys.get(item["key"], item["key"])
        record(key, item["period"], "#/standards", item["england"])

    for item in cancer.get("national") or []:
        if item.get("held") and item.get("value") is not None:
            record(item["key"], cancer["period"], "#/cancer-standards", item["value"])

    diagnostics_national = diagnostics["national"]
    record(
        "diagnostic_waiting_list",
        diagnostics["period"],
        "#/diagnostics-tests",
        diagnostics_national["waiting"],
    )
    record(
        "diagnostic_6_weeks",
        diagnostics["period"],
        "#/diagnostics-tests",
        diagnostics_national["six_week_share"],
    )

    for (key, period), pages in observations.items():
        values = set(pages.values())
        assert len(values) == 1, (key, period, pages)

    # Trust-level copies of the same metric must also agree per period.
    trust_observations: dict[tuple[str, str, str], dict[str, object]] = {}

    def trust_record(key: str, period: str, code: str, page: str, value: object) -> None:
        canonical = _canonical_metric_value(key, value)
        bucket = trust_observations.setdefault((key, str(period)[:7], code), {})
        if page in bucket:
            assert bucket[page] == canonical, (key, period, code, page)
        bucket[page] = canonical

    trust_keys = {"cancer_28_day": "cancer_28d"}
    for row in cancer.get("rows") or []:
        for item in row.get("standards") or []:
            if item.get("held") and item.get("value") is not None:
                trust_record(item["key"], cancer["period"], row["code"], "#/cancer-standards", item["value"])

    for row in diagnostics.get("rows") or []:
        trust_record(
            "diagnostic_waiting_list",
            diagnostics["period"],
            row["code"],
            "#/diagnostics-tests",
            row["waiting"],
        )
        if row.get("waiting"):
            trust_record(
                "diagnostic_6_weeks",
                diagnostics["period"],
                row["code"],
                "#/diagnostics-tests",
                row["six_week_share"],
            )

    standards = load("standards-2027.json")
    floor_keys = {
        "cancer_62d_80": "cancer_62d",
        "cancer_31d_94": "cancer_31d",
        "diagnostics_6w_14": "diagnostic_6_weeks",
    }
    for row in standards.get("rows") or []:
        key = floor_keys.get(row.get("floor_key") or "")
        if key and row.get("value") is not None and row.get("period"):
            trust_record(key, row["period"], row["trust_code"], "#/standards-2027", row["value"])

    for (key, period, code), pages in trust_observations.items():
        values = set(pages.values())
        assert len(values) == 1, (key, period, code, pages)

    for code in {
        code
        for _, _, code in trust_observations
    }:
        path = DATA / "trusts" / f"{code}.json"
        if not path.exists():
            continue
        detail = json.loads(path.read_text(encoding="utf-8"))
        for measure in detail.get("measures") or []:
            key = trust_keys.get(measure["key"], measure["key"])
            if key not in {"cancer_62d", "cancer_28d", "cancer_31d", "diagnostic_waiting_list", "diagnostic_6_weeks"}:
                continue
            values = dict(measure.get("values") or [])
            for period, value in values.items():
                if value is not None:
                    trust_record(key, period, code, "trust page", value)


def test_derived_england_figure_is_not_a_partial_trust_sum() -> None:
    """A figure labelled England must not be the sum of the trusts held."""
    fixture = json.loads((FIXTURES / "diagnostics_2026-10.json").read_text(encoding="utf-8"))
    england = fixture["england"]
    diagnostics = load("diagnostics-tests.json")
    rows = diagnostics["rows"]
    assert len(rows) == 152
    trust_waiting = sum(row["waiting"] for row in rows)
    trust_six_plus = sum(row["six_plus"] for row in rows)
    assert trust_waiting == 1722219
    assert trust_six_plus == 358026

    national = diagnostics["national"]
    assert national["waiting"] == england["waiting"] == 1870606
    assert national["six_plus"] == england["six_plus"] == 381746
    assert national["waiting"] != trust_waiting
    assert national["six_plus"] != trust_six_plus
    assert round(national["six_week_share"], 1) == 20.4
    assert "published total" in national["label"].lower()
    assert "england" in national["label"].lower()

    held = diagnostics["held_sum"]
    assert held["waiting"] == trust_waiting
    assert held["six_plus"] == trust_six_plus
    assert held["trusts"] == len(rows)
    assert "not england" in held["label"].lower()

    glance = load("at-a-glance.json")
    waiting = next(m for m in glance["measures"] if m["key"] == "diagnostic_waiting_list")
    six = next(m for m in glance["measures"] if m["key"] == "diagnostic_6_weeks")
    assert waiting["latest"] == england["waiting"] != trust_waiting
    assert round(six["latest"], 1) == 20.4

    # No England-labelled summary in the public data files may equal the trust sum.
    for name in ("at-a-glance.json", "index.json", "diagnostics-tests.json", "cancer-standards.json", "standards-2027.json"):
        payload = load(name)

        def walk(node: object) -> None:
            if isinstance(node, dict):
                label = str(node.get("label", "")).lower()
                if (
                    "england" in label
                    and "not england" not in label
                    and "waiting" in node
                    and "six_plus" in node
                ):
                    assert node["waiting"] != trust_waiting
                    assert node["six_plus"] != trust_six_plus
                    assert (node["waiting"], node["six_plus"]) == (england["waiting"], england["six_plus"])
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)

        walk(payload)
