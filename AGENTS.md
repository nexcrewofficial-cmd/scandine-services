# Scan & Dine Backend Agent Guide

This file is the repository entry point for AI agents. Keep changes aligned with the current Express + TypeScript + Mongoose codebase. Do not introduce NestJS conventions or migrate architecture unless explicitly requested.

## Repository facts

- Node.js 20+, TypeScript 5.6, ESM (`type: module`), `NodeNext`, strict TypeScript.
- Express 4, Mongoose 8, MongoDB, Zod, Socket.io, Redis/ioredis, Pino.
- There is no Stripe dependency in `package.json`; do not document or add Stripe behavior without an explicit feature request.
- `src/server.ts` mounts auth, menu, and orders under `/api/v1`; `SERVICE_NAME` selects `ALL`, `AUTH`, `MENU`, `ORDERS`, or `WS`.
- Business code is in `src/modules/<domain>/<feature>/`. Shared infrastructure is in `src/shared/`.
- Local imports use `.js` extensions. Keep feature files together; do not add feature-folder barrel files.
- Source formatting is currently mixed. Follow the touched file’s local style and use focused formatting; do not reformat unrelated files. Prefer double quotes in new code when consistent with the surrounding file.

## Skills

Read the relevant project skill before editing. For cross-cutting work, read `scandine-engineering-security` as well.

| Work | Skill |
| --- | --- |
| Cross-cutting engineering, secure changes, reuse, review workflow | `.agents/skills/scandine-engineering-security/SKILL.md` |
| Repository layout, routing, execution modes | `.agents/skills/scandine-monorepo-standards/SKILL.md` |
| New or changed feature modules | `.agents/skills/scandine-module-development/SKILL.md` |
| HTTP routes, validation, controllers, API docs | `.agents/skills/scandine-api-standards/SKILL.md` |
| MongoDB schemas, indexes, queries | `.agents/skills/scandine-database-mongoose/SKILL.md` |
| JWT, RBAC, tenant context, customer sessions, PINs | `.agents/skills/scandine-auth-security/SKILL.md` |
| Redis events, Socket.io, realtime payloads | `.agents/skills/scandine-realtime-event-bus/SKILL.md` |

## Change workflow

1. Restate the requested behavior and identify the route, controller, service, model, and shared dependencies involved.
2. Read the relevant skill and inspect neighboring implementations, types, validators, tests, and OpenAPI entries.
3. Preserve existing public contracts and architecture unless the task explicitly changes them. Reuse shared utilities and types; avoid duplicate helpers and unrelated refactors.
4. Validate untrusted input at the boundary with existing Zod middleware. Keep authorization and tenant scoping explicit. Do not trust client-supplied ownership, role, price, or settlement state.
5. Keep controllers thin. Put business rules and database access in services. Use the established `asyncHandler`/`errorWrapper`, `AppError`/`generateAPIError`, response helpers, message constants, and event bus patterns already used by that feature.
6. For route or response changes, update `src/docs/openapi.json`; regenerate Postman only if the API contract changed and the generator is available.
7. Review the diff for secrets, unsafe query scope, accidental formatting churn, and unrelated files. Run `npm.cmd run build` after TypeScript changes (PowerShell) or `npm run build` elsewhere. Run tests only when requested or when the task explicitly requires them.
8. Report what changed and what verification ran. Distinguish a successful build from live API or database verification.

## Security and data rules

- Treat JWTs, API keys, HMAC secrets, PINs, password hashes, customer identifiers, and billing payloads as sensitive. Never paste or log live credentials; redact them in examples and diagnostics.
- Authentication and authorization are separate: verify identity, then apply the narrowest role check for each route. Keep read access and mutation access separate when permissions differ.
- Resolve venue context from trusted authenticated context where possible. For every tenant-owned database operation, include the tenant scope and soft-delete condition when the model supports them. Explicitly document intentional global, venue lookup, or aggregate queries.
- Never accept a tenant ID from request input as authorization by itself. Confirm resource ownership in the service query.
- Do not return `passwordHash`, `pinCodeHash`, credential ciphertext, API keys, or HMAC secrets. Use explicit projections/response schemas and allowlists for external provider data.
- Use soft deletion for business records when that model supports it. Do not hard-delete financial or order history. Preserve settled financial records; record adjustments as new ledger entries.
- External requests must use the established provider/client, timeout and response validation. Do not disable TLS checks, follow unsafe redirects, or expose provider credentials. Avoid logging request bodies that contain personal or financial data.
- Prefer typed errors and safe error envelopes. Do not expose stack traces, raw provider responses, database errors, or secrets to clients.
- Keep event payloads tenant-scoped and minimal. Do not publish secrets or unnecessary customer data.

## Project conventions

- Routes define relative paths; domain routers aggregate them; `src/server.ts` owns `/api/v1` mounting.
- Use existing Zod validation and middleware patterns. Do not create duplicate validation or response frameworks.
- Reuse `src/shared/utils/`, `src/shared/constants/messages.constant.ts`, and existing domain types where they fit. Add a shared helper only when it has multiple callers and a clear shared contract.
- Follow the existing response helper and list-result shape for the touched feature. Do not assume every list uses the same pagination envelope; check its controller, service, and OpenAPI definition.
- Avoid `any`; use domain types, `unknown` plus narrowing, or documented third-party boundaries.
- Never perform a broad formatting pass or schema/dependency change as incidental cleanup.
