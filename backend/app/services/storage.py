import uuid
from typing import Dict

import httpx
from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings, sanitize_log_message

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}
MAX_IMAGE_BYTES = 3 * 1024 * 1024  # 3 MB


async def upload_menu_item_image(item_id: str, file: UploadFile) -> Dict[str, str]:
    """
    Uploads a menu photo through FastAPI using SUPABASE_SERVICE_ROLE_KEY to bucket 'menu-images'.
    Falls back cleanly with SIMULATED label if Supabase Storage credentials are not configured.
    """
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Upload JPEG, PNG, or WebP.",
        )

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image must be non-empty and under 3 MB.",
        )

    ext = ALLOWED_IMAGE_TYPES[file.content_type]
    object_path = f"{item_id}/{uuid.uuid4().hex[:10]}.{ext}"
    settings = get_settings()

    if settings.has_supabase_storage:
        bucket = settings.SUPABASE_STORAGE_BUCKET
        base_url = settings.SUPABASE_URL.rstrip("/")
        upload_url = f"{base_url}/storage/v1/object/{bucket}/{object_path}"
        headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
            "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            "Content-Type": file.content_type,
            "x-upsert": "true",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(upload_url, content=raw_bytes, headers=headers)
                resp.raise_for_status()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Supabase Storage upload error: {sanitize_log_message(str(exc))}",
            ) from exc

        public_url = f"{base_url}/storage/v1/object/public/{bucket}/{object_path}"
        return {
            "image_url": public_url,
            "storage_mode": "SUPABASE_STORAGE",
            "bucket": bucket,
        }

    # Offline fallback when Supabase env vars are not yet populated
    return {
        "image_url": f"https://placehold.co/320x240/FFF1EA/FF5200?text=BreakBite+SKU",
        "storage_mode": "SIMULATED",
        "bucket": settings.SUPABASE_STORAGE_BUCKET,
    }
