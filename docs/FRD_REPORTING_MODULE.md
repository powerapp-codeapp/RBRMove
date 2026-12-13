# Functional Requirements Document (FRD)
## IAR Module: Reporting & Finding Governance

---

## 1. Document Control & Objective

| Property | Value |
| :--- | :--- |
| **Document Title** | Functional Requirements Document — Reporting Module |
| **System Name** | Intelligent Audit Reporting (IAR) Platform |
| **Target Architecture** | Power Apps Code App (React/TS), Dataverse, Power Automate, SharePoint, ADLS |
| **Module Scope** | **Reporting Module** (Full End-to-End Implementation Across 9 Phases) |
| **Reference Sources** | [Backup_JNJ_IAR](file:///d:/IAR/Backup_JNJ_IAR/) (Business Logic), [Backup_IAR-components](file:///d:/IAR/Backup_IAR-components/) (UI System), [UPDATED_WORKFLOW_REQUIREMENTS.md](file:///d:/IAR/docs/UPDATED_WORKFLOW_REQUIREMENTS.md), [EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md) |
| **Current Status** | **Approved / Aligned to Implementation** (November 29, 2026) |

### 1.1 Business Purpose
The **Reporting Module** is the core operational studio of the IAR platform. It facilitates:
1. Aggregating fieldwork observations into formally documented, compliant audit findings.
2. Synthesizing complex findings and recommendations using enterprise AI microservices.
3. Conducting structured multi-tier supervisory reviews across IT and FinOps governance lines.
4. Orchestrating auditee business responses and remediation date commitments, supporting both direct Canvas App submissions and audit team On-Behalf entries.
5. Providing concurrent drafting and executive sign-off for Executive Summary reports.
6. Enforcing strict regulatory compliance (GxP, SOX, ISO, IAPP) with immutable audit logging and universal report unbundling.
7. Delivering context-rich real-time alerts through an in-app Notification Center with 1-click deep navigation.

### 1.2 Data Ingestion & Operational Ownership Boundaries
- **Upstream Master Ingestion (Hourly Scheduled Flow)**:
  - Portfolios (`iar_assessments`), Engagements (`iar_engagementses`), Test Procedures (`iar_procedureses`), Assigned Roles (`iar_securityassignmentses`), and Taxonomies (`iar_taxonomiesmasters`, `iar_taxonomieses`) are synchronized automatically via a **Scheduled Power Automate flow executing every 1 hour**.
  - The flow monitors upstream source systems (TeamMate) for new or modified records and upserts them into Dataverse.
  - In the Reporting Module UI, these entities are consumed as **read-only master references** (queue displays, workprogram lookups, and auditor assignment resolution).
- **Application-Managed Governance & Execution**:
  - The IAR Code App is the exclusive system of record for finding creation, workpaper narratives, AI synthesis (`iar_aiissuegeneratedlogses`), multi-tier review progressions (18 issue statuses), field-level comments (`iar_issuecommentses`), notification center (`iar_usernotificationses`), executive summary reports (`iar_executivesummaryreports`), official auditee management responses (consolidated directly onto `iar_issueses`), response revision audit trails (`iar_issuelogses`), and two-way business dialogue (`iar_businesscomments`).

---

## 2. Multi-Role Governance & Permission Matrix

The enterprise audit hierarchy is organized across **5 Audit Team Roles**, segmented by function tracks (**IT** and **FinOps**), plus **Business Team Contacts**:

```mermaid
graph TD
    classDef staff fill:#f1f5f9,stroke:#64748b,stroke-width:2px,color:#0f172a;
    classDef tc fill:#eff6ff,stroke:#3b82f6,stroke-width:2px,color:#1e3a8a;
    classDef mgr fill:#fef3c7,stroke:#f59e0b,stroke-width:2px,color:#78350f;
    classDef dir fill:#f3e8ff,stroke:#a855f7,stroke-width:2px,color:#581c87;
    classDef vp fill:#ffe4e6,stroke:#f43f5e,stroke-width:2px,color:#881337;
    classDef biz fill:#e0f2fe,stroke:#0284c7,stroke-width:2px,color:#0369a1;

    STAFF["1. Staff Auditor<br/>(Draft Findings & AI Synthesis)"]:::staff
    TC["2. Team Coordinator (TC)<br/>(Technical & Evidence Review)"]:::tc
    MGR["3. Audit Manager<br/>(Supervisory Review & Business Submission)"]:::mgr
    BIZ["Business Contact<br/>(Canvas App / SharePoint List)"]:::biz
    DIR["4. Audit Director<br/>(Report Clearance & Executive Gate)"]:::dir
    VP["5. Vice President (VP)<br/>(Mandatory Gate for Critical Issues)"]:::vp

    STAFF -->|Save: In progress Staff / Submit| TC
    TC -->|Save: In progress TC / Submit| MGR
    MGR -->|Submit to Business (Manager Exclusive)| BIZ
    BIZ -->|Submit Management Response & Target Date| MGR
    MGR -->|All active issues completed -> Send as Report| DIR
    DIR -->|Standard Sign-Off (0 Critical)| Done["Audit Report Completed"]
    DIR -->|Escalate (>= 1 Critical)| VP
    VP -->|Executive Sign-Off| Done
```

### 2.1 Core Review Flow & Creator-Driven Queue Assignment
1. **Universal Principle for Initial Queue Assignment**:
   $$\text{Initial Review Tier} = \text{Creator's Hierarchy Tier}$$
   $$\text{Initial Track \& Owner} = \text{Selected Function of the Finding (IT or FinOps)}$$
   - Audit team members at **any tier** and of **any function** can author and create an issue.
   - Example: IT Staff creating a FinOps issue routes to FinOps Staff; IT Manager creating a FinOps issue routes directly to FinOps Manager (bypassing junior tiers).
2. **Save vs. Submit (Pending vs. In-Progress States)**:
   - **Save**: Saves finding edits and transitions status to **`In progress [Role]`** (`822500010`–`822500012`), signaling active editing.
   - **Submit**: Validates required stage gates and formally advances the finding to the **next hierarchy queue** (e.g., `In progress Staff` $\rightarrow$ `Pending TC`).

### 2.2 Role Permissions Matrix

| Operational Capability | Staff Auditor | Team Coordinator (TC) | Audit Manager | Audit Director | Vice President (VP) | Business Contact (Canvas App) | Global Audit Admin (`iar_administratorses`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Create New Finding / Issue** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ❌ Read Only | ❌ No | ✅ Super-User |
| **Trigger Initial AI Synthesis** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ❌ No | ❌ No | ✅ Super-User |
| **Regenerate & Compare AI Versions** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ❌ No | ❌ No | ✅ Super-User |
| **Edit Workpaper (Save Draft)** | When in Staff tier | When in TC tier | When in Mgr tier | When in Dir tier | When in VP tier | ❌ No | ✅ Impersonate / Override |
| **Submit to Team Coordinator** | ✅ Yes | ❌ N/A | ❌ N/A | ❌ N/A | ❌ N/A | ❌ No | ✅ Yes |
| **Submit to Audit Manager** | ❌ No | ✅ Yes | ❌ N/A | ❌ N/A | ❌ N/A | ❌ No | ✅ Yes |
| **Submit to Business for Response** | ❌ No | ❌ No | ✅ Yes (**Sole Authority**) | ❌ N/A | ❌ N/A | ❌ N/A | ✅ Yes |
| **Author Business Response On-Behalf** | ✅ Yes (Mandatory Reason) | ✅ Yes (Mandatory Reason) | ✅ Yes (Mandatory Reason) | ✅ Yes (Mandatory Reason) | ✅ Yes (Mandatory Reason) | ❌ N/A | ✅ Yes |
| **Submit Direct Management Response** | ❌ No | ❌ No | ❌ No | ❌ No | ❌ No | ✅ Yes (Canvas App) | ❌ N/A |
| **Send as Report to Director** | ❌ No | ❌ No | ✅ Yes (All issues ready) | ❌ N/A | ❌ N/A | ❌ No | ✅ Yes |
| **Final Sign-Off (0 Critical Issues)** | ❌ No | ❌ No | ❌ No | ✅ Yes | ✅ Yes | ❌ No | ✅ Yes |
| **Final Sign-Off ($\ge 1$ Critical Issue)** | ❌ No | ❌ No | ❌ No | ❌ Blocked (Routes to VP) | ✅ Mandatory | ❌ No | ✅ Yes |
| **Call Back Finding** | To Staff | To TC | To Manager | To Director | To VP | ❌ No | ✅ Yes |
| **Universal Report Unbundling** | N/A | N/A | N/A | ✅ Triggers Unbundling | ✅ Triggers Unbundling | ❌ No | ✅ Yes |
| **Soft Exclude / Include Issue** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ❌ No | ✅ Yes |
| **Mark Not My Function** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes (Unbundles) | ✅ Yes (Unbundles) | ❌ No | ✅ Yes |
| **Add Field-Level Comments** | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes | ✅ Yes (Synced via SP) | ✅ Yes |
| **Resolve Tagged `@mention` Comment**| Only if tagged | Only if tagged | Only if tagged | Only if tagged | Only if tagged | Only if tagged | ✅ Admin Override |

### 2.3 Cross-Function Collaboration & Permissions Engine
- **Same-Tier Collaborative Access**:
  - An auditor from one function can edit a finding assigned to the opposite function at their equivalent tier (e.g., FinOps TC viewing IT TC issue).
  - Can modify fields and click **Save** (status becomes `In progress TC`).
  - **Submit button is disabled** with a descriptive tooltip: *"Only the assigned IT TC can submit this finding"*.
- **Higher-Tier Peer Restriction**:
  - A peer cannot directly edit an issue sitting in a higher tier of the opposite function.
  - The peer must click **Call Back** first to bring the finding into their tier before editing.

---

## 3. UI Views & Screen Specifications

### 3.1 View 1: My Audits (Audit Queue Landing Page)
- **Purpose**: Personalized dashboard and engagement queue where auditors and leadership access assigned audits.
- **Engagement Portfolio Tabs**:
  - `My Action Audits`: Findings requiring immediate current user action.
  - `All Associated`: All audits where the user is staffed in `iar_securityassignmentses`.
- **5-Stage Engagement Report Lifecycle**:
  - **`Not Started`** (`822500000`): Fieldwork underway; no findings created yet.
  - **`Audit Report Inprogress`** (`822500001`): Active drafting, review, and clearance of findings.
  - **`Audit Report Completed`** (`822500004`): Audit report officially signed off by Director (or VP); Exec Report not yet started.
  - **`Executive Report Inprogress`** (`822500002`): Executive Summary drafting/review underway.
  - **`Completed`** (`822500003`): Executive Report officially signed off; engagement fully concluded.
- **Zero-Issue Reporting Bypass**:
  - For audits concluding fieldwork with **no negative findings / zero issues**, the Audit Report Studio is **entirely bypassed**.
  - Queue row hides the "Audit Report" button and renders a prominent primary button: **"Work on Executive Summary"**.
  - Lifecycle moves directly: `Not Started` $\rightarrow$ `Executive Report Inprogress` $\rightarrow$ `Completed`.
  - Executive Summary strictly follows standard review tier clearance (`Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `Director` $\rightarrow$ `VP` $\rightarrow$ `Completed`).
- **Avatar & Ownership Model**:
  - All assigned team members are equal; there is no operational distinction between "Lead Auditor" and "Co-owner".
  - In "My Action Audits", the logged-in user is always the primary visible avatar.
  - In "All Associated", the logged-in user is shown if they are part of the current queue of any active issue, or otherwise the first assigned user alphabetically.
  - Popover lists all assignees alphabetically with role appended: `Tamilselvan (IT MGR)`.

### 3.2 View 2: Audit Report Studio (Workpaper Editor)
- **Purpose**: Workspace for drafting, refining, reviewing, and approving detailed audit findings.
- **Top Center Action Toolbar (`WorkpaperHeaderToolbar.tsx`)**:
  - **Save**: Saves finding changes and transitions status to `In progress [Current Role]`.
  - **Submit**: Validates required stage gates and advances finding to the next review tier.
  - **Call Back**: Recalls finding from higher tier to `Re-evaluation [Calling Role]`.
  - **Send To**: Routes finding to peer or junior reviewer as `Re-evaluation [Recipient Role]`.
  - **Exclude / Include**: Toggles soft exclusion (`822500009: Excluded`). Excluded issues freeze all inputs.
  - **Mark Not My Function**: Toggles function (`IT` $\leftrightarrow$ `FinOps`), resets status to `Pending Staff` under the receiving function's assigned Staff Auditor.
  - **Submit to Business (Manager Exclusive)**: Visible only to Audit Manager at `Pending Manager`; routes issue to `Pending Business Manager` (`822500006`).
  - **Respond on Behalf**: Accessible by audit team to provide or edit management responses offline with mandatory justification reason.
  - **Complete and Sign-Off**: One-click direct sign-off held by Director (0 Critical) or VP ($\ge 1$ Critical).
- **Finding Navigator (Left Pane)**:
  - List of issues displaying reference code, procedure badge, criticality chip, and review status badge.
  - Excluded issues sort to bottom with strikethrough styling and `EXCLUDED` badge.
  - Unread business comment alerts and mention indicators.

### 3.2.1 Universal Report Unbundling Invariant
Whenever a **Director** or **VP** calls back an issue, sends an issue backward via "Send To", marks an issue as "Not My Function", or when a new finding is added to a bundled/completed report:
1. The **target finding** enters `Re-evaluation [Recipient Role]` (or `Pending Staff` for function switch).
2. **All sibling findings in the engagement automatically unbundle and revert to the Audit Manager's Queue** with status:
   $$\text{Status} = \textbf{Review Completed Manager } (822500003)$$
3. **Engagement Lifecycle Status** resets to **`Audit Report Inprogress`** (`822500001`).
4. **Audit Manager Notification**: Power Automate dispatches an immediate queue arrival alert to the Audit Manager so the supervisory team can re-evaluate and re-bundle once the routed finding clears review.

### 3.3 Executive Summary Studio (`ExecutiveStudioView.tsx`)
- **Dedicated Functional Specification**: All Executive Summary field definitions, AI generation/regeneration/formatting rules, dual-track IT/FinOps workflow statuses, locking (30-min auto-unlock), auto-save, Pull Summary, Zero-Issue support, and PDF/Word generation requirements are maintained in [EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md).

### 3.4 Header Notification Center (`NotificationDrawer.tsx`)
- **Native Dataverse Persistence**: Backed by `iar_usernotificationses`.
- **Dynamic Header Bell**: Unread counter badge updates in real time via polling hook (`useNotifications.ts`).
- **Filter Tabs**: `All`, `Mentions` (`@mentions`), and `Queue` (queue arrivals).
- **Context Cards**: Visual category icon, sender initials, timestamp (`formatRelativeTime`), headline, engagement badge, and workflow remarks callout.
- **1-Click Deep Navigation**: Clicking a notification marks it read in Dataverse, opens the engagement, focuses the finding workpaper, and smoothly scrolls to the referenced field with a temporary golden glow highlight (`.jnj-field-highlight`).

---

## 4. Detailed Functional Workflows & State Machine

### 4.1 Issue Review State Machine (18 Statuses)

The following state machine governs finding review progression, collaborative editing, re-evaluation, and final clearance:

```mermaid
stateDiagram-v2
    [*] --> PendingStaff : Staff Creates (Submit)
    [*] --> InProgressStaff : Staff Creates (Save Draft)
    [*] --> InProgressTC : TC Creates (Save Draft)
    [*] --> PendingManager : TC Creates (Submit)
    [*] --> InProgressManager : Manager Creates (Save Draft)

    %% Staff Tier
    PendingStaff --> InProgressStaff : Save
    InProgressStaff --> PendingTC : Submit (Gate 1 Passed)
    
    %% TC Tier
    PendingTC --> InProgressTC : Save
    InProgressTC --> PendingManager : Submit
    PendingTC --> ReevaluationStaff : Call Back / Send To Staff
    
    %% Manager Tier
    PendingManager --> InProgressManager : Save
    InProgressManager --> PendingBusinessManager : Submit to Business (Manager Only)
    PendingBusinessManager --> PendingManager : Business Submits Response (Canvas App)
    PendingBusinessManager --> PendingManager : Audit Team Responds On-Behalf
    
    InProgressManager --> ReviewCompletedManager : Submit (Non-last issue)
    InProgressManager --> ReadyForDirectorSubmission : Submit (All active issues completed)
    ReviewCompletedManager --> ReadyForDirectorSubmission : All siblings completed
    ReadyForDirectorSubmission --> PendingDirector : Manager Executes "Send as Report"
    
    %% Director & VP Tier (Report Level)
    PendingDirector --> Completed : Director Signs Off (0 Critical)
    PendingDirector --> PendingVP : Escalated (>= 1 Critical)
    PendingVP --> Completed : VP Signs Off
    
    %% Re-evaluation Lifecycle
    PendingDirector --> ReevaluationManager : Director Recall (Siblings -> Review Completed Mgr)
    PendingVP --> ReevaluationDirector : VP Recall (Siblings -> Review Completed Mgr)
    ReevaluationStaff --> InProgressStaff : Save
    ReevaluationStaff --> PendingTC : Submit
    ReevaluationTC --> InProgressTC : Save
    ReevaluationTC --> PendingManager : Submit
    ReevaluationManager --> InProgressManager : Save
    ReevaluationManager --> ReadyForDirectorSubmission : Submit
    
    %% Exclusion
    PendingStaff --> Excluded : Exclude (with remarks)
    PendingTC --> Excluded : Exclude (with remarks)
    PendingManager --> Excluded : Exclude (with remarks)
    PendingDirector --> Excluded : Exclude (with remarks)
    Excluded --> PendingStaff : Include (Staff)
    Excluded --> PendingTC : Include (TC)
    Excluded --> PendingManager : Include (Manager)
    Excluded --> PendingDirector : Include (Director)
```

### 4.2 Dataverse Choice Definitions (`iar_issuestatus`)

| Option Set Value | Display Name / Choice Label | Tier / Category | Lifecycle State Role |
| :---: | :--- | :--- | :--- |
| `822500000` | **Pending Staff** | Staff (Tier 1) | Waiting in Staff queue |
| `822500001` | **Pending TC** | TC (Tier 2) | Waiting in TC queue |
| `822500002` | **Pending Manager** | Manager (Tier 3) | Waiting in Manager queue (also re-entered post-business response) |
| `822500003` | **Review Completed Manager** | Manager (Tier 3) | Manager review completed on issue (waiting on siblings / unbundled state) |
| `822500004` | **Ready for Director Submission** | Manager (Tier 3) | All active issues completed by Manager; ready to bundle |
| `822500005` | **Pending Director** | Director (Tier 4) | In Director report review queue |
| `822500006` | **Pending Business Manager** | Business Auditee | Formally submitted to Business Contact by Manager |
| `822500007` | **Pending VP** | Vice President (Tier 5) | In VP executive report review queue |
| `822500008` | **Completed** | Finalized | Fully signed off and sealed |
| `822500009` | **Excluded** | Governance | Softly excluded; frozen from all actions except Include |
| `822500010` | **In progress Staff** | Staff (Tier 1) | Active drafting / editing by Staff |
| `822500011` | **In progress TC** | TC (Tier 2) | Active review / editing by TC |
| `822500012` | **In progress Manager** | Manager (Tier 3) | Active supervisory editing by Manager |
| `822500013` | **Re-evaluation Staff** | Staff (Tier 1) | Called back or Sent to Staff for rework |
| `822500014` | **Re-evaluation TC** | TC (Tier 2) | Called back or Sent to TC for rework |
| `822500015` | **Re-evaluation Manager** | Manager (Tier 3) | Called back or Sent to Manager for rework |
| `822500016` | **Re-evaluation Director** | Director (Tier 4) | Called back or Sent to Director for rework |
| `822500017` | **Re-evaluation VP** | Vice President (Tier 5) | Called back or Sent to VP for rework |

### 4.3 Mandatory Stage-Gate Field Validations

| Finding Field | Dataverse Column | Gate 1: Creation & AI | Gate 2: Mgr $\rightarrow$ Business | Gate 3: Mgr $\rightarrow$ Director |
| :--- | :--- | :---: | :---: | :---: |
| **Original Issue** | `iar_originalissue` | **MANDATORY** | **MANDATORY** | **MANDATORY** |
| **Function (Track)** | `iar_function` | **MANDATORY** | **MANDATORY** | **MANDATORY** |
| **Test Procedure** | `iar_TestProcedure` | **MANDATORY** | **MANDATORY** | **MANDATORY** |
| **Issue Title** | `iar_issuetitle` | Generated | **MANDATORY** | **MANDATORY** |
| **Description** | `iar_description` | Generated | **MANDATORY** | **MANDATORY** |
| **Root Cause** | `iar_rootcause` | Generated | **MANDATORY** | **MANDATORY** |
| **Impact** | `iar_impact` | Generated | **MANDATORY** | **MANDATORY** |
| **Recommendations** | `iar_recommendation` | Generated | **MANDATORY** | **MANDATORY** |
| **Primary Business Contact** | `iar_PrimaryBusinessOwner` | Optional | **MANDATORY** | **MANDATORY** |
| **Agreed Remediation Date** | `iar_agreedremediationdate` | Optional | **MANDATORY** | **MANDATORY** |
| **Criticality** | `iar_Criticality` | Optional | Optional | **MANDATORY** |
| **Business Management Response** | `iar_businessmanagementresponse` | Optional | N/A (Awaited) | **MANDATORY** |

### 4.4 Business Management Response & Dual Provisioning Architecture
1. **Direct Canvas App Submissions (Auditee)**:
   - Primary Business Owner accesses assigned findings in companion Canvas App.
   - Enters Management Response narrative and agreed remediation date.
   - Automated flow `FLW-IAR-IngestBusinessResponse` patches Dataverse `iar_issueses`, sets `iar_businessresponsestatus: 3 (Completed)`, `iar_businessresponseby: 1 (Business Owner)`, records immutable version in `iar_issuelogses` (subtype 10), and routes finding back to `Pending Manager` (`822500002`).
2. **On-Behalf Response Entry (Audit Team)**:
   - Any audit team member holding edit permissions can author or update the response on behalf of business.
   - Requires **Mandatory Justification Reason** (`iar_onbehalfreason`), sets `iar_businessresponseby: 2 (Audit Team)`, persists version snapshot to `iar_issuelogses`, and automatically transitions finding back to `Pending Manager`.

---

## 5. Non-Functional, GxP Compliance & Security

1. **GxP / SOX Compliance Audit Logging**:
   - Every status transition, AI adoption, field modification, business response, and sign-off generates an immutable entry in `iar_issuelogses`.
2. **Soft Record Locking (Inactivity Auto-Unlock)**:
   - System automatically acquires soft lock when editing starts (`iar_lockstatus = true`, `iar_LockedBy`).
   - Automatically releases upon Submit, Cancel, navigation away, or after 1 hour of user inactivity.
3. **Accessibility & Responsive Standards**:
   - Adheres strictly to J&J Corporate Brand Guidelines (`#000099`, `#eb1700`, `"jj-circular"`).
   - Minimum WCAG 2.1 AA compliance across all viewports.
