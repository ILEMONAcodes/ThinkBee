from collections.abc import Iterator
from pathlib import Path
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from google.auth.exceptions import DefaultCredentialsError, RefreshError
from google.genai import errors, types
from pydantic import ValidationError

from app.core.config import Settings
from app.modules.assistant.schemas import QuestionRequest
from app.modules.scans.schemas import ScanRequest
from app.providers.ai import gemini, vertex_auth
from app.providers.ai.gemini import AnalysisUnavailable, GeminiProvider
from app.providers.ai.mock import MockAIProvider
from app.providers.storage.scan_images import ScanPhotoStorage


@pytest.fixture(autouse=True)
def isolated_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in (
        "GOOGLE_CLOUD_PROJECT",
        "GCP_PROJECT_ID",
        "GOOGLE_CLOUD_LOCATION",
        "VERTEX_LOCATION",
        "GOOGLE_APPLICATION_CREDENTIALS",
        "GEMINI_MODEL",
    ):
        monkeypatch.delenv(name, raising=False)
    vertex_auth._credentials.cache_clear()
    yield
    vertex_auth._credentials.cache_clear()


def test_defaults_match_verified_vertex_model_and_region() -> None:
    settings = Settings(_env_file=None)
    assert settings.google_cloud_project == "thinkbee1"
    assert settings.google_cloud_location == "global"
    assert settings.gemini_model == "gemini-3.8-flash"


def test_aliases_and_canonical_precedence(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GCP_PROJECT_ID", "alias-project")
    monkeypatch.setenv("VERTEX_LOCATION", "global")
    settings = Settings(_env_file=None)
    assert settings.google_cloud_project == "alias-project"
    assert settings.google_cloud_location == "global"
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "canonical-project")
    monkeypatch.setenv("GOOGLE_CLOUD_LOCATION", "us-central1")
    settings = Settings(_env_file=None)
    assert settings.google_cloud_project == "canonical-project"
    assert settings.google_cloud_location == "us-central1"


@pytest.mark.parametrize("field", ["GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION"])
def test_endpoint_settings_reject_path_injection(
    field: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(field, "wrong/path")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_sdk_explicitly_uses_vertex_adc_and_project(monkeypatch: pytest.MonkeyPatch) -> None:
    credentials = Mock()
    discover = Mock(return_value=(credentials, "unrelated-project"))
    build = Mock()
    monkeypatch.setattr("google.auth.default", discover)
    monkeypatch.setattr("app.providers.ai.vertex_auth.genai.Client", build)
    settings = Settings(_env_file=None)
    vertex_auth.create_vertex_client(settings)
    discover.assert_called_once_with(scopes=vertex_auth.SCOPES, quota_project_id="thinkbee1")
    kwargs = build.call_args.kwargs
    assert kwargs["vertexai"] is True
    assert kwargs["project"] == "thinkbee1"
    assert kwargs["location"] == "global"
    assert kwargs["credentials"] is credentials
    assert "api_key" not in kwargs
    assert kwargs["http_options"].api_version == "v1"
    assert kwargs["http_options"].retry_options.attempts == 1


def test_credential_path_loaded_from_dotenv(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("GOOGLE_APPLICATION_CREDENTIALS=./vertex-key.json\n")
    credentials = Mock()
    load = Mock(return_value=(credentials, "thinkbee1"))
    build = Mock()
    monkeypatch.setattr("google.auth.load_credentials_from_file", load)
    monkeypatch.setattr("app.providers.ai.vertex_auth.genai.Client", build)
    settings = Settings(_env_file=env_file)
    vertex_auth.create_vertex_client(settings)
    vertex_auth.create_vertex_client(settings)
    load.assert_called_once_with(
        "./vertex-key.json", scopes=vertex_auth.SCOPES, quota_project_id="thinkbee1"
    )
    assert build.call_args.kwargs["credentials"] is credentials


class PhotoStorage(ScanPhotoStorage):
    async def read(self, key: str) -> bytes:
        return b"normalized-webp-photo"


def provider(monkeypatch: pytest.MonkeyPatch, generate: AsyncMock) -> GeminiProvider:
    monkeypatch.setattr(gemini, "get_settings", lambda: Settings(_env_file=None))
    async_client = Mock()
    async_client.models.generate_content = generate
    context = Mock()
    context.__aenter__ = AsyncMock(return_value=async_client)
    context.__aexit__ = AsyncMock(return_value=False)
    client = Mock(aio=context)
    monkeypatch.setattr(gemini, "create_vertex_client", Mock(return_value=client))
    return GeminiProvider(PhotoStorage())


def response(text: str) -> types.GenerateContentResponse:
    return types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(
                    parts=[
                        types.Part(thought=True, text="private reasoning"),
                        types.Part(text=text),
                    ]
                )
            )
        ]
    )


async def test_scan_preserves_payload_schema_and_safety(monkeypatch: pytest.MonkeyPatch) -> None:
    req = ScanRequest(subject="crop", image_keys=["private-photo"], client_id=uuid4())
    output = await MockAIProvider().analyze_scan(req)
    output.overall_confidence = "low"
    generate = AsyncMock(return_value=response(output.model_dump_json()))
    result = await provider(monkeypatch, generate).analyze_scan(req)
    kwargs = generate.call_args.kwargs
    assert kwargs["model"] == "gemini-3.8-flash"
    assert kwargs["contents"][0].role == "user"
    image = kwargs["contents"][0].parts[1].inline_data
    assert image.mime_type == "image/webp"
    assert image.data == b"normalized-webp-photo"
    config = kwargs["config"]
    assert config.system_instruction == gemini.SYSTEM_PROMPT
    assert config.response_mime_type == "application/json"
    assert isinstance(config.response_schema, dict)
    assert config.response_schema["properties"]["likely_causes"]
    assert result.label_notice == gemini.LABEL_NOTICE
    assert result.expert_referral == gemini.EXPERT_NOTICE
    assert result.weather_relevance is None
    assert generate.await_count == 1


