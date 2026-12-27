"""Lab-only Grok investigation transport. Tools, MCP and repository context stay disabled."""
from .evaluation_cursor import (
    CURSOR_TIMEOUT_S,
    CursorSdkTransport,
    live_sdk_prompt,
    resolve_sdk_api_key,
)


def lab_grok_transport(model, timeout_s=CURSOR_TIMEOUT_S, instruction=None):
    resolve_sdk_api_key()
    return CursorSdkTransport(live_sdk_prompt, model, [], timeout_s, instruction=instruction)
