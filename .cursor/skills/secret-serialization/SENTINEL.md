# Sentinel overlay for secret serialization

Read this file before applying `SKILL.md`.

Watch these Sentinel holders and sinks:

- `SENTINEL_API_TOKEN`, LiteLLM keys, Prometheus credentials and Postgres URLs in `backend/sentinel/config.py`
- Pydantic `Diagnosis` dumps and FastAPI responses
- Frontend Zustand persistence (`aurowise-sentinel-v1`) and any adapter that serialises backend payloads
- nginx and backend logs

Do not place tokens in the browser, localStorage, or client-visible nginx config. Do not log settings objects wholesale.
