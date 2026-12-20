import asyncio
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
    """Interface for Swiggy Food MCP adapter boundary."""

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
    ) -> McpServiceabilityResult:
        await self._simulate_latency()
        if not external_serviceable:
            return McpServiceabilityResult(
                serviceable=False,
                gate_accessible=False,
                mode_hint="C",
                adapter_label=self.adapter_label,
                message=f"Simulated external delivery paused around {campus_code}; falling back to Mode C/D.",
            )
        if gate_restricted:
            return McpServiceabilityResult(
                serviceable=True,
                gate_accessible=False,
                mode_hint="B",
                adapter_label=self.adapter_label,
                message=f"Campus gate access restricted for {pickup_point_code}; using external serviceable point (Mode B).",
            )
        return McpServiceabilityResult(
            serviceable=True,
            gate_accessible=True,
            mode_hint="A",
            adapter_label=self.adapter_label,
            message=f"Authorised campus gate handover active at {pickup_point_code} (Mode A).",
        )

    async def discover_restaurants(self, campus_id: str) -> Dict[str, Any]:
        await self._simulate_latency()
        return {"campus_id": campus_id, "adapter_label": self.adapter_label, "source": "local_seed_catalog"}

    async def get_menu(self, restaurant_id: str) -> Dict[str, Any]:
        await self._simulate_latency()
        return {"restaurant_id": restaurant_id, "adapter_label": self.adapter_label, "source": "local_seed_menu"}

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
        }

    async def apply_coupon(self, subtotal: float, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        await self._simulate_latency()
        discount = 4.0 if subtotal >= 40 else 2.0
        return {
            "coupon_code": coupon_code or "CAMPUSWAVE",
            "discount": discount,
            "adapter_label": self.adapter_label,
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

        # Idempotent replay check inside simulated MCP downstream
        if idempotency_key in self._placed_orders_store:
            existing = self._placed_orders_store[idempotency_key]
            return McpCheckoutResult(
                external_order_id=existing["external_order_id"],
                status=existing["status"],
                adapter_label=self.adapter_label,
                payable_total=payable_total,
                message="Idempotent replay from simulated Swiggy MCP order history.",
            )

        # Simulate network timeout / ambiguous downstream state
        should_timeout = simulate_timeout or (self.failure_rate > 0 and random.random() < self.failure_rate)
        ext_id = f"SWG-SIM-{uuid.uuid4().hex[:10].upper()}"
        if should_timeout:
            # 50% of ambiguous timeouts actually committed on downstream side (reconciliation resolves this safely!)
            committed_downstream = True
            if committed_downstream:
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
            message="Order placed via simulated Swiggy Food MCP adapter.",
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
                    "adapter_label": self.adapter_label,
                }
        return {
            "found": False,
            "external_order_id": external_order_id,
            "downstream_status": "NOT_FOUND",
            "adapter_label": self.adapter_label,
        }

    @classmethod
    def lookup_by_idempotency(cls, idempotency_key: str) -> Optional[Dict[str, Any]]:
        return cls._placed_orders_store.get(idempotency_key)


class RealSwiggyMcpClient(SwiggyMcpClient):
    """Real Swiggy Food MCP Client stub reading credentials from environment variables."""

    def __init__(self, endpoint: str, api_key: str) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key

    @property
    def adapter_label(self) -> str:
        return "REAL MCP"

    def _headers(self) -> Dict[str, str]:
        if not self.api_key:
            raise RuntimeError("SWIGGY_MCP_API_KEY is not configured for RealSwiggyMcpClient.")
        return {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}

    async def _post(self, path: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not self.endpoint:
            raise RuntimeError("SWIGGY_MCP_ENDPOINT is not configured for RealSwiggyMcpClient.")
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(f"{self.endpoint}{path}", json=payload, headers=self._headers())
            resp.raise_for_status()
            return resp.json()

    async def check_serviceability(
        self,
        campus_code: str,
        pickup_point_code: str,
        gate_restricted: bool = False,
        external_serviceable: bool = True,
    ) -> McpServiceabilityResult:
        data = await self._post("/check_serviceability", {"campus_code": campus_code, "pickup_point_code": pickup_point_code})
        return McpServiceabilityResult(
            serviceable=bool(data.get("serviceable", False)),
            gate_accessible=bool(data.get("gate_accessible", False)),
            mode_hint=str(data.get("mode_hint", "B")),
            adapter_label=self.adapter_label,
            message=str(data.get("message", "Checked via Real Swiggy MCP")),
        )

    async def discover_restaurants(self, campus_id: str) -> Dict[str, Any]:
        return await self._post("/discover_restaurants", {"campus_id": campus_id})

    async def get_menu(self, restaurant_id: str) -> Dict[str, Any]:
        return await self._post("/get_menu", {"restaurant_id": restaurant_id})

    async def build_cart(self, user_id: str, restaurant_id: str, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        return await self._post("/build_cart", {"user_id": user_id, "restaurant_id": restaurant_id, "items": items})

    async def apply_coupon(self, subtotal: float, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        return await self._post("/apply_coupon", {"subtotal": subtotal, "coupon_code": coupon_code})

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
            data = await self._post(
                "/checkout",
                {
                    "idempotency_key": idempotency_key,
                    "user_id": user_id,
                    "restaurant_id": restaurant_id,
                    "items": items,
                    "payable_total": payable_total,
                    "consent": consent,
                },
            )
            return McpCheckoutResult(
                external_order_id=str(data["external_order_id"]),
                status=str(data.get("status", "PLACED")),
                adapter_label=self.adapter_label,
                payable_total=payable_total,
                message=str(data.get("message", "Placed via Real Swiggy MCP.")),
            )
        except httpx.TimeoutException as exc:
            raise McpTimeoutOrAmbiguousError(f"Real Swiggy MCP checkout timeout: {exc}") from exc

    async def track_order(self, external_order_id: str) -> Dict[str, Any]:
        return await self._post("/track_order", {"external_order_id": external_order_id})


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
