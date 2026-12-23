"""Career kit: resume bullets, a LinkedIn post and interview questions.

Only the project title and the tasks the student completed are sent - no
profile, and no planned work. The normalizer enforces the honesty rules the
prompt asks for: every bullet and question must point to a completed task, and
text with a number that is not in the facts (an invented metric) is dropped.
"""
import os
import re
from typing import Any, Dict, List, Set

from plan_builder import PlanParseError, _text, _text_list, extract_json
from prompt_builder import LANGUAGE_TEXT, PROMPT_DIR

CAREER_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "career_prompt_v1.txt")
MAX_BULLETS = 5
MIN_QUESTIONS = 25
ASK_QUESTIONS = 30  # spare ones, because the honesty rules below can drop some
MAX_QUESTIONS = 40
# Digits inside a term (F1, Conv2D, YOLOv8) are names, not claims.
CLAIMED_NUMBER = re.compile(r"(?<![^\W\d_])(?<!\d)\d+")


class CareerParseError(PlanParseError):
    pass


def load_career_template(path: str = CAREER_TEMPLATE_PATH) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def build_career_prompt(data: Any, template: str) -> str:
    return (
        template.replace("<<STATUS>>", "finished" if data.finished else "still in progress")
        .replace("<<LANGUAGE>>", LANGUAGE_TEXT.get(data.language, LANGUAGE_TEXT["english"]))
        .replace("<<ASK_QUESTIONS>>", str(ASK_QUESTIONS))
        .replace("<<TITLE>>", data.project_title or "(untitled)")
        .replace("<<COMPLETED>>", "\n".join(f"{i}. {t}" for i, t in enumerate(data.completed, 1)))
    )


def _numbers(pattern, text: str) -> Set[int]:
    return {int(n) for n in pattern.findall(re.sub(r"(?<=\d),(?=\d)", "", text))}


def _grounded(text: str, facts: str) -> bool:
    """True when every number claimed in text also appears in the facts."""
    return _numbers(CLAIMED_NUMBER, text) <= _numbers(re.compile(r"\d+"), facts)


def _task_numbers(value: Any, total: int) -> List[int]:
    numbers = []
    for v in value if isinstance(value, list) else []:
        try:
            n = int(v)
        except (TypeError, ValueError, OverflowError):
            continue
        if 1 <= n <= total and n not in numbers:
            numbers.append(n)
    return numbers


def _grounded_post(post: str, facts: str) -> str:
    """The post without the sentences that claim a number missing from the facts."""
    lines = [
        " ".join(s for s in re.split(r"(?<=[.!?])\s+", line) if _grounded(s, facts))
        for line in post.split("\n")
    ]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _items(raw: Dict[str, Any], key: str) -> List[Dict[str, Any]]:
    value = raw.get(key)
    return [v for v in value if isinstance(v, dict)] if isinstance(value, list) else []


def _facts_for(tasks: List[int], title: str, completed: List[str]) -> str:
    return "\n".join([title, *(completed[n - 1] for n in tasks)])


def _questions(raw: Dict[str, Any], title: str, completed: List[str]) -> List[Dict[str, Any]]:
    questions = []
    for q in _items(raw, "interview_questions"):
        text, tasks = _text(q.get("question"), 400), _task_numbers(q.get("tasks"), len(completed))
        facts = _facts_for(tasks, title, completed)
        if text and tasks and _grounded(text, facts):
            points = [p for p in _text_list(q.get("points"), 3, 240) if _grounded(p, facts)]
            questions.append({"question": text, "points": points, "tasks": tasks})
    return merge_questions([], questions)


def merge_questions(first: List[Dict[str, Any]], more: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Both lists in order, without repeated questions, up to MAX_QUESTIONS."""
    unique = {}
    for q in [*first, *more]:
        unique.setdefault(" ".join(q["question"].lower().split()).rstrip("?.!। "), q)
    return list(unique.values())[:MAX_QUESTIONS]


def build_more_questions_prompt(prompt: str, questions: List[Dict[str, Any]]) -> str:
    """The same request again, asking only for questions that are not written yet."""
    written = "\n".join(f"- {q['question']}" for q in questions)
    return (
        f"{prompt}\n\n## Already written\n{written}\n\n"
        f"Now write {ASK_QUESTIONS - len(questions)} more interview questions, all different from the ones already written. "
        'Return the same JSON shape with "resume_bullets" as [] and "linkedin_post" as "".'
    )


def parse_more_questions(text: str, title: str, completed: List[str]) -> List[Dict[str, Any]]:
    return _questions(extract_json(text), title, completed)


def normalize_career_kit(raw: Dict[str, Any], title: str, completed: List[str]) -> Dict[str, Any]:
    bullets = []
    for b in _items(raw, "resume_bullets"):
        text, tasks = _text(b.get("text"), 300), _task_numbers(b.get("tasks"), len(completed))
        if text and tasks and _grounded(text, _facts_for(tasks, title, completed)):
            bullets.append({"text": text, "tasks": tasks})

    questions = _questions(raw, title, completed)
    post = _grounded_post(_text(raw.get("linkedin_post"), 2000), "\n".join([title, *completed]))
    if not bullets or not post or not questions:
        raise CareerParseError("resume bullets, post or questions missing")
    return {"resume_bullets": bullets[:MAX_BULLETS], "linkedin_post": post, "interview_questions": questions}


def parse_career_kit(text: str, title: str, completed: List[str]) -> Dict[str, Any]:
    return normalize_career_kit(extract_json(text), title, completed)
