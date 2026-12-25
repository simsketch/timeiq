from pathlib import Path

from app.services.email_templates import HEROES

EMAIL_ASSETS = Path(__file__).resolve().parents[2] / "frontend/public/email"
# Labels added after headers became text chips never had a banner image.
CHIP_ONLY = {"declined", "proposed", "cost", "setup", "invoice-reminder"}


def test_mail_already_sent_keeps_its_header_image():
    missing = [h for h in HEROES if h not in CHIP_ONLY and not (EMAIL_ASSETS / f"hero-{h}.png").exists()]
    assert missing == []
