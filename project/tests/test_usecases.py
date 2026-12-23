"""/use-cases: normalizer and endpoint (fake LLM)."""
import json

import pytest

import scripts.gemini_agent as agent
from tests.test_api import FakeModel, client, make_model
from usecase_builder import UseCaseParseError, normalize_use_cases


def test_bad_ids_duplicates_unknown_links_and_orphans():
    out = normalize_use_cases({
        "actors": [{"id": "a1", "name": "Farmer"}, {"id": "x9", "name": "Bad id"}, {"id": "a2", "name": "farmer!"},
                   {"id": "a3", "name": "Payment Gateway", "kind": "secondary"}],
        "use_cases": [{"id": "u1", "name": "Upload leaf image"}, {"id": "u1", "name": "Dup id"},
                      {"id": "u2", "name": "Upload Leaf Image"}, {"id": "u3", "name": "View report https://x.y"}],
        "links": [{"actor": "a1", "use_case": "u1"}, {"actor": "a1", "use_case": "u1"}, {"actor": "a9", "use_case": "u3"}],
    })
    assert [a["id"] for a in out["actors"]] == ["a1", "a3"]
    assert out["actors"][1]["kind"] == "secondary"
    assert [u["id"] for u in out["use_cases"]] == ["u1", "u3"]
    assert "http" not in out["use_cases"][1]["name"]
    assert out["links"] == [{"actor": "a1", "use_case": "u1"}, {"actor": "a1", "use_case": "u3"}]


def test_caps_and_empty():
    raw = {"actors": [{"id": f"a{i}", "name": f"Role {i}"} for i in range(9)],
           "use_cases": [{"id": f"u{i}", "name": f"Do thing {i} " + "x" * 80} for i in range(20)]}
    out = normalize_use_cases(raw)
    assert len(out["actors"]) == 4 and len(out["use_cases"]) == 10
    assert all(len(u["name"]) <= 50 for u in out["use_cases"])
    with pytest.raises(UseCaseParseError):
        normalize_use_cases({"actors": [], "use_cases": [{"id": "u1", "name": "x"}]})


REQ = {"api_key": "k", "idea_title": "Crop Doctor", "components": ["Model service: predicts disease"],
       "data_flow": ["Farmer uploads image"]}
GOOD = json.dumps({"actors": [{"id": "a1", "name": "Farmer", "kind": "primary"}],
                   "use_cases": [{"id": "u1", "name": "Upload leaf image"}], "links": [{"actor": "a1", "use_case": "u1"}]})


def test_endpoint(monkeypatch):
    assert client.post("/use-cases", json={**REQ, "api_key": ""}).status_code == 400
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([GOOD]))
    body = client.post("/use-cases", json={**REQ, "full_name": "Asha", "university": "IIT X"}).json()
    assert body["use_cases"]["actors"][0]["name"] == "Farmer"
    prompt = FakeModel.calls[0]["prompt"]
    assert "Model service: predicts disease" in prompt and "Asha" not in prompt and "IIT X" not in prompt


def test_bad_json_twice_is_502(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["nope", json.dumps({"actors": []})]))
    assert client.post("/use-cases", json=REQ).status_code == 502
