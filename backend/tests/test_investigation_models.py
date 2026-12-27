import unittest
from unittest.mock import patch

from sentinel.config import Settings
from sentinel.investigation_models import catalogue, resolve_selection


class InvestigationModelCatalogueTests(unittest.TestCase):
    def test_catalogue_keeps_litellm_and_grok_configurable(self):
        settings = Settings(litellm_url="https://llm.test/v1", litellm_model="gemini/gemini-3.5-flash-lite", lab_grok_enabled=False)
        payload = catalogue(settings)
        ids = [item["id"] for item in payload["models"]]
        self.assertEqual(ids, ["deterministic", "litellm", "grok-4.7"])
        grok = next(item for item in payload["models"] if item["id"] == "grok-4.7")
        self.assertFalse(grok["available"])
        self.assertFalse(grok["selectable"])
        self.assertIn("SDK runtime is not ready", grok["configuration"])
        self.assertFalse(payload["lab_grok_enabled"])
        self.assertFalse(payload["cursor_subscription_required"])
        self.assertEqual(payload["fallback"], "deterministic")
        self.assertEqual(payload["default_model"], "gemini/gemini-3.5-flash-lite")
        self.assertEqual(payload["cost_controls"]["max_calls"], 3)
        self.assertEqual(payload["cost_controls"]["cost_ceiling_usd"], 0.0)

    def test_grok_selection_fails_closed_until_lab_flag_is_enabled(self):
        settings = Settings(lab_grok_enabled=False)
        with self.assertRaises(ValueError) as raised:
            resolve_selection(settings, {"provider": "grok", "model": "grok-4.7"})
        self.assertEqual(str(raised.exception), "lab_grok_disabled")

    def test_unknown_model_and_provider_are_rejected(self):
        settings = Settings(lab_grok_enabled=True, litellm_model="gemini/gemini-3.5-flash-lite")
        with self.assertRaises(ValueError):
            resolve_selection(settings, {"provider": "openai", "model": "gpt"})
        with self.assertRaises(ValueError):
            resolve_selection(settings, {"provider": "grok", "model": "grok-4.6"})
        chosen = resolve_selection(settings, {"provider": "grok", "model": "grok-4.7"})
        self.assertEqual(chosen, {"provider": "grok", "model": "grok-4.7"})

    def test_lab_grok_transport_requires_official_sdk_key(self):
        from sentinel.investigation_grok import lab_grok_transport

        with patch.dict("os.environ", {"GROK_BUILD_API_KEY": "", "CURSOR_API_KEY": ""}, clear=False):
            with self.assertRaises(RuntimeError):
                lab_grok_transport("grok-4.7")

    def test_xai_key_does_not_mark_grok_available(self):
        from sentinel.investigation_models import grok_credentials_present

        with patch.dict("os.environ", {"GROK_BUILD_API_KEY": "", "CURSOR_API_KEY": "xai-not-accepted"}, clear=False):
            self.assertFalse(grok_credentials_present())
            settings = Settings(lab_grok_enabled=True, grok_model="grok-4.7")
            grok = next(item for item in catalogue(settings)["models"] if item["id"] == "grok-4.7")
            self.assertFalse(grok["available"])
