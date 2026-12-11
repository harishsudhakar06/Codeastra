"""ReportLab Project Brief PDF generator with HarfBuzz OpenType Tamil + Rupee shaping."""

from datetime import datetime, timezone
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import re
import tempfile

from fontTools.ttLib import TTFont as FTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Flowable,
    HRFlowable,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
import uharfbuzz as hb

from app.models.project import Project
from app.services.nlp.intelligence_pipeline import IntelligencePipeline

_FONTS_DIR = Path(__file__).resolve().parents[1] / "assets" / "fonts"
_FONT_LATIN_REG = "CFNotoSans"
_FONT_LATIN_BOLD = "CFNotoSans-Bold"
_FONT_TAMIL_REG = "CFNotoSansTamil-Shaped"
_FONT_TAMIL_BOLD = "CFNotoSansTamil-ShapedBold"

_FONTS_INITIALIZED = False
_HB_FACES: dict[str, tuple[hb.Font, int, dict[int, str]]] = {}


def _is_tamil_char(ch: str) -> bool:
    code = ord(ch)
    return (0x0B80 <= code <= 0x0BFF) or code in (0x200C, 0x200D)


def _build_pua_ttf(src_path: Path, cache_name: str) -> tuple[Path, dict[int, str]]:
    """
    Creates a cached copy of `src_path` whose BMP PUA range (U+E000+) maps
    1-to-1 to every glyph ID so HarfBuzz-shaped GIDs render identically in ReportLab.
    """
    cache_dir = Path(tempfile.gettempdir()) / "clarityflow_fonts_v1"
    cache_dir.mkdir(parents=True, exist_ok=True)
    out_path = cache_dir / cache_name

    ft = FTFont(str(src_path))
    glyph_order = ft.getGlyphOrder()
    gid_to_pua = {gid: chr(0xE000 + gid) for gid in range(len(glyph_order)) if 0xE000 + gid <= 0xF8FF}

    if not out_path.exists():
        cmap_table = ft["cmap"]
        existing_cmap = {cp: g for cp, g in (ft.getBestCmap() or {}).items() if cp <= 0xFFFF}
        for gid, pua_ch in gid_to_pua.items():
            existing_cmap[ord(pua_ch)] = glyph_order[gid]

        new_sub = CmapSubtable.newSubtable(4)
        new_sub.platformID = 3
        new_sub.platEncID = 1
        new_sub.language = 0
        new_sub.cmap = existing_cmap
        cmap_table.tables = [new_sub]
        ft.save(str(out_path))

    return out_path, gid_to_pua


@lru_cache(maxsize=1)
def _ensure_fonts_loaded() -> None:
    global _FONTS_INITIALIZED
    if _FONTS_INITIALIZED:
        return

    lat_reg_path = _FONTS_DIR / "NotoSans-Regular.ttf"
    lat_bold_path = _FONTS_DIR / "NotoSans-Bold.ttf"
    tam_reg_path = _FONTS_DIR / "NotoSansTamil-Regular.ttf"
    tam_bold_path = _FONTS_DIR / "NotoSansTamil-Bold.ttf"

    pdfmetrics.registerFont(TTFont(_FONT_LATIN_REG, str(lat_reg_path)))
    pdfmetrics.registerFont(TTFont(_FONT_LATIN_BOLD, str(lat_bold_path)))

    tam_reg_pua, tam_reg_map = _build_pua_ttf(tam_reg_path, "CFNotoSansTamil_pua.ttf")
    tam_bold_pua, tam_bold_map = _build_pua_ttf(tam_bold_path, "CFNotoSansTamilBold_pua.ttf")
    pdfmetrics.registerFont(TTFont(_FONT_TAMIL_REG, str(tam_reg_pua)))
    pdfmetrics.registerFont(TTFont(_FONT_TAMIL_BOLD, str(tam_bold_pua)))

    for key, ttf_path, gid_map in (
        (_FONT_LATIN_REG, lat_reg_path, {}),
        (_FONT_LATIN_BOLD, lat_bold_path, {}),
        (_FONT_TAMIL_REG, tam_reg_path, tam_reg_map),
        (_FONT_TAMIL_BOLD, tam_bold_path, tam_bold_map),
    ):
        blob = hb.Blob.from_file_path(str(ttf_path))
        face = hb.Face(blob)
        font = hb.Font(face)
        ft_meta = FTFont(str(ttf_path))
        upem = int(ft_meta["head"].unitsPerEm)
        if not gid_map:
            best = ft_meta.getBestCmap() or {}
            # Build reverse gid -> char map for Latin/Rupee Unicode codepoints
            rev: dict[int, str] = {}
            for cp, gname in best.items():
                try:
                    gid = ft_meta.getGlyphID(gname)
                    if gid not in rev and 0x20 <= cp <= 0xFFFF:
                        rev[gid] = chr(cp)
                except Exception:
                    continue
            gid_map = rev
        _HB_FACES[key] = (font, upem, gid_map)

    _FONTS_INITIALIZED = True


