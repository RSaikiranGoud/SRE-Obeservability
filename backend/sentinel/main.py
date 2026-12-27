import asyncio
from asyncio import sleep
import contextlib
import secrets
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from typing import Literal
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from .config import Settings
from .prometheus import Prometheus, Collector
from .storage import Store
from .engine import Engine
from . import __version__
from .datasources import catalogue as datasource_catalogue
from .intelligence import FIXTURES, evaluate_fixture
from .onboarding import registration, test_connection
from .clusters import incident_in_scope, registry as cluster_registry, scope_request
from .metrics import render as render_metrics
from fastapi.responses import PlainTextResponse
from .prometheus import Prometheus
from .telemetry_query import catalogue_payload, execute_query
from .alertmanager import Alertmanager, AlertmanagerError, normalise_alerts
from .inventory import InventoryError, collect as collect_inventory, incident_relationships
from .loki import Loki, LokiError
from .investigation_models import catalogue, validated_catalogue
from .copilot import answer_question
from . import jira as jira_adapter
import re


class InvestigateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Literal["deterministic", "litellm", "grok"] | None = None
    model: str | None = Field(default=None, max_length=64)


class ConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, max_length=120)
    incident_id: str | None = Field(default=None, max_length=36)
    model_id: str | None = Field(default=None, max_length=80)


class CopilotMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=2000)
    provider: Literal["deterministic", "litellm", "grok"] | None = None
    model: str | None = Field(default=None, max_length=80)
    incident_id: str | None = Field(default=None, max_length=36)


class JiraCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: bool = False
    summary: str | None = Field(default=None, max_length=240)
    description: str | None = Field(default=None, max_length=30000)


class JiraLinkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    issue_key: str = Field(min_length=3, max_length=32)


OWNER = re.compile(r"^[A-Za-z0-9._:@-]{1,128}$")
ROLE_RANK = {"Viewer": 1, "Operator": 2, "Administrator": 3}


DATABASE_RETRY_INITIAL_SECONDS = 1
DATABASE_RETRY_MAX_SECONDS = 30


