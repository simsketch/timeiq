import uuid

import pytest

from app.config import settings
from app.routers import leads


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setattr(settings, "CRON_SECRET", "test-secret")


M = leads.MeetingCostInputs(people=6, salary=85000, minutes=60, per_week=1, overhead=30)


def test_meeting_cost_matches_the_website_calculator():
    c = leads.meeting_cost(M)
    hourly = 85000 * 1.3 / 2080
    assert c["per_meeting"] == pytest.approx(hourly * 6)
    assert c["yearly"] == pytest.approx(hourly * 6 * 50)
    assert c["hours_year"] == pytest.approx(300)
    assert c["saved_at_30"] == pytest.approx(c["yearly"] / 2)


def test_unsubscribe_token_round_trips_and_rejects_tampering():
    lid = uuid.uuid4()
    tok = leads.unsubscribe_token(lid)
    assert leads.lead_id_from_token(tok) == lid
    assert leads.lead_id_from_token(tok[:-1] + ("0" if tok[-1] != "0" else "1")) is None
    assert leads.lead_id_from_token(f"{uuid.uuid4().hex}.{tok.split('.')[1]}") is None
    assert leads.lead_id_from_token("garbage") is None


def test_report_email_has_the_numbers_and_one_click_unsubscribe():
    lid = uuid.uuid4()
    e = leads.report_email("a@example.com", M, lid)
    assert e["to"] == ["a@example.com"]
    assert "$15,938" in e["subject"]
    assert leads.unsubscribe_token(lid) in e["headers"]["List-Unsubscribe"]
    assert e["headers"]["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
    assert "Unsubscribe" in e["html"]


def test_inputs_are_bounded():
    with pytest.raises(ValueError):
        leads.MeetingCostInputs(people=0, salary=1, minutes=30, per_week=1, overhead=0)
    with pytest.raises(ValueError):
        leads.LeadRequest(email="a@example.com", source="Bad Source!", meeting=M)


def test_report_tips_link_to_the_site():
    from app.routers import leads as L
    import uuid as _uuid
    m = L.MeetingCostInputs(people=6, minutes=60, per_week=1, salary=120000, overhead=30)
    html = L.report_email("x@example.com", m, _uuid.uuid4())["html"]
    assert "Default to 25 or 50 minutes" in html and 'href="Calendar apps' not in html
