# Johnson & Johnson IAR (Intelligent Audit Reporting)
## System Requirements & Architecture Specification

---

## 1. Executive Overview & Purpose

**IAR (Intelligent Audit Reporting)** is an enterprise audit lifecycle application tailored for internal auditors, lead coordinators, audit managers, directors, executive vice presidents, and business stakeholders. The platform unifies audit execution, evidence management, AI-assisted finding synthesis, review workflows, and executive reporting into a cohesive experience.

---

## 2. Technology Stack & Enterprise Architecture

```mermaid
graph TD
    classDef ui fill:#0284c7,stroke:#0369a1,stroke-width:2px,color:#fff;
    classDef power fill:#7c3aed,stroke:#6d28d9,stroke-width:2px,color:#fff;
    classDef data fill:#059669,stroke:#047857,stroke-width:2px,color:#fff;
    classDef storage fill:#d97706,stroke:#b45309,stroke-width:2px,color:#fff;

    EXT["Upstream Systems<br/>(Audit Planning, ERP, HR/Directory)"]:::storage
    UI["Power Apps Code App<br/>(Auditor & Leadership Studio - React/TS)"]:::ui
    PA_HTTP["Power Automate (HTTP Flow)<br/>Instant On-Demand Button Triggers"]:::power
    PA_SCHED["Power Automate (Scheduled 1-Hour Flows)<br/>Ingests Master Tables & Periodic Sync"]:::power
    DV["Microsoft Dataverse<br/>Core Relational System of Record"]:::data
    SP_DOC["SharePoint Document Library<br/>Workpapers & Final PDF Reports"]:::storage
    SP_LIST["SharePoint List (Issues Master Sync)<br/>Operational Bridge for Business Auditees"]:::storage
    CANVAS["Power Apps Canvas App<br/>(Business Auditee Portal - M365 Standard)"]:::ui
    ADLS["Azure Data Lake Storage (ADLS)<br/>Large Data Extracts & Forensic Logs"]:::storage

    EXT -->|Poll New / Modified Records Every 1 Hour| PA_SCHED
    PA_SCHED -->|Upsert Assessments, Engagements,<br/>Procedures, Roles, Taxonomies| DV
    UI <-->|Read Master Data / Full CRUD on Issues & Reports| DV
    UI -->|Button Action / Trigger Request| PA_HTTP
    PA_HTTP -->|Processing / External API / AI| UI
    UI <-->|File Upload / Retrieval| SP_DOC
    UI <-->|Sync Issues & Ingest Comments| SP_LIST
    CANVAS <-->|Read Issues, Add Comments & Submit CAP| SP_LIST
    UI <-->|Telemetry / Big Data Query| ADLS
```

### 2.1 Core Platform Components
1. **Frontend**: **Power Apps Code App**
   - High-fidelity custom frontend built with modern React / TypeScript and enterprise component standards.
   - Dedicated workspace for Internal Audit team (Staff, TC, Manager, Director, VP).
2. **Primary Storage**: **Microsoft Dataverse**
   - System of record for upstream synchronized master data and application-managed governance entities.
3. **Integration & Automation Engine**: **Power Automate**
   - **HTTP-Triggered Flows**: Invoked via HTTP connector directly from action buttons inside the Code App.
   - **Schedule-Based Flows**: Periodic batch jobs including an hourly scheduled flow checking for new or modified master records and updating Dataverse.
4. **Business Auditee Portal & Bridge**:
   - **SharePoint Dual-List Architecture**: `IAR_Issues_List` (mirror of active findings & in-between business comments) and `IAR_BusinessOwnerResponses_List` (formal CAP response submissions).
   - **Power Apps Canvas App**: Dedicated lightweight portal for business owners and auditees built with standard M365 licensing.
5. **File & Data Lake Storage**:
   - **SharePoint Document Library**: Document repository for workpaper attachments and signed report packages (PDF Format).
   - **Azure Data Lake Storage (ADLS)**: High-scale audit datasets, telemetry, and forensic log streams.

### 2.2 Data Ingestion & Application Ownership Boundaries
The data architecture establishes a clean separation of concerns between upstream master records and application-managed audit governance:

