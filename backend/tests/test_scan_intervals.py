import unittest

from sentinel.config import Settings
from sentinel.prometheus import CONDITION_SCAN_CATEGORIES, HISTORICAL_CATEGORIES, TREND_SCAN_CATEGORIES


class ScanIntervalTests(unittest.TestCase):
    def test_defaults_split_condition_telemetry_and_trend_without_changing_baseline(self):
        settings = Settings()
        self.assertEqual(settings.condition_scan_interval, 60)
        self.assertEqual(settings.telemetry_scan_interval, 180)
        self.assertEqual(settings.scan_interval, 300)
        self.assertEqual(settings.baseline_days, 7)
        self.assertFalse(settings.historical_reconciliation_enabled)
        self.assertEqual(settings.lifecycle_epoch, 0)
        self.assertFalse(settings.lab_grok_enabled)
        self.assertFalse(settings.detector_shadow_enabled)
        self.assertTrue(settings.incident_persistence_enabled)
        self.assertTrue(set(CONDITION_SCAN_CATEGORIES).isdisjoint(HISTORICAL_CATEGORIES))
        self.assertTrue(HISTORICAL_CATEGORIES <= set(TREND_SCAN_CATEGORIES))
