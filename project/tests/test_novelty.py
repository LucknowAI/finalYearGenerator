"""Novelty check: source parsers, search, normalizer and endpoint. No network: requests.get is monkeypatched."""
import json
from pathlib import Path

import pytest
import requests

import novelty_builder as nb
import scripts.gemini_agent as agent
from tests.test_api import FakeModel, client, make_model

FIX = Path(__file__).parent / "fixtures"
SS = json.loads((FIX / "semantic_scholar.json").read_text(encoding="utf-8"))
ARXIV = (FIX / "arxiv.xml").read_text(encoding="utf-8")
GH = json.loads((FIX / "github.json").read_text(encoding="utf-8"))


class Resp:
    def __init__(self, status=200, body=None, text=""):
        self.status_code, self._body, self.text = status, body, text

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))


def fake_get(fail=()):
    calls = []

    def get(url, headers=None, timeout=None):
        calls.append({"url": url, "headers": headers, "timeout": timeout})
        if "semanticscholar" in url:
            if "semantic_scholar" in fail:
                return Resp(429)
            return Resp(body=SS)
        if "arxiv" in url:
            if "arxiv" in fail:
                raise requests.Timeout()
            return Resp(text=ARXIV)
        return Resp(body=GH)

    get.calls = calls
    return get


@pytest.fixture(autouse=True)
def clear_cache():
    nb.CACHE.clear()


def test_parsers():
    ss = nb.parse_semantic_scholar(SS)
    assert ss[0]["snippet"] == "We train a CNN on PlantVillage images."
    assert ss[0]["citations"] == 812 and ss[0]["venue"] == "IEEE Access"
    assert ss[1]["url"] is None  # foreign domain
    ax = nb.parse_arxiv(ARXIV)
    assert ax[0]["title"] == "Using Deep Learning for Image-Based Plant Disease Detection"
    assert ax[0]["url"] == "https://arxiv.org/abs/1604.03169v1" and ax[0]["year"] == 2016
    gh = nb.parse_github(GH)
    assert gh[0]["stars"] == 1200 and gh[0]["kind"] == "repo"
    assert nb.safe_url("javascript:alert(1)", "github") is None
    assert nb.safe_url("https://github.com.evil.io/x", "github") is None


def test_search_dedupes_drops_foreign_urls_and_sends_only_queries(monkeypatch):
    get = fake_get()
    monkeypatch.setattr(nb.requests, "get", get)
    items, unavailable = nb.search_sources(["plant disease cnn"])
    titles = [i["title"].lower() for i in items]
    assert unavailable == []
    assert titles.count("plant disease detection using deep cnn") == 1
    assert "leaf phishing" not in titles
    assert {i["id"] for i in items} == {"S1", "A1", "G1"}
    assert all(c["headers"] == {"User-Agent": "fyp-generator/1.0"} and c["timeout"] == 8 for c in get.calls)


def test_failed_sources_are_listed(monkeypatch):
    monkeypatch.setattr(nb.requests, "get", fake_get(fail=("semantic_scholar", "arxiv")))
    items, unavailable = nb.search_sources(["q"])
    assert sorted(unavailable) == ["arxiv", "semantic_scholar"]
    assert [i["id"] for i in items] == ["G1"]


def test_cache_hit(monkeypatch):
    get = fake_get()
    monkeypatch.setattr(nb.requests, "get", get)
    nb.search_sources(["same query"])
    n = len(get.calls)
    nb.search_sources(["Same Query"])
    assert len(get.calls) == n


def test_analysis_normalizer():
    out = nb.normalize_analysis({
        "novelty_score": 9, "verdict": "Common idea, see https://x.y",
        "closest": [{"ref": "S1", "overlap": "same"}, {"ref": "Z9", "overlap": "invented"}],
        "differentiators": ["Add Hindi voice"] * 8,
        "literature_table": [{"ref": "A1", "approach": "CNN", "gap": "no mobile"}],
    }, {"S1", "A1"})
    assert out["novelty_score"] == 5
    assert "http" not in out["verdict"]
    assert [c["ref"] for c in out["closest"]] == ["S1"]
    assert len(out["differentiators"]) == 5
    with pytest.raises(nb.NoveltyParseError):
        nb.normalize_analysis({"verdict": "x"}, {"S1"})


REQ = {"api_key": "k", "idea_title": "Crop disease detection", "idea_markdown": "CNN on PlantVillage",
       "full_name": "Asha", "university": "IIT X"}
QUERIES = json.dumps({"queries": ["plant disease cnn", "\"leaf\" https://x.y detection"]})
ANALYSIS = json.dumps({"novelty_score": 2, "verdict": "Very common.", "closest": [{"ref": "S1", "overlap": "same"}],
                       "differentiators": ["Run offline on phone"], "literature_table": [{"ref": "G1", "approach": "dataset", "gap": "no app"}]})


def test_endpoint_full_flow(monkeypatch):
    assert client.post("/novelty-check", json={**REQ, "api_key": " "}).status_code == 400
    monkeypatch.setattr(nb.requests, "get", fake_get(fail=("arxiv",)))
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([QUERIES, ANALYSIS]))
    body = client.post("/novelty-check", json=REQ).json()
    assert body["queries"] == ["plant disease cnn", "leaf detection"]
    assert body["sources_unavailable"] == ["arxiv"]
    assert body["analysis"]["novelty_score"] == 2
    for call in FakeModel.calls:
        assert "Asha" not in call["prompt"] and "IIT X" not in call["prompt"]
    assert "[S1] Plant Disease Detection Using Deep CNN (2019, IEEE Access)" in FakeModel.calls[1]["prompt"]


def test_bad_analysis_twice_returns_sources(monkeypatch):
    monkeypatch.setattr(nb.requests, "get", fake_get())
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model([QUERIES, "nope", "still nope"]))
    resp = client.post("/novelty-check", json=REQ)
    body = resp.json()
    assert resp.status_code == 200 and body["analysis"] is None and len(body["sources"]) == 3 and body["message"]


def test_zero_sources_skips_second_call(monkeypatch):
    monkeypatch.setattr(nb.requests, "get", lambda *a, **k: Resp(429))
    monkeypatch.setattr(agent, "UnifiedLLMModel", make_model(["bad", "bad again"]))
    body = client.post("/novelty-check", json=REQ).json()
    assert body["sources"] == [] and body["analysis"] is None and "does not prove" in body["message"]
    assert body["queries"] == ["Crop disease detection"]  # title fallback after two bad query answers
    assert len(FakeModel.calls) == 2
