"""Start the mock identity provider and gateway for local SSO tests."""
from pathlib import Path
import sys
import threading
import time

import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from mock_idp import MockIdentityProvider
from sentinel_gateway.config import GatewaySettings
from sentinel_gateway.main import create_app
from sentinel_gateway.oidc import OidcClient
import httpx


def serve(app, port: int) -> None:
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


def main() -> None:
    issuer = "http://127.0.0.1:8765"
    idp = MockIdentityProvider(
        issuer,
        "sentinel-console",
        {
            "user-1": ["sentinel-operators"],
            "viewer-1": ["sentinel-viewers"],
            "admin-1": ["sentinel-administrators"],
            "none-1": ["unrelated"],
        },
    )
    settings = GatewaySettings(
        oidc_issuer=issuer,
        oidc_provider_name="Mock OIDC",
        oidc_client_id="sentinel-console",
        oidc_redirect_url="http://127.0.0.1:5173/oauth2/callback",
        role_mapping={
            "sentinel-viewers": "Viewer",
            "sentinel-operators": "Operator",
            "sentinel-administrators": "Administrator",
        },
        session_secret="local-sso-test-secret",
        public_origin="http://127.0.0.1:5173",
        cookie_secure=False,
    )
    http = httpx.Client(timeout=5.0, follow_redirects=False, verify=True)
    app = create_app(settings, OidcClient(settings, http), http)
    threading.Thread(target=serve, args=(idp.app, 8765), daemon=True).start()
    time.sleep(0.4)
    serve(app, 8081)


if __name__ == "__main__":
    main()
