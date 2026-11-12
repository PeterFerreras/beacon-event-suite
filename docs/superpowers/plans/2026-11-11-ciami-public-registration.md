# CIAMI Public Registration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the existing public registration card into a polished CIAMI-themed form with a clear event introduction and concise help text for every field.

**Architecture:** Keep the existing route, API contracts, validation, dependent province and sector behavior, idempotent submission, and QR confirmation flow. Update only the public presentation in `src/routes/inscripcion.$eventId.tsx`, using the supplied CIAMI poster as the visual reference and the event data already returned by the API.

**Tech Stack:** React 19, TanStack Router, TanStack Query, Tailwind CSS 4, existing shadcn UI components

**Spec:** `docs/superpowers/specs/2026-11-11-ciami-public-registration-design.md`

## Global Constraints

- Preserve the current public registration API and payload fields.
- Preserve dynamic event name, description, dates, location, institution label, locations, roles, and configured logo.
- Use a compact centered-card layout with two columns on wide screens and one column on mobile.
- Apply CIAMI colors without changing the global application theme.
- Use the current component library, typography, focus behavior, error handling, and submission state.
- Do not add database columns, endpoints, dependencies, or a theme editor.

## Review Focus

- An event with no description must still show a coherent introductory message and balanced header spacing.
- A long event name or description must wrap without overlapping the metadata or logos.
- Province changes must reset the sector selection and keep its explanatory text accurate.
- Disabled, loading, validation-error, and API-error states must remain readable against the CIAMI palette.
- The form and confirmation state must fit a narrow mobile viewport without horizontal overflow.

---

### Task 1: CIAMI-themed public registration card

**Files:**
- Modify: `src/routes/inscripcion.$eventId.tsx`

**Interfaces:**
- Consumes: `PublicEvent`, `RegistrationForm`, `apiClient.registration(eventId)`, and `apiClient.register(eventId, form, requestKey)` from `src/lib/api.ts`
- Produces: the existing `/inscripcion/$eventId` route with unchanged behavior and updated visual hierarchy

- [ ] **Step 1: Capture the current route as a visual baseline**

Run the local frontend and open `/inscripcion/<enabled-event-id>` in the Browser/IAB at desktop and mobile widths. Record the current first viewport, form state, and console errors.

- [x] **Step 2: Add field-help metadata and accessible rendering**

Extend the local field definitions and `RegistrationSelect` props with `description: string`. Render each description with a stable ID and connect the corresponding input or select using `aria-describedby`. Use the exact help content from the approved specification.

- [x] **Step 3: Build the compact CIAMI event header**

In `Registration`, replace the plain title block with a CIAMI-styled header inside the card. Include the existing institutional logos, optional event logo, dynamic event name, dynamic description with a concise fallback, formatted dates, and location. Keep all copy sourced from event data except the fallback introduction and the fixed registration instructions.

- [x] **Step 4: Group and restyle the form**

Create three semantic field groups inside the existing form. Use personal data, location, and ministry information headings. Apply route-local CIAMI colors, generous control height, visible focus states, clear required-field cues, and a full-width primary action. Preserve the current submit handler and all field names.

- [x] **Step 5: Preserve dependent location behavior**

When province changes, clear the current sector through the existing keyed select behavior. Confirm that the sector remains disabled before a province is selected and that both controls retain their dynamic options.

- [x] **Step 6: Verify TypeScript and production builds**

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.

Run: `npm.cmd run build`

Expected: exit code 0 and a completed client and server build.

Run: `npm.cmd run build:monsterasp`

Expected: exit code 0 and generated `dist/monsterasp` assets.

### Task 2: Responsive and interaction QA

**Files:**
- Modify if QA reveals defects: `src/routes/inscripcion.$eventId.tsx`

**Interfaces:**
- Consumes: completed `/inscripcion/$eventId` presentation from Task 1
- Produces: verified desktop, mobile, loading, error, and success states

- [ ] **Step 1: Verify the public form at desktop width**

Open the enabled event route in Browser/IAB. Confirm the event name, description, dates, location, logos, all eight fields, all help text, three groups, and primary action are visible and aligned. Confirm the console has no relevant warnings or errors.

- [ ] **Step 2: Verify the public form at mobile width**

Use a viewport near 390 by 844. Confirm one-column layout, readable copy, no horizontal overflow, comfortable touch targets, and no clipped button or select text.

- [ ] **Step 3: Verify form interactions**

Select a province and sector, fill all required fields, submit test data, and confirm the existing QR success state appears. Verify tab order and visible keyboard focus across every control.

- [ ] **Step 4: Compare against the approved visual direction**

Inspect the supplied CIAMI poster and the latest browser screenshot with `view_image`. Check palette, hierarchy, event identity, density, field readability, spacing, and mobile behavior. Fix any material mismatch that conflicts with the compact-form specification.

- [x] **Step 5: Run final regression checks**

Run: `git diff --check`

Expected: exit code 0 with no whitespace errors.

Run: `node_modules/.bin/tsc.cmd --noEmit`

Expected: exit code 0 with no diagnostics.
