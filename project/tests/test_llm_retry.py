"""The provider's temporary 503 "high demand" errors are retried, then reported clearly."""
from types import SimpleNamespace as NS

import litellm
import pytest

import main
import scripts.gemini_agent as agent


def overloaded():
    return litellm.ServiceUnavailableError("high demand", llm_provider="gemini", model="m")


def chunk(text):
    return NS(choices=[NS(delta=NS(content=text), message=NS(content=text))])


def stream(*items):
    for item in items:
        if isinstance(item, Exception):
            raise item
        yield chunk(item)


@pytest.fixture
def provider(monkeypatch):
    """Queue of provider results; records the waits instead of sleeping."""
    state = NS(results=[], waits=[])

    def fake_completion(**kwargs):
        result = state.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(agent, "completion", fake_completion)
    monkeypatch.setattr(agent.time, "sleep", state.waits.append)
    return state


def model():
    return agent.UnifiedLLMModel(model_name="m", api_key="k")


def test_overload_is_retried(provider):
    provider.results = [overloaded(), chunk("ok")]
    assert model().generate_content("hi").text == "ok"
    assert provider.waits == [2]


def test_stream_overload_before_first_text_is_retried(provider):
    provider.results = [stream(overloaded()), stream("a", "b")]
    assert list(model().generate_content_with_stream("hi")) == ["a", "b"]


def test_stream_is_not_restarted_after_text_was_sent(provider):
    provider.results = [stream("a", overloaded()), stream("a", "b")]
    chunks = model().generate_content_with_stream("hi")
    assert next(chunks) == "a"
    with pytest.raises(litellm.ServiceUnavailableError):
        next(chunks)
    assert provider.waits == []


def test_lasting_overload_gives_up_with_clear_message(provider):
    provider.results = [overloaded() for _ in range(3)]
    with pytest.raises(litellm.ServiceUnavailableError) as err:
        model().generate_content("hi")
    assert provider.waits == [2, 5]
    status, message = main.classify_llm_error(err.value)
    assert status == 503 and "overloaded" in message


def test_other_errors_are_not_retried(provider):
    provider.results = [ValueError("boom"), chunk("ok")]
    with pytest.raises(ValueError):
        model().generate_content("hi")
    assert provider.waits == []
