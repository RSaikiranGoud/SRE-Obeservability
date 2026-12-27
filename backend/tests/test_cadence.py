import unittest

from sentinel.cadence import (
    category_query_step,
    has_cadence_holes,
    record_cadence,
    series_gap_reason,
)
from sentinel.config import Settings


NOW = 1_800_000_000


class CadenceUnitTests(unittest.TestCase):
    def test_condition_metrics_use_sixty_seconds_identity_stays_on_baseline(self):
        settings = Settings()
        self.assertEqual(category_query_step("pod_not_ready", True, settings), 60)
        self.assertEqual(category_query_step("identity", True, settings), 300)
        self.assertEqual(category_query_step("targets", True, settings), 180)
        self.assertEqual(category_query_step("cpu", False, settings), 300)
        self.assertEqual(category_query_step("pod_not_ready", False, settings), 300)

    def test_coarse_history_is_not_a_sixty_second_hole(self):
        recent = [(NOW - 900, 0), (NOW - 600, 0), (NOW - 300, 0), (NOW - 60, 0), (NOW, 0)]
        epochs = record_cadence([], NOW - 300, 300)
        epochs = record_cadence(epochs, NOW, 60)
        self.assertFalse(has_cadence_holes(recent, epochs, 60))
        self.assertIsNone(series_gap_reason(recent, NOW, epochs, 60, 300, True, "pod_not_ready"))

    def test_warmup_uses_prior_cadence_until_fine_sample_arrives(self):
        recent = [(NOW - 540, 1), (NOW - 240, 1)]
        epochs = record_cadence([], NOW - 240, 300)
        epochs = record_cadence(epochs, NOW, 60)
        self.assertIsNone(series_gap_reason(recent, NOW, epochs, 60, 300, True, "identity"))

    def test_optional_condition_absence_is_not_a_gap(self):
        recent = [(NOW - 300, 0), (NOW, 0)]
        self.assertIsNone(series_gap_reason(recent, NOW, [(NOW, 60)], 60, 60, False, "pod_succeeded"))
        self.assertIsNone(series_gap_reason([], NOW, [(NOW, 60)], 60, 60, False, "pod_not_ready"))

    def test_genuine_stale_identity_and_fine_holes_remain_gaps(self):
        stale = [(NOW - 900, 1), (NOW - 700, 1)]
        self.assertEqual(series_gap_reason(stale, NOW, [(NOW - 700, 300)], 300, 300, False, "identity"), "missing_or_stale_samples")
        holed = [(NOW - 240, 0), (NOW - 180, 0), (NOW, 0)]
        epochs = [(NOW - 240, 60)]
        self.assertEqual(series_gap_reason(holed, NOW, epochs, 60, 60, True, "restarts"), "missing_or_stale_samples")
