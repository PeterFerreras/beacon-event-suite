# CIAMI Split Poster and Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build option 1 as a responsive split experience with the official CIAMI poster beside the existing public registration form.

**Architecture:** Copy the supplied poster into the app's public assets and reference it from the existing `/inscripcion/$eventId` route. Replace the option-2 promotional header with a two-panel desktop composition and a compact poster-first mobile composition, while preserving the route's query, mutation, accessibility metadata, eight fields, dependent locations, idempotency, and QR confirmation.

**Tech Stack:** React 19, TanStack Router, TanStack Query, Tailwind CSS 4, existing shadcn UI components

**Spec:** `docs/superpowers/specs/2026-11-11-ciami-public-registration-design.md`

## Global Constraints

- Preserve the current public registration API, payload fields, request-key behavior, and QR confirmation flow.
- Preserve dynamic event name, description, dates, location, institution label, locations, roles, and configured logo.
- Use the supplied CIAMI poster as an image asset without recreating its internal text or graphics in HTML.
- Apply the split layout only inside the public registration route.
- Do not add dependencies, database columns, endpoints, email behavior, or a theme editor.
- Keep every field description and its `aria-describedby` relationship.

## Review Focus

- The portrait poster must remain legible and uncropped on desktop without forcing the form below the fold unnecessarily.
- Mobile must not create excessive poster height before the first form control or horizontal overflow.
- The form header must remain coherent when event description or configured logo is absent.
- Long event names, descriptions, and locations must wrap inside the form panel.
- Loading, API-error, validation-error, disabled, and QR-confirmation states must remain readable and keyboard accessible.

---

### Task 1: Official poster asset

**Files:**
- Create: `public/ciami-2026.png`

**Interfaces:**
- Consumes: supplied poster at `C:/Users/dgg06/AppData/Local/Temp/codex-clipboard-02cc80a3-e824-4b8f-a972-9574a6637876.png`
- Produces: stable public asset URL `/ciami-2026.png`

- [x] **Step 1: Verify the source image**

Inspect the supplied image dimensions and confirm it is the 1036 × 1600 CIAMI poster selected by the user.

- [x] **Step 2: Copy the image into public assets**

Create `public/ciami-2026.png` from the supplied poster without resizing or cropping.

- [x] **Step 3: Verify the copied asset**

Confirm the destination exists, is readable, and retains the source dimensions and aspect ratio.

### Task 2: Split poster and registration layout

**Files:**
- Modify: `src/routes/inscripcion.$eventId.tsx`

**Interfaces:**
- Consumes: `/ciami-2026.png` from Task 1 and the route's existing registration behavior
- Produces: responsive option-1 public registration presentation

- [x] **Step 1: Write and run a failing source-structure assertion**

Assert that the route references `/ciami-2026.png`, contains an accessible poster description, uses a desktop 40/60 split, provides a compact mobile poster treatment, and retains all eight field names and help descriptions. The assertion must fail before implementation.

- [x] **Step 2: Implement the split desktop composition**

Use a centered wide container with a poster panel near 40 % and a white form panel near 60 %. Render the full poster with `object-contain`, a meaningful Spanish `alt`, and sticky positioning only at large breakpoints. Keep dynamic event details in a compact form header rather than repeating the poster copy.

- [x] **Step 3: Implement the mobile composition**

Stack the poster before the form. Limit its initial visual height while preserving access to the full image, then place the one-column form immediately below. Avoid horizontal overflow and preserve comfortable touch targets.

- [x] **Step 4: Preserve states and interactions**

Keep loading, query error, mutation error, province/sector reset, submit pending, success focus, QR pass, and pass link behavior unchanged.

- [x] **Step 5: Run source and TypeScript checks**

Run the source assertion from Step 1.

Expected: exit code 0.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.

- [x] **Step 6: Run production builds**

Run: `npm.cmd run build`

Expected: exit code 0 with completed client and server builds.

Run: `npm.cmd run build:monsterasp`

Expected: exit code 0 with the poster included in `dist/monsterasp`.

- [ ] **Step 7: Perform responsive QA**

Verify desktop and a mobile viewport near 390 by 844. Check poster fidelity, split proportions, first-form-control reachability, all field help, province/sector behavior, keyboard focus, errors, and QR confirmation. If browser access is blocked, record the exact blocker and do not claim rendered QA passed.

- [x] **Step 8: Run final checks**

Run: `git diff --check`

Expected: exit code 0 with no whitespace errors.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.