| Architectural Tier | Dataverse Entities | Ownership & Ingestion Mechanism | Application Behavior |
| :--- | :--- | :--- | :--- |
| **One-Time Deployment Seed Data** | `iar_tmroleses` (`iar_tmroles`) | **One-Time Post-Deployment Power Automate Flow**<br/>Runs once post-deployment; reads 10 core audit roles from **TeamMate**; seeds TM IDs (`1`-`10`), Role IDs (`TM-2`-`TM-12`), and custom **`LogicKey`** values (`ITS`, `FIS`, `ITT`, `FIT`, `ITM`, `FIM`, `ITD`, `FID`, `ITV`, `FVP`). | **Immutable Role & Governance Catalog**<br/>Matched dynamically against `iar_securityassignmentses.iar_tmroleid` to determine user permissions, action button visibility, and approval rights. |
| **Upstream Master Reference Data** | `iar_assessments`<br/>`iar_engagements` (`iar_engagementses`)<br/>`iar_procedures` (`iar_procedureses`)<br/>`iar_securityassignments` (`iar_securityassignmentses`)<br/>`iar_taxonomiesmasters`<br/>`iar_taxonomies` (`iar_taxonomieses`) | **Scheduled Power Automate Flow (Hourly)**<br/>Runs every 1 hour; checks for new or modified records from **TeamMate**; upserts into Dataverse. | **Read-Only / Lookup Data in UI**<br/>The application consumes these as reference catalogs (portfolio selectors, engagement cards in the queue, test procedure dropdowns, assigned team roles, taxonomy categorization). |
| **Application-Managed Operational & Governance Data** | `iar_administratorses` (Admin directory)<br/>`iar_issueses` (Findings system of record, including the single active official Business Management Response, target date, and response attribution)<br/>`iar_issuebusinessownerses` (Secondary business owners)<br/>`iar_issuelogs` / `iar_issuelogses` (Workflow transitions, field edits, and immutable Business Response version audit trails)<br/>`iar_issuecomments` / `iar_issuecommentses` (Field-level comments across 31 finding fields)<br/>`iar_usernotificationses` (Enterprise notification center, queue arrival alerts, `@mention` comments, milestones, and responses)<br/>`iar_auditreportlogs`<br/>`iar_aiissuegeneratedlogses` (AI generation requests & status lifecycle: Pending $\rightarrow$ Success/Failed $\rightarrow$ Issue Created/Cancelled)<br/>`iar_aigeneratedfieldlogses` (Parsed generated fields: Title, Description, Root Cause, Impact, Recommendation, Non-Compliance JSON, remarks)<br/>`iar_aigeneratedfieldeditlogses` (Auditor edits to generated fields)<br/>`iar_aiformattingcontextses` (Prompt templates)<br/>`iar_aiformattedlogses` (Input-level reformatting logs)<br/>`iar_aisummaryreportgenerations`<br/>`iar_executivesummaryreports`<br/>`iar_summaryreportlogs`<br/>`iar_summaryreportcomments`<br/>`iar_businesscomments` (On Hold pending finalized business requirements) | **IAR Power Apps Code App (Direct UI & HTTP Flows)**<br/>Fully authored, edited, transitioned, and signed off within the application lifecycle. | **Full Interactive CRUD & State Machine**<br/>Staff drafting, TC/Manager reviews, AI synthesis and merges, field discussions, auditee business responses, and Director/VP executive approvals. |

### 2.3 Business Auditee Dual-Surface Architecture & Licensing Optimization
To eliminate the requirement for expensive Microsoft Dataverse Premium licenses across broad business stakeholder communities:
1. **Auditor Workspace (IAR Code App)**: Powered by React/TypeScript and Dataverse Web API. Utilized exclusively by certified audit team members.
2. **Business Contact Workspace (Canvas App)**: Powered by standard Microsoft 365 SharePoint licensing. Business owners access their assigned findings via this separate Canvas App.
3. **Synchronization Bridge (SharePoint Lists)**:
   - When issues are authored or edited in the Code App, finding records are synchronized to a designated SharePoint List (`IAR_Issues_List`).
   - Business contacts are mapped at the **individual Issue Level** (not via TeamMate engagement assignments).
   - Business contacts and the audit team can engage in **two-way conversational dialogue** at any time (synced to Dataverse `iar_businesscomments`).
   - The formal **Management Response & Corrective Action Plan (CAP)** is requested when the issue is formally advanced to `Pending Business Manager` (`822500006`) by the **Audit Manager** via `IAR_BusinessOwnerResponses_List`. Alternatively, the audit team can author or edit the response on behalf of business in the Code App with a mandatory regulatory justification reason (`iar_onbehalfreason`).
   - Formal responses sync directly to the primary finding row in `iar_issueses`, while an immutable historical iteration snapshot is archived in `iar_issuelogses` (`iar_logsubtype: 10`).

