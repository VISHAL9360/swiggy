import asyncio
import hashlib
import hmac
import secrets
import time
from typing import Dict

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import ROLES, create_access_token, hash_password, verify_password
from app.models.entities import Campus, PickupPoint, Restaurant, User
from app.schemas.api import (
    LoginRequest,
    OtpRequestPayload,
    OtpVerifyPayload,
    RegisterRequest,
    SupabaseExchangeRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

# Server-side hashed OTP store (phone -> {hash, expires_at, attempts, last_sent_at})
_OTP_STORE: Dict[str, Dict[str, object]] = {}


def _normalize_email(raw_email: str) -> str:
    return raw_email.strip().lower()


def _validate_basic_email(email_norm: str) -> None:
    if email_norm.count("@") != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address containing '@'.",
        )
    local, domain = email_norm.split("@", 1)
    if not local or not domain or " " in email_norm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address without spaces.",
        )


def _validate_role_email(email: str, role: str, *, strict_student_gmail: bool = False) -> str:
    """Case-insensitive liberal email validator. Only student signup checks @gmail.com."""
    email_norm = _normalize_email(email)
    _validate_basic_email(email_norm)
    if strict_student_gmail and role == "STUDENT" and not email_norm.endswith("@gmail.com"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Student accounts must use a @gmail.com email address (case-insensitive, e.g., vishal@gmail.com).",
        )
    return email_norm


def _hash_otp(phone: str, otp: str, secret: str) -> str:
    return hmac.new(
        secret.encode("utf-8"),
        f"{phone}:{otp}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    role = payload.role.strip().upper()
    if role not in ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of {ROLES}.")
    if role in ("ADMIN", "RESTAURANT", "GATE_STAFF") and not settings.ALLOW_PRIVILEGED_SIGNUP:
        raise HTTPException(status_code=403, detail=f"Self-registration for {role} is disabled on this server.")

    email_norm = _validate_role_email(payload.email, role, strict_student_gmail=True)

    existing = (
        await db.execute(select(User).where(func.lower(User.email) == email_norm))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Try Login instead.")

    campus_id = payload.campus_id
    preferred_pp_id = None
    restaurant_id = None
    if not campus_id:
        default_campus = (await db.execute(select(Campus).order_by(Campus.created_at.asc()))).scalars().first()
        if default_campus:
            campus_id = default_campus.id
            pps = list(
                (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus_id))).scalars().all()
            )
            if pps:
                if role == "GATE_STAFF":
                    gate_pp = next((p for p in pps if p.mode == "A"), pps[0])
                    preferred_pp_id = gate_pp.id
                else:
                    ext_pp = next((p for p in pps if p.mode == "B"), pps[0])
                    preferred_pp_id = ext_pp.id
            if role == "RESTAURANT":
                rest = (
                    await db.execute(
                        select(Restaurant)
                        .where(Restaurant.campus_id == campus_id, Restaurant.is_active.is_(True))
                        .order_by(Restaurant.name.asc())
                    )
                ).scalars().first()
                restaurant_id = rest.id if rest else None

    pw_hash = await asyncio.to_thread(hash_password, payload.password)
    user = User(
        email=email_norm,
        phone=payload.phone.strip() if payload.phone and payload.phone.strip() else None,
        full_name=payload.full_name.strip(),
        password_hash=pw_hash,
        role=role,
        campus_id=campus_id,
        restaurant_id=restaurant_id,
        preferred_pickup_point_id=preferred_pp_id,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    expected_role = payload.expected_role.strip().upper() if payload.expected_role else None
    if expected_role and expected_role not in ROLES:
        raise HTTPException(status_code=400, detail="Invalid login role specified.")

    # Case-insensitive liberal email lookup across all roles (no rigid domain rejection on login)
    email_norm = _validate_role_email(payload.email, expected_role or "STUDENT", strict_student_gmail=False)

    user = (
        await db.execute(select(User).where(func.lower(User.email) == email_norm))
    ).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=401, detail="No account found for this email. Create an account or check spelling.")

    valid = await asyncio.to_thread(verify_password, payload.password, user.password_hash)
    if not valid:
        raise HTTPException(status_code=401, detail="Incorrect password. Please try again.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled.")
    if expected_role and user.role != expected_role:
        role_names = {
            "STUDENT": "Student",
            "RESTAURANT": "Partner",
            "GATE_STAFF": "Gate Staff",
            "ADMIN": "Admin",
        }
        raise HTTPException(
            status_code=403,
            detail=(
                f"This email belongs to a {role_names.get(user.role, user.role)} account. "
                f"Please switch to the {role_names.get(user.role, user.role)} login portal."
            ),
        )

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/otp/status")
async def otp_status():
    settings = get_settings()
    provider = settings.OTP_PROVIDER.strip().lower()
    configured = provider in ("twilio", "msg91")
    return {
        "configured": configured,
        "provider": provider if configured else ("supabase" if settings.is_supabase_configured else "none"),
        "supabase_configured": settings.is_supabase_configured,
        "resend_cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
    }


