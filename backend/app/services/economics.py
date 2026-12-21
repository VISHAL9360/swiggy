import math
from typing import Any, Dict, Iterable, List, Optional


def _percentile(sorted_vals: List[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    idx = (len(sorted_vals) - 1) * q
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return float(sorted_vals[lo])
    return float(sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (idx - lo))


def compute_recovery_percentiles(values: Iterable[float]) -> Dict[str, float]:
    """
    Proposal rule: report median and P90 break minutes recovered, never only a blended average.
    """
    cleaned = sorted(float(v) for v in values if v is not None)
    if not cleaned:
        return {"count": 0, "median": 0.0, "p90": 0.0, "avg_reference": 0.0}
    return {
        "count": len(cleaned),
        "median": round(_percentile(cleaned, 0.50), 1),
        "p90": round(_percentile(cleaned, 0.90), 1),
        "avg_reference": round(sum(cleaned) / len(cleaned), 1),
    }


def calculate_unit_economics(
    wave_size: int = 6,
    completion_rate_pct: float = 100.0,
    net_revenue_per_order: float = 40.0,
    wave_rider_payout: float = 72.0,
    payment_support_per_order: float = 3.50,
    incentive_per_order: float = 2.50,
    gross_order_value: float = 79.0,
    net_new_share_pct: float = 100.0,
    baseline_contribution_per_order: float = 22.0,
    pilot_setup_cost: float = 20000.0,
    pilot_total_orders: int = 70,
) -> Dict[str, Any]:
    """
    Computes ILLUSTRATIVE BreakBite Wave unit economics (ALL defaults are unverified assumptions).
    Strictly separates:
      - Gross Order Value (GMV) vs Net Platform Revenue / contribution base
      - Net-new orders vs Shifted orders (shifted impact = delta vs baseline)
      - Pilot setup cost (team cost, Rs.15k-25k over ~60-80 orders) vs per-order economics
    Default illustrative example from revised proposal:
      Rs.40 order value/contribution base - Rs.12 rider (Rs.72 / 6) - Rs.3.50 support/refunds
      - Rs.2.50 incentive = ~Rs.22.00/order modelled net-new contribution; ~Rs.0 if merely shifted.
    """
    effective_orders = max(0.5, wave_size * (completion_rate_pct / 100.0))
    rider_cost_per_order = wave_rider_payout / effective_orders
    all_in_variable_cost = rider_cost_per_order + payment_support_per_order + incentive_per_order
    contribution_per_order = net_revenue_per_order - all_in_variable_cost
    total_wave_contribution = contribution_per_order * effective_orders

    shifted_delta_per_order = contribution_per_order - baseline_contribution_per_order
    net_new_ratio = max(0.0, min(1.0, net_new_share_pct / 100.0))
    shifted_ratio = 1.0 - net_new_ratio
    blended_per_order_impact = (
        net_new_ratio * contribution_per_order + shifted_ratio * shifted_delta_per_order
    )

    net_new_pilot_orders = round(pilot_total_orders * net_new_ratio, 1)
    shifted_pilot_orders = round(pilot_total_orders * shifted_ratio, 1)
    setup_cost_per_pilot_order = pilot_setup_cost / max(1, pilot_total_orders)
    pilot_net_impact = (
        net_new_pilot_orders * contribution_per_order
        + shifted_pilot_orders * shifted_delta_per_order
        - pilot_setup_cost
    )

    unit_margin_before_rider = net_revenue_per_order - payment_support_per_order - incentive_per_order
    if unit_margin_before_rider > 0:
        exact_breakeven = wave_rider_payout / unit_margin_before_rider
        breakeven_orders = int(math.ceil(exact_breakeven))
    else:
        exact_breakeven = None
        breakeven_orders = None

    return {
        "is_illustrative_assumption": True,
        "disclaimer": (
            "All values are ILLUSTRATIVE ASSUMPTIONS for pre-pilot planning, NOT measured Swiggy earnings. "
            "GMV is separated from net platform revenue, and pilot setup cost is separated from per-order economics."
        ),
        "inputs": {
            "wave_size": wave_size,
            "completion_rate_pct": round(completion_rate_pct, 1),
            "gross_order_value": round(gross_order_value, 2),
            "net_revenue_per_order": round(net_revenue_per_order, 2),
            "wave_rider_payout": round(wave_rider_payout, 2),
            "payment_support_per_order": round(payment_support_per_order, 2),
            "incentive_per_order": round(incentive_per_order, 2),
            "net_new_share_pct": round(net_new_share_pct, 1),
            "baseline_contribution_per_order": round(baseline_contribution_per_order, 2),
            "pilot_setup_cost": round(pilot_setup_cost, 2),
            "pilot_total_orders": pilot_total_orders,
        },
        "effective_completed_orders": round(effective_orders, 2),
        "rider_cost_per_order": round(rider_cost_per_order, 2),
        "all_in_cost_per_order": round(all_in_variable_cost, 2),
        "contribution_per_order": round(contribution_per_order, 2),
        "shifted_contribution_delta": round(shifted_delta_per_order, 2),
        "blended_incremental_per_order": round(blended_per_order_impact, 2),
        "total_wave_contribution": round(total_wave_contribution, 2),
        "pilot_economics": {
            "net_new_orders": net_new_pilot_orders,
            "shifted_orders": shifted_pilot_orders,
            "setup_cost_range_label": "₹15,000–₹25,000 (team planning estimate)",
            "setup_cost_per_order": round(setup_cost_per_pilot_order, 2),
            "pilot_impact_after_setup": round(pilot_net_impact, 2),
            "note": "Excludes rider payout and food subsidy; student ≤₹100 meal price is unaffected.",
        },
        "break_even_orders_exact": round(exact_breakeven, 2) if exact_breakeven is not None else None,
        "break_even_orders_per_wave": breakeven_orders,
        "comparisons": [
            {
                "model": "Normal Solo",
                "min_contribution": -8.50,
                "max_contribution": 1.50,
                "range_label": "-₹8.50 to +₹1.50 (illustrative)",
                "notes": "Single-order rider dispatch assumption on ≤₹100 student tickets.",
            },
            {
                "model": "Eco Saver",
                "min_contribution": 12.50,
                "max_contribution": 16.50,
                "range_label": "+₹12.50 to +₹16.50 (illustrative)",
                "notes": "Existing Swiggy batched delivery option; primary commercial benchmark to beat.",
            },
            {
                "model": "BreakBite Wave (Net-New)",
                "min_contribution": round(contribution_per_order, 2),
                "max_contribution": round(contribution_per_order, 2),
                "range_label": f"{'+' if contribution_per_order >= 0 else ''}₹{contribution_per_order:.2f} (modelled)",
                "notes": f"Assumes {wave_size}-order wave sharing ₹{wave_rider_payout:.0f} payout; ~₹0 if merely shifted.",
            },
        ],
    }
