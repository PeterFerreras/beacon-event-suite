# Dominican Location Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace free-text province and sector fields with fixed, dependent Province and Municipality-or-Municipal-District dropdowns backed by an official Dominican territorial catalog.

**Architecture:** Store one canonical JSON catalog in `backend/config/` so React and PHP consume the same data and standalone backend deployments include it. The public form filters the second dropdown by province and the backend validates submitted pairs against that catalog; event settings no longer configure locations.

**Tech Stack:** React 19, TypeScript, PHP 8, TanStack Query, Tailwind CSS 4, JSON

**Spec:** `docs/superpowers/specs/2026-11-11-dominican-location-catalog-design.md`

## Global Constraints

- Use the ONE División Territorial 2021 publication as the catalog source.
- Include the Distrito Nacional and all 31 provinces.
- Include municipalities and municipal districts, but not barrios, sections, parajes, or sub-barrios.
- Keep the catalog local; registration must not depend on Internet access.
- Preserve the current API payload keys `provincia` and `sector` for database compatibility.
- Preserve the CIAMI design, remaining fields, idempotency, registration behavior, and QR flow.
- Do not add dependencies or database migrations.

## Review Focus

- Every province must have at least one municipality or municipal district and no duplicate values.
- Accents and official names must survive JSON, TypeScript, PHP, API submission, and database storage.
- Changing province must always clear an incompatible second selection.
- A crafted POST with a valid place under the wrong province must be rejected.
- Existing events with legacy `ubicaciones` data must continue loading even though the form ignores it.

---

### Task 1: Canonical territorial catalog

**Files:**
- Create: `backend/config/dominican-locations.json`
- Create: `src/lib/dominican-locations.ts`
- Create: `backend/src/dominican-locations.php`
- Create: `backend/tests/dominican-locations.php`

**Interfaces:**
- Produces: `DOMINICAN_LOCATIONS: Readonly<Record<string, readonly string[]>>` in TypeScript
- Produces: `dominican_locations(): array` and `valid_dominican_location(string $province, string $place): bool` in PHP

- [x] **Step 1: Write failing catalog tests**

Test that the catalog has exactly 32 top-level entries, includes `Distrito Nacional`, `Santo Domingo`, `Santiago`, and `La Altagracia`, contains no empty or duplicate child lists, and validates representative correct and incorrect province/place pairs.

- [x] **Step 2: Run the catalog test and verify RED**

Run: `php backend/tests/dominican-locations.php`

Expected: FAIL because the catalog/helper does not exist.

- [x] **Step 3: Add the canonical JSON catalog**

Transcribe province, municipality, and municipal-district names from ONE División Territorial 2021 into `backend/config/dominican-locations.json`, sorted alphabetically by province and child name.

- [x] **Step 4: Add TypeScript and PHP adapters**

Expose the exact interfaces above. PHP must cache the decoded JSON and fail closed if the file is missing or malformed.

- [x] **Step 5: Run catalog tests and TypeScript**

Run: `php backend/tests/dominican-locations.php`

Expected: PASS.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0.

### Task 2: Dependent dropdowns and server validation

**Files:**
- Modify: `src/routes/inscripcion.$eventId.tsx`
- Modify: `src/components/events/EventRegistrationSettings.tsx`
- Modify: `backend/src/event-registration.php`
- Modify: `backend/public/index.php` if the new helper needs to be required explicitly
- Modify: `backend/tests/event-registration.php`

**Interfaces:**
- Consumes: catalog adapters from Task 1
- Produces: dependent public dropdowns and validated location submissions using existing payload keys

- [x] **Step 1: Write failing registration assertions**

Add backend assertions that accept a valid province/place pair and reject an invalid pair. Add a source assertion that the public route uses `DOMINICAN_LOCATIONS`, labels the second field `Municipio o distrito municipal`, disables it before province selection, and resets it by key when the province changes.

- [x] **Step 2: Run assertions and verify RED**

Run the PHP test and source assertion.

Expected: FAIL because free-text fields and free-text backend validation remain.

- [x] **Step 3: Implement the dropdowns**

Restore local province state and use `RegistrationSelect` for both fields. Populate provinces from the catalog keys and the second dropdown from the selected province. Keep payload names `provincia` and `sector`.

- [x] **Step 4: Implement backend validation**

After trimming and format validation, require `valid_dominican_location($data['provincia'], $data['sector'])` and keep cargo validation. Return a specific 422 message for invalid location combinations.

- [x] **Step 5: Update settings explanation**

Explain that Province and Municipality-or-Municipal-District are fixed national dropdowns based on the ONE catalog. Do not restore editable location configuration.

- [x] **Step 6: Run PHP, TypeScript, and production builds**

Run: `php backend/tests/dominican-locations.php`

Run: `php backend/tests/event-registration.php`

Run: `node_modules/.bin/tsc.cmd --noEmit`

Run: `npm.cmd run build`

Run: `npm.cmd run build:monsterasp`

Expected: all exit 0.

- [ ] **Step 7: Run responsive and interaction QA**

Verify disabled initial state, province filtering, reset on province change, keyboard focus, mobile width, invalid backend submission, and successful registration. If browser access remains blocked, record it and do not claim rendered QA passed.

- [x] **Step 8: Run final checks**

Run: `git diff --check`

Expected: exit code 0.

