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
from app.services.budget_engine import BudgetFeasibilityEngine
from app.services.nlp.intelligence_pipeline import IntelligencePipeline
from app.services.readiness_engine import ReadinessIntelligenceEngine

_FONTS_DIR = Path(__file__).resolve().parents[1] / "assets" / "fonts"
_FONT_LATIN_REG = "CFNotoSans"
_FONT_LATIN_BOLD = "CFNotoSans-Bold"
_FONT_TAMIL_REG = "CFNotoSansTamil-Shaped"
_FONT_TAMIL_BOLD = "CFNotoSansTamil-ShapedBold"
_FONT_DEVA_REG = "CFNotoSansDeva-Shaped"
_FONT_DEVA_BOLD = "CFNotoSansDeva-ShapedBold"

_FONTS_INITIALIZED = False
_HB_FACES: dict[str, tuple[hb.Font, int, dict[int, str]]] = {}

_PDF_LABELS: dict[str, dict] = {
    "en": {
        "subtitle": "CLARITYFLOW // PROJECT SCOPING BRIEF",
        "client": "Client",
        "domain": "Domain",
        "status": "Status",
        "exported": "Exported",
        "approved_banner": "APPROVED PROJECT BRIEF (Ready for Delivery Kickoff)",
        "draft_banner": "DRAFT // NOT APPROVED (Open Decisions, Inferred Items, Conflicts, or Unapproved Deliverables Remain)",
        "metrics": ["Scope Certainty", "Confirmed / Inferred", "Open Gaps / Risks", "Approved Deliverables", "Open / Deferred Qs"],
        "not_specified": "Not specified.",
        "sec_titles": {
            "1.": "1. Executive Summary",
            "2.": "2. Project Context & Objectives",
            "3.": "3. Confirmed Requirements",
            "4.": "4. Inferred Requirements & Assumptions",
            "5.": "5. Open Clarification Questions",
            "6.": "6. Functional & Non-Functional Requirements",
            "7.": "7. Dependencies & Architecture Considerations",
            "8.": "8. Scope & Out-of-Scope Items",
            "9.": "9. Deliverables & Acceptance Criteria",
            "10.": "10. Constraints, Risks & Conflicts",
            "11.": "11. Timeline & Budget",
            "12.": "12. Recommended Next Steps",
            "13.": "13. Requirements Provenance Ledger",
            "14.": "14. Deliverables Checklist",
        },
        "ledger_note": "Note: Items marked 'INFERRED' or 'SUGGESTED' are NOT client-confirmed scope until explicitly confirmed.",
        "req_headers": ["Code", "Requirement & Source Quote", "Module / Priority", "Status"],
        "del_headers": ["Approval / Done", "Deliverable & Acceptance Criteria", "Module / Phase", "Target"],
    },
    "ta": {
        "subtitle": "CLARITYFLOW // திட்ட வரையறை ஆவணம்",
        "client": "வாடிக்கையாளர்",
        "domain": "துறை",
        "status": "நிலை",
        "exported": "ஏற்றுமதி",
        "approved_banner": "அங்கீகரிக்கப்பட்ட திட்ட ஆவணம் (தொடக்கத்திற்கு தயார்)",
        "draft_banner": "வரைவு // அங்கீகரிக்கப்படாதது (திறந்த முடிவுகள், அனுமானங்கள் அல்லது நிலுவை உருப்படிகள் உள்ளன)",
        "metrics": ["தெளிவு மதிப்பெண்", "உறுதி / அனுமானம்", "திறந்த சிக்கல்கள்", "அங்கீகரிக்கப்பட்டவை", "திறந்த கேள்விகள்"],
        "not_specified": "குறிப்பிடப்படவில்லை.",
        "sec_titles": {
            "1.": "1. சுருக்கக் குறிப்பு (Executive Summary)",
            "2.": "2. திட்ட பின்னணி மற்றும் நோக்கங்கள்",
            "3.": "3. உறுதிப்படுத்தப்பட்ட தேவைகள்",
            "4.": "4. அனுமானங்கள் மற்றும் மறைமுகத் தேவைகள்",
            "5.": "5. திறந்த தெளிவுபடுத்தல் கேள்விகள்",
            "6.": "6. செயல்பாட்டு மற்றும் தொழில்நுட்ப தேவைகள்",
            "7.": "7. சார்புகள் மற்றும் கட்டமைப்பு பரிசீலனைகள்",
            "8.": "8. வரம்பு மற்றும் வெளி-வரம்பு உருப்படிகள்",
            "9.": "9. வெளியீடுகள் மற்றும் ஏற்பு விதிகள்",
            "10.": "10. கட்டுப்பாடுகள், அபாயங்கள் மற்றும் முரண்பாடுகள்",
            "11.": "11. கால அளவு மற்றும் பட்ஜெட்",
            "12.": "12. பரிந்துரைக்கப்பட்ட அடுத்த படிகள்",
            "13.": "13. தேவைகள் ஆதாரப் பட்டியல்",
            "14.": "14. வெளியீடுகள் சரிபார்ப்புப் பட்டியல்",
        },
        "ledger_note": "குறிப்பு: 'INFERRED' அல்லது 'SUGGESTED' எனக் குறிக்கப்பட்டவை வாடிக்கையாளர் உறுதிப்படுத்தும் வரை இறுதி வரம்பாகா.",
        "req_headers": ["குறியீடு", "தேவை மற்றும் வாடிக்கையாளர் வாசகம்", "பிரிவு / முன்னுரிமை", "நிலை"],
        "del_headers": ["அங்கீகாரம் / நிலை", "வெளியீடு மற்றும் ஏற்பு விதிகள்", "பிரிவு / கட்டம்", "இலக்கு"],
    },
    "hi": {
        "subtitle": "CLARITYFLOW // प्रोजेक्ट स्कोप ब्रीफ",
        "client": "ग्राहक",
        "domain": "डोमेन",
        "status": "स्थिति",
        "exported": "निर्यात",
        "approved_banner": "स्वीकृत प्रोजेक्ट ब्रीफ (डिलीवरी किकऑफ के लिए तैयार)",
        "draft_banner": "ड्राफ्ट // अस्वीकृत (खुले प्रश्न, अनुमान, विरोधाभास या असत्यापित डिलीवरेबल्स शेष हैं)",
        "metrics": ["स्पष्टता स्कोर", "पुष्ट / अनुमानित", "खुले अंतर / जोखिम", "स्वीकृत डिलीवरेबल्स", "खुले / स्थगित प्रश्न"],
        "not_specified": "निर्दिष्ट नहीं है।",
        "sec_titles": {
            "1.": "1. कार्यकारी सारांश",
            "2.": "2. परियोजना संदर्भ और उद्देश्य",
            "3.": "3. पुष्ट आवश्यकताएँ",
            "4.": "4. अनुमानित आवश्यकताएँ और धारणाएँ",
            "5.": "5. खुले स्पष्टीकरण प्रश्न",
            "6.": "6. कार्यात्मक और गैर-कार्यात्मक आवश्यकताएँ",
            "7.": "7. निर्भरताएँ और आर्किटेक्चर विचार",
            "8.": "8. कार्यक्षेत्र और सीमा के बाहर आइटम",
            "9.": "9. डिलीवरेबल्स और स्वीकृति मानदंड",
            "10.": "10. सीमाएँ, जोखिम और विरोधाभास",
            "11.": "11. समयरेखा और बजट",
            "12.": "12. अनुशंसित अगले कदम",
            "13.": "13. आवश्यकता स्रोत और प्रमाण तालिका",
            "14.": "14. डिलीवरेबल्स चेकलिस्ट",
        },
        "ledger_note": "नोट: 'INFERRED' या 'SUGGESTED' चिह्नित आइटम स्पष्ट पुष्टि के बिना अंतिम कार्यक्षेत्र नहीं हैं।",
        "req_headers": ["कोड", "आवश्यकता और ग्राहक संदर्भ", "मॉड्यूल / प्राथमिकता", "स्थिति"],
        "del_headers": ["अनुमोदन / पूर्ण", "डिलीवरेबल और स्वीकृति मानदंड", "मॉड्यूल / चरण", "लक्ष्य"],
    },
    "es": {
        "subtitle": "CLARITYFLOW // RESUMEN DE ALCANCE",
        "client": "Cliente",
        "domain": "Dominio",
        "status": "Estado",
        "exported": "Exportado",
        "approved_banner": "RESUMEN DE PROYECTO APROBADO (Listo para inicio)",
        "draft_banner": "BORRADOR // NO APROBADO (Quedan decisiones abiertas, supuestos o entregables sin aprobar)",
        "metrics": ["Certeza del alcance", "Confirmados / Inferidos", "Brechas / Riesgos", "Entregables aprobados", "Preguntas abiertas"],
        "not_specified": "No especificado.",
        "sec_titles": {
            "1.": "1. Resumen Ejecutivo",
            "2.": "2. Contexto y Objetivos del Proyecto",
            "3.": "3. Requisitos Confirmados",
            "4.": "4. Requisitos Inferidos y Supuestos",
            "5.": "5. Preguntas de Aclaración Abiertas",
            "6.": "6. Requisitos Funcionales y No Funcionales",
            "7.": "7. Dependencias y Consideraciones de Arquitectura",
            "8.": "8. Alcance y Elementos Fuera de Alcance",
            "9.": "9. Entregables y Criterios de Aceptación",
            "10.": "10. Restricciones, Riesgos y Conflictos",
            "11.": "11. Cronograma y Presupuesto",
            "12.": "12. Próximos Pasos Recomendados",
            "13.": "13. Registro de Trazabilidad de Requisitos",
            "14.": "14. Lista de Verificación de Entregables",
        },
        "ledger_note": "Nota: Los elementos 'INFERRED' o 'SUGGESTED' NO forman parte del alcance confirmado hasta aprobación explícita.",
        "req_headers": ["Código", "Requisito y Cita Original", "Módulo / Prioridad", "Estado"],
        "del_headers": ["Aprobación / Estado", "Entregable y Criterios de Aceptación", "Módulo / Fase", "Meta"],
    },
}


