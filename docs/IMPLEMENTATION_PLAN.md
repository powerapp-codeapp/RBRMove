# Reporting Module & Notification Engine Implementation Plan

> **Document Status**: Approved Baseline  
> **Creation Date**: November 29, 2026  
> **Scope**: Reporting Module — Updated 18-Status State Machine, Dual Action Buttons, Report Unbundling, Cross-Function Governance, 5-Stage Lifecycle, and Automated Notification Engine (`iar_usernotificationses`).  
> **Related Specifications**: 
> - [docs/UPDATED_WORKFLOW_REQUIREMENTS.md](file:///d:/IAR/docs/UPDATED_WORKFLOW_REQUIREMENTS.md)
> - [docs/FRD_REPORTING_MODULE.md](file:///d:/IAR/docs/FRD_REPORTING_MODULE.md)
> - [.power/schemas/dataverse/usernotifications.Schema.json](file:///d:/IAR/.power/schemas/dataverse/usernotifications.Schema.json)

---

## 1. Executive Summary & Architecture Overview

This plan defines the step-by-step development roadmap for delivering the updated workflow, governance rules, and notification capabilities for the **IAR (Intelligent Audit Reporting)** Reporting Module.

Each phase is designed as an **independent, logical, self-contained module** that can be implemented, tested, and verified iteratively without disrupting other functionality.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                            IMPLEMENTATION PHASES                             │
├──────────────────────────────────────────────────────────────────────────────┤
│  Phase 1: Workflow Engine & Status Constants (18 statuses, 5 report stages)   │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 2: Notification Backend Service (`iar_usernotificationses` CRUD)      │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 3: Header Notification Center UI (Bell badge, popover, 1-click nav)   │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 4: Create Issue Modal Dual-Action & Track-Based Origin Routing        │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 5: Workpaper Action Bar, Progressive Gates & Cross-Function Rules     │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 6: Business Management Response & On-Behalf Editing Loop              │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 7: Universal Report Unbundling & Call Back / Send To Operations       │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 8: Audit Queue View & Engagement Lifecycle Alignment                  │
│       │                                                                      │
│       ▼                                                                      │
│  Phase 9: End-to-End Build, Verification & Power Apps Cloud Push             │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Phase-by-Phase Implementation Roadmap

---

### Phase 1: Core State Machine & Status Constants
**Goal**: Update the foundational reporting workflow engine and Dataverse status mappings to support the 18 issue statuses and 5 engagement report statuses.

#### Scope of Work:
1. **Status Code Constants**:
   - Register all 18 Dataverse issue status codes (`iar_issuestatus`):
     - `822500000`: `Pending Staff`
     - `822500001`: `Pending TC`
     - `822500002`: `Pending Manager`
     - `822500003`: `Review Completed Manager`
     - `822500004`: `Ready for Director Submission`
     - `822500005`: `Pending Director`
     - `822500006`: `Pending Business Manager`
     - `822500007`: `Pending VP`
     - `822500008`: `Completed`
     - `822500009`: `Excluded`
     - `822500010`: `In progress Staff`
     - `822500011`: `In progress TC`
     - `822500012`: `In Progress Manager`
     - `822500013`: `Re-evaluation Staff`
     - `822500014`: `Re-evaluation TC`
     - `822500015`: `Re-evaluation Manager`
     - `822500016`: `Re-evaluation Director`
     - `822500017`: `Re-evaluation VP`
2. **Engagement Report Status Codes** (`iar_reportstatus`):
   - `822500000`: `Not Started`
   - `822500001`: `Audit Report Inprogress`
   - `822500004`: `Audit Report Completed`
   - `822500002`: `Executive Report Inprogress`
   - `822500003`: `Completed`
3. **Workflow Engine Helpers**:
   - Update `ISSUE_STATUS_MAP`, `ISSUE_STATUS_TO_DATAVERSE_CODE`, and `REPORT_STATUS_MAP`.
   - Update `getEffectiveWorkflowStatus()` and status badge styling to support `In progress` (grey/slate badge) and `Re-evaluation` (amber badge).

#### Files Impacted:
- `src/services/dataverseReportingService.ts`
- `src/modules/reporting/utils/reportingWorkflowEngine.ts`
- `src/types/reporting.ts`

#### Verification Criteria:
- Unit compilation passes with `tsc -b`.
- All 18 statuses resolve correctly in both code-to-label and label-to-code lookups.

---

### Phase 2: Dataverse Notification Backend Service
**Goal**: Build the data layer service responsible for querying, creating, and marking notifications in the provisioned `iar_usernotificationses` Dataverse table.

#### Scope of Work:
1. **TypeScript Type Definitions**:
   - Create `src/types/notification.ts` representing `IARNotification`:
     - IDs (`iar_usernotificationsid`, `iar_notificationid`), Title, Message, WorkflowRemarks, Type, Severity, IsRead, ReadAt.
     - Lookups: Recipient, RecipientEmail, Sender, SenderName, EngagementID, IssueID, CommentID, FieldKey, NavigationContext, CreatedOn.
2. **Dataverse CRUD Operations**:
   - `fetchUserNotifications(userEmail, top = 50)`: Queries notifications for the logged-in user filtered by `iar_recipientemail eq '${email}' and statecode eq 0` sorted by `createdon desc`.
   - `getUnreadNotificationCount(userEmail)`: Fast count query for the header badge.
   - `markAsRead(notificationId)`: Updates `iar_isread = true` and `iar_readat = now()`.
   - `markAllAsRead(userEmail)`: Batch-updates all unread notifications for the user.
   - `createNotification(payload)`: Inserts a record into `iar_usernotificationses`.
3. **Event Trigger Generators**:
   - `notifyQueueArrival(issue, targetRole, track, remarks, sender)`
   - `notifyCommentMention(taggedUserEmail, commentText, issue, engagement, sender)`
   - `notifyReportMilestone(engagement, milestoneType, sender, signoffRemarks)`
   - `notifySecurityAssignment(engagement, newAssignee, sender)`
   - `notifyBusinessResponse(issue, engagement, sender)`

#### Files Impacted:
- `src/types/notification.ts` (new)
- `src/services/notificationService.ts` (new)
- `src/services/dataverseReportingService.ts` (integrate notification dispatch on state transitions)

#### Verification Criteria:
- Test API payloads against `.power/schemas/dataverse/usernotifications.Schema.json`.
- Successfully create and query records using Dataverse Web API client.

---

### Phase 3: Header Notification Center UI & Deep Navigation
**Goal**: Upgrade the corporate header bell icon into an interactive notification flyout with live badges, filter tabs, remark callouts, and 1-click navigation.

#### Scope of Work:
1. **Dynamic Header Bell & Badge**:
   - Replace static red dot with real-time dynamic count pill (`3`, `9+`).
   - Automatically hides when unread count is `0`.
2. **Flyout Drawer / Popover (`NotificationDrawer.tsx`)**:
   - Header with title, unread count pill, and `"Mark all as read"` button.
   - Filter Tabs: `All`, `Unread`, `Mentions`.
   - Card rows displaying:
     - Visual category icon (Queue = Blue arrow, `@mention` = Violet bubble, Milestone = Green check, Critical Gate = Red alert).
     - Sender avatar/initials, name, role, relative time (*"10m ago"*).
     - Title + **Workflow Remarks quote block** (if remarks were provided).
     - Engagement title & Finding reference tags.
     - Blue unread dot indicator.
3. **1-Click Deep Navigation**:
   - Clicking a notification card:
     1. Marks the notification `iar_isread = true`.
     2. Reads `iar_navigationcontext` (or `iar_engagementid`, `iar_issueid`, `iar_fieldkey`).
     3. Navigates directly into the engagement, focuses the finding in the navigator, opens the workpaper, and auto-scrolls to the referenced field or comment drawer.

#### Files Impacted:
- `src/components/layout/NotificationDrawer.tsx`
- `src/components/layout/Header.tsx`
- `src/services/hooks/useNotifications.ts` (new hook for data fetching & polling)

#### Verification Criteria:
- Bell shows correct unread count.
- Popover opens cleanly with proper styling and z-index.
- Filter tabs work.
- Clicking any notification marks it read and routes to the correct engagement and finding.

---

### Phase 4: Create Issue Modal — Dual Actions & Origin Routing
**Goal**: Update the `CreateIssueDialog` with dual "Save Draft" vs. "Submit" buttons, Gate 1 mandatory validation, and cross-function origin assignment.

#### Scope of Work:
1. **Dual Action Buttons**:
   - **"Save Draft"**: Saves finding in `In progress [Creator Role]` (e.g. Staff creator $\rightarrow$ `In progress Staff`).
   - **"Submit"**: Advances finding directly to the next review tier based on creator persona:
     - Staff $\rightarrow$ `Pending TC`
     - TC $\rightarrow$ `Pending Manager`
     - Manager $\rightarrow$ `Review Completed Manager` (if other issues pending) or `Ready for Director Submission`.
2. **Track-Based Queue Origin**:
   - The queue assignment is governed strictly by the selected **Function** (`IT` vs. `FinOps`).
   - Example: IT Staff creates a FinOps issue $\rightarrow$ finding routes to **FinOps Staff** (`In progress Staff` on save, or `Pending TC` on submit).
3. **Gate 1 Mandatory Validation**:
   - Strictly require only:
     1. **Test Procedure** (`iar_TestProcedure`)
     2. **Function** (`iar_function`: IT or FinOps)
     3. **Original Issue** (`iar_originalissue`)
   - All other fields (Criticality, Primary Business Owner, Process Area, etc.) remain optional during initial creation.
4. Dispatch notification to the target queue role.

#### Files Impacted:
- `src/modules/reporting/components/workpaper/CreateIssueDialog.tsx`
- `src/services/dataverseReportingService.ts` (`createIssue` method)

#### Verification Criteria:
- Test creating issues as IT Staff, FinOps Staff, TC, and Manager.
- Verify status and queue assignment in Dataverse match the expected starting tier and track.

---

### Phase 5: Workpaper Action Bar, Progressive Gates & Cross-Function Rules [COMPLETED]
**Goal**: Implement dynamic action buttons on the finding workpaper toolbar, enforcing role authorization, cross-function edit boundaries, and stage gates.

#### Status:
- **Completed**: Dual action buttons (Save draft transitions to `In progress [Role]`, Submit advances to next queue / `Review Completed Manager`), cross-function peer editing enabled with Submit disabled and informative tooltip, progressive stage gates 2 & 3 validated with inline error banners, and full build verified.

#### Scope of Work:
1. **Dual Action Buttons on Workpaper**:
   - **Save**: Saves finding edits and transitions status to `In progress [Role]`.
   - **Submit**: Validates required stage gates and advances finding to the next review tier.
2. **Cross-Function Edit vs. Submit Rules**:
   - **Same-Tier Peer Track** (e.g., FinOps TC viewing IT TC issue):
     - Can edit finding fields and click **Save** (status becomes `In progress TC`).
     - **Submit button is disabled** with a descriptive tooltip: *"Only the assigned IT TC can submit this finding"*.
   - **Higher-Tier Peer Track** (e.g., FinOps TC viewing IT Manager issue):
     - Form fields are read-only. User must click **Call Back** first to bring the finding into TC queue before editing.
3. **Progressive Stage-Gate Validations**:
   - **Gate 2 (Manager $\rightarrow$ Submit to Business)**:
     - Validates **Primary Business Contact** (`iar_PrimaryBusinessOwner`) and **Agreed Remediation Date** (`iar_agreedremediationdate`).
   - **Gate 3 (Manager $\rightarrow$ Send as Report to Director)**:
     - Validates **Criticality** (`iar_Criticality`) and **Business Management Response** (`iar_businessmanagementresponse`) (+ all Gate 1 & Gate 2 fields).
4. Prompt for remarks on workflow transitions and log to `iar_issuelogses` and `iar_usernotificationses`.

#### Files Impacted:
- `src/modules/reporting/components/workpaper/WorkpaperHeaderToolbar.tsx`
- `src/modules/reporting/components/workpaper/FindingWorkpaperCard.tsx`
- `src/modules/reporting/utils/reportingWorkflowEngine.ts`

#### Verification Criteria:
- Cross-function users can save but cannot submit.
- Missing Gate 2 or Gate 3 fields display clear validation error callouts and block advancement.

---

### Phase 6: Business Management Response & On-Behalf Editing Loop [COMPLETED]
**Goal**: Implement the business response review cycle, supporting both direct Canvas App submissions and audit team On-Behalf entries.

#### Status:
- **Completed**: Manager-exclusive "Submit to Business" transitions finding to `Pending Business Manager` (`822500006`) with `iar_businessresponsestatus: 2 (Pending with Business)` and dispatches notification to the Primary Business Contact. Universal on-behalf dialog enforces mandatory Reason and Business Response, sets `iar_businessresponseby: 2 (Audit Team)`, persists version snapshot to `iar_issuelogses` (subtype 10), automatically routes finding back to `Pending Manager` (`822500002`), dispatches notification to the Audit Manager, and fulfills Stage Gate 3. All TypeScript types and builds verified with 0 errors.

#### Scope of Work:
1. **Manager "Submit to Business"**:
   - Exclusive action for Audit Manager when finding is at `Pending Manager`.
   - Transitions finding to **`Pending Business Manager`** (`822500006`).
   - Dispatches notification to the Primary Business Contact.
2. **Canvas App Direct Response Integration**:
   - Canvas App writes response directly to `iar_issueses` (`iar_businessmanagementresponse`, `iar_agreedremediationdate`, `iar_businessresponseby: 1`).
   - Automatically returns finding to **`Pending Manager`** (`822500002`).
3. **On-Behalf Response Entry**:
   - Any audit team member with edit permission can provide or edit the management response on behalf of business.
   - **Mandatory Reason Field**: Prompt for `iar_onbehalfreason` when submitting on behalf.
   - Sets `iar_businessresponseby: 2 (On Behalf)`.
   - If response is already populated via on-behalf, Manager's "Submit to Business" step becomes optional.

#### Files Impacted:
- `src/modules/reporting/components/workpaper/FindingBusinessResponseSection.tsx` (or within `FindingWorkpaperCard.tsx`)
- `src/modules/reporting/components/workpaper/OnBehalfResponseModal.tsx` (new/enhanced)
- `src/services/dataverseReportingService.ts`

#### Verification Criteria:
- On-behalf entry requires a mandatory reason.
- Submitting response transitions finding back to `Pending Manager`.
- Manager can proceed to Gate 3 once response is filled.

---

### Phase 7: Universal Report Unbundling & Call Back / Send To Operations [COMPLETED]
**Goal**: Implement report unbundling mechanics and the `Re-evaluation [Role]` status transitions for Call Back, Send To, and late-added findings.

#### Status:
- **Completed**:
  - `deriveReevaluationStatusForRole` maps calling/receiving roles to `Re-evaluation [Role]` (`822500013`–`822500017`).
  - `CallbackModal` and `SendToModal` updated with target `Re-evaluation [Role]` previews and dynamic Unbundling Notice banners for executive personas (Director & VP).
  - `callBackIssue` and `sendToPeer` enhanced with Universal Report Unbundling: when a Director or VP calls back or sends an issue, target finding transitions to `Re-evaluation [Role]`, and all other active sibling issues automatically revert to `Review Completed Manager` (`822500003`). Engagement report status resets to `Audit Report Inprogress` (`822500001`).
  - Automated notification dispatch to the Audit Manager on report unbundling and to target recipients.
  - Full TypeScript build check verified with 0 errors.

#### Scope of Work:
1. **Call Back & Send To Routing**:
   - Call Back or Send To routes the finding to **`Re-evaluation [Target Role]`** (`822500013`–`822500017`).
   - Requires mandatory remarks logged in `iar_issuelogses` and dispatched to `iar_usernotificationses`.
   - From `Re-evaluation [Role]`:
     - Clicking **Save** $\rightarrow$ `In progress [Role]`.
     - Clicking **Submit** $\rightarrow$ normal forward advancement to next tier.
2. **Universal Report Unbundling Rule**:
   - When **Audit Director** or **VP** executes Call Back or Send To on an issue:
     - The target issue enters `Re-evaluation [Role]`.
     - All other sibling active issues under the engagement automatically unbundle and revert to **`Review Completed Manager`** (`822500003`).
3. **Late-Added Finding Unbundling**:
   - When a new issue is authored while the report is in `Pending Director`, `Pending VP`, `Audit Report Completed`, or `Executive Report Inprogress`:
     - The new issue remains in the creator's queue (`In progress [Role]` or `Pending [Next Role]`).
     - All previously completed findings revert to Manager queue as **`Review Completed Manager`**.

#### Files Impacted:
- `src/modules/reporting/components/workpaper/CallBackModal.tsx`
- `src/modules/reporting/components/workpaper/SendToModal.tsx`
- `src/services/dataverseReportingService.ts`

#### Verification Criteria:
- Executing Call Back from Director level unbundles all sibling issues to `Review Completed Manager`.
- Adding a new issue to a completed report unbundles existing issues back to Manager.

---

### Phase 8: Audit Queue & Engagement Lifecycle Alignment [COMPLETED]
**Goal**: Align queue filters, row badges, and engagement status progression with the 5 lifecycle states and unbundled review queues.

#### Status:
- **Completed**:
  - Registered all 5 engagement lifecycle statuses (`Not Started`, `Audit Report Inprogress`, `Audit Report Completed`, `Executive Report Inprogress`, `Completed`) with dedicated status dot badges in `StatusDotPill.tsx` and filter configuration in `reportingConstants.ts`.
  - Zero-issue bypass implemented in `AuditQueueCardRow.tsx`: hides the Audit Report button for audits concluding fieldwork with 0 findings, and replaces it with a prominent **"Work on Executive Summary"** action.
  - Aligned `reportingWorkflowEngine.ts` to properly maintain `Executive Report Inprogress` without regressing zero-issue engagements back to `Not Started`.
  - Updated `ExecutiveStudioView.tsx` so executive submit/sign-off actions transition `iar_reportstatus` in `iar_engagementses` directly to `Completed` (`822500003`) or `Executive Report Inprogress` (`822500002`).
  - Full TypeScript build check verified with 0 errors.

#### Scope of Work:
1. **5-Stage Engagement Report Lifecycle**:
   - `Not Started` $\rightarrow$ `Audit Report Inprogress` $\rightarrow$ `Audit Report Completed` $\rightarrow$ `Executive Report Inprogress` $\rightarrow$ `Completed`.
   - At the time of signing off the Audit Report:
     - If Executive Report was already started $\rightarrow$ status becomes `Executive Report Inprogress`.
     - If not yet started $\rightarrow$ status becomes `Audit Report Completed`.
2. **Zero-Issue Reporting Bypass**:
   - Audits concluding fieldwork with 0 findings bypass Audit Report Studio completely.
   - Queue row provides direct action: **"Work on Executive Summary"**.
   - Lifecycle moves directly: `Not Started` $\rightarrow$ `Executive Report Inprogress` $\rightarrow$ `Completed`.
3. **Queue Avatar & Tab Filtering**:
   - Update "My Action Audits" and "All Associated" tabs to account for `In progress` and `Re-evaluation` states.
   - Display correct status pills: `Audit Report Completed` (teal pill) vs. `Inprogress` (blue pill).

#### Files Impacted:
- `src/modules/reporting/components/AuditQueueView.tsx`
- `src/modules/reporting/components/AuditQueueCardRow.tsx`
- `src/modules/reporting/components/ExecutiveReportStudio.tsx`
- `src/services/dataverseReportingService.ts`

#### Verification Criteria:
- 5 status pills render correctly in the queue.
- Zero-issue engagements bypass Audit Report and navigate directly into Executive Report.

---

### Phase 9: End-to-End Build, Verification & Power Apps Deployment [COMPLETED]
**Goal**: Perform full integration testing, TypeScript compilation check, and push the verified solution to Power Apps.

#### Status:
- **Completed**:
  - Full production build (`npm run build`) succeeded cleanly with 0 TypeScript/bundling errors (2,742 modules transformed, assets bundled).
  - App successfully deployed to Power Apps Cloud environment using `pa app push`.
  - Deployment confirmed active at https://apps.powerapps.com/play/e/b8461fbf-240f-e19c-b8fe-847915803ed8/app/da62ad0a-d964-4efb-b81c-ae927c3160d9.
  - All 9 phases of the implementation plan are fully implemented and verified end-to-end.

#### Scope of Work:
1. Run full TypeScript build check (`npm run build`).
2. Verify local hot reload with `pa app run` daemon.
3. Push verified build to Power Apps cloud environment:
   ```powershell
   pa app push
   ```
4. Perform end-to-end regression validation.

---

## 3. Progress Tracking & Execution Checklist

| Phase | Description | Status | Target Date |
| :---: | :--- | :---: | :---: |
| **Phase 1** | Core State Machine & Status Constants | **Completed** | Nov 29, 2026 |
| **Phase 2** | Dataverse Notification Backend Service | **Completed** | Nov 29, 2026 |
| **Phase 3** | Header Notification Center UI & Deep Navigation | **Completed** | Nov 29, 2026 |
| **Phase 4** | Create Issue Modal — Dual Actions & Origin Routing | **Completed** | Nov 29, 2026 |
| **Phase 5** | Workpaper Action Bar, Progressive Gates & Cross-Function Rules | **Completed** | Nov 29, 2026 |
| **Phase 6** | Business Management Response & On-Behalf Editing | **Completed** | Nov 29, 2026 |
| **Phase 7** | Universal Report Unbundling & Call Back / Send To Operations | **Completed** | Nov 29, 2026 |
| **Phase 8** | Audit Queue & Engagement Lifecycle Alignment | **Completed** | Nov 29, 2026 |
| **Phase 9** | End-to-End Build, Verification & Power Apps Deployment | **Completed** | Nov 29, 2026 |