def _split_script_runs(text: str) -> list[tuple[str, bool]]:
    """Splits text into (substring, is_tamil) runs preserving exact cluster order."""
    if not text:
        return []
    runs: list[tuple[str, bool]] = []
    cur_chars: list[str] = [text[0]]
    cur_tamil = _is_tamil_char(text[0])
    for ch in text[1:]:
        t = _is_tamil_char(ch)
        if t == cur_tamil or ch in (" ", "\t"):
            # Keep joining spaces inside Tamil runs only if next/prev stays Tamil cleanly
            if ch in (" ", "\t") and not cur_tamil:
                cur_chars.append(ch)
            elif t == cur_tamil:
                cur_chars.append(ch)
            else:
                runs.append(("".join(cur_chars), cur_tamil))
                cur_chars = [ch]
                cur_tamil = t
        else:
            runs.append(("".join(cur_chars), cur_tamil))
            cur_chars = [ch]
            cur_tamil = t
    if cur_chars:
        runs.append(("".join(cur_chars), cur_tamil))
    return runs


def _shape_token(
    text: str, bold: bool, font_size: float
) -> list[tuple[str, str, float, float, float]]:
    """
    Shapes one token into positioned glyph tuples:
    (reportlab_font_name, char_or_pua, x_advance_pts, x_offset_pts, y_offset_pts)
    """
    _ensure_fonts_loaded()
    out: list[tuple[str, str, float, float, float]] = []
    for run_text, is_tamil in _split_script_runs(text):
        font_name = (
            (_FONT_TAMIL_BOLD if bold else _FONT_TAMIL_REG)
            if is_tamil
            else (_FONT_LATIN_BOLD if bold else _FONT_LATIN_REG)
        )
        hb_font, upem, gid_map = _HB_FACES[font_name]
        buf = hb.Buffer()
        buf.add_str(run_text)
        if is_tamil:
            buf.script = "Taml"
            buf.language = "ta"
            buf.direction = "ltr"
        else:
            buf.guess_segment_properties()
        hb.shape(hb_font, buf)
        scale = font_size / upem
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            gid = info.codepoint
            ch = gid_map.get(gid)
            if not ch:
                # Try direct ASCII/space fallback if missing in reverse map
                ch = " " if gid == 0 else chr(0xE000 + gid) if is_tamil else "?"
            out.append(
                (
                    font_name,
                    ch,
                    pos.x_advance * scale,
                    pos.x_offset * scale,
                    pos.y_offset * scale,
                )
            )
    return out


