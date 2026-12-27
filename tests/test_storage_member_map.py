from __future__ import annotations

from atlas.ingest import full_release as FR


def test_storage_member_map_keeps_same_named_members_in_different_archives() -> None:
    payload = {
        "dataset_files": [
            {
                "path": "data/tidy/area=en-output-html/part-000-c0.parquet",
                "storage": {"asset": "tidy-a-chunk-0.tar", "member": "tidy/area=en-output-html/part-000.parquet"},
            },
            {
                "path": "data/tidy/area=en-output-html/part-000-c2.parquet",
                "storage": {"asset": "tidy-a-chunk-2.tar", "member": "tidy/area=en-output-html/part-000.parquet"},
            },
            {
                "path": "data/tidy/area=en-output-html/part-000-n1.parquet",
                "storage": {"asset": "tidy-a-000.tar", "member": "tidy/area=en-output-html/part-000-n1.parquet"},
            },
        ]
    }
    mapping = FR.storage_member_map(payload)
    member = "tidy/area=en-output-html/part-000.parquet"
    assert mapping[("tidy-a-chunk-0.tar", member)].endswith("part-000-c0.parquet")
    assert mapping[("tidy-a-chunk-2.tar", member)].endswith("part-000-c2.parquet")
    # The full archive physically repeats a chunk member name, but it is not
    # listed for the full archive: the storage index marks it as a duplicate.
    assert ("tidy-a-000.tar", member) not in mapping
    assert len(set(mapping.values())) == len(mapping)
