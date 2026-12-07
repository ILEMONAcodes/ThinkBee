"""Live Vertex AI smoke test; run from api/ with python -m scripts.check_vertex_ai."""

import argparse
import asyncio
from pathlib import Path
from uuid import uuid4

import httpx
from google.genai.errors import APIError
from pydantic import BaseModel

from app.core.errors import AppError
from app.modules.assistant.service import AssistantService
from app.modules.scans.schemas import ScanRequest
from app.providers.ai.gemini import AnalysisUnavailable, GeminiProvider
from app.providers.storage.scan_images import ScanPhotoStorage


class ProbeResult(BaseModel):
    connected: bool


class LocalPhotoStorage(ScanPhotoStorage):
    def __init__(self, photo: Path) -> None:
        self.photo = photo

    async def read(self, key: str) -> bytes:
        return await asyncio.to_thread(self.photo.read_bytes)


async def check(photo: Path | None, *, guest: bool = False) -> int:
    provider = GeminiProvider(storage=LocalPhotoStorage(photo) if photo else None)
    print(
        f"Vertex AI: project={provider.settings.google_cloud_project} "
        f"location={provider.settings.google_cloud_location} model={provider.settings.gemini_model}"
    )
    try:
        if guest:
            answer = await AssistantService(provider).answer_guest(
                "What container should I use to store harvested honey?"
            )
            if answer.status != "answered" or not answer.answer:
                print(f"Guest question returned {answer.status}.")
                return 1
            print("Guest question passed structured JSON validation and the safety checks.")
        elif photo:
            result = await provider.analyze_scan(
                ScanRequest(subject="crop", image_keys=["local-probe"], client_id=uuid4())
            )
            if result.status == "unavailable":
                print("Photo check returned unavailable.")
                return 1
            print(f"Photo response passed ScanResult validation: {result.status}.")
        else:
            probe = await provider._generate(
                ProbeResult,
                'This is a farming assistant connectivity test. Return {"connected": true}.',
                [],
            )
            if not probe.connected:
                print("Connectivity check returned false.")
                return 1
            print("Live response passed structured JSON validation.")
        return 0
    except AppError as exc:
        print(f"Guest question failed: {exc.code}. Check the provider reason logged above.")
        return 1
    except (AnalysisUnavailable, OSError) as exc:
        cause = exc.__cause__ or exc
        if isinstance(cause, APIError):
            print(f"Vertex AI rejected the request: HTTP {cause.code}.")
        elif isinstance(cause, httpx.HTTPStatusError):
            print(f"Vertex AI rejected the request: HTTP {cause.response.status_code}.")
        else:
            print(f"Vertex AI check failed: {type(cause).__name__}.")
        print("Check ADC, the enabled API, project IAM, billing and model/location availability.")
        return 1


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--photo", type=Path, help="Optional normalized WebP crop photo.")
    mode.add_argument("--guest", action="store_true", help="Ask a sample guest question.")
    args = parser.parse_args()
    raise SystemExit(asyncio.run(check(args.photo, guest=args.guest)))


if __name__ == "__main__":
    main()