class ShapedParagraph(Flowable):
    """ReportLab Flowable supporting HarfBuzz-shaped Tamil + Latin/Rupee rich text & page splits."""

    def __init__(
        self,
        segments: list[tuple[str, bool]] | str,
        *,
        font_size: float = 9.5,
        leading: float = 14.0,
        text_color=colors.HexColor("#111827"),
        back_color=None,
        border_padding: float = 0.0,
        space_before: float = 0.0,
        space_after: float = 4.0,
        align: str = "left",
        _prewrapped_lines: list[list[tuple[str, str, float, float, float]]] | None = None,
    ) -> None:
        super().__init__()
        if isinstance(segments, str):
            self.segments = [(segments, False)]
        else:
            self.segments = segments
        self.font_size = font_size
        self.leading = leading
        self.text_color = text_color
        self.back_color = back_color
        self.border_padding = border_padding
        self.spaceBefore = space_before
        self.spaceAfter = space_after
        self.align = align
        self._lines: list[list[tuple[str, str, float, float, float]]] = _prewrapped_lines or []
        self._width = 0.0
        self._height = 0.0

    def _layout_lines(self, avail_width: float) -> list[list[tuple[str, str, float, float, float]]]:
        max_w = max(24.0, avail_width - (self.border_padding * 2))
        lines: list[list[tuple[str, str, float, float, float]]] = []
        current_line: list[tuple[str, str, float, float, float]] = []
        current_w = 0.0

        # Expand newline breaks cleanly across styled segments
        para_rows: list[list[tuple[str, bool]]] = [[]]
        for seg_text, is_bold in self.segments:
            parts = (seg_text or "").split("\n")
            for p_idx, part in enumerate(parts):
                if part:
                    para_rows[-1].append((part, is_bold))
                if p_idx < len(parts) - 1:
                    para_rows.append([])

        for row_segs in para_rows:
            if not row_segs:
                lines.append([])
                continue
            current_line = []
            current_w = 0.0
            for seg_text, is_bold in row_segs:
                tokens = re.findall(r"\S+|\s+", seg_text)
                for tok in tokens:
                    shaped = _shape_token(tok, is_bold, self.font_size)
                    tok_w = sum(g[2] for g in shaped)
                    if tok.isspace():
                        if current_line and current_w + tok_w <= max_w:
                            current_line.extend(shaped)
                            current_w += tok_w
                        continue
                    if current_line and current_w + tok_w > max_w:
                        lines.append(current_line)
                        current_line = []
                        current_w = 0.0
                    if tok_w > max_w and not current_line:
                        # Hard-wrap an overlong unbroken token by glyphs
                        chunk: list[tuple[str, str, float, float, float]] = []
                        chunk_w = 0.0
                        for g in shaped:
                            if chunk and chunk_w + g[2] > max_w:
                                lines.append(chunk)
                                chunk = []
                                chunk_w = 0.0
                            chunk.append(g)
                            chunk_w += g[2]
                        current_line = chunk
                        current_w = chunk_w
                    else:
                        current_line.extend(shaped)
                        current_w += tok_w
            lines.append(current_line)

        return lines or [[]]

    def wrap(self, availWidth: float, availHeight: float) -> tuple[float, float]:
        self._width = availWidth
        if not self._lines or getattr(self, "_wrapped_for_width", None) != availWidth:
            self._lines = self._layout_lines(availWidth)
            self._wrapped_for_width = availWidth
        self._height = (len(self._lines) * self.leading) + (self.border_padding * 2)
        return availWidth, self._height

    def split(self, availWidth: float, availHeight: float) -> list[Flowable]:
        self.wrap(availWidth, availHeight)
        usable_h = availHeight - (self.border_padding * 2)
        max_lines = int(usable_h // self.leading)
        if max_lines <= 0 or max_lines >= len(self._lines):
            return [self] if max_lines >= len(self._lines) else []
        first_chunk = ShapedParagraph(
            [],
            font_size=self.font_size,
            leading=self.leading,
            text_color=self.text_color,
            back_color=self.back_color,
            border_padding=self.border_padding,
            space_before=self.spaceBefore,
            space_after=0.0,
            align=self.align,
            _prewrapped_lines=self._lines[:max_lines],
        )
        rest_chunk = ShapedParagraph(
            [],
            font_size=self.font_size,
            leading=self.leading,
            text_color=self.text_color,
            back_color=self.back_color,
            border_padding=self.border_padding,
            space_before=0.0,
            space_after=self.spaceAfter,
            align=self.align,
            _prewrapped_lines=self._lines[max_lines:],
        )
        first_chunk._wrapped_for_width = availWidth
        rest_chunk._wrapped_for_width = availWidth
        return [first_chunk, rest_chunk]

    def draw(self) -> None:
        c = self.canv
        c.saveState()
        if self.back_color is not None:
            c.setFillColor(self.back_color)
            c.rect(0, 0, self._width, self._height, stroke=0, fill=1)

        c.setFillColor(self.text_color)
        inner_w = max(24.0, self._width - (self.border_padding * 2))
        y = self._height - self.border_padding - self.font_size

        for line in self._lines:
            line_w = sum(g[2] for g in line)
            cx = self.border_padding
            if self.align == "center":
                cx += max(0.0, (inner_w - line_w) / 2.0)

            # Batch contiguous same-font glyphs with zero positional offset for crisp PDF output
            idx = 0
            while idx < len(line):
                fname, ch, adv, xo, yo = line[idx]
                if abs(xo) > 0.01 or abs(yo) > 0.01:
                    tobj = c.beginText(cx + xo, y + yo)
                    tobj.setFont(fname, self.font_size)
                    tobj.textOut(ch)
                    c.drawText(tobj)
                    cx += adv
                    idx += 1
                    continue

                run_chars = [ch]
                run_adv = adv
                j = idx + 1
                while j < len(line):
                    n_fname, n_ch, n_adv, n_xo, n_yo = line[j]
                    if n_fname == fname and abs(n_xo) <= 0.01 and abs(n_yo) <= 0.01:
                        run_chars.append(n_ch)
                        run_adv += n_adv
                        j += 1
                    else:
                        break
                tobj = c.beginText(cx, y)
                tobj.setFont(fname, self.font_size)
                tobj.textOut("".join(run_chars))
                c.drawText(tobj)
                cx += run_adv
                idx = j
            y -= self.leading
        c.restoreState()


def generate_project_brief_pdf(project: Project) -> bytes:
    _ensure_fonts_loaded()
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

    brand_navy = colors.HexColor("#111827")
    brand_green = colors.HexColor("#15803D")
    brand_dark_green = colors.HexColor("#14532D")
    slate_muted = colors.HexColor("#4B5563")
    border_gray = colors.HexColor("#E5E7EB")
    bg_tint = colors.HexColor("#F0FDF4")

    story: list[Flowable] = []

    # Header
    story.append(
        ShapedParagraph(
            [("CLARITYFLOW // PROJECT SCOPING BRIEF", True)],
            font_size=8.5,
            leading=12.0,
            text_color=slate_muted,
            space_after=4,
        )
    )
    story.append(
        ShapedParagraph(
            [(project.title, True)],
            font_size=19.0,
            leading=24.0,
            text_color=brand_navy,
            space_after=4,
        )
    )
    exported_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story.append(
        ShapedParagraph(
            f"Client: {project.client_name or 'N/A'}  |  Domain: {project.domain}  |  "
            f"Status: {project.status.replace('_', ' ').title()}  |  Exported: {exported_at}",
            font_size=9.5,
            leading=13.5,
            text_color=slate_muted,
            space_after=10,
        )
    )

    # Key metrics summary bar
    confirmed_reqs = [
        r for r in project.requirements if r.status in {"confirmed", "client_selected"}
    ]
    inferred_reqs = [r for r in project.requirements if r.status == "inferred"]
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
        and len(inferred_reqs) == 0
        and len(open_issues) == 0
        and len(open_qs) == 0
        and len(suggested_reqs) == 0
        and all_delivs_approved
        and bool(project.brief_reviewed)
    )
    readiness_label = (
        "APPROVED PROJECT BRIEF (Ready for Delivery Kickoff)"
        if is_fully_approved
        else "DRAFT // NOT APPROVED (Open Decisions, Inferred Items, Conflicts, or Unapproved Deliverables Remain)"
    )

    banner_bg = colors.HexColor("#DCFCE7") if is_fully_approved else colors.HexColor("#FFFBEB")
    banner_fg = colors.HexColor("#14532D") if is_fully_approved else colors.HexColor("#B45309")
    story.append(
        ShapedParagraph(
            [(readiness_label, True)],
            font_size=8.5,
            leading=12.0,
            text_color=banner_fg,
            back_color=banner_bg,
            border_padding=6.0,
            space_after=8,
        )
    )

    deliv_pct = f"{round(100 * len(approved_delivs) / len(active_delivs))}%" if active_delivs else "N/A"
    metrics_data = [
        [
            "Scope Certainty",
            "Confirmed / Inferred",
            "Open Gaps / Risks",
            "Approved Deliverables",
            "Open / Deferred Qs",
        ],
        [
            f"{project.certainty_score}%",
            f"{len(confirmed_reqs)} / {len(inferred_reqs)}",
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
                ("FONTNAME", (0, 0), (-1, 0), _FONT_LATIN_BOLD),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("FONTNAME", (0, 1), (-1, 1), _FONT_LATIN_BOLD),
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
    brief_fields = (
        {
            "executive_summary": brief.executive_summary,
            "project_context": brief.project_context,
            "confirmed_scope": brief.confirmed_scope,
            "open_questions_summary": brief.open_questions_summary,
            "risks_and_conflicts": brief.risks_and_conflicts,
            "deliverables_summary": brief.deliverables_summary,
            "timeline_and_budget": brief.timeline_and_budget,
            "next_steps": brief.next_steps,
        }
        if brief
        else {}
    )
    sections_12 = IntelligencePipeline.build_12_section_brief(
        project_title=project.title,
        domain=project.domain,
        detected_context=project.detected_context or {},
        requirements=project.requirements,
        questions=project.clarifications,
        deliverables=project.deliverables,
        brief_fields=brief_fields,
    )
    for heading, content in sections_12:
        story.append(
            ShapedParagraph(
                [(heading, True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=10,
                space_after=4,
            )
        )
        story.append(
            ShapedParagraph(
                content or "Not specified.",
                font_size=9.5,
                leading=14.0,
                text_color=brand_navy,
                space_after=6,
            )
        )

    # Structured Requirements Provenance Ledger
    if project.requirements:
        story.append(Spacer(1, 8))
        story.append(
            ShapedParagraph(
                [("13. Requirements Provenance Ledger", True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=8,
                space_after=4,
            )
        )
        story.append(
            ShapedParagraph(
                "Note: Items marked 'INFERRED' or 'SUGGESTED' are NOT client-confirmed scope until explicitly confirmed.",
                font_size=9.0,
                leading=13.0,
                text_color=slate_muted,
                space_after=8,
            )
        )
        req_rows: list[list] = [["Code", "Requirement & Source Quote", "Module / Priority", "Status"]]
        for req in project.requirements:
            quote = getattr(req, "source_statement", "") or ""
            loc = getattr(req, "source_location", "") or ""
            segs: list[tuple[str, bool]] = [
                (req.title + "\n", True),
                (req.description, False),
            ]
            if quote:
                segs.append((f"\nSource: {quote[:180]}", False))
            req_rows.append(
                [
                    ShapedParagraph(req.code, font_size=9.0, leading=13.0, text_color=brand_navy),
                    ShapedParagraph(segs, font_size=9.0, leading=13.0, text_color=brand_navy),
                    ShapedParagraph(
                        f"{loc or req.category.replace('_', ' ').title()}\n({req.priority.upper()})",
                        font_size=9.0,
                        leading=13.0,
                        text_color=brand_navy,
                    ),
                    ShapedParagraph(
                        req.status.replace("_", " ").upper(),
                        font_size=9.0,
                        leading=13.0,
                        text_color=brand_navy,
                    ),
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
                    ("BACKGROUND", (0, 0), (-1, 0), brand_dark_green),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), _FONT_LATIN_BOLD),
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
        story.append(
            ShapedParagraph(
                [("14. Deliverables Checklist", True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=8,
                space_after=4,
            )
        )
        del_rows: list[list] = [["Approval / Done", "Deliverable & Acceptance Criteria", "Module / Phase", "Target"]]
        for d in project.deliverables:
            ap_status = str(getattr(d, "approval_status", "proposed")).upper()
            done_tag = "DONE" if d.is_completed else "OPEN"
            del_rows.append(
                [
                    ShapedParagraph(
                        [(f"{ap_status}\n", True), (f"({done_tag})", False)],
                        font_size=9.0,
                        leading=13.0,
                        text_color=brand_navy,
                    ),
                    ShapedParagraph(
                        [(f"{d.title}\n", True), (d.acceptance_criteria, False)],
                        font_size=9.0,
                        leading=13.0,
                        text_color=brand_navy,
                    ),
                    ShapedParagraph(d.phase, font_size=9.0, leading=13.0, text_color=brand_navy),
                    ShapedParagraph(d.due_label, font_size=9.0, leading=13.0, text_color=brand_navy),
                ]
            )
        del_table = Table(
            del_rows,
            colWidths=[1.1 * inch, 3.6 * inch, 1.35 * inch, 1.0 * inch],
            repeatRows=1,
        )
        del_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), brand_green),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), _FONT_LATIN_BOLD),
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