def create_app(settings=None, collector=None, store=None, investigator=None, alertmanager=None, kubernetes=None):
    s = settings or Settings.from_env()
    db = store or Store(s.database_url)
    owned_client = None if collector else Prometheus(s)
    collector = collector or Collector(owned_client)
    engine = Engine(s, collector, db, investigator)
    telemetry_client = getattr(collector, "client", None) or Prometheus(s)
    alertmanager = alertmanager or Alertmanager(s)
    kubernetes = kubernetes or engine.kubernetes
    loki = Loki(s)
    state = {"database": False, "startup_error": None}

    async def initialize_database():
        opening = asyncio.create_task(asyncio.to_thread(db.open))
        try:
            await asyncio.shield(opening)
        except asyncio.CancelledError:
            # to_thread cannot stop its worker. Wait before lifespan closes the
            # store so a cancelled retry cannot open a connection after shutdown.
            with contextlib.suppress(Exception):
                await opening
            raise
        except Exception:
            # Never expose connection strings or driver error text.
            state["startup_error"] = "database_unavailable"
            return
        state["database"] = True
        state["startup_error"] = None

    async def supervise_database():
        delay = DATABASE_RETRY_INITIAL_SECONDS
        while not state["database"]:
            await sleep(delay)
            await initialize_database()
            delay = min(delay * 2, DATABASE_RETRY_MAX_SECONDS)
        if s.scheduler_enabled:
            await engine.schedule()

    @asynccontextmanager
    async def lifespan(app):
        await initialize_database()
        task = asyncio.create_task(supervise_database())
        try:
            yield
        finally:
            if task:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            if owned_client:
                await owned_client.close()
            elif telemetry_client is not getattr(collector, "client", None):
                await telemetry_client.close()
            await asyncio.to_thread(db.close)

    app = FastAPI(title="Aurowise Sentinel", version=__version__, lifespan=lifespan)
    app.state.engine = engine
    security = HTTPBearer(auto_error=False)

    def authenticate(credentials: HTTPAuthorizationCredentials | None = Depends(security)):
        if not s.api_token:
            raise HTTPException(503, "api_auth_not_configured")
        if not credentials or not secrets.compare_digest(credentials.credentials, s.api_token):
            raise HTTPException(401, "invalid_credentials", headers={"WWW-Authenticate": "Bearer"})

    async def storage_ready():
        if not state["database"]:
            raise HTTPException(503, "database_unavailable")
        try:
            await asyncio.to_thread(db.ping)
        except Exception:
            raise HTTPException(503, "database_unavailable") from None

    @app.get("/health")
    def health():
        return {"status": "alive", "version": __version__, "mode": "read_only"}

    @app.get("/metrics")
    async def metrics():
        store_ok = False
        if state["database"]:
            try:
                store_ok = bool(await asyncio.to_thread(db.ping))
            except Exception:
                store_ok = False
        return PlainTextResponse(render_metrics(engine, store_ok), media_type="text/plain; version=0.0.4")

    @app.get("/ready")
    async def ready():
        await storage_ready()
        if not s.api_token or not s.prometheus_url or engine.last_scan is None or time.time() - engine.last_scan > max(2*s.scan_interval, 60) or engine.last_error:
            raise HTTPException(503, "dependencies_or_scan_not_ready")
        return {"status": "ready"}

    @app.get("/api/v1/metrics/status", dependencies=[Depends(authenticate)])
    def metrics_status():
        collection = engine.last_collection
        return {"last_scan": engine.last_scan, "error": engine.last_error, "failures": collection.failures if collection else {}, "gaps": collection.gaps if collection else [], "retired_resources": collection.retired_resources if collection else [], "interface_inventories": collection.interface_inventories if collection else {}, "unavailable": collection.unavailable if collection else [], "baseline_days_requested": s.baseline_days, "resolution_seconds": s.resolution}

    @app.get("/api/v1/detectors/shadow", dependencies=[Depends(authenticate)])
    def detector_shadow():
        return engine.last_shadow

    @app.get("/api/v1/clusters", dependencies=[Depends(authenticate)])
    def clusters():
        try:
            return cluster_registry(s)
        except ValueError as exc:
            raise HTTPException(500, str(exc)) from None

    @app.get("/api/v1/anomalies", dependencies=[Depends(authenticate)])
    def anomalies(limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0), cluster: str | None = None, environment: str | None = None):
        try:
            scope = scope_request(s, cluster, environment)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        if not scope["available"]:
            return {"items": [], "total": 0, "scope": scope}
        items = [a.to_dict() for a in engine.anomalies if incident_in_scope({"anomaly": a.to_dict()}, s, cluster or s.cluster, environment)]
        return {"items": items[offset:offset+limit], "total": len(items)}

    @app.get("/api/v1/incidents", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incidents(limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0), status: str | None = Query(None, pattern="^(open|resolved|retired)$"), cluster: str | None = None, environment: str | None = None):
        try:
            scope = scope_request(s, cluster, environment)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        if not scope["available"]:
            return {"items": [], "scope": scope}
        scoped = []
        store_offset = 0
        scanned = 0
        needed = offset + limit
        while scanned < 5000 and len(scoped) < needed:
            batch = await asyncio.to_thread(db.list, 500, store_offset, status)
            if not batch:
                break
            scanned += len(batch)
            store_offset += len(batch)
            scoped.extend(item for item in batch if incident_in_scope(item, s, cluster or s.cluster, environment))
            if len(batch) < 500:
                break
        return {"items": scoped[offset:offset+limit]}

    @app.get("/api/v1/incidents/{incident_id}", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident(incident_id: str):
        result = await asyncio.to_thread(db.get, incident_id)
        if result is None or not incident_in_scope(result, s):
            raise HTTPException(404, "incident_not_found")
        return result

    @app.post("/api/v1/analysis/run", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def run():
        result = await engine.run()
        if result["status"] == "already_running":
            raise HTTPException(409, "analysis_already_running")
        if result["status"] == "failed":
            raise HTTPException(503, "analysis_failed")
        return result

    @app.get("/api/v1/incidents/{incident_id}/investigation", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def investigation(incident_id: str):
        result = await asyncio.to_thread(db.investigation, incident_id)
        if result is None:
            raise HTTPException(404, "incident_not_found")
        return result

    @app.get("/api/v1/incidents/{incident_id}/logs", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_logs(incident_id: str, request: Request):
        if request.query_params:
            raise HTTPException(400, "unexpected_query")
        incident = await asyncio.to_thread(db.get, incident_id)
        if incident is None:
            raise HTTPException(404, "incident_not_found")
        try:
            return await loki.query_incident((incident.get("anomaly") or {}).get("resource") or {}, incident.get("last_observed") or incident.get("last_detected"))
        except PermissionError as exc:
            raise HTTPException(503, str(exc)) from None
        except LokiError as exc:
            raise HTTPException(503, str(exc)) from None

    def identity(request: Request):
        owner = (request.headers.get("x-sentinel-user") or "service").strip()
        role = (request.headers.get("x-sentinel-role") or "Administrator").strip()
        if not OWNER.fullmatch(owner):
            raise HTTPException(400, "invalid_identity")
        if role not in ROLE_RANK:
            raise HTTPException(403, "unauthorised")
        return owner, role

    def require_role(request: Request, needed: str):
        owner, role = identity(request)
        if ROLE_RANK[role] < ROLE_RANK[needed]:
            raise HTTPException(403, "unauthorised")
        return owner, role

    @app.get("/api/v1/investigation/models", dependencies=[Depends(authenticate)])
    async def investigation_models():
        return await validated_catalogue(s)

    @app.get("/api/v1/copilot/models", dependencies=[Depends(authenticate)])
    async def copilot_models():
        return await validated_catalogue(s)

    @app.get("/api/v1/copilot/conversations", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_conversations(request: Request):
        owner, role = identity(request)
        return {"items": await asyncio.to_thread(db.list_conversations, owner, role == "Administrator")}

    @app.post("/api/v1/copilot/conversations", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_create(request: Request):
        owner, _role = identity(request)
        payload = {}
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                payload = ConversationCreate.model_validate(await request.json()).model_dump()
            except ValidationError:
                raise HTTPException(400, "unsupported_copilot_request") from None
        title = (payload.get("title") or "New conversation").strip() or "New conversation"
        return await asyncio.to_thread(db.create_conversation, owner, title, payload.get("incident_id"), s.environment, s.cluster, payload.get("model_id"), time.time())

    @app.get("/api/v1/copilot/conversations/{conversation_id}", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_conversation(conversation_id: str, request: Request):
        owner, role = identity(request)
        result = await asyncio.to_thread(db.conversation, conversation_id, owner, role == "Administrator")
        if result is None:
            raise HTTPException(404, "conversation_not_found")
        return result

    @app.post("/api/v1/copilot/conversations/{conversation_id}/messages", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_message(conversation_id: str, request: Request):
        owner, role = identity(request)
        conversation = await asyncio.to_thread(db.conversation, conversation_id, owner, role == "Administrator")
        if conversation is None:
            raise HTTPException(404, "conversation_not_found")
        try:
            payload = CopilotMessage.model_validate(await request.json()).model_dump()
        except (ValidationError, Exception):
            raise HTTPException(400, "unsupported_copilot_request") from None
        incident_id = payload.get("incident_id") or conversation.get("incident_id")
        selection = {"provider": payload.get("provider"), "model": payload.get("model")}
        context = {"settings": s, "store": db, "engine": engine, "telemetry": telemetry_client, "kubernetes": kubernetes, "loki": loki, "incident_id": incident_id}
        try:
            answer = await answer_question(s, context, payload["question"], selection)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        now = time.time()
        title = conversation["title"] if conversation["title"] != "New conversation" else payload["question"][:80]
        await asyncio.to_thread(db.add_conversation_message, conversation_id, owner, "user", {"question": payload["question"]}, now, role == "Administrator")
        updated = await asyncio.to_thread(db.add_conversation_message, conversation_id, owner, "assistant", answer, now, role == "Administrator", title, payload.get("model") or payload.get("provider"))
        return {"conversation": updated, "answer": answer}

    @app.post("/api/v1/copilot/conversations/{conversation_id}/archive", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_archive(conversation_id: str, request: Request):
        owner, role = identity(request)
        result = await asyncio.to_thread(db.set_conversation_status, conversation_id, owner, "archived", time.time(), role == "Administrator")
        if result is None:
            raise HTTPException(404, "conversation_not_found")
        return result

    @app.post("/api/v1/copilot/conversations/{conversation_id}/delete", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def copilot_delete(conversation_id: str, request: Request):
        owner, role = identity(request)
        result = await asyncio.to_thread(db.set_conversation_status, conversation_id, owner, "deleted", time.time(), role == "Administrator")
        if result is None:
            raise HTTPException(404, "conversation_not_found")
        return {"id": conversation_id, "status": "deleted"}

    @app.get("/api/v1/integrations/jira", dependencies=[Depends(authenticate)])
    def jira_integration():
        return jira_adapter.public_status(s)

    @app.post("/api/v1/integrations/jira/test", dependencies=[Depends(authenticate)])
    async def jira_test(request: Request):
        require_role(request, "Administrator")
        return await asyncio.to_thread(jira_adapter.test_connection, s)

    @app.get("/api/v1/integrations/jira/projects", dependencies=[Depends(authenticate)])
    async def jira_projects(request: Request):
        require_role(request, "Administrator")
        return await asyncio.to_thread(jira_adapter.discover_projects, s)

    @app.get("/api/v1/integrations/jira/issue-types", dependencies=[Depends(authenticate)])
    async def jira_issue_types(request: Request):
        require_role(request, "Administrator")
        return await asyncio.to_thread(jira_adapter.discover_issue_types, s)

    @app.get("/api/v1/incidents/{incident_id}/jira", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_jira(incident_id: str):
        incident = await asyncio.to_thread(db.get, incident_id)
        if incident is None:
            raise HTTPException(404, "incident_not_found")
        return jira_adapter.status_payload(s, db, incident_id)

    @app.post("/api/v1/incidents/{incident_id}/jira/preview", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_jira_preview(incident_id: str, request: Request):
        require_role(request, "Viewer")
        incident = await asyncio.to_thread(db.get, incident_id)
        if incident is None:
            raise HTTPException(404, "incident_not_found")
        investigation = await asyncio.to_thread(db.investigation, incident_id)
        return jira_adapter.preview_ticket(s, incident, investigation, await asyncio.to_thread(db.jira_link, incident_id))

    @app.post("/api/v1/incidents/{incident_id}/jira/create", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_jira_create(incident_id: str, request: Request):
        require_role(request, "Operator")
        try:
            payload = JiraCreateRequest.model_validate(await request.json())
        except (ValidationError, Exception):
            raise HTTPException(400, "unsupported_jira_request") from None
        if not payload.confirm:
            raise HTTPException(400, "jira_confirmation_required")
        if not jira_adapter.configured(s):
            raise HTTPException(503, "jira_unconfigured")
        incident = await asyncio.to_thread(db.get, incident_id)
        if incident is None:
            raise HTTPException(404, "incident_not_found")
        existing = await asyncio.to_thread(db.jira_link, incident_id)
        if existing:
            return {"status": "exists", "link": existing}
        correlation = incident.get("correlation") or {}
        primary = correlation.get("primary_id")
        if primary and primary != incident_id:
            primary_link = await asyncio.to_thread(db.jira_link, primary)
            if primary_link:
                return {"status": "correlated", "link": primary_link, "primary_incident_id": primary}
        investigation = await asyncio.to_thread(db.investigation, incident_id)
        preview = jira_adapter.apply_preview_edits(
            jira_adapter.preview_ticket(s, incident, investigation, None),
            payload.summary,
            payload.description,
        )
        try:
            created = await asyncio.to_thread(jira_adapter.create_issue, s, preview)
        except PermissionError:
            raise HTTPException(503, "jira_unconfigured") from None
        except Exception:
            raise HTTPException(503, "jira_create_failed") from None
        link = await asyncio.to_thread(db.save_jira_link, incident_id, {**created, "status": "created", "summary": preview["summary"]}, time.time(), "created")
        return {"status": "created", "link": link, "preview": preview}

    @app.post("/api/v1/incidents/{incident_id}/jira/link", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_jira_link(incident_id: str, request: Request):
        require_role(request, "Operator")
        try:
            payload = JiraLinkRequest.model_validate(await request.json())
        except (ValidationError, Exception):
            raise HTTPException(400, "unsupported_jira_request") from None
        if not jira_adapter.configured(s):
            raise HTTPException(503, "jira_unconfigured")
        incident = await asyncio.to_thread(db.get, incident_id)
        if incident is None:
            raise HTTPException(404, "incident_not_found")
        existing = await asyncio.to_thread(db.jira_link, incident_id)
        if existing:
            return {"status": "exists", "link": existing}
        try:
            fetched = await asyncio.to_thread(jira_adapter.fetch_issue, s, payload.issue_key)
        except ValueError:
            raise HTTPException(400, "invalid_jira_issue_key") from None
        except KeyError:
            raise HTTPException(404, "jira_issue_not_found") from None
        except Exception:
            raise HTTPException(503, "jira_connection_failed") from None
        link = await asyncio.to_thread(db.save_jira_link, incident_id, fetched, time.time(), "linked")
        return {"status": "linked", "link": link}

    @app.post("/api/v1/incidents/{incident_id}/jira/refresh", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def incident_jira_refresh(incident_id: str, request: Request):
        require_role(request, "Operator")
        existing = await asyncio.to_thread(db.jira_link, incident_id)
        if not existing:
            raise HTTPException(404, "jira_link_not_found")
        if not jira_adapter.configured(s):
            raise HTTPException(503, "jira_unconfigured")
        try:
            fetched = await asyncio.to_thread(jira_adapter.fetch_issue, s, existing["issue_key"])
        except Exception:
            raise HTTPException(503, "jira_connection_failed") from None
        link = await asyncio.to_thread(db.save_jira_link, incident_id, {**existing, **fetched, "last_sync": time.time()}, time.time(), "refreshed")
        return {"status": "refreshed", "link": link}

    @app.get("/api/v1/datasources", dependencies=[Depends(authenticate)])
    def datasources():
        return registration(s, engine.last_platform)

    @app.post("/api/v1/datasources/{source_id}/test", dependencies=[Depends(authenticate)])
    async def datasource_test(source_id: str, request: Request):
        if request.query_params:
            raise HTTPException(400, "unexpected_query")
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                payload = await request.json()
            except Exception:
                raise HTTPException(400, "unsupported_datasource_request") from None
            if payload not in ({}, None):
                raise HTTPException(400, "unsupported_datasource_request")
        try:
            return await test_connection(s, source_id, prometheus=telemetry_client)
        except ValueError:
            raise HTTPException(404, "unknown_data_source") from None

    @app.get("/api/v1/intelligence", dependencies=[Depends(authenticate)])
    def intelligence():
        payload = dict(engine.last_platform)
        payload["credentials"] = "server_side_only"
        return payload

    @app.get("/api/v1/intelligence/fixtures", dependencies=[Depends(authenticate)])
    def intelligence_fixtures():
        return {"items": [{"id": name, "findings": evaluate_fixture(name)} for name in FIXTURES], "mode": "fixture"}

    @app.get("/api/v1/telemetry/catalogue", dependencies=[Depends(authenticate)])
    async def telemetry_catalogue():
        return catalogue_payload(s)

    @app.get("/api/v1/telemetry/query", dependencies=[Depends(authenticate)])
    async def telemetry_query(request: Request):
        try:
            return await execute_query(s, telemetry_client, dict(request.query_params))
        except PermissionError as exc:
            raise HTTPException(503, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except RuntimeError as exc:
            raise HTTPException(503, str(exc)) from None

    @app.get("/api/v1/alerts", dependencies=[Depends(authenticate)])
    async def alerts(request: Request):
        if request.query_params:
            raise HTTPException(400, "unexpected_query")
        try:
            payload = await alertmanager.alerts()
        except PermissionError as exc:
            raise HTTPException(503, str(exc)) from None
        except AlertmanagerError as exc:
            raise HTTPException(503, str(exc)) from None
        incidents = []
        if state["database"]:
            incidents = await asyncio.to_thread(db.list, 200, 0, "open")
        items = normalise_alerts(payload, s, incidents)
        return {"status": "ok" if items else "empty", "environment": s.cluster, "items": items, "total": len(items)}

    @app.get("/api/v1/inventory", dependencies=[Depends(authenticate)])
    async def inventory(request: Request):
        try:
            return await collect_inventory(s, kubernetes, dict(request.query_params))
        except PermissionError as exc:
            raise HTTPException(503, str(exc)) from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        except InventoryError as exc:
            raise HTTPException(503, str(exc)) from None

    @app.post("/api/v1/incidents/{incident_id}/investigate", dependencies=[Depends(authenticate), Depends(storage_ready)])
    async def investigate(incident_id: str, request: Request):
        payload = {}
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                payload = InvestigateRequest.model_validate(await request.json()).model_dump(exclude_none=True)
            except ValidationError:
                raise HTTPException(400, "unsupported_investigation_request") from None
        try:
            result = await engine.investigate_incident(incident_id, payload or None)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        if result.get("status") == "not_found":
            raise HTTPException(404, "incident_not_found")
        if result.get("status") in {"already_running", "incident_not_open"}:
            raise HTTPException(409, result["status"])
        if result.get("status") == "rate_limited":
            raise HTTPException(429, "investigation_rate_limited", headers={"Retry-After": str(s.manual_investigation_interval)})
        if result.get("status") in {"investigation_failed", "investigation_timeout"}:
            raise HTTPException(503, result["status"])
        return result

    return app


app = create_app()
