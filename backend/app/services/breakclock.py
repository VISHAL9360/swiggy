from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable, List, Optional, Tuple
import math


DEFAULT_MIN_PREP_SAMPLES = 5


@dataclass(frozen=True)
class BreakClockResult:
    feasible: bool
    status: str  # "FEASIBLE" | "INFEASIBLE" | "WITHHELD_MISSING_DATA" | "WITHHELD_THIN_SAMPLE"
    latest_safe_order_at: Optional[datetime]
    latest_safe_order_hhmm: str
    total_required_minutes: Optional[int]
    minutes_remaining: int
    p90_prep_minutes: Optional[int]
    p90_travel_minutes: Optional[int]
    staging_minutes: Optional[int]
    margin_minutes: Optional[int]
    prep_sample_count: int
    min_required_samples: int
    reason: str


def evaluate_break_clock(
    now: datetime,
    target_handover_at: datetime,
    p90_prep_minutes: Optional[int],
    p90_travel_minutes: Optional[int],
    staging_minutes: Optional[int],
    margin_minutes: Optional[int],
    prep_sample_count: Optional[int] = None,
    min_required_samples: int = DEFAULT_MIN_PREP_SAMPLES,
    telemetry_missing: bool = False,
) -> BreakClockResult:
    """
    Deterministic BreakClock feasibility check (zero LLM, no guessed estimates):
    Latest Safe Order Time = Target Handover - P90 Prep - P90 Route - Staging Time - Safety Margin.
    Blocks/withholds items if any required timing input is missing or prep sample size is too thin.
    """
    minutes_remaining = int(math.floor((target_handover_at - now).total_seconds() / 60.0))
    effective_sample_count = min_required_samples if prep_sample_count is None else int(prep_sample_count)

    # 1. Missing-data gate: never invent timing inputs
    missing_fields: List[str] = []
    if telemetry_missing:
        missing_fields.append("partner telemetry")
    if p90_prep_minutes is None:
        missing_fields.append("P90 prep time")
    if p90_travel_minutes is None:
        missing_fields.append("P90 route time")
    if staging_minutes is None:
        missing_fields.append("staging time")
    if margin_minutes is None:
        missing_fields.append("safety margin")

    if missing_fields:
        return BreakClockResult(
            feasible=False,
            status="WITHHELD_MISSING_DATA",
            latest_safe_order_at=None,
            latest_safe_order_hhmm="N/A",
            total_required_minutes=None,
            minutes_remaining=minutes_remaining,
            p90_prep_minutes=None if p90_prep_minutes is None else int(p90_prep_minutes),
            p90_travel_minutes=None if p90_travel_minutes is None else int(p90_travel_minutes),
            staging_minutes=None if staging_minutes is None else int(staging_minutes),
            margin_minutes=None if margin_minutes is None else int(margin_minutes),
            prep_sample_count=effective_sample_count,
            min_required_samples=min_required_samples,
            reason=(
                f"Withheld (Missing Data): missing {', '.join(missing_fields)}. "
                "BreakClock never invents timing estimates."
            ),
        )

    # 2. Thin-sample gate: withhold items with insufficient observed samples
    if prep_sample_count is not None and effective_sample_count < min_required_samples:
        return BreakClockResult(
            feasible=False,
            status="WITHHELD_THIN_SAMPLE",
            latest_safe_order_at=None,
            latest_safe_order_hhmm="N/A",
            total_required_minutes=(
                int(p90_prep_minutes)
                + int(p90_travel_minutes)
                + int(staging_minutes)
                + int(margin_minutes)
            ),
            minutes_remaining=minutes_remaining,
            p90_prep_minutes=int(p90_prep_minutes),
            p90_travel_minutes=int(p90_travel_minutes),
            staging_minutes=int(staging_minutes),
            margin_minutes=int(margin_minutes),
            prep_sample_count=effective_sample_count,
            min_required_samples=min_required_samples,
            reason=(
                f"Withheld (Thin Sample): only {effective_sample_count} prep sample(s) recorded "
                f"(minimum {min_required_samples} required before promising a break window)."
            ),
        )

    # 3. Deterministic cutoff calculation
    total_required = (
        int(p90_prep_minutes)
        + int(p90_travel_minutes)
        + int(staging_minutes)
        + int(margin_minutes)
    )
    latest_safe = target_handover_at - timedelta(minutes=total_required)
    feasible = now <= latest_safe

    local_latest = latest_safe.astimezone(target_handover_at.tzinfo) if target_handover_at.tzinfo else latest_safe
    hhmm = local_latest.strftime("%H:%M")

    if feasible:
        slack_mins = int(math.floor((latest_safe - now).total_seconds() / 60.0))
        reason = (
            f"Feasible: {total_required} min total pipeline "
            f"({p90_prep_minutes}m prep + {p90_travel_minutes}m route + {staging_minutes}m staging + {margin_minutes}m margin) "
            f"leaves {slack_mins} min buffer before {hhmm} cutoff."
        )
        status = "FEASIBLE"
    else:
        deficit = int(math.ceil((now - latest_safe).total_seconds() / 60.0))
        reason = (
            f"Hidden by BreakClock: requires {total_required} min "
            f"({p90_prep_minutes}m prep + {p90_travel_minutes}m route + {staging_minutes}m staging + {margin_minutes}m margin), "
            f"missing the {hhmm} safe cutoff by {deficit} min ({max(0, minutes_remaining)} min left)."
        )
        status = "INFEASIBLE"

    return BreakClockResult(
        feasible=feasible,
        status=status,
        latest_safe_order_at=latest_safe,
        latest_safe_order_hhmm=hhmm,
        total_required_minutes=total_required,
        minutes_remaining=minutes_remaining,
        p90_prep_minutes=int(p90_prep_minutes),
        p90_travel_minutes=int(p90_travel_minutes),
        staging_minutes=int(staging_minutes),
        margin_minutes=int(margin_minutes),
        prep_sample_count=effective_sample_count,
        min_required_samples=min_required_samples,
        reason=reason,
    )


def recompute_prep_quantiles(samples: Iterable[float]) -> Tuple[Optional[int], Optional[int]]:
    """
    Recompute integer P50 and P90 prep minutes from observed stopwatch samples.
    Returns (None, None) when no samples exist — never invents default estimates.
    """
    cleaned: List[float] = sorted(max(0.5, float(x)) for x in samples)
    if not cleaned:
        return None, None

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
