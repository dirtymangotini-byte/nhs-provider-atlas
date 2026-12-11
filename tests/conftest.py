import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ods_helper import write_ods  # noqa: E402


@pytest.fixture(name="write_ods")
def write_ods_fixture():
    return write_ods
