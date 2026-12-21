"""Meta Marketing API helper for the TimeIQ founder campaign.

Reads from backend/.env.local (via app.config's dotenv loading):
    META_ACCESS_TOKEN   system-user token with ads_management, ads_read
    META_AD_ACCOUNT_ID  e.g. act_1234567890
    META_PAGE_ID        the Facebook Page the ads run from
    META_PIXEL_ID       the pixel used for Purchase optimisation

Commands (run from backend/ with .venv/bin/python):
    scripts/meta_ads.py bootstrap                   verify token, find/create the TimeIQ pixel, write ids to .env.local
    scripts/meta_ads.py check                       verify token, account, page, pixel
    scripts/meta_ads.py launch --budget 5 [--live]  create campaign + ad set + ads (PAUSED unless --live)
    scripts/meta_ads.py status                      list campaign/ad set/ad statuses
    scripts/meta_ads.py free                        add the free-to-start sign-up ad set + ads (PAUSED)
    scripts/meta_ads.py blockweek                   add the Block week ad set (P, Q, R) live and pause the older ad sets
    scripts/meta_ads.py blockweek-refresh --snapshot path   swap the live Block week ads onto rebuilt image + copy
    scripts/meta_ads.py report [--days 7]           per-ad spend, clicks, CTR, CPC, purchases, cost per purchase
    scripts/meta_ads.py pause <ad_id> | resume <ad_id>
    scripts/meta_ads.py add-ad --image path --name N --headline H --body B [--live]
    scripts/meta_ads.py retarget-signup --snapshot path [--refresh] [--apply]  preview or update the four active signup ads

Creative copy lives in CREATIVES below and mirrors docs/marketing/2026-09-facebook-founder-campaign.md.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app.config  # noqa: E402,F401  (loads .env.local files)

API = "https://graph.facebook.com/v21.0"
TOKEN = os.getenv("META_ACCESS_TOKEN", "")
ACCOUNT = os.getenv("META_AD_ACCOUNT_ID", "")
PAGE = os.getenv("META_PAGE_ID", "")
PIXEL = os.getenv("META_PIXEL_ID", "")

CAMPAIGN_NAME = "TimeIQ Founder 100"
CAMPAIGN_ID = "120251255611590756"
SIGNUP_ADSET_ID = "120251484826350756"
SIGNUP_ADS = {
    "120251484832510756": "K-free-meetings",
    "120251484832680756": "L-all-calendars-free",
    "120251484832940756": "M-cc-timeiq-free",
    "120251484833140756": "N-forward-schedule-free",
}
LANDING = "https://timeiq.app/sign-up?utm_source=facebook&utm_medium=paid&utm_campaign=founder100&utm_content={{ad.name}}"
CREATIVES_DIR = Path(__file__).resolve().parent.parent.parent / "docs/marketing/creatives"

CREATIVES = [
    {
        "name": "A-price-shock",
        "image": CREATIVES_DIR / "ad-A-price-shock-1080.png",
        "headline": "Scheduling, timesheets, and invoices. $19/year.",
        "body": (
            "Calendly for booking. Toggl for hours. FreshBooks for invoices. Or one calm app "
            "that does all three for $19 a year. The first 100 people lock that price in for life."
        ),
        "description": "Founding member price, locked forever. Cancel anytime.",
    },
    {
        "name": "B-timesheet",
        "image": CREATIVES_DIR / "ad-B-timesheet-1080.png",
        "headline": "From booked meeting to paid invoice.",
        "body": (
            "You did the work. Now you get to chase the booking, rebuild the timesheet from memory, "
            "and hand-write the invoice. TimeIQ does all three in one place. Log hours in a weekly grid, "
            "click once, and a PDF invoice lands in your client's inbox."
        ),
        "description": "$19/year for the first 100 founding members.",
    },
    {
        "name": "C-founder-spots",
        "image": CREATIVES_DIR / "ad-C-founder-spots-1080.png",
        "headline": "100 founder spots. $19 a year.",
        "body": (
            "We priced our scheduling + invoicing app at $19 a year for the first 100 people. "
            "That is less than two months of Calendly, for the whole year. Price locked for life."
        ),
        "description": "Booking pages, timesheets, PDF invoices.",
    },
    # AI-generated style (gpt-image-2), same three angles, for a creative-style A/B.
    {
        "name": "D-desk-ai",
        "image": CREATIVES_DIR / "ad-D-desk-1080.png",
        "headline": "Scheduling, timesheets, and invoices. $19/year.",
        "body": (
            "If you book calls, log hours, and send invoices, you are paying three apps. "
            "TimeIQ does all three for $19 a year. First 100 people lock it in for life."
        ),
        "description": "Founding member price, locked forever. Cancel anytime.",
    },
    {
        "name": "E-three-apps-ai",
        "image": CREATIVES_DIR / "ad-E-three-apps-1080.png",
        "headline": "One app. $19 a year.",
        "body": (
            "Calendly for booking. Toggl for hours. FreshBooks for invoices. Or one calm app "
            "that does all three for $19 a year."
        ),
        "description": "Scheduling, timesheets, invoices. Cancel anytime.",
    },
    {
        "name": "F-founder-ai",
        "image": CREATIVES_DIR / "ad-F-founder-1080.png",
        "headline": "100 founder spots. $19 a year.",
        "body": (
            "We priced our scheduling + invoicing app at $19 a year for the first 100 people. "
            "That is less than two months of Calendly, for the whole year. Price locked for life."
        ),
        "description": "Founder price locked for life.",
    },
    {
        "name": "G-all-calendars",
        "image": CREATIVES_DIR / "ad-G-all-calendars-1080.png",
        "headline": "All your calendars. One booking link.",
        "body": (
            "Personal on Google, work on Outlook, family on iCloud? TimeIQ reads every one of them "
            "and gives you a single booking link that only offers the times you are actually free. "
            "Add as many calendars as you like.\n\n"
            "The first 100 founders get it for $19 a year, locked in for life."
        ),
        "description": "Unlimited calendars. $19/year founder price.",
    },
    {
        "name": "H-no-upsells",
        "image": CREATIVES_DIR / "ad-H-no-upsells-1080.png",
        "headline": "Scheduling, minus the upsells.",
        "body": (
            "Every calendar you use, buffers between meetings, a daily booking cap, your own intake "
            "questions and reschedule links in every invite. All included, with timesheets and "
            "invoices for the hours you bill.\n\n"
            "$19 a year for the first 100 founders."
        ),
        "description": "Everything included. $19/year founder price.",
    },
    # Free-to-start set (2026-11-04). Accounts start free with 3 meetings, so these
    # run in their own ad set that optimises for sign-ups (CompleteRegistration).
    {
        "name": "K-free-meetings",
        "image": CREATIVES_DIR / "ad-K-free-meetings-1080.png",
        "headline": "Your first 3 meetings are on us.",
        "body": (
            "One booking link that checks every calendar you have, so people only ever pick a time "
            "you're actually free. Start free, no card. Your first 3 meetings cost nothing, "
            "and after that it's $19 a year."
        ),
        "description": "Free to start. No card needed.",
    },
    {
        "name": "L-all-calendars-free",
        "image": CREATIVES_DIR / "ad-G-all-calendars-free-1080.png",
        "headline": "All your calendars. One booking link.",
        "body": (
            "Personal on Google, work on Outlook, family on iCloud? TimeIQ reads every one of them "
            "and gives you a single booking link that only offers the times you are actually free.\n\n"
            "Free to start. Your first 3 meetings are on us."
        ),
        "description": "Free to start. No card needed.",
    },
    {
        "name": "M-cc-timeiq-free",
        "image": CREATIVES_DIR / "ad-I-cc-timeiq-free-1080.png",
        "headline": "Cc TimeIQ. It finds the time.",
        "body": (
            "Someone asks for a meeting by email? Add TimeIQ to the thread. It replies with times "
            "you're free, and when they pick one, the invite goes out to both of you. "
            "No more back-and-forth.\n\nFree to start. Your first 3 meetings are on us."
        ),
        "description": "Free to start. No card needed.",
    },
    {
        "name": "N-forward-schedule-free",
        "image": CREATIVES_DIR / "ad-J-forward-schedule-free-1080.png",
        "headline": "Forward any schedule. It's on your calendar.",
        "body": (
            "The soccer schedule PDF, a screenshot of the school calendar, the coach's email. "
            "Forward it to TimeIQ and every date lands on your calendar, ready to undo if "
            "anything's off.\n\nFree to start."
        ),
        "description": "Free to start. No card needed.",
    },
]

# Block week set (2026-12-18): the redesigned site. utm_content carries the ad name, which the
# homepage middleware maps to /lp/one-calendar or /lp/three-calendars (R has no variant: homepage).
BW_LANDING = "https://timeiq.app/?utm_source=facebook&utm_medium=paid&utm_campaign=blockweek&utm_content={{ad.name}}"
BW_ADSET_NAME = "Block week - connect"
BW_DESC = "3 meetings free. No credit card."
CREATIVES += [
    {
        "name": "P-one-calendar",
        "image": CREATIVES_DIR / "ad-P-one-calendar-1080.png",
        "headline": "Your booking link sees one calendar.",
        "body": (
            "On Google for work, Outlook for clients and iCloud for family? Most booking links only "
            "check one of them. TimeIQ checks all three before anyone books a time."
        ),
        "description": BW_DESC,
        "link": BW_LANDING,
    },
    {
        "name": "Q-three-calendars",
        "image": CREATIVES_DIR / "ad-Q-three-calendars-1080.png",
        "headline": "Three calendars. One link.",
        "body": (
            "Connect Google, Outlook and iCloud once. Your booking link only offers the times "
            "you're free on every one of them."
        ),
        "description": BW_DESC,
        "link": BW_LANDING,
    },
    {
        "name": "R-book-themselves",
        "image": CREATIVES_DIR / "ad-R-book-themselves-1080.png",
        "headline": "Meetings that book themselves.",
        "body": (
            "Share one link that only shows when you're truly free, or just tell TimeIQ who you "
            "need to meet and it sorts out the time."
        ),
        "description": BW_DESC,
        "link": BW_LANDING,
    },
]
BW_SET = ("P-one-calendar", "Q-three-calendars", "R-book-themselves")

# Block week video set (2026-12-20): clay clips. Each ad shows the square video in feeds and the vertical one in Stories and
# Reels. The names carry the landing variant through utm_content (V1 lands on /lp/three-calendars, the rest on the homepage).
BW_VIDEOS = [
    {"name": "V1-three-calendars", "headline": "Three calendars. One link.",
     "body": "Connect Google, Outlook and iCloud once. Your booking link only offers the times you're free on every one of them."},
    {"name": "V2-book-a-gap", "headline": "Share one link. They book a gap.",
     "body": "People pick a time you're truly free, and it lands on every calendar you have. No back and forth."},
    {"name": "V3-forward-schedule", "headline": "Forward the schedule. It fills your week.",
     "body": "Send TimeIQ the soccer PDF, a screenshot or an email. Every practice and game lands on your calendar."},
    {"name": "V4-evenings", "headline": "Your evenings stay yours.",
     "body": "Working hours and buffers keep meetings away from dinner, on every calendar at once."},
]

# The ads launch creates; the rest stay in CREATIVES for add-ad. $5/day carries three at most.
LAUNCH_SET = ("A-price-shock", "B-timesheet", "F-founder-ai")
FREE_SET = ("K-free-meetings", "L-all-calendars-free", "M-cc-timeiq-free", "N-forward-schedule-free")
FREE_ADSET_NAME = "Free to start - sign-ups"

TARGETING = {
    "geo_locations": {"countries": ["US", "CA", "GB"]},  # AU needs a verified advertiser and payer (Meta error 3858810)
    "age_min": 25,
    "age_max": 65,  # Advantage audience forbids a lower cap
    "flexible_spec": [
        {
            "interests": [
                {"id": "6003277229371", "name": "Freelancing"},
                {"id": "6003371567474", "name": "Small business"},
                {"id": "6003020834693", "name": "Entrepreneurship"},
            ]
        }
    ],
    # Meta requires an explicit choice; 1 lets it widen past age and interests when that converts better.
    "targeting_automation": {"advantage_audience": 1},
}


def die(msg: str) -> None:
    sys.exit(f"error: {msg}")


def call(method: str, path: str, **params):
    headers = {"Authorization": f"Bearer {TOKEN}"}
    if method == "GET":
        r = httpx.get(f"{API}/{path}", params=params, headers=headers, timeout=60)
    elif method == "DELETE":
        r = httpx.delete(f"{API}/{path}", params=params, headers=headers, timeout=60)
    else:
        files = params.pop("_files", None)
        r = httpx.post(f"{API}/{path}", data=params, files=files, headers=headers, timeout=120)
    try:
        body = r.json()
    except Exception:
        body = {"raw": r.text}
    if r.status_code >= 400 or "error" in body:
        die(f"{method} {path}: {json.dumps(body.get('error', body))[:500]}")
    return body


def require_env() -> None:
    missing = [n for n, v in (("META_ACCESS_TOKEN", TOKEN), ("META_AD_ACCOUNT_ID", ACCOUNT), ("META_PAGE_ID", PAGE), ("META_PIXEL_ID", PIXEL)) if not v]
    if missing:
        die("missing env: " + ", ".join(missing))


ENV_PATH = Path(__file__).resolve().parent.parent / ".env.local"


def upsert_env(values: dict[str, str]) -> None:
    lines = ENV_PATH.read_text().splitlines() if ENV_PATH.exists() else []
    keep = [l for l in lines if l.split("=", 1)[0].strip() not in values]
    if keep and keep[-1].strip():
        keep.append("")
    keep.append("# Meta ads (written by scripts/meta_ads.py bootstrap)")
    keep += [f"{k}={v}" for k, v in values.items()]
    ENV_PATH.write_text("\n".join(keep) + "\n")


def cmd_bootstrap(_: argparse.Namespace) -> None:
    """One command after the token exists: confirm assets, ensure a pixel, record ids."""
    missing = [n for n, v in (("META_ACCESS_TOKEN", TOKEN), ("META_PAGE_ID", PAGE)) if not v]
    if missing:
        die("missing env: " + ", ".join(missing))

    me = call("GET", "me", fields="id,name")
    print("token user :", me.get("name"), me.get("id"))

    accounts = call("GET", "me/adaccounts", fields="id,name,account_status,currency,funding_source_details").get("data", [])
    if not accounts:
        die("this token can see no ad accounts; assign one to the system user in Business Settings")
    account = next((a for a in accounts if "timeiq" in (a.get("name") or "").lower()), None)
    if account is None:
        if ACCOUNT:
            account = next((a for a in accounts if a["id"] == ACCOUNT), None)
        if account is None:
            print("ad accounts visible to this token:")
            for a in accounts:
                print("   ", a["id"], a.get("name"))
            die("no account named TimeIQ; set META_AD_ACCOUNT_ID to the one you want and rerun")
    acct_id = account["id"]
    funded = bool(account.get("funding_source_details"))
    print("ad account :", account.get("name"), acct_id, "| currency", account.get("currency"), "| payment method", "yes" if funded else "NO")

    page = call("GET", PAGE, fields="name")
    print("page       :", page.get("name"), PAGE)

    pixels = call("GET", f"{acct_id}/adspixels", fields="id,name").get("data", [])
    # Only reuse a TimeIQ pixel; the account also runs other products' pixels.
    pixel = next((px for px in pixels if "timeiq" in (px.get("name") or "").lower()), None)
    if pixel:
        print("pixel      : found", pixel.get("name"), pixel["id"])
    elif pixels:
        # Personal ad accounts get one pixel. Sharing it is safe while TimeIQ is the only site sending Purchase.
        pixel = pixels[0]
        print("pixel      : sharing", pixel.get("name"), pixel["id"])
    else:
        pixel = call("POST", f"{acct_id}/adspixels", name="TimeIQ")
        print("pixel      : created", pixel["id"])

    upsert_env({"META_AD_ACCOUNT_ID": acct_id, "META_PIXEL_ID": pixel["id"], "META_PAGE_ID": PAGE})
    print()
    print("Wrote META_AD_ACCOUNT_ID, META_PIXEL_ID, META_PAGE_ID to", ENV_PATH)
    print("Pixel id for the frontend:", pixel["id"])
    if not funded:
        print("NOTE: add a payment method to the ad account before launching.")


def cmd_check(_: argparse.Namespace) -> None:
    require_env()
    me = call("GET", "me", fields="id,name")
    acct = call("GET", ACCOUNT, fields="name,account_status,currency,amount_spent,funding_source_details")
    page = call("GET", PAGE, fields="name")
    pixel = call("GET", PIXEL, fields="name,last_fired_time")
    print("token user :", me.get("name"), me.get("id"))
    print("ad account :", acct.get("name"), "| status", acct.get("account_status"), "| currency", acct.get("currency"), "| funding", bool(acct.get("funding_source_details")))
    print("page       :", page.get("name"))
    print("pixel      :", pixel.get("name"), "| last fired", pixel.get("last_fired_time"))


def find_campaign() -> dict | None:
    res = call("GET", f"{ACCOUNT}/campaigns", fields="id,name,status,effective_status", limit=50)
    for c in res.get("data", []):
        if c["name"] == CAMPAIGN_NAME:
            return c
    return None


def upload_image(path: Path) -> str:
    with open(path, "rb") as f:
        res = call("POST", f"{ACCOUNT}/adimages", _files={"filename": (path.name, f, "image/png")})
    images = res["images"]
    return next(iter(images.values()))["hash"]


def create_creative(spec: dict) -> dict:
    image_hash = upload_image(spec["image"])
    link = spec.get("link", LANDING)
    return call(
        "POST",
        f"{ACCOUNT}/adcreatives",
        name=f"TimeIQ {spec['name']}",
        object_story_spec=json.dumps(
            {
                "page_id": PAGE,
                "link_data": {
                    "image_hash": image_hash,
                    "link": link,
                    "message": spec["body"],
                    "name": spec["headline"],
                    "description": spec["description"],
                    "call_to_action": {"type": "SIGN_UP", "value": {"link": link}},
                },
            }
        ),
        # No AI-rewritten copy or swapped CTA; visual touch-ups stay at Meta's defaults.
        degrees_of_freedom_spec=json.dumps({"creative_features_spec": {
            "text_optimizations": {"enroll_status": "OPT_OUT"},
            "enhance_cta": {"enroll_status": "OPT_OUT"},
        }}),
    )


def create_ad(adset_id: str, spec: dict, live: bool) -> str:
    creative = create_creative(spec)
    ad = call(
        "POST",
        f"{ACCOUNT}/ads",
        name=spec["name"],
        adset_id=adset_id,
        creative=json.dumps({"creative_id": creative["id"]}),
        status="ACTIVE" if live else "PAUSED",
    )
    return ad["id"]


def cmd_launch(args: argparse.Namespace) -> None:
    require_env()
    if find_campaign():
        die(f"campaign '{CAMPAIGN_NAME}' already exists; use status/report/add-ad")
    status = "ACTIVE" if args.live else "PAUSED"
    campaign = call(
        "POST",
        f"{ACCOUNT}/campaigns",
        name=CAMPAIGN_NAME,
        objective="OUTCOME_SALES",
        status=status,
        special_ad_categories=json.dumps([]),
        daily_budget=int(args.budget * 100),
        bid_strategy="LOWEST_COST_WITHOUT_CAP",
    )
    try:
        adset, specs, ads = _build(campaign, status, args.live)
    except SystemExit:
        call("DELETE", campaign["id"])  # leave nothing half-built behind
        raise
    print("campaign", campaign["id"], status)
    print("ad set  ", adset["id"])
    for spec, ad_id in zip(specs, ads):
        print("ad      ", ad_id, spec["name"])
    if not args.live:
        print("Everything is PAUSED. Review in Ads Manager, then run: scripts/meta_ads.py resume <campaign_id>")


def _build(campaign: dict, status: str, live: bool):
    adset = call(
        "POST",
        f"{ACCOUNT}/adsets",
        name="Founder 100 - broad freelancers",
        campaign_id=campaign["id"],
        status=status,
        billing_event="IMPRESSIONS",
        optimization_goal="OFFSITE_CONVERSIONS",
        promoted_object=json.dumps({"pixel_id": PIXEL, "custom_event_type": "PURCHASE"}),
        targeting=json.dumps(TARGETING),
    )
    specs = [c for c in CREATIVES if c["name"] in LAUNCH_SET]
    ads = [create_ad(adset["id"], spec, live) for spec in specs]
    return adset, specs, ads


def cmd_free(_: argparse.Namespace) -> None:
    """Add the free-to-start ad set and its ads to the campaign, all PAUSED."""
    require_env()
    c = find_campaign()
    if not c:
        die("no campaign yet; run launch first")
    existing = call("GET", f"{c['id']}/adsets", fields="id,name").get("data", [])
    adset = next((a for a in existing if a["name"] == FREE_ADSET_NAME), None)
    if adset:
        names = {a["name"] for a in call("GET", f"{adset['id']}/ads", fields="name").get("data", [])}
        for spec in (s for s in CREATIVES if s["name"] in FREE_SET and s["name"] not in names):
            print("ad      ", create_ad(adset["id"], spec, False), spec["name"])
        return
    adset = call(
        "POST",
        f"{ACCOUNT}/adsets",
        name=FREE_ADSET_NAME,
        campaign_id=c["id"],
        status="PAUSED",
        billing_event="IMPRESSIONS",
        optimization_goal="OFFSITE_CONVERSIONS",
        promoted_object=json.dumps({"pixel_id": PIXEL, "custom_event_type": "COMPLETE_REGISTRATION"}),
        targeting=json.dumps(TARGETING),
    )
    print("ad set  ", adset["id"], FREE_ADSET_NAME, "PAUSED")
    for spec in (s for s in CREATIVES if s["name"] in FREE_SET):
        print("ad      ", create_ad(adset["id"], spec, False), spec["name"])
    print("Everything is PAUSED. To switch over: resume the new ad set and pause the old one.")


def cmd_blockweek(_: argparse.Namespace) -> None:
    """Add the Block week ad set with its ads live, then pause every other ad set so the campaign budget moves over."""
    require_env()
    c = find_campaign()
    if not c:
        die("no campaign yet; run launch first")
    existing = call("GET", f"{c['id']}/adsets", fields="id,name,status").get("data", [])
    if any(a["name"] == BW_ADSET_NAME for a in existing):
        die(f"'{BW_ADSET_NAME}' already exists; use status/pause/resume")
    adset = call(
        "POST",
        f"{ACCOUNT}/adsets",
        name=BW_ADSET_NAME,
        campaign_id=c["id"],
        status="PAUSED",  # switched on only once every ad is in
        billing_event="IMPRESSIONS",
        optimization_goal="OFFSITE_CONVERSIONS",
        promoted_object=json.dumps({"pixel_id": PIXEL, "custom_event_type": "COMPLETE_REGISTRATION"}),
        targeting=json.dumps(TARGETING),
    )
    print("ad set  ", adset["id"], BW_ADSET_NAME)
    for spec in (s for s in CREATIVES if s["name"] in BW_SET):
        print("ad      ", create_ad(adset["id"], spec, True), spec["name"])
    call("POST", adset["id"], status="ACTIVE")
    for a in existing:
        if a["status"] == "ACTIVE":
            call("POST", a["id"], status="PAUSED")
            print("paused  ", a["id"], a["name"])
    print("live    ", adset["id"])


def cmd_blockweek_refresh(args: argparse.Namespace) -> None:
    """Swap the live Block week ads onto creatives rebuilt from CREATIVES (new image and copy), keeping each ad,
    its status and the ad set as they are. Writes a rollback snapshot first."""
    require_env()
    c = find_campaign()
    adsets = [a for a in call("GET", f"{c['id']}/adsets", fields="id,name,status,daily_budget,targeting").get("data", []) if a["name"] == BW_ADSET_NAME]
    if len(adsets) != 1:
        die(f"expected one '{BW_ADSET_NAME}' ad set; nothing changed")
    adset = adsets[0]
    ads = {a["name"]: a for a in call("GET", f"{adset['id']}/ads", fields="id,name,status,creative{id}").get("data", [])}
    if set(ads) != set(BW_SET):
        die(f"ad set holds {sorted(ads)}, expected {sorted(BW_SET)}; nothing changed")
    with Path(args.snapshot).open("x") as f:  # never overwrite a rollback snapshot
        json.dump({"campaign": c, "adset": adset, "ads": ads}, f, indent=2)
    print("Snapshot:", args.snapshot)
    for spec in (s for s in CREATIVES if s["name"] in BW_SET):
        ad = ads[spec["name"]]
        created = create_creative(spec)
        call("POST", ad["id"], creative=json.dumps({"creative_id": created["id"]}))
        after = call("GET", ad["id"], fields="status,creative{id}")
        if after["creative"]["id"] != created["id"] or after["status"] != ad["status"]:
            die(f"verification mismatch for {ad['id']}; restore creative {ad['creative']['id']} from the snapshot")
        print("swapped ", ad["id"], spec["name"], ad["creative"]["id"], "->", created["id"])
    final = call("GET", adset["id"], fields="id,name,status,daily_budget,targeting")
    if final != adset:
        die("ad set changed during the swap; review the snapshot")
    print("Verified: ad set status, budget and targeting unchanged.")


def upload_video(path: Path) -> str:
    with open(path, "rb") as f:
        vid = call("POST", f"{ACCOUNT}/advideos", _files={"source": (path.name, f, "video/mp4")}, name=path.stem)["id"]
    for _ in range(60):  # Meta processes uploads before a creative can use them
        status = call("GET", vid, fields="status")["status"]["video_status"]
        if status == "ready":
            return vid
        if status == "error":
            die(f"video {path.name} failed processing")
        time.sleep(5)
    die(f"video {path.name} still processing after 5 minutes")


def video_creative(spec: dict, instagram_user_id: str) -> dict:
    stem = CREATIVES_DIR / f"ad-{spec['name']}"
    square, story = upload_video(Path(f"{stem}-1080.mp4")), upload_video(Path(f"{stem}-1080x1920.mp4"))
    thumbs = {k: upload_image(Path(f"{stem}-{k}.png")) for k in ("1080", "1080x1920")}
    feeds = {"publisher_platforms": ["facebook", "instagram"], "facebook_positions": ["feed", "video_feeds", "marketplace", "search"],
             "instagram_positions": ["stream", "explore", "explore_home"]}
    vertical = {"publisher_platforms": ["facebook", "instagram"], "facebook_positions": ["story", "facebook_reels"],
                "instagram_positions": ["story", "reels"]}
    return call(
        "POST",
        f"{ACCOUNT}/adcreatives",
        name=f"TimeIQ {spec['name']}",
        object_story_spec=json.dumps({"page_id": PAGE, "instagram_user_id": instagram_user_id}),
        asset_feed_spec=json.dumps({
            "videos": [{"video_id": square, "thumbnail_hash": thumbs["1080"], "adlabels": [{"name": "square"}]},
                       {"video_id": story, "thumbnail_hash": thumbs["1080x1920"], "adlabels": [{"name": "vertical"}]}],
            "titles": [{"text": spec["headline"]}],
            "bodies": [{"text": spec["body"]}],
            "descriptions": [{"text": BW_DESC}],
            "link_urls": [{"website_url": BW_LANDING}],
            "call_to_action_types": ["SIGN_UP"],
            "ad_formats": ["SINGLE_VIDEO"],
            "optimization_type": "PLACEMENT",
            "asset_customization_rules": [
                {"customization_spec": feeds, "video_label": {"name": "square"}, "priority": 1},
                {"customization_spec": vertical, "video_label": {"name": "vertical"}, "priority": 2},
            ],
        }),
        degrees_of_freedom_spec=json.dumps({"creative_features_spec": {
            "text_optimizations": {"enroll_status": "OPT_OUT"},
            "enhance_cta": {"enroll_status": "OPT_OUT"},
        }}),
    )


def cmd_blockweek_video(args: argparse.Namespace) -> None:
    """Add the four clay video ads, live, to the Block week ad set. Writes a rollback snapshot first and leaves the ad set
    (budget, targeting, status) and its existing ads as they are."""
    require_env()
    c = find_campaign()
    adsets = [a for a in call("GET", f"{c['id']}/adsets", fields="id,name,status,daily_budget,targeting").get("data", []) if a["name"] == BW_ADSET_NAME]
    if len(adsets) != 1:
        die(f"expected one '{BW_ADSET_NAME}' ad set; nothing changed")
    adset = adsets[0]
    ads = {a["name"]: a for a in call("GET", f"{adset['id']}/ads", fields="id,name,status,creative{id}").get("data", [])}
    todo = [v for v in BW_VIDEOS if v["name"] not in ads]
    # Asset-feed creatives need the Instagram identity spelled out; reuse the one Meta gave the live image ads.
    ig = call("GET", ads[BW_SET[0]]["creative"]["id"], fields="instagram_user_id").get("instagram_user_id") or die("no Instagram identity on the image ads")
    with Path(args.snapshot).open("x") as f:  # never overwrite a rollback snapshot
        json.dump({"campaign": c, "adset": adset, "ads": ads}, f, indent=2)
    print("Snapshot:", args.snapshot)
    for spec in todo:
        creative = video_creative(spec, ig)
        ad = call("POST", f"{ACCOUNT}/ads", name=spec["name"], adset_id=adset["id"],
                  creative=json.dumps({"creative_id": creative["id"]}), status="ACTIVE")
        print("ad      ", ad["id"], spec["name"], flush=True)
    final = call("GET", adset["id"], fields="id,name,status,daily_budget,targeting")
    after = {a["name"]: a for a in call("GET", f"{adset['id']}/ads", fields="id,name,status,creative{id}").get("data", [])}
    if final != adset or any(after.get(n) != a for n, a in ads.items()):
        die("ad set or an existing ad changed; review the snapshot")
    print("Verified: ad set budget, targeting and status, and the existing ads, unchanged.")


def cmd_status(_: argparse.Namespace) -> None:
    require_env()
    c = find_campaign()
    if not c:
        print("no campaign yet"); return
    print("campaign", c["id"], c["effective_status"])
    for a in call("GET", f"{c['id']}/adsets", fields="id,name,effective_status,daily_budget").get("data", []):
        print("  adset", a["id"], a["name"], a["effective_status"])
    for a in call("GET", f"{c['id']}/ads", fields="id,name,effective_status").get("data", []):
        print("  ad   ", a["id"], a["name"], a["effective_status"])


def cmd_report(args: argparse.Namespace) -> None:
    require_env()
    c = find_campaign()
    if not c:
        die("no campaign yet")
    res = call(
        "GET",
        f"{c['id']}/insights",
        level="ad",
        date_preset=f"last_{args.days}d" if args.days in (7, 14, 28, 30) else "maximum",
        fields="ad_name,spend,impressions,clicks,ctr,cpc,actions,cost_per_action_type",
    )
    print(f"{'ad':<18}{'spend':>8}{'impr':>8}{'clicks':>8}{'ctr%':>7}{'cpc':>7}{'buys':>6}{'cpa':>8}")
    for row in res.get("data", []):
        buys = next((int(float(a["value"])) for a in row.get("actions", []) if a["action_type"] == "purchase"), 0)
        cpa = next((float(a["value"]) for a in row.get("cost_per_action_type", []) if a["action_type"] == "purchase"), 0.0)
        print(f"{row['ad_name']:<18}{float(row['spend']):>8.2f}{int(row['impressions']):>8}{int(row['clicks']):>8}{float(row.get('ctr', 0)):>7.2f}{float(row.get('cpc', 0)):>7.2f}{buys:>6}{cpa:>8.2f}")


def cmd_toggle(args: argparse.Namespace, status: str) -> None:
    require_env()
    call("POST", args.id, status=status)
    print(args.id, "->", status)


def cmd_add_ad(args: argparse.Namespace) -> None:
    require_env()
    c = find_campaign()
    if not c:
        die("no campaign yet; run launch first")
    adset = call("GET", f"{c['id']}/adsets", fields="id").get("data", [])[0]
    spec = {"name": args.name, "image": Path(args.image), "headline": args.headline, "body": args.body, "description": args.description}
    print("ad", create_ad(adset["id"], spec, args.live), args.name)


def signup_creative(creative: dict, path: str = "/sign-up", image_hash: str | None = None) -> dict:
    """Copy the current link creative, changing only its two destination paths (and, if given, its image)."""
    if creative.get("asset_feed_spec"):
        die("dynamic creatives need a separate review; nothing changed")
    payload = {key: deepcopy(creative[key]) for key in (
        "object_story_spec", "degrees_of_freedom_spec", "url_tags"
    ) if creative.get(key) is not None}
    story = payload.get("object_story_spec", {})
    link = story.get("link_data", {})
    cta = link.get("call_to_action", {})
    if story.get("page_id") != PAGE or cta.get("type") != "SIGN_UP":
        die("unexpected page or call to action; nothing changed")
    for container, key in ((link, "link"), (cta.get("value", {}), "link")):
        parts = urlsplit(container.get(key, ""))
        if parts.scheme != "https" or parts.netloc != "timeiq.app" or parts.path not in ("", "/", "/sign-up"):
            die("unexpected ad destination; nothing changed")
        container[key] = urlunsplit(parts._replace(path=path))
    if image_hash:
        link.pop("picture", None)
        link["image_hash"] = image_hash
    payload["name"] = f"{creative.get('name', 'TimeIQ')[:90]} signup"
    return payload


def cmd_retarget_signup(args: argparse.Namespace) -> None:
    require_env()
    campaign = call("GET", CAMPAIGN_ID, fields="id,name,account_id,status,daily_budget")
    if campaign.get("name") != CAMPAIGN_NAME or campaign.get("account_id") != ACCOUNT.removeprefix("act_"):
        die("unexpected campaign or account; nothing changed")
    adset = call("GET", SIGNUP_ADSET_ID, fields="id,campaign_id,name,status,targeting,promoted_object,optimization_goal")
    if adset.get("campaign_id") != CAMPAIGN_ID or adset.get("status") != "ACTIVE":
        die("signup ad set changed; nothing changed")
    ads = []
    plans = []
    for ad_id, name in SIGNUP_ADS.items():
        ad = call("GET", ad_id, fields="id,name,campaign_id,adset_id,status,tracking_specs,creative{id,name,object_story_spec,asset_feed_spec,url_tags,degrees_of_freedom_spec}")
        if (ad.get("name") != name or ad.get("campaign_id") != CAMPAIGN_ID
                or ad.get("adset_id") != SIGNUP_ADSET_ID or ad.get("status") != "ACTIVE"):
            die(f"{ad_id} changed; nothing changed")
        # --refresh: the re-rendered image and the homepage, where sign-up now lives in the hero.
        payload = (signup_creative(ad["creative"], "/", upload_image(next(c["image"] for c in CREATIVES if c["name"] == name)))
                   if getattr(args, "refresh", False) else signup_creative(ad["creative"]))
        ads.append(ad)
        if payload["object_story_spec"] != ad["creative"]["object_story_spec"]:
            plans.append((ad, payload))
    # Explicit fields above contain no credentials. Never overwrite the rollback snapshot.
    with Path(args.snapshot).open("x") as snapshot:
        json.dump({"campaign": campaign, "adset": adset, "ads": ads}, snapshot, indent=2)
    print("Snapshot:", args.snapshot)
    for ad, payload in plans:
        print(ad["id"], ad["name"], "->", payload["object_story_spec"]["link_data"]["link"])
    if not args.apply:
        print(f"Preview only: {len(plans)} ads need updating. No Meta writes made.")
        return
    for ad, payload in plans:
        current = call("GET", ad["id"], fields="creative{id},status")
        if current["creative"]["id"] != ad["creative"]["id"] or current["status"] != ad["status"]:
            die(f"{ad['id']} changed during the update; stopped before replacing it")
        created = call("POST", f"{ACCOUNT}/adcreatives", **{
            key: json.dumps(value) if isinstance(value, dict) else value for key, value in payload.items()
        })
        print("Replacement creative:", ad["id"], ad["creative"]["id"], "->", created["id"], flush=True)
        call("POST", ad["id"], creative=json.dumps({"creative_id": created["id"]}))
        after = call("GET", ad["id"], fields="status,adset_id,tracking_specs,creative{id,object_story_spec}")
        if (after["creative"]["id"] != created["id"] or after["creative"]["object_story_spec"] != payload["object_story_spec"]
                or any(after.get(key) != ad.get(key) for key in ("status", "adset_id", "tracking_specs"))):
            die(f"verification mismatch for {ad['id']}; use the snapshot's original creative ID to restore it")
        print("Verified:", ad["id"], flush=True)
    final_campaign = call("GET", CAMPAIGN_ID, fields="id,name,account_id,status,daily_budget")
    final_adset = call("GET", SIGNUP_ADSET_ID, fields="id,campaign_id,name,status,targeting,promoted_object,optimization_goal")
    if final_campaign != campaign or final_adset != adset:
        die("campaign or ad set changed during the operation; review the snapshot")
    print("Verified: campaign budget/status and ad-set targeting, optimization, and status unchanged.")


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("bootstrap").set_defaults(fn=cmd_bootstrap)
    sub.add_parser("check").set_defaults(fn=cmd_check)
    p = sub.add_parser("launch"); p.add_argument("--budget", type=float, default=5.0); p.add_argument("--live", action="store_true"); p.set_defaults(fn=cmd_launch)
    sub.add_parser("status").set_defaults(fn=cmd_status)
    sub.add_parser("free").set_defaults(fn=cmd_free)
    sub.add_parser("blockweek").set_defaults(fn=cmd_blockweek)
    p = sub.add_parser("blockweek-video"); p.add_argument("--snapshot", required=True); p.set_defaults(fn=cmd_blockweek_video)
    p = sub.add_parser("blockweek-refresh"); p.add_argument("--snapshot", required=True); p.set_defaults(fn=cmd_blockweek_refresh)
    p = sub.add_parser("report"); p.add_argument("--days", type=int, default=7); p.set_defaults(fn=cmd_report)
    p = sub.add_parser("pause"); p.add_argument("id"); p.set_defaults(fn=lambda a: cmd_toggle(a, "PAUSED"))
    p = sub.add_parser("resume"); p.add_argument("id"); p.set_defaults(fn=lambda a: cmd_toggle(a, "ACTIVE"))
    p = sub.add_parser("add-ad")
    for f in ("image", "name", "headline", "body"): p.add_argument(f"--{f}", required=True)
    p.add_argument("--description", default="Free to start. No card needed."); p.add_argument("--live", action="store_true"); p.set_defaults(fn=cmd_add_ad)
    p = sub.add_parser("retarget-signup")
    p.add_argument("--snapshot", required=True)
    p.add_argument("--apply", action="store_true")
    p.add_argument("--refresh", action="store_true", help="also swap in the re-rendered image and land on the homepage")
    p.set_defaults(fn=cmd_retarget_signup)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
