"""Server-owned investigation model catalogue. Clients cannot supply endpoints or keys."""
import os
import time

import httpx

ALLOWED_PROVIDERS = ("deterministic", "litellm", "grok")
ALLOWED_GROK_MODELS = ("grok-4.7",)
_PROBE_CACHE = {"at": 0.0, "models": None, "error": None}


def allowed_litellm_models(settings):
    models = [model for model in settings.litellm_models if model]
    if settings.litellm_model and settings.litellm_model not in models:
        models.insert(0, settings.litellm_model)
    return models


def grok_credentials_present():
    try:
        from .evaluation_cursor import resolve_sdk_api_key
        resolve_sdk_api_key()
        import cursor_sdk  # noqa: F401
    except Exception:
        return False
    return True


def display_name(provider, model):
    if provider == "deterministic":
        return "Deterministic playbooks"
    if provider == "grok":
        return "Grok 4.7"
    if model == "gemini/gemini-3.5-flash-lite":
        return "Gemini 3.5 Flash-Lite"
    return model or "LiteLLM"


def model_metadata(provider, model, available, default_provider, default_model):
    if provider == "deterministic":
        return {
            "display_name": "Deterministic playbooks",
            "availability": "available",
            "capability": "Rule-based analysis",
            "default": default_provider == "deterministic",
            "suitability": "Confirmed detector findings and stored evidence",
            "restrictions": "No generative reasoning",
            "selectable": True,
        }
    if provider == "grok":
        return {
            "display_name": "Grok 4.7",
            "availability": "available" if available else "unavailable",
            "capability": "Experimental investigation",
            "default": False,
            "suitability": "Lab investigation only",
            "restrictions": "Experimental until a validated server-side integration is enabled",
            "selectable": available,
            "configuration": None if available else "Grok 4.7 is approved for operator-selected lab use, but the official SDK runtime is not ready. Gemini 3.5 Flash-Lite remains the live default.",
        }
    return {
        "display_name": display_name(provider, model),
        "availability": "available" if available else ("unconfigured" if not model else "unavailable"),
        "capability": "Conversational investigation",
        "default": default_provider == "litellm" and (not default_model or model == default_model),
        "suitability": "Grounded Copilot answers and incident investigation",
        "restrictions": "Token, call and evidence budgets apply",
        "selectable": available,
    }


def catalogue(settings, probed_models=None, probe_error=None):
    litellm_models = allowed_litellm_models(settings)
    litellm_configured = bool(settings.litellm_url and litellm_models)
    grok_ready = bool(settings.lab_grok_enabled and settings.grok_model in ALLOWED_GROK_MODELS and grok_credentials_present())
    default = settings.investigation_provider if settings.investigation_provider in ALLOWED_PROVIDERS else "litellm"
    if default == "grok" and not grok_ready:
        default = "litellm" if litellm_configured else "deterministic"
    if default == "litellm" and not litellm_configured:
        default = "deterministic"
    items = []
    deterministic = {"id": "deterministic", "provider": "deterministic", "model": None, "available": True, "label": "Deterministic playbooks", "capabilities": ["playbooks"]}
    deterministic.update(model_metadata("deterministic", None, True, default, settings.litellm_model or None))
    items.append(deterministic)
    probed = None if probed_models is None else set(probed_models)
    for index, model in enumerate(litellm_models or [None]):
        configured = bool(settings.litellm_url and model)
        available = configured if probed is None else bool(configured and model in probed)
        item = {"id": "litellm" if index == 0 else f"litellm:{model}", "provider": "litellm", "model": model, "available": available, "label": model or "LiteLLM", "capabilities": ["chat", "json"]}
        item.update(model_metadata("litellm", model, available, default, settings.litellm_model or None))
        if configured and probed is not None and model not in probed:
            item["availability"] = "unavailable"
        items.append(item)
    grok = {"id": "grok-4.7", "provider": "grok", "model": "grok-4.7", "available": grok_ready, "label": "Grok 4.7", "capabilities": ["experimental"]}
    grok.update(model_metadata("grok", "grok-4.7", grok_ready, default, settings.litellm_model or None))
    items.append(grok)
    litellm_ready = any(item["provider"] == "litellm" and item["available"] for item in items)
    return {
        "default_provider": default if default != "litellm" or litellm_ready or probed is None else "deterministic",
        "default_model": settings.litellm_model or None,
        "models": items,
        "lab_grok_enabled": grok_ready,
        "token_budget": settings.llm_max_tokens,
        "call_budget": settings.llm_max_calls,
        "timeout_seconds": settings.investigation_timeout,
        "evidence_limit_bytes": settings.llm_input_bytes,
        "fallback": "deterministic",
        "cost_controls": {
            "max_calls": settings.llm_max_calls,
            "max_tokens": settings.llm_max_tokens,
            "evidence_limit_bytes": settings.llm_input_bytes,
            "cost_ceiling_usd": settings.llm_cost_ceiling_usd,
        },
        "provider_health": {
            "litellm": "available" if litellm_ready else ("unavailable" if litellm_configured else "unconfigured"),
            "grok": "experimental_enabled" if grok_ready else "disabled",
            "deterministic": "available",
        },
        "probe_error": probe_error,
        "cursor_subscription_required": False,
    }


async def probe_litellm_models(settings, transport=None, ttl=30.0):
    if not settings.litellm_url:
        return [], "unconfigured"
    now = time.time()
    if transport is None and _PROBE_CACHE["models"] is not None and now - _PROBE_CACHE["at"] < ttl:
        return _PROBE_CACHE["models"], _PROBE_CACHE["error"]
    headers = {"Authorization": f"Bearer {settings.litellm_key}"} if settings.litellm_key else {}
    try:
        async with httpx.AsyncClient(timeout=min(settings.query_timeout, 10.0), transport=transport, follow_redirects=False, trust_env=False) as client:
            response = await client.get(settings.litellm_url.rstrip("/") + "/models", headers=headers)
            response.raise_for_status()
            payload = response.json()
        models = []
        for item in payload.get("data") or []:
            model_id = item.get("id") if isinstance(item, dict) else str(item)
            if model_id:
                models.append(model_id)
        error = None
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        models, error = [], "model_unavailable"
    if transport is None:
        _PROBE_CACHE.update({"at": now, "models": models, "error": error})
    return models, error


async def validated_catalogue(settings, transport=None):
    models, error = await probe_litellm_models(settings, transport=transport)
    return catalogue(settings, probed_models=models if settings.litellm_url else None, probe_error=error)


def resolve_selection(settings, selection=None):
    requested = dict(selection or {})
    provider = (requested.get("provider") or settings.investigation_provider or "litellm").strip().lower()
    model = (requested.get("model") or "").strip() or None
    if provider not in ALLOWED_PROVIDERS:
        raise ValueError("unsupported_investigation_provider")
    if provider == "deterministic":
        return {"provider": "deterministic", "model": None}
    if provider == "litellm":
        allowed = allowed_litellm_models(settings)
        chosen = model or settings.litellm_model or (allowed[0] if allowed else None)
        if chosen and allowed and chosen not in allowed:
            raise ValueError("unsupported_investigation_model")
        return {"provider": "litellm", "model": chosen}
    chosen = model or settings.grok_model or "grok-4.7"
    if chosen not in ALLOWED_GROK_MODELS:
        raise ValueError("unsupported_investigation_model")
    if not settings.lab_grok_enabled:
        raise ValueError("lab_grok_disabled")
    return {"provider": "grok", "model": chosen}
