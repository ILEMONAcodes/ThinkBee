from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from app.modules.assistant.router import get_assistant_service
from app.modules.assistant.schemas import AnswerResult, QuestionRequest
from app.modules.assistant.service import AssistantService
from app.modules.scans.router import get_assistant_service as scan_assistant
from app.modules.scans.router import get_scan_service
from app.modules.scans.service import ScanService
from app.providers.ai.gemini import AnalysisUnavailable
from app.providers.ai.mock import MockAIProvider
from tests.conftest import AccountClients


class RecordingAI(MockAIProvider):
    def __init__(self) -> None:
        self.questions: list[str] = []
        self.fail = False

    async def answer_question(self, req: QuestionRequest) -> AnswerResult:
        self.questions.append(req.text)
        if self.fail:
            raise AnalysisUnavailable("provider_unavailable", 503)
        return await super().answer_question(req)


def configure(clients: AccountClients) -> RecordingAI:
    provider = RecordingAI()
    clients.app.dependency_overrides[get_assistant_service] = lambda: AssistantService(provider)
    clients.app.dependency_overrides[scan_assistant] = lambda: AssistantService(provider)
    clients.app.dependency_overrides[get_scan_service] = lambda: ScanService(provider)
    return provider


async def test_general_conversation_persists_context_and_idempotency(
    account_clients: AccountClients,
) -> None:
    clients = account_clients
    provider = configure(clients)
    client_id = str(uuid4())
    created = await clients.owner.post("/api/v1/assistant/threads", json={"client_id": client_id})
    assert created.status_code == 201
    thread_id = created.json()["id"]
    assert thread_id == client_id
    repeat = await clients.owner.post("/api/v1/assistant/threads", json={"client_id": client_id})
    assert repeat.json() == created.json()
    path = f"/api/v1/assistant/threads/{thread_id}/messages"
    body = {"text": "My cassava leaves have small holes", "client_id": str(uuid4())}
    answer = await clients.owner.post(path, json=body)
    assert answer.status_code == 200
    assert (await clients.owner.post(path, json=body)).json() == answer.json()
    assert len(provider.questions) == 1
    assert (
        await clients.owner.post(path, json={**body, "text": "Different request"})
    ).status_code == 409
    follow = await clients.owner.post(
        path, json={"text": "What about the underside?", "client_id": str(uuid4())}
    )
    assert follow.status_code == 200
    assert "My cassava leaves have small holes" in provider.questions[-1]
    assert answer.json()["answer"] in provider.questions[-1]
    history = (await clients.owner.get(path)).json()
    assert [row["role"] for row in history] == ["user", "assistant", "user", "assistant"]
    assert history[1]["result"] == answer.json()
    assert (await clients.other.get(path)).status_code == 404
    assert (await clients.other.post(path, json=body)).status_code == 404
    assert (await clients.other.get("/api/v1/assistant/threads")).json() == []
    latest = (await clients.owner.get(path + "?limit=2")).json()
    earlier = (await clients.owner.get(path + f"?before={latest[0]['id']}&limit=2")).json()
    assert [row["id"] for row in earlier + latest] == [row["id"] for row in history]


async def test_failed_question_is_saved_and_retried_once(
    account_clients: AccountClients, caplog: pytest.LogCaptureFixture
) -> None:
    clients = account_clients
    provider = configure(clients)
    thread = (await clients.owner.post("/api/v1/assistant/threads", json={})).json()
    path = f"/api/v1/assistant/threads/{thread['id']}/messages"
    body = {"text": "private farmer question", "client_id": str(uuid4())}
    provider.fail = True
    assert (await clients.owner.post(path, json=body)).status_code == 503
    history = (await clients.owner.get(path)).json()
    assert len(history) == 1 and history[0]["state"] == "failed"
    assert "private farmer question" not in caplog.text
    provider.fail = False
    assert (await clients.owner.post(path, json=body)).status_code == 200
    assert (await clients.owner.post(path, json=body)).status_code == 200
    assert len((await clients.owner.get(path)).json()) == 2
    assert len(provider.questions) == 2


async def test_scan_has_one_conversation_and_original_result(
    account_clients: AccountClients,
) -> None:
    clients = account_clients
    provider = configure(clients)
    user = (await clients.owner.get("/api/v1/me")).json()["id"]
    scan = (
        await clients.owner.post(
            "/api/v1/scans",
            json={
                "subject": "crop",
                "image_keys": [f"scans/{user}/{uuid4().hex}.webp"],
                "client_id": str(uuid4()),
            },
        )
    ).json()
    path = f"/api/v1/scans/{scan['id']}"
    original = (await clients.owner.get(path)).json()
    thread = (await clients.owner.post(path + "/conversation")).json()
    assert (await clients.owner.post(path + "/conversation")).json() == thread
    assert (await clients.other.post(path + "/conversation")).status_code == 404
    body = {"text": "Is this getting worse?", "client_id": str(uuid4())}
    assert (await clients.owner.post(path + "/chat", json=body)).status_code == 200
    assert "SCAN CONTEXT" in provider.questions[-1]
    assert "Check the product label" in provider.questions[-1]
    messages = await clients.owner.get(f"/api/v1/assistant/threads/{thread['id']}/messages")
    assert len(messages.json()) == 2
    assert (await clients.owner.get(path)).json()["result"] == original["result"]
    assert (
        await clients.owner.post(path + "/chat", json={**body, "thread_id": str(uuid4())})
    ).status_code == 422


