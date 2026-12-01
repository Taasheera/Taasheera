"""Admin progress tracker (Sprint 5 demo): where every application stands, and a way to help.

Admins see each active application's stage and progress counts (questions answered, documents
uploaded, paid) with the traveler's name and email, the same account fields the user list shows.
Never answer values, passport fields or file names. "Stuck" means no change for STUCK_DAYS while
the traveler still has work to do, or an answer that stops the application.

To help, an admin sends one of a few fixed messages to the traveler's notifications (US 28): fixed
sentences, like every other notification, so nothing personal is written into them.
"""
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict
from sqlmodel import Session, func, select

from .admin_api import PREFIX, require_role
from .applications import flow
from .models import Application, ApplicationAnswer, Payment, SupportingDocument, Traveler
from .notifications import application_name, notify

STUCK_DAYS = 3
Stage = Literal["answering", "stopped", "documents", "submitted", "approved", "refused"]
STAGES: dict[str, Stage] = {"DRAFT": "answering", "INELIGIBLE": "stopped", "ANSWERS_COMPLETE": "documents",
                            "SUBMITTED": "submitted", "APPROVED": "approved", "REFUSED": "refused"}
NUDGES = {
    "finish_questions": "Our team noticed your {name} application has questions left. Open it to continue, or ask "
                        "the assistant if a question is unclear.",
    "upload_documents": "Your {name} application is ready for its documents. Open it to upload them and run the check.",
    "offer_help": "Our team is here to help with your {name} application. Open it and use Talk to a person if you're stuck.",
}


class ProgressRow(BaseModel):
    application_id: str
    traveler_id: int
    traveler_name: str
    traveler_email: str
    title: str
    destination: str
    status: str
    stage: Stage
    answered: int
    total: int
    uploads: int
    paid: bool
    updated_at: datetime
    stuck: bool


class ProgressPage(BaseModel):
    rows: list[ProgressRow]
    counts: dict[str, int]


class NudgeSent(BaseModel):
    sent: Literal["finish_questions", "upload_documents", "offer_help"]


class Nudge(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["finish_questions", "upload_documents", "offer_help"]


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def create_admin_progress_router(get_session, current_traveler) -> APIRouter:
    from .auth import check_origin

    admin = require_role(current_traveler, "admin")
    router = APIRouter(prefix=f"{PREFIX}/progress", tags=["Admin"], dependencies=[Depends(admin)])
    SessionDep = Annotated[Session, Depends(get_session)]

    @router.get("", response_model=ProgressPage)
    def progress(session: SessionDep, show: Annotated[Literal["all", "stuck", "active"], Query()] = "active",
                 limit: Annotated[int, Query(ge=1, le=500)] = 200):
        """Every application that isn't archived, newest change first."""
        now = datetime.now(timezone.utc)
        applications = session.exec(select(Application, Traveler).join(Traveler, Traveler.id == Application.traveler_id)
                                    .where(Application.archived_at.is_(None))
                                    .order_by(Application.updated_at.desc()).limit(limit)).all()
        ids = [application.id for application, _ in applications]
        documents = dict(session.exec(select(SupportingDocument.application_id, func.count())
                                      .where(SupportingDocument.application_id.in_(ids))
                                      .group_by(SupportingDocument.application_id)).all()) if ids else {}
        paid = set(session.exec(select(Payment.application_id).where(Payment.application_id.in_(ids),
                                                                      Payment.status == "paid")).all()) if ids else set()
        answers: dict[str, dict] = {}
        for row in session.exec(select(ApplicationAnswer).where(ApplicationAnswer.application_id.in_(ids))).all() if ids else []:
            answers.setdefault(row.application_id, {})[row.question_id] = row.value
        rows, counts = [], {stage: 0 for stage in dict.fromkeys(STAGES.values())}
        counts["stuck"] = 0
        for application, traveler in applications:
            try:
                questionnaire = flow.load_questionnaire(application.questionnaire_id)
                reconciled, _ = flow.reconcile(questionnaire, answers.get(application.id, {}), now.date())
                counted = flow.progress(questionnaire, reconciled)
                answered, total = counted.answered, counted.total
            except KeyError:
                answered, total = 0, 0
            stage = STAGES.get(application.status, "answering")
            updated = _utc(application.updated_at)
            stuck = stage == "stopped" or (stage in ("answering", "documents") and now - updated > timedelta(days=STUCK_DAYS))
            counts[stage] += 1
            counts["stuck"] += stuck
            if show == "stuck" and not stuck:
                continue
            if show == "active" and stage in ("approved", "refused"):
                continue
            rows.append(ProgressRow(application_id=application.id, traveler_id=traveler.id, traveler_name=traveler.name,
                                    traveler_email=traveler.email, title=application_name(application),
                                    destination=application.destination, status=application.status, stage=stage,
                                    answered=answered, total=total, uploads=documents.get(application.id, 0),
                                    paid=application.id in paid, updated_at=updated, stuck=stuck))
        return ProgressPage(rows=rows, counts=counts)

    @router.post("/{application_id}/nudge", response_model=NudgeSent, dependencies=[Depends(check_origin)])
    def nudge(application_id: Annotated[str, Path(max_length=32)], body: Nudge, session: SessionDep):
        """Send the traveler a fixed help message about this application."""
        application = session.get(Application, application_id)
        if application is None or application.archived_at is not None:
            raise HTTPException(404, "Application not found.")
        notify(session, application.traveler_id, "team_message", NUDGES[body.kind].format(name=application_name(application)),
               application_id=application.id, link=f"/apply/{application.id}")
        session.commit()
        return NudgeSent(sent=body.kind)

    return router
