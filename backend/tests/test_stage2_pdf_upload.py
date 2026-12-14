"""
Stage 2 PDF / DOCX / TXT document extraction tests verifying:
- Uploaded PDFs have their full requirements text extracted cleanly via pypdf
- Extracted text can be analyzed seamlessly on Stage 2 -> Stage 3
- DOCX and TXT uploads work cleanly
- Unsupported file types and unauthorized project access are rejected
"""
from __future__ import annotations

import io
import zipfile

from reportlab.pdfgen import canvas


def _register(client, email: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "full_name": "PDF Uploader",
            "organization": "DocClinic",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _make_sample_pdf_bytes(lines: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 760
    for ln in lines:
        c.drawString(50, y, ln)
        y -= 20
    c.showPage()
    c.drawString(50, 760, "The system should support online and cash payments within 45 days for ₹2,00,000.")
    c.save()
    return buf.getvalue()


def test_stage2_pdf_docx_extraction_and_analysis_pipeline(client):
    owner_headers = _register(client, "pdf_owner@example.com")
    other_headers = _register(client, "pdf_other@example.com")

    proj = client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={"title": "City Care Hospital", "domain": "Auto-detect"},
    ).json()
    pid = proj["id"]

    # 1. PDF upload & extraction across multiple pages
    pdf_bytes = _make_sample_pdf_bytes(
        [
            "We need a healthcare clinic portal for 5 doctors and 500 patients.",
            "Receptionists should manage patient registration and appointment bookings.",
            "Doctors should view medical records and issue prescriptions.",
        ]
    )
    ex_res = client.post(
        f"/api/v1/projects/{pid}/extract-document",
        headers=owner_headers,
        files={"file": ("clinic_rfp.pdf", pdf_bytes, "application/pdf")},
    )
    assert ex_res.status_code == 200, ex_res.text
    ex_data = ex_res.json()
    assert ex_data["file_type"] == "pdf"
    assert ex_data["page_count"] == 2
    assert "patient registration" in ex_data["extracted_text"].lower()
    assert "online and cash payments" in ex_data["extracted_text"].lower()
    assert "45 days" in ex_data["detected_timeline"].lower()

    # Feed extracted PDF text straight into Stage 2 analysis -> Stage 3
    an_res = client.post(
        f"/api/v1/projects/{pid}/requests",
        headers=owner_headers,
        json={
            "raw_text": ex_data["extracted_text"],
            "target_timeline": ex_data["detected_timeline"],
            "budget_range": ex_data["detected_budget"],
        },
    )
    assert an_res.status_code in (200, 201), an_res.text
    assert an_res.json()["project"]["domain"] == "Healthcare and Hospitals"
    assert an_res.json()["confirmed_count"] >= 3

    # 2. DOCX upload extraction
    docx_buf = io.BytesIO()
    with zipfile.ZipFile(docx_buf, "w") as zf:
        zf.writestr(
            "word/document.xml",
            (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                "<w:body><w:p><w:r><w:t>Dispatchers manage delivery routes and fleet vehicles.</w:t></w:r></w:p></w:body>"
                "</w:document>"
            ),
        )
    docx_res = client.post(
        f"/api/v1/projects/{pid}/extract-document",
        headers=owner_headers,
        files={
            "file": (
                "logistics.docx",
                docx_buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_res.status_code == 200
    assert "delivery routes" in docx_res.json()["extracted_text"].lower()

    # 3. Unsupported file type rejected
    bad_res = client.post(
        f"/api/v1/projects/{pid}/extract-document",
        headers=owner_headers,
        files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert bad_res.status_code == 400

    # 4. Unauthorized user blocked from extracting into someone else's project
    unauth = client.post(
        f"/api/v1/projects/{pid}/extract-document",
        headers=other_headers,
        files={"file": ("clinic_rfp.pdf", pdf_bytes, "application/pdf")},
    )
    assert unauth.status_code in (403, 404)
