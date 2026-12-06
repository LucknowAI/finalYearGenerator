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
