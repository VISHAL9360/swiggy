from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable, List, Tuple
import math


@dataclass(frozen=True)
class BreakClockResult:
    feasible: bool
    latest_safe_order_at: datetime
    latest_safe_order_hhmm: str
    total_required_minutes: int
    minutes_remaining: int
    p90_prep_minutes: int
    p90_travel_minutes: int
    staging_minutes: int
    margin_minutes: int
    reason: str


def evaluate_break_clock(
    now: datetime,
    target_handover_at: datetime,
    p90_prep_minutes: int,
    p90_travel_minutes: int,
    staging_minutes: int,
    margin_minutes: int,
) -> BreakClockResult:
    """
    Deterministic BreakClock feasibility check (zero AI guessing):
    Latest Safe Order Time = Target Handover - P90 Prep - P90 Travel - Staging Buffer - Safety Margin
    FEASIBLE iff now <= Latest Safe Order Time.
    """
    total_required = (
        int(p90_prep_minutes)
        + int(p90_travel_minutes)
        + int(staging_minutes)
        + int(margin_minutes)
    )
    latest_safe = target_handover_at - timedelta(minutes=total_required)
    minutes_remaining = int(math.floor((target_handover_at - now).total_seconds() / 60.0))
    feasible = now <= latest_safe

    local_latest = latest_safe.astimezone(target_handover_at.tzinfo) if target_handover_at.tzinfo else latest_safe
    hhmm = local_latest.strftime("%H:%M")

    if feasible:
        slack_mins = int(math.floor((latest_safe - now).total_seconds() / 60.0))
        reason = (
            f"Feasible: {total_required} min total pipeline "
            f"({p90_prep_minutes} prep + {p90_travel_minutes} travel + {staging_minutes} staging + {margin_minutes} margin) "
            f"leaves {slack_mins} min buffer before {hhmm} cutoff."
        )
    else:
        deficit = int(math.ceil((now - latest_safe).total_seconds() / 60.0))
        reason = (
            f"Hidden by BreakClock: requires {total_required} min "
            f"({p90_prep_minutes}p + {p90_travel_minutes}t + {staging_minutes}s + {margin_minutes}m), "
            f"which missed the {hhmm} safe cutoff by {deficit} min (only {max(0, minutes_remaining)} min left)."
        )

    return BreakClockResult(
        feasible=feasible,
        latest_safe_order_at=latest_safe,
        latest_safe_order_hhmm=hhmm,
        total_required_minutes=total_required,
        minutes_remaining=minutes_remaining,
        p90_prep_minutes=int(p90_prep_minutes),
        p90_travel_minutes=int(p90_travel_minutes),
        staging_minutes=int(staging_minutes),
        margin_minutes=int(margin_minutes),
        reason=reason,
    )


def recompute_prep_quantiles(samples: Iterable[float]) -> Tuple[int, int]:
    """Recompute integer P50 and P90 prep minutes from observed stopwatch samples."""
    cleaned: List[float] = sorted(max(1.0, float(x)) for x in samples)
    if not cleaned:
        return 5, 6

    def percentile(vals: List[float], q: float) -> int:
        idx = (len(vals) - 1) * q
        lo = int(math.floor(idx))
        hi = int(math.ceil(idx))
        if lo == hi:
            return max(1, int(math.ceil(vals[lo])))
        interp = vals[lo] + (vals[hi] - vals[lo]) * (idx - lo)
        return max(1, int(math.ceil(interp)))

    p50 = percentile(cleaned, 0.50)
    p90 = max(p50, percentile(cleaned, 0.90))
    return p50, p90
