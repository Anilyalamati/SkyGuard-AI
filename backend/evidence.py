"""Nearest-neighbour anomaly scoring with exact three-channel Shapley values."""

from heapq import nsmallest
from itertools import permutations
from math import dist, exp
from statistics import median, mean, pstdev

from engine import CHANNELS, SCALES


def features(histories, sid):
    """Represent each channel by baseline-adjusted spatial gap, peer-relative step and variability."""
    vectors = []
    n = len(histories[sid])
    for key in CHANNELS:
        recent = [row[key] for row in histories[sid][-9:]]
        nearby = [
            rows[-1][key]
            for other, rows in histories.items()
            if other != sid and rows[-1][key] is not None
        ]
        if None in recent or len(nearby) < 2:
            return None
        hist_gaps = []
        for j in range(max(0, n - 15), n - 1):
            val = histories[sid][j][key]
            peers = [
                rows[j][key]
                for other, rows in histories.items()
                if other != sid and rows[j][key] is not None
            ]
            if val is not None and peers:
                hist_gaps.append(val - median(peers))
        base_gap = (
            median(hist_gaps[: max(1, len(hist_gaps) // 2)]) if hist_gaps else 0.0
        )
        latest_gap = recent[-1] - median(nearby)
        peer_steps = [
            rows[-1][key] - rows[-2][key]
            for other, rows in histories.items()
            if other != sid
            and rows[-1][key] is not None
            and rows[-2][key] is not None
        ]
        peer_stds = [
            pstdev([r[key] for r in rows[-9:]])
            for other, rows in histories.items()
            if other != sid and None not in [r[key] for r in rows[-9:]]
        ]
        step_diff = abs(
            (recent[-1] - recent[-2]) - (median(peer_steps) if peer_steps else 0.0)
        )
        peer_std = median(peer_stds) if peer_stds else 0.0
        std_rel = abs(pstdev(recent) - peer_std) / max(0.12 * SCALES[key], peer_std)
        scale = SCALES[key]
        vectors.extend((
            abs(latest_gap - base_gap) / scale,
            step_diff / scale,
            std_rel,
        ))
    return vectors


def fit(histories):
    """Build an empirical reference bank using clean sliding windows."""
    samples = []
    for end in range(9, 25):
        window = {sid: rows[:end] for sid, rows in histories.items()}
        for sid in window:
            samples.append(features(window, sid))
    return samples


def explain(histories, sid, samples):
    observed = features(histories, sid)
    if observed is None:
        return None
    reference = list(map(median, zip(*samples)))
    scores = {}
    for mask in range(8):
        vector = [
            value if mask & (1 << (i // 3)) else reference[i]
            for i, value in enumerate(observed)
        ]
        distance = mean(nsmallest(5, (dist(vector, sample) for sample in samples)))
        scores[mask] = 100 * (1 - exp(-distance / 2))

    effects = dict.fromkeys(CHANNELS, 0.0)
    for order in permutations(range(3)):
        mask = 0
        for i in order:
            extended = mask | (1 << i)
            effects[CHANNELS[i]] += (scores[extended] - scores[mask]) / 6
            mask = extended
    return dict(
        score=round(scores[7], 1),
        baseline=round(scores[0], 1),
        effects={key: round(value, 1) for key, value in effects.items()},
        reference_size=len(samples),
    )
