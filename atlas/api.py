"""Read-only FastAPI service over the atlas SQLite file.

    uvicorn atlas.api:app

The API never downloads anything. It reads the database built by
`python -m atlas.ingest` and returns 503-style startup failure with a clear
message if that file is missing.
"""

from __future__ import annotations

import os
import sqlite3
from collections.abc import Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from atlas import __version__
from atlas.config import DEFAULT_DB

DEFAULT_LIMIT = 50
MAX_LIMIT = 500

StatusFilter = Literal["open", "all", "active", "inactive", "closed"]


# --------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------


class Rating(BaseModel):
    cqc_location_id: str | None = None
    overall: str | None = None
    overall_date: str | None = None
    safe: str | None = None
    effective: str | None = None
    caring: str | None = None
    responsive: str | None = None
    well_led: str | None = None
    publication_date: str | None = None


class Provider(BaseModel):
    id: int
    ods_code: str | None = None
    cqc_location_id: str | None = None
    name: str
    type: str
    sector: str
    record_kind: str
    address1: str | None = None
    address2: str | None = None
    address3: str | None = None
    town: str | None = None
    postcode: str | None = None
    lat: float | None = None
    lon: float | None = None
    region: str | None = None
    status: str
    sources: list[str] = Field(default_factory=list)
    rating: str | None = None


class ProviderPage(BaseModel):
    items: list[Provider]
    total: int
    limit: int
    offset: int


class ProviderDetail(BaseModel):
    provider: Provider
    rating: Rating | None = None


class Coverage(BaseModel):
    providers: int
    open_providers: int
    with_location: int
    rated_providers: int
    by_type: dict[str, int]
    by_sector: dict[str, int]
    by_rating: dict[str, int]


class Filters(BaseModel):
    region: list[str]
    type: list[str]
    sector: list[str]
    rating: list[str]


class Health(BaseModel):
    status: str
    version: str
    database: str
    providers: int


# --------------------------------------------------------------------------
# Database access
# --------------------------------------------------------------------------


