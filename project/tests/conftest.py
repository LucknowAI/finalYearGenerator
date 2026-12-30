import pytest


@pytest.fixture(autouse=True)
def reset_fake_model_calls():
    """Every test starts with an empty FakeModel call log, whichever file it is in."""
    from tests.test_api import FakeModel

    FakeModel.calls = []
