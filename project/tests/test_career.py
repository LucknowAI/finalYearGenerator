"""/career-kit: honesty rules in the normalizer, and the endpoint (fake LLM)."""
import json

import pytest

import scripts.gemini_agent as agent
from career_builder import CareerParseError, normalize_career_kit
from tests.test_api import FakeModel, client, make_model

DONE = ["Train CNN on 38 leaf classes", "Build FastAPI backend"]
WORDS = [a + b for a in "abcdefgh" for b in "abcdefgh"]  # digit-free, so questions pass the number check


def questions(words):
    return [{"question": f"Why {w}?", "points": [], "tasks": [1]} for w in words]


def kit(**changes):
    return {
        "resume_bullets": [{"text": "Trained a CNN on 38 leaf classes", "tasks": [1]}],
        "linkedin_post": "I built Crop Doctor.\n\n#python",
        "interview_questions": [{"question": "Why a CNN?", "points": ["Local features"], "tasks": [1]}],
        **changes,
    }


def test_items_without_a_completed_task_are_dropped():
    out = normalize_career_kit(kit(
        resume_bullets=[{"text": "Deployed to AWS", "tasks": []}, {"text": "Built an app", "tasks": [3]},
                        {"text": "Led a team"}, "junk", {"text": "Built a FastAPI backend", "tasks": ["2", 2, 9, None]}],
        interview_questions=[{"question": "Why AWS?", "tasks": [0]}, {"question": "Why FastAPI?", "points": "x", "tasks": [2]}],
    ), "Crop Doctor", DONE)
    assert out["resume_bullets"] == [{"text": "Built a FastAPI backend", "tasks": [2]}]
    assert out["interview_questions"] == [{"question": "Why FastAPI?", "points": [], "tasks": [2]}]


def test_invented_numbers_are_dropped_but_terms_are_kept():
    out = normalize_career_kit(kit(
        resume_bullets=[{"text": "Reached 94% accuracy", "tasks": [1]}, {"text": "Served 38 classes", "tasks": [2]},
                        {"text": "Trained a CNN on 38 classes", "tasks": [1]}],
        linkedin_post="I trained a CNN on 38 classes. It hit 94.5% accuracy! It was fun.\n\n#python",
        interview_questions=[{"question": "How did you get 1,000 users?", "tasks": [2]},
                             {"question": "What does the F1 score tell you?", "points": ["Balance", "Yours was 0.9"], "tasks": [1]}],
    ), "Crop Doctor", DONE)
    assert [b["text"] for b in out["resume_bullets"]] == ["Trained a CNN on 38 classes"]
    assert out["linkedin_post"] == "I trained a CNN on 38 classes. It was fun.\n\n#python"
    assert [(q["question"], q["points"]) for q in out["interview_questions"]] == [("What does the F1 score tell you?", ["Balance"])]


def test_caps_urls_and_missing_parts():
    out = normalize_career_kit(kit(
        resume_bullets=[{"text": "Built it https://x.y " + "a" * 400, "tasks": [2]}] * 9,
        interview_questions=[{"question": f"Why {w}?", "points": ["p"] * 9, "tasks": [2]} for w in WORDS[:50]],
    ), "Crop Doctor", DONE)
    assert len(out["resume_bullets"]) == 5 and len(out["interview_questions"]) == 40
    assert "http" not in out["resume_bullets"][0]["text"] and len(out["resume_bullets"][0]["text"]) <= 300
    assert len(out["interview_questions"][0]["points"]) == 3
    for missing in ({"resume_bullets": []}, {"linkedin_post": "Hit 99% accuracy."}, {"interview_questions": None}):
        with pytest.raises(CareerParseError):
            normalize_career_kit(kit(**missing), "Crop Doctor", DONE)


REQ = {"api_key": "k", "project_title": "Crop Doctor", "completed": DONE, "finished": True, "language": "hinglish"}


def test_endpoint_sends_only_completed_work(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([json.dumps(kit(interview_questions=questions(WORDS[:30])))]))
    body = client.post("/career-kit", json={**REQ, "full_name": "Asha", "pending": ["Deploy to AWS"]}).json()
    assert body["success"] is True and body["kit"]["resume_bullets"][0]["tasks"] == [1]
    assert len(body["kit"]["interview_questions"]) == 30 and len(FakeModel.calls) == 1
    prompt = FakeModel.calls[0]["prompt"]
    assert "exactly 30 different questions" in prompt
    assert "1. Train CNN on 38 leaf classes" in prompt and "Status: finished" in prompt and "Hinglish" in prompt
    assert "Asha" not in prompt and "Deploy to AWS" not in prompt and "<<" not in prompt


def test_too_few_questions_are_topped_up_to_25(monkeypatch):
    first = questions(WORDS[:20]) + [{"question": "How did you reach 97% accuracy?", "tasks": [1]}, {"question": "why AA", "tasks": [1]}]
    more = {"resume_bullets": [], "linkedin_post": "", "interview_questions": questions(WORDS[18:28])}
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([json.dumps(kit(interview_questions=first)), json.dumps(more)]))
    body = client.post("/career-kit", json=REQ).json()
    assert [q["question"] for q in body["kit"]["interview_questions"]] == [f"Why {w}?" for w in WORDS[:28]]
    assert body["kit"]["resume_bullets"] and len(FakeModel.calls) == 2
    assert "Now write 10 more" in FakeModel.calls[1]["prompt"] and "- Why aa?" in FakeModel.calls[1]["prompt"]


def test_failed_top_up_keeps_the_kit(monkeypatch):
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([json.dumps(kit()), "nope", "nope"]))
    body = client.post("/career-kit", json=REQ).json()
    assert body["success"] is True and len(body["kit"]["interview_questions"]) == 1


def test_endpoint_errors(monkeypatch):
    assert client.post("/career-kit", json={**REQ, "api_key": " "}).status_code == 400
    assert client.post("/career-kit", json={**REQ, "completed": []}).status_code == 422
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["nope", json.dumps({"resume_bullets": []})]))
    assert client.post("/career-kit", json=REQ).status_code == 502
    assert len(FakeModel.calls) == 2
