"""Google Cloud ADC and explicit Vertex AI client configuration."""

from functools import lru_cache
from typing import cast

import google.auth
from google import genai
from google.auth.credentials import Credentials
from google.genai import types

from app.core.config import Settings

SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]


@lru_cache(maxsize=8)
def _credentials(project: str, path: str) -> Credentials:
    # Settings reads .env without modifying os.environ; load its path explicitly.
    if path:
        # google-auth does not annotate its file loader.
        credentials, _ = google.auth.load_credentials_from_file(  # type: ignore[no-untyped-call]
            path, scopes=SCOPES, quota_project_id=project
        )
    else:
        credentials, _ = google.auth.default(scopes=SCOPES, quota_project_id=project)
    return cast(Credentials, credentials)


def create_vertex_client(settings: Settings) -> genai.Client:
    """Called off the event loop; the SDK owns token refresh and HTTP transport."""
    return genai.Client(
        vertexai=True,
        project=settings.google_cloud_project,
        location=settings.google_cloud_location,
        credentials=_credentials(
            settings.google_cloud_project, settings.google_application_credentials
        ),
        http_options=types.HttpOptions(
            api_version="v1", timeout=25_000, retry_options=types.HttpRetryOptions(attempts=1)
        ),
    )
