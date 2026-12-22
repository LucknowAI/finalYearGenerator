"""Novelty check: real existing work from public search APIs, judged by the LLM.

Step 1: the LLM writes search queries. Step 2: Semantic Scholar, arXiv and
GitHub are searched in parallel (no keys, only the queries are sent).
Step 3: the LLM compares the idea with the fetched items, referring to them
only by id; anything else it mentions is dropped by the normalizer.
"""
import logging
import os
import re
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

import requests

from plan_builder import URL_RE, PlanParseError, _text, _text_list, extract_json
from prompt_builder import LANGUAGE_TEXT, PROMPT_DIR

logger = logging.getLogger("fyg.novelty")

QUERIES_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "novelty_queries_prompt_v1.txt")
NOVELTY_TEMPLATE_PATH = os.path.join(PROMPT_DIR, "novelty_prompt_v1.txt")
PROMPT_IDEA_CHARS = 3000
HEADERS = {"User-Agent": "fyp-generator/1.0"}
TIMEOUT = 8
MAX_SOURCES = 20
ATOM = "{http://www.w3.org/2005/Atom}"
NO_RESULTS = "No similar work found in the searched sources — this does not prove the idea is new."
ANALYSIS_FAILED = "The AI could not compare your idea with these results. The sources below are still real - try again for the analysis."

SOURCE_DOMAINS = {
    "semantic_scholar": ("semanticscholar.org",),
    "arxiv": ("arxiv.org",),
    "github": ("github.com",),
}


class NoveltyParseError(PlanParseError):
    pass


def load_template(path: str) -> str:
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


# ------------------------------------------------------------ step 1: queries

def build_queries_prompt(data: Any, template: str) -> str:
    return (
        template.replace("<<TITLE>>", data.idea_title or "(untitled)")
        .replace("<<IDEA>>", data.idea_markdown[:PROMPT_IDEA_CHARS])
    )


def parse_queries(text: str) -> List[str]:
    raw = extract_json(text)
    out = []
    for q in raw.get("queries") or []:
        q = re.sub(r"\s+", " ", re.sub(r"[\"'`]", "", URL_RE.sub("", str(q)))).strip()[:100]
        if q and q.lower() not in [x.lower() for x in out]:
            out.append(q)
    if not out:
        raise NoveltyParseError("no queries")
    return out[:3]


# ------------------------------------------------------------ step 2: sources

class TTLCache:
    """Small thread-safe in-memory cache, to go easy on the APIs' rate limits."""

    def __init__(self, ttl: float = 3600, max_entries: int = 200):
        self.ttl, self.max_entries = ttl, max_entries
        self._data: Dict[Tuple[str, str], Tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key):
        with self._lock:
            hit = self._data.get(key)
            if hit and time.monotonic() - hit[0] < self.ttl:
                return hit[1]
            self._data.pop(key, None)
            return None

    def set(self, key, value):
        with self._lock:
            if len(self._data) >= self.max_entries:
                del self._data[min(self._data, key=lambda k: self._data[k][0])]
            self._data[key] = (time.monotonic(), value)

    def clear(self):
        with self._lock:
            self._data.clear()


CACHE = TTLCache()


