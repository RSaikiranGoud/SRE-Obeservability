#!/usr/bin/env bash
# Disposable SQL Server, Kafka and Elasticsearch checks. Not for production.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NETWORK=sentinel-platform-test
SQL_NAME=sentinel-sqlserver-test
KAFKA_NAME=sentinel-kafka-test
ES_NAME=sentinel-elasticsearch-test
SQL_PASSWORD="${SENTINEL_SQLSERVER_TEST_PASSWORD:-Sentinel_Test_1}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing $1"; exit 1; }; }
need docker

cleanup() {
  docker rm -f "$SQL_NAME" "$KAFKA_NAME" "$ES_NAME" >/dev/null 2>&1 || true
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker rm -f "$SQL_NAME" "$KAFKA_NAME" "$ES_NAME" >/dev/null 2>&1 || true
docker network rm "$NETWORK" >/dev/null 2>&1 || true
docker network create "$NETWORK" >/dev/null
docker run -d --network "$NETWORK" --name "$SQL_NAME" -e ACCEPT_EULA=Y -e "MSSQL_SA_PASSWORD=$SQL_PASSWORD" mcr.microsoft.com/mssql/server:2022-latest >/dev/null
docker run -d --network "$NETWORK" --name "$ES_NAME" -e discovery.type=single-node -e xpack.security.enabled=false -e ES_JAVA_OPTS="-Xms512m -Xmx512m" docker.elastic.co/elasticsearch/elasticsearch:8.15.3 >/dev/null
docker run -d --network "$NETWORK" --name "$KAFKA_NAME" --hostname "$KAFKA_NAME" \
  -e KAFKA_NODE_ID=1 \
  -e KAFKA_PROCESS_ROLES=broker,controller \
  -e KAFKA_LISTENERS=PLAINTEXT://:9092,CONTROLLER://:9093 \
  -e "KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://$KAFKA_NAME:9092" \
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT \
  -e "KAFKA_CONTROLLER_QUORUM_VOTERS=1@$KAFKA_NAME:9093" \
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 \
  -e KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0 \
  apache/kafka:3.8.1 >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$SQL_NAME" /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$SQL_PASSWORD" -Q "SELECT 1" >/dev/null 2>&1 \
    || docker exec "$SQL_NAME" /opt/mssql-tools/bin/sqlcmd -S localhost -U sa -P "$SQL_PASSWORD" -Q "SELECT 1" >/dev/null 2>&1; then
    break
  fi
  sleep 5
done
for _ in $(seq 1 40); do
  if docker exec "$ES_NAME" curl -fsS "http://127.0.0.1:9200/_cluster/health" >/dev/null 2>&1 \
    || docker run --rm --network "$NETWORK" curlimages/curl:8.10.1 -fsS "http://$ES_NAME:9200/_cluster/health" >/dev/null 2>&1; then
    break
  fi
  sleep 3
done
for _ in $(seq 1 40); do
  if docker exec "$KAFKA_NAME" /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list >/dev/null 2>&1; then
    break
  fi
  sleep 3
done

docker run --rm --network "$NETWORK" \
  -v "$ROOT/backend:/app" -w /app \
  -e SENTINEL_SQLSERVER_TEST_HOST="$SQL_NAME" \
  -e SENTINEL_SQLSERVER_TEST_PORT=1433 \
  -e SENTINEL_SQLSERVER_TEST_USERNAME=sa \
  -e "SENTINEL_SQLSERVER_TEST_PASSWORD=$SQL_PASSWORD" \
  -e SENTINEL_KAFKA_TEST_BOOTSTRAP="$KAFKA_NAME:9092" \
  -e SENTINEL_ELASTICSEARCH_TEST_URL="http://$ES_NAME:9200" \
  python:3.13-slim \
  bash -lc "pip install --no-cache-dir -r requirements.lock >/tmp/pip.log && python3 -m unittest tests.test_platform_live tests.test_platform_intelligence -q"

echo "platform_integration_validate_ok"
