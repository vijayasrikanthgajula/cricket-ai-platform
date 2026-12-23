import math
from typing import Dict, List, Optional

ROLE_COHORT_BASELINES = {
    "Bowler": {"mean": 60.0, "std": 10.0, "speed": 5.8},
    "Batsman": {"mean": 45.0, "std": 8.0, "speed": 4.9},
    "All-Rounder": {"mean": 55.0, "std": 9.0, "speed": 5.3},
    "Wicket-Keeper": {"mean": 42.0, "std": 7.0, "speed": 4.5},
}

def compute_kinematics(positions: List[Dict[str, float]]) -> Dict[str, float]:
    """v = delta_d / delta_t, a = (v2 - v1) / (t2 - t1)"""
    if len(positions) < 2:
        return {"avg_speed": 0.0, "peak_speed": 0.0, "peak_acceleration": 0.0}
    speeds = [
        math.hypot(
            positions[i]["x"] - positions[i - 1]["x"],
            positions[i]["y"] - positions[i - 1]["y"],
        ) / max(1e-6, positions[i]["t"] - positions[i - 1]["t"])
        for i in range(1, len(positions))
    ]
    accels = [
        abs(speeds[i] - speeds[i - 1])
        / max(1e-6, positions[i + 1]["t"] - positions[i]["t"])
        for i in range(1, len(speeds))
    ]
    return {
        "avg_speed": round(sum(speeds) / len(speeds), 2),
        "peak_speed": round(max(speeds), 2),
        "peak_acceleration": round(max(accels), 2) if accels else 0.0,
    }

def compute_cumulative_workload(
    intensities: List[float], weights: Optional[List[float]] = None
) -> float:
    """L = sum(w_i * I_i)"""
    if not intensities:
        return 0.0
    if not weights or len(weights) != len(intensities):
        weights = [1.0] * len(intensities)
    return round(sum(w * i for w, i in zip(weights, intensities)), 2)

def compute_baseline_deviation(
    x_current: float,
    role: str,
    x_baseline: Optional[float] = None,
    sigma_baseline: Optional[float] = None,
    eps: float = 1e-6,
) -> Dict:
    """D = |X_current - X_baseline| / (sigma_baseline + eps)"""
    if x_baseline is not None and x_baseline > 0:
        mean = x_baseline
        std = (
            sigma_baseline
            if (sigma_baseline and sigma_baseline > 0)
            else mean * 0.15
        )
        source = "personal"
    else:
        cohort = ROLE_COHORT_BASELINES.get(role, {"mean": 50.0, "std": 10.0})
        mean, std = cohort["mean"], cohort["std"]
        source = "role_cohort"
    d = abs(x_current - mean) / (std + eps)
    return {
        "deviation_z": round(d, 3),
        "baseline_mean": mean,
        "baseline_std": std,
        "baseline_source": source,
    }
