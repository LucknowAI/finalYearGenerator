"""/progress-report: prompt privacy, key check, streaming and JSON paths (fake LLM)."""
import scripts.gemini_agent as agent
from tests.test_api import SSE, FakeModel, client, make_model, parse_sse

REQ = {
    "api_key": "k", "project_title": "Crop Doctor", "week_number": 7, "total_weeks": 14,
    "completed": ["Train CNN"], "next_week": ["Build API"], "blockers": "GPU quota over",
    "progress": {"learn_percent": 100, "build_percent": 40, "pushed_percent": 30, "behind_by": 3},
    "github_commits": 5,
    # extra keys a client might send - must be ignored
    "studentNames": "Asha Rao", "college": "IIT X", "guideName": "Dr. Mehta", "rollNumbers": "21CS001",
}


def test_report_needs_key():
    assert client.post("/progress-report", json={**REQ, "api_key": " "}).status_code == 400


def test_report_json_and_prompt_privacy(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["This week the CNN was trained."]))
    body = client.post("/progress-report", json=REQ).json()
    assert body == {"success": True, "summary": "This week the CNN was trained.", "model": body["model"]}
    prompt = FakeModel.calls[0]["prompt"]
    assert "Train CNN" in prompt and "Build API" in prompt and "GPU quota over" in prompt and "commits this period: 5" in prompt
    for private in ("Asha", "IIT X", "Mehta", "21CS001"):
        assert private not in prompt


def test_report_streams(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    events = parse_sse(client.post("/progress-report", json=REQ, headers=SSE).text)
    assert events[-1][0] == "done"
    assert "".join(d["text"] for e, d in events if e == "delta") == "# Project Recommendation"
