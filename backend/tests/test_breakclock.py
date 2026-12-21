from datetime import datetime
from zoneinfo import ZoneInfo

from app.services.breakclock import evaluate_break_clock, recompute_prep_quantiles
from app.services.capacity import compute_capacity_breakdown
from app.services.economics import calculate_unit_economics, compute_recovery_percentiles

IST = ZoneInfo("Asia/Kolkata")


def test_breakclock_feasible_6min_wrap_at_1058_and_1100():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    for hh, mm in [(10, 58), (11, 0)]:
        res = evaluate_break_clock(
            now=datetime(2026, 12, 11, hh, mm, tzinfo=IST),
            target_handover_at=target,
            p90_prep_minutes=6,
            p90_travel_minutes=5,
            staging_minutes=2,
            margin_minutes=2,
            prep_sample_count=5,
        )
        assert res.feasible is True
        assert res.status == "FEASIBLE"
        assert res.total_required_minutes == 15
        assert res.latest_safe_order_hhmm == "11:00"


def test_breakclock_hides_19min_dish_and_19min_total_at_1100():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    now = datetime(2026, 12, 11, 11, 0, tzinfo=IST)

    res = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=19,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
        prep_sample_count=5,
    )
    assert res.feasible is False
    assert res.status == "INFEASIBLE"
    assert res.total_required_minutes == 28
    assert res.latest_safe_order_hhmm == "10:47"
    assert "Hidden by BreakClock" in res.reason

    # Exact proposal example: 19 min total required when 15 min remain -> infeasible
    res_19_total = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=10,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
        prep_sample_count=6,
    )
    assert res_19_total.feasible is False
    assert res_19_total.total_required_minutes == 19
    assert res_19_total.latest_safe_order_hhmm == "10:56"


def test_breakclock_exact_boundary_one_second_late():
    target = datetime(2026, 12, 11, 11, 15, 0, tzinfo=IST)
    now_late = datetime(2026, 12, 11, 11, 0, 1, tzinfo=IST)
    res = evaluate_break_clock(
        now=now_late,
        target_handover_at=target,
        p90_prep_minutes=6,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
        prep_sample_count=5,
    )
    assert res.feasible is False
    assert res.status == "INFEASIBLE"


def test_breakclock_missing_data_withheld_no_guessing():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    now = datetime(2026, 12, 11, 10, 50, tzinfo=IST)
    res = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=None,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
    )
    assert res.feasible is False
    assert res.status == "WITHHELD_MISSING_DATA"
    assert res.latest_safe_order_hhmm == "N/A"
    assert res.total_required_minutes is None

    res_route_missing = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=6,
        p90_travel_minutes=None,
        staging_minutes=2,
        margin_minutes=2,
    )
    assert res_route_missing.feasible is False
    assert res_route_missing.status == "WITHHELD_MISSING_DATA"


def test_breakclock_thin_sample_withheld():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    now = datetime(2026, 12, 11, 10, 45, tzinfo=IST)
    res = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=6,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
        prep_sample_count=2,
        min_required_samples=5,
    )
    assert res.feasible is False
    assert res.status == "WITHHELD_THIN_SAMPLE"
    assert "Thin Sample" in res.reason


def test_stopwatch_prep_quantile_recomputation_and_empty():
    assert recompute_prep_quantiles([]) == (None, None)
    p50, p90 = recompute_prep_quantiles([4.0, 5.0, 5.5, 6.0, 8.0])
    assert p50 is not None and p50 >= 5
    assert p90 is not None and p90 >= p50


def test_capacity_breakdown_identifies_weakest_link():
    b = compute_capacity_breakdown(kitchen_limit=8, transport_limit=5, pickup_limit=12, time_limit=9, safety_limit=7)
    assert b["effective_capacity"] == 5
    assert b["limiting_factors"] == ["Route"]


def test_unit_economics_and_percentiles_revised_proposal():
    econ = calculate_unit_economics()
    assert econ["is_illustrative_assumption"] is True
    assert econ["rider_cost_per_order"] == 12.0
    assert econ["contribution_per_order"] == 22.0
    assert econ["shifted_contribution_delta"] == 0.0
    assert econ["break_even_orders_per_wave"] == 3
    assert econ["pilot_economics"]["setup_cost_per_order"] > 200

    # Shifted sensitivity
    shifted_econ = calculate_unit_economics(net_new_share_pct=0.0)
    assert shifted_econ["blended_incremental_per_order"] == 0.0

    # Recovery percentiles (median & P90)
    pcts = compute_recovery_percentiles([18, 20, 21, 21, 22, 22, 23])
    assert pcts["median"] == 21.0
    assert pcts["p90"] >= 22.0
