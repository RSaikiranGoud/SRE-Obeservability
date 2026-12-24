# Fault-testing namespace design

**Date:** 24 December 2026  
**Status:** Design only. The namespace is not created. No faults are injected.

## Intent

A later approved stage needs an isolated namespace for controlled failure injection. Production and shared lab workloads stay untouched.

## Proposed namespace

- Name: `sentinel-fault-lab`
- Labels: `sentinel.aurowise.com/purpose=fault-testing`, `pod-security.kubernetes.io/enforce=restricted`
- ResourceQuota: 2 CPU, 2Gi memory, 10 pods, 5 PVCs
- LimitRange: small default requests and limits
- NetworkPolicy: default deny ingress and egress, with explicit DNS and Sentinel read paths only after approval
- No production selectors, shared databases or monitoring write access
- Separate image pull policy and no privileged pods

## Allowed later experiments

Only after deployment approval:

- CrashLoopBackOff and OOMKilled demo pods
- Unschedulable resource requests
- Failed rollout with a bad image
- PVC pending against a non-production storage class

## Prohibited overnight

- Creating the namespace
- Injecting faults
- Touching Active Directory, Keycloak, Harbor, CNPG or LiteLLM
- Running destructive tests against the live estate
