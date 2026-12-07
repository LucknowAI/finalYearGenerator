"""API tests. The LLM is replaced by a fake, so no API key or network is needed."""
from fastapi.testclient import TestClient

import main
import scripts.gemini_agent as agent

client = TestClient(main.app)


class FakeModel:
    calls = []

    def __init__(self, model_name, api_key):
        self.model_name = model_name
        self.api_key = api_key

    def generate_content(self, prompt):
        FakeModel.calls.append({"model": self.model_name, "key": self.api_key, "prompt": prompt})
        return type("R", (), {"text": "# Project Recommendation\n\nFake idea"})()


def setup_function():
    FakeModel.calls = []


def test_health():
    assert client.get("/health").json()["status"] == "healthy"


def test_missing_api_key_returns_error():
    body = client.post("/process-form", json={"api_key": "  "}).json()
    assert body == {"success": False, "error": "API key is required"}


def test_success_uses_default_model_and_full_profile(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    body = client.post("/process-form", json={
        "api_key": "test-key",
        "university": "BBDU",
        "additional_profile": {"Hobbies": "Photography"},
        "num_ideas": 3,
        "language": "hinglish",
    }).json()

    assert body["success"] is True
    assert "Fake idea" in body["data"]
    call = FakeModel.calls[0]
    assert call["model"] == main.DEFAULT_MODEL
    assert call["key"] == "test-key"
    assert "- Hobbies: Photography" in call["prompt"]
    assert "# Project Options" in call["prompt"]
    assert "Hinglish" in call["prompt"]


def test_custom_model_name_is_used(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    client.post("/process-form", json={"api_key": "k", "model_name": "gemini/some-model"})
    assert FakeModel.calls[0]["model"] == "gemini/some-model"


def test_old_clients_still_work(monkeypatch):
    """Requests shaped like the original frontend must still be accepted."""
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    body = client.post("/process-form", json={
        "api_key": "k",
        "model_name": "gemini/gemini-3.8-flash",
        "programming_skills": ["Python: 1"],
        "project_type": None,
    }).json()
    assert body["success"] is True
    assert "# Project Recommendation" in FakeModel.calls[0]["prompt"]


def test_invalid_settings_are_rejected():
    resp = client.post("/process-form", json={"api_key": "k", "num_ideas": 7})
    assert resp.status_code == 422


def test_llm_error_is_returned_as_message(monkeypatch):
    class Broken(FakeModel):
        def generate_content(self, prompt):
            raise Exception("quota exceeded")

    monkeypatch.setattr(agent, "UnifiedLLMModel", Broken)
    body = client.post("/process-form", json={"api_key": "k"}).json()
    assert body["success"] is False
    assert "quota exceeded" in body["error"]


# ---------------------------------------------------------------- /project-plan
import json as _json

PLAN_JSON = _json.dumps({
    "summary": "s",
    "skill_gap": [{"skill": "PyTorch", "status": "new", "why": "w",
                   "learning_tasks": [{"task": "t", "resource_type": "video", "search_query": "q"}]}],
    "architecture": {"overview": "o", "components": [], "data_flow": []},
    "roadmap": [{"weeks": "1-14", "title": "Build", "tasks": ["do it"]}],
})


def make_model(responses):
    class SeqModel(FakeModel):
        def generate_content(self, prompt):
            FakeModel.calls.append({"model": self.model_name, "key": self.api_key, "prompt": prompt})
            return type("R", (), {"text": responses[len(FakeModel.calls) - 1]})()
    return SeqModel


def test_project_plan_success(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["```json\n" + PLAN_JSON + "\n```"]))
    body = client.post("/project-plan", json={
        "api_key": "k", "idea_title": "Crop Doctor", "idea_markdown": "## Option 1: Crop Doctor",
    }).json()
    assert body["success"] is True
    assert body["plan"]["skill_gap"][0]["skill"] == "PyTorch"
    assert "Crop Doctor" in FakeModel.calls[0]["prompt"]


def test_project_plan_retries_once_on_bad_json(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["sorry, no json", PLAN_JSON]))
    body = client.post("/project-plan", json={"api_key": "k", "idea_markdown": "x"}).json()
    assert body["success"] is True
    assert len(FakeModel.calls) == 2


def test_project_plan_gives_up_after_two_bad_answers(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["nope", "still nope"]))
    body = client.post("/project-plan", json={"api_key": "k", "idea_markdown": "x"}).json()
    assert body["success"] is False
    assert "usable plan" in body["error"]


def test_project_plan_requires_key_and_idea():
    assert client.post("/project-plan", json={"api_key": " ", "idea_markdown": "x"}).json()["success"] is False
    assert client.post("/project-plan", json={"api_key": "k"}).status_code == 422


# ---------------------------------------------------------------- duration + chat
def test_duration_reaches_the_prompts(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([PLAN_JSON]))
    client.post("/project-plan", json={"api_key": "k", "idea_markdown": "x", "duration_weeks": 6})
    assert "weeks 1 to 6" in FakeModel.calls[0]["prompt"]
    assert client.post("/process-form", json={"api_key": "k", "duration_weeks": 1}).status_code == 422


def test_project_chat_sends_context_and_history(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["Use `pip install fastapi`."]))
    body = client.post("/project-chat", json={
        "api_key": "k", "language": "hinglish", "duration_weeks": 10,
        "project_title": "Crop Doctor", "task": "Build the upload API",
        "task_context": "How: Create a FastAPI app",
        "messages": [
            {"role": "assistant", "content": "Hi! Ask me anything."},
            {"role": "user", "content": "FastAPI kaise install karu?"},
        ],
    }).json()
    assert body == {"success": True, "reply": "Use `pip install fastapi`.", "model": main.DEFAULT_MODEL}
    messages = FakeModel.calls[0]["prompt"]
    assert messages[0]["role"] == "system"
    system = messages[0]["content"]
    assert "Crop Doctor" in system and "Build the upload API" in system and "10 weeks" in system and "Hinglish" in system
    # the greeting before the first question is dropped (Gemini wants user first)
    assert [m["role"] for m in messages[1:]] == ["user"]


def test_project_chat_validates_input():
    assert client.post("/project-chat", json={"api_key": " ", "messages": [{"role": "user", "content": "hi"}]}).json()["success"] is False
    assert client.post("/project-chat", json={"api_key": "k", "messages": []}).status_code == 422
    body = client.post("/project-chat", json={"api_key": "k", "messages": [{"role": "assistant", "content": "hi"}]}).json()
    assert body["success"] is False
