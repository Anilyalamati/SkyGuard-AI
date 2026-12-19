"""Lightweight temporal and spatial anomaly detector for AWS telemetry."""

from dataclasses import dataclass
from statistics import median, pstdev


CHANNELS = ("temperature", "pressure", "humidity")
SCALES = {"temperature": 0.8, "pressure": 0.7, "humidity": 2.0}
UNITS = {"temperature": "°C", "pressure": "hPa", "humidity": "% RH"}


@dataclass
class Finding:
    fault: str
    score: int
    confidence: int
    reason: str
    contributions: list
    channel: str | None = None
    weather_event: bool = False


def bounded(value):
    return round(max(0, min(100, value)))


def detect(history, neighbours):
    """Compare aligned samples, using robust local baselines and spatial residuals."""
    if len(history) < 9 or any(len(peer) != len(history) for peer in neighbours):
        raise ValueError("At least nine aligned readings are required")

    latest = history[-1]
    missing = [key for key in CHANNELS if latest[key] is None]
    if missing:
        return Finding("Communication dropout", 95, 95, "Missing current readings: " + ", ".join(missing),
                       [{"label": "Missing channels", "value": bounded(len(missing) / 3 * 100)}])

    candidates = []
    coherent = []
    for key in CHANNELS:
        scale = SCALES[key]
        values = [row[key] for row in history if row[key] is not None]
        if len(values) < 9:
            continue
        baseline = median(values[-9:-1])
        deviation = abs(values[-1] - baseline) / scale
        jump = abs(values[-1] - values[-2]) / scale
        peer_values = [peer[-1][key] for peer in neighbours if peer[-1][key] is not None]
        peer_center = median(peer_values) if peer_values else baseline
        mismatch = abs(values[-1] - peer_center) / scale
        peer_changes = [peer[-1][key] - median([row[key] for row in peer[-9:-1] if row[key] is not None])
                        for peer in neighbours if peer[-1][key] is not None
                        and any(row[key] is not None for row in peer[-9:-1])]
        local_change = values[-1] - baseline
        agreement = sum(change * local_change > 0 and abs(change) / scale >= 1.5 for change in peer_changes)
        if deviation >= 2.5 and mismatch < 2.5 and agreement >= max(2, len(peer_changes) - 1):
            coherent.append(key)
        contributions = [{"label": f"{key.title()} deviation", "value": bounded(deviation * 11)},
                         {"label": "Neighbour mismatch", "value": bounded(mismatch * 13)},
                         {"label": "Rate of change", "value": bounded(jump * 12)}]
        if peer_values and jump >= 3 and mismatch >= 3:
            candidates.append(Finding(f"{key.title()} spike", bounded(55 + jump * 4 + mismatch * 2),
                                      bounded(60 + mismatch * 5),
                                      f"{values[-1]:.1f} {UNITS[key]} differs from nearby stations by {abs(values[-1]-peer_center):.1f} {UNITS[key]} after a sudden change.", contributions, key))
        recent = [row[key] for row in history[-9:]]
        if None not in recent and pstdev(recent) < 0.035 and any(
            pstdev([row[key] for row in peer[-9:] if row[key] is not None]) > scale * .15
            for peer in neighbours if len([row for row in peer[-9:] if row[key] is not None]) >= 2
        ):
            candidates.append(Finding(f"Frozen {key}", 72, 93, f"Nine consecutive {key} readings show almost no variation while neighbouring stations vary.",
                                      [{"label": "Signal flatness", "value": 100}, {"label": "Neighbour activity", "value": 72}], key))
        if len(values) >= 16 and peer_values:
            residuals = []
            for index in range(-12, 0):
                peers = [peer[index][key] for peer in neighbours if peer[index][key] is not None]
                if peers and history[index][key] is not None:
                    residuals.append(history[index][key] - median(peers))
            if len(residuals) == 12:
                drift = abs(median(residuals[-3:]) - median(residuals[:3])) / scale
                if drift >= 2.5 and mismatch >= 2.5 and jump < 3:
                    candidates.append(Finding(f"{key.title()} drift", bounded(48 + drift * 6), bounded(60 + drift * 7),
                                              f"The {key} offset relative to neighbours has grown by {drift * scale:.1f} {UNITS[key]} over recent samples.",
                                              contributions + [{"label": "Persistent drift", "value": bounded(drift * 16)}], key))

    if candidates:
        return max(candidates, key=lambda finding: finding.score)
    if len(coherent) >= 2:
        return Finding("Coherent weather change", 65, 88, "Nearby stations show a shared change in " + ", ".join(coherent) + ".",
                       [{"label": "Spatial agreement", "value": 90}, {"label": "Multivariate agreement", "value": bounded(len(coherent) / 3 * 100)}], weather_event=True)
    return Finding("No anomaly detected", 0, 0, "Temporal and spatial signals are within expected ranges.", [])
