# BreakBite 2.0 — Swiggy Food MCP Integration Audit

> **Audit date:** 2026-12-21
> **Official sources:**
> - Swiggy Builders Club Docs: https://mcp.swiggy.com/builders/docs/index.md
> - Swiggy MCP Manifest Repository: https://github.com/Swiggy/swiggy-mcp-server-manifest
> - Production Access & Auth Guide: https://mcp.swiggy.com/builders/docs/operate/access.md

---

## 1. Verified Protocol & Transport (No Invented Endpoints)

- **Endpoint:** `POST https://mcp.swiggy.com/food`
- **Other domain endpoints (not used by BreakBite MVP):** `/im` (Instamart), `/dineout` (Dineout), `/scenes` (Scenes)
- **Protocol:** Model Context Protocol (MCP) over **Streamable HTTP (JSON-RPC 2.0)** — e.g. `tools/call` method with `name` and `arguments`.
- **Authentication:** **OAuth 2.1 with PKCE** per-user Bearer token. Production clients require redirect-URI whitelisting via `Swiggy/swiggy-mcp-server-manifest`.
- **Important finding vs inherited repo:** The original `RealSwiggyMcpClient` in commit `19fc24d` posted to *non-existent custom REST paths* (`/check_serviceability`, `/discover_restaurants`, `/get_menu`, `/build_cart`, `/apply_coupon`, `/checkout`, `/track_order`). **This has been refactored** to a JSON-RPC 2.0 `tools/call` contract referencing *only* documented Swiggy Food MCP tool names, with an explicit `McpCapabilityNotConfiguredError` when credentials/OAuth tokens are missing.

---

## 2. Capability Boundary Matrix

### A. Documented Swiggy Food MCP Tools (Live only once OAuth-connected & tested)

| BreakBite Operation | Documented Swiggy Food MCP Tool | Notes & Constraints |
|---|---|---|
| Address / serviceability check | `get_addresses`, `create_address`, `delete_address` | Serviceability validated by saved address coordinates / restaurant query results; *no* separate campus-gate approval field exists in MCP. |
| Restaurant discovery | `search_restaurants` | Returns serviceable restaurants for user location context. |
| Menu & item search | `search_menu`, `get_restaurant_menu` | Compact, paginated categories, dishes, variants, and add-ons. Live availability only as returned by server. |
| Cart totals & sync | `get_food_cart`, `update_food_cart`, `flush_food_cart` | Server-side cart state; supports viewing bill breakdown. |
| Coupons & discounts | `fetch_food_coupons`, `apply_food_coupon` | Retrieves & applies eligible promo codes to the cart. |
| Checkout | `place_food_order` | Public MCP checkout docs highlight **Cash on Delivery (COD)** / supported authorized states; online UPI/card delegated checkout requires separate verification. Explicit user consent & idempotency MUST be enforced by BreakBite before calling. |
| Order tracking | `track_food_order` | Optional `orderId`; returns status, progress, ETA, and `trackUrl` (`https://www.swiggy.com/track-order/<orderId>`). |

> *Note:* Because exact live JSON schemas for every optional argument require authenticated `tools/list` introspection against `https://mcp.swiggy.com/food`, `RealSwiggyMcpClient` keeps parameter serialization explicitly documented and guarded behind `USE_MOCK_SWIGGY=true` by default. Never claim live MCP works until tested end-to-end with an authorized OAuth 2.1 token.

### B. Separate Partner, Campus & Operations Dependencies (OUTSIDE Documented Food MCP)

| Capability | Why Outside Food MCP | Prototype Status |
|---|---|---|
| **Partner ACK (timestamped accept/reject)** | Restaurant POS/partner acknowledgement is not exposed in the consumer Food MCP tool suite. | **SIMULATED** in `/partner/ack` |
| **Per-SKU P50/P90 Prep-Time Telemetry** | Consumer MCP does not return historical P90 kitchen prep sample distributions. | **SIMULATED** via stopwatch logger in `/partner/slots` |
| **Kitchen / Route / Pickup Capacity Confirmation** | Slot-level 5-factor verified capacity requires direct restaurant + fleet + site ops feeds. | **SIMULATED** in `/partner/slots` (`Auto-Slot` engine) |
| **Custom Wave Rider Dispatch** | Public Food MCP places standard delivery orders; it cannot assign a single rider to a 6-order synchronized wave. | **SIMULATED / Pilot-Gated** — Mode B default uses normal serviceable delivery |
| **Campus Gate Permission & QR/Token Handover** | Written campus approval and rotating bay-rack QR scanning are physical/site-ops systems. | **SIMULATED** in `/gate/verify` (Mode A gated behind `written_campus_approval`) |
| **SMS Login OTP** | Not a Swiggy MCP tool. | **SIMULATED** (`123456` demo OTP; zero SMS sent) |

---

## 3. Reliability & Safety Guardrails Implemented

1. **Explicit Consent Gate:** Checkout rejected (`HTTP 400`) unless `consent_accepted=true`.
2. **Idempotency Protection:** Every checkout carries a unique `idempotency_key` enforced via DB unique constraint and MCP history lookup before retry.
3. **`UNKNOWN` State on Timeout:** Network timeout / ambiguous response NEVER triggers blind retry. Order transitions to `UNKNOWN`, creates an `Incident`, and runs reconciliation via `track_food_order` / idempotency lookup before resolving to `PLACED` or `REFUNDED`.
4. **Adapter Transparency:** Every API health check, menu payload, cart, order record, and UI screen exposes `mcp_mode` (`SIMULATED` vs `REAL MCP`).
5. **No Secret Leakage:** `.env.example` contains placeholders only; logs scrub passwords and Bearer tokens.
