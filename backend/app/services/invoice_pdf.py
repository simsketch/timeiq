from __future__ import annotations

from datetime import date
from datetime import timedelta
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from app.services.invoice_grouping import (
    group_time_lines,
    split_lines,
    totals,
    weekly_breakdown,
)
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

INK = colors.HexColor("#1f2937")
RULE = colors.HexColor("#e5e7eb")
STRIPE = colors.HexColor("#f9fafb")
MUTED = colors.HexColor("#555555")


def fmt_money(amount: Decimal, currency: str) -> str:
    return f"{currency} {Decimal(amount):,.2f}"


def fmt_date(d: date) -> str:
    return d.strftime("%b %d, %Y")


# Helvetica only covers WinAnsi (roughly Latin-1). Text it can't draw is set in
# one of ReportLab's built-in CID fonts instead. Those are referenced by name,
# not embedded, so nothing large ships in the serverless bundle; PDF viewers
# supply the glyphs from their standard Asian font sets. Besides CJK they also
# carry Greek and Cyrillic.
CJK_FONTS = {
    "ja": "HeiseiKakuGo-W5",
    "ko": "HYGothic-Medium",
    "zh": "STSong-Light",
}
_registered: set[str] = set()


def _font(name: str) -> str:
    if name not in _registered:
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.cidfonts import UnicodeCIDFont

        pdfmetrics.registerFont(UnicodeCIDFont(name))
        _registered.add(name)
    return name


def _latin(ch: str) -> bool:
    try:
        ch.encode("cp1252")
        return True
    except UnicodeEncodeError:
        return False


def _is_kana(ch: str) -> bool:
    o = ord(ch)
    return 0x3040 <= o <= 0x30FF or 0x31F0 <= o <= 0x31FF or 0xFF66 <= o <= 0xFF9F


def _is_hangul(ch: str) -> bool:
    o = ord(ch)
    return 0x1100 <= o <= 0x11FF or 0x3130 <= o <= 0x318F or 0xAC00 <= o <= 0xD7AF


def _language(text: str) -> str:
    if any(_is_hangul(c) for c in text):
        return "ko"
    if any(_is_kana(c) for c in text):
        return "ja"
    return "zh"


def _markup(text: str) -> str:
    """Escape ``text`` for a Paragraph, putting each run Helvetica can't draw
    in a CID font. Han characters follow the language the whole string looks
    like, so a Japanese name keeps Japanese glyph forms."""
    whole = _language(text)
    out: list[str] = []
    run: list[str] = []
    run_latin = True

    def flush() -> None:
        if not run:
            return
        chunk = escape("".join(run)).replace("\n", "<br/>")
        if run_latin:
            out.append(chunk)
        else:
            segment = "".join(run)
            lang = "ko" if any(map(_is_hangul, segment)) else "ja" if any(map(_is_kana, segment)) else whole
            out.append(f'<font name="{_font(CJK_FONTS[lang])}">{chunk}</font>')
        run.clear()

    for ch in text:
        latin = _latin(ch)
        if run and latin != run_latin:
            flush()
        run_latin = latin
        run.append(ch)
    flush()
    return "".join(out)


def _p(text: str, style: ParagraphStyle) -> Paragraph:
    return Paragraph(_markup(text), style)