---

## 3. Audit Lifecycle Phases & Module Scope

The audit lifecycle encompasses six distinct modules:

| Module / Phase | Role in Audit Lifecycle | Current Project Scope Status |
| :--- | :--- | :--- |
| **1. Pre-Planning** | Annual audit planning, portfolio assessment, risk universe analysis, resource readiness. | **Navigation Only** (Active tab & placeholder state) |
| **2. Planning** | Scoping, initial notification letter, stakeholder alignment, engagement budgeting. | **Navigation Only** (Active tab & placeholder state) |
| **3. Fieldwork** | Test procedure execution, sample testing, audit evidence documentation. | **Navigation Only** (Active tab & placeholder state) |
| **4. Reporting** | **Issue synthesis, AI generation/regeneration, multi-level review approvals, executive reporting ([EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md)), business responses, notification engine, and final sign-off.** | **IN FULL SCOPE** (Primary focus of current development) |
| **5. Wrap-up** | Remediation tracking, workpaper archival, final close-out letters, audit committee submission. | **Navigation Only** (Active tab & placeholder state) |
| **6. Dashboards** | Executive KPI metrics, open issue heatmaps, aging analysis, cross-engagement trends. | **Navigation Only** (Active tab & placeholder state) |

> [!IMPORTANT]
> **Current Project Boundary**: All six modules remain visible and switchable in the global navigation bar. The development focus for this phase is dedicated exclusively to the **Reporting Module**, delivering all its functional workflows, review tiers, and data integrations.

---

## 4. Key Governance Roles & Workflow Progression in Reporting

The reporting workflow enforces a multi-tier governance model across 5 audit roles (IT and FinOps tracks), auditee business contacts, and an automated notification engine:

0. **Global Audit Administrator**: Maintained in dedicated Dataverse table `iar_administratorses` (with `systemusers` lookup). Unrestricted cross-engagement portfolio visibility and monitoring.
   - *Read-Only Oversight Rule*: When viewing engagements where the administrator is NOT staffed in `iar_securityassignmentses`, the system operates strictly in **Read-Only Oversight Mode** to protect Segregation of Duties (SoD). The admin cannot advance review stages, edit workpapers, or sign off directly.
   - *Action via Impersonation*: To legitimately take action on behalf of an assigned auditor, the administrator uses **"Impersonate User"**, ensuring all workflow steps and remarks are formally logged under that auditor's role.

1. **Staff Auditor (Tier 1)**: Authors findings, triggers AI synthesis, documents test evidence, and drafts initial observations.
   - *Dual Actions*: Clicking **Save** sets status to **`In progress Staff`** (`822500010`); clicking **Submit** advances finding to **`Pending TC`** (`822500001`).
   - *Call Back*: Recalls issue from higher tier to **`Re-evaluation Staff`** (`822500013`).

2. **Team Coordinator (TC - Tier 2)**: Conducts technical and evidence sufficiency review.
   - *Dual Actions*: Clicking **Save** sets status to **`In progress TC`** (`822500011`); clicking **Submit** advances finding to **`Pending Manager`** (`822500002`).
   - *Cross-Function Peer Collaboration*: Same-tier peer (e.g. FinOps TC viewing IT TC issue) can edit and save (`In progress TC`), but Submit is reserved exclusively for the home function owner.
   - *Call Back*: Recalls issue from Manager to **`Re-evaluation TC`** (`822500014`).

3. **Audit Manager (Tier 3)**: Supervisory review, business submission, on-behalf editing, and report batch assembly.
   - *Dual Actions*: Clicking **Save** sets status to **`In progress Manager`** (`822500012`).
   - *Submit to Business (Manager Exclusive)*: Sole authority to formally route findings to auditees (`Pending Business Manager` `822500006`).
   - *Submit Action*: Evaluates sibling active issues: non-last issue enters **`Review Completed Manager`** (`822500003`); last issue transitions batch to **`Ready for Director Submission`** (`822500004`).
   - *Send as Report*: Bundles all active findings into the official Audit Report and routes to Director (`Pending Director` `822500005`).

4. **Business Contact (Auditee)**: Interacts via the companion **Power Apps Canvas App** (SharePoint-backed). Submits formal management response narrative and agreed remediation date, returning finding automatically to **`Pending Manager`** (`822500002`).

