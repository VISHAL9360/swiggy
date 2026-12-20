from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from app.services.breakclock import evaluate_break_clock, recompute_prep_quantiles
from app.services.economics import calculate_unit_economics

IST = ZoneInfo("Asia/Kolkata")


def test_breakclock_feasible_6min_wrap_at_1100():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    now = datetime(2026, 12, 11, 11, 0, tzinfo=IST)

    # 6 prep + 5 travel + 2 staging + 2 margin = 15 min => latest safe = 11:00
    res = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=6,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
    )
    assert res.feasible is True
    assert res.total_required_minutes == 15
    assert res.latest_safe_order_hhmm == "11:00"


def test_breakclock_hides_19min_dish_at_1100():
    target = datetime(2026, 12, 11, 11, 15, tzinfo=IST)
    now = datetime(2026, 12, 11, 11, 0, tzinfo=IST)

    # 19-min prep dish (+ 5 travel + 2 staging + 2 margin = 28 min) -> hidden!
    res = evaluate_break_clock(
        now=now,
        target_handover_at=target,
        p90_prep_minutes=19,
        p90_travel_minutes=5,
        staging_minutes=2,
        margin_minutes=2,
    )
    assert res.feasible is False
    assert res.total_required_minutes == 28
    assert res.latest_safe_order_hhmm == "10:47"
    assert "Hidden by BreakClock" in res.reason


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
    )
    assert res.feasible is False


def test_stopwatch_prep_quantile_recomputation():
    p50, p90 = recompute_prep_quantiles([4.0, 5.0, 5.5, 6.0, 8.0])
    assert p50 >= 5
    assert p90 >= p50


def test_unit_economics_default_values():
    econ = calculate_unit_economics()
    assert econ["rider_cost_per_order"] == 12.0
    assert econ["contribution_per_order"] == 22.0
    assert econ["break_even_orders_per_wave"] == 3
    models = {c["model"]: c for c in econ["comparisons"]}
    assert models["Normal Solo"]["min_contribution"] == -8.50
    assert models["Normal Solo"]["max_contribution"] == 1.50
    assert models["Eco Saver"]["min_contribution"] == 12.50
    assert models["Eco Saver"]["max_contribution"] == 16.50