def build_invoice_pdf(invoice, sender_name: str, sender_email: str) -> bytes:
    """Render an invoice (with .lines) to PDF bytes."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.8 * inch,
        rightMargin=0.8 * inch,
        topMargin=0.8 * inch,
        bottomMargin=0.8 * inch,
        title=invoice.number,
        author=sender_name,
    )
    ss = getSampleStyleSheet()
    body = ss["BodyText"]
    small = ParagraphStyle("small", parent=body, fontSize=9, leading=12, textColor=MUTED)
    right = ParagraphStyle("right", parent=body, alignment=TA_RIGHT)
    h1 = ParagraphStyle("h1", parent=ss["Title"], alignment=TA_RIGHT, fontSize=22, leading=26)
    label = ParagraphStyle("label", parent=small, fontName="Helvetica-Bold")

    terms_days = (invoice.due_date - invoice.issue_date).days

    header = Table(
        [
            [
                [_p(sender_name, ss["Heading3"]), _p(sender_email, small)],
                [
                    _p("INVOICE", h1),
                    _p(invoice.number, right),
                    _p(f"Issued {fmt_date(invoice.issue_date)}", right),
                    _p(f"Due {fmt_date(invoice.due_date)}", right),
                ],
            ]
        ],
        colWidths=[3.5 * inch, 3.4 * inch],
    )
    header.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))

    bill_to = [_p("BILL TO", label), _p(invoice.client_name, body)]
    if invoice.client_contact_name:
        bill_to.append(_p(invoice.client_contact_name, body))
    if invoice.client_address:
        bill_to.append(_p(invoice.client_address, body))
    if invoice.client_billing_email:
        bill_to.append(_p(invoice.client_billing_email, small))
    period = [
        _p("PERIOD", label),
        _p(f"{fmt_date(invoice.period_start)} to {fmt_date(invoice.period_end)}", body),
    ]
    meta = Table([[bill_to, period]], colWidths=[3.5 * inch, 3.4 * inch])
    meta.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))

    time_lines, expense_lines = split_lines(invoice.lines)
    grouped = group_time_lines(invoice.lines)
    weeks = weekly_breakdown(invoice.lines)
    sums = totals(invoice.lines)
    cur = invoice.currency

    def styled(
        rows: list[list], widths: list[float], total_row: bool = True, numeric_from: int = 2
    ) -> Table:
        # splitInRow: a description taller than a page continues on the next one (it used to raise LayoutError).
        t = Table(rows, colWidths=widths, repeatRows=1, splitInRow=1)
        st = [
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("BACKGROUND", (0, 0), (-1, 0), INK),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("ALIGN", (numeric_from, 0), (-1, -1), "RIGHT"),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("LINEBELOW", (0, 0), (-1, -2 if total_row else -1), 0.25, RULE),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]
        if total_row:
            st += [
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("LINEABOVE", (0, -1), (-1, -1), 1, INK),
            ]
        last = len(rows) - 1 if total_row else len(rows)
        for i in range(1, last):
            if i % 2 == 0:
                st.append(("BACKGROUND", (0, i), (-1, i), STRIPE))
        t.setStyle(TableStyle(st))
        return t

    def span(first, last) -> str:
        """Compact range; the period line above already carries the year."""
        if first == last:
            return first.strftime("%b %-d")
        if first.year != last.year:
            return f"{fmt_date(first)} - {fmt_date(last)}"
        if first.month == last.month:
            return f"{first.strftime('%b %-d')} - {last.strftime('%-d')}"
        return f"{first.strftime('%b %-d')} - {last.strftime('%b %-d')}"

    story = [header, Spacer(1, 18), meta, Spacer(1, 18)]

    def fmt_h(value: Decimal) -> str:
        """8.00 -> "8", 7.50 -> "7.5", 0 -> blank, so the grid reads at a glance."""
        if not value:
            return ""
        return format(Decimal(value).normalize(), "f")

    # Day-by-day hours, a timesheet view of the period. It shows when the work
    # happened; the money is in the services table below.
    if getattr(invoice, "show_weekly_breakdown", True) and weeks:
        cell = ParagraphStyle("cell", parent=body, fontSize=9, leading=10, alignment=TA_RIGHT)
        outside_cells: list[tuple[int, int]] = []

        def day_cell(day, hours, first_in_row: bool, outside: bool) -> Paragraph:
            label = day.strftime("%b %-d") if day.day == 1 or first_in_row else str(day.day)
            color = "#b8bcc4" if outside else "#8a8f98"
            return Paragraph(
                f'<font size="6.5" color="{color}">{label}</font><br/>{fmt_h(hours) or "&nbsp;"}',
                cell,
            )

        grid: list[list] = [["Week", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Total"]]
        day_totals = [Decimal("0")] * 7
        for r, w in enumerate(weeks, start=1):
            row: list = [span(w.week_start, w.week_end)]
            for i, hours in enumerate(w.days):
                day = w.week_start + timedelta(days=i)
                outside = not (invoice.period_start <= day <= invoice.period_end)
                if outside:
                    outside_cells.append((i + 1, r))
                row.append(day_cell(day, hours, i == 0, outside))
            row.append(f"{w.hours:.2f}")
            grid.append(row)
            day_totals = [a + Decimal(b) for a, b in zip(day_totals, w.days)]
        grid.append(["Total", *(fmt_h(d) for d in day_totals), f"{sums['hours']:.2f}"])
        table = styled(grid, [1.3 * inch] + [0.6 * inch] * 7 + [1.4 * inch], numeric_from=1)
        # Days outside the period are shaded, so an empty Thursday reads as
        # "not billed in this period" rather than "no work done".
        table.setStyle(
            TableStyle(
                [("BACKGROUND", c, c, colors.HexColor("#e9ebef")) for c in outside_cells]
                + [("VALIGN", (0, 1), (-1, -2), "MIDDLE")]
            )
        )
        story += [
            KeepTogether(
                [
                    _p("HOURS", label),
                    Spacer(1, 2),
                    _p(
                        "Hours logged each day, billed in the services below. "
                        "Shaded days fall outside the billing period.",
                        small,
                    ),
                    Spacer(1, 6),
                    table,
                ]
            ),
            Spacer(1, 16),
        ]

    # Services, one row per distinct description rather than per day.
    if grouped:
        rows: list[list] = [["Description", "Dates", "Hours", "Rate", "Amount"]]
        for g in grouped:
            rows.append(
                [
                    _p(g.description, body),
                    span(g.first_date, g.last_date),
                    f"{g.hours:.2f}",
                    f"{g.rate:,.2f}",
                    f"{g.amount:,.2f}",
                ]
            )
        rows.append(
            ["Services subtotal", "", f"{sums['hours']:.2f}", "", f"{sums['time_amount']:,.2f}"]
        )
        story += [
            _p("SERVICES", label),
            Spacer(1, 6),
            styled(rows, [3.3 * inch, 1.1 * inch, 0.6 * inch, 0.8 * inch, 1.1 * inch]),
            Spacer(1, 16),
        ]

    if expense_lines:
        erows: list[list] = [["Expense", "Date", "Amount"]]
        for e in expense_lines:
            erows.append([_p(e.description, body), fmt_date(e.line_date), f"{Decimal(e.amount):,.2f}"])
        erows.append(["Expenses subtotal", "", f"{sums['expense_amount']:,.2f}"])
        story.append(
            KeepTogether(
                [
                    _p("EXPENSES", label),
                    Spacer(1, 6),
                    styled(erows, [4.5 * inch, 1.3 * inch, 1.1 * inch]),
                ]
            )
        )
        story.append(Spacer(1, 16))

    total_tbl = Table(
        [["TOTAL DUE", fmt_money(invoice.subtotal, cur)]],
        colWidths=[5.6 * inch, 1.3 * inch],
    )
    total_tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 12),
                ("ALIGN", (1, 0), (1, 0), "RIGHT"),
                ("LINEABOVE", (0, 0), (-1, 0), 1.5, INK),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story += [total_tbl, Spacer(1, 18)]
    story.append(_p(f"Payment due within {terms_days} days of the issue date.", small))
    if invoice.notes:
        story += [Spacer(1, 10), _p("NOTES", label), _p(invoice.notes, body)]

    doc.build(story)
    return buf.getvalue()
