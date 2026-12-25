"""Viva simulator: normalizer, prompt and /project-viva endpoint (fake LLM)."""
import json

import pytest

import scripts.gemini_agent as agent
from tests.test_api import FakeModel, client, make_model
from viva_builder import VivaParseError, normalize_viva

KNOWN = {"l-1-0", "r-0-1"}


def test_score_clamped_and_topic_defaulted():
    raw = {"evaluation": {"score": 14, "good": ["ok"], "model_answer": "See http://x.y for more"},
           "next": {"question": "Why CNN?", "topic": "Astrology"}}
    out = normalize_viva(raw, 1, 5, KNOWN)
    assert out["evaluation"]["score"] == 10
    assert "http" not in out["evaluation"]["model_answer"]
    assert out["next"] == {"question": "Why CNN?", "topic": "concepts", "is_follow_up": False}
    assert out["summary"] is None
    assert normalize_viva({"evaluation": {"score": "-3"}, "next": {"question": "q", "topic": "future scope"}}, 1, 5, KNOWN)[
        "evaluation"]["score"] == 0


def test_first_turn_has_no_evaluation():
    out = normalize_viva({"evaluation": {"score": 5}, "next": {"question": "q", "topic": "design"}}, 0, 5, KNOWN)
    assert out["evaluation"] is None and out["next"]["topic"] == "design"


def test_missing_next_mid_session_is_an_error():
    with pytest.raises(VivaParseError):
        normalize_viva({"evaluation": {"score": 5}, "next": None}, 2, 5, KNOWN)


def test_summary_only_at_the_end_and_ids_checked():
    raw = {"evaluation": {"score": 6}, "next": {"question": "extra?"},
           "summary": {"strengths": ["design"], "weak_topics": ["metrics"],
                       "revise": [{"point": "F1 score", "related_id": "r-0-1"}, {"point": "x", "related_id": "r-9-9"}]}}
    out = normalize_viva(raw, 5, 5, KNOWN)
    assert out["next"] is None
    assert [r["related_id"] for r in out["summary"]["revise"]] == ["r-0-1", None]
    assert normalize_viva(raw, 3, 5, KNOWN)["summary"] is None
    with pytest.raises(VivaParseError):
        normalize_viva({"evaluation": {"score": 6}}, 5, 5, KNOWN)


REQ = {
    "api_key": "k", "review_type": "review2", "style": "strict", "total_questions": 5,
    "project_title": "Crop Doctor", "architecture": "Components: Model service",
    "done_tasks": ["Collect PlantVillage images"], "pending_tasks": ["Deploy API"],
    "known_ids": ["r-0-1: Deploy API", "l-1-0: Learn PyTorch"],
}
FIRST = json.dumps({"evaluation": None, "next": {"question": "Why ResNet?", "topic": "design"}, "summary": None})


def test_viva_needs_key():
    assert client.post("/project-viva", json={**REQ, "api_key": ""}).status_code == 400


def test_viva_round_trip_and_prompt_privacy(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["garbage", FIRST]))
    body = client.post("/project-viva", json={**REQ, "full_name": "Asha", "university": "IIT X", "gpa": "9.1"}).json()
    assert body["success"] is True
    assert body["evaluation"] is None and body["next"]["question"] == "Why ResNet?"
    prompt = FakeModel.calls[0]["prompt"]
    assert "Collect PlantVillage images" in prompt and "Deploy API" in prompt and "Strict" in prompt
    for private in ("Asha", "IIT X", "9.1"):
        assert private not in prompt


def test_viva_last_turn_returns_summary(monkeypatch):
    end = json.dumps({"evaluation": {"score": 3, "good": [], "missing": ["metrics"], "model_answer": "m"},
                      "next": None, "summary": {"strengths": [], "weak_topics": ["evaluation"],
                                                "revise": [{"point": "metrics", "related_id": "r-0-1"}]}})
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([end]))
    history = [{"question": f"q{i}", "topic": "design", "answer": "a", "score": 5} for i in range(4)]
    history.append({"question": "q5", "topic": "data", "answer": "I don't know"})
    body = client.post("/project-viva", json={**REQ, "history": history}).json()
    assert body["next"] is None and body["summary"]["revise"][0]["related_id"] == "r-0-1"
    assert body["evaluation"]["score"] == 3
    assert "Score given: 5/10" in FakeModel.calls[0]["prompt"]
