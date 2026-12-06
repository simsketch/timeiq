import uuid

import pytest
from fastapi import HTTPException

from app.config import settings
from app.routers.google_auth import make_state, read_state


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")


def test_round_trip_in_the_browser_that_started_it():
    uid = uuid.uuid4()
    assert read_state(make_state(uid, "n1"), "n1") == uid


def test_attacker_link_fails_in_victim_browser():
    # The attacker's own valid state, opened by a victim with no matching cookie.
    state = make_state(uuid.uuid4(), "attacker-nonce")
    with pytest.raises(HTTPException):
        read_state(state, None)
    with pytest.raises(HTTPException):
        read_state(state, "victim-nonce")


def test_tampered_user_id_rejected():
    state = make_state(uuid.uuid4(), "n1")
    forged = str(uuid.uuid4()) + state[36:]
    with pytest.raises(HTTPException):
        read_state(forged, "n1")


def test_bare_user_id_state_rejected():
    with pytest.raises(HTTPException):
        read_state(str(uuid.uuid4()), "n1")


def test_expired_state_rejected():
    state = make_state(uuid.uuid4(), "n1", now=1_000)
    with pytest.raises(HTTPException):
        read_state(state, "n1", now=1_000 + 601)


def test_connect_google_refuses_a_grant_without_calendar_access(monkeypatch):
    import asyncio

    import httpx
    import pytest

    from app.routers import google_auth

    class Client:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): pass
        async def post(self, *a, **k):
            return httpx.Response(200, json={"access_token": "x", "scope": "openid email"})

    monkeypatch.setattr(google_auth.httpx, "AsyncClient", Client)
    with pytest.raises(google_auth.CalendarAccessNotGranted):
        asyncio.run(google_auth.connect_google(None, None, "code"))
