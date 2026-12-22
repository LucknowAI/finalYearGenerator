"""Use-case diagram data (actors, use cases, links) for a project's report.

Only the plan's architecture is sent - no profile or student data. The
normalizer keeps ids well-formed and links consistent so the frontend can
draw it safely; the same rules are mirrored in projects.js for imports.
"""
import os
import re
from typing import Any, Dict

from plan_builder import PlanParseError, _text, extract_json
from prompt_builder import PROMPT_DIR

USECASE_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "usecase_prompt_v1.txt")
ACTOR_ID = re.compile(r"^a[0-9]{1,2}$")
USECASE_ID = re.compile(r"^u[0-9]{1,2}$")
MAX_ACTORS = 4
MAX_USE_CASES = 10


class UseCaseParseError(PlanParseError):
    pass


def load_usecase_template(path: str = USECASE_TEMPLATE_PATH) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def build_usecase_prompt(data: Any, template: str) -> str:
    return (
        template.replace("<<TITLE>>", data.idea_title or "(untitled)")
        .replace("<<OVERVIEW>>", data.overview or "(none)")
        .replace("<<COMPONENTS>>", "\n".join(f"- {c}" for c in data.components) or "(none)")
        .replace("<<DATA_FLOW>>", "\n".join(f"{i}. {s}" for i, s in enumerate(data.data_flow, 1)) or "(none)")
    )


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


def normalize_use_cases(raw: Dict[str, Any]) -> Dict[str, Any]:
    actors, seen_ids, seen_names = [], set(), set()
    for a in raw.get("actors") or []:
        if not isinstance(a, dict) or len(actors) >= MAX_ACTORS:
            continue
        aid, name = str(a.get("id", "")), _text(a.get("name"), 50)
        if not ACTOR_ID.match(aid) or not name or aid in seen_ids or _key(name) in seen_names:
            continue
        seen_ids.add(aid)
        seen_names.add(_key(name))
        actors.append({"id": aid, "name": name, "kind": "secondary" if a.get("kind") == "secondary" else "primary"})

    use_cases, seen_ids, seen_names = [], set(), set()
    for u in raw.get("use_cases") or []:
        if not isinstance(u, dict) or len(use_cases) >= MAX_USE_CASES:
            continue
        uid, name = str(u.get("id", "")), _text(u.get("name"), 50)
        if not USECASE_ID.match(uid) or not name or uid in seen_ids or _key(name) in seen_names:
            continue
        seen_ids.add(uid)
        seen_names.add(_key(name))
        use_cases.append({"id": uid, "name": name})

    if not actors or not use_cases:
        raise UseCaseParseError("no actors or no use cases")

    actor_ids = {a["id"] for a in actors}
    uc_ids = {u["id"] for u in use_cases}
    links, pairs = [], set()
    for link in raw.get("links") or []:
        if not isinstance(link, dict):
            continue
        pair = (link.get("actor"), link.get("use_case"))
        if pair[0] in actor_ids and pair[1] in uc_ids and pair not in pairs:
            pairs.add(pair)
            links.append({"actor": pair[0], "use_case": pair[1]})

    primary = next((a["id"] for a in actors if a["kind"] == "primary"), actors[0]["id"])
    linked = {link["use_case"] for link in links}
    for u in use_cases:
        if u["id"] not in linked:
            links.append({"actor": primary, "use_case": u["id"]})
    return {"actors": actors, "use_cases": use_cases, "links": links}


def parse_use_cases(text: str) -> Dict[str, Any]:
    return normalize_use_cases(extract_json(text))
