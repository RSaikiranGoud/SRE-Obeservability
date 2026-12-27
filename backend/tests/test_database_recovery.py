"""Database failures recover without replaying potentially committed writes."""
import asyncio
import os
import threading
import unittest
import uuid
from contextlib import contextmanager
from unittest.mock import MagicMock, patch

import httpx
import psycopg

from sentinel.config import Settings
from sentinel.main import create_app
from sentinel.models import Anomaly, Collection, Series
from sentinel.storage import Store


class RecoveryApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_startup_outage_recovers_and_starts_one_scheduler(self):
        class RecoveringStore(Store):
            attempts = 0

            def open(self):
                self.attempts += 1
                if self.attempts < 5:
                    raise psycopg.OperationalError("password=must-not-leak")
                super().open()

        class Collector:
            async def collect(self, now):
                return Collection(series={"pg_up": [Series({"instance": "pg"},
                    [(now-i*300, 0) for i in reversed(range(5))])]})

        store = RecoveringStore("sqlite:///:memory:")
        settings = Settings(api_token="test-token", prometheus_url="https://metrics.test")
        app = create_app(settings, collector=Collector(), store=store)
        scanned = asyncio.Event()
        permit_retries = asyncio.Event()
        delays = []
        schedule_calls = []

        async def retry_delay(seconds):
            delays.append(seconds)
            await permit_retries.wait()

        async def schedule():
            schedule_calls.append(True)
            result = await app.state.engine.run()
            self.assertEqual(result["status"], "completed")
            scanned.set()
            await asyncio.Event().wait()

        with patch("sentinel.main.DATABASE_RETRY_MAX_SECONDS", 4), \
                patch("sentinel.main.sleep", side_effect=retry_delay), \
                patch.object(app.state.engine, "schedule", side_effect=schedule):
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                    self.assertEqual((await client.get("/health")).status_code, 200)
                    response = await client.get("/ready")
                    self.assertEqual(response.status_code, 503)
                    self.assertNotIn("must-not-leak", response.text)
                    self.assertEqual(schedule_calls, [])
                    permit_retries.set()
                    await asyncio.wait_for(scanned.wait(), 5)
                    self.assertEqual((await client.get("/ready")).status_code, 200)
                    response = await client.get("/api/v1/incidents", headers={"Authorization": "Bearer test-token"})
                    self.assertEqual(len(response.json()["items"]), 1)
                    self.assertEqual(store.get(store.list()[0]["id"])["history"][0]["event"], "detected")
                    self.assertEqual(delays, [1, 2, 4, 4])
                    self.assertEqual(len(schedule_calls), 1)
                    self.assertEqual(settings.scan_interval, 300)
                    self.assertEqual(settings.baseline_days, 7)
        self.assertIsNone(store.connection)

    async def test_shutdown_waits_for_inflight_initialization(self):
        entered, release = threading.Event(), threading.Event()
        class SlowStore(Store):
            attempts = 0
            def open(self):
                self.attempts += 1
                if self.attempts == 1:
                    raise psycopg.OperationalError()
                entered.set()
                release.wait(5)
                super().open()

        store = SlowStore("sqlite:///:memory:")
        app = create_app(Settings(scheduler_enabled=False), collector=object(), store=store)
        with patch("sentinel.main.DATABASE_RETRY_INITIAL_SECONDS", .001):
            async with app.router.lifespan_context(app):
                self.assertTrue(await asyncio.to_thread(entered.wait, 5))
                # Release the worker while lifespan is waiting for cancellation.
                asyncio.get_running_loop().call_later(.02, release.set)
        self.assertIsNone(store.connection)


