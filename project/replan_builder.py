"""Re-plans the unfinished part of a roadmap when the student falls behind.

The frontend sends only project facts and unfinished tasks (no profile).
The model's JSON is normalized so every kept id is real and used once, and
every unfinished task is either kept or listed as dropped.
"""
import os
import re
from typing import Any, Dict, List

from plan_builder import PlanParseError, _phase, _text, extract_json
from prompt_builder import LANGUAGE_TEXT, PROMPT_DIR

REPLAN_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "replan_prompt_v1.txt")
IMPLICIT_DROP = "not included in the new plan"


def load_replan_template(path: str = REPLAN_TEMPLATE_PATH) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def _remaining_block(phases: List[Any]) -> str:
    lines = []
    for ph in phases:
        head = f"### {ph.title}" + (f" (weeks {ph.weeks})" if ph.weeks else "")
        lines.append(head + (f"\nGoal: {ph.goal}" if ph.goal else ""))
        for t in ph.tasks:
            lines.append(f"- [{t.id}] {t.text}")
            for c in t.changes:
                lines.append(f"  - possible change: {c}")
    return "\n".join(lines) or "(none)"


def build_replan_prompt(data: Any, template: str) -> str:
    weeks = data.duration_weeks
    current = min(max(data.current_week, 1), weeks)
    done = "\n".join(f"- {t}" for t in data.done_tasks) or "(nothing yet)"
    return (
        template.replace("<<TITLE>>", data.project_title or "(untitled)")
        .replace("<<SUMMARY>>", data.project_summary or "(none)")
        .replace("<<STACK>>", data.tech_stack or "(not given)")
        .replace("<<DONE>>", done)
        .replace("<<REMAINING>>", _remaining_block(data.remaining_phases))
        .replace("<<NOTE>>", data.student_note.strip() or "(none)")
        .replace("<<LANGUAGE>>", LANGUAGE_TEXT.get(data.language, LANGUAGE_TEXT["english"]))
        .replace("<<WEEKS_LEFT>>", str(weeks - current + 1))
        .replace("<<CURRENT_WEEK>>", str(current))
        .replace("<<WEEKS>>", str(weeks))
    )


def _clamp_weeks(text: str, lo: int, hi: int, prev_from: int) -> (str, int):
    nums = [int(n) for n in re.findall(r"\d+", text or "")]
    if not nums:
        return (f"{prev_from}" if prev_from == hi else f"{prev_from}-{hi}"), prev_from
    start = min(max(nums[0], lo, prev_from), hi)
    end = min(max(nums[-1], start), hi)
    return (str(start) if start == end else f"{start}-{end}"), start


def normalize_replan(raw: Dict[str, Any], remaining_ids: List[str], current_week: int, weeks: int) -> Dict[str, Any]:
    allowed = set(remaining_ids)
    used = set()
    phases = []
    prev_from = current_week
    for raw_phase in (raw.get("phases") or [])[:14]:
        phase = _phase(raw_phase)
        if not phase:
            continue
        raw_tasks = [t for t in raw_phase.get("tasks", []) if isinstance(t, (dict, str))][:8]
        # _phase drops empty tasks; pair keep_ids with the tasks it kept, by text
        keep_by_text = {}
        for t in raw_tasks:
            if isinstance(t, dict):
                keep_by_text.setdefault(_text(t.get("task") or t.get("text"), 240), t.get("keep_id"))
        for task in phase["tasks"]:
            keep = keep_by_text.get(task["text"])
            keep = keep if isinstance(keep, str) and keep in allowed and keep not in used else None
            if keep:
                used.add(keep)
            task["keep_id"] = keep
        phase["weeks"], prev_from = _clamp_weeks(phase["weeks"], current_week, weeks, prev_from)
        phases.append(phase)
    if not phases:
        raise PlanParseError("re-plan has no phases")

    dropped, seen = [], set()
    for d in raw.get("dropped") or []:
        if isinstance(d, dict) and d.get("id") in allowed and d["id"] not in used and d["id"] not in seen:
            seen.add(d["id"])
            dropped.append({"id": d["id"], "reason": _text(d.get("reason"), 240) or IMPLICIT_DROP})
    for rid in remaining_ids:
        if rid not in used and rid not in seen:
            seen.add(rid)
            dropped.append({"id": rid, "reason": IMPLICIT_DROP})

    return {"summary": _text(raw.get("summary"), 600), "phases": phases, "dropped": dropped}


def parse_replan(text: str, remaining_ids: List[str], current_week: int, weeks: int) -> Dict[str, Any]:
    return normalize_replan(extract_json(text), remaining_ids, current_week, weeks)
