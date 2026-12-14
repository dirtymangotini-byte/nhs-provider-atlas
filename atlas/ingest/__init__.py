"""Ingest packages: the provider pipeline and the monthly statistics ingest.

`atlas.ingest` keeps the provider pipeline that `python -m atlas.ingest` runs.
The statistics ingest is `atlas.ingest.nhse_ingest`.
"""

from atlas.ingest.pipeline import main, run

__all__ = ["main", "run"]
