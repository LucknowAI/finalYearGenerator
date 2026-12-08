"""Builds the "learn + build" plan for a chosen project and cleans the
LLM's JSON answer so the frontend always receives a predictable shape.
"""
import json
import os
import re
from typing import Any, Dict, List, Optional

from prompt_builder import LANGUAGE_TEXT, build_profile, duration_weeks

PLAN_TEMPLATE_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "prompt", "plan_prompt_v1.txt"
)

MAX_IDEA_CHARS = 6000
MAX_TEXT = 600
STATUSES = ("have", "improve", "new")
RESOURCE_TYPES = ("docs", "video", "course", "practice")
TECH_STACK_KEYS = ("frontend", "backend", "ai_ml", "database", "tools")
URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)


class PlanParseError(ValueError):
    """The model's answer could not be turned into a plan."""


def load_plan_template(path: str = PLAN_TEMPLATE_PATH) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


def build_plan_prompt(data: Any, template: str) -> str:
    idea = (getattr(data, "idea_markdown", "") or "").strip()[:MAX_IDEA_CHARS]
    title = (getattr(data, "idea_title", "") or "").strip()
    if title and title not in idea:
        idea = f"Title: {title}\n\n{idea}"
    language = LANGUAGE_TEXT.get(getattr(data, "language", "english"), LANGUAGE_TEXT["english"])
    weeks = duration_weeks(data)
    return (
        template.replace("<<PROFILE>>", build_profile(data))
        .replace("<<IDEA>>", idea or "(no details given)")
        .replace("<<LANGUAGE>>", language)
        .replace("<<PHASES>>", phase_range(weeks))
        .replace("<<LEARNING_RULE>>", learning_rule(weeks))
        .replace("<<WEEKS>>", str(weeks))
    )


def phase_range(weeks: int) -> str:
    """How many roadmap phases suit the time available."""
    if weeks <= 4:
        return "2-3"
    if weeks <= 8:
        return "3-5"
    if weeks <= 16:
        return "5-7"
    return "6-8"


def learning_rule(weeks: int) -> str:
    if weeks <= 8:
        return ("time is short, so give at most 2 learning tasks per skill, each doable in a few hours, "
                "and only for skills the project cannot be built without.")
    return "the learning tasks together should take no more than the first 2-3 weeks."


# ---------------------------------------------------------------- parsing

def extract_json(text: str) -> Dict[str, Any]:
    """Find the JSON object in the model's answer (tolerates code fences
    or a sentence before/after it)."""
    if not text:
        raise PlanParseError("empty response")
    cleaned = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE).strip()
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        raise PlanParseError("no JSON object found")
    try:
        value = json.loads(cleaned[start:end + 1])
    except json.JSONDecodeError as exc:
        raise PlanParseError(f"invalid JSON: {exc.msg}") from exc
    if not isinstance(value, dict):
        raise PlanParseError("JSON is not an object")
    return value


def _text(value: Any, limit: int = MAX_TEXT) -> str:
    if value is None or isinstance(value, (dict, list)):
        return ""
    text = URL_RE.sub("", str(value)).strip()
    return text[:limit].rstrip()


def _text_list(value: Any, max_items: int, limit: int = 200) -> List[str]:
    if not isinstance(value, list):
        return []
    items = [_text(v, limit) for v in value]
    return [i for i in items if i][:max_items]


def _choice(value: Any, allowed, default: str) -> str:
    text = _text(value, 40).lower()
    return text if text in allowed else default


def _skill(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    name = _text(raw.get("skill"), 80)
    if not name:
        return None
    status = _choice(raw.get("status"), STATUSES, "new")
    tasks = []
    if status != "have":
        for t in (raw.get("learning_tasks") or [])[:5]:
            if not isinstance(t, dict):
                continue
            task = _text(t.get("task"), 240)
            if not task:
                continue
            tasks.append({
                "task": task,
                "resource_type": _choice(t.get("resource_type"), RESOURCE_TYPES, "docs"),
                "search_query": _text(t.get("search_query"), 120) or f"{name} tutorial",
            })
        if not tasks:
            # Every skill to learn must have at least one actionable step.
            tasks.append({
                "task": f"Work through a beginner tutorial on {name}",
                "resource_type": "docs",
                "search_query": f"{name} getting started tutorial",
            })
    return {"skill": name, "status": status, "why": _text(raw.get("why"), 240), "learning_tasks": tasks}


def _component(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    name = _text(raw.get("name"), 80)
    if not name:
        return None
    return {
        "name": name,
        "responsibility": _text(raw.get("responsibility"), 300),
        "tech": _text_list(raw.get("tech"), 6, 60),
    }


def _roadmap_task(raw: Any) -> Optional[Dict[str, Any]]:
    """A roadmap task with its brief. Plain strings (older answers) are accepted too."""
    if isinstance(raw, str):
        raw = {"task": raw}
    if not isinstance(raw, dict):
        return None
    text = _text(raw.get("task") or raw.get("text"), 240)
    if not text:
        return None
    return {
        "text": text,
        "how": _text_list(raw.get("how"), 5, 240),
        "changes": _text_list(raw.get("changes"), 3, 240),
        "done_when": _text(raw.get("done_when"), 240),
    }


def _phase(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    raw_tasks = raw.get("tasks") if isinstance(raw.get("tasks"), list) else []
    tasks = [t for t in (_roadmap_task(x) for x in raw_tasks[:8]) if t]
    title = _text(raw.get("title"), 100)
    if not tasks or not title:
        return None
    return {
        "weeks": _text(raw.get("weeks"), 20),
        "title": title,
        "goal": _text(raw.get("goal"), 300),
        "tasks": tasks,
        "deliverable": _text(raw.get("deliverable"), 200),
    }


def normalize_plan(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Keep only known fields, cap sizes, strip URLs. Raises PlanParseError
    if the essential parts (skills and roadmap) are missing."""
    skills = [s for s in (_skill(x) for x in (raw.get("skill_gap") or [])[:10]) if s]

    arch_raw = raw.get("architecture") if isinstance(raw.get("architecture"), dict) else {}
    stack_raw = arch_raw.get("tech_stack") if isinstance(arch_raw.get("tech_stack"), dict) else {}
    folder = arch_raw.get("folder_structure")
    architecture = {
        "overview": _text(arch_raw.get("overview"), 1000),
        "tech_stack": {k: _text_list(stack_raw.get(k), 8, 60) for k in TECH_STACK_KEYS},
        "components": [c for c in (_component(x) for x in (arch_raw.get("components") or [])[:10]) if c],
        "data_flow": _text_list(arch_raw.get("data_flow"), 10, 240),
        "folder_structure": (str(folder)[:2000] if isinstance(folder, str) else ""),
        "datasets": _text_list(arch_raw.get("datasets"), 5, 120),
    }

    roadmap = [p for p in (_phase(x) for x in (raw.get("roadmap") or [])[:14]) if p]

    if not skills or not roadmap:
        raise PlanParseError("plan is missing skills or roadmap")

    return {
        "summary": _text(raw.get("summary"), 800),
        "skill_gap": skills,
        "architecture": architecture,
        "roadmap": roadmap,
    }


def parse_plan(text: str) -> Dict[str, Any]:
    return normalize_plan(extract_json(text))
