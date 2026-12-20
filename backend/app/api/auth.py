from typing import Dict
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import ROLES, create_access_token, hash_password, verify_password
from app.models.entities import Campus, PickupPoint, User
from app.schemas.api import (
    LoginRequest,
    OtpRequestPayload,
    OtpVerifyPayload,
    RegisterRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

# In-memory simulated OTP store for phone login demo
_SIMULATED_OTP_STORE: Dict[str, str] = {}


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    role = payload.role.upper()
    if role not in ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of {ROLES}.")
    if role == "ADMIN":
        raise HTTPException(status_code=403, detail="Self-registration as ADMIN is disabled.")

    existing = (await db.execute(select(User).where(User.email == payload.email.lower()))).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    campus_id = payload.campus_id
    preferred_pp_id = None
    if not campus_id:
        default_campus = (await db.execute(select(Campus).order_by(Campus.created_at.asc()))).scalars().first()
        if default_campus:
            campus_id = default_campus.id
            pp = (
                await db.execute(select(PickupPoint).where(PickupPoint.campus_id == campus_id))
            ).scalars().first()
            preferred_pp_id = pp.id if pp else None

    user = User(
        email=payload.email.lower(),
        phone=payload.phone,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=role,
        campus_id=campus_id,
        preferred_pickup_point_id=preferred_pp_id,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.email == payload.email.lower()))).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled.")

    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/otp/request")
async def request_simulated_otp(payload: OtpRequestPayload, db: AsyncSession = Depends(get_db)):
    user = (await db.execute(select(User).where(User.phone == payload.phone.strip()))).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=404,
            detail="No BreakBite account found for this phone number. Try +919876543210 or register first.",
        )
    demo_otp = "123456"
    _SIMULATED_OTP_STORE[payload.phone.strip()] = demo_otp
    return {
        "sent": True,
        "adapter_label": "SIMULATED",
        "phone": payload.phone.strip(),
        "demo_otp": demo_otp,
        "message": "Simulated OTP generated (123456). No external SMS gateway called.",
    }


@router.post("/otp/verify", response_model=TokenResponse)
async def verify_simulated_otp(payload: OtpVerifyPayload, db: AsyncSession = Depends(get_db)):
    phone = payload.phone.strip()
    expected = _SIMULATED_OTP_STORE.get(phone, "123456")
    if payload.otp.strip() != expected:
        raise HTTPException(status_code=401, detail="Invalid simulated OTP code. Use 123456.")

    user = (await db.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=404, detail="Phone number not linked to any user.")

    _SIMULATED_OTP_STORE.pop(phone, None)
    token = create_access_token(user.id, user.email, user.role)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)
