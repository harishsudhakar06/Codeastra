from app.services.nlp.intelligence_pipeline import IntelligencePipeline


def test_nlp_pipeline_detects_domain_ambiguity_conflicts_and_never_confirms_suggestions() -> None:
    pipeline = IntelligencePipeline()
    raw_text = (
        "Build a HIPAA patient clinic portal where doctors review records.\n"
        "Patients should access everything with no login, while having a role-based admin dashboard.\n"
        "Make the interface fast, modern, and seamless."
    )

    output = pipeline.run(project_title="Clinic Intake", raw_text=raw_text)

    assert output.domain == "Healthcare & Clinical Systems"
    statuses = {req.status for req in output.requirements}
    assert "conflicting" in statuses
    assert "ambiguous" in statuses
    assert "suggested" in statuses

    # System suggestions must NEVER be marked confirmed
    for req in output.requirements:
        if req.source == "system_suggested":
            assert req.status in {"suggested", "missing"}

    assert len(output.questions) >= 2
    assert 5 <= output.certainty_score <= 95
