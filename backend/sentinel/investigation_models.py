"""Server-owned investigation model catalogue. Clients cannot supply endpoints or keys."""

ALLOWED_PROVIDERS = ("deterministic", "litellm", "grok")
ALLOWED_GROK_MODELS = ("grok-4.7",)


def allowed_litellm_models(settings):
    models = [model for model in settings.litellm_models if model]
    if settings.litellm_model and settings.litellm_model not in models:
        models.insert(0, settings.litellm_model)
    return models


def catalogue(settings):
    litellm_models = allowed_litellm_models(settings)
    litellm_ready = bool(settings.litellm_url and litellm_models)
    grok_ready = bool(settings.lab_grok_enabled and settings.grok_model in ALLOWED_GROK_MODELS)
    items = [
        {"id": "deterministic", "provider": "deterministic", "model": None, "available": True, "label": "Deterministic playbooks", "capabilities": ["playbooks"]},
    ]
    for index, model in enumerate(litellm_models or [None]):
        items.append({"id": "litellm" if index == 0 else f"litellm:{model}", "provider": "litellm", "model": model, "available": bool(settings.litellm_url and model), "label": model or "LiteLLM", "capabilities": ["chat", "json"]})
    items.append({"id": "grok-4.7", "provider": "grok", "model": "grok-4.7", "available": grok_ready, "label": "Grok 4.7", "capabilities": ["experimental"]})
    default = settings.investigation_provider if settings.investigation_provider in ALLOWED_PROVIDERS else "litellm"
    if default == "grok" and not grok_ready:
        default = "litellm" if litellm_ready else "deterministic"
    if default == "litellm" and not litellm_ready:
        default = "deterministic"
    return {
        "default_provider": default,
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
            "litellm": "configured" if litellm_ready else "unconfigured",
            "grok": "experimental_enabled" if grok_ready else "disabled",
            "deterministic": "available",
        },
        "cursor_subscription_required": False,
    }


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
