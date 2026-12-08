import re

import pytest

from app.config import settings
from tests.test_qa_db_races import env  # noqa: F401

local_db = pytest.mark.skipif(not re.search(r"@localhost:5432/timeiq_qa\w*$", settings.async_database_url), reason="needs a local timeiq_qa database")


@local_db
async def test_aliases_open_the_booking_page_and_are_unique_across_users(env):
    owner, other = env.users[0], env.users[1]
    result = await env.client.patch("/api/me", json={"username_aliases": ["Alias-One", "alias-one", " ", "alias_two"]})
    assert result.status_code == 200, result.text
    assert result.json()["username_aliases"] == ["alias-one", "alias_two"]
    for handle in ["alias-one", "ALIAS_TWO", owner.username]:
        page = await env.client.get(f"/api/public/{handle}")
        assert page.status_code == 200, page.text
        assert page.json()["username"] == owner.username
    assert (await env.client.patch("/api/me", json={"username_aliases": ["bad name"]})).status_code == 400

    env.as_user(other)
    assert (await env.client.patch("/api/me", json={"username": "alias-one"})).status_code == 409
    assert (await env.client.patch("/api/me", json={"username_aliases": ["alias_two"]})).status_code == 409
    assert (await env.client.patch("/api/me", json={"username_aliases": [owner.username]})).status_code == 409

    # Promoting an alias to the username drops it from the alias list.
    env.as_user(owner)
    result = await env.client.patch("/api/me", json={"username": "alias-one"})
    assert result.status_code == 200, result.text
    assert result.json()["username"] == "alias-one" and result.json()["username_aliases"] == ["alias_two"]