@router.post("/supabase/exchange", response_model=TokenResponse)
async def exchange_supabase_token(payload: SupabaseExchangeRequest, db: AsyncSession = Depends(get_db)):
    """Verifies a Supabase Auth access_token (Google OAuth or Phone SMS OTP) server-side and issues a BreakBite JWT."""
    settings = get_settings()
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured on the backend.",
        )

    api_key = settings.SUPABASE_ANON_KEY or settings.SUPABASE_SERVICE_ROLE_KEY
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase API key is missing on the backend.",
        )

    auth_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            res = await client.get(
                auth_url,
                headers={
                    "Authorization": f"Bearer {payload.access_token}",
                    "apikey": api_key,
                },
            )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not verify your login with Supabase Auth. Please retry.",
        )

    if res.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google/SMS login session. Please try again.",
        )

    sb_user = res.json()
    raw_email = (sb_user.get("email") or "").strip().lower()
    raw_phone = (sb_user.get("phone") or "").strip()
    if raw_phone and not raw_phone.startswith("+"):
        raw_phone = f"+{raw_phone}"

    metadata = sb_user.get("user_metadata") or {}
    full_name = (
        metadata.get("full_name")
        or metadata.get("name")
        or (raw_email.split("@")[0].replace(".", " ").title() if raw_email else "")
        or "BreakBite User"
    ).strip()[:120]

    if not raw_email and not raw_phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verified account is missing both email and phone number.",
        )

    # Locate existing BreakBite user by verified email or verified phone
    user = None
    if raw_email:
        user = (
            await db.execute(select(User).where(func.lower(User.email) == raw_email))
        ).scalar_one_or_none()
    if user is None and raw_phone:
        user = (
            await db.execute(select(User).where(User.phone == raw_phone))
        ).scalar_one_or_none()

    if user is not None:
        if not user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")
        if raw_phone and not user.phone:
            phone_taken = (
                await db.execute(select(User.id).where(User.phone == raw_phone))
            ).scalar_one_or_none()
            if phone_taken is None:
                user.phone = raw_phone
                await db.commit()
                await db.refresh(user)
    else:
        requested_role = (payload.role or "STUDENT").strip().upper()
        if requested_role not in ROLES:
            requested_role = "STUDENT"
        if requested_role in ("ADMIN", "RESTAURANT", "GATE_STAFF") and not settings.ALLOW_PRIVILEGED_SIGNUP:
            requested_role = "STUDENT"

        synthetic_email = raw_email
        if not synthetic_email:
            digits = "".join(ch for ch in raw_phone if ch.isdigit())
            synthetic_email = f"phone_{digits}@mobile.breakbite.co"
            # Guard against rare collision
            existing_syn = (
                await db.execute(select(User.id).where(func.lower(User.email) == synthetic_email))
            ).scalar_one_or_none()
            if existing_syn is not None:
                synthetic_email = f"phone_{digits}_{secrets.token_hex(3)}@mobile.breakbite.co"

        campus = (await db.execute(select(Campus).order_by(Campus.created_at.asc()))).scalars().first()
        campus_id = campus.id if campus else None
        preferred_pp_id = None
        restaurant_id = None
        if campus_id:
            pps = list(
                (await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus_id))).scalars().all()
            )
            if pps:
                if requested_role == "GATE_STAFF":
                    preferred_pp_id = next((p.id for p in pps if p.mode == "A"), pps[0].id)
                else:
                    preferred_pp_id = next((p.id for p in pps if p.mode == "B"), pps[0].id)
            if requested_role == "RESTAURANT":
                rest = (
                    await db.execute(
                        select(Restaurant)
                        .where(Restaurant.campus_id == campus_id, Restaurant.is_active.is_(True))
                        .order_by(Restaurant.name.asc())
                    )
                ).scalars().first()
                restaurant_id = rest.id if rest else None

        random_pw_hash = await asyncio.to_thread(hash_password, secrets.token_urlsafe(32))
        user = User(
            email=synthetic_email,
            phone=raw_phone or None,
            full_name=full_name,
            password_hash=random_pw_hash,
            role=requested_role,
            campus_id=campus_id,
            restaurant_id=restaurant_id,
            preferred_pickup_point_id=preferred_pp_id,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/otp/request")
async def request_otp(payload: OtpRequestPayload, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    phone = payload.phone.strip().replace(" ", "")
    provider = settings.OTP_PROVIDER.strip().lower()

    if provider == "unconfigured":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Live SMS OTP is not connected to an SMS gateway yet. "
                "Please login with your @gmail.com email and password, or configure "
                "Twilio Verify / MSG91 / Supabase Phone Auth."
            ),
        )

    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=404,
            detail="No BreakBite student account is linked to this phone number. Create an account first.",
        )

    now = time.monotonic()
    prev = _OTP_STORE.get(phone)
    if prev and (now - float(prev["last_sent_at"])) < settings.OTP_RESEND_COOLDOWN_SECONDS:
        wait_s = int(settings.OTP_RESEND_COOLDOWN_SECONDS - (now - float(prev["last_sent_at"])))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {max(1, wait_s)}s before requesting another OTP.",
        )

    if provider == "twilio":
        if not (settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN and settings.TWILIO_VERIFY_SERVICE_SID):
            raise HTTPException(status_code=503, detail="Twilio Verify credentials are incomplete on the server.")
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                f"https://verify.twilio.com/v2/Services/{settings.TWILIO_VERIFY_SERVICE_SID}/Verifications",
                data={"To": phone, "Channel": "sms"},
                auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
            )
            if res.status_code >= 400:
                raise HTTPException(status_code=502, detail="SMS provider rejected OTP dispatch. Check phone format (+91...).")
        _OTP_STORE[phone] = {"last_sent_at": now, "provider": "twilio"}
        return {
            "sent": True,
            "provider": "twilio",
            "phone": phone,
            "resend_after_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            "message": "Verification code sent via SMS.",
        }

    if provider == "msg91":
        if not (settings.MSG91_AUTH_KEY and settings.MSG91_TEMPLATE_ID):
            raise HTTPException(status_code=503, detail="MSG91 credentials are incomplete on the server.")
        otp_code = f"{secrets.randbelow(900000) + 100000:06d}"
        mobile_digits = phone.lstrip("+")
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                "https://control.msg91.com/api/v5/otp",
                params={"template_id": settings.MSG91_TEMPLATE_ID, "mobile": mobile_digits, "otp": otp_code},
                headers={"authkey": settings.MSG91_AUTH_KEY, "Content-Type": "application/json"},
            )
            if res.status_code >= 400:
                raise HTTPException(status_code=502, detail="MSG91 rejected OTP dispatch. Check phone format and DLT template.")
        _OTP_STORE[phone] = {
            "provider": "msg91",
            "hash": _hash_otp(phone, otp_code, settings.JWT_SECRET),
            "expires_at": now + settings.OTP_TTL_SECONDS,
            "attempts": 0,
            "last_sent_at": now,
        }
        return {
            "sent": True,
            "provider": "msg91",
            "phone": phone,
            "resend_after_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            "message": "Verification code sent via SMS.",
        }

    raise HTTPException(status_code=503, detail=f"Unsupported OTP provider: {provider}.")


