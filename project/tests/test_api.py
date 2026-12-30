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

    def generate_content_with_stream(self, prompt):
        FakeModel.calls.append({"model": self.model_name, "key": self.api_key, "prompt": prompt})
        yield "# Project "
        yield "Recommendation"


def setup_function():
    FakeModel.calls = []


def test_health():
    assert client.get("/health").json()["status"] == "healthy"


def test_missing_api_key_returns_error():
    resp = client.post("/process-form", json={"api_key": "  "})
    assert resp.status_code == 400
    assert resp.json() == {"success": False, "error": "API key is required"}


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


def test_client_cannot_choose_another_model(monkeypatch):
    """The app always uses DEFAULT_MODEL; a model_name sent by a client is ignored."""
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    ideas = client.post("/process-form", json={"api_key": "k", "model_name": "gemini/some-model"}).json()
    chat = client.post("/project-chat", json={
        "api_key": "k", "model_name": "gemini/some-model",
        "messages": [{"role": "user", "content": "hi"}],
    }).json()
    assert [c["model"] for c in FakeModel.calls] == [main.DEFAULT_MODEL, main.DEFAULT_MODEL]
    assert ideas["model"] == chat["model"] == main.DEFAULT_MODEL == "gemini/gemini-helium"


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


def broken_model(message):
    class Broken(FakeModel):
        def generate_content(self, prompt):
            raise Exception(message)

        def generate_content_with_stream(self, prompt):
            raise Exception(message)
            yield  # makes this a generator, like the real one
    return Broken


def test_llm_errors_get_status_code_and_safe_message(monkeypatch):
    secret = "litellm.internal: https://internal.host/v1 trace-id=abc"
    cases = [
        ("RESOURCE_EXHAUSTED: quota exceeded " + secret, 429, "usage limit"),
        ("API key not valid. Please pass a valid API key. " + secret, 400, "API key was rejected"),
        ("boom " + secret, 502, "AI service failed"),
    ]
    for raw, status, message in cases:
        monkeypatch.setattr(agent, "UnifiedLLMModel", broken_model(raw))
        for path, extra in (("/process-form", {}), ("/project-plan", {"idea_markdown": "x"}),
                            ("/project-chat", {"messages": [{"role": "user", "content": "hi"}]})):
            resp = client.post(path, json={"api_key": "k", **extra})
            assert resp.status_code == status, path
            body = resp.json()
            assert body["success"] is False and message in body["error"]
            assert "internal" not in body["error"] and "trace-id" not in body["error"]


def test_empty_answer_is_a_502(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([""]))
    resp = client.post("/process-form", json={"api_key": "k"})
    assert resp.status_code == 502 and resp.json()["success"] is False


# ---------------------------------------------------------------- streaming (SSE)
SSE = {"Accept": "text/event-stream"}


def parse_sse(text):
    events = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.split("\n"))
        events.append((lines["event"], _json.loads(lines["data"])))
    return events


def test_ideas_stream_as_sse(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    resp = client.post("/process-form", json={"api_key": "k"}, headers=SSE)
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(resp.text)
    assert "".join(d["text"] for e, d in events if e == "delta") == "# Project Recommendation"
    assert events[-1] == ("done", {"model": main.DEFAULT_MODEL})


def test_chat_streams_and_early_errors_keep_status_code(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", FakeModel)
    chat = {"api_key": "k", "messages": [{"role": "user", "content": "hi"}]}
    assert parse_sse(client.post("/project-chat", json=chat, headers=SSE).text)[-1][0] == "done"

    monkeypatch.setattr(agent, "UnifiedLLMModel", broken_model("API key not valid"))
    resp = client.post("/project-chat", json=chat, headers=SSE)
    assert resp.status_code == 400 and "rejected" in resp.json()["error"]


def test_error_mid_stream_is_an_sse_error_event(monkeypatch):
    class Flaky(FakeModel):
        def generate_content_with_stream(self, prompt):
            yield "partial"
            raise Exception("connection reset by internal.host")

    monkeypatch.setattr(agent, "UnifiedLLMModel", Flaky)
    events = parse_sse(client.post("/process-form", json={"api_key": "k"}, headers=SSE).text)
    assert events[0] == ("delta", {"text": "partial"})
    assert events[-1][0] == "error" and "internal" not in events[-1][1]["error"]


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
    resp = client.post("/project-plan", json={"api_key": "k", "idea_markdown": "x"})
    assert resp.status_code == 502
    assert resp.json()["success"] is False
    assert "usable plan" in resp.json()["error"]


def test_project_plan_requires_key_and_idea():
    assert client.post("/project-plan", json={"api_key": " ", "idea_markdown": "x"}).status_code == 400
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
    assert client.post("/project-chat", json={"api_key": " ", "messages": [{"role": "user", "content": "hi"}]}).status_code == 400
    assert client.post("/project-chat", json={"api_key": "k", "messages": []}).status_code == 422
    resp = client.post("/project-chat", json={"api_key": "k", "messages": [{"role": "assistant", "content": "hi"}]})
    assert resp.status_code == 400 and resp.json()["success"] is False
