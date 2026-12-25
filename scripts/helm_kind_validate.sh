#!/usr/bin/env bash
# Disposable Helm install, upgrade, rollback and uninstall validation.
# Does not target the home-lab Sentinel namespace.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLUSTER="${KIND_CLUSTER:-sentinel-helm}"
NAMESPACE="${SENTINEL_NAMESPACE:-sentinel}"
RELEASE="${SENTINEL_RELEASE:-sentinel}"
WORKDIR="${TMPDIR:-/tmp}/sentinel-helm-validate"
mkdir -p "$WORKDIR"

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing $1"; exit 1; }; }
need docker
need kind
need helm
need kubectl

cleanup() {
  if [[ "${KEEP_KIND:-}" != "1" ]]; then
    kind delete cluster --name "$CLUSTER" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if ! kind get clusters | grep -qx "$CLUSTER"; then
  kind create cluster --name "$CLUSTER" --wait 120s
fi
kubectl config use-context "kind-$CLUSTER" >/dev/null

docker build -t sentinel:helm-test "$ROOT/backend"
docker build -t sentinel-frontend:helm-test "$ROOT"
docker build -t sentinel-auth-gateway:helm-test "$ROOT/gateway"
kind load docker-image sentinel:helm-test --name "$CLUSTER"
kind load docker-image sentinel-frontend:helm-test --name "$CLUSTER"
kind load docker-image sentinel-auth-gateway:helm-test --name "$CLUSTER"

kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "$NAMESPACE" create secret generic sentinel-secrets \
  --from-literal=SENTINEL_DATABASE_URL='postgresql://sentinel:sentinel@postgres:5432/sentinel' \
  --from-literal=SENTINEL_API_TOKEN='helm-test-token' \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n "$NAMESPACE" apply -f - <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres
spec:
  replicas: 1
  selector:
    matchLabels: { app: postgres }
  template:
    metadata:
      labels: { app: postgres }
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          env:
            - { name: POSTGRES_USER, value: sentinel }
            - { name: POSTGRES_PASSWORD, value: sentinel }
            - { name: POSTGRES_DB, value: sentinel }
          ports:
            - containerPort: 5432
---
apiVersion: v1
kind: Service
metadata:
  name: postgres
spec:
  selector: { app: postgres }
  ports:
    - port: 5432
      targetPort: 5432
EOF
kubectl -n "$NAMESPACE" rollout status deploy/postgres --timeout=180s
kubectl -n "$NAMESPACE" apply -f - <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: prometheus
spec:
  replicas: 1
  selector:
    matchLabels: { app: prometheus }
  template:
    metadata:
      labels: { app: prometheus }
    spec:
      containers:
        - name: prometheus
          image: prom/prometheus:v2.55.1
          args: ["--config.file=/etc/prometheus/prometheus.yml"]
          ports:
            - containerPort: 9090
          volumeMounts:
            - name: config
              mountPath: /etc/prometheus
      volumes:
        - name: config
          configMap:
            name: prometheus-config
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-config
data:
  prometheus.yml: |
    global:
      scrape_interval: 15s
    scrape_configs:
      - job_name: prometheus
        static_configs:
          - targets: ["localhost:9090"]
---
apiVersion: v1
kind: Service
metadata:
  name: prometheus
spec:
  selector: { app: prometheus }
  ports:
    - port: 9090
      targetPort: 9090
EOF
kubectl -n "$NAMESPACE" rollout status deploy/prometheus --timeout=180s

kubectl -n "$NAMESPACE" create secret tls sentinel-tls \
  --cert="$WORKDIR/tls.crt" --key="$WORKDIR/tls.key" \
  --dry-run=client -o yaml >/dev/null 2>&1 || true
if [[ ! -f "$WORKDIR/tls.crt" ]]; then
  openssl req -x509 -nodes -newkey rsa:2048 -keyout "$WORKDIR/tls.key" -out "$WORKDIR/tls.crt" -subj "/CN=sentinel.example.com" -days 1 >/dev/null 2>&1
fi
kubectl -n "$NAMESPACE" create secret tls sentinel-tls --cert="$WORKDIR/tls.crt" --key="$WORKDIR/tls.key" --dry-run=client -o yaml | kubectl apply -f -

VALUES="$WORKDIR/values.yaml"
cat > "$VALUES" <<EOF
image:
  pullPolicy: IfNotPresent
  frontend: { repository: sentinel-frontend, tag: helm-test }
  backend: { repository: sentinel, tag: helm-test }
  gateway: { repository: sentinel-auth-gateway, tag: helm-test }
backend:
  prometheusUrl: http://prometheus:9090
  kubernetesUrl: https://kubernetes.default.svc
  detectorShadowEnabled: true
  incidentPersistenceEnabled: false
gateway:
  enabled: true
  oidcIssuer: https://idp.example.com
  oidcClientId: sentinel
  oidcRedirectUrl: https://sentinel.example.com/oauth2/callback
  publicOrigin: https://sentinel.example.com
ingress:
  enabled: true
  host: sentinel.example.com
  tlsSecretName: sentinel-tls
networkPolicy:
  enabled: true
postgresql:
  external: true
  existingSecret: sentinel-secrets
EOF

helm upgrade --install "$RELEASE" "$ROOT/charts/sentinel" -n "$NAMESPACE" -f "$ROOT/charts/sentinel/values-standard.yaml" -f "$VALUES" --wait --timeout 10m
kubectl -n "$NAMESPACE" get deploy,job,networkpolicy,ingress,secret
kubectl -n "$NAMESPACE" get deploy "$RELEASE" -o jsonpath='{.spec.template.spec.containers[0].resources.requests.cpu}{"\n"}'
kubectl -n "$NAMESPACE" get networkpolicy
kubectl -n "$NAMESPACE" get ingress "$RELEASE" -o jsonpath='{.spec.tls[0].secretName}{"\n"}'
kubectl -n "$NAMESPACE" get deploy "$RELEASE-gateway" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="SENTINEL_OIDC_ISSUER")].value}{"\n"}'
kubectl -n "$NAMESPACE" exec deploy/postgres -- psql -U sentinel -d sentinel -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'"

ready=false
for _ in $(seq 1 60); do
  if kubectl -n "$NAMESPACE" exec deploy/"$RELEASE" -- python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=5)" >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 5
done
if [[ "$ready" != "true" ]]; then
  kubectl -n "$NAMESPACE" get pods
  kubectl -n "$NAMESPACE" logs deploy/"$RELEASE" --tail=80 || true
  kubectl -n "$NAMESPACE" exec deploy/"$RELEASE" -- python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5).read().decode())" || true
  echo "backend_not_ready"
  exit 1
fi
kubectl -n "$NAMESPACE" exec deploy/"$RELEASE" -- python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=5).read().decode())"

helm upgrade "$RELEASE" "$ROOT/charts/sentinel" -n "$NAMESPACE" -f "$ROOT/charts/sentinel/values-standard.yaml" -f "$VALUES" --set frontend.replicas=1 --wait --timeout 10m
helm rollback "$RELEASE" 1 -n "$NAMESPACE" --wait --timeout 10m
helm uninstall "$RELEASE" -n "$NAMESPACE"
kubectl -n "$NAMESPACE" get deploy postgres
kubectl -n "$NAMESPACE" exec deploy/postgres -- psql -U sentinel -d sentinel -c 'SELECT 1'
echo "helm_kind_validate_ok"