@pytest.mark.parametrize("failure", ["invalid_json", "unsafe_claim", "empty_response"])
async def test_invalid_or_unsafe_output_retried_once(
    monkeypatch: pytest.MonkeyPatch, failure: str
) -> None:
    req = ScanRequest(subject="crop", image_keys=["photo"], client_id=uuid4())
    output = await MockAIProvider().analyze_scan(req)
    output.observations = ["Definitely a confirmed diagnosis"]
    text = "not json" if failure == "invalid_json" else output.model_dump_json()
    result = types.GenerateContentResponse() if failure == "empty_response" else response(text)
    generate = AsyncMock(return_value=result)
    with pytest.raises(AnalysisUnavailable) as raised:
        await provider(monkeypatch, generate).analyze_scan(req)
    assert raised.value.reason == (
        "unsafe_output" if failure == "unsafe_claim" else "invalid_output"
    )
    assert raised.value.provider_status is None
    assert generate.await_count == 2


@pytest.mark.parametrize("status", [401, 403, 404, 429, 503])
async def test_sdk_errors_keep_unavailable_contract(
    monkeypatch: pytest.MonkeyPatch, status: int
) -> None:
    generate = AsyncMock(side_effect=errors.APIError(status, {"error": {"message": "unavailable"}}))
    with pytest.raises(AnalysisUnavailable) as raised:
        await provider(monkeypatch, generate).answer_question(QuestionRequest(text="Check leaves?"))
    assert raised.value.reason == "provider_unavailable"
    assert raised.value.provider_status == status
    assert generate.await_count == 1


# google-auth exception constructors lack annotations.
@pytest.mark.parametrize(
    "error",
    [
        DefaultCredentialsError("missing ADC"),  # type: ignore[no-untyped-call]
        RefreshError("refresh failed"),  # type: ignore[no-untyped-call]
        TimeoutError(),
    ],
)
async def test_authentication_failures_are_unavailable(
    monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    ai = provider(monkeypatch, AsyncMock())
    monkeypatch.setattr(gemini, "create_vertex_client", Mock(side_effect=error))
    with pytest.raises(AnalysisUnavailable) as raised:
        await ai.answer_question(QuestionRequest(text="Check leaves?"))
    assert raised.value.reason == "credentials_unavailable"


async def test_retry_recovers_valid_output(monkeypatch: pytest.MonkeyPatch) -> None:
    req = QuestionRequest(text="How do I check crop leaves?")
    output = await MockAIProvider().answer_question(req)
    output.answer = "Look at both sides of the leaves."
    output.next_steps = ["Photograph visible damage."]
    output.warnings = []
    output.confidence = "low"
    generate = AsyncMock(side_effect=[response("not json"), response(output.model_dump_json())])
    result = await provider(monkeypatch, generate).answer_question(req)
    assert generate.await_count == 2
    assert result.answer == output.answer
    assert result.weather_summary is None
    assert gemini.EXPERT_NOTICE in result.warnings


async def test_stream_preserves_validated_answer(monkeypatch: pytest.MonkeyPatch) -> None:
    ai = provider(monkeypatch, AsyncMock())
    req = QuestionRequest(text="How do I check crop leaves?")
    answer = await MockAIProvider().answer_question(req)
    monkeypatch.setattr(ai, "answer_question", AsyncMock(return_value=answer))
    assert [chunk async for chunk in ai.stream_answer(req)] == [answer.answer]


async def test_sdk_transport_failure_is_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    generate = AsyncMock(side_effect=ConnectionError("transport failed"))
    with pytest.raises(AnalysisUnavailable):
        await provider(monkeypatch, generate).answer_question(QuestionRequest(text="Check leaves?"))
    assert generate.await_count == 1


async def test_real_sdk_sends_task_literal_as_vertex_enum(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import json

    import httpx2
    from google import genai
    from google.oauth2.credentials import Credentials

    req = ScanRequest(subject="crop", image_keys=["private-photo"], client_id=uuid4())
    output = await MockAIProvider().analyze_scan(req)
    seen = []

    def handle(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        body = json.loads(request.content)
        assert request.url.host == "aiplatform.googleapis.com"
        task = body["generationConfig"]["responseSchema"]["properties"]["task"]
        assert task["enum"] == ["scan_analysis"]
        assert "const" not in task
        return httpx2.Response(
            200,
            json={
                "candidates": [
                    {"content": {"role": "model", "parts": [{"text": output.model_dump_json()}]}}
                ]
            },
        )

    http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handle))
    sdk = genai.Client(
        vertexai=True,
        project="thinkbee1",
        location="global",
        # google-auth's token credential constructor has no type annotations.
        credentials=Credentials(token="test-token"),  # type: ignore[no-untyped-call]
        http_options=types.HttpOptions(
            api_version="v1",
            httpx_async_client=http_client,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )
    monkeypatch.setattr(gemini, "create_vertex_client", lambda _: sdk)
    monkeypatch.setattr(gemini, "get_settings", lambda: Settings(_env_file=None))
    result = await GeminiProvider(PhotoStorage()).analyze_scan(req)
    sdk.close()
    assert len(seen) == 1
    assert result.task == "scan_analysis"
    assert result.status == "completed"
