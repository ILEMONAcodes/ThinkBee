from io import BytesIO
from unittest.mock import Mock
from uuid import uuid4

import httpx
import pytest
from PIL import Image

from app.core.config import Settings
from app.main import create_app
from app.modules.auth.service import get_current_user_id
from app.providers.storage import scan_images
from app.providers.storage.scan_images import InvalidScanPhoto, ScanPhotoStorage


@pytest.fixture
def storage_client(monkeypatch: pytest.MonkeyPatch) -> tuple[ScanPhotoStorage, Mock, Settings]:
    settings = Settings(_env_file=None, s3_access_key="test-key", s3_secret_key="test-secret")
    client = Mock()  # boto3 clients expose close(), but do not support `with client`.
    monkeypatch.setattr(scan_images, "get_settings", lambda: settings)
    monkeypatch.setattr(ScanPhotoStorage, "_client", lambda self, settings: client)
    return ScanPhotoStorage(), client, settings


@pytest.mark.parametrize("fails", [False, True])
async def test_upload_route_uses_and_closes_s3_client(
    storage_client: tuple[ScanPhotoStorage, Mock, Settings],
    fails: bool,
    caplog: pytest.LogCaptureFixture,
) -> None:
    storage, client, settings = storage_client
    if fails:
        client.put_object.side_effect = RuntimeError("storage request failed")
    owner = uuid4()
    application = create_app()
    application.dependency_overrides[get_current_user_id] = lambda: owner
    application.dependency_overrides[ScanPhotoStorage] = lambda: storage
    encoded = BytesIO()
    image = Image.new("RGB", (16, 16))
    exif = image.getexif()
    exif[0x010E] = "private metadata"
    image.save(encoded, "PNG", exif=exif)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(application), base_url="http://test"
    ) as browser:
        response = await browser.post("/api/v1/scans/photos", content=encoded.getvalue())
    assert response.status_code == (503 if fails else 201)
    client.close.assert_called_once_with()
    if fails:
        assert response.json() == {"detail": "Photo storage unavailable"}
        assert "Scan photo upload failed (RuntimeError)" in caplog.text
        assert "storage request failed" not in caplog.text
    else:
        key = response.json()["key"]
        assert key.startswith(f"scans/{owner}/")
        uploaded = client.put_object.call_args.kwargs
        assert uploaded["Bucket"] == settings.s3_bucket
        assert uploaded["Key"] == key
        assert uploaded["ContentType"] == "image/webp"
        with Image.open(BytesIO(uploaded["Body"])) as normalized:
            assert normalized.format == "WEBP"
            assert not normalized.getexif()


async def test_read_closes_client_and_body(
    storage_client: tuple[ScanPhotoStorage, Mock, Settings],
) -> None:
    storage, client, _ = storage_client
    body = BytesIO(b"normalized webp")
    client.get_object.return_value = {"Body": body, "ContentType": "image/webp"}
    assert await storage.read("private-photo") == b"normalized webp"
    assert body.closed
    client.close.assert_called_once_with()


@pytest.mark.parametrize("content_type,size", [("image/jpeg", 10), ("image/webp", 2_000_001)])
async def test_read_validation_failure_closes_client_and_body(
    storage_client: tuple[ScanPhotoStorage, Mock, Settings], content_type: str, size: int
) -> None:
    storage, client, _ = storage_client
    body = BytesIO(b"x" * size)
    client.get_object.return_value = {"Body": body, "ContentType": content_type}
    with pytest.raises(InvalidScanPhoto):
        await storage.read("private-photo")
    assert body.closed
    client.close.assert_called_once_with()


@pytest.mark.parametrize("fails", [False, True])
async def test_account_photo_deletion_closes_client(
    storage_client: tuple[ScanPhotoStorage, Mock, Settings], fails: bool
) -> None:
    storage, client, settings = storage_client
    owner = uuid4()
    key = f"scans/{owner}/photo.webp"
    client.get_paginator.return_value.paginate.return_value = [{"Contents": [{"Key": key}]}]
    client.delete_objects.return_value = {"Errors": [{"Code": "Denied"}]} if fails else {}
    if fails:
        with pytest.raises(RuntimeError):
            await storage.purge_account(owner, settings)
    else:
        await storage.purge_account(owner, settings)
    client.get_paginator.return_value.paginate.assert_called_once_with(
        Bucket=settings.s3_bucket, Prefix=f"scans/{owner}/"
    )
    client.delete_objects.assert_called_once_with(
        Bucket=settings.s3_bucket, Delete={"Objects": [{"Key": key}], "Quiet": True}
    )
    client.close.assert_called_once_with()
