from pathlib import Path

import pytest
from respiratory_view_tools.load import LoadError, keep_ids, load_order, require_local


def test_refuses_non_local_hosts() -> None:
    with pytest.raises(LoadError):
        require_local("https://hapi.fhir.org/baseR4")
    assert require_local("http://localhost:8082/fhir/") == "http://localhost:8082/fhir"


def test_keep_ids_rewrites_only_unconditional_creates() -> None:
    bundle = {
        "type": "transaction",
        "entry": [
            {
                "resource": {"resourceType": "Patient", "id": "p1"},
                "request": {"method": "POST", "url": "Patient"},
            },
            {
                "resource": {"resourceType": "Practitioner", "id": "x"},
                "request": {"method": "POST", "url": "Practitioner", "ifNoneExist": "identifier=1"},
            },
        ],
    }
    entries = keep_ids(bundle)["entry"]
    assert entries[0]["request"] == {"method": "PUT", "url": "Patient/p1"}
    assert entries[1]["request"]["method"] == "POST"


def test_shared_bundles_load_first(tmp_path: Path) -> None:
    for name in ["a-patient.json", "b-hospitalInformation.json", "c-practitionerInformation.json"]:
        (tmp_path / name).write_text("{}")
    names = [f.name for f in load_order(tmp_path)]
    assert names[-1] == "a-patient.json"


def test_adherence_loader_refuses_non_local_hosts() -> None:
    from respiratory_view_tools.load import load_adherence

    with pytest.raises(LoadError):
        load_adherence("https://hapi.fhir.org/baseR4")


def test_the_fixture_bundles_are_put_transactions_with_devices_first() -> None:
    import json

    from respiratory_view_tools.load import FIXTURES

    files = sorted(FIXTURES.glob("adherence-*.json"))
    assert len(files) == 5
    for path in files:
        bundle = json.loads(path.read_text())
        methods = {e["request"]["method"] for e in bundle["entry"]}
        kinds = [e["resource"]["resourceType"] for e in bundle["entry"]]
        assert bundle["type"] == "transaction" and methods == {"PUT"}
        assert kinds[0] == "Device" and kinds.index("Observation") > kinds.index("Device")


def test_as_of_sets_resolve_and_an_unknown_day_lists_the_choices() -> None:
    from respiratory_view_tools.load import FIXTURES, adherence_dir, as_of_days

    days = as_of_days()
    assert len(days) == 3 and days == sorted(days)
    for day in days:
        assert len(list(adherence_dir(FIXTURES, day).glob("adherence-*.json"))) == 5
    assert adherence_dir(FIXTURES, None) == FIXTURES
    with pytest.raises(LoadError) as error:
        adherence_dir(FIXTURES, "2020-01-01")
    assert all(day in str(error.value) for day in days)


def test_as_of_loader_still_refuses_non_local_hosts() -> None:
    from respiratory_view_tools.load import load_adherence

    with pytest.raises(LoadError):
        load_adherence("https://hapi.fhir.org/baseR4", as_of="2026-10-22")