@router.post("/otp/verify", response_model=TokenResponse)
async def verify_otp(payload: OtpVerifyPayload, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    phone = payload.phone.strip().replace(" ", "")
    otp = payload.otp.strip()
    provider = settings.OTP_PROVIDER.strip().lower()

    if provider == "unconfigured":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Live SMS OTP is not connected yet. Please login with email and password.",
        )

    if provider == "twilio":
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                f"https://verify.twilio.com/v2/Services/{settings.TWILIO_VERIFY_SERVICE_SID}/VerificationCheck",
                data={"To": phone, "Code": otp},
                auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
            )
            if res.status_code >= 400 or res.json().get("status") != "approved":
                raise HTTPException(status_code=401, detail="Invalid or expired OTP code.")
    else:
        record = _OTP_STORE.get(phone)
        if not record or "hash" not in record:
            raise HTTPException(status_code=401, detail="No active OTP request found. Request a new code.")
        now = time.monotonic()
        if now > float(record["expires_at"]):
            _OTP_STORE.pop(phone, None)
            raise HTTPException(status_code=401, detail="OTP expired. Please request a new code.")
        attempts = int(record["attempts"]) + 1
        record["attempts"] = attempts
        if attempts > settings.OTP_MAX_ATTEMPTS:
            _OTP_STORE.pop(phone, None)
            raise HTTPException(status_code=429, detail="Too many wrong attempts. Request a new OTP.")
        expected_hash = str(record["hash"])
        if not hmac.compare_digest(_hash_otp(phone, otp, settings.JWT_SECRET), expected_hash):
            raise HTTPException(status_code=401, detail="Invalid OTP code.")
        _OTP_STORE.pop(phone, None)

    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="Phone number not linked to any account.")

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)
