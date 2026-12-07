from datetime import datetime, timezone
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models.project import Project


def _safe(text: str | None) -> str:
    if not text:
        return ""
    return escape(text).replace("\n", "<br/>")


def generate_project_brief_pdf(project: Project) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
        title=f"{project.title} - ClarityFlow Project Brief",
    )

    styles = getSampleStyleSheet()
    brand_navy = colors.HexColor("#0F172A")
    brand_slate = colors.HexColor("#1E3A5F")
    slate_muted = colors.HexColor("#475569")
    border_gray = colors.HexColor("#CBD5E1")
    bg_tint = colors.HexColor("#F8FAFC")

    title_style = ParagraphStyle(
        "CFTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=20,
        textColor=brand_navy,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "CFSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=10,
        textColor=slate_muted,
        spaceAfter=12,
    )
    section_style = ParagraphStyle(
        "CFSection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12.5,
        textColor=brand_slate,
        spaceBefore=12,
        spaceAfter=5,
    )
    body_style = ParagraphStyle(
        "CFBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=14,
        textColor=brand_navy,
        spaceAfter=6,
    )
    meta_label_style = ParagraphStyle(
        "CFMetaLabel",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        textColor=slate_muted,
    )

    story = []

    # Header
    story.append(Paragraph("CLARITYFLOW // PROJECT SCOPING BRIEF", meta_label_style))
    story.append(Spacer(1, 4))
    story.append(Paragraph(_safe(project.title), title_style))
    exported_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story.append(
        Paragraph(
            _safe(
                f"Client: {project.client_name or 'N/A'}  |  Domain: {project.domain}  |  "
                f"Status: {project.status.replace('_', ' ').title()}  |  Exported: {exported_at}"
            ),
            subtitle_style,
        )
    )

    # Key metrics summary bar
    confirmed_reqs = [
        r for r in project.requirements if r.status in {"confirmed", "client_selected"}
    ]
    open_issues = [
        r
        for r in project.requirements
        if r.status in {"missing", "ambiguous", "conflicting", "unresolved"}
    ]
    suggested_reqs = [r for r in project.requirements if r.status == "suggested"]
    open_qs = [
        q for q in project.clarifications if q.status in {"pending", "deferred", "dismissed", "unresolved"}
    ]
    active_delivs = [
        d for d in project.deliverables if getattr(d, "approval_status", "proposed") != "rejected"
    ]
    approved_delivs = [
        d
        for d in active_delivs
        if getattr(d, "approval_status", None) in {"approved", "implemented", "verified"}
        or (getattr(d, "approval_status", None) is None and d.is_confirmed)
    ]
    all_delivs_approved = len(active_delivs) > 0 and len(approved_delivs) == len(active_delivs)
    is_fully_approved = (
        len(confirmed_reqs) > 0
        and len(open_issues) == 0
        and len(open_qs) == 0
        and len(suggested_reqs) == 0
        and all_delivs_approved
        and bool(project.brief_reviewed)
    )
    readiness_label = (
        "APPROVED PROJECT BRIEF (Ready for Delivery Kickoff)"
        if is_fully_approved
        else "DRAFT // NOT APPROVED (Open Unresolved Decisions, Conflicts, or Unapproved Deliverables Remain)"
    )

    banner_bg = colors.HexColor("#ECFDF5") if is_fully_approved else colors.HexColor("#FFF7ED")
    banner_fg = colors.HexColor("#065F46") if is_fully_approved else colors.HexColor("#9A3412")
    banner_style = ParagraphStyle(
        "CFBanner",
        parent=meta_label_style,
        fontSize=9,
        textColor=banner_fg,
        backColor=banner_bg,
        borderPadding=6,
    )
    story.append(Paragraph(_safe(readiness_label), banner_style))
    story.append(Spacer(1, 8))

    deliv_pct = f"{round(100 * len(approved_delivs) / len(active_delivs))}%" if active_delivs else "N/A"
    metrics_data = [
        [
            "Scope Certainty",
            "Confirmed Reqs",
            "Open Gaps / Risks",
            "Approved Deliverables",
            "Open / Deferred Qs",
        ],
        [
            f"{project.certainty_score}%",
            str(len(confirmed_reqs)),
            str(len(open_issues)),
            f"{len(approved_delivs)}/{len(active_delivs)} ({deliv_pct})",
            str(len(open_qs)),
        ],
    ]
    metrics_table = Table(metrics_data, colWidths=[1.35 * inch] * 5)
    metrics_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), bg_tint),
                ("TEXTCOLOR", (0, 0), (-1, 0), slate_muted),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 1), (-1, 1), 11),
                ("TEXTCOLOR", (0, 1), (-1, 1), brand_navy),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("BOX", (0, 0), (-1, -1), 0.75, border_gray),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, border_gray),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(metrics_table)
    story.append(Spacer(1, 10))
    story.append(HRFlowable(width="100%", thickness=0.75, color=border_gray))

    brief = project.brief
    if brief:
        sections = [
            ("1. Project Overview & Objectives", brief.executive_summary),
            ("2. Project Context, Stakeholders & Domain Profile", brief.project_context),
            ("3. Confirmed Scope, Functional & Non-Functional Requirements, Constraints & Dependencies", brief.confirmed_scope),
            ("4. Unresolved Questions & Outstanding Decisions", brief.open_questions_summary),
            ("5. Assumptions, Risks, Conflicts & Unapproved Suggestions", brief.risks_and_conflicts),
            ("6. Deliverables & Acceptance Criteria", brief.deliverables_summary),
            ("7. Timeline & Budget Information", brief.timeline_and_budget),
            ("8. Recommended Next Steps", brief.next_steps),
        ]
        for heading, content in sections:
            story.append(Paragraph(heading, section_style))
            story.append(Paragraph(_safe(content or "Not specified."), body_style))

    # Structured Requirements Provenance Table
    if project.requirements:
        story.append(Spacer(1, 8))
        story.append(Paragraph("9. Requirements Provenance Ledger", section_style))
        story.append(
            Paragraph(
                "Note: Items marked 'Suggested' are system-generated recommendations and are NOT "
                "client-confirmed scope.",
                subtitle_style,
            )
        )
        req_rows = [["Code", "Requirement", "Category", "Status"]]
        for req in project.requirements:
            req_rows.append(
                [
                    Paragraph(_safe(req.code), body_style),
                    Paragraph(f"<b>{_safe(req.title)}</b><br/>{_safe(req.description)}", body_style),
                    Paragraph(_safe(req.category.replace("_", " ").title()), body_style),
                    Paragraph(_safe(req.status.replace("_", " ").upper()), body_style),
                ]
            )
        req_table = Table(
            req_rows,
            colWidths=[0.8 * inch, 3.8 * inch, 1.2 * inch, 1.25 * inch],
            repeatRows=1,
        )
        req_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), brand_navy),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("BOX", (0, 0), (-1, -1), 0.75, border_gray),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, border_gray),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, bg_tint]),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(req_table)

    # Deliverables Table
    if project.deliverables:
        story.append(Spacer(1, 10))
        story.append(Paragraph("10. Deliverables Checklist", section_style))
        del_rows = [["Done", "Deliverable", "Phase", "Target"]]
        for d in project.deliverables:
            del_rows.append(
                [
                    Paragraph("YES" if d.is_completed else "NO", body_style),
                    Paragraph(f"<b>{_safe(d.title)}</b><br/>{_safe(d.acceptance_criteria)}", body_style),
                    Paragraph(_safe(d.phase), body_style),
                    Paragraph(_safe(d.due_label), body_style),
                ]
            )
        del_table = Table(
            del_rows,
            colWidths=[0.55 * inch, 4.15 * inch, 1.35 * inch, 1.0 * inch],
            repeatRows=1,
        )
        del_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), brand_slate),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("BOX", (0, 0), (-1, -1), 0.75, border_gray),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, border_gray),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, bg_tint]),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(del_table)

    doc.build(story)
    return buffer.getvalue()