def _connect(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def get_conn(request: Request) -> Iterator[sqlite3.Connection]:
    conn = _connect(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()


Conn = Annotated[sqlite3.Connection, Depends(get_conn)]

PROVIDER_SELECT = """
SELECT p.id, p.ods_code, p.cqc_location_id, p.name, p.type, p.sector,
       p.record_kind, p.address1, p.address2, p.address3, p.town, p.postcode,
       p.lat, p.lon, p.region, p.status, p.sources, r.overall AS rating
FROM providers p
LEFT JOIN ratings r ON r.provider_id = p.id
"""


def _to_provider(row: sqlite3.Row) -> Provider:
    return Provider(
        id=row["id"],
        ods_code=row["ods_code"],
        cqc_location_id=row["cqc_location_id"],
        name=row["name"],
        type=row["type"],
        sector=row["sector"],
        record_kind=row["record_kind"],
        address1=row["address1"],
        address2=row["address2"],
        address3=row["address3"],
        town=row["town"],
        postcode=row["postcode"],
        lat=row["lat"],
        lon=row["lon"],
        region=row["region"],
        status=row["status"],
        sources=[part for part in (row["sources"] or "").split(",") if part],
        rating=row["rating"],
    )


def _to_rating(row: sqlite3.Row) -> Rating:
    return Rating(
        cqc_location_id=row["cqc_location_id"],
        overall=row["overall"],
        overall_date=row["overall_date"],
        safe=row["safe"],
        effective=row["effective"],
        caring=row["caring"],
        responsive=row["responsive"],
        well_led=row["well_led"],
        publication_date=row["publication_date"],
    )


# --------------------------------------------------------------------------
# Filters
# --------------------------------------------------------------------------


def parse_bbox(value: str | None) -> tuple[float, float, float, float] | None:
    """Parse `minlon,minlat,maxlon,maxlat`."""
    if not value:
        return None
    parts = value.split(",")
    if len(parts) != 4:
        raise HTTPException(
            status_code=422,
            detail="bbox must be four numbers: minlon,minlat,maxlon,maxlat",
        )
    try:
        min_lon, min_lat, max_lon, max_lat = (float(part) for part in parts)
    except ValueError:
        raise HTTPException(status_code=422, detail="bbox values must be numbers") from None
    if not (-180 <= min_lon <= 180 and -180 <= max_lon <= 180):
        raise HTTPException(status_code=422, detail="bbox longitudes must be -180 to 180")
    if not (-90 <= min_lat <= 90 and -90 <= max_lat <= 90):
        raise HTTPException(status_code=422, detail="bbox latitudes must be -90 to 90")
    if min_lon >= max_lon or min_lat >= max_lat:
        raise HTTPException(
            status_code=422, detail="bbox minimums must be smaller than maximums"
        )
    return min_lon, min_lat, max_lon, max_lat


def _status_values(status: str) -> list[str] | None:
    if status == "all":
        return None
    if status == "open":
        return ["active"]
    return [status]


def build_where(
    *,
    q: str | None,
    region: str | None,
    type_: str | None,
    sector: str | None,
    rating: str | None,
    status: str,
    bbox: tuple[float, float, float, float] | None,
) -> tuple[str, list[object]]:
    clauses: list[str] = []
    params: list[object] = []

    if q and q.strip():
        needle = f"%{q.strip()}%"
        clauses.append("(p.name LIKE ? OR p.postcode LIKE ?)")
        params.extend([needle, needle])
    if region:
        clauses.append("p.region = ?")
        params.append(region)
    if type_:
        clauses.append("p.type = ?")
        params.append(type_)
    if sector:
        clauses.append("p.sector = ?")
        params.append(sector)
    if rating:
        clauses.append("LOWER(r.overall) = LOWER(?)")
        params.append(rating)

    statuses = _status_values(status)
    if statuses:
        placeholders = ",".join("?" for _ in statuses)
        clauses.append(f"p.status IN ({placeholders})")
        params.extend(statuses)

    if bbox:
        min_lon, min_lat, max_lon, max_lat = bbox
        clauses.append("p.lat BETWEEN ? AND ? AND p.lon BETWEEN ? AND ?")
        params.extend([min_lat, max_lat, min_lon, max_lon])

    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    return where, params


# --------------------------------------------------------------------------
# App
# --------------------------------------------------------------------------


def _missing_database_message(path: Path) -> str:
    return (
        f"Atlas database not found: {path}\n"
        "Build it first:\n"
        "  python -m atlas.ingest --out data/atlas.db\n"
        "  python -m atlas.geocode --out data/atlas.db"
    )


def create_app(db_path: str | Path | None = None) -> FastAPI:
    path = Path(
        db_path or os.environ.get("ATLAS_DB") or str(DEFAULT_DB)
    ).expanduser()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if not path.exists():
            raise RuntimeError(_missing_database_message(path))
        try:
            conn = _connect(path)
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
                )
            }
            conn.close()
        except sqlite3.Error as exc:
            raise RuntimeError(f"Cannot read atlas database {path}: {exc}") from exc
        if "providers" not in tables:
            raise RuntimeError(
                f"{path} has no providers table. Build it with:\n"
                "  python -m atlas.ingest --out data/atlas.db"
            )
        app.state.db_path = path
        yield

    app = FastAPI(
        title="NHS Provider Atlas API",
        description="Read-only access to the joined ODS and CQC provider dataset.",
        version=__version__,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^http://(localhost|127\.0\.0\.1):\d+$",
        allow_methods=["GET", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.get("/health", response_model=Health, summary="Liveness check")
    def health(conn: Conn) -> Health:
        count = conn.execute("SELECT COUNT(*) FROM providers").fetchone()[0]
        return Health(
            status="ok", version=__version__, database=str(path), providers=count
        )

    @app.get("/providers", response_model=ProviderPage, summary="List providers")
    def list_providers(
        conn: Conn,
        q: Annotated[str | None, Query(description="Name or postcode, contains")] = None,
        region: str | None = None,
        type: str | None = None,  # noqa: A002 - matches the URL query name
        sector: str | None = None,
        rating: str | None = None,
        status: StatusFilter = "open",
        bbox: Annotated[
            str | None, Query(description="minlon,minlat,maxlon,maxlat")
        ] = None,
        limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> ProviderPage:
        box = parse_bbox(bbox)
        where, params = build_where(
            q=q,
            region=region,
            type_=type,
            sector=sector,
            rating=rating,
            status=status,
            bbox=box,
        )
        total = conn.execute(
            f"SELECT COUNT(*) FROM providers p LEFT JOIN ratings r ON r.provider_id = p.id{where}",
            params,
        ).fetchone()[0]
        rows = conn.execute(
            f"{PROVIDER_SELECT}{where} ORDER BY p.name COLLATE NOCASE, p.id LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
        return ProviderPage(
            items=[_to_provider(row) for row in rows],
            total=int(total),
            limit=limit,
            offset=offset,
        )

    @app.get(
        "/providers/{provider_id}",
        response_model=ProviderDetail,
        summary="One provider with its CQC rating",
    )
    def get_provider(provider_id: int, conn: Conn) -> ProviderDetail:
        row = conn.execute(
            f"{PROVIDER_SELECT} WHERE p.id = ?", (provider_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Provider not found")
        rating_row = conn.execute(
            "SELECT * FROM ratings WHERE provider_id = ?", (provider_id,)
        ).fetchone()
        return ProviderDetail(
            provider=_to_provider(row),
            rating=_to_rating(rating_row) if rating_row else None,
        )

    @app.get("/coverage", response_model=Coverage, summary="Dashboard totals")
    def coverage(conn: Conn) -> Coverage:
        providers = conn.execute("SELECT COUNT(*) FROM providers").fetchone()[0]
        open_providers = conn.execute(
            "SELECT COUNT(*) FROM providers WHERE status = 'active'"
        ).fetchone()[0]
        with_location = conn.execute(
            "SELECT COUNT(*) FROM providers WHERE lat IS NOT NULL"
        ).fetchone()[0]
        by_type = {
            row[0]: row[1]
            for row in conn.execute(
                "SELECT type, COUNT(*) n FROM providers GROUP BY type ORDER BY n DESC, type"
            )
        }
        by_sector = {
            row[0]: row[1]
            for row in conn.execute(
                "SELECT sector, COUNT(*) n FROM providers GROUP BY sector ORDER BY n DESC, sector"
            )
        }
        by_rating = {
            (row[0] or "Not rated"): row[1]
            for row in conn.execute(
                "SELECT overall, COUNT(*) n FROM ratings GROUP BY overall ORDER BY n DESC, overall"
            )
        }
        return Coverage(
            providers=providers,
            open_providers=open_providers,
            with_location=with_location,
            rated_providers=sum(by_rating.values()),
            by_type=by_type,
            by_sector=by_sector,
            by_rating=by_rating,
        )

    @app.get("/at-a-glance", summary="National statistics view")
    def at_a_glance(conn: Conn) -> dict:
        from atlas.stats.analysis import build

        return build(conn)

    @app.get("/filters", response_model=Filters, summary="Values for the filter controls")
    def filters(conn: Conn) -> Filters:
        def values(table: str, column: str) -> list[str]:
            return [
                row[0]
                for row in conn.execute(
                    f"SELECT DISTINCT {column} FROM {table}"
                    f" WHERE {column} IS NOT NULL AND {column} != ''"
                    f" ORDER BY {column}"
                )
            ]

        return Filters(
            region=values("providers", "region"),
            type=values("providers", "type"),
            sector=values("providers", "sector"),
            rating=values("ratings", "overall"),
        )

    return app


app = create_app()
