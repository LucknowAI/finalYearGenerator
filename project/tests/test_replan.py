"""Re-plan: normalizer and /project-replan endpoint (fake LLM, no network)."""
import json

import pytest

import scripts.gemini_agent as agent
from plan_builder import PlanParseError
from replan_builder import IMPLICIT_DROP, normalize_replan, parse_replan
from tests.test_api import FakeModel, client, make_model

REMAINING = ["r-1-0", "r-1-1", "r-2-0"]


def task(text, keep=None, **kw):
    return {"keep_id": keep, "task": text, "how": ["step"], **kw}


def test_keep_ids_must_be_remaining_and_unique():
    raw = {"phases": [{"weeks": "7-9", "title": "Core", "tasks": [
        task("A", "r-1-0"), task("B", "r-1-0"), task("C", "r-9-9"), task("D", None)]}]}
    out = normalize_replan(raw, REMAINING, 7, 14)
    assert [t["keep_id"] for t in out["phases"][0]["tasks"]] == ["r-1-0", None, None, None]


def test_dropped_list_is_cleaned_and_implicit_drops_added():
    raw = {
        "phases": [{"weeks": "7", "title": "Core", "tasks": [task("A", "r-1-0")]}],
        "dropped": [{"id": "r-1-0", "reason": "kept, so ignored"}, {"id": "zzz"}, {"id": "r-1-1", "reason": "optional"}],
    }
    out = normalize_replan(raw, REMAINING, 7, 14)
    assert out["dropped"] == [{"id": "r-1-1", "reason": "optional"}, {"id": "r-2-0", "reason": IMPLICIT_DROP}]


def test_weeks_clamped_to_remaining_span_and_in_order():
    raw = {"phases": [
        {"weeks": "2-4", "title": "Old", "tasks": [task("A")]},
        {"weeks": "Weeks 12 – 20", "title": "End", "tasks": [task("B")]},
        {"weeks": "", "title": "No weeks", "tasks": [task("C")]},
    ]}
    weeks = [p["weeks"] for p in normalize_replan(raw, REMAINING, 7, 14)["phases"]]
    assert weeks == ["7", "12-14", "12-14"]


def test_urls_stripped_and_no_phases_is_an_error():
    raw = {"summary": "See https://evil.example now", "phases": [{"title": "P", "tasks": [task("Read http://x.y docs")]}]}
    out = normalize_replan(raw, REMAINING, 7, 14)
    assert "http" not in out["summary"] and "http" not in out["phases"][0]["tasks"][0]["text"]
    with pytest.raises(PlanParseError):
        normalize_replan({"phases": []}, REMAINING, 7, 14)
    with pytest.raises(PlanParseError):
        parse_replan("not json", REMAINING, 7, 14)


REQ = {
    "api_key": "k",
    "duration_weeks": 14,
    "current_week": 7,
    "project_title": "Crop Doctor",
    "done_tasks": ["Install tools"],
    "remaining_phases": [{"title": "Model", "weeks": "5-8", "tasks": [
        {"id": "r-1-0", "text": "Train CNN", "changes": ["Use MobileNet"]}, {"id": "r-2-0", "text": "Write report"}]}],
    "student_note": "exams in week 9",
}
GOOD = json.dumps({"summary": "Simplified.", "phases": [
    {"weeks": "7-10", "title": "Model", "tasks": [task("Train MobileNet", "r-1-0")]},
    {"weeks": "11-14", "title": "Wrap up", "tasks": [task("Write report", "r-2-0")]}], "dropped": []})


def test_replan_endpoint_needs_key():
    assert client.post("/project-replan", json={**REQ, "api_key": " "}).status_code == 400


def test_replan_endpoint_prompt_and_retry(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["oops", GOOD]))
    body = client.post("/project-replan", json={**REQ, "full_name": "Asha", "university": "IIT X"}).json()
    assert body["success"] is True
    assert [p["weeks"] for p in body["replan"]["phases"]] == ["7-10", "11-14"]
    assert body["replan"]["phases"][0]["tasks"][0]["keep_id"] == "r-1-0"
    prompt = FakeModel.calls[0]["prompt"]
    assert "week 7" in prompt and "[r-1-0]" in prompt and "[r-2-0]" in prompt and "exams in week 9" in prompt
    assert "Asha" not in prompt and "IIT X" not in prompt
    assert len(FakeModel.calls) == 2


def test_replan_bad_json_twice_is_502(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["no", "still no"]))
    assert client.post("/project-replan", json=REQ).status_code == 502
