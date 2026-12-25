# Sentinel infrastructure independence audit

**Date:** 25 December 2026

Application defaults no longer embed home-lab DNS, registry or monitoring service names. Environment-specific values belong in Helm values, ConfigMaps and Secrets.

| Assumption | Previous location | Portable control |
| --- | --- | --- |
| Cluster name `aurowise` | `Settings.cluster` default | `SENTINEL_CLUSTER`, Helm `backend.clusterName` |
| Namespace `sentinel-ai-sre` | lab manifests | Helm `namespace` |
| Console DNS `sentinel.k8s.ad.aurowise.com` | frontend Ingress, gateway examples | Helm `ingress.host`, `SENTINEL_PUBLIC_ORIGIN` |
| Prometheus lab service DNS | gateway default URL | `SENTINEL_PROMETHEUS_URL` |
| LiteLLM `litellm.ai-platform.svc` | lab ConfigMap | `SENTINEL_LITELLM_URL` |
| Harbor registry | lab Deployments | Helm `image.*.repository` |
| AD CS issuer `aurowise-adcs` | lab Certificate | Helm `ingress.clusterIssuer` or an existing TLS Secret |
| Keycloak / AD | `identity/` lab overlays | `SENTINEL_OIDC_ISSUER` and any OIDC provider |
| PostgreSQL CNPG names | lab docs | external `SENTINEL_DATABASE_URL` |
| Environment name | incident `cluster` label | `SENTINEL_CLUSTER` |

Application defaults now use `SENTINEL_CLUSTER=default` and empty gateway service URLs. Tests that reconstruct historical `aurowise` fingerprints set the cluster explicitly.

The Aurowise brand, logo and product name stay. Lab manifests under `backend/deploy/` and `k8s/` remain the current home-lab overlay. New customer installs use the Helm chart.

Identity lab files stay lab-specific and are not required to run Sentinel.
