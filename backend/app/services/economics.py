import math
from typing import Any, Dict


def calculate_unit_economics(
    wave_size: int = 6,
    completion_rate_pct: float = 100.0,
    net_revenue_per_order: float = 40.0,
    wave_rider_payout: float = 72.0,
    payment_support_per_order: float = 3.50,
    incentive_per_order: float = 2.50,
) -> Dict[str, Any]:
    """
    Computes BreakBite Wave unit economics and compares against Normal Solo and Eco Saver.
    Default inputs:
      net_revenue=40, wave_rider_payout=72 over 6 orders (=12.00),
      payment_support=3.50, incentive=2.50 => contribution_per_order = Rs.22.00.
    """
    effective_orders = max(0.5, wave_size * (completion_rate_pct / 100.0))
    rider_cost_per_order = wave_rider_payout / effective_orders
    contribution_per_order = (
        net_revenue_per_order - rider_cost_per_order - payment_support_per_order - incentive_per_order
    )
    total_wave_contribution = contribution_per_order * effective_orders

    unit_margin_before_rider = net_revenue_per_order - payment_support_per_order - incentive_per_order
    if unit_margin_before_rider > 0:
        exact_breakeven = wave_rider_payout / unit_margin_before_rider
        breakeven_orders = int(math.ceil(exact_breakeven))
    else:
        exact_breakeven = None
        breakeven_orders = None

    return {
        "inputs": {
            "wave_size": wave_size,
            "completion_rate_pct": round(completion_rate_pct, 1),
            "net_revenue_per_order": round(net_revenue_per_order, 2),
            "wave_rider_payout": round(wave_rider_payout, 2),
            "payment_support_per_order": round(payment_support_per_order, 2),
            "incentive_per_order": round(incentive_per_order, 2),
        },
        "effective_completed_orders": round(effective_orders, 2),
        "rider_cost_per_order": round(rider_cost_per_order, 2),
        "contribution_per_order": round(contribution_per_order, 2),
        "total_wave_contribution": round(total_wave_contribution, 2),
        "break_even_orders_exact": round(exact_breakeven, 2) if exact_breakeven is not None else None,
        "break_even_orders_per_wave": breakeven_orders,
        "comparisons": [
            {
                "model": "Normal Solo",
                "min_contribution": -8.50,
                "max_contribution": 1.50,
                "range_label": "Rs.-8.50 to +Rs.1.50",
                "notes": "Single-order rider dispatch eats margin on <=Rs.100 student tickets.",
            },
            {
                "model": "Eco Saver",
                "min_contribution": 12.50,
                "max_contribution": 16.50,
                "range_label": "+Rs.12.50 to +Rs.16.50",
                "notes": "Batched delivery without synchronized break wave or gate staging.",
            },
            {
                "model": "BreakBite Wave",
                "min_contribution": round(contribution_per_order, 2),
                "max_contribution": round(contribution_per_order, 2),
                "range_label": f"{'+' if contribution_per_order >= 0 else ''}Rs.{contribution_per_order:.2f}",
                "notes": f"Synchronised {wave_size}-order wave sharing Rs.{wave_rider_payout:.0f} payout at campus gate.",
            },
        ],
    }