class ConnectionRecoveryTests(unittest.TestCase):
    def connection(self):
        connection = MagicMock()
        connection.closed = False
        connection.transaction.side_effect = lambda: self.transaction()
        connection.cursor.return_value.fetchone.return_value = (1,)
        return connection

    @contextmanager
    def transaction(self):
        yield

    def store(self, connection):
        store = Store("postgresql://unused-test-target/sentinel")
        store.connection = connection
        self.addCleanup(store.close)
        return store

    def test_idle_broken_connection_replaced(self):
        old, fresh = self.connection(), self.connection()
        old.execute.side_effect = psycopg.OperationalError("connection lost")
        store = self.store(old)
        with patch("psycopg.connect", return_value=fresh) as connect:
            self.assertTrue(store.ping())
        old.close.assert_called_once()
        connect.assert_called_once_with(store.url, connect_timeout=5)
        self.assertIs(store.connection, fresh)

    def test_closed_connection_replaced(self):
        old, fresh = self.connection(), self.connection()
        old.closed = True
        store = self.store(old)
        with patch("psycopg.connect", return_value=fresh):
            self.assertTrue(store.ping())

    def test_outage_then_restoration(self):
        old, fresh = self.connection(), self.connection()
        old.execute.side_effect = psycopg.OperationalError()
        store = self.store(old)
        with patch("psycopg.connect", side_effect=psycopg.OperationalError()):
            with self.assertRaises(psycopg.OperationalError):
                store.ping()
        self.assertIsNone(store.connection)
        with patch("psycopg.connect", return_value=fresh):
            self.assertTrue(store.ping())

    def test_failed_schema_initialization_closes_connection(self):
        connection = self.connection()
        connection.cursor.return_value.execute.side_effect = psycopg.ProgrammingError("schema failure")
        store = self.store(None)
        with patch("psycopg.connect", return_value=connection):
            with self.assertRaises(psycopg.ProgrammingError):
                store.open()
        connection.close.assert_called_once()
        self.assertIsNone(store.connection)

    def test_connection_loss_during_write_is_not_replayed(self):
        connection = self.connection()
        store = self.store(connection)
        with patch("psycopg.connect") as connect:
            with self.assertRaises(psycopg.OperationalError):
                with store.lock, store.transaction():
                    connection.execute("INSERT audit")
                    raise psycopg.OperationalError("commit result unknown")
        self.assertEqual(connection.execute.call_args_list[-1].args, ("INSERT audit",))
        self.assertEqual(connection.execute.call_count, 2)  # preflight + one write
        connect.assert_not_called()
        self.assertIsNone(store.connection)

    def test_sql_errors_are_not_retried(self):
        connection = self.connection()
        store = self.store(connection)
        with patch("psycopg.connect") as connect:
            with self.assertRaises(psycopg.ProgrammingError):
                with store.lock, store.transaction():
                    raise psycopg.ProgrammingError("invalid SQL")
        connect.assert_not_called()
        self.assertIs(store.connection, connection)


@unittest.skipUnless(os.getenv("SENTINEL_TEST_POSTGRES_URL"),
                     "requires dedicated disposable PostgreSQL database")
class PostgresRecoveryTests(unittest.TestCase):
    def test_backend_disconnect_preserves_incident_audit_and_revisions(self):
        store = Store(os.environ["SENTINEL_TEST_POSTGRES_URL"])
        store.open()
        self.addCleanup(store.close)
        finding = Anomaly("recovery_test", "warning", {"test": str(uuid.uuid4())},
                          "Synthetic database recovery test", {"samples": 1})
        diagnosis = {"source": "deterministic", "rca": {"diagnosis_status": "confirmed"}}
        store.reconcile([finding], {finding.fingerprint: diagnosis}, 1, set())
        incident = next(x for x in store.list() if x["fingerprint"] == finding.fingerprint)
        before = store.get(incident["id"])
        revision = store.investigation(incident["id"])
        old = store.connection
        pid = old.info.backend_pid
        # Only the test Store's own backend in the disposable database is killed.
        with psycopg.connect(store.url, autocommit=True) as control:
            self.assertTrue(control.execute("SELECT pg_terminate_backend(%s)", (pid,)).fetchone()[0])
        self.assertTrue(store.ping())
        self.assertIsNot(store.connection, old)
        self.assertEqual(store.get(incident["id"]), before)
        self.assertEqual(store.investigation(incident["id"]), revision)
        store.reconcile([finding], {}, 2, set())
        after = store.get(incident["id"])
        self.assertEqual(after["occurrences"], 2)
        self.assertEqual([event["event"] for event in after["history"]], ["detected", "observed"])
        self.assertEqual(store.investigation(incident["id"]), revision)
