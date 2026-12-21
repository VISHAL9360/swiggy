import json
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.swiggy_mcp import get_swiggy_mcp_client
from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Hold, Slot, User
from app.schemas.api import HoldCreateRequest, HoldOut
from app.services.capacity import create_atomic_hold, expire_stale_holds_for_slot, release_hold

router = APIRouter(prefix="/api/v1/holds", tags=["holds"])


async def _serialize_hold(hold: Hold) -> HoldOut:
    items = json.loads(hold.items_json or "[]")
    subtotal = float(hold.subtotal)
    mcp = get_swiggy_mcp_client()
    cart_quote = await mcp.build_cart(hold.user_id, hold.restaurant_id, items)
    coupon_quote = await mcp.apply_coupon(subtotal)
    delivery_fee = float(cart_quote["delivery_fee"])
    platform_fee = float(cart_quote["platform_fee"])
    discount = float(coupon_quote["discount"])
    payable = round(max(0.0, subtotal + delivery_fee + platform_fee - discount), 2)
    return HoldOut(
        id=hold.id,
        slot_id=hold.slot_id,
        user_id=hold.user_id,
        restaurant_id=hold.restaurant_id,
        items=items,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        platform_fee=platform_fee,
        discount=discount,
        payable_total=payable,
        status=hold.status,
        expires_at=hold.expires_at,
        created_at=hold.created_at,
    )


@router.post("", response_model=HoldOut)
async def acquire_hold(
    payload: HoldCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    items_payload = [{"menu_item_id": i.menu_item_id, "quantity": i.quantity} for i in payload.items]
    hold = await create_atomic_hold(
        db,
        payload.slot_id,
        current_user.id,
        items_payload,
        prevent_duplicate=payload.prevent_duplicate,
    )
    return await _serialize_hold(hold)


@router.get("/active", response_model=Dict[str, Any])
async def get_active_hold(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    hold = (
        await db.execute(
            select(Hold)
            .where(Hold.user_id == current_user.id)
            .order_by(Hold.created_at.desc())
        )
    ).scalars().first()

    if hold is None:
        return {"has_hold": False, "hold": None}

    if hold.status == "ACTIVE" and hold.expires_at <= now:
        slot = (await db.execute(select(Slot).where(Slot.id == hold.slot_id).with_for_update())).scalar_one_or_none()
        if slot:
            await expire_stale_holds_for_slot(db, slot, now)
            await db.commit()
            await db.refresh(hold)

    return {
        "has_hold": hold.status == "ACTIVE",
        "hold": (await _serialize_hold(hold)).model_dump(),
        "mcp_mode": get_swiggy_mcp_client().adapter_label,
    }


@router.delete("/{hold_id}", response_model=HoldOut)
async def cancel_hold(
    hold_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    hold = await release_hold(db, hold_id, current_user.id)
    return await _serialize_hold(hold)
