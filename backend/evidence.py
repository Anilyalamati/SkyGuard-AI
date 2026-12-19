"""Nearest-neighbour anomaly scoring with exact three-channel Shapley values."""

from heapq import nsmallest
from itertools import permutations
from math import dist, exp
from statistics import median, mean, pstdev

from engine import CHANNELS, SCALES


def features(histories, sid):
    """Represent each channel by its spatial gap, latest step and recent variability."""
    vectors = []
    for key in CHANNELS:
        recent = [row[key] for row in histories[sid][-9:]]
        nearby = [rows[-1][key] for other, rows in histories.items()
                  if other != sid and rows[-1][key] is not None]
        if None in recent or len(nearby) < 2:
            return None
        scale = SCALES[key]
        vectors.extend((
            abs(recent[-1] - median(nearby)) / scale,
            abs(recent[-1] - recent[-2]) / scale,
            pstdev(recent) / scale,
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
        vector = [value if mask & (1 << (i // 3)) else reference[i]
                  for i, value in enumerate(observed)]
        distance = mean(nsmallest(5, (dist(vector, sample) for sample in samples)))
        scores[mask] = 100 * (1 - exp(-distance / 2))

    effects = dict.fromkeys(CHANNELS, 0.0)
    for order in permutations(range(3)):
        mask = 0
        for i in order:
            extended = mask | (1 << i)
            effects[CHANNELS[i]] += (scores[extended] - scores[mask]) / 6
            mask = extended
    return dict(score=round(scores[7], 1), baseline=round(scores[0], 1),
                effects={key: round(value, 1) for key, value in effects.items()},
                reference_size=len(samples))
