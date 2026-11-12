# CIAMI Promotional Header Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the compact CIAMI registration header with the approved promotional header and wide-form layout while preserving all registration behavior.

**Architecture:** Keep the existing `/inscripcion/$eventId` route, query, mutation, field names, accessibility metadata, dependent province/sector controls, and QR confirmation. Change only the route-local presentation so the event introduction becomes a wider promotional composition above the existing grouped form.

**Tech Stack:** React 19, TanStack Router, TanStack Query, Tailwind CSS 4, existing shadcn UI components

**Spec:** `docs/superpowers/specs/2026-11-11-ciami-public-registration-design.md`

## Global Constraints

- Preserve the current public registration API, payload fields, request-key behavior, and QR confirmation flow.
- Preserve dynamic event name, description, dates, location, institution label, locations, roles, and configured logo.
- Apply CIAMI colors only inside the public registration route.
- Do not add database columns, endpoints, dependencies, email behavior, or a theme editor.
- Keep every field description and its `aria-describedby` relationship.

## Review Focus

- Long names, descriptions, and locations must wrap without clipping in both promotional columns.
- An event without description or configured logo must keep balanced header spacing and useful fallback copy.
- At mobile width, the promotional summary must stack before the form without horizontal overflow.
- Disabled, loading, API-error, validation-error, and QR confirmation states must remain readable.
- Province changes must continue resetting the sector selection.

---

### Task 1: Promotional event header and wide form

**Files:**
- Modify: `src/routes/inscripcion.$eventId.tsx`

**Interfaces:**
- Consumes: existing `PublicEvent`, `RegistrationForm`, `apiClient.registration`, and `apiClient.register` behavior in the route
- Produces: the same public registration route with the option-2 visual hierarchy

- [x] **Step 1: Write and run a failing source-structure assertion**

Assert that the route contains the promotional summary labels, a desktop two-column header grid, a wide container, the existing eight field names, and all eight help descriptions. The assertion must initially fail because the option-2 promotional structure is absent.

- [x] **Step 2: Implement the promotional header**

Restructure the route header into a responsive two-column composition: primary event identity and description on the left, event summary with dates and location on the right. Keep institutional and optional event logos, the dynamic content, fallback description, long-text wrapping, and CIAMI palette.

- [x] **Step 3: Widen and visually separate the form**

Use a wider central container and a distinct white form surface below the promotional header. Preserve the three semantic groups, every help description, required cues, focus styling, full-width primary action, loading/error messages, and success focus management.

- [x] **Step 4: Run the source assertion and TypeScript**

Run the source assertion from Step 1.

Expected: exit code 0.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.

- [x] **Step 5: Run production builds**

Run: `npm.cmd run build`

Expected: exit code 0 with completed client and server builds.

Run: `npm.cmd run build:monsterasp`

Expected: exit code 0 with generated MonsterASP assets.

- [ ] **Step 6: Perform responsive QA**

Verify desktop and a mobile viewport near 390 by 844. Check the header stack, text wrapping, all fields and help text, province/sector behavior, keyboard focus, API-error readability, and QR confirmation. If browser access is blocked, record the exact blocker and do not claim rendered QA passed.

- [x] **Step 7: Run final checks**

Run: `git diff --check`

Expected: exit code 0 with no whitespace errors.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.

