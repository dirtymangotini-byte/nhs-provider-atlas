"""Geocode provider postcodes with postcodes.io.

    python -m atlas.geocode --out data/atlas.db
    python -m atlas.geocode --out data/atlas.db --offline

postcodes.io is free and needs no key. It takes up to 100 postcodes per bulk
request. Every answer, including "not found", is stored in the `postcodes`
table, so a second run makes no requests.
"""

from __future__ import annotations

import argparse
import csv
import time
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path

import requests

from atlas import db
from atlas.config import DEFAULT_CACHE_DIR, DEFAULT_DB, SAMPLES_DIR
from atlas.normalise import format_postcode

POSTCODES_IO_BULK = "https://api.postcodes.io/postcodes"
BATCH_SIZE = 100
DEFAULT_DELAY = 0.12  # seconds between requests; about 8 per second
DEFAULT_ATTEMPTS = 3
USER_AGENT = "nhs-provider-atlas/0.1 (open data portfolio project)"

CACHE_COLUMNS = ("postcode", "lat", "lon", "region", "local_authority", "icb")


class PostcodeLookupError(RuntimeError):
    """postcodes.io did not answer."""


class RetryableLookupError(RuntimeError):
    """A temporary failure: rate limit, server error or timeout."""


@dataclass
class PostcodeRow:
    postcode: str
    lat: float | None = None
    lon: float | None = None
    region: str | None = None
    local_authority: str | None = None
    icb: str | None = None
    status: str = "found"


def _batches(items: list[str], size: int = BATCH_SIZE) -> Iterator[list[str]]:
    for start in range(0, len(items), size):
        yield items[start : start + size]


def _http_post(batch: list[str], timeout: int = 30) -> dict:
    """POST one batch to postcodes.io and return the decoded JSON."""
    try:
        response = requests.post(
            POSTCODES_IO_BULK,
            json={"postcodes": batch},
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
            timeout=timeout,
        )
    except (requests.Timeout, requests.ConnectionError) as exc:
        raise RetryableLookupError(str(exc)) from exc
    if response.status_code == 429 or response.status_code >= 500:
        raise RetryableLookupError(f"HTTP {response.status_code}")
    if response.status_code != 200:
        raise PostcodeLookupError(f"HTTP {response.status_code}: {response.text[:200]}")
    return response.json()


class BulkClient:
    """Look up postcodes in batches of 100, with polite retries."""

    def __init__(
        self,
        *,
        poster: Callable[[list[str]], dict] | None = None,
        delay: float = DEFAULT_DELAY,
        attempts: int = DEFAULT_ATTEMPTS,
        sleep: Callable[[float], None] = time.sleep,
        log: Callable[..., None] = print,
    ) -> None:
        self._poster = poster or _http_post
        self._delay = delay
        self._attempts = attempts
        self._sleep = sleep
        self._log = log
        self.requests_made = 0

    def lookup(self, postcodes: Iterable[str]) -> dict[str, PostcodeRow]:
        """Return one PostcodeRow per requested postcode, keyed by postcode."""
        wanted = [postcode for postcode in postcodes if postcode]
        results: dict[str, PostcodeRow] = {}
        batches = list(_batches(wanted))
        for index, batch in enumerate(batches):
            payload = self._post_with_retry(batch)
            results.update(self._parse(batch, payload))
            if index < len(batches) - 1 and self._delay:
                self._sleep(self._delay)
        return results

    def _post_with_retry(self, batch: list[str]) -> dict:
        last_error: Exception | None = None
        for attempt in range(1, self._attempts + 1):
            try:
                payload = self._poster(batch)
                self.requests_made += 1
                return payload
            except RetryableLookupError as exc:
                last_error = exc
                if attempt < self._attempts:
                    self._sleep(2 * attempt)
        raise PostcodeLookupError(
            f"postcodes.io failed after {self._attempts} attempts: {last_error}"
        )

    def _parse(self, batch: list[str], payload: dict) -> dict[str, PostcodeRow]:
        by_query = {}
        for item in payload.get("result") or []:
            query = item.get("query")
            if query:
                by_query[query.strip().upper()] = item.get("result")

        rows: dict[str, PostcodeRow] = {}
        for requested in batch:
            data = by_query.get(requested.strip().upper())
            lat, lon = (data or {}).get("latitude"), (data or {}).get("longitude")
            if not data or lat is None or lon is None:
                # postcodes.io knows some postcodes without coordinates, for
                # example Guernsey, Jersey and the Isle of Man. Those cannot go
                # on a map, so they count as not found.
                rows[requested] = PostcodeRow(postcode=requested, status="not_found")
                continue
            rows[requested] = PostcodeRow(
                postcode=format_postcode(data.get("postcode")) or requested,
                lat=lat,
                lon=lon,
                region=data.get("region") or data.get("nhs_region"),
                local_authority=data.get("admin_district"),
                icb=data.get("icb"),
                status="found",
            )
        return rows


