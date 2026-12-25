"""Builds the LLM prompt from the student's form data.

Kept separate from main.py so it can be unit-tested without starting
the API or calling an LLM.
"""
import os
from typing import Any, Dict, Iterable, Tuple

PROMPT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "prompt")
DEFAULT_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "base_prompt_v2.txt")

# Guard rails so a single request cannot blow up the prompt size.
MAX_VALUE_CHARS = 1500
MAX_EXTRA_FIELDS = 80

# (attribute on FormData, label shown to the LLM). full_name is left out on
# purpose: the student's name does not help pick a project.
CORE_FIELDS: Tuple[Tuple[str, str], ...] = (
    ("university", "University"),
    ("gpa", "Current GPA / academic standing"),
    ("relevant_coursework", "Relevant coursework"),
    ("programming_skills", "Programming skills"),
    ("significant_project", "Most significant previous project"),
    ("technical_areas", "Areas of technical experience"),
    ("ai_ml_domains", "Preferred AI/ML domains"),
    ("project_type", "Project type"),
    ("implementation_preference", "Hardware or software preference"),
    ("hardware_requirements", "Hardware requirements"),
    ("target_industry", "Target industry"),
    ("data_types", "Preferred data types"),
    ("problem_description", "Problem statement"),
)

DIFFICULTY_TEXT = {
    "easy": "EASY - a beginner-friendly project that relies mostly on the "
            "student's existing skills and well-documented libraries.",
    "medium": "MEDIUM - builds on existing skills and adds one or two new, "
              "clearly learnable technologies.",
    "hard": "HARD - ambitious and research-flavoured, still achievable in <<WEEKS>> "
            "weeks, that pushes clearly beyond the student's current skills.",
}

DEFAULT_WEEKS = 14
MIN_WEEKS, MAX_WEEKS = 2, 52
PHASE_NAMES = ("Foundation", "Core Development", "AI/ML Integration", "Testing & Documentation")


def duration_weeks(data: Any) -> int:
    """The time the student has to build the project, clamped to a sane range."""
    try:
        weeks = int(getattr(data, "duration_weeks", DEFAULT_WEEKS) or DEFAULT_WEEKS)
    except (TypeError, ValueError):
        weeks = DEFAULT_WEEKS
    return max(MIN_WEEKS, min(MAX_WEEKS, weeks))


def week_ranges(weeks: int, parts: int = 4):
    """Split weeks 1..N into `parts` consecutive ranges, e.g. 14 -> 1-4, 5-7, 8-10, 11-14."""
    parts = max(1, min(parts, weeks))
    bounds = [round(weeks * i / parts) for i in range(parts + 1)]
    return [(bounds[i] + 1, bounds[i + 1]) for i in range(parts)]


def week_label(start: int, end: int) -> str:
    return str(start) if start == end else f"{start}-{end}"


def single_roadmap(weeks: int) -> str:
    ranges = week_ranges(weeks, len(PHASE_NAMES))
    names = {
        1: ("Build, Test & Document",),
        2: ("Foundation & Core Development", "Testing & Documentation"),
        3: ("Foundation", "Core Development", "Testing & Documentation"),
    }.get(len(ranges), PHASE_NAMES)
    return "\n".join(f"### Week {week_label(a, b)}: {name}" for (a, b), name in zip(ranges, names))


def multi_roadmap(weeks: int) -> str:
    return "weeks " + ", ".join(week_label(a, b) for a, b in week_ranges(weeks))


LANGUAGE_TEXT = {
    "english": "English",
    "hindi": "Hindi (Devanagari script)",
    "hinglish": "Hinglish (Hindi written in the Latin alphabet, mixed with English)",
}

