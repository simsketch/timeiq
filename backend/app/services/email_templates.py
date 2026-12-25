"""Shared HTML email layout for TimeIQ.

Design notes (Block week, tokens from frontend/src/components/landing/bw/bw.css)
- Logo row on a light-grey ground, then one white 600px "block" card: rounded,
  hairline border, a thicker darker bottom edge instead of a drop shadow. The
  card opens with a label chip naming the email, then the body, then a quiet footer.
- Ink and greys everywhere; tangerine only for the one primary button and free time.
- Everything is inline-styled tables so Gmail, Outlook, and Apple Mail agree.
  Webfonts are named first but never loaded; the stacks fall back to system fonts.
- Buttons use the VML fallback so they are clickable in Outlook for Windows.
- Every builder escapes text it receives; pass already-safe HTML only through
  the *_html parameters.
"""
from __future__ import annotations

from dataclasses import dataclass
from html import escape as esc

from app.config import settings

INK = "#111318"
MUTED = "#6b7280"
ACCENT = INK  # links stay ink and underlined; tangerine is kept for the primary button
PAGE_BG = "#f4f5f7"
CARD_BORDER = "#e5e7eb"
EDGE = "#d9dce3"  # a block's darker bottom edge
PANEL_BG = "#ffffff"
FREE = "#f2690d"
FREE_EDGE = "#c8500a"
FREE_TINT = "#fef3ea"
FREE_TINT_EDGE = "#fad9c2"
FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"
HEAD = "'Bricolage Grotesque', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"

# Header chip per email. The old hero-*.png banners stay in frontend/public/email for mail already sent.
HEROES = {
    "confirmed": "Booking confirmed", "new-booking": "New booking", "cancelled": "Booking cancelled",
    "invoice": "Invoice enclosed", "welcome": "Welcome to TimeIQ", "reminder": "Meeting reminder",
    "overdue": "Invoice overdue", "find-time": "Find a time", "week": "Your week",
    "calendar": "Calendar needs attention", "schedule": "Schedule received", "account": "Your TimeIQ account",
    "cost": "Meeting cost report", "setup": "Finish setting up", "invoice-reminder": "Invoice reminder",
    "declined": "Invite declined",
    "proposed": "New time suggested",
}


@dataclass(frozen=True)
class Brand:
    """A white-label host's identity for mail their guests receive."""
    name: str
    logo_url: str | None = None  # http(s) only; mail clients block data: images


def h1(text: str) -> str:
    return (
        f'<h1 style="margin:0 0 12px;font-family:{HEAD};font-size:28px;line-height:32px;'
        f'font-weight:800;letter-spacing:-0.03em;color:{INK};">{esc(text)}</h1>'
    )


def p(text: str, muted: bool = False) -> str:
    color = MUTED if muted else INK
    return (
        f'<p style="margin:0 0 16px;font-family:{FONT};font-size:16px;line-height:25px;'
        f'color:{color};">{esc(text)}</p>'
    )


def p_html(html: str, muted: bool = False) -> str:
    color = MUTED if muted else INK
    return (
        f'<p style="margin:0 0 16px;font-family:{FONT};font-size:16px;line-height:25px;'
        f'color:{color};">{html}</p>'
    )


def big_number(text: str, caption: str) -> str:
    return (
        f'<div style="margin:4px 0 20px;">'
        f'<div style="font-family:{HEAD};font-size:44px;line-height:46px;font-weight:800;'
        f'letter-spacing:-0.04em;color:{INK};">{esc(text)}</div>'
        f'<div style="font-family:{HEAD};font-size:13px;line-height:18px;font-weight:600;color:{MUTED};'
        f'margin-top:4px;">{esc(caption)}</div>'
        f"</div>"
    )


def details(rows: list[tuple[str, str]], rows_html: bool = False) -> str:
    """Key/value panel. Values are escaped unless rows_html=True."""
    trs = []
    for label, value in rows:
        if not value:
            continue
        v = value if rows_html else esc(value)
        trs.append(
            f'<tr>'
            f'<td style="padding:10px 18px;font-family:{HEAD};font-size:13px;line-height:22px;font-weight:600;'
            f'color:{MUTED};vertical-align:top;width:110px;">{esc(label)}</td>'
            f'<td style="padding:10px 18px 10px 0;font-family:{FONT};font-size:15px;line-height:22px;'
            f'color:{INK};vertical-align:top;word-break:break-word;overflow-wrap:anywhere;">{v}</td>'
            f"</tr>"
        )
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" '
        f'style="margin:0 0 20px;background:{PANEL_BG};border:1px solid {CARD_BORDER};border-bottom:4px solid {EDGE};'
        f'border-radius:16px;border-collapse:separate;">'
        f'<tr><td style="padding:8px 0;">'
        f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">'
        + "".join(trs)
        + "</table></td></tr></table>"
    )


def button(label: str, url: str, secondary: bool = False) -> str:
    bg = "#ffffff" if secondary else FREE
    side = CARD_BORDER if secondary else FREE
    edge = EDGE if secondary else FREE_EDGE
    safe_url = esc(url, quote=True)
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" '
        f'style="display:inline-table;margin:0 8px 8px 0;">'
        f"<tr><td>"
        f"<!--[if mso]>"
        f'<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" '
        f'href="{safe_url}" style="height:48px;v-text-anchor:middle;width:240px;" arcsize="33%" '
        f'strokecolor="{edge}" fillcolor="{bg}"><w:anchorlock/><center style="color:{INK};font-family:Arial,sans-serif;'
        f'font-size:16px;font-weight:bold;">{esc(label)}</center></v:roundrect>'
        f"<![endif]-->"
        f"<!--[if !mso]><!-->"
        f'<a href="{safe_url}" style="display:inline-block;background:{bg};color:{INK};font-family:{HEAD};'
        f"font-size:16px;font-weight:700;line-height:20px;text-decoration:none;padding:13px 24px 12px;"
        f'border:1px solid {side};border-bottom:4px solid {edge};border-radius:16px;mso-hide:all;">{esc(label)}</a>'
        f"<!--<![endif]-->"
        f"</td></tr></table>"
    )