async def test_logs_require_confirmation_and_ownership(account_clients: AccountClients) -> None:
    clients = account_clients
    configure(clients)
    body = {
        "client_id": str(uuid4()),
        "title": "Observed leaf edges",
        "note": "No treatment applied",
        "type": "observation",
        "occurred_at": "2026-11-30T08:00:00Z",
    }
    assert (await clients.owner.post("/api/v1/records", json=body)).status_code == 422
    assert (
        await clients.owner.post("/api/v1/records", json={**body, "confirmed": False})
    ).status_code == 422
    saved = await clients.owner.post("/api/v1/records", json={**body, "confirmed": True})
    assert saved.status_code == 201
    assert saved.json()["status"] == "saved"
    assert (
        await clients.owner.post("/api/v1/records", json={**body, "confirmed": True})
    ).json() == saved.json()
    path = f"/api/v1/records/{saved.json()['id']}"
    assert (await clients.other.get(path)).status_code == 404
    assert (await clients.other.put(path, json={**body, "confirmed": True})).status_code == 404
    assert (await clients.other.delete(path)).status_code == 404
    assert (await clients.other.get("/api/v1/records")).json() == []
    edited = await clients.owner.put(
        path, json={**body, "confirmed": True, "note": "Observed again"}
    )
    assert edited.json()["note"] == "Observed again"
    assert len((await clients.owner.get("/api/v1/records")).json()) == 1
    assert (
        await clients.owner.post(
            "/api/v1/records",
            json={**body, "client_id": str(uuid4()), "confirmed": True, "scan_id": str(uuid4())},
        )
    ).status_code == 422


async def test_deleting_account_removes_logs_and_conversations(
    account_clients: AccountClients, database_engine: AsyncEngine
) -> None:
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.db.models import AssistantMessage, AssistantThread
    from app.modules.records.models import Record

    clients = account_clients
    configure(clients)
    thread = (await clients.owner.post("/api/v1/assistant/threads", json={})).json()
    await clients.owner.post(
        f"/api/v1/assistant/threads/{thread['id']}/messages",
        json={"text": "A private question", "client_id": str(uuid4())},
    )
    await clients.owner.post(
        "/api/v1/records",
        json={
            "client_id": str(uuid4()),
            "title": "A private log",
            "note": "Observed leaves",
            "type": "observation",
            "occurred_at": "2026-11-30T08:00:00Z",
            "confirmed": True,
        },
    )
    assert (await clients.owner.delete("/api/v1/me")).status_code == 202
    async with async_sessionmaker(database_engine)() as db:
        for model in (Record, AssistantThread, AssistantMessage):
            assert await db.scalar(select(func.count()).select_from(model)) == 0


async def test_timeline_pages_scans_and_logs_in_one_date_order(
    account_clients: AccountClients,
) -> None:
    clients = account_clients
    configure(clients)
    user = (await clients.owner.get("/api/v1/me")).json()["id"]
    scan = (
        await clients.owner.post(
            "/api/v1/scans",
            json={
                "subject": "hive",
                "client_id": str(uuid4()),
                "image_keys": [f"scans/{user}/{uuid4().hex}.webp"],
            },
        )
    ).json()
    for date in ("2020-01-01T08:00:00Z", "2021-01-01T08:00:00Z"):
        await clients.owner.post(
            "/api/v1/records",
            json={
                "client_id": str(uuid4()),
                "title": "Old observation",
                "note": "An observation",
                "type": "observation",
                "occurred_at": date,
                "confirmed": True,
            },
        )
    cursor = None
    entries = []
    while True:
        path = "/api/v1/records/timeline?limit=1" + (f"&cursor={cursor}" if cursor else "")
        response = await clients.owner.get(path)
        assert response.status_code == 200
        page = response.json()
        entries.extend(page["items"])
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert len(entries) == 3
    assert entries[0]["scan"]["id"] == scan["id"]
    assert entries[1]["record"]["occurred_at"].startswith("2021")
    assert entries[2]["record"]["occurred_at"].startswith("2020")
    assert (await clients.other.get("/api/v1/records/timeline")).json()["items"] == []
    assert (
        await clients.other.get(f"/api/v1/records/timeline?cursor=scan:{scan['id']}")
    ).status_code == 404
