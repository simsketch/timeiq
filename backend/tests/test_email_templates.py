from types import SimpleNamespace as NS

from app.services import email as E
from app.services import email_templates as t


def test_layout_escapes_and_includes_header_chip():
    html = t.layout("welcome", "pre<b>header", t.h1("Hi <script>"), footer_note="a & b")
    assert "Welcome to TimeIQ" in html and "/apple-touch-icon.png" in html
    assert "pre&lt;b&gt;header" in html
    assert "Hi &lt;script&gt;" in html
    assert "a &amp; b" in html


def test_button_has_outlook_fallback_and_escaped_url():
    html = t.button("Go", 'https://x.test/?a=1&b="2"')
    assert "v:roundrect" in html
    assert 'href="https://x.test/?a=1&amp;b=&quot;2&quot;"' in html


def test_welcome_render_uses_first_name_and_checklist():
    html = E.render_welcome(NS(name="Sam Rivera", email="s@x.test", username="sam"))
    assert "Welcome, Sam." in html
    assert "/book/sam" in html
    assert html.count('border-radius:9px;background:') == 3  # three numbered steps


def test_host_notification_says_who_booked(monkeypatch):
    from types import SimpleNamespace as NS
    from app.services.email import render_booking_confirmation_host

    b = NS(visitor_name="Aghil", visitor_email="a@x.com", starts_at=None, ends_at=None, visitor_phone=None, visitor_company=None,
           visitor_url=None, visitor_notes=None, title="Teamadoo", price_cents=None, series_id=None)
    import app.services.email as E
    for fn, value in (("_when", "Mon"), ("_repeats", ""), ("_payment_copy", "")):
        monkeypatch.setattr(E, fn, lambda *a, v=value: v)
    host = NS(timezone="UTC")
    assert "You booked Teamadoo with Aghil." in render_booking_confirmation_host(b, NS(name="45m"), host, by_host=True)
    assert "Aghil booked Teamadoo." in render_booking_confirmation_host(b, NS(name="45m"), host)
