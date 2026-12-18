"""asyncapi.yaml must name every event the API publishes, so clients can trust the contract."""

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_every_published_event_is_documented() -> None:
    published: set[str] = set()
    for path in (ROOT / "src" / "workforce").rglob("*.py"):
        published |= set(re.findall(r'bus\.publish\(\s*"([a-z_.]+)"', path.read_text()))
    spec = yaml.safe_load((ROOT / "asyncapi.yaml").read_text())
    documented = {m["name"] for m in spec["components"]["messages"].values()}
    assert published, "found no bus.publish calls; the pattern needs updating"
    assert published - documented == set(), f"undocumented events: {sorted(published - documented)}"
    assert documented - published - {"ready"} == set(), f"documented but never published: {sorted(documented - published - {'ready'})}"
