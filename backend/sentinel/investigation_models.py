"""Server-owned investigation model catalogue. Clients cannot supply endpoints or keys."""

ALLOWED_PROVIDERS = ("deterministic", "litellm", "grok")
ALLOWED_GROK_MODELS = ("grok-4.7",)


def catalogue(settings):
    litellm_ready = bool(settings.litellm_url and settings.litellm_model)
    grok_ready = bool(settings.lab_grok_enabled and settings.grok_model in ALLOWED_GROK_MODELS)
    items = [
        {"id": "deterministic", "provider": "deterministic", "model": None, "available": True, "label": "Deterministic playbooks"},
        {"id": "litellm", "provider": "litellm", "model": settings.litellm_model or None, "available": litellm_ready, "label": settings.litellm_model or "LiteLLM"},
        {"id": "grok-4.7", "provider": "grok", "model": "grok-4.7", "available": grok_ready, "label": "Grok 4.7"},
    ]
    default = settings.investigation_provider if settings.investigation_provider in ALLOWED_PROVIDERS else "litellm"
    if default == "grok" and not grok_ready:
        default = "litellm" if litellm_ready else "deterministic"
    if default == "litellm" and not litellm_ready:
        default = "deterministic"
    return {"default_provider": default, "models": items, "lab_grok_enabled": grok_ready}


def resolve_selection(settings, selection=None):
    requested = dict(selection or {})
    provider = (requested.get("provider") or settings.investigation_provider or "litellm").strip().lower()
    model = (requested.get("model") or "").strip() or None
    if provider not in ALLOWED_PROVIDERS:
        raise ValueError("unsupported_investigation_provider")
    if provider == "deterministic":
        return {"provider": "deterministic", "model": None}
    if provider == "litellm":
        chosen = model or settings.litellm_model
        if model and settings.litellm_model and model != settings.litellm_model:
            raise ValueError("unsupported_investigation_model")
        return {"provider": "litellm", "model": chosen}
    chosen = model or settings.grok_model or "grok-4.7"
    if chosen not in ALLOWED_GROK_MODELS:
        raise ValueError("unsupported_investigation_model")
    if not settings.lab_grok_enabled:
        raise ValueError("lab_grok_disabled")
    return {"provider": "grok", "model": chosen}
