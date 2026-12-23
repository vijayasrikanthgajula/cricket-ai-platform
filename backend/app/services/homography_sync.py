from typing import Dict, List, Tuple
import cv2
import numpy as np


# Standard cricket pitch dimensions in meters (centered at origin)
DEFAULT_PITCH_WORLD_PTS = np.array(
    [
        [-1.525, -10.06],
        [1.525, -10.06],
        [1.525, 10.06],
        [-1.525, 10.06],
    ],
    dtype=np.float32,
)


def compute_homography(
    image_pitch_corners: List[Tuple[float, float]],
    world_pts: np.ndarray = DEFAULT_PITCH_WORLD_PTS,
) -> np.ndarray:
    """
    Computes the 3x3 homography matrix mapping 2D broadcast pixel coordinates
    to top-down cricket field coordinates (in meters).
    """
    src = np.array(image_pitch_corners, dtype=np.float32)
    matrix, _ = cv2.findHomography(src, world_pts)
    return matrix


def project_foot_to_field(
    pixel_x: float,
    pixel_y: float,
    homography_matrix: np.ndarray,
) -> Dict[str, float]:
    """
    Maps a single player's bounding-box bottom-center (feet) pixel coordinate
    into real-world field meters (x, y) for synchronized 3D ground rendering.
    """
    pt = np.array([[[pixel_x, pixel_y]]], dtype=np.float32)
    transformed = cv2.perspectiveTransform(pt, homography_matrix)[0][0]
    return {"x": round(float(transformed[0]), 2), "y": round(float(transformed[1]), 2)}