def store_rows(conn, rows: Iterable[PostcodeRow], now: str | None = None) -> int:
    """Write lookup results into the postcodes table (upsert)."""
    now = now or db.utc_now()
    payload = [
        (row.postcode, row.lat, row.lon, row.region, row.local_authority, row.icb, row.status, now)
        for row in rows
    ]
    conn.executemany(
        """
        INSERT INTO postcodes
            (postcode, lat, lon, region, local_authority, icb, status, looked_up_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (postcode) DO UPDATE SET
            lat             = excluded.lat,
            lon             = excluded.lon,
            region          = excluded.region,
            local_authority = excluded.local_authority,
            icb             = excluded.icb,
            status          = excluded.status,
            looked_up_at    = excluded.looked_up_at
        """,
        payload,
    )
    return len(payload)


def load_cache_file(conn, path: Path, *, only: set[str] | None = None) -> int:
    """Load a committed postcode cache CSV; returns rows added."""
    if not path.exists():
        raise FileNotFoundError(f"postcode cache file missing: {path}")
    rows: list[PostcodeRow] = []
    with path.open(newline="", encoding="utf-8") as handle:
        for record in csv.DictReader(handle):
            postcode = (record.get("postcode") or "").strip()
            if not postcode or (only is not None and postcode not in only):
                continue
            lat = record.get("lat") or ""
            lon = record.get("lon") or ""
            rows.append(
                PostcodeRow(
                    postcode=postcode,
                    lat=float(lat) if lat else None,
                    lon=float(lon) if lon else None,
                    region=record.get("region") or None,
                    local_authority=record.get("local_authority") or None,
                    icb=record.get("icb") or None,
                    status=record.get("status") or ("found" if lat else "not_found"),
                )
            )
    store_rows(conn, rows)
    return len(rows)


