# Executive Summary Requirements Specification (Living Document)
## IAR Module: Reporting — Executive Summary Report

---

## 1. Document Control & Phased Delivery Plan

| Property | Value |
| :--- | :--- |
| **Document Title** | Executive Summary Requirements Specification |
| **System Name** | Intelligent Audit Reporting (IAR) Platform |
| **Module Scope** | Reporting Module — Executive Summary Report Studio & Governance |
| **Document Status** | **Implemented & Verified (Phases 1–3 Complete; Ready for Live Power Apps UAT)** |
| **Related Master Specs** | [REQUIREMENTS.md](file:///d:/IAR/docs/REQUIREMENTS.md), [FRD_REPORTING_MODULE.md](file:///d:/IAR/docs/FRD_REPORTING_MODULE.md), [DATAVERSE_SCHEMA_SPEC.md](file:///d:/IAR/docs/DATAVERSE_SCHEMA_SPEC.md), [EXECUTIVE_SUMMARY_IMPLEMENTATION_PLAN.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_IMPLEMENTATION_PLAN.md), [REFERENCE_MAPPING.md](file:///d:/IAR/docs/REFERENCE_MAPPING.md), [UI_DESIGN_HARMONIZATION_SPEC.md](file:///d:/IAR/docs/UI_DESIGN_HARMONIZATION_SPEC.md) |

### 1.1 Delivery Roadmap
1. **Phase 1 — Requirements Collection & Sign-Off** ✅ **Complete**: Captured finalized requirements across Field Details (`a`–`l`), AI Generation/Regeneration/Formatting, Dual-Track Workflows, Locking & 5-Min Auto-Save, Zero-Issue Flow, Unassigned Track Governance, Right-Pane Preview, Client-Side PDF & Word Export, Comments, and Notifications.
2. **Phase 2 — Dataverse Table & Schema Definition** ✅ **Complete & Synced**: Provisioned and refreshed `iar_executivereports`, `iar_executivereportcomments`, `iar_aiexecutivegeneratedlogs`, `iar_aiexecutivefieldlogs`, `iar_aiexecutivefieldeditlogs`, `iar_issuelogs`, and `iar_aiformattedlogs` via Power Apps CLI (`pa app add/refresh data-source`) and documented in Section 9 & [DATAVERSE_SCHEMA_SPEC.md](file:///d:/IAR/docs/DATAVERSE_SCHEMA_SPEC.md).
3. **Phase 3 — UI Implementation & Dataverse/Flow Wiring** ✅ **Implemented & Verified** *(Phases 3A–3F)*: Implemented dual-pane Executive Summary Studio, shared AI text/rich-text/matrix/bundle components, live Power Automate AI Generation/Regeneration/Formatting wiring, dual-track workflows, locking & 5-min auto-save, Track Changes word diff, 3-tab Workflow modal, Dataverse comments & deep-link notifications, and client-side PDF & `.docx` exports (`tsc -b && vite build` and automated Gate 3A–3F verification suites passing; ready for live Power Apps UAT).

---

## 2. High-Level Scope & Capabilities

The Executive Summary module shall support the following capabilities:
- **Structured Executive Summary Fields**: Editable metadata, Rich Text sections, editable Process Breakdown Matrix, and per-issue Critical/Major bundles split across **IT** and **FinOps** tracks.
- **AI Capabilities**: AI-based initial generation, AI-based regeneration (with comparison/versioning), and AI-based field text formatting (`AITextFormatting`).
- **Dual-Track Review Workflows**: Concurrent **IT** and **FinOps** workflow states from Staff/TC/Manager/Director/VP with role-missing fallback assignment.
- **Governance & Collaboration Actions**: Save, Submit to next role, Director/VP Sign-Off & `"Finalize Report for both functions"`, Callback, Send To, Re-evaluation, Pull Summary, Track Changes, Workflow viewer, and section/field Comments.
- **Concurrency & Persistence**: Active-editor locking (showing locking user name and blocking Callback/Pull Summary while locked), **30-minute inactivity auto-unlock**, and **auto-save**.
- **Document Generation**: Official export in both **PDF** and **Word** formats.
- **Zero-Issue Audits**: Full support for engagements with zero findings (bypassing Audit Report Studio).

---

## 3. Left-Pane Field Specifications

### 3.1 Executive Summary Field Catalog (`a`–`l`)

The left-hand editor pane of the Executive Summary Studio shall contain the following 12 fields/sections:

| # | Field Name | Input Type | Editable | Initial Populated / Manual | AI Generated | AI Formatting | Comments Scope |
| :-: | :--- | :--- | :---: | :--- | :---: | :---: | :--- |
| **a** | **Assessment Period** | Single-line Text (`SharedAiTextInput`) | ✅ Yes | Manual entry on 1st generation; preserved as-is on regeneration if filled | ❌ No | ✅ Yes | Field-level |
| **b** | **Entity Sector** | Single-line Text (`SharedAiTextInput`) | ✅ Yes | Manual entry on 1st generation; preserved as-is on regeneration if filled | ❌ No | ✅ Yes | Field-level |
| **c** | **Entity Location** | Single-line Text (`SharedAiTextInput`) | ✅ Yes | Manual entry on 1st generation; preserved as-is on regeneration if filled | ❌ No | ✅ Yes | Field-level |
| **d** | **Metric** | Single-line Text (`SharedAiTextInput`) | ✅ Yes | Manual entry on 1st generation; preserved as-is on regeneration if filled | ❌ No | ✅ Yes | Field-level |
| **e** | **Objective** | Single Rich Text (`SharedAiRichTextInput`) | ✅ Yes | Populated from `scope_summary.objective` | ✅ Yes | ✅ Yes | Field-level |
| **f** | **Process Breakdown Matrix** | Editable Table (`ExecutiveProcessMatrixEditor`) | ✅ Yes | Blank / manual or AI-populated (see Section 3.3) | ✅ Yes | ❌ No | Single comment trigger for whole matrix (no row comments) |
| **g** | **Background** | Rich Text (`SharedAiRichTextInput`) | ✅ Yes | AI Generated (editable) | ✅ Yes | ✅ Yes | Field-level |
| **h** | **Critical Issues - IT** | Section of Issue Cards: Text Box (Header) + Rich Text Box (Description) | ✅ Yes | AI Generated per IT Critical issue (see Section 3.4) | ✅ Yes | ✅ Yes (both boxes) | Section-level only (`Critical Issues - IT`, no per-issue comments) |
| **i** | **Major Issues - IT** | Section of Issue Cards: Text Box (Header) + Rich Text Box (Description) | ✅ Yes | AI Generated per IT Major issue (see Section 3.4) | ✅ Yes | ✅ Yes (both boxes) | Section-level only (`Major Issues - IT`, no per-issue comments) |
| **j** | **Critical Issues - FinOps** | Section of Issue Cards: Text Box (Header) + Rich Text Box (Description) | ✅ Yes | AI Generated per FinOps Critical issue (see Section 3.4) | ✅ Yes | ✅ Yes (both boxes) | Section-level only (`Critical Issues - FinOps`, no per-issue comments) |
| **k** | **Major Issues - FinOps** | Section of Issue Cards: Text Box (Header) + Rich Text Box (Description) | ✅ Yes | AI Generated per FinOps Major issue (see Section 3.4) | ✅ Yes | ✅ Yes (both boxes) | Section-level only (`Major Issues - FinOps`, no per-issue comments) |
| **l** | **Audit Insights** | Single Rich Text (`SharedAiRichTextInput`) | ✅ Yes | AI Generated (editable; replaces prior split Overall + Narrative mockup) | ✅ Yes | ✅ Yes | Field-level |

> [!NOTE]
> **Preservation of Manual Fields on AI Regeneration**: On first-time AI generation, fields `a`–`d` (`Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`) are manual entry. Whenever AI regeneration is triggered later, any values already entered by users in `a`–`d` **must remain preserved as-is** and must not be cleared or overwritten.

### 3.2 AI-Generated vs. AI-Formatted Scope
- **AI Generation / Regeneration Populates (`8` targets)**:
  1. **Objective** (`scope_summary.objective`)
  2. **Process Breakdown Matrix** (`scope_summary.process[]`)
  3. **Background** (`scope_summary.background`)
  4. **Critical Issues - IT** (`critical_major_issues.it.critical_issues[]` — Header & Description per IT Critical issue)
  5. **Major Issues - IT** (`critical_major_issues.it.major_issues[]` — Header & Description per IT Major issue)
  6. **Critical Issues - FinOps** (`critical_major_issues.finance.critical_issues[]` — Header & Description per FinOps Critical issue)
  7. **Major Issues - FinOps** (`critical_major_issues.finance.major_issues[]` — Header & Description per FinOps Major issue)
  8. **Audit Insights** (`scope_summary.audit_insights`)
- **AI Text Formatting (`AITextFormatting`) Applies To**:
  - **All fields EXCEPT `Process Breakdown Matrix`** — i.e., `Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`, `Objective`, `Background`, `Audit Insights`, and both the `Header` (text box) and `Description` (rich text box) of every issue bundle inside Critical/Major IT & FinOps.
- **Editability & AI Feedback (`iar_aiexecutivefieldlogs.iar_remark`)**:
  - **All 12 sections (`a`–`l`), including every AI-generated field, are fully editable** by the active queue owner.
  - All **AI-generated sections** (`Objective`, `Process Breakdown Matrix`, `Background`, `Critical/Major IT & FinOps` section-level, `Audit Insights`) expose the **`Add Feedback` / `Feedback to AI`** button (reusing the `SharedAiRichTextInput` feedback panel pattern), persisting user remarks into **`iar_aiexecutivefieldlogs.iar_remark`**.

### 3.3 Process Breakdown Matrix Rules
- **Table Structure**:
  - **Rows**: Process Areas (`Process Area` stored as a **free-form editable text box** — **no Dataverse taxonomy/lookup FK constraint**, allowing auditors to rename or tailor process area names for executive presentation).
  - **Columns**: `Process Area` (Editable Text) | `Critical` (Number) | `Major` (Number) | `Minor` (Number) | `Total` (Calculated Row Total).
  - **Classification Totals Row**: Bottom summary row calculating total counts across all rows for `Critical`, `Major`, `Minor`, and overall `Total`.
- **Counting & Data Source Rule**:
  - **No Client/Backend Counting Needed**: Issue counts by process area are returned **directly by the AI service** (not computed/counted from `iar_issues` by UI or backend code).
  - The UI strictly renders AI-provided (and user-edited) counts and computes **only Row Totals and Classification Column Totals** dynamically.
- **Editability, Row Management & Comments**:
  - Users can **add rows** (`Add Row`), edit Process Area names/counts directly, and delete custom rows.
  - **Comment Governance**: Only **one comment button at the Process Breakdown Matrix header level** (commenting on the matrix as a whole). **Row-level comment icons are NOT shown.**
  - **AI Formatting**: Not applicable to Process Breakdown Matrix.

### 3.4 Critical & Major Issue Bundles (`IT` and `FinOps`)
- **Four Discrete Sections**:
  - `Critical Issues - IT`
  - `Major Issues - IT`
  - `Critical Issues - FinOps`
  - `Major Issues - FinOps`
- **Conditional Section Visibility**:
  - Each section renders **one or more issue cards** when issues exist in that track/severity bucket.
  - **If a section has zero issues, the entire section is hidden/omitted** (both in the left-pane editor and Executive Summary report output).
- **Per-Issue Card / Wrapper Structure**:
  - Each issue within a section is wrapped inside **one grouped box/card** containing two inputs stacked cleanly together:
    1. **Plain Text Box** (`SharedAiTextInput` with AI formatting): holds the Executive Summary **Header** for that issue.
    2. **Rich Text Box** (`SharedAiRichTextInput` with AI formatting): holds the Executive Summary **Description** for that issue.
  - **No Sub-Field Labels**: Inside the issue card wrapper, do **NOT** render explicit `"Header"` or `"Description"` field labels above the two boxes — wrap both together cleanly as one cohesive issue unit, with matching structure replicated in the Executive Summary report preview and exported documents.
- **Comment Governance**:
  - Exactly **one section-level comment button** per populated section (`Critical Issues - IT`, `Major Issues - IT`, `Critical Issues - FinOps`, `Major Issues - FinOps`).
  - **No per-issue comment icons** inside the individual issue boxes.

### 3.5 UI Component Gap & Development Checklist (Field Layer)

Review of [src/components/shared/](file:///d:/IAR/src/components/shared/) identifies the following existing components vs. new/updated components required for the Executive Summary Editor:

| Component / Artifact | Current Status in Codebase | Required Development / Modification |
| :--- | :--- | :--- |
| **`SharedAiTextInput`** | ❌ **Missing** (`SharedTextInput` has no AI formatting menu/diff; `AIInput` is a multi-line textarea without dynamic `aiOptions`) | **Build New Shared Component**: Single-line `<input>` supporting optional `label`, `aiOptions` (from `iar_aiformattingcontextses`), AI wand/selection menu calling `AITextFormatting`, inline accept/reject diff bar, and `extraHeaderActions` (for field comments). Used by `Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`, and each issue's `Header` box. |
| **`SharedAiRichTextInput`** | 🟡 **Partial Match** ([SharedAiRichTextInput.tsx](file:///d:/IAR/src/components/shared/inputs/SharedAiRichTextInput.tsx)) | **Enhance Existing Component**: Make `label` optional (`label?: string`) and ensure the AI formatting wand button remains accessible (e.g., integrated cleanly in the editor toolbar or top-right corner bar) even when no label header row is rendered (needed for unlabeled `Description` box inside issue wrapper cards). |
| **`ExecutiveProcessMatrixEditor`** | ❌ **Missing** (Current inline table in `ExecutiveStudioView.tsx` includes row-level `💬 Note` buttons and lacks a whole-matrix header comment trigger) | **Build New Feature Component**: Editable Process Area text input (plain text, no lookup), editable `Crit`/`Maj`/`Min` counts, automatic Row Totals + Classification Column Totals footer, `Add Row` / delete row, and a **single whole-matrix comment trigger** in the header (removing row-level comment buttons). |
| **`ExecutiveIssueBundleSection`** | ❌ **Missing** (Current `ExecutiveStudioView.tsx` only renders one generic Critical + one generic Major issue with explicit Title/Description labels and per-item comments) | **Build New Feature Component**: Section container for each of the 4 track/severity buckets (`Critical Issues - IT`, `Major Issues - IT`, `Critical Issues - FinOps`, `Major Issues - FinOps`), hidden when empty, with a **section-level comment trigger** and wrapped issue boxes containing unlabeled `SharedAiTextInput` (Header) + unlabeled `SharedAiRichTextInput` (Description). |
| **`ExecutivePreFlightPromptDialog`** | ❌ **Missing** (`CreateSummaryConfirmModal` only handles zero-issue yes/no) | **Build New Feature Modal**: Compact non-blocking pre-flight prompt box showing eligibility/change summary (e.g., ready vs missing Rating/Process Area, or Added/Modified deltas), quick action (**Generate / Regenerate** or **Cancel**), and a **Details & Configure** option that expands an eligible-issues checklist (with per-issue Exclude/Include toggles for that AI run) plus read-only missing-field breakdown for ineligible issues. |
| **`ExecutiveAiRegenPromptModal`** | ❌ **Missing** | **Build New Feature Modal**: Confirmation dialog shown when regeneration output returns and modifies existing summary content, offering 3 buttons: **Proceed**, **Cancel**, and **Compare**. |
| **`ExecutiveAiCompareModal`** | ❌ **Missing** (`AiVersionCompareModal` is specific to Issue fields) | **Build New Feature Modal**: Side-by-side Current vs. Regenerated Executive Summary compare view that also highlights **Newly Added Issues** vs. **Modified Issues** driving the regeneration. |
| **`AuditInsights` & `Objective` Migration** | 🟡 **Update Needed** (`ExecutiveStudioView.tsx` currently uses `SharedTextArea` for `Objective`/`Background` and splits `Audit Insights` into `Overall Summary Line` + `Narrative`) | Replace `SharedTextArea` inputs in `ExecutiveStudioView.tsx` with `SharedAiRichTextInput`, and consolidate `Audit Insights` into one single Rich Text field. |

---

## 4. AI Generation, Regeneration & Formatting

### 4.1 Power Automate Flows

Three Power Automate HTTP flows power AI capabilities in the Executive Summary Studio:

| Flow Name | Flow ID / Status | Purpose | Input Contract | Output Contract |
| :--- | :--- | :--- | :--- | :--- |
| **`AIExecutiveGeneration`** | `76cf16c2-e032-ed7d-8d92-d501b51a5980` *(Added via `pa app add flow` $\rightarrow$ [AIExecutiveGenerationService.ts](file:///d:/IAR/src/generated/services/AIExecutiveGenerationService.ts))* | Initial AI synthesis of Executive Summary from Audit Report findings | `ManualTriggerInput`: `{ text: string }` (display title `request`, stringified JSON — see Section 4.2) | `ResponseActionOutput`: `{ generateoutput?: string }` (stringified JSON — see Section 4.3) |
| **`AIExecutiveReGeneration`** | `2c46d0ab-c095-43b1-7ab4-49ae950555fe` *(Added via `pa app add flow` $\rightarrow$ [AIExecutiveReGenerationService.ts](file:///d:/IAR/src/generated/services/AIExecutiveReGenerationService.ts))* | AI regeneration merging updated Audit Report findings, latest AI baseline, and user edits | `ManualTriggerInput`: `{ text: string }` (display title `request`, stringified JSON — see Section 4.4) | `ResponseActionOutput`: `{ regenerateoutput?: string }` |
| **`AITextFormatting`** | `846f04ab-66c1-f111-b377-7c1e520e2b9b` *(Already registered $\rightarrow$ [AITextFormattingService.ts](file:///d:/IAR/src/generated/services/AITextFormattingService.ts))* | Field-level & selection-level AI rewrite/tone/expand/shorten across all fields except Process Breakdown Matrix | Same as Issues (`text`, `formatting_option`, `context`, etc.) | Reformatted text / HTML |

### 4.2 `AIExecutiveGeneration` Request Payload Schema (`request` JSON string)

Sent as JSON-serialized text inside the flow's `request` (`text`) input:

```json
{
  "auditable_entity": "Global Technology",
  "audit_engagement_id": "AE-1001",
  "report_fields": [
    {
      "issue": "Privileged access to production systems is not reviewed periodically, allowing inappropriate or obsolete elevated access to remain active.",
      "criticality": "Major",
      "function": "it",
      "process_area": "Identity and Access Management",
      "issue_header": "Periodic Review of Privileged Access"
    },
    {
      "issue": "Inventory adjustments are recorded without sufficient supporting documentation or evidence of supervisory review.",
      "criticality": "Minor",
      "function": "finance",
      "process_area": "Inventory Accounting",
      "issue_header": "Review of Inventory Adjustments"
    }
  ]
}
```

- **`function` Track Values**: Lowercase `"it"` for IT findings (`822500000`) and `"finance"` for FinOps findings (`822500001`).
- **HTML Stripping**: All HTML markup must be stripped to clean plain text before populating `report_fields[].issue`.
- **`report_fields`**: Includes eligible active engagement findings (`Critical`, `Major`, and `Minor`; for Zero-Issue audits passes `report_fields: []` when invoked). Exact issue inclusion/eligibility criteria for generation & regeneration are documented in Section 4.5 / upcoming rules.

### 4.3 AI Generation / Regeneration Response Payload Schema

Parsed from the Power Automate response string (`scope_summary` + `critical_major_issues`):

```json
{
  "scope_summary": {
    "objective": "Cover controls",
    "background": "Control weaknesses across access management, vulnerability remediation, payment processing",
    "audit_insights": "exposure to unauthorized system activity, exploitation of known security weaknesses, financial loss",
    "process": [
      {
        "name": "Identity and Access Management",
        "findings": { "critical": 0, "major": 1, "minor": 0 }
      }
    ]
  },
  "critical_major_issues": {
    "it": {
      "critical_issues": [
        { "header": "issue 1", "description": "issue description 1" }
      ],
      "major_issues": [
        { "header": "issue 1", "description": "issue description 1" }
      ]
    },
    "finance": {
      "critical_issues": [
        { "header": "issue 1", "description": "issue description 1" }
      ],
      "major_issues": [
        { "header": "issue 1", "description": "issue description 1" }
      ]
    }
  }
}
```

- **`critical_major_issues.it`** maps to UI sections **`Critical Issues - IT`** and **`Major Issues - IT`**.
- **`critical_major_issues.finance`** maps to UI sections **`Critical Issues - FinOps`** and **`Major Issues - FinOps`**.
- **`scope_summary.process[]`** maps to **`Process Breakdown Matrix`** rows (`name`, `findings.critical`, `findings.major`, `findings.minor`), with UI computing Row Totals and Classification Column Totals.

### 4.4 `AIExecutiveReGeneration` Request Payload Schema (`request` JSON string)

Sent as JSON-serialized text inside `ManualTriggerInput.text` (`request`), bundling three snapshots:

```json
{
  "updated_report": {
    "auditable_entity": "Global Technology",
    "audit_engagement_id": "AE-1001",
    "report_fields": [ /* latest active issues in Audit Report */ ]
  },
  "latest_generated_summary": {
    "scope_summary": {
      "objective": "...",
      "background": "...",
      "audit_insights": "...",
      "process": [ /* last AI-generated process counts */ ]
    },
    "critical_major_issues": {
      "it": { "critical_issues": [], "major_issues": [] },
      "finance": { "critical_issues": [], "major_issues": [] }
    }
  },
  "user_modified_summary": {
    "scope_summary": {
      "objective": "...",
      "background": "...",
      "audit_insights": "...",
      "process": [ /* current user-edited process counts */ ]
    },
    "critical_major_issues": {
      "it": { "critical_issues": [], "major_issues": [] },
      "finance": { "critical_issues": [], "major_issues": [] }
    }
  }
}
```

### 4.5 Issue Inclusion, Eligibility & Regeneration Trigger Rules

1. **Eligibility Filter for `report_fields[]` (Both Generation & Regeneration)**:
   An engagement issue is included in `report_fields[]` **only if ALL of the following hold**:
   - **Not Excluded**: Issue status is NOT `Excluded` (`822500009`).
   - **Mandatory `Criticality` (Not `"TBD"`)**: `Criticality` (`iar_Criticality`) is populated and is **NOT `"TBD"`**.
   - **Mandatory `Process Area`**: `Process Area` (`iar_ProcessArea`) is populated.
   - *(Issues that are Excluded, missing Process Area, or have missing/`"TBD"` Criticality are ineligible and omitted from `report_fields[]`. If active issues exist in the engagement and **all** of them are ineligible (`0` eligible), the Audit Report lacks valid findings for AI generation — see `Q12b` for exact UI behavior.)*
2. **Regeneration Trigger Criteria (Tracked Field Scope)**:
   - After an Executive Summary has already been generated once, **`AIExecutiveReGeneration`** triggers on opening Executive Summary from Audit Queue **only if** one or more eligible issues were newly added/restored or modified in any of these **tracked `report_fields` inputs**:
     1. **Title** (`iar_issuetitle`)
     2. **Description** (`iar_description`)
     3. **Criticality** (`iar_Criticality` — including changing from/to `"TBD"`)
     4. **Process Area** (`iar_ProcessArea`)
     5. **Function** (`iar_function`: IT / FinOps)
     6. **Exclude / Include** status change (`iar_issuestatus` `822500009`)
   - Changes strictly to other fields (Accountable Contact, Remediation Dates, Taxonomies, Comments, Business Responses) do **not** trigger Executive Summary regeneration.
3. **Modification Detection Gap *(Architectural Note for Phase 2/3)***:
   - Existing Issue create/modify/exclude/include logic does **not** currently track deltas on those 6 tracked inputs relative to the last Executive Summary AI run.
   - During Phase 2 (Dataverse Schema) & Phase 3 (Wiring), we will implement deterministic change detection (comparing normalized `report_fields[]` snapshots against the persisted baseline in `iar_aisummaryreportgenerations`, plus/or dirty flags on `iar_executivesummaryreports` / `iar_issueses`) and track the exact **Added** vs. **Modified** issue list for `ExecutiveAiCompareModal`.

### 4.6 Entry Trigger, Compact Pre-Flight Configure Prompt & Regeneration Compare UX
1. **Audit Queue Entry & Dynamic Compact Pre-Flight Prompt (`ExecutivePreFlightPromptDialog`)**:
   Clicking **Work on Executive Summary / Executive Summary** in Audit Queue evaluates active issues cleanly without hard-blocking:
   - **Zero Issues (0 active issues)**: Opens confirmation dialog (*"No issues are added yet, do you want to create Executive Summary?"*).
   - **100% Eligible & Initial Generation**: Invokes **`AIExecutiveGeneration`** directly with all eligible `report_fields[]`.
   - **Partial Eligibility, 0 Eligible (all missing Rating/`TBD` or Process Area), or Regeneration Needed**:
     - Instead of immediately showing a large overwhelming dialog, presents a **compact, lightweight prompt box** summarizing the scenario (e.g., *"3 of 5 findings ready (2 missing Rating/Process Area)"* or *"Audit changes detected: 1 added, 1 modified"*), plus a clear note when opened by a non-Staff persona (TC/Manager/Director/VP) highlighting that **generation/regeneration always routes to `Pending Staff` first** (remaining Read-Only for the initiator unless they use **Pull Summary** to take edit ownership). Quick buttons:
       - **Proceed / Generate (or Regenerate)** using the ready eligible findings (non-blocking — even if 0 are eligible, user can proceed with `report_fields: []` or go update Audit Report if desired),
       - **Details & Configure**: Expands/opens the detailed selection view where users see:
         - **Eligible Findings**: Checkboxes / **Exclude from AI Run** toggles per finding (plus `Added` / `Modified` tags during regeneration) so auditors can selectively omit specific eligible findings from `report_fields[]` before running AI,
         - **Ineligible Findings**: Non-selectable rows clearly displaying which mandatory field (`Criticality != TBD` or `Process Area`) is missing, with optional link to jump to Audit Report,
       - **Cancel**.
2. **Post-Regeneration Auto-Apply & Non-Blocking Icon `Compare` UX**:
   - On `AIExecutiveReGeneration` completion, the newly regenerated summary values apply and render **immediately** inside the studio (preserving already-entered manual fields `a`–`d`).
   - A lightweight **`Compare` icon button** appears in the toolbar/header **only while no save or workflow action (`Save`, `Auto-Save`, `Submit`, `Pull Summary`, `Call Back`, `Send To`, `Sign Off`) has been performed** after regeneration; clicking any such action clears/hides the compare icon cleanly.
   - **Inside `ExecutiveAiCompareModal`**:
     - Displays **Previous (pre-regeneration)** vs. **Current (newly regenerated)** side-by-side and highlights which Audit Report issues were **Added** vs. **Modified**.
     - Read-only viewers (e.g., Manager/Director who triggered regeneration while status sits at `Pending Staff`) can still open `Compare` to inspect diffs.
     - Active editors can toggle **Keep Previous vs. Use Current** per section (`iar_aiexecutivefieldeditlogs` edit types `3: Selected Previous Version` / `4: Edited on Previous Version`).

---

## 5. Workflows, Dual-Track Statuses & Actions

### 5.1 Applicable Roles & Strict Function Isolation
- **10 Audit Team Roles Applicable (No Business Owners)**:
  - **IT Track (`5` tiers)**: IT Staff (`ITS`), IT Team Coordinator (`ITT`), IT Manager (`ITM`), IT Director (`ITD`), IT VP (`ITV`).
  - **FinOps Track (`5` tiers)**: FinOps Staff (`FIS`), FinOps Team Coordinator (`FIT`), FinOps Manager (`FIM`), FinOps Director (`FID`), FinOps VP (`FVP`).
  - **Business Owners**: **Not applicable** in Executive Summary workflows.
- **Strict Function-Wise Progression (No Cross-Function Action)**:
  - Unlike Findings/Issues (where cross-function peers can save edits), **Executive Summary workflows are strictly function-isolated**.
  - Each function progresses independently through the same 5-tier path:
    $$\textbf{Staff} \rightarrow \textbf{Team Coordinator (TC)} \rightarrow \textbf{Manager} \rightarrow \textbf{Director} \rightarrow \textbf{VP} \rightarrow \textbf{Completed}$$
  - An IT user acts **exclusively** on the **IT track**; a FinOps user acts **exclusively** on the **FinOps track**.

### 5.2 Dual-Track Status Model, Initialization & Unassigned Persona Fallback
- **Two Concurrent Statuses Displayed**:
  - The top of the Executive Summary Studio displays **two independent status pills/badges** (IT Track Status + FinOps Track Status) at all times until finalized for both functions.
  - Both function tracks advance **strictly independently** — neither track waits for the other before progressing through its own review tiers.
- **Four Status Families Per Track (`[Function]` = `IT` or `FinOps`; `[Persona]` = `Staff`, `TC`, `Manager`, `Director`, `VP`)**:
  1. **`Pending [Function] [Persona]`**: Assigned to that persona's queue (on Generate/Regenerate $\rightarrow$ Staff, or Submit $\rightarrow$ next tier).
  2. **`In progress [Function] [Persona]`**: Active drafting/editing state (on **Save**, or **Pull Summary**).
  3. **`Re-evaluation [Function] [Persona]`**: Returned/routed for re-evaluation (on **Call Back** $\rightarrow$ calling persona, or **Send To** $\rightarrow$ target persona).
  4. **`Completed`**: Track finalized via **Sign Off** (or **Mark Completed for Both Functions**).
- **Complete Track Action-to-Status Transition Matrix**:

| Action | Triggered By (Own Function Only) | Resulting Track Status | Remarks Required |
| :--- | :--- | :--- | :---: |
| **Generate / Regenerate** | Any persona (resets both tracks on Regenerate) | **`Pending [Function] Staff`** *(with unassigned fallback below)* | No |
| **Save** | Current active persona (`Pending` / `In progress` / `Re-evaluation`) | **`In progress [Function] [CurrentPersona]`** | No |
| **Submit** | Current active persona (`Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `Director` $\rightarrow$ `VP`) | **`Pending [Function] [NextPersona]`** | Optional |
| **Pull Summary** | Higher-tier persona pulling from any downward queue | **`In progress [Function] [CallingPersona]`** | **Yes (Mandatory)** |
| **Call Back** | Lower-tier persona recalling from any upward queue | **`Re-evaluation [Function] [CallingPersona]`** | **Yes (Mandatory)** |
| **Send To** | Any persona routing up or down within own function | **`Re-evaluation [Function] [TargetPersona]`** | **Yes (Mandatory)** |
| **Sign Off** | Director (0 Critical issues) or VP | **`Completed`** *(that track only)* | Direct |
| **Mark Completed for Both Functions** | Director (0 Critical issues) or VP | **`Completed`** on **both IT & FinOps tracks** (+ Engagement $\rightarrow$ `Completed`) | Direct |
| **Push to TeamMate** *(Header Action)* | VP *(placed near Sign Off)* | Marks report state/flag as **`Pushed to Teammate`** (final seal; currently state toggle only, no TM API push logic needed yet) | Direct |

- **Any-Persona Generate / Regenerate Always Routes to Staff (Resetting Both Tracks)**:
  - **Any audit persona** (Staff, TC, Manager, Director, VP) can trigger initial **Generate** or **Regenerate**.
  - On **both Generate and Regenerate**, **both IT and FinOps tracks** initialize/reset to **`Pending IT Staff`** and **`Pending FinOps Staff`** (subject to unassigned fallback below; if engagement was previously `Completed`, lifecycle reverts to `Executive Report Inprogress` `822500002`).
  - **Read-Only Initiator Rule**: Because status starts at Staff, a higher-tier initiator (e.g. Manager/Director/VP) sees the summary in **Read-Only mode** immediately after generating/regenerating. To begin editing directly, they must use **`Pull Summary`** (with mandatory remarks $\rightarrow$ `In progress [Function] [CallingPersona]`).
  - *(The pre-flight prompt box highlights this routing behavior when triggered by non-Staff roles.)*
- **Unassigned Track & Dynamic Tier-Skipping Cascade** *(evaluated on Queue entry & every `Submit`)*:
  1. **Zero Assignments Across Entire Engagement (`0` IT AND `0` FinOps users in `iar_securityassignmentses`)**: Opening/creating Executive Summary **blocks immediately with an error** (*"Executive Summary cannot be created since there are no assignments for this engagement."*).
  2. **Single-Function Audit (One Track Assigned, Other Track Has `0` Assigned Users across all 5 roles)**: Creation succeeds; the assigned track enters normal step-by-step progression, while the completely unassigned track is **automatically set to `16: Completed`** upon initialization so overall completion does not stall.
  3. **Missing Role Fallback Cascade (Initial Generation & Intermediate `Submit` Routing)**:
     - On initial **Generate / Regenerate**, each assigned track starts at the lowest assigned tier in order: `Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `Director` $\rightarrow$ `VP`.
     - On any **`Submit`**, instead of targeting a hardcoded next tier, routing **automatically skips any unassigned intermediate tiers** and moves directly to the next assigned persona in that track (e.g., if `IT TC` is unassigned, `IT Staff` **Submit** routes directly to `Pending IT Manager`).
     - If **all remaining upper tiers** (`Director` **and** `VP`) are unassigned when Manager (or lower role) clicks **Submit** (after passing manual fields `a`–`d` validation), show a **confirmation dialog** informing the user that no upper reviewers are assigned and clicking confirm marks that function track **`16: Completed`**.
     - If **`[Fn] VP` is unassigned**, `[Fn] Director` sees **`Sign Off`** directly (instead of **`Submit`**) alongside `Save` (and **Mark Completed for Both Functions** when permitted), completing the track directly even if Critical issues exist.

### 5.3 Director & VP Clearance, Sign-Off & Completion Governance
- **Director (`IT Director` / `FinOps Director`)**:
  - Primary buttons: **`Save`**, **`Submit`** (to VP), and **`Sign Off`** (**`Sign Off` is hidden whenever Critical issues exist**).
  - Both-functions action: **`Mark Completed for Both Functions`** (`"Finalize Report for both functions"`) is available to Director **only when 0 Critical issues exist**; blocked/hidden if any Critical issue exists.
- **VP (`IT VP` / `FinOps VP`)**:
  - Primary button: **`Sign Off`** (completes/finalizes that VP's own track; no upward Submit).
  - Header action near Sign Off: **`Push to TeamMate`** (available to VP; on click sets state to **`Pushed to Teammate`** — currently no external TeamMate sync logic required).
  - Both-functions action: **`Mark Completed for Both Functions`** (`"Finalize Report for both functions"`) under Actions button to complete both IT and FinOps tracks together regardless of Critical issues.
- **Pre-TeamMate Sealing Invariant (`"Completed"` vs. `"Pushed to Teammate"`)**:
  - VP's header **`Push to TeamMate`** button becomes enabled once **both IT & FinOps tracks reach `Completed`** (`iar_execstatus = 3 Completed` / engagement `iar_reportstatus = Completed`).
  - Even after reaching **`Completed`**, **until VP clicks `"Push to TeamMate"`** (`iar_teammatestatus` moves from `3 Pending` $\rightarrow$ `2 Success` / `"Pushed to Teammate"`, stamping `iar_TMprocessBy` & `iar_tmprocessedon`):
    - Any authorized user can still **Call Back** the report and make edits, AND
    - **AI Regeneration** remains applicable if eligible Audit Report findings are added or modified.
  - Once **`Push to TeamMate`** is clicked (`iar_teammatestatus = 2`), **both the Executive Summary and all Audit Report issues** are permanently frozen/sealed from further edits, callbacks, and AI regeneration.
- **Stage-Gate Manual Field Validation**:
  - Fields `a`–`d` (`Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`) are **optional in Dataverse** during initial AI generation & early drafting, and become **strictly mandatory in UI validation when Audit Manager clicks `Submit` (to Director)**.
- **Track Independence & Overall Engagement Completion**:
  - Completing one track (`Sign Off`) sets **only that track** to **`16: Completed`**; the other track remains in progress until it also reaches `Completed` (or was auto-completed due to 0 assignments on that track, or a VP / eligible Director invokes **Mark Completed for Both Functions**).
  - Overall `iar_executivereports.iar_execstatus` (`3: Completed`) and `iar_engagements.iar_reportstatus` (`822500003: Completed`, unlocking Word `.docx` + PDF export) advance **only once BOTH IT & FinOps tracks reach `Completed`**.
- **Directional Queue Routing Actions** *(strictly within user's own function track; blocked while actively locked by another editor)*:
  - **`Call Back`**: Recalls backward from an upward queue $\rightarrow$ `Re-evaluation [Function] [CallingPersona]` *(mandatory remarks)*.
    - Retained for **VP** as well when calling back from `Completed` state prior to `"Pushed to Teammate"`.
    - **Greyed Out with Tooltip**: Disabled with explanatory tooltip whenever locked, sealed (`Pushed to Teammate`), sitting at/below the caller's own tier while in progress, or while in progress when all upper tiers above the caller in that function are unassigned. *(Once `Completed` and not yet `Pushed to Teammate`, authorized users—including VP and Director even if VP was unassigned—can Call Back.)*
  - **`Pull Summary`**: Pulls forward from a downward queue $\rightarrow$ `In progress [Function] [CallingPersona]` *(mandatory remarks)*.
    - Not applicable to Staff. Popup displays the active lower queue role (unassigned lower roles omitted) + mandatory **Reason** textarea.
    - **Greyed Out with Tooltip**: Disabled with explanatory tooltip whenever all lower tiers in that function are unassigned, when the track is already at or above the caller's tier, when locked, or when `Pushed to Teammate`.
  - **`Send To`**: Routes up or down to any persona within the same function $\rightarrow$ `Re-evaluation [Function] [TargetPersona]` *(mandatory remarks)*.
- **Toolbar & Report Actions Menu**:
  - **Primary / Header Buttons**: `Save`, `Submit` (`Submit to <Next Assigned Role>`; hidden for Director when VP is unassigned in favor of `Sign Off`), `Sign Off` (Director with 0 Critical or when VP is unassigned; VP), `Push to TeamMate` (VP when Completed, near Sign Off $\rightarrow$ `"Pushed to Teammate"`), `Track Changes` (top of page), and post-regeneration icon `Compare` button (hidden once any Save/workflow action runs). *(No manual top `Regenerate` button inside the Studio; AI Regeneration triggers on Queue entry when tracked Audit Report changes exist.)*
  - **Report Actions Dropdown Menu**: `Callback`, `Send To`, `Track Changes`, `Workflow`, `Pull Summary`, and `Mark Completed for Both Functions` / `Finalize Report for both functions`.

### 5.4 Governance Parity Summary
- **Field Comments & `@mentions` (`iar_executivereportcomments`)**:
  - Assigned team members can **view and add comments** anytime — even when the Executive Summary sits in another role/function's queue (**Read-Only** for edits) or is actively locked by another user — up until `"Pushed to Teammate"`.
  - `@mention` tagging autocomplete is restricted strictly to **users assigned to the engagement** in `iar_securityassignmentses`.
  - Comment icon button highlight/indicator matches Audit Report's existing comment highlight styling (`SharedAiTextInput` / `SharedAiRichTextInput`).
  - Resolution governance matches Audit Report: `@mention` comments (`iar_TaggedTo` set) can be marked **Done** **only** by the tagged user; untagged comments can be marked **Done** by any user assigned to the engagement.
- **In-App Notifications (`iar_usernotificationses`)**: *(All existing Audit Report / Issue notifications remain preserved.)* For Executive Summary, notifications dispatch with deep-link context on:
  1. **Queue Arrival**: Whenever the Executive Summary enters a user's queue (`Generate` / `Regenerate` $\rightarrow$ lowest assigned tier, `Submit` $\rightarrow$ next assigned tier, `Send To`, `Call Back`).
  2. **Removed From Queue**: Whenever an active Executive Summary is moved away from a user's queue (via `Pull Summary`, `Call Back`, or `Send To`).
  3. **Comment `@mention` & Queue Comments**: Whenever a user is `@mentioned` (`iar_TaggedTo`), **and** whenever **any** comment is added by anyone while the Executive Summary currently sits in a user's active queue.
  4. **AI Generation & Regeneration Broadcast**: Whenever the Executive Summary is **generated for the first time** OR **regenerated** by AI, notify **all users assigned to the engagement** in `iar_securityassignmentses`.
  5. **Report Milestones**: On `Sign Off`, `Mark Completed for Both Functions`, and `Push to TeamMate`.
- **Audit Trail (`iar_issuelogs` / Track Changes)**:
  - All Executive Summary lifecycle transitions (`Save`, `Submit`, `Call Back`, `Pull Summary`, `Send To`, `Sign Off`, `Mark Completed for Both Functions`, `Push to TeamMate`, `Exec Summary Regenerated`, `Locking`, `Auto-Unlock`, `Report Download`), workflow justifications (`iar_workflowremarks`), and field edits write to `iar_issuelogs` with `iar_modules = 822500002 ('Executive Report')`, optional `iar_IssueID`, `100,000`-char `iar_fromdata` / `iar_todata`, sequential `iar_orderbyexecutivereport` / `iar_orderbyengagement`, and subtypes `1..17`.
  - **Comment Exclusion**: Comment creation and resolution (`iar_executivereportcomments`) must **NOT** be logged to or displayed in the Audit Trail (`Track Changes`).
  - **Audit Trail Entry Metadata & Inline Word Diff UI**:
    - Clicking **Track Changes** (in toolbar or Actions menu) opens the Audit Trail popup displaying **changes made**, **user responsible**, **timestamp**, and **user's role** (resolved from `iar_securityassignmentses` + `iar_tmroleses`).
    - Field-text differences inside Track Changes highlight **additions in green**, **unchanged text in black**, and **deletions in red with strikethrough**.
- **Workflow Popup (`Report Actions -> Workflow`)**:
  - Opens a 3-tab popup (matching the Issue Workflow modal's `SharedTabs` pattern):
    1. **Tab 1 — `Workflow Graph`**: Displays **IT Workflow** and **FinOps Workflow** as **two separate horizontal/vertical track flowcharts** (`Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `Director` $\rightarrow$ `VP` $\rightarrow$ `Completed`, clearly marking any skipped unassigned tiers). Completed levels highlight in **green**, the currently active stage highlights in **amber** with its current status, and remaining future tiers appear **greyed out** with `Pending` status.
    2. **Tab 2 — `Workflow Details`**: Structured summary table showing each track (`IT`, `FinOps`), level/stage, status, assigned owner, and completion/transition details.
    3. **Tab 3 — `Assignments`**: Engagement team directory table from `iar_securityassignmentses` + `iar_tmroleses` with role counts.

---

## 6. Concurrency Locking, Auto-Unlock & Auto-Save

- **Active Editor Lock (Whole-Report)**:
  - Backed by **`iar_executivereports`** columns **`iar_LockedBy`** (`Lookup`), **`iar_lockeddatetime`** (`DateTime`), and **`iar_lockstatus`** (`Boolean`).
  - **Trigger**: As soon as an authorized active-queue owner clicks/focuses into or modifies any field content, the Executive Summary enters **Edit Mode** and immediately acquires the whole-report Dataverse lock (blocking if another user already holds the lock).
  - Whenever any user actively edits the Executive Summary, the **entire Executive Summary** is locked for other users to prevent overwriting shared left-pane sections (`a`–`g`, `l`).
  - The UI displays the **name of the user** holding the lock.
  - While locked by another user, **Callback**, **Pull Summary**, **Send To**, and editing are blocked.
- **Inactivity Auto-Unlock**:
  - The lock automatically releases after **30 minutes of inactivity** on the summary (and records `iar_logsubtype = 17 'Auto-Unlock'` in `iar_issuelogs`).
- **Auto-Save (`5 Minutes` & Leave-Screen)**:
  - Whenever the current user holds the active lock **and** has unsaved edits (`isDirty`), **Auto-Save** executes automatically **every 5 minutes** AND **upon leaving/unmounting the Executive Summary screen**.
  - Auto-Save persists fields and moves the user's active track status to **`In progress [Function] [CurrentPersona]`** (matching manual `Save`), keeping the edit lock active until exit or 30-min inactivity.

---

## 7. Zero-Issue Audits, Live Right-Pane Preview, PDF & Word Export

### 7.1 Zero-Issue Executive Summary Behavior
- **Entry & AI Generation**: Even with **0 active issues**, clicking **Work on Executive Summary** prompts confirmation and invokes **`AIExecutiveGeneration`** with `report_fields: []`, creating `iar_aiexecutivegeneratedlogs` and `iar_aiexecutivefieldlogs` rows (AI populates `Scope Summary` narrative fields such as `Objective`, `Background`, `Audit Insights`, and optional template `Process Title` rows; Critical/Major arrays remain empty).
- **Editor & Dual-Track Workflow**: Left editor renders `a`–`g` & `l` and hides empty `h`–`k` bundles; both IT and FinOps tracks progress step-by-step normally (with Director holding Sign-Off since Critical issues = 0).

### 7.2 Live Right-Pane Preview & Client-Side PDF / Word (`.docx`) Layout
- **Live Sync**: Every edit on the left editor pane reflects immediately in the right-side Report Preview pane (and matches the official export documents).
- **Browser-Side Export (No Power Automate Flow Needed)**:
  - **While In Progress** (`IT` or `FinOps` track not yet `Completed`): **PDF export only** (via client-side `jsPDF`). Word button hidden/disabled.
  - **When Completed** (once **both** tracks reach `Completed` / `iar_execstatus = 3`): **Both PDF and Word (`.docx`)** downloads enabled client-side (using `jsPDF` + `docx` library).
- **Vertical Report Section Order & Formatting Rules** *(top-to-bottom layout matching reference report standard)*:
  1. **Report Title Header**: Engagement Name (`iar_engagementname`) + **Assessment Period (`a`)**.
  2. **`Scope Summary`** *(grey section header banner)*: `Entity Sector`, `Entity Location`, `Metric`, and `Objective`.
  3. **Process Breakdown Table**: Columns `Process Title` | `Critical` *(red header `#eb1700`/white text)* | `Major` *(amber header/white text)* | `Minor` *(green header/white text)* | `All` *(white/grey header)*; **`0` counts render as `-`**, and `Total Issues` row displays totals (with `0` shown in `All` when total = 0).
  4. **`Background`** *(grey section header banner)*: Full rich-text narrative.
  5. **`Critical/Major Issues`** *(grey section header banner)*:
     - **Unified Classification (No IT / FinOps Labels)**: Left editor splits IT vs. FinOps buckets (`h`–`k`), whereas Right Preview, PDF, and Word merge them into unified **`Critical Issues`** (**IT issues first, followed by FinOps issues**) and **`Major Issues`** (**IT issues first, followed by FinOps issues**), omitting IT/FinOps classification tags.
     - **Zero-Issue / Empty Fallback**: If combined Critical + Major issues = `0`, displays **`"The audit review did not identify any critical or major issues."`**.
  6. **`Audit Insights`** *(grey section header banner)*: Full rich-text insights narrative.
  7. **Footer**: J&J logo bottom-left + page number bottom-right.

---

## 8. Requirements Decisions & Clarification Log

| # | Area | Question / Decision Needed | Finalized Decision & Status |
| :-: | :--- | :--- | :---: |
| **Q1** | Field Details (`a`–`e`) | Pre-fill vs manual entry and regeneration preservation. | ✅ **Confirmed**: Manual entry on 1st generation; any already-filled values remain preserved as-is on AI regeneration. |
| **Q2** | Field Details (`e`, `l`) | Single Rich Text field vs split summary line. | ✅ **Confirmed**: One single Rich Text field for `Objective` and one single Rich Text field for `Audit Insights`. |
| **Q3** | Field Details (`h`–`k`) | Issue bundle layout, labels, and empty-section behavior. | ✅ **Confirmed**: 4 sections (Critical IT, Major IT, Critical FinOps, Major FinOps). Hidden when empty. Each issue renders an unlabeled Text Box (Header) + unlabeled Rich Text Box (Description) wrapped in one issue box. |
| **Q4** | Matrix (`f`) | Counting source, lookup linkage, and totals calculation. | ✅ **Confirmed**: Counts are returned directly by AI (no UI/backend issue counting). Process Area is a plain editable text box (no Dataverse lookup link). UI computes Row Totals & Classification Column Totals. |
| **Q5** | AI Formatting & Comments | AI Formatting applicability & comment placement. | ✅ **Confirmed**: AI Formatting on all fields **except** Process Breakdown Matrix. Comment icon at whole-matrix level only (no row comments) and at section level only (`Critical Issues - IT`, `Major Issues - IT`, `Critical Issues - FinOps`, `Major Issues - FinOps` — no per-issue comments). |
| **Q6** | AI Flows (`AIExecutiveGeneration`) | Register `AIExecutiveGeneration` via `pa app add flow`. | ✅ **Confirmed & Added**: Loaded flow `76cf16c2-e032-ed7d-8d92-d501b51a5980` (`AIExecutiveGenerationService.ts`, `generateoutput`). |
| **Q7** | AI Payload (`objective`) | Handling of `scope_summary.objective`. | ✅ **Confirmed**: `Objective` (`e`) IS AI-generated (`scope_summary.objective`) and participates in regeneration; manual fields `a`–`d` remain preserved if filled. |
| **Q8** | AI Regeneration UX | Compare Modal vs Direct Apply on regeneration. | ✅ **Confirmed**: Show confirmation dialog (*"new regeneration modifies existing edits..."*) with **Proceed**, **Cancel**, **Compare**. Clicking **Compare** opens side-by-side compare distinguishing **Added** vs **Modified** issues. |
| **Q9** | AI Triggers, HTML & Zero-Issue | Entry triggers from Queue, HTML stripping, Zero-Issue handling. | ✅ **Confirmed**: Queue Executive Summary button triggers: (1) Zero-Issue confirm dialog if 0 issues (`report_fields: []` if AI runs), (2) `AIExecutiveGeneration` on first creation with issues, (3) `AIExecutiveReGeneration` when already generated and issues are added/modified. HTML stripped from `report_fields[].issue`. *(Issue eligibility filter rules coming next.)* |
| **Q10** | AI Output Parity | Response schema parity between Generation and Regeneration. | ✅ **Confirmed**: `AIExecutiveGeneration.generateoutput` and `AIExecutiveReGeneration.regenerateoutput` return the same JSON structure (`scope_summary` + `critical_major_issues`). |
| **Q11** | Export Format Rules | PDF vs Word availability by Executive Summary status. | ✅ **Confirmed**: **In Progress** states $\rightarrow$ **PDF download only**. **Completed** state $\rightarrow$ **both PDF and Word** downloads available. |
| **Q12** | Issue Eligibility & Pre-Flight Prompt | (a) `"TBD"` Criticality; (b) Behavior when all or some issues are ineligible; (c) Compact pre-flight configure dialog. | ✅ **Confirmed**: (a) Criticality = `"TBD"` is ineligible; (b) **Non-blocking** — Partial Eligibility warning included, and even when all active issues are ineligible (`0` ready), users are warned without being blocked; (c) Shows a **compact pre-flight prompt box** with quick **Proceed / Cancel** plus a **Details & Configure** option to inspect missing fields on ineligible issues and toggle **Include / Exclude** on eligible issues before running AI Generation/Regeneration. |
| **Q13** | Modification Scope & Regeneration Prompt | (a) Tracked issue fields for regeneration; (b) Always prompt `Proceed / Cancel / Compare`. | ✅ **Confirmed**: Tracked changes limited to **Title, Description, Criticality, Process Area, Function, and Exclude/Include**. Confirmation prompt (**Proceed / Cancel / Compare**) always displays on regeneration since input findings changed. |
| **Q14** | `"Mark Completed for Both Functions"` Role Access | Role access for finalizing both functions. | ✅ **Confirmed**: Available to **both Director and VP**. However, **Director** cannot sign off or complete both functions if any Critical issue exists (hidden/blocked when Critical issues exist); **VP** holds **Sign Off** and **Mark Completed for Both Functions**. |
| **Q15** | Director Critical-Issue Check Scope | Critical issue check for Director Sign-Off / Both Functions. | ✅ **Confirmed**: When Critical issues exist, **Sign Off** and **Complete Both Functions** are hidden/unavailable to Directors (`Save` + `Submit` to VP only). |
| **Q16** | Strict Track Edit Isolation & Independence | Track progression independence vs function isolation. | ✅ **Confirmed**: IT and FinOps tracks progress completely independently without waiting on each other; users only edit/act within their own function track when that track sits in their queue. |
| **Q17** | Partial Completion & Engagement Status | Single-track completion vs overall engagement `Completed`. | ✅ **Confirmed**: Completing one track marks only that track `Completed`; the other track must still reach completion. Engagement `iar_reportstatus` moves to `Completed` (`822500003`) only once **both** tracks are `Completed`. |
| **Q18** | Regeneration Track Reset Scope | Status reset on Regeneration when tracks already progressed. | ✅ **Confirmed**: Regeneration always resets **both** IT & FinOps tracks back to `Pending [Function] Staff` (with unassigned fallback; reverting engagement from `Completed` back to `Executive Report Inprogress`). |
| **Q19** | Exact Action-to-Status Mapping | Status families for Generate, Save, Submit, Pull, Callback, Send To, Sign Off. | ✅ **Confirmed**: **Generate / Regenerate** $\rightarrow$ `Pending [Fn] Staff`; **Save** $\rightarrow$ `In progress [Fn] [Persona]`; **Submit** $\rightarrow$ `Pending [Fn] [NextPersona]`; **Pull Summary** $\rightarrow$ `In progress [Fn] [Persona]`; **Callback** $\rightarrow$ `Re-evaluation [Fn] [CallingPersona]`; **Send To** $\rightarrow$ `Re-evaluation [Fn] [TargetPersona]`; **Sign Off** $\rightarrow$ `Completed`. |
| **Q20** | Routing Action Track Scope & Remarks | Track scoping and remarks requirement for routing actions. | ✅ **Confirmed**: `Callback`, `Pull Summary`, and `Send To` are strictly scoped to the acting user's own function track, and **all three require mandatory remarks**. |
| **Q21** | VP `"Push to TeamMate"` Seal | Pre-seal Call Back/Regeneration & freeze scope. | ✅ **Confirmed**: VP header button **`Push to TeamMate`** updates `iar_teammatestatus = 2 ('Success')` (`iar_TMprocessBy`, `iar_tmprocessedon`), enabled once **both** tracks reach `Completed`. Until clicked, `Completed` summaries still allow Call Back & AI Regeneration. Once clicked, **both Executive Summary and Audit Report issues** are permanently frozen. |
| **Q22** | Unassigned Tracks & Tier Skip | 0 assignments across engagement vs 1-track empty vs intermediate missing role. | ✅ **Confirmed**: (1) `0` assigned users across **both** IT & FinOps $\rightarrow$ block Executive Summary creation with error; (2) If one track has assignments and the other track has `0` users $\rightarrow$ auto-mark unassigned track `16: Completed`; (3) Intermediate missing role skips automatically to next assigned tier on `Submit` (Director signs off if VP missing). |
| **Q23** | Manual Fields Stage Gate | Required enforcement for `a`–`d` (`Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`). | ✅ **Confirmed**: Optional in Dataverse on creation; enforced as **mandatory in UI when Audit Manager clicks `Submit` (to Director)**. |
| **Q24** | Report Layout & Unified Buckets | Right-Pane & PDF/Word structure vs Left-Pane IT/FinOps split. | ✅ **Confirmed**: Vertical order matching reference template (`Scope Summary` $\rightarrow$ `Process Title` matrix with `-` for 0 $\rightarrow$ `Background` $\rightarrow$ `Critical/Major Issues` $\rightarrow$ `Audit Insights`). Left pane splits IT/FinOps (`h`–`k`); Right Preview, PDF, and Word merge Critical & Major (IT first, then FinOps) without IT/FinOps tags, showing *"The audit review did not identify any critical or major issues."* when empty. |
| **Q25** | Auto-Save, Comments & Notifications | Auto-save interval + resolution/alert governance. | ✅ **Confirmed**: Auto-save every **5 minutes** & on leave-screen (when locked & dirty). Comments (`iar_executivereportcomments`) and Notifications (`iar_usernotificationses`) follow identical resolution and alert rules as Audit Report. |
| **Q26** | Word `.docx` Generation | Browser-side vs Power Automate flow export. | ✅ **Confirmed**: Both **PDF** (`jsPDF`) and **Word `.docx`** (`docx`) generate directly client-side in the browser (no Power Automate flow needed). |
| **Q27** | Track Changes / Audit Trail UI | Inline diff colors, comment exclusion, and actor role display. | ✅ **Confirmed**: Track Changes popup shows changes made, responsible user, timestamp, and engagement role (from `iar_securityassignmentses` + `iar_tmroleses`); text additions in **green**, unchanged in **black**, deletions in **red strikethrough**; comments (`iar_executivereportcomments`) are **excluded** from the Audit Trail. |
| **Q28** | Workflow Popup (`Actions -> Workflow`) | Separate IT/FinOps flowcharts, stage colors, and Workflow Details / Assignments tabs. | ✅ **Confirmed**: 3-tab popup (`Workflow Graph`, `Workflow Details` table, `Assignments` tab). Graph renders separate **IT** & **FinOps** track flowcharts with **green** completed levels, **amber** active stage, and **greyed-out** `Pending` remaining stages. |
| **Q29** | Executive Summary Notifications | Incoming/outgoing queue alerts and untagged comments while in queue. | ✅ **Confirmed**: Preserves all existing notifications; adds alerts on queue arrival, removal from queue (`Pull Summary` / `Call Back` / `Send To`), tagged `@mentions`, any comment posted while sitting in the user's active queue, and completion milestones. |
| **Q30** | Pull Summary UI & Tooltips | Active lower role display, unassigned omission, and tooltip when greyed out. | ✅ **Confirmed**: `Pull Summary` popup displays active downward role + mandatory reason; unassigned roles omitted; action button greyed out with explanatory tooltip when all lower tiers are unassigned, already at/above caller's tier, locked, or sealed. |
| **Q31** | Call Back VP & Tooltips | Retaining VP callback from Completed + grey-out tooltips when blocked/unassigned. | ✅ **Confirmed**: Keep **VP Call Back** from `Completed` before `"Pushed to Teammate"`. Grey out **Callback** with explanatory tooltip when locked, sealed (`Pushed to Teammate`), at/below caller's queue while in progress, or all upper tiers unassigned while in progress. |
| **Q32** | Executive Comments Access & Tagging | Adding comments in other queues, assigned-user-only `@mention`, and Audit Report highlight parity. | ✅ **Confirmed**: Team members can add comments even when summary is in another queue (until `Pushed to Teammate`); `@mention` picker scoped strictly to engagement-assigned users; uses exact same comment button highlight as Audit Report. |
| **Q33** | Edit-Mode Lock Trigger & AI Feedback | Immediate lock on field click/change; AI feedback persisted on all AI fields. | ✅ **Confirmed**: All fields `a`–`l` editable; clicking/editing any field enters Edit Mode and acquires the whole-report lock immediately; AI-generated sections include the **`Add Feedback` / `Feedback to AI`** panel wired to `iar_aiexecutivefieldlogs.iar_remark`. |
| **Q34** | Post-Regen Auto-Apply & Generation Broadcast | Icon Compare UX (`Previous vs Current`), no manual Regen button, + broadcast notify on Gen & Regen. | ✅ **Confirmed**: Regenerated values auto-apply immediately; non-blocking **Compare** icon button stays available until any Save/workflow action (`Keep Previous` editable for active owner, diff viewable for read-only initiator); no top manual `Regenerate` button in Studio; all engagement-assigned personas receive notification on both **first-time AI Generation** and **AI Regeneration**. |
| **Q35** | All-Upper-Unassigned Submit & Director-No-VP | Confirm dialog when Manager/lower has no Director/VP; Director prefers Sign Off when VP missing. | ✅ **Confirmed**: When all upper tiers (`Director` + `VP`) are unassigned, Manager/lower **Submit** shows a confirmation dialog and marks that track **`16: Completed`**; when **VP** is unassigned, Director sees **`Sign Off`** directly rather than `Submit`. |

---

## 9. Finalized Dataverse Schema Catalog (Synced via Power Apps CLI)

| Logical Name (Entity Set) | Generated Model | Verified Purpose & Key Choice Values |
| :--- | :--- | :--- |
| **`iar_executivereports`** (`iar_executivereportses`) | [Iar_executivereportsesModel.ts](file:///d:/IAR/src/generated/models/Iar_executivereportsesModel.ts) | Core Executive Summary header, fields `a`–`l` (`iar_process` `100,000` chars; `iar_*issue*` `1,000,000` chars; `a`–`d`, `e`, `g`, `l` Optional), whole-report lock (`iar_LockedBy`, `iar_lockeddatetime`, `iar_lockstatus`), dual-track workflow (`iar_itworkflowstatus` / `iar_finopsworkflowstatus`: `1..5 Pending`, `6..10 In Progress`, `11..15 Re-evaluation`, `16 Completed`), `iar_execstatus` (`1 Not Started`, `2 In Progress`, `3 Completed`), `iar_teammatestatus` (`1 Failed`, `2 Success`, `3 Pending`), `iar_issuesupdateflag`, `iar_regenerationissues` (`100,000` chars, Option A baseline GUID snapshot), and `iar_latestairesponse` (`1,000,000` chars). |
| **`iar_executivereportcomments`** (`iar_executivereportcommentses`) | [Iar_executivereportcommentsesModel.ts](file:///d:/IAR/src/generated/models/Iar_executivereportcommentsesModel.ts) | Section/field-level comments (`iar_field`: `1 Assessment Period` .. `12 Fin Issue Major`; `iar_commentcompletionstatus`: `1 Pending`, `2 Done`; `iar_TaggedTo` for `@mention` resolution). |
| **`iar_aiexecutivegeneratedlogs`** (`iar_aiexecutivegeneratedlogses`) | [Iar_aiexecutivegeneratedlogsesModel.ts](file:///d:/IAR/src/generated/models/Iar_aiexecutivegeneratedlogsesModel.ts) | AI run trigger/response logs (`iar_type`: `1 Generation`, `2 Regeneration`; `iar_aigeneratedstatus`: `1 Pending`, `2 Success`, `3 Failed`; `iar_requestpayload` & `iar_responsepayload`). |
| **`iar_aiexecutivefieldlogs`** (`iar_aiexecutivefieldlogses`) | [Iar_aiexecutivefieldlogsesModel.ts](file:///d:/IAR/src/generated/models/Iar_aiexecutivefieldlogsesModel.ts) | Per-section AI snapshot outputs (`iar_fieldname`: using `822500003 Process Area`, `822500005 Objective`, `822500006 Background`, `822500007 Audit Insights`, `822500008 IT Issue Major`, `822500009 IT Issue Critical`, `822500010 Fin Issue Major`, `822500011 Fin Issue Critical`). |
| **`iar_aiexecutivefieldeditlogs`** (`iar_aiexecutivefieldeditlogses`) | [Iar_aiexecutivefieldeditlogsesModel.ts](file:///d:/IAR/src/generated/models/Iar_aiexecutivefieldeditlogsesModel.ts) | Tracks refinements to AI-generated `iar_aiexecutivefieldlogs` sections (`iar_edittype`: `1 Formatted by AI`, `2 Edited Manually`, `3 Selected Previous Version`, `4 Edited on Previous Version`). |
| **`iar_issuelogs`** (`iar_issuelogses`) | [Iar_issuelogsesModel.ts](file:///d:/IAR/src/generated/models/Iar_issuelogsesModel.ts) | Unified Track Changes & workflow log (`iar_modules = 822500002 'Executive Report'`, optional `iar_IssueID`, `100,000` char `iar_fromdata`/`iar_todata`, `iar_orderbyexecutivereport`, `iar_logsubtype`: `1..17` incl. `11 Pull Summary` .. `17 Auto-Unlock`, `iar_functiontype`: `1 AI Generated`, `2 Scope Modified`). |
| **`iar_aiformattedlogs`** (`iar_aiformattedlogses`) | [Iar_aiformattedlogsesModel.ts](file:///d:/IAR/src/generated/models/Iar_aiformattedlogsesModel.ts) | Logs `AITextFormatting` across all Executive Summary fields (`iar_module = 822500001`, `iar_fields`: `7 Assessment Period` .. `15 Process Area`). |
