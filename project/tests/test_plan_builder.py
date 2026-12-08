import json
from types import SimpleNamespace

import pytest

import plan_builder as pb

GOOD_PLAN = {
    "summary": "Build a plant disease detector.",
    "skill_gap": [
        {"skill": "Python", "status": "have", "why": "Main language", "learning_tasks": [
            {"task": "should be dropped for 'have'", "resource_type": "docs", "search_query": "x"}]},
        {"skill": "PyTorch", "status": "new", "why": "Train the model", "learning_tasks": [
            {"task": "Train an MNIST classifier", "resource_type": "video", "search_query": "PyTorch MNIST tutorial"},
            {"task": "Read https://evil.example/x docs", "resource_type": "weird", "search_query": ""}]},
        {"skill": "FastAPI", "status": "improve", "why": "Serve predictions", "learning_tasks": []},
        {"skill": "", "status": "new"},
        "not a dict",
    ],
    "architecture": {
        "overview": "Images go to a CNN.",
        "tech_stack": {"frontend": ["React"], "backend": ["FastAPI"], "ai_ml": ["PyTorch"], "extra": ["ignored"]},
        "components": [{"name": "Model service", "responsibility": "Predicts", "tech": ["PyTorch"]}, {"name": ""}],
        "data_flow": ["Upload image", "Predict", ""],
        "folder_structure": "app/\n  main.py",
        "datasets": ["PlantVillage"],
    },
    "roadmap": [
        {"weeks": "1-2", "title": "Setup", "goal": "Env ready", "tasks": ["Install tools", "Collect data"], "deliverable": "Repo"},
        {"weeks": "3", "title": "No tasks", "tasks": []},
    ],
}


def test_extract_json_handles_fences_and_extra_text():
    text = "Here is your plan:\n```json\n" + json.dumps(GOOD_PLAN) + "\n```\nGood luck!"
    assert pb.extract_json(text)["summary"] == "Build a plant disease detector."


@pytest.mark.parametrize("bad", ["", "no json here", "{not: valid}", "[1, 2]"])
def test_extract_json_rejects_bad_input(bad):
    with pytest.raises(pb.PlanParseError):
        pb.extract_json(bad)


def test_normalize_cleans_and_caps():
    plan = pb.normalize_plan(GOOD_PLAN)
    skills = {s["skill"]: s for s in plan["skill_gap"]}

    assert list(skills) == ["Python", "PyTorch", "FastAPI"]
    assert skills["Python"]["learning_tasks"] == []          # "have" -> nothing to learn
    pytorch_tasks = skills["PyTorch"]["learning_tasks"]
    assert pytorch_tasks[1]["resource_type"] == "docs"       # unknown type -> default
    assert "http" not in pytorch_tasks[1]["task"]             # URLs stripped
    assert pytorch_tasks[1]["search_query"] == "PyTorch tutorial"
    assert len(skills["FastAPI"]["learning_tasks"]) == 1     # gets a fallback task

    arch = plan["architecture"]
    assert "extra" not in arch["tech_stack"]
    assert arch["tech_stack"]["database"] == []
    assert [c["name"] for c in arch["components"]] == ["Model service"]
    assert arch["data_flow"] == ["Upload image", "Predict"]

    assert [p["title"] for p in plan["roadmap"]] == ["Setup"]  # phase without tasks dropped


def test_normalize_requires_skills_and_roadmap():
    with pytest.raises(pb.PlanParseError):
        pb.normalize_plan({"skill_gap": [], "roadmap": GOOD_PLAN["roadmap"]})
    with pytest.raises(pb.PlanParseError):
        pb.normalize_plan({"skill_gap": GOOD_PLAN["skill_gap"], "roadmap": []})


def test_build_plan_prompt_fills_tokens():
    data = SimpleNamespace(
        university="BBDU", programming_skills=["Python: Beginner"], additional_profile={},
        idea_title="Crop Doctor", idea_markdown="## Option 1: Crop Doctor\nDetect diseases",
        language="hinglish",
    )
    prompt = pb.build_plan_prompt(data, pb.load_plan_template())
    assert "<<" not in prompt
    assert "Crop Doctor" in prompt and "BBDU" in prompt and "Hinglish" in prompt


def test_roadmap_tasks_keep_their_brief():
    plan = pb.normalize_plan({
        "skill_gap": GOOD_PLAN["skill_gap"],
        "roadmap": [{"weeks": "1-4", "title": "Build", "tasks": [
            {"task": "Build the upload API", "how": ["Create a FastAPI app", "Add POST /upload", ""],
             "changes": ["Use Flask if you know it better"], "done_when": "Uploading returns 200"},
            "Plain string task",
            {"how": ["no task text -> dropped"]},
        ]}],
    })
    tasks = plan["roadmap"][0]["tasks"]
    assert tasks[0] == {
        "text": "Build the upload API",
        "how": ["Create a FastAPI app", "Add POST /upload"],
        "changes": ["Use Flask if you know it better"],
        "done_when": "Uploading returns 200",
    }
    assert tasks[1] == {"text": "Plain string task", "how": [], "changes": [], "done_when": ""}
    assert len(tasks) == 2


@pytest.mark.parametrize("weeks, phases", [(4, "2-3"), (8, "3-5"), (14, "5-7"), (24, "6-8")])
def test_plan_prompt_uses_the_chosen_duration(weeks, phases):
    data = SimpleNamespace(additional_profile={}, idea_title="X", idea_markdown="X",
                           language="english", duration_weeks=weeks)
    prompt = pb.build_plan_prompt(data, pb.load_plan_template())
    assert "<<" not in prompt
    assert f"weeks 1 to {weeks}" in prompt and f"in {phases} phases" in prompt