def _detect_script(ch: str) -> str:
    code = ord(ch)
    if 0x0B80 <= code <= 0x0BFF:
        return "tamil"
    if 0x0900 <= code <= 0x097F:
        return "devanagari"
    if code in (0x200C, 0x200D):
        return "joiner"
    return "latin"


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
    deva_reg_path = _FONTS_DIR / "NotoSansDevanagari-Regular.ttf"
    deva_bold_path = _FONTS_DIR / "NotoSansDevanagari-Bold.ttf"

    pdfmetrics.registerFont(TTFont(_FONT_LATIN_REG, str(lat_reg_path)))
    pdfmetrics.registerFont(TTFont(_FONT_LATIN_BOLD, str(lat_bold_path)))

    tam_reg_pua, tam_reg_map = _build_pua_ttf(tam_reg_path, "CFNotoSansTamil_pua.ttf")
    tam_bold_pua, tam_bold_map = _build_pua_ttf(tam_bold_path, "CFNotoSansTamilBold_pua.ttf")
    pdfmetrics.registerFont(TTFont(_FONT_TAMIL_REG, str(tam_reg_pua)))
    pdfmetrics.registerFont(TTFont(_FONT_TAMIL_BOLD, str(tam_bold_pua)))

    deva_reg_pua, deva_reg_map = _build_pua_ttf(deva_reg_path, "CFNotoSansDeva_pua.ttf")
    deva_bold_pua, deva_bold_map = _build_pua_ttf(deva_bold_path, "CFNotoSansDevaBold_pua.ttf")
    pdfmetrics.registerFont(TTFont(_FONT_DEVA_REG, str(deva_reg_pua)))
    pdfmetrics.registerFont(TTFont(_FONT_DEVA_BOLD, str(deva_bold_pua)))

    for key, ttf_path, gid_map in (
        (_FONT_LATIN_REG, lat_reg_path, {}),
        (_FONT_LATIN_BOLD, lat_bold_path, {}),
        (_FONT_TAMIL_REG, tam_reg_path, tam_reg_map),
        (_FONT_TAMIL_BOLD, tam_bold_path, tam_bold_map),
        (_FONT_DEVA_REG, deva_reg_path, deva_reg_map),
        (_FONT_DEVA_BOLD, deva_bold_path, deva_bold_map),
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


def _split_script_runs(text: str) -> list[tuple[str, str]]:
    """Splits text into (substring, script) runs ('tamil' | 'devanagari' | 'latin') preserving cluster order."""
    if not text:
        return []
    first_sc = _detect_script(text[0])
    if first_sc == "joiner":
        first_sc = "latin"
    runs: list[tuple[str, str]] = []
    cur_chars: list[str] = [text[0]]
    cur_sc = first_sc
    for ch in text[1:]:
        sc = _detect_script(ch)
        if sc == "joiner":
            cur_chars.append(ch)
            continue
        if sc == cur_sc or (ch in (" ", "\t") and cur_sc == "latin"):
            cur_chars.append(ch)
        else:
            runs.append(("".join(cur_chars), cur_sc))
            cur_chars = [ch]
            cur_sc = sc
    if cur_chars:
        runs.append(("".join(cur_chars), cur_sc))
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
    for run_text, script in _split_script_runs(text):
        if script == "tamil":
            font_name = _FONT_TAMIL_BOLD if bold else _FONT_TAMIL_REG
        elif script == "devanagari":
            font_name = _FONT_DEVA_BOLD if bold else _FONT_DEVA_REG
        else:
            font_name = _FONT_LATIN_BOLD if bold else _FONT_LATIN_REG
        hb_font, upem, gid_map = _HB_FACES[font_name]
        buf = hb.Buffer()
        buf.add_str(run_text)
        if script == "tamil":
            buf.script = "Taml"
            buf.language = "ta"
            buf.direction = "ltr"
        elif script == "devanagari":
            buf.script = "Deva"
            buf.language = "hi"
            buf.direction = "ltr"
        else:
            buf.guess_segment_properties()
        hb.shape(hb_font, buf)
        scale = font_size / upem
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            gid = info.codepoint
            ch = gid_map.get(gid)
            if not ch:
                ch = " " if gid == 0 else (chr(0xE000 + gid) if script in {"tamil", "devanagari"} else "?")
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


def generate_project_brief_pdf(project: Project, lang: str = "en") -> bytes:
    _ensure_fonts_loaded()
    labels = _PDF_LABELS.get((lang or "en").lower()[:2], _PDF_LABELS["en"])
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
            [(labels["subtitle"], True)],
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
            f"{labels['client']}: {project.client_name or 'N/A'}  |  {labels['domain']}: {project.domain}  |  "
            f"{labels['status']}: {project.status.replace('_', ' ').title()}  |  {labels['exported']}: {exported_at}",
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
        labels["approved_banner"]
        if is_fully_approved
        else labels["draft_banner"]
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
    if getattr(project.brief, "approved_at", None):
        app_ts = project.brief.approved_at.strftime("%Y-%m-%d %H:%M UTC")
        story.append(
            ShapedParagraph(
                f"Scope Approved by {project.brief.approved_by_name or 'Project Owner'} on {app_ts} | "
                f"Project v{project.brief.approved_project_version or project.version} | Brief v{project.brief.version}",
                font_size=8.5,
                leading=12.0,
                text_color=colors.HexColor("#14532D"),
                space_after=8,
            )
        )

    deliv_pct = f"{round(100 * len(approved_delivs) / len(active_delivs))}%" if active_delivs else "N/A"
    metrics_data = [
        [
            ShapedParagraph([(h, True)], font_size=8.0, leading=11.0, text_color=slate_muted, align="left")
            for h in labels["metrics"]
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
        prefix = heading.split(" ", 1)[0]
        if prefix == "11." and "Budget Feasibility Assessment:" not in (content or ""):
            b_eval = BudgetFeasibilityEngine.assess_project(None, project)
            content = (
                f"{content or ''}\n"
                f"Budget Feasibility Assessment: {b_eval['feasibility_status']} | "
                f"Client: {b_eval['client_budget_display']} | Estimated: {b_eval['estimated_range_display']}\n"
                f"Variance: {b_eval['difference_summary']}\n"
                f"Joint Timeline Check: {b_eval['timeline_budget_explanation']}\n"
                f"Note: {b_eval['disclaimer']}"
            ).strip()
        loc_heading = labels["sec_titles"].get(prefix, heading)
        story.append(
            ShapedParagraph(
                [(loc_heading, True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=10,
                space_after=4,
            )
        )
        story.append(
            ShapedParagraph(
                content or labels["not_specified"],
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
                [(labels["sec_titles"]["13."], True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=8,
                space_after=4,
            )
        )
        story.append(
            ShapedParagraph(
                labels["ledger_note"],
                font_size=9.0,
                leading=13.0,
                text_color=slate_muted,
                space_after=8,
            )
        )
        req_rows: list[list] = [
            [ShapedParagraph([(h, True)], font_size=8.5, leading=11.5, text_color=colors.white) for h in labels["req_headers"]]
        ]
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
                [(labels["sec_titles"]["14."], True)],
                font_size=12.0,
                leading=16.0,
                text_color=brand_green,
                space_before=8,
                space_after=4,
            )
        )
        del_rows: list[list] = [
            [ShapedParagraph([(h, True)], font_size=8.5, leading=11.5, text_color=colors.white) for h in labels["del_headers"]]
        ]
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

    # Project Readiness & Contextual Expert Review (kept transparently in brief PDF)
    b_eval_top = BudgetFeasibilityEngine.assess_project(None, project)
    readiness_top, _ = ReadinessIntelligenceEngine.assess_project_readiness(
        db=None,  # safe offline check without expert directory DB query
        project=project,
        budget_assessment=b_eval_top,
        expert_recommendations=[],
    ) if False else ({}, {})
    # Compute full readiness + expert recommendations safely even without live DB session
    ctx_experts = []
    if project.requirements:
        ctx_dict = dict(project.detected_context or {})
        saved_dec = dict(ctx_dict.get("_expert_decisions") or {})
        dom_low = (project.domain or "").lower()
        is_health_dom = any(k in dom_low for k in ("health", "hospital", "clinic", "medical", "pharma", "telehealth"))
        med_hits = (
            [
                r
                for r in project.requirements
                if any(
                    re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", f"{r.title} {r.description}".lower())
                    for k in ("medical record", "medical records", "emr", "ehr", "hipaa", "privacy", "emergency access", "consent")
                )
            ]
            if is_health_dom
            else []
        )
        if med_hits:
            ctx_experts.append(("Healthcare Data Security Specialist", saved_dec.get("healthcare_data_security", "active"), "Handles medical records, clinical privacy, or emergency patient access."))
        sec_hits = [r for r in project.requirements if r.status == "conflicting" or (r.category == "security_compliance" and r.status != "confirmed")]
        if sec_hits and not med_hits:
            ctx_experts.append(("Application Security & Access Control Specialist", saved_dec.get("application_security_review", "active"), "Unresolved access or security/compliance specifications require review."))

    # Always derive readiness cleanly from project state
    reqs_all = list(project.requirements or [])
    conf_cnt = sum(1 for r in reqs_all if r.status in {"confirmed", "client_selected"})
    confl_cnt = sum(1 for r in reqs_all if r.status == "conflicting")
    crit_q_cnt = sum(1 for q in (project.clarifications or []) if q.status == "pending" and q.priority == "critical")
    if confl_cnt > 0 or crit_q_cnt > 0 or conf_cnt == 0 or b_eval_top["feasibility_status"] == "Unrealistic":
        pdf_readiness = "Not ready due to critical unresolved issues"
    elif any(q.status == "pending" for q in (project.clarifications or [])) or b_eval_top["feasibility_status"] == "Underestimated":
        pdf_readiness = "Needs further clarification"
    elif any(q.status in {"deferred", "dismissed"} for q in (project.clarifications or [])) or any(r.status == "inferred" for r in reqs_all):
        pdf_readiness = "Ready with outstanding decisions"
    else:
        pdf_readiness = "Ready for development planning"

    story.append(Spacer(1, 10))
    story.append(
        ShapedParagraph(
            [("15. Project Readiness & Recommended Expert Review", True)],
            font_size=12.0,
            leading=16.0,
            text_color=brand_green,
            space_before=8,
            space_after=4,
        )
    )
    expert_lines = "\n".join(
        f"• {exp_name} ({exp_status}): {exp_reason}" for exp_name, exp_status, exp_reason in ctx_experts
    ) if ctx_experts else "• No urgent specialist escalation triggered for the confirmed requirements."
    story.append(
        ShapedParagraph(
            f"Project Readiness Status: {pdf_readiness}\n{expert_lines}",
            font_size=9.5,
            leading=14.0,
            text_color=brand_navy,
            space_after=6,
        )
    )

    doc.build(story)
    return buffer.getvalue()
