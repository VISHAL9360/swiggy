import asyncio
import json
import random
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import get_settings


class McpTimeoutOrAmbiguousError(Exception):
    """Raised when Swiggy MCP call times out or returns ambiguous status -> triggers UNKNOWN order reconciliation."""


class McpConsentRequiredError(Exception):
    """Raised when checkout is attempted without explicit user consent."""


class McpCapabilityNotConfiguredError(RuntimeError):
    """Raised when RealSwiggyMcpClient is invoked without authorized OAuth Bearer token or endpoint."""


@dataclass
class McpServiceabilityResult:
    serviceable: bool
    gate_accessible: bool
    mode_hint: str
    adapter_label: str
    message: str


@dataclass
class McpCheckoutResult:
    external_order_id: str
    status: str  # "PLACED" | "UNKNOWN"
    adapter_label: str
    payable_total: float
    message: str


class SwiggyMcpClient(ABC):
    """
    Interface for Swiggy Food MCP adapter boundary.
    Official documented endpoint: POST https://mcp.swiggy.com/food (Streamable HTTP JSON-RPC 2.0, OAuth 2.1 + PKCE).
    Separate partner/ops capabilities (partner ACK, KPT prep telemetry, custom wave dispatch, campus QR)
    sit OUTSIDE the documented Swiggy Food MCP tools.
    """

    @property
    @abstractmethod
    def adapter_label(self) -> str:
        """Returns 'REAL MCP' or 'SIMULATED'."""

    @abstractmethod
    async def check_serviceability(
        self,
        campus_code: str,
        pickup_point_code: str,
        gate_restricted: bool = False,
        external_serviceable: bool = True,
        written_campus_approval: bool = False,
    ) -> McpServiceabilityResult:
        pass

    @abstractmethod
    async def discover_restaurants(self, campus_id: str) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def get_menu(self, restaurant_id: str) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def build_cart(self, user_id: str, restaurant_id: str, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def apply_coupon(self, subtotal: float, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        pass

    @abstractmethod
    async def checkout(
        self,
        idempotency_key: str,
        user_id: str,
        restaurant_id: str,
        items: List[Dict[str, Any]],
        payable_total: float,
        consent: bool,
        simulate_timeout: bool = False,
    ) -> McpCheckoutResult:
        pass

    @abstractmethod
    async def track_order(self, external_order_id: str) -> Dict[str, Any]:
        pass


class MockSwiggyMcpClient(SwiggyMcpClient):
    """Simulated Swiggy Food MCP Adapter with configurable latency, idempotent history, and failure injection."""

    _placed_orders_store: Dict[str, Dict[str, Any]] = {}

    def __init__(self, latency_ms: int = 40, failure_rate: float = 0.0) -> None:
        self.latency_ms = latency_ms
        self.failure_rate = failure_rate

    @property
    def adapter_label(self) -> str:
        return "SIMULATED"

    async def _simulate_latency(self) -> None:
        if self.latency_ms > 0:
            jitter = random.uniform(0.6, 1.3)
            await asyncio.sleep((self.latency_ms * jitter) / 1000.0)

    async def check_serviceability(
        self,
        campus_code: str,
        pickup_point_code: str,
        gate_restricted: bool = False,
        external_serviceable: bool = True,
        written_campus_approval: bool = False,
    ) -> McpServiceabilityResult:
        await self._simulate_latency()
        if not external_serviceable:
            return McpServiceabilityResult(
                serviceable=False,
                gate_accessible=False,
                mode_hint="C",
                adapter_label=self.adapter_label,
                message=f"Simulated external delivery unserviceable around {campus_code}; prototype falls back to Mode C/D.",
            )
        if not written_campus_approval or gate_restricted:
            return McpServiceabilityResult(
                serviceable=True,
                gate_accessible=False,
                mode_hint="B",
                adapter_label=self.adapter_label,
                message=(
                    f"Default Mode B active for {campus_code} ({pickup_point_code}): "
                    "no written campus approval recorded — using verified external delivery point."
                ),
            )
        return McpServiceabilityResult(
            serviceable=True,
            gate_accessible=True,
            mode_hint="A",
            adapter_label=self.adapter_label,
            message=f"Simulated Mode A: written campus approval toggled on for {pickup_point_code}.",
        )

    async def discover_restaurants(self, campus_id: str) -> Dict[str, Any]:
        await self._simulate_latency()
        return {
            "campus_id": campus_id,
            "adapter_label": self.adapter_label,
            "source": "local_seed_catalog",
            "documented_mcp_tool": "search_restaurants",
        }

    async def get_menu(self, restaurant_id: str) -> Dict[str, Any]:
        await self._simulate_latency()
        return {
            "restaurant_id": restaurant_id,
            "adapter_label": self.adapter_label,
            "source": "local_seed_menu",
            "documented_mcp_tool": "get_restaurant_menu",
        }

    async def build_cart(self, user_id: str, restaurant_id: str, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        await self._simulate_latency()
        subtotal = sum(float(i["unit_price"]) * int(i["quantity"]) for i in items)
        return {
            "cart_id": f"sim-cart-{user_id[:8]}",
            "restaurant_id": restaurant_id,
            "subtotal": round(subtotal, 2),
            "delivery_fee": 6.0,
            "platform_fee": 2.0,
            "adapter_label": self.adapter_label,
            "documented_mcp_tool": "update_food_cart / get_food_cart",
        }

    async def apply_coupon(self, subtotal: float, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        await self._simulate_latency()
        discount = 4.0 if subtotal >= 40 else 2.0
        return {
            "coupon_code": coupon_code or "CAMPUSWAVE",
            "discount": discount,
            "adapter_label": self.adapter_label,
            "documented_mcp_tool": "fetch_food_coupons / apply_food_coupon",
        }

    async def checkout(
        self,
        idempotency_key: str,
        user_id: str,
        restaurant_id: str,
        items: List[Dict[str, Any]],
        payable_total: float,
        consent: bool,
        simulate_timeout: bool = False,
    ) -> McpCheckoutResult:
        if not consent:
            raise McpConsentRequiredError("Explicit student checkout consent is required before placing an order.")

        await self._simulate_latency()

        if idempotency_key in self._placed_orders_store:
            existing = self._placed_orders_store[idempotency_key]
            return McpCheckoutResult(
                external_order_id=existing["external_order_id"],
                status=existing["status"],
                adapter_label=self.adapter_label,
                payable_total=payable_total,
                message="Idempotent replay from simulated Swiggy MCP order history.",
            )

        should_timeout = simulate_timeout or (self.failure_rate > 0 and random.random() < self.failure_rate)
        ext_id = f"SWG-SIM-{uuid.uuid4().hex[:10].upper()}"
        if should_timeout:
            self._placed_orders_store[idempotency_key] = {
                "external_order_id": ext_id,
                "status": "CONFIRMED_DOWNSTREAM",
                "payable_total": payable_total,
            }
            raise McpTimeoutOrAmbiguousError(
                f"Simulated Swiggy MCP timeout for key={idempotency_key}; order marked UNKNOWN pending reconciliation."
            )

        self._placed_orders_store[idempotency_key] = {
            "external_order_id": ext_id,
            "status": "PLACED",
            "payable_total": payable_total,
        }
        return McpCheckoutResult(
            external_order_id=ext_id,
            status="PLACED",
            adapter_label=self.adapter_label,
            payable_total=payable_total,
            message="Order placed via simulated Swiggy Food MCP adapter (no live order sent).",
        )

    async def track_order(self, external_order_id: str) -> Dict[str, Any]:
        await self._simulate_latency()
        for idem_key, record in self._placed_orders_store.items():
            if record["external_order_id"] == external_order_id:
                return {
                    "found": True,
                    "external_order_id": external_order_id,
                    "idempotency_key": idem_key,
                    "downstream_status": record["status"],
                    "track_url": None,
                    "adapter_label": self.adapter_label,
                }
        return {
            "found": False,
            "external_order_id": external_order_id,
            "downstream_status": "NOT_FOUND",
            "track_url": None,
            "adapter_label": self.adapter_label,
        }

    @classmethod
    def lookup_by_idempotency(cls, idempotency_key: str) -> Optional[Dict[str, Any]]:
        return cls._placed_orders_store.get(idempotency_key)


class RealSwiggyMcpClient(SwiggyMcpClient):
    """
    JSON-RPC 2.0 Streamable HTTP adapter targeting the documented Swiggy Food MCP endpoint:
      POST https://mcp.swiggy.com/food
    Authenticated via per-user OAuth 2.1 + PKCE Bearer token (Swiggy Builders Club).
    Uses ONLY documented Swiggy Food MCP tool names. Requires authorized credentials & live
    `tools/list` schema verification before production use.
    """

    def __init__(self, endpoint: str, api_key: str) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key

    @property
    def adapter_label(self) -> str:
        return "REAL MCP"

    def _headers(self) -> Dict[str, str]:
        if not self.api_key:
            raise McpCapabilityNotConfiguredError(
                "SWIGGY_MCP_API_KEY (OAuth 2.1 Bearer token) is not configured for RealSwiggyMcpClient."
            )
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }

    async def _call_tool(self, tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        if not self.endpoint:
            raise McpCapabilityNotConfiguredError(
                "SWIGGY_MCP_ENDPOINT is not configured (expected https://mcp.swiggy.com/food)."
            )
        rpc_payload = {
            "jsonrpc": "2.0",
            "id": str(uuid.uuid4()),
            "method": "tools/call",
            "params": {"name": tool_name, "arguments": arguments},
        }
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(self.endpoint, json=rpc_payload, headers=self._headers())
            resp.raise_for_status()
            body = resp.json()
            if "error" in body:
                raise RuntimeError(f"Swiggy MCP error for {tool_name}: {body['error']}")
            return body.get("result", {})

    async def check_serviceability(
        self,
        campus_code: str,
        pickup_point_code: str,
        gate_restricted: bool = False,
        external_serviceable: bool = True,
        written_campus_approval: bool = False,
    ) -> McpServiceabilityResult:
        # Documented Food MCP uses get_addresses to resolve user delivery addresses;
        # campus gate approval is NOT part of MCP and remains governed locally.
        addresses_result = await self._call_tool("get_addresses", {})
        has_address = bool(addresses_result)
        mode_hint = "A" if (has_address and written_campus_approval and not gate_restricted) else ("B" if has_address else "D")
        return McpServiceabilityResult(
            serviceable=has_address,
            gate_accessible=bool(written_campus_approval and not gate_restricted),
            mode_hint=mode_hint,
            adapter_label=self.adapter_label,
            message="Checked saved addresses via Swiggy Food MCP get_addresses tool; campus gate approval checked locally.",
        )

    async def discover_restaurants(self, campus_id: str) -> Dict[str, Any]:
        return await self._call_tool("search_restaurants", {"query": campus_id})

    async def get_menu(self, restaurant_id: str) -> Dict[str, Any]:
        return await self._call_tool("get_restaurant_menu", {"restaurantId": restaurant_id})

    async def build_cart(self, user_id: str, restaurant_id: str, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        # Schema validation required via live tools/list before enabling real checkout.
        return await self._call_tool("get_food_cart", {})

    async def apply_coupon(self, subtotal: float, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        if coupon_code:
            return await self._call_tool("apply_food_coupon", {"couponCode": coupon_code})
        return await self._call_tool("fetch_food_coupons", {})

    async def checkout(
        self,
        idempotency_key: str,
        user_id: str,
        restaurant_id: str,
        items: List[Dict[str, Any]],
        payable_total: float,
        consent: bool,
        simulate_timeout: bool = False,
    ) -> McpCheckoutResult:
        if not consent:
            raise McpConsentRequiredError("Explicit student checkout consent is required.")
        try:
            data = await self._call_tool("place_food_order", {})
            raw_text = json.dumps(data)
            ext_id = str(data.get("orderId", f"SWG-MCP-{uuid.uuid4().hex[:8].upper()}"))
            return McpCheckoutResult(
                external_order_id=ext_id,
                status=str(data.get("status", "PLACED")),
                adapter_label=self.adapter_label,
                payable_total=payable_total,
                message=f"Invoked documented place_food_order tool ({len(raw_text)} bytes).",
            )
        except httpx.TimeoutException as exc:
            raise McpTimeoutOrAmbiguousError(f"Real Swiggy MCP checkout timeout: {exc}") from exc

    async def track_order(self, external_order_id: str) -> Dict[str, Any]:
        result = await self._call_tool("track_food_order", {"orderId": external_order_id})
        return {
            "found": bool(result),
            "external_order_id": external_order_id,
            "downstream_status": str(result.get("status", "UNKNOWN")) if isinstance(result, dict) else "UNKNOWN",
            "track_url": result.get("trackUrl") if isinstance(result, dict) else None,
            "adapter_label": self.adapter_label,
        }


def get_swiggy_mcp_client() -> SwiggyMcpClient:
    settings = get_settings()
    if settings.is_real_mcp:
        return RealSwiggyMcpClient(
            endpoint=settings.SWIGGY_MCP_ENDPOINT,
            api_key=settings.SWIGGY_MCP_API_KEY,
        )
    return MockSwiggyMcpClient(
        latency_ms=settings.SWIGGY_MCP_LATENCY_MS,
        failure_rate=settings.SWIGGY_MCP_FAILURE_RATE,
    )