SINGLE_IDEA_FORMAT = """Recommend exactly ONE project, in this Markdown format:

# Project Recommendation

## 1. Project Title
(the title alone on one line, then these three lines:)
**Difficulty:** <Easy / Medium / Hard>
**In one line:** <a one-sentence pitch, at most 20 words>
**Key tech:** <3-6 main technologies, comma-separated>
## 2. Why This Fits You
(3-5 bullets, each tied to a specific detail from the student profile)
## 3. Executive Summary
### Problem Statement
### Solution Overview
### Key Objectives
## 4. Technical Architecture
### Core Stack
(languages, frameworks and libraries, tools, databases)
### AI/ML Components
(models/algorithms, training requirements, data pipeline)
## 5. Implementation Roadmap
<<SINGLE_ROADMAP>>
## 6. Technical Challenges & Solutions
(three challenges, each with a description and a mitigation)
## 7. Learning Outcomes
## 8. Required Resources
(hardware, software and tools, data - name real public datasets where possible)
## 9. Success Metrics
## 10. Future Extensions"""

MULTI_IDEA_FORMAT = """Recommend THREE clearly different projects, in this Markdown format:

# Project Options

Then, for each option N from 1 to 3:

## Option N: <Project Title>
**Difficulty:** <Easy / Medium / Hard>
**In one line:** <a one-sentence pitch, at most 20 words>
**Key tech:** <3-6 main technologies, comma-separated>
### Why This Fits You
(3 bullets, each tied to a specific detail from the student profile)
### Problem & Solution
(2-4 sentences)
### Tech Stack
(languages, frameworks, AI/ML models/algorithms, real public datasets where possible)
### <<WEEKS>>-Week Roadmap
(short bullets: <<MULTI_ROADMAP>>)
### Main Challenges
(2 bullets, each with a mitigation)

After the three options:

## My Recommendation
**Best pick:** Option <N>
(then why it best suits this student, in 3-4 sentences)"""


def _clean(value: Any) -> str:
    """Turn a form value into readable text; empty values become ''."""
    if value is None:
        return ""
    if isinstance(value, (list, tuple, set)):
        parts = [_clean(v) for v in value]
        text = ", ".join(p for p in parts if p)
    else:
        text = str(value).strip()
    if len(text) > MAX_VALUE_CHARS:
        text = text[:MAX_VALUE_CHARS].rstrip() + "..."
    return text


def _profile_items(data: Any) -> Iterable[Tuple[str, str]]:
    seen = set()
    for attr, label in CORE_FIELDS:
        text = _clean(getattr(data, attr, None))
        if text:
            seen.add(label.lower())
            yield label, text

    extra: Dict[str, Any] = getattr(data, "additional_profile", None) or {}
    for count, (label, value) in enumerate(extra.items()):
        if count >= MAX_EXTRA_FIELDS:
            break
        label = _clean(label)
        text = _clean(value)
        if label and text and label.lower() not in seen:
            seen.add(label.lower())
            yield label, text


def build_profile(data: Any) -> str:
    """Bullet list of every non-empty answer the student gave."""
    lines = [f"- {label}: {text}" for label, text in _profile_items(data)]
    return "\n".join(lines) if lines else "- (The student did not provide details.)"


def load_template(path: str = DEFAULT_TEMPLATE_PATH) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


def build_prompt(data: Any, template: str) -> str:
    """Fill the template. Uses plain replace (not str.format) so braces in
    the student's answers or in the template can never break it."""
    num_ideas = getattr(data, "num_ideas", 1)
    difficulty = getattr(data, "difficulty", "medium")
    language = getattr(data, "language", "english")

    replacements = {
        "<<PROFILE>>": build_profile(data),
        "<<OUTPUT_FORMAT>>": MULTI_IDEA_FORMAT if num_ideas == 3 else SINGLE_IDEA_FORMAT,
        "<<DIFFICULTY>>": DIFFICULTY_TEXT.get(difficulty, DIFFICULTY_TEXT["medium"]),
        "<<LANGUAGE>>": LANGUAGE_TEXT.get(language, LANGUAGE_TEXT["english"]),
    }
    weeks = duration_weeks(data)
    # Week tokens go last: they also appear inside the format and difficulty texts.
    replacements["<<SINGLE_ROADMAP>>"] = single_roadmap(weeks)
    replacements["<<MULTI_ROADMAP>>"] = multi_roadmap(weeks)
    replacements["<<WEEKS>>"] = str(weeks)
    prompt = template
    for token, value in replacements.items():
        prompt = prompt.replace(token, value)
    return prompt
