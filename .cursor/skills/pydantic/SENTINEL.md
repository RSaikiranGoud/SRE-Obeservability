# Sentinel overlay for Pydantic

Read this file before applying `SKILL.md`.

- Use Pydantic for untrusted HTTP, model and configuration input in `backend/`. Keep internal detector and collector objects as the existing dataclasses or typed records unless a boundary requires validation.
- Keep `Diagnosis` and related models on `extra="forbid"`. Reject unknown fields.
- Do not introduce Pydantic AI, Logfire, or another agent framework.
- Credential fields must use `SecretStr` or `Field(repr=False, exclude=True)`. See `.cursor/skills/secret-serialization/SKILL.md`.
- Frontend contracts stay in TypeScript. Do not add a Python validation service for the React console.
