"""Admin progress tracker: admins see each application's stage and counts, never answer values, and can nudge."""
from sqlmodel import Session, select

from app.models import Notification, Traveler
from test_applications_api import answer_all, api, start  # noqa: F401 (api is a fixture)


def make_admin(app, email="traveler2@example.com"):
    with Session(app.state.engine) as session:
        traveler = session.exec(select(Traveler).where(Traveler.email == email)).one()
        traveler.role = "admin"
        session.add(traveler)
        session.commit()


def test_only_admins_see_progress(api):
    client, _, headers, _ = api
    assert client.get("/admin/progress", headers=headers[0]).status_code == 403


def test_progress_lists_stage_and_counts_without_answer_values(api):
    client, app, headers, _ = api
    make_admin(app)
    draft = start(client, headers[0])["id"]
    done = start(client, headers[0])["id"]
    answer_all(client, headers[0], done)
    page = client.get("/admin/progress", headers=headers[1]).json()
    rows = {row["application_id"]: row for row in page["rows"]}
    assert rows[draft]["stage"] == "answering" and rows[draft]["answered"] == 0 and rows[draft]["total"] > 0
    assert rows[done]["stage"] == "documents" and rows[done]["answered"] == rows[done]["total"]
    assert rows[done]["traveler_email"] == "traveler1@example.com" and rows[done]["paid"] is False
    assert set(rows[done]) == {"application_id", "traveler_id", "traveler_name", "traveler_email", "title", "destination",
                               "status", "stage", "answered", "total", "uploads", "paid", "updated_at", "stuck"}
    assert page["counts"]["answering"] == 1 and page["counts"]["documents"] == 1


def test_an_admin_nudge_reaches_the_traveler_as_a_fixed_message(api):
    client, app, headers, _ = api
    make_admin(app)
    application_id = start(client, headers[0])["id"]
    response = client.post(f"/admin/progress/{application_id}/nudge", headers=headers[1], json={"kind": "finish_questions"})
    assert response.status_code == 200 and response.json() == {"sent": "finish_questions"}
    assert client.post(f"/admin/progress/{application_id}/nudge", headers=headers[1], json={"kind": "anything"}).status_code == 422
    assert client.post("/admin/progress/missing/nudge", headers=headers[1], json={"kind": "offer_help"}).status_code == 404
    with Session(app.state.engine) as session:
        sent = session.exec(select(Notification).where(Notification.kind == "team_message")).one()
    assert sent.application_id == application_id and sent.link == f"/apply/{application_id}"
    assert sent.message.startswith("Our team noticed your")
