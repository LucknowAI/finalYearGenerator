from types import SimpleNamespace

import prompt_builder as pb


def make_data(**overrides):
    base = dict(
        university="BBDU",
        gpa="7.5",
        relevant_coursework="",
        programming_skills=["Python: Intermediate", "Java: Beginner"],
        significant_project="Attendance app",
        technical_areas=[],
        ai_ml_domains=["Computer Vision"],
        project_type=None,
        implementation_preference=None,
        hardware_requirements=None,
        target_industry="Healthcare",
        data_types="Images",
        problem_description="",
        additional_profile={},
        num_ideas=1,
        difficulty="medium",
        language="english",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def test_profile_skips_empty_values_and_joins_lists():
    profile = pb.build_profile(make_data())
    assert "- University: BBDU" in profile
    assert "- Programming skills: Python: Intermediate, Java: Beginner" in profile
    assert "Relevant coursework" not in profile
    assert "None" not in profile
    assert "[]" not in profile


def test_profile_includes_additional_answers_without_duplicates():
    data = make_data(additional_profile={
        "Hobbies": "Photography",
        "University": "duplicate should be ignored",
        "Empty answer": "   ",
    })
    profile = pb.build_profile(data)
    assert "- Hobbies: Photography" in profile
    assert "duplicate should be ignored" not in profile
    assert "Empty answer" not in profile


def test_profile_when_nothing_given():
    empty = make_data(
        university="", gpa="", programming_skills=[], significant_project="",
        ai_ml_domains=[], target_industry="", data_types="",
    )
    assert "did not provide details" in pb.build_profile(empty)


def test_long_values_are_truncated():
    data = make_data(additional_profile={"Story": "x" * 5000})
    line = [l for l in pb.build_profile(data).splitlines() if l.startswith("- Story")][0]
    assert len(line) < pb.MAX_VALUE_CHARS + 50


def test_extra_field_count_is_capped():
    extra = {f"Q{i}": "yes" for i in range(pb.MAX_EXTRA_FIELDS + 20)}
    profile = pb.build_profile(make_data(additional_profile=extra))
    assert f"- Q{pb.MAX_EXTRA_FIELDS - 1}: yes" in profile
    assert f"- Q{pb.MAX_EXTRA_FIELDS}: yes" not in profile


def test_build_prompt_fills_every_token():
    template = pb.load_template()
    prompt = pb.build_prompt(make_data(), template)
    assert "<<" not in prompt and ">>" not in prompt
    assert "BBDU" in prompt
    assert "# Project Recommendation" in prompt


def test_build_prompt_three_ideas_hindi_hard():
    data = make_data(num_ideas=3, language="hindi", difficulty="hard")
    prompt = pb.build_prompt(data, pb.load_template())
    assert "# Project Options" in prompt
    assert "Hindi" in prompt
    assert "HARD" in prompt


def test_braces_in_answers_do_not_break_prompt():
    data = make_data(significant_project="Used {curly} braces and {0}")
    prompt = pb.build_prompt(data, pb.load_template())
    assert "Used {curly} braces and {0}" in prompt
