from __future__ import annotations

import io
import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass

from app.core.exceptions import BadRequestError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_EXTRACTED_CHARS = 80_000
ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".csv"}


@dataclass
class ExtractedDocumentResult:
    filename: str
    file_type: str
    page_count: int
    char_count: int
    extracted_text: str
    was_truncated: bool
    detected_timeline: str = ""
    detected_budget: str = ""


class DocumentExtractorService:
    """
    Extracts structured requirement text locally from uploaded PDF, DOCX, TXT, MD, or CSV files
    without calling external third-party APIs.
    """

    @classmethod
    def extract(cls, filename: str, raw_bytes: bytes) -> ExtractedDocumentResult:
        clean_name = (filename or "document").strip() or "document"
        if len(raw_bytes) == 0:
            raise BadRequestError("Uploaded file is empty.")
        if len(raw_bytes) > MAX_UPLOAD_BYTES:
            raise BadRequestError("File exceeds maximum allowed size of 10 MB.")

        lower_name = clean_name.lower()
        ext = ""
        for candidate in ALLOWED_EXTENSIONS:
            if lower_name.endswith(candidate):
                ext = candidate
                break
        if not ext:
            raise BadRequestError(
                "Unsupported file format. Please upload a PDF (.pdf), Word (.docx), or plain text (.txt, .md, .csv) file."
            )

        page_count = 1
        if ext == ".pdf":
            text, page_count = cls._extract_pdf(raw_bytes)
            file_type = "pdf"
        elif ext == ".docx":
            text = cls._extract_docx(raw_bytes)
            file_type = "docx"
        else:
            text = cls._decode_text(raw_bytes)
            file_type = ext.lstrip(".")

        cleaned = cls._normalize_whitespace(text)
        if len(cleaned) < 10:
            raise BadRequestError(
                "No readable text was found in this document. If this is a scanned image-only PDF, please upload a text-selectable PDF or paste the text directly."
            )

        was_truncated = len(cleaned) > MAX_EXTRACTED_CHARS
        final_text = cleaned[:MAX_EXTRACTED_CHARS].strip()

        tl_match = re.search(
            r"\b(?:first\s+(?:version|release)|mvp|deliver(?:ed|y)?|ready|launch)?\s*(?:within|in)\s+"
            r"(\d+(?:\s*(?:-|to|–)\s*\d+)?\s*(?:days?|weeks?|months?))\b",
            final_text,
            flags=re.IGNORECASE,
        )
        bg_match = re.search(
            r"((?:₹|\$|€|£|¥)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|crore|million|m))?"
            r"|\d[\d,]*(?:\.\d+)?\s*(?:lakh|crore|usd|inr|eur|gbp|jpy))",
            final_text,
            flags=re.IGNORECASE,
        )

        return ExtractedDocumentResult(
            filename=clean_name,
            file_type=file_type,
            page_count=page_count,
            char_count=len(final_text),
            extracted_text=final_text,
            was_truncated=was_truncated,
            detected_timeline=tl_match.group(1).strip() if tl_match else "",
            detected_budget=bg_match.group(1).strip() if bg_match else "",
        )

    @staticmethod
    def _extract_pdf(raw_bytes: bytes) -> tuple[str, int]:
        try:
            from pypdf import PdfReader
        except ImportError as exc:
            raise BadRequestError("PDF extraction support is unavailable on this server.") from exc

        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages: list[str] = []
            for page in reader.pages:
                extracted = page.extract_text() or ""
                if extracted.strip():
                    pages.append(extracted.strip())
            return "\n\n".join(pages), len(reader.pages)
        except Exception as exc:
            raise BadRequestError("Could not read PDF file. Ensure it is a valid, uncorrupted PDF.") from exc

    @staticmethod
    def _extract_docx(raw_bytes: bytes) -> str:
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                if "word/document.xml" not in zf.namelist():
                    raise BadRequestError("Invalid DOCX document structure.")
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs: list[str] = []
            for p_elem in root.iter():
                if p_elem.tag.endswith("}p") or p_elem.tag == "p":
                    texts = [
                        t_elem.text
                        for t_elem in p_elem.iter()
                        if (t_elem.tag.endswith("}t") or t_elem.tag == "t") and t_elem.text
                    ]
                    line = "".join(texts).strip()
                    if line:
                        paragraphs.append(line)
            return "\n".join(paragraphs)
        except BadRequestError:
            raise
        except Exception as exc:
            raise BadRequestError("Could not read DOCX file. Ensure it is a valid Word (.docx) document.") from exc

    @staticmethod
    def _decode_text(raw_bytes: bytes) -> str:
        for encoding in ("utf-8-sig", "utf-8", "utf-16", "latin-1"):
            try:
                return raw_bytes.decode(encoding)
            except UnicodeDecodeError:
                continue
        return raw_bytes.decode("utf-8", errors="ignore")

    @staticmethod
    def _normalize_whitespace(text: str) -> str:
        lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.replace("\r\n", "\n").splitlines()]
        compact_lines: list[str] = []
        blank_streak = 0
        for ln in lines:
            if not ln:
                blank_streak += 1
                if blank_streak <= 1:
                    compact_lines.append("")
            else:
                blank_streak = 0
                compact_lines.append(ln)
        return "\n".join(compact_lines).strip()