def _snippet(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()[:500]


def safe_url(url: Any, source: str) -> Optional[str]:
    """Only https:// links on the source's own domains."""
    if not isinstance(url, str):
        return None
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not any(host == d or host.endswith("." + d) for d in SOURCE_DOMAINS[source]):
        return None
    return url.strip()


def _year(value: Any) -> Optional[int]:
    try:
        y = int(str(value)[:4])
        return y if 1900 <= y <= 2100 else None
    except (TypeError, ValueError):
        return None


def parse_semantic_scholar(payload: Any) -> List[Dict[str, Any]]:
    out = []
    for p in (payload or {}).get("data") or []:
        if not isinstance(p, dict) or not p.get("title"):
            continue
        out.append({
            "kind": "paper", "title": _snippet(p["title"])[:300], "year": _year(p.get("year")),
            "url": safe_url(p.get("url"), "semantic_scholar"), "venue": _snippet(p.get("venue"))[:120] or None,
            "citations": p.get("citationCount") if isinstance(p.get("citationCount"), int) else None,
            "stars": None, "snippet": _snippet(p.get("abstract")),
        })
    return out


def parse_arxiv(xml_text: str) -> List[Dict[str, Any]]:
    root = ET.fromstring(xml_text)
    out = []
    for entry in root.findall(f"{ATOM}entry"):
        title = entry.findtext(f"{ATOM}title")
        if not title:
            continue
        url = (entry.findtext(f"{ATOM}id") or "").replace("http://", "https://", 1)
        out.append({
            "kind": "paper", "title": _snippet(title)[:300], "year": _year(entry.findtext(f"{ATOM}published")),
            "url": safe_url(url, "arxiv"), "venue": "arXiv", "citations": None, "stars": None,
            "snippet": _snippet(entry.findtext(f"{ATOM}summary")),
        })
    return out


def parse_github(payload: Any) -> List[Dict[str, Any]]:
    out = []
    for r in (payload or {}).get("items") or []:
        if not isinstance(r, dict) or not r.get("full_name"):
            continue
        out.append({
            "kind": "repo", "title": _snippet(r["full_name"])[:300], "year": _year(r.get("pushed_at")),
            "url": safe_url(r.get("html_url"), "github"), "venue": None, "citations": None,
            "stars": r.get("stargazers_count") if isinstance(r.get("stargazers_count"), int) else None,
            "snippet": _snippet(r.get("description")),
        })
    return out


def _get(url: str):
    res = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    res.raise_for_status()  # 429 and other errors -> the source counts as unavailable
    return res


SOURCES: Dict[str, Tuple[str, Callable[[str], List[Dict[str, Any]]]]] = {
    "semantic_scholar": ("S", lambda q: parse_semantic_scholar(_get(
        "https://api.semanticscholar.org/graph/v1/paper/search?query=" + quote(q)
        + "&limit=8&fields=title,year,abstract,url,venue,citationCount").json())),
    "arxiv": ("A", lambda q: parse_arxiv(_get(
        "https://export.arxiv.org/api/query?search_query=" + quote("all:" + q) + "&max_results=5").text)),
    "github": ("G", lambda q: parse_github(_get(
        "https://api.github.com/search/repositories?q=" + quote(q) + "&sort=stars&order=desc&per_page=5").json())),
}


def _search_source(name: str, queries: List[str]) -> Optional[List[Dict[str, Any]]]:
    """All results of one source for all queries, or None if the source failed."""
    _, fetch = SOURCES[name]
    results = []
    for q in queries:
        cached = CACHE.get((q.lower(), name))
        if cached is None:
            try:
                cached = fetch(q)
            except Exception as exc:  # timeout, 429, bad XML/JSON...
                logger.warning("novelty source %s failed: %s", name, type(exc).__name__)
                return None
            CACHE.set((q.lower(), name), cached)
        results.extend(cached)
    return results


def _norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def search_sources(queries: List[str]) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Fetched items with ids (S1, A1, G1...) and the names of sources that failed."""
    with ThreadPoolExecutor(max_workers=len(SOURCES)) as pool:
        futures = {name: pool.submit(_search_source, name, queries) for name in SOURCES}
        results = {name: f.result() for name, f in futures.items()}
    unavailable = [name for name, r in results.items() if r is None]
    items, seen = [], set()
    counters = {name: 0 for name in SOURCES}
    # interleave sources so one busy source cannot crowd out the others
    lists = {name: [i for i in (r or []) if i.get("url")] for name, r in results.items()}
    while len(items) < MAX_SOURCES and any(lists.values()):
        for name in SOURCES:
            if not lists[name] or len(items) >= MAX_SOURCES:
                continue
            item = lists[name].pop(0)
            key = _norm_title(item["title"])
            if not key or key in seen:
                continue
            seen.add(key)
            counters[name] += 1
            items.append({"id": f"{SOURCES[name][0]}{counters[name]}", **item})
    return items, unavailable


# ------------------------------------------------------------ step 3: analysis

def build_novelty_prompt(data: Any, sources: List[Dict[str, Any]], template: str) -> str:
    lines = []
    for s in sources:
        meta = ", ".join(str(x) for x in (s["year"], s["venue"]) if x)
        lines.append(f"[{s['id']}] {s['title']}" + (f" ({meta})" if meta else "") + f" — {s['snippet'] or '(no description)'}")
    return (
        template.replace("<<TITLE>>", data.idea_title or "(untitled)")
        .replace("<<IDEA>>", data.idea_markdown[:PROMPT_IDEA_CHARS])
        .replace("<<SOURCES>>", "\n".join(lines))
        .replace("<<LANGUAGE>>", LANGUAGE_TEXT.get(data.language, LANGUAGE_TEXT["english"]))
    )


def normalize_analysis(raw: Dict[str, Any], ids: set) -> Dict[str, Any]:
    try:
        score = max(1, min(5, int(round(float(raw.get("novelty_score"))))))
    except (TypeError, ValueError):
        raise NoveltyParseError("novelty_score missing")

    def rows(key, fields, limit):
        out, used = [], set()
        for r in raw.get(key) or []:
            if isinstance(r, dict) and r.get("ref") in ids and r["ref"] not in used:
                used.add(r["ref"])
                out.append({"ref": r["ref"], **{f: _text(r.get(f), 300) for f in fields}})
        return out[:limit]

    verdict = _text(raw.get("verdict"), 400)
    if not verdict:
        raise NoveltyParseError("verdict missing")
    return {
        "novelty_score": score,
        "verdict": verdict,
        "closest": rows("closest", ("overlap",), 5),
        "differentiators": _text_list(raw.get("differentiators"), 5, 300),
        "literature_table": rows("literature_table", ("approach", "gap"), 10),
    }


def parse_analysis(text: str, ids: set) -> Dict[str, Any]:
    return normalize_analysis(extract_json(text), ids)
