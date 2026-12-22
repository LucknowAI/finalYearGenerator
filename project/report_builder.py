"""Optional AI polish for the weekly progress report.

Only tracker facts are sent: never names, roll numbers, college or guide
(the request model has no such fields, and extra JSON keys are ignored).
"""
import os
from typing import Any, List

from prompt_builder import LANGUAGE_TEXT, PROMPT_DIR

REPORT_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "report_prompt_v1.txt")


def load_report_template(path: str = REPORT_TEMPLATE_PATH) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def _bullets(items: List[str]) -> str:
    return "\n".join(f"- {i}" for i in items) or "(none)"


def build_report_prompt(data: Any, template: str) -> str:
    p = data.progress
    progress = (
        f"learning {p.learn_percent}%, build {p.build_percent}%, pushed to GitHub {p.pushed_percent}%"
        + (f", behind the plan by {p.behind_by} tasks" if p.behind_by and p.behind_by > 1 else "")
    )
    github = f"GitHub commits this period: {data.github_commits}" if data.github_commits is not None else ""
    return (
        template.replace("<<TITLE>>", data.project_title or "(untitled)")
        .replace("<<WEEK>>", str(data.week_number))
        .replace("<<TOTAL>>", str(data.total_weeks))
        .replace("<<PROGRESS>>", progress)
        .replace("<<GITHUB>>", github)
        .replace("<<COMPLETED>>", _bullets(data.completed))
        .replace("<<IN_PROGRESS>>", _bullets(data.in_progress))
        .replace("<<NEXT_WEEK>>", _bullets(data.next_week))
        .replace("<<OVERDUE>>", _bullets(data.overdue))
        .replace("<<BLOCKERS>>", data.blockers.strip() or "(none)")
        .replace("<<NOTES>>", data.notes.strip() or "(none)")
        .replace("<<LANGUAGE>>", LANGUAGE_TEXT.get(data.language, LANGUAGE_TEXT["english"]))
    )
