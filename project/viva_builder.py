"""Mock viva / project review: one examiner turn per request.

Each turn evaluates the student's latest answer (if any) and asks the next
question, or writes the final summary once every question has been asked.
Only project facts are sent - never the student's profile.
"""
import os
from typing import Any, Dict, List, Optional

from plan_builder import PlanParseError, _text, _text_list, extract_json
from prompt_builder import LANGUAGE_TEXT, PROMPT_DIR

VIVA_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "viva_prompt_v1.txt")

TOPICS = ("problem", "literature", "design", "implementation", "data", "evaluation",
          "testing", "limitations", "future_scope", "concepts")

REVIEWS = {
    "review1": ("Review 1 (idea)", "The problem, motivation, objectives, existing solutions / literature and novelty."),
    "review2": ("Review 2 (design)", "Architecture, components, data flow, dataset, tech choices and their alternatives."),
    "review3": ("Review 3 (implementation)", "Finished tasks, how things work, testing and challenges faced."),
    "final": ("final viva", "Everything: problem, design, implementation, results of finished work, limitations, "
                            "future scope and the core CS concepts behind the stack."),
}
STYLES = {
    "friendly": "Friendly and encouraging. Ask a follow-up only when an answer is clearly vague. Mark fairly.",
    "strict": "Strict. Ask more cross-questions and follow-ups, probe weak answers, and mark harder.",
}

EVAL_SHAPE = ('{ "score": 0-10, "good": ["what the answer got right"], "missing": ["what was missing or wrong"], '
              '"model_answer": "a strong answer for this project" }')
NEXT_SHAPE = '{ "question": "the next question", "topic": "one topic", "is_follow_up": false }'
SUMMARY_SHAPE = ('{ "strengths": ["..."], "weak_topics": ["..."], '
                 '"revise": [{ "point": "what to revise", "related_id": "an id from the list, or null" }] }')


class VivaParseError(PlanParseError):
    pass


def load_viva_template(path: str = VIVA_TEMPLATE_PATH) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def known_id_set(known_ids: List[str]) -> set:
    return {k.split(":", 1)[0].strip() for k in known_ids if k.strip()}


def _bullets(items: List[str]) -> str:
    return "\n".join(f"- {i}" for i in items) or "(none)"


def _history_block(history: List[Any]) -> str:
    lines = []
    for i, turn in enumerate(history, 1):
        lines.append(f"Q{i} [{turn.topic or 'concepts'}]: {turn.question}")
        lines.append(f"Student: {turn.answer.strip() or '(no answer)'}")
        if turn.score is not None:
            lines.append(f"Score given: {turn.score}/10")
    return "\n".join(lines) or "(no questions yet)"


def build_viva_prompt(data: Any, template: str) -> str:
    asked = len(data.history)
    total = data.total_questions
    review_name, focus = REVIEWS[data.review_type]
    if asked == 0:
        task = "This is the start. Set \"evaluation\" to null, ask the first question in \"next\", and set \"summary\" to null."
        eval_shape, next_shape, summary_shape = "null", NEXT_SHAPE, "null"
    elif asked >= total:
        task = ("Evaluate the student's LAST answer in \"evaluation\". All questions are asked: set \"next\" to null "
                "and write the final \"summary\" (top 3 things to revise, each linked to a related id when one fits).")
        eval_shape, next_shape, summary_shape = EVAL_SHAPE, "null", SUMMARY_SHAPE
    else:
        task = ("Evaluate the student's LAST answer in \"evaluation\", then ask the next question in \"next\". "
                "Set \"summary\" to null.")
        eval_shape, next_shape, summary_shape = EVAL_SHAPE, NEXT_SHAPE, "null"
    focus_topics = ""
    if data.focus_topics:
        focus_topics = "\n## Practise these weak topics first\n" + _bullets(data.focus_topics) + "\n"
    return (
        template.replace("<<REVIEW>>", review_name)
        .replace("<<FOCUS>>", focus)
        .replace("<<STYLE>>", STYLES[data.style])
        .replace("<<TITLE>>", data.project_title or "(untitled)")
        .replace("<<SUMMARY>>", data.project_summary or "(none)")
        .replace("<<STACK>>", data.tech_stack or "(not given)")
        .replace("<<ARCHITECTURE>>", data.architecture or "(not given)")
        .replace("<<DONE>>", _bullets(data.done_tasks))
        .replace("<<PENDING>>", _bullets(data.pending_tasks))
        .replace("<<KNOWN_IDS>>", _bullets(data.known_ids))
        .replace("<<FOCUS_TOPICS>>", focus_topics)
        .replace("<<HISTORY>>", _history_block(data.history))
        .replace("<<ASKED>>", str(asked))
        .replace("<<TOTAL>>", str(total))
        .replace("<<TASK>>", task)
        .replace("<<EVAL_SHAPE>>", eval_shape)
        .replace("<<NEXT_SHAPE>>", next_shape)
        .replace("<<SUMMARY_SHAPE>>", summary_shape)
        .replace("<<LANGUAGE>>", LANGUAGE_TEXT.get(data.language, LANGUAGE_TEXT["english"]))
    )


def _topic(value: Any) -> str:
    t = _text(value, 40).lower().replace(" ", "_")
    return t if t in TOPICS else "concepts"


def _score(value: Any) -> int:
    try:
        return max(0, min(10, int(round(float(value)))))
    except (TypeError, ValueError):
        return 0


def _evaluation(raw: Any) -> Dict[str, Any]:
    raw = raw if isinstance(raw, dict) else {}
    return {
        "score": _score(raw.get("score")),
        "good": _text_list(raw.get("good"), 5, 240),
        "missing": _text_list(raw.get("missing"), 5, 240),
        "model_answer": _text(raw.get("model_answer"), 1200),
    }


def _next(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    question = _text(raw.get("question"), 600)
    if not question:
        return None
    return {"question": question, "topic": _topic(raw.get("topic")), "is_follow_up": raw.get("is_follow_up") is True}


def _summary(raw: Any, known: set) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    revise = []
    for r in (raw.get("revise") or [])[:3]:
        if isinstance(r, dict) and _text(r.get("point"), 240):
            rid = r.get("related_id")
            revise.append({"point": _text(r.get("point"), 240), "related_id": rid if isinstance(rid, str) and rid in known else None})
    return {
        "strengths": _text_list(raw.get("strengths"), 5, 200),
        "weak_topics": _text_list(raw.get("weak_topics"), 5, 200),
        "revise": revise,
    }


def normalize_viva(raw: Dict[str, Any], asked: int, total: int, known: set) -> Dict[str, Any]:
    finished = asked >= total
    evaluation = _evaluation(raw.get("evaluation")) if asked > 0 else None
    if finished:
        summary = _summary(raw.get("summary"), known)
        if summary is None:
            raise VivaParseError("summary missing at the end of the viva")
        return {"evaluation": evaluation, "next": None, "summary": summary}
    nxt = _next(raw.get("next"))
    if nxt is None:
        raise VivaParseError("next question missing")
    return {"evaluation": evaluation, "next": nxt, "summary": None}


def parse_viva(text: str, asked: int, total: int, known: set) -> Dict[str, Any]:
    return normalize_viva(extract_json(text), asked, total, known)
