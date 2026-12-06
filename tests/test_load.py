from pathlib import Path

import pytest
from respiratory_view_tools.load import LoadError, keep_ids, load_order, require_local


def test_refuses_non_local_hosts() -> None:
    with pytest.raises(LoadError):
        require_local("https://hapi.fhir.org/baseR4")
    assert require_local("http://localhost:8082/fhir/") == "http://localhost:8080/fhir"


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
