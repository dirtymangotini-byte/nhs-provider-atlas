"""SQLite schema and upserts.

Two keys can identify a provider: its ODS code (from NHS England) and its CQC
location id (from the CQC register). A provider matched in both sources carries
both keys. Upserts look a row up by CQC id first, then ODS code, so a re-run
never duplicates and never loses an earlier match.
"""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from atlas.parsers import ProviderRecord, RatingRecord

SCHEMA_VERSION = 3

SCHEMA = """
CREATE TABLE IF NOT EXISTS providers (
    id              INTEGER PRIMARY KEY,
    ods_code        TEXT,
    cqc_location_id TEXT,
    name            TEXT NOT NULL,
    type            TEXT NOT NULL,
    sector          TEXT NOT NULL,
    record_kind     TEXT NOT NULL DEFAULT 'organisation'
                    CHECK (record_kind IN ('organisation', 'practitioner')),
    address1        TEXT,
    address2        TEXT,
    address3        TEXT,
    town            TEXT,
    postcode        TEXT,
    lat             REAL,
    lon             REAL,
    region          TEXT,
    status          TEXT NOT NULL DEFAULT 'active',
    sources         TEXT NOT NULL DEFAULT '',
    first_seen_at   TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS providers_ods_code
    ON providers (ods_code) WHERE ods_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS providers_cqc_location
    ON providers (cqc_location_id) WHERE cqc_location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS providers_postcode ON providers (postcode);
CREATE INDEX IF NOT EXISTS providers_name ON providers (name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS providers_type ON providers (type);
CREATE INDEX IF NOT EXISTS providers_region ON providers (region);

CREATE TABLE IF NOT EXISTS ratings (
    id                 INTEGER PRIMARY KEY,
    provider_id        INTEGER NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
    cqc_location_id    TEXT,
    overall            TEXT,
    overall_date       TEXT,
    safe               TEXT,
    effective          TEXT,
    caring             TEXT,
    responsive         TEXT,
    well_led           TEXT,
    publication_date   TEXT,
    source_snapshot_id INTEGER REFERENCES source_snapshot (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ratings_provider ON ratings (provider_id);

CREATE TABLE IF NOT EXISTS postcodes (
    postcode        TEXT PRIMARY KEY,
    lat             REAL,
    lon             REAL,
    region          TEXT,
    local_authority TEXT,
    icb             TEXT,
    status          TEXT NOT NULL DEFAULT 'found'
                    CHECK (status IN ('found', 'not_found')),
    looked_up_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_snapshot (
    id          INTEGER PRIMARY KEY,
    source      TEXT NOT NULL,
    url         TEXT NOT NULL,
    fetched_at  TEXT NOT NULL,
    row_count   INTEGER NOT NULL DEFAULT 0,
    checksum    TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'failed')),
    note        TEXT,
    cache_path  TEXT
);

-- One row per statistics page visited (index, work area, year page, month page).
CREATE TABLE IF NOT EXISTS stats_page (
    url         TEXT PRIMARY KEY,
    dataset     TEXT NOT NULL DEFAULT '',
    title       TEXT NOT NULL DEFAULT '',
    depth       INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'ok',
    http_status INTEGER,
    fetched_at  TEXT NOT NULL,
    file_count  INTEGER NOT NULL DEFAULT 0,
    note        TEXT
);

-- One row per data file found on a statistics page.
CREATE TABLE IF NOT EXISTS stats_file (
    id             INTEGER PRIMARY KEY,
    dataset        TEXT NOT NULL DEFAULT '',
    page_title     TEXT NOT NULL DEFAULT '',
    page_url       TEXT NOT NULL DEFAULT '',
    url            TEXT NOT NULL UNIQUE,
    file_name      TEXT NOT NULL DEFAULT '',
    file_type      TEXT NOT NULL DEFAULT '',
    published_date TEXT,
    period         TEXT,
    sha256         TEXT NOT NULL DEFAULT '',
    bytes          INTEGER NOT NULL DEFAULT 0,
    downloaded_at  TEXT,
    cache_path     TEXT,
    status         TEXT NOT NULL DEFAULT 'ok'
                   CHECK (status IN ('ok', 'failed', 'skipped')),
    note           TEXT
);

CREATE INDEX IF NOT EXISTS stats_file_dataset ON stats_file (dataset);
CREATE INDEX IF NOT EXISTS stats_file_period ON stats_file (dataset, period);

-- One row per load attempt of one file, so a bad parse stays visible.
CREATE TABLE IF NOT EXISTS fact_batch (
    id          INTEGER PRIMARY KEY,
    dataset     TEXT NOT NULL,
    source_file TEXT NOT NULL,
    sha256      TEXT NOT NULL DEFAULT '',
    loaded_at   TEXT NOT NULL,
    row_count   INTEGER NOT NULL DEFAULT 0,
    fact_count  INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL CHECK (status IN ('ok', 'failed', 'skipped')),
    note        TEXT,
    UNIQUE (source_file, sha256)
);

-- Long, tidy facts: one value per metric, organisation and period.
-- Empty strings instead of NULLs so the natural key is a real unique index.
CREATE TABLE IF NOT EXISTS facts (
    id               INTEGER PRIMARY KEY,
    dataset          TEXT NOT NULL,
    publication_date TEXT,
    period_start     TEXT NOT NULL DEFAULT '',
    period_end       TEXT NOT NULL DEFAULT '',
    org_code         TEXT NOT NULL DEFAULT '',
    org_level        TEXT NOT NULL DEFAULT '',
    org_name         TEXT NOT NULL DEFAULT '',
    metric           TEXT NOT NULL,
    dimension        TEXT NOT NULL DEFAULT '',
    value            REAL,
    unit             TEXT NOT NULL DEFAULT '',
    source_file      TEXT NOT NULL,
    sheet            TEXT NOT NULL DEFAULT '',
    row              INTEGER NOT NULL,
    fact_batch_id    INTEGER REFERENCES fact_batch (id) ON DELETE CASCADE,
    UNIQUE (source_file, sheet, row, metric, dimension, org_code, period_start)
);

CREATE INDEX IF NOT EXISTS facts_dataset ON facts (dataset, period_start);
CREATE INDEX IF NOT EXISTS facts_org ON facts (org_code);
CREATE INDEX IF NOT EXISTS facts_metric ON facts (dataset, metric);
"""


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def connect(path: str | Path) -> sqlite3.Connection:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(SCHEMA)
    conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    conn.commit()