def dump_cache_file(conn, path: Path) -> int:
    """Write the whole postcode cache to CSV (git-ignored live cache)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = conn.execute(
        "SELECT postcode, lat, lon, region, local_authority, icb, status"
        " FROM postcodes ORDER BY postcode"
    ).fetchall()
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(CACHE_COLUMNS + ("status",))
        for row in rows:
            writer.writerow(["" if value is None else value for value in tuple(row)])
    return len(rows)


def apply_to_providers(conn) -> int:
    """Copy lat/lon onto providers from the postcode table; returns rows set."""
    cursor = conn.execute(
        """
        UPDATE providers
        SET lat = (SELECT p.lat FROM postcodes p WHERE p.postcode = providers.postcode),
            lon = (SELECT p.lon FROM postcodes p WHERE p.postcode = providers.postcode)
        WHERE postcode IS NOT NULL
          AND EXISTS (
              SELECT 1 FROM postcodes p
              WHERE p.postcode = providers.postcode AND p.lat IS NOT NULL
          )
        """
    )
    return int(cursor.rowcount)


def coverage(conn) -> dict[str, int | float | None]:
    total = int(conn.execute("SELECT COUNT(*) FROM providers").fetchone()[0])
    with_postcode = int(
        conn.execute("SELECT COUNT(*) FROM providers WHERE postcode IS NOT NULL").fetchone()[0]
    )
    located = int(
        conn.execute("SELECT COUNT(*) FROM providers WHERE lat IS NOT NULL").fetchone()[0]
    )
    distinct = int(
        conn.execute("SELECT COUNT(DISTINCT postcode) FROM providers WHERE postcode IS NOT NULL")
        .fetchone()[0]
    )
    found = int(
        conn.execute("SELECT COUNT(*) FROM postcodes WHERE status = 'found'").fetchone()[0]
    )
    return {
        "providers": total,
        "providers_with_postcode": with_postcode,
        "providers_located": located,
        "providers_unmatched": with_postcode - located,
        "pct_of_all": round(100 * located / total, 1) if total else None,
        "pct_of_with_postcode": (
            round(100 * located / with_postcode, 1) if with_postcode else None
        ),
        "distinct_postcodes": distinct,
        "postcodes_found": found,
        "postcodes_not_found": int(
            conn.execute("SELECT COUNT(*) FROM postcodes WHERE status = 'not_found'").fetchone()[0]
        ),
    }


def run(
    out: str | Path = DEFAULT_DB,
    *,
    offline: bool = False,
    cache_file: str | Path | None = None,
    cache_dir: str | Path = DEFAULT_CACHE_DIR,
    delay: float = DEFAULT_DELAY,
    client: BulkClient | None = None,
    log=print,
) -> dict:
    """Geocode every distinct provider postcode that is not cached yet."""
    conn = db.connect(out)
    db.init_db(conn)

    wanted = [
        row[0]
        for row in conn.execute(
            "SELECT DISTINCT postcode FROM providers WHERE postcode IS NOT NULL ORDER BY postcode"
        )
    ]
    cached = {row[0] for row in conn.execute("SELECT postcode FROM postcodes")}
    missing = [postcode for postcode in wanted if postcode not in cached]

    summary: dict = {"out": str(out), "offline": offline, "distinct_postcodes": len(wanted)}
    lookup_rows = 0

    if offline:
        path = Path(cache_file) if cache_file else SAMPLES_DIR / "postcodes.csv"
        lookup_rows = load_cache_file(conn, path, only=set(missing))
        conn.commit()
        log(f"Offline: read {lookup_rows} rows from {path}")
        summary["requests"] = 0
        summary["cache_file"] = str(path)
    else:
        if missing:
            client = client or BulkClient(delay=delay, log=log)
            rows = client.lookup(missing)
            with conn:
                lookup_rows = store_rows(conn, rows.values())
            summary["requests"] = getattr(client, "requests_made", 0) or len(
                list(_batches(missing))
            )
            log(
                f"Looked up {len(missing):,} postcodes in "
                f"{summary['requests']} requests ({lookup_rows:,} cached)"
            )
        else:
            summary["requests"] = 0
            log("All postcodes already cached; no requests made")
        dump_path = Path(cache_dir) / "postcodes.csv"
        with conn:
            dump_cache_file(conn, dump_path)
        summary["cache_file"] = str(dump_path)

    with conn:
        updated = apply_to_providers(conn)

    stats = coverage(conn)
    summary.update(stats)
    summary["looked_up"] = lookup_rows
    summary["providers_updated"] = updated
    conn.close()

    log(
        f"Located {stats['providers_located']:,} of {stats['providers']:,} providers "
        f"({stats['pct_of_all']}%), and {stats['pct_of_with_postcode']}% of the "
        f"{stats['providers_with_postcode']:,} providers with a postcode."
    )
    log(
        f"Postcodes: {stats['distinct_postcodes']:,} distinct, "
        f"{stats['postcodes_found']:,} found, {stats['postcodes_not_found']:,} not found."
    )
    if offline and stats["providers_unmatched"]:
        log(f"Offline cache did not cover {stats['providers_unmatched']:,} providers.")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m atlas.geocode",
        description="Geocode provider postcodes using postcodes.io.",
    )
    parser.add_argument("--out", default=str(DEFAULT_DB), help="SQLite file to update")
    parser.add_argument(
        "--offline",
        action="store_true",
        help="use the committed postcode cache and make no network requests",
    )
    parser.add_argument(
        "--cache-file",
        default=None,
        help="cache CSV for offline mode (default: samples/postcodes.csv)",
    )
    parser.add_argument(
        "--cache-dir",
        default=str(DEFAULT_CACHE_DIR),
        help="where to write the live cache dump",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=DEFAULT_DELAY,
        help="seconds to wait between bulk requests",
    )
    args = parser.parse_args(argv)

    summary = run(
        args.out,
        offline=args.offline,
        cache_file=args.cache_file,
        cache_dir=args.cache_dir,
        delay=args.delay,
    )
    return 0 if summary["providers_located"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
