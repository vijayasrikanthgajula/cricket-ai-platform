from typing import Dict, List, Optional

# Default role-based cohort baselines for Net Practice / Cold-Start players
# who do not yet have historical match or injury records.
ROLE_COHORT_BASELINES = {
    "Bowler": {"workload": 60.0, "speed": 5.8},
    "Batsman": {"workload": 45.0, "speed": 4.9},
    "All-Rounder": {"workload": 55.0, "speed": 5.3},
    "Wicket-Keeper": {"workload": 42.0, "speed": 4.5},
}


def compute_thermal_stress(pose_features: Dict[str, float]) -> Dict[str, float]:
    """
    Converts pose/workload load indicators (0-100) into normalized heat values
    (0.0 to 1.0) for the thermal-style body heatmap.
    """
    def clamp(val: float) -> float:
        return round(max(0.0, min(1.0, val / 100.0)), 2)

    return {
        "shoulder": clamp(pose_features.get("shoulder_rotation_load", 0)),
        "lower_back": clamp(pose_features.get("trunk_lean_load", 0)),
        "left_knee": clamp(pose_features.get("left_knee_impact", 0)),
        "right_knee": clamp(pose_features.get("right_knee_impact", 0)),
        "hamstring": clamp(pose_features.get("sprint_deceleration_load", 0)),
        "ankle": clamp(pose_features.get("landing_force_proxy", 0)),
    }


def compute_risk_score(
    overall_workload: float,
    pain_score: int,
    role: str,
    personal_baseline_workload: Optional[float] = None,
) -> Dict:
    """
    Calculates a supportive risk-monitoring score (0-100).
    Automatically falls back to role-based cohort baselines for net-practice
    or cold-start players without previous history.
    """
    if personal_baseline_workload is not None and personal_baseline_workload > 0:
        baseline = personal_baseline_workload
        source = "personal"
    else:
        baseline = ROLE_COHORT_BASELINES.get(role, {"workload": 50.0})["workload"]
        source = "role_cohort"

    workload_ratio = overall_workload / baseline
    workload_component = min(65.0, max(0.0, workload_ratio * 42.0))
    pain_component = min(35.0, max(0.0, pain_score * 3.5))
    risk_score = round(min(100.0, workload_component + pain_component), 1)
    comparative_pct = round((workload_ratio - 1.0) * 100.0, 1)

    if risk_score >= 70:
        category = "High"
    elif risk_score >= 40:
        category = "Moderate"
    else:
        category = "Low"

    return {
        "risk_score": risk_score,
        "risk_category": category,
        "comparative_score": comparative_pct,
        "baseline_source": source,
    }


def evaluate_player_safety_and_replacement(
    target_player: Dict,
    squad: List[Dict],
) -> Dict:
    """
    Recommends safer fielding placement or a fit replacement player
    matched by role when risk is elevated.
    """
    risk_score = target_player["risk_score"]
    role = target_player["role"]

    if risk_score >= 70:
        category = "High"
        replace = True
        position_advice = "Rest / Move to Bench"
        candidates = [
            p for p in squad
            if p["id"] != target_player["id"]
            and p["role"] == role
            and p["risk_score"] < 40
        ]
        replacement = min(candidates, key=lambda x: x["risk_score"]) if candidates else None
    elif risk_score >= 40:
        category = "Moderate"
        replace = False
        position_advice = "Low-intensity fielding (Slip / Short Third)"
        replacement = None
    else:
        category = "Low"
        replace = False
        position_advice = "Normal match position"
        replacement = None

    return {
        "player_id": target_player["id"],
        "risk_category": category,
        "replacement_recommended": replace,
        "suggested_replacement": replacement["name"] if replacement else None,
        "recommended_position": position_advice,
    }