5. **Audit Director (Tier 4)**: Report-level executive clearance.
   - *0 Critical Issues*: Holds the dedicated **"Complete and Sign-Off"** button, finalizing the Audit Report (`Audit Report Completed` `822500004` or `Executive Report Inprogress` `822500002`).
   - *$\ge 1$ Critical Issue*: Routes full report to Vice President (**`Pending VP`** `822500007`).
   - *Universal Report Unbundling*: If Director calls back or sends an issue backward, the target issue enters `Re-evaluation [Role]`, and **all sibling findings unbundle back to `Review Completed Manager` (`822500003`)**, resetting engagement status to `Audit Report Inprogress` (`822500001`).

6. **Vice President (VP - Tier 5)**: Executive leadership sign-off.
   - Mandatory final sign-off authority for any audit containing $\ge 1$ Critical issue (`Pending VP` $\rightarrow$ `Completed`).
   - Recall/Send-To triggers Universal Report Unbundling back to Manager.

### 4.1 Creator-Driven Initial Queue Assignment
- Initial Review Tier = Creator's Hierarchy Tier (Staff $\rightarrow$ Staff queue; TC $\rightarrow$ TC queue; Manager $\rightarrow$ Manager queue).
- Initial Functional Track = Selected Function (`IT` or `FinOps`).

### 4.2 Universal Report Unbundling Invariant
Whenever a Director/VP calls back or sends an issue backward, or a new finding is added to a bundled/completed report:
- The target finding enters `Re-evaluation [Role]` (or `Pending Staff` if Mark Not My Function).
- Sibling active findings revert to **`Review Completed Manager`** (`822500003`).
- Engagement lifecycle status resets to **`Audit Report Inprogress`** (`822500001`).
- Audit Manager receives an automated queue arrival notification to re-evaluate and re-bundle.

### 4.3 Zero-Issue Reporting Bypass
- For audits concluding fieldwork with zero negative findings, the Audit Report Studio is **entirely bypassed**.
- Audit Queue displays primary action: **"Work on Executive Summary"**.
- Lifecycle advances directly: `Not Started` $\rightarrow$ `Executive Report Inprogress` $\rightarrow$ `Completed`.
- Executive Summary strictly follows standard review tier clearance (`Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `Director` $\rightarrow$ `VP` $\rightarrow$ `Completed`).

### 4.4 Progressive Stage-Gate Field Validations
- **Gate 1 (Creation & AI)**: Test Procedure (`iar_TestProcedure`), Function (`iar_function`), Original Issue (`iar_originalissue`).
- **Gate 2 (Manager $\rightarrow$ Business)**: Primary Business Contact (`iar_PrimaryBusinessOwner`), Agreed Remediation Date (`iar_agreedremediationdate`), Issue Title, Description, Root Cause, Impact, Recommendations.
- **Gate 3 (Manager $\rightarrow$ Director)**: All Gate 1 & 2 fields + Criticality (`iar_Criticality`) + Business Management Response (`iar_businessmanagementresponse`).

### 4.5 Automated Notification Center (`iar_usernotificationses`)
- Native Dataverse table backing an in-app header notification drawer with unread counter badge.
- Automatically dispatches alerts on: Queue Transitions, Comment `@mentions`, Report Milestones, and Management Responses.
- Supports 1-click deep navigation directly to the target finding workpaper with visual golden glow field highlight.

---

## 5. Architectural Alignment & Next Steps

With the architecture baseline aligned, the full suite of reporting specifications reflects this synchronized reality:
- **Workpaper Structure**: Finding attributes (Header, Test Procedure, Root Cause, Impact, Recommendation, Mitigating Controls, Compliance Standards, Business Management Response).
- **AI Synthesis Lifecycle**: Generation, iterative refinement, side-by-side candidate comparison, and field-level hybrid adoption.
- **Workflow State Machine**: 18 issue statuses (`822500000`–`822500017`) and 5 engagement report statuses (`822500000`–`822500004`).
- **Executive Summary Requirements (Living Specification)**: Detailed field specifications, dual-track workflows, AI synthesis, locking/auto-save, and export requirements maintained in [EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md).
- **Notification Engine**: Real-time polling, drawer filters (`All`, `Unread`, `Mentions`), deep-linking context, and Dataverse persistence.
- **Power Automate & Storage Connectors**: HTTP endpoint contracts, Dataverse schema mapping, SharePoint attachment APIs, ADLS endpoints, and the SharePoint List bridge.