def buttons(*btns: str) -> str:
    return f'<div style="margin:4px 0 20px;">{"".join(btns)}</div>'


def checklist(items: list[tuple[str, str, str]]) -> str:
    """Numbered steps: (title, description, url)."""
    rows = []
    for i, (title, desc, url) in enumerate(items, 1):
        rows.append(
            f'<tr>'
            f'<td style="padding:14px 0 14px 18px;vertical-align:top;width:40px;">'
            f'<div style="width:28px;height:26px;border-radius:9px;background:{INK};border-bottom:2px solid #000000;color:#ffffff;'
            f'font-family:{HEAD};font-size:13px;font-weight:800;line-height:26px;text-align:center;">{i}</div>'
            f"</td>"
            f'<td style="padding:12px 18px 12px 12px;vertical-align:top;">'
            f'<a href="{esc(url, quote=True)}" style="font-family:{HEAD};font-size:16px;font-weight:700;'
            f'line-height:22px;color:{INK};text-decoration:none;">{esc(title)}</a>'
            f'<div style="font-family:{FONT};font-size:14px;line-height:21px;color:{MUTED};margin-top:2px;">{esc(desc)}</div>'
            f"</td></tr>"
        )
    return (
        f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" '
        f'style="margin:0 0 20px;background:{PANEL_BG};border:1px solid {CARD_BORDER};border-bottom:4px solid {EDGE};'
        f'border-radius:16px;border-collapse:separate;">' + "".join(rows) + "</table>"
    )


def signoff(name: str, role: str) -> str:
    return (
        f'<p style="margin:8px 0 0;font-family:{FONT};font-size:15px;line-height:23px;color:{INK};">'
        f"{esc(name)}<br><span style=\"color:{MUTED};font-size:13px;\">{esc(role)}</span></p>"
    )


def layout(hero: str, preheader: str, body_html: str, footer_note: str | None = None, brand: Brand | None = None) -> str:
    """Wrap body_html in the shared shell. `hero` is one of HEROES. A `brand`
    swaps the TimeIQ logo, chip, title and footer for the host's name or logo."""
    label = HEROES[hero]
    site = settings.FRONTEND_URL.rstrip("/")
    note = f'<div style="margin-top:8px;">{esc(footer_note)}</div>' if footer_note else ""
    title = esc(brand.name) if brand else "TimeIQ"
    if brand is None:
        mark = (
            f'<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
            f'<td style="vertical-align:middle;padding-right:10px;"><img src="{site}/apple-touch-icon.png" width="32" height="32" alt="" '
            f'style="display:block;width:32px;height:32px;border-radius:9px;"></td>'
            f'<td style="vertical-align:middle;font-family:{HEAD};font-size:21px;line-height:24px;font-weight:800;'
            f'letter-spacing:-0.03em;color:{INK};">TimeIQ</td></tr></table>'
        )
        chip = (
            f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;border-collapse:separate;">'
            f'<tr><td style="background:{PAGE_BG};border-bottom:3px solid {CARD_BORDER};border-radius:12px;padding:6px 12px 5px;'
            f'font-family:{HEAD};font-size:13px;line-height:18px;font-weight:700;color:{INK};">{esc(label)}</td></tr></table>'
        )
        footer = (
            f'<a href="{site}" style="color:{MUTED};text-decoration:none;font-weight:600;">TimeIQ</a>\n'
            f"      &nbsp;·&nbsp; Forward any schedule. Find a time with anyone.\n"
            f'      &nbsp;·&nbsp; <a href="{site}/privacy" style="color:{MUTED};">Privacy</a>'
        )
    else:
        mark = (
            f'<img src="{esc(brand.logo_url, quote=True)}" alt="{title}" style="display:block;max-height:64px;max-width:240px;height:auto;">'
            if brand.logo_url
            else f'<div style="font-family:{HEAD};font-size:24px;line-height:30px;font-weight:800;letter-spacing:-0.03em;color:{INK};">{title}</div>'
        )
        chip = ""
        footer = ""
    return f"""<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{title}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
  body {{ margin:0; padding:0; background:{PAGE_BG}; -webkit-font-smoothing:antialiased; }}
  img {{ border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }}
  a {{ color:{ACCENT}; }}
  @media (max-width: 640px) {{
    .card {{ width:100% !important; }}
    .pad {{ padding:26px 22px 22px !important; }}
  }}
</style>
</head>
<body style="margin:0;padding:0;background:{PAGE_BG};">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:{PAGE_BG};opacity:0;">{esc(preheader)}{"&nbsp;&zwnj;" * 40}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:{PAGE_BG};">
<tr><td align="center" style="padding:28px 12px 32px;">
  <table role="presentation" class="card" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;">
    <tr><td style="padding:0 4px 16px;">{mark}</td></tr>
    <tr><td class="pad" style="background:#ffffff;border:1px solid {CARD_BORDER};border-bottom:5px solid {EDGE};border-radius:24px;padding:32px 40px 26px;">
      {chip}{body_html}
    </td></tr>
    <tr><td style="padding:22px 12px 0;text-align:center;font-family:{FONT};font-size:12px;line-height:18px;color:{MUTED};">
      {footer}
      {note}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>"""