def record_snapshot(
    conn: sqlite3.Connection,
    *,
    source: str,
    url: str,
    fetched_at: str,
    row_count: int,
    checksum: str = "",
    status: str = "ok",
    note: str | None = None,
    cache_path: str | None = None,
) -> int:
    cursor = conn.execute(
        """
        INSERT INTO source_snapshot
            (source, url, fetched_at, row_count, checksum, status, note, cache_path)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (source, url, fetched_at, row_count, checksum, status, note, cache_path),
    )
    return int(cursor.lastrowid)


def _merge_sources(existing: str | None, new: tuple[str, ...]) -> str:
    items = {part.strip() for part in (existing or "").split(",") if part.strip()}
    items.update(new)
    return ",".join(sorted(items))


def _find_provider_id(
    conn: sqlite3.Connection, record: ProviderRecord
) -> int | None:
    if record.cqc_location_id:
        row = conn.execute(
            "SELECT id FROM providers WHERE cqc_location_id = ?",
            (record.cqc_location_id,),
        ).fetchone()
        if row:
            return int(row["id"])
    if record.ods_code:
        row = conn.execute(
            "SELECT id FROM providers WHERE ods_code = ?", (record.ods_code,)
        ).fetchone()
        if row:
            return int(row["id"])
    return None


def upsert_provider(
    conn: sqlite3.Connection, record: ProviderRecord, now: str | None = None
) -> int:
    """Insert or update one provider; returns its row id."""
    now = now or utc_now()
    provider_id = _find_provider_id(conn, record)

    if provider_id is None:
        cursor = conn.execute(
            """
            INSERT INTO providers
                (ods_code, cqc_location_id, name, type, sector, record_kind,
                 address1, address2, address3, town, postcode, lat, lon, region,
                 status, sources, first_seen_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record.ods_code,
                record.cqc_location_id,
                record.name,
                record.type,
                record.sector,
                record.record_kind,
                record.address1,
                record.address2,
                record.address3,
                record.town,
                record.postcode,
                record.lat,
                record.lon,
                record.region,
                record.status,
                _merge_sources("", record.sources),
                now,
                now,
            ),
        )
        return int(cursor.lastrowid)

    existing = conn.execute(
        "SELECT sources FROM providers WHERE id = ?", (provider_id,)
    ).fetchone()
    sources = _merge_sources(existing["sources"] if existing else "", record.sources)

    params = (
        record.ods_code,
        record.cqc_location_id,
        record.name,
        record.type,
        record.sector,
        record.address1,
        record.address2,
        record.address3,
        record.town,
        record.postcode,
        record.lat,
        record.lon,
        record.region,
        record.status,
        sources,
        now,
        provider_id,
    )
    try:
        conn.execute(
            """
            UPDATE providers SET
                ods_code        = COALESCE(?, ods_code),
                cqc_location_id = COALESCE(?, cqc_location_id),
                name            = ?,
                type            = ?,
                sector          = ?,
                address1        = COALESCE(?, address1),
                address2        = COALESCE(?, address2),
                address3        = COALESCE(?, address3),
                town            = COALESCE(?, town),
                postcode        = COALESCE(?, postcode),
                lat             = COALESCE(?, lat),
                lon             = COALESCE(?, lon),
                region          = COALESCE(?, region),
                status          = ?,
                sources         = ?,
                updated_at      = ?
            WHERE id = ?
            """,
            params,
        )
    except sqlite3.IntegrityError:
        # The new key already belongs to another row (rare ODS/CQC clash).
        # Keep the row we found and leave the keys alone.
        conn.execute(
            """
            UPDATE providers SET
                name       = ?,
                type       = ?,
                sector     = ?,
                address1   = COALESCE(?, address1),
                address2   = COALESCE(?, address2),
                address3   = COALESCE(?, address3),
                town       = COALESCE(?, town),
                postcode   = COALESCE(?, postcode),
                region     = COALESCE(?, region),
                status     = ?,
                sources    = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                record.name,
                record.type,
                record.sector,
                record.address1,
                record.address2,
                record.address3,
                record.town,
                record.postcode,
                record.region,
                record.status,
                sources,
                now,
                provider_id,
            ),
        )
    return provider_id


def upsert_rating(
    conn: sqlite3.Connection,
    provider_id: int,
    rating: RatingRecord,
    snapshot_id: int | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO ratings
            (provider_id, cqc_location_id, overall, overall_date, safe, effective,
             caring, responsive, well_led, publication_date, source_snapshot_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (provider_id) DO UPDATE SET
            cqc_location_id    = excluded.cqc_location_id,
            overall            = COALESCE(excluded.overall, ratings.overall),
            overall_date       = COALESCE(excluded.overall_date, ratings.overall_date),
            safe               = COALESCE(excluded.safe, ratings.safe),
            effective          = COALESCE(excluded.effective, ratings.effective),
            caring             = COALESCE(excluded.caring, ratings.caring),
            responsive         = COALESCE(excluded.responsive, ratings.responsive),
            well_led           = COALESCE(excluded.well_led, ratings.well_led),
            publication_date   = COALESCE(excluded.publication_date, ratings.publication_date),
            source_snapshot_id = COALESCE(excluded.source_snapshot_id, ratings.source_snapshot_id)
        """,
        (
            provider_id,
            rating.cqc_location_id,
            rating.overall,
            rating.overall_date,
            rating.safe,
            rating.effective,
            rating.caring,
            rating.responsive,
            rating.well_led,
            rating.publication_date,
            snapshot_id,
        ),
    )


def table_counts(conn: sqlite3.Connection) -> dict[str, int]:
    return {
        table: int(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
        for table in ("providers", "ratings", "source_snapshot")
    }
