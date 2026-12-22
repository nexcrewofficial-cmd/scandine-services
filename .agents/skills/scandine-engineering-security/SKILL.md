---
name: scandine-engineering-security
description: >-
  Cross-cutting engineering workflow for secure, consistent, reusable changes in the existing
  Scan & Dine Express, TypeScript, and Mongoose backend.
---

# Scan & Dine Engineering and Security Playbook

Use this skill for changes crossing feature boundaries, general code reviews, security-sensitive work, and when deciding how to keep future changes consistent. Pair it with the more specific API, database, auth, realtime, module, or monorepo skill.

## 1. Understand before changing

1. Identify the user-visible behavior and its existing route or entry point.
2. Trace the path through route, middleware, controller, service, model/provider, and response/event.
3. Inspect neighboring code and types before designing a new abstraction. Confirm the runtime behavior from source, not comments or stale docs alone.
4. Check existing OpenAPI definitions and tests when the public contract or behavior is involved.
5. Make the smallest complete change. Keep unrelated cleanup, formatting, and renaming out of the patch.

## 2. Preserve the established flow

- Keep route definitions relative and mount them through their domain router. `src/server.ts` owns `/api/v1`.
- Controllers translate HTTP input/output and call services. Services own business rules and data access. Models define persistence shape and indexes.
- Use the feature's established controller wrapper (`asyncHandler` or `errorWrapper`), `AppError` or `generateAPIError`, centralized response helpers, and message constants.
- Reuse existing validators, query utilities, event channels, provider clients, types, and permission middleware before adding alternatives.
- Add shared helpers only when multiple call sites have a stable common behavior. Keep one-off domain logic in that feature.
- Preserve existing endpoint paths, response envelopes, enum values, and event payload contracts unless a change is requested and documented.
- Source files currently contain mixed quote and formatting styles. Match nearby code; do not claim the whole repository is formatted one way or reformat unrelated files.

## 3. Security review checklist

### Identity and authorization

- Authentication proves who made the request; role checks separately decide whether that identity may perform the action.
- Apply the narrowest permission per operation. Separate GET/read permissions from POST/PUT/PATCH/DELETE when their policies differ.
- Do not trust a role, user ID, venue ID, or ownership claim supplied in the body/query/header when a verified request context or database ownership check is available.
- Validate identifiers and request shape at the HTTP boundary. Validate again in service logic when the operation can be called outside HTTP or the value affects security/business invariants.

### Tenant boundaries and database access

- Scope tenant-owned reads and writes to the resolved `venueId`; use `deletedAt: null` for soft-deletable records.
- Combine tenant and resource identifiers in the same query where possible, for example `{ _id: resourceId, venueId, deletedAt: null }`.
- Venue discovery by slug, global platform administration, and selected aggregations may intentionally differ. Explain those exceptions and verify that they cannot expose another tenant's private data.
- Use projections and response allowlists. Never select or return password hashes, PIN hashes, encrypted provider credentials, API keys, or HMAC secrets unless a narrowly scoped credential-management path explicitly requires it.
- Prefer atomic updates and optimistic concurrency for state transitions. Preserve financial settlement history and append ledger corrections rather than rewriting settled records.

### Input, errors, and external systems

- Treat all request data and provider responses as untrusted. Validate with Zod and parse external response payloads before using or returning them.
- Do not build Mongo filters directly from arbitrary request objects. Map allowed query fields explicitly and escape user-provided search text.
- Use request timeouts and bounded payload/query sizes for external or list operations. Keep TLS verification enabled and reject redirects for credentialed integrations where the established client does so.
- Log operational context without credentials, tokens, PINs, raw sensitive bodies, or unfiltered provider payloads. Redact identifiers when they are not needed for diagnosis.
- Return safe, typed errors. Keep stack traces, raw database errors, provider internals, and secrets out of client responses.
- Use cryptographically secure primitives and established libraries for tokens, signatures, and password/PIN hashing. Compare/verify through the existing library workflow; never invent custom crypto.

### Realtime and asynchronous work

- Include the tenant ID in tenant-scoped events and emit only fields the receiving client needs.
- Validate actor permissions before publishing events or triggering consequential side effects.
- Consider duplicate delivery, retries, ordering, and partial failures when a mutation also publishes an event or calls a provider.

## 4. Types, reuse, and maintainability

- Keep strict TypeScript types. Prefer existing domain interfaces and inferred Zod types. Use `unknown` with validation/narrowing at uncertain boundaries; avoid `any`.
- Avoid casts that silence a mismatch. Make request/response mappings explicit and validate the provider shape.
- Keep data transformations in a named service/helper when reused or non-trivial. Do not duplicate authorization, response formatting, or billing request construction.
- Avoid new dependencies for behavior already supported by the stack.
- Preserve ESM `.js` extensions in relative TypeScript imports and avoid feature-folder `index.ts` barrels.
- Follow the touched file's current formatting. If a formatter is used, target only changed files unless broad formatting is explicitly requested.

## 5. Documentation and verification

- Route, request, response, role, or status behavior changes require matching OpenAPI updates.
- Regenerate `postman_collection.json` only when the API contract changed and `npm run postman:gen` is the established generator.
- Build after TypeScript changes (`npm.cmd run build` in PowerShell, `npm run build` in other shells). Do not report build success as proof of live integration behavior.
- Run tests when requested or required by the task. Prefer the smallest relevant existing test suite; do not create test infrastructure unrelated to the request.
- Review the final diff and report changed files, security-relevant behavior, build/test results, and anything not exercised.

## 6. Stop conditions

Ask for clarification only when a missing product rule changes authorization, tenant ownership, financial correctness, or an externally visible contract and cannot be inferred from established code. Continue independent inspection and non-dependent work while resolving such a question. Do not weaken a permission check or data invariant to make a request pass without confirming intended access.
