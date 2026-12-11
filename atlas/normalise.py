"""Normalisation helpers: postcodes, names, dates."""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime

_STOPWORDS = frozenset({"the", "and", "of", "ltd", "limited", "plc", "llp", "uk"})
_DATE_FORMATS = ("%d/%m/%Y", "%Y%m%d", "%Y-%m-%d", "%d %B %Y", "%d %b %Y")


def compact_postcode(value: str | None) -> str:
    """Return an upper-case postcode with all separators removed."""
    return re.sub(r"[^A-Z0-9]", "", (value or "").upper())


def format_postcode(value: str | None) -> str | None:
    """Return a postcode in the usual `AB1 2CD` shape, or None."""
    compact = compact_postcode(value)
    if len(compact) < 5:
        return None
    return f"{compact[:-3]} {compact[-3:]}"


def normalise_name(value: str | None) -> str:
    """Lower-case, strip accents and punctuation, drop filler words."""
    text = unicodedata.normalize("NFKD", value or "")
    text = text.encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    tokens = [token for token in text.split() if token not in _STOPWORDS]
    return " ".join(tokens)


def name_similarity(left: str | None, right: str | None) -> float:
    """0.0-1.0 similarity for normalised names.

    Exact match scores 1.0. Otherwise the best of token overlap (Jaccard) and
    character ratio is used, which copes with "St. Mary's Surgery" vs
    "ST MARYS SURGERY" and with one name being a longer version of the other.
    """
    from difflib import SequenceMatcher

    a = normalise_name(left)
    b = normalise_name(right)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    tokens_a, tokens_b = set(a.split()), set(b.split())
    jaccard = len(tokens_a & tokens_b) / len(tokens_a | tokens_b)
    ratio = SequenceMatcher(None, a, b).ratio()
    return max(jaccard, ratio)


def parse_date(value: str | None) -> str | None:
    """Parse a date from CQC/ODS text into an ISO date string, or None."""
    text = (value or "").strip()
    if not text:
        return None
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def is_iso_date(value: str | None) -> bool:
    if not value:
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False
