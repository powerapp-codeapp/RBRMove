# Updated Workflow & State Machine Requirements Specification

> **Document Status**: Draft / In Progress (Capturing Requirements)  
> **Last Updated**: November 29, 2026  
> **Scope**: Reporting Module — Status Flow, State Machine, Actions Matrix, Queue Transitions, and Governance Rules

---

## 1. Audit Team Roles & Structure

The enterprise audit hierarchy is organized across **5 Audit Team Roles**, segmented by function tracks (**IT** and **FinOps**), plus **Business Team Contacts**:

| Role Level | Hierarchy Tier | Tracks | Scope of Operation |
| :--- | :--- | :--- | :--- |
| **Staff Auditor** | Tier 1 | IT / FinOps | Issue-level drafting, testing documentation, initial synthesis |
| **Team Coordinator (TC)** | Tier 2 | IT / FinOps | Issue-level technical review & preliminary quality clearance |
| **Audit Manager** | Tier 3 | IT / FinOps | Issue-level supervisory review, Business submission & response review, report assembly |
| **Audit Director** | Tier 4 | IT / FinOps | Report-level executive clearance, VP escalation gate, official sign-off (0 Critical) |
| **Vice President (VP)** | Tier 5 | IT / FinOps | Final executive report review & sign-off (mandatory if $\ge 1$ Critical issue) |
| **Business Contact** | Auditee | Cross-Functional | Formal management response narrative, CAP commitments & agreed target date |

---

## 2. Core Review Flow & Lifecycle Progression

### 2.1 The Standard Issue-to-Report Flow
```
[Staff Auditor] 
      │ (Submit)
      ▼
[Team Coordinator (TC)] 
      │ (Submit)
      ▼
[Audit Manager] 
      │ (Submit to Business)
      ▼
[Business Team Contact] 
      │ (Management Response Submitted)
      ▼
[Audit Manager] ◄─── Reviews Response by Issue
      │ (All active issues completed -> "Submit as Report")
      ▼
[Audit Director] (Report-Level Queue)
      │
      ├─────────────────────────────────────────────┐
      │ (0 Critical issues)                         │ (≥ 1 Critical issue)
      ▼                                             ▼
[Director Complete & Sign-Off]               [Submit to VP]
                                                    │
                                                    ▼
                                            [VP Complete & Sign-Off]
```

### 2.2 Creator-Driven Starting Point & Cross-Function Creation
- Audit team members at **any tier** and of **any function** can author and create an issue.
- **Universal Principle for Initial Queue Assignment**:
  $$\text{Initial Review Tier} = \text{Creator's Hierarchy Tier}$$
  $$\text{Initial Track \& Owner} = \text{Selected Function of the Finding (IT or FinOps)}$$
- **Queue Routing Rules & Concrete Examples**:
  - **IT Staff creates a FinOps issue**:
    - Starts in **FinOps Staff Queue** (`Pending Staff`, FinOps track), assigned to the FinOps Staff Auditor on the engagement.
  - **IT Manager creates a FinOps issue**:
    - Starts in **FinOps Manager Queue** (`Pending Manager`, FinOps track), assigned to the FinOps Audit Manager (bypassing FinOps Staff and TC).
  - **FinOps TC creates an IT issue**:
    - Starts in **IT TC Queue** (`Pending TC`, IT track), assigned to the IT Team Coordinator (bypassing IT Staff).
  - **Audit Director creates an issue (IT or FinOps)**:
    - Starts in that function's **Director Queue** (or Manager Queue as configured for operational completion).
- **Core Benefit**: Ensures that regardless of who authors the initial observation, the finding immediately enters the correct functional track at the appropriate governance tier without requiring unnecessary handoffs across preceding junior tiers.

---

## 3. Save vs. Submit (Pending vs. In-Progress States)

To decouple work-in-progress editing from formal queue advancement:
1. **Pending [Role] State**: The issue has arrived in this persona's queue awaiting action.
2. **In-Progress [Role] State (Triggered by Save)**:
   - When the assigned auditor opens and edits/saves drafts, the finding moves to **In-Progress [Current Queue]**.
   - Signals to the team that active work/editing is underway by this persona.
3. **Submit Action (Dedicated Button)**:
   - A distinct, explicit action that validates mandatory fields for that stage and formally advances the finding to the **next level queue** (e.g., `In-Progress Staff` $\rightarrow$ `Pending TC`).

---

## 4. Call Back & Send-To Dynamics

### 4.1 Issue-Level vs. Report-Level Actions
- **Call Back**: Pull/recall mechanism that brings an item into the queue of the persona who is executing the call back.
  - Staff, TC, and Manager operate at the **Issue Level**.
  - Director and VP operate at the **Report Level** (batch clearance of all engagement findings).
  - **Unbundling Rule on Director/VP Call Back**:
    - When a Director or VP calls back an issue from the Report Queue:
      1. The **specific called-back issue** moves to the queue of the persona who called it back.
      2. All **other sibling issues** in the engagement report revert to the **Audit Manager's Queue** (unbundling the report batch so the Manager can re-review and re-bundle).

### 4.2 "Send To" Routing Governance & Restrictions Matrix

Unlike standard sequential submission, **"Send To"** allows flexible routing to peers or across hierarchy tiers with specific governance rules:

#### A. Forward "Send To" Rules (Restricted to Sub-Report Tiers)
- **Allowed Scope**: Forward "Send To" is permitted **exclusively between Staff Auditor, Team Coordinator (TC), and Audit Manager**.
  - **Staff** $\rightarrow$ can send forward to **TC** or **Manager**.
  - **TC** $\rightarrow$ can send forward to **Manager** (or peer TC).
  - **Manager** $\rightarrow$ can send back to **TC** or **Staff** (or peer Manager).
- **Forward Restriction Beyond Manager**:
  - Individual issues **CANNOT be forward "Sent To" the Director or VP**.
  - **Reason**: At the Director and VP tiers, findings are strictly bundled and reviewed as a unified **Audit Report**. Advancement to the Director requires the formal **"Submit as Report"** batch action by the Manager.

#### B. Backward "Send To" Rules (Permitted for ALL Personas)
- **Full Backward Flexibility**: Any persona (Staff, TC, Manager, Director, VP) can send an issue backwards to any preceding persona's queue:
  - **VP** $\rightarrow$ can Send To: Director, Manager, TC, or Staff.
  - **Director** $\rightarrow$ can Send To: Manager, TC, or Staff.
  - **Manager** $\rightarrow$ can Send To: TC or Staff.
  - **TC** $\rightarrow$ can Send To: Staff.

#### C. Report Unbundling on Backward "Send To" from Director or VP
When a **Director** or **VP** uses "Send To" on a specific issue in a bundled report:
1. The **selected target issue** transitions immediately to the designated recipient's queue (e.g., if Director sends Issue #2 to TC, Issue #2 enters **Pending TC**).
2. **All other sibling issues** in the report automatically transition back to the **Audit Manager's Queue** (`Pending Manager`).
3. **Outcome**: The entire report batch is unbundled; once the routed issue is addressed, the Manager must re-evaluate and re-execute **"Submit as Report"** to Director.

| Persona | Permitted Forward "Send To" Targets | Permitted Backward "Send To" Targets | Unbundling Effect on Sibling Issues? |
| :--- | :--- | :--- | :--- |
| **Staff Auditor** | Peer Staff, TC, Manager | N/A | None (Issue-level) |
| **Team Coordinator (TC)** | Peer TC, Manager | Staff | None (Issue-level) |
| **Audit Manager** | Peer Manager | TC, Staff | None (Issue-level prior to bundling) |
| **Audit Director** | *(Restricted — cannot send forward to VP)* | Manager, TC, Staff | **YES**: Sibling issues revert to Manager Queue |
| **Vice President (VP)** | *(Highest tier)* | Director, Manager, TC, Staff | **YES**: Sibling issues revert to Manager Queue |

---

## 5. Exclude & Include Issue Governance

### 5.1 Exclude Issue Action
- **Status Change**: Transitions the finding to **`Excluded`** (`iar_issuestatus: 822500009`).
- **Complete Operation Freeze**:
  - Once excluded, **NOBODY can perform any action or edit** on the issue (read-only workpaper, fields disabled, comments read-only, submit/send-to/callback/call-function actions hidden).
  - The **ONLY permitted action** is **"Include Issue"**.
- **Audit Reporting & Numbering**: Excluded issues are treated as soft-deleted / de-scoped. They move to the bottom of the audit list, do not block Manager report submission, and are omitted from official published audit reports.

### 5.2 Include Issue Action
- **Restoration Target Queue**:
  - When an excluded issue is re-included, it **directly enters the queue of the persona who performed the Include action**:
    - **Staff Auditor includes**: Transitions to **`Pending Staff`** (assigned to that Staff Auditor).
    - **TC includes**: Transitions to **`Pending TC`** (assigned to that TC).
    - **Manager includes**: Transitions to **`Pending Manager`** (assigned to that Manager).
    - **Director includes**: Transitions to **`Pending Director`** (assigned to that Director).
- **Sequential Re-numbering**: The restored finding is re-inserted into the active findings sequence with the next available active report reference number (`highest active ref + 1`).

---

## 6. "Mark Not My Function" & Cross-Track Handover

### 6.1 Function Track Switching (`IT` $\leftrightarrow$ `FinOps`)
- **Action Purpose**: Enables an auditor who identifies that a finding belongs to the other audit discipline to re-assign the functional track.
- **Track Switch**:
  - `IT` (`822500000`) $\longrightarrow$ `FinOps` (`822500001`)
  - `FinOps` (`822500001`) $\longrightarrow$ `IT` (`822500000`)
- **Queue Reset (Origin at Pending Staff)**:
  - Whenever an issue is marked as "Not My Function", its review progression is **fully reset to the start of the receiving function's queue**:
  - Finding status transitions to **`Pending Staff`**.
  - Current owner is dynamically assigned to the **Staff Auditor** of the receiving function on the engagement.

### 6.2 Report-Level Unbundling on "Mark Not My Function" from Director or VP
If an issue is marked "Not My Function" while the engagement is at the **Audit Director** or **VP** level:
1. **The Toggled Issue**:
   - Switches function (`IT` $\leftrightarrow$ `FinOps`).
   - Resets to **`Pending Staff`** under the receiving function's assigned Staff Auditor.
2. **All Other Sibling Issues in the Report**:
   - **Revert to the Audit Manager's Queue** (`Pending Manager`).
   - The engagement report batch is dissolved so the Manager can await completion of the transferred finding and assemble the updated combined report.

---

## 7. Cross-Function Collaboration & Permissions Engine

Audit engagements often involve interdisciplinary collaboration between **IT** and **FinOps** auditors. The application enforces a strict separation between **Collaborative Editing (Save)** and **Formal Stage Advancement (Submit)** across functional boundaries.

### 7.1 Cross-Function Collaborative Editing (Edit & Save)
- **Same-Tier Collaborative Access**:
  - An auditor from one function can edit a finding assigned to the opposite function **at their equivalent tier**:
  - **Example**: If an issue is in the **IT TC Queue** (`Pending IT TC`), a **FinOps TC** can open the workpaper, modify fields, and click **Save**.
- **Submission Gate Reservation (Home-Function Owner Exclusivity)**:
  - The cross-functional peer **CANNOT submit** the finding forward.
  - The dedicated **"Submit"** action is **strictly reserved for the home function auditor** (e.g., only the IT TC can submit the IT issue forward to Manager).
  - The finding remains in the home function queue (e.g., `IT TC Queue`) waiting for formal clearance.

### 7.2 Cross-Tier Interaction & Prerequisite Call Back
- **Direct Higher-Tier Edit Restriction**:
  - A peer cannot directly edit an issue that is currently sitting in a higher tier of the opposite function.
  - **Example**: A **FinOps TC** cannot directly edit an issue currently in the **IT Manager Queue** (`Pending IT Manager`).
- **Prerequisite Call Back Mechanism**:
  - To interact with a higher-tier issue of the opposite function, the peer must first **Call Back** the finding.
  - **Result of Call Back**: The finding drops to the home function's corresponding tier (e.g., calling back from IT Manager brings it to **IT TC Queue**).
  - **Subsequent Action**: Once recalled to the TC tier, the FinOps TC can edit and save the finding. As always, formal forward submission to Manager remains reserved for the IT TC.

### 7.3 Summary Matrix: Cross-Function Permissions

| Current Issue Queue | Logged-in Auditor Persona | Can View? | Can Call Back? | Can Edit & Save? | Can Submit Forward? | Resulting Queue after Save |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **IT Staff Queue** | **FinOps Staff** | Yes | N/A | **Yes** | **No** (IT Staff must submit) | Remains in IT Staff Queue |
| **IT TC Queue** | **FinOps TC** | Yes | Yes (from upper) | **Yes** | **No** (IT TC must submit) | Remains in IT TC Queue |
| **IT Manager Queue** | **FinOps TC** | Yes | **Yes** (to IT TC) | **No** (Must Call Back first) | **No** | N/A |
| **IT Manager Queue** | **FinOps Manager** | Yes | Yes (from upper) | **Yes** | **No** (IT Manager must submit) | Remains in IT Manager Queue |
| **Pending Business** | **IT / FinOps Manager** | Yes | Yes (to Manager) | **Yes** (On-Behalf Response) | **Yes** (Returns to Mgr) | Returns to Pending Manager |
| **Director Report Queue** | **FinOps Manager** | Yes | **Yes** (Unbundles to Mgr) | **No** (Must Call Back first) | **No** | N/A |

---

## 8. Business Response & Management Consultation Lifecycle

### 8.1 On-Behalf Response Authorship & Editing Governance
- **Universal On-Behalf Provisioning**:
  - A Business Management Response can be entered on behalf by **ANY audit persona** (Staff Auditor, TC, Manager, Director, VP) who holds edit permissions on that finding (subject to the same tier and cross-function edit rules).
  - Designed for cases where the audit team agrees on remediations and CAP commitments offline (via meetings, email, or working sessions) with the business contact.
- **Bi-Directional Editing of Responses**:
  - **Editing On-Behalf Responses**: An on-behalf response previously recorded by an auditor can be edited/updated at any time prior to report completion by authorized team members.
  - **Editing Direct Business Responses**: An actual response submitted directly by the Business Owner (via Canvas App) **can also be edited on behalf by the audit team** in the Code App if corrections, clarifications, or formatting improvements were agreed upon offline with the auditee.
- **Mandatory Fields by Response Mode**:
  - **Mode 1 — On-Behalf Response (Audit Team in Code App)**:
    1. **Business Management Response** (`iar_businessmanagementresponse`): **Strictly Mandatory**.
    2. **Reason for Adding / Updating On-Behalf** (`iar_businessmanagementreason`): **Strictly Mandatory** (regulatory justification explaining why the auditor is authoring or altering the response).
    3. **Attachment** (`iar_businessmanagementattachment`): Optional (proof of email/offline discussion).
    4. **Agreed Remediation Date** (`iar_agreedremediationdate`): Optional / Recommended.
  - **Mode 2 — Direct Business Response (Business Owner in Canvas App)**:
    1. **Business Management Response**: **Strictly Mandatory**.
    2. **Reason for On-Behalf**: **Not Applicable / Not Required** (the auditee is speaking for themselves).
    3. **Agreed Remediation Target Date**: **Strictly Mandatory**.
- **Queue Stability on On-Behalf Response**:
  - When an auditor enters or edits an on-behalf response, the finding **REMAINS IN THAT AUDITOR'S CURRENT QUEUE**:
    - **Staff enters/edits on-behalf**: Issue stays in **Staff Queue** (Staff can review, polish, and submit to TC).
    - **TC enters/edits on-behalf**: Issue stays in **TC Queue** (TC can review and submit to Manager).
    - **Manager enters/edits on-behalf**: Issue stays in **Manager Queue**.
  - Entering an on-behalf response does **not** prematurely skip junior review tiers.

### 8.2 Formal "Send to Business" Action (Manager Exclusive)
- **Sole Governance Owner**: The **Audit Manager ALONE** holds the authority to formally trigger **"Send to Business"**.
  - Junior roles (Staff, TC) cannot route findings to external auditees directly.
  - Senior roles (Director, VP) do not route individual issues to business; they receive the bundled report after management consultation is concluded.
- **Direct Business Submission Loop**:
  - When the Manager triggers "Send to Business", the finding enters **`Pending Business`** (`iar_issuestatus: 822500006`) with `iar_businessresponsestatus: 2` (`Pending with Business`).
  - When the Business Owner submits their formal response (via Canvas App / SharePoint), the finding **automatically routes back to the Audit Manager's Queue** (`Pending Manager`, `iar_businessresponsestatus: 3 Completed`) for supervisory adequacy evaluation.

### 8.3 Manager-to-Director Gate: Mandatory Business Response Rule
- **Hard Validation Gate**: The **Business Management Response** (`iar_businessmanagementresponse`) **MUST be mandatorily populated on every active finding** before the Audit Manager can execute **"Submit as Report"** to the Audit Director.
- **Optional vs. Mandatory "Send to Business" Decision Tree**:
  1. **Case A (Response Already Populated via On-Behalf)**:
     - If the Business Response was already entered on behalf (by Staff, TC, or Manager), the Manager sees that the response gate is satisfied.
     - **"Send to Business" becomes OPTIONAL**: The Manager may optionally choose to send it to Business for formal confirmation, or proceed directly with bundling and submitting as report to the Director.
  2. **Case B (Response Empty / Not Started)**:
     - If no business response exists, the finding **CANNOT advance to the Director**.
     - It is **STRICTLY MANDATORY** for the Manager to execute **"Send to Business"**, await the business response, review it upon return, and only then proceed with report submission.

```
                  ┌──────────────────────────────────────────────┐
                  │ Finding arrives in Audit Manager Queue       │
                  └──────────────────────┬───────────────────────┘
                                         │
                         Is Business Response Populated?
                         (Direct or via On-Behalf earlier)
                                         │
                    ┌────────────────────┴────────────────────┐
                   YES                                       NO
                    │                                         │
       ┌────────────┴────────────┐                            │
       │ "Send to Business" is   │                            ▼
       │ OPTIONAL for Manager    │                 ┌───────────────────────┐
       └────────────┬────────────┘                 │ "Send to Business" is │
                    │                              │ STRICTLY MANDATORY    │
     ┌──────────────┴──────────────┐               └───────────┬───────────┘
     │                             │                           │
Proceed directly to       Optionally trigger                   ▼
"Submit as Report"        "Send to Business"       Enters "Pending Business"
to Audit Director         for auditee sign-off                 │
                                                               ▼
                                                   Business Owner Submits
                                                               │
                                                               ▼
                                                   Returns to Manager Queue
                                                   (Response now populated)
                                                               │
                                                               ▼
                                                   Proceed to "Submit as Report"
```

---

## 9. Role, Action, and Target Status Master Matrix

Based on the official workflow transition specification, the following master table governs all primary actor actions and resulting status transitions:

| Actor Role | Action Performed | Resulting Status | Scope & Governance Notes |
| :--- | :--- | :--- | :--- |
| **Staff Auditor** | **Save** | `In progress Staff` | Saves draft changes; keeps finding in Staff queue with active progress indicator. |
| **Staff Auditor** | **Submit** | `Pending TC` | Validates initial mandatory fields; forwards finding to Team Coordinator queue. |
| **Team Coordinator (TC)** | **Save** | `In progress TC` | Saves draft modifications during TC technical review. |
| **Team Coordinator (TC)** | **Submit** | `Pending Manager` | Concludes TC review; forwards finding to Audit Manager queue. |
| **Staff Auditor** | **Call Back** | `Re-evaluation Staff` | Recalls finding from higher tier back to Staff for revision. |
| **Team Coordinator (TC)** | **Call Back** | `Re-evaluation TC` | Recalls finding from Manager back to TC for technical re-evaluation. |
| **Audit Manager** | **Save** | `In progress Manager` | Saves draft revisions during supervisory review. |
| **Audit Manager** | **Submit to Business** | `Pending Business Manager` | Routes finding to Business Contact for formal management response and CAP. |
| **Business Contact** | **Submit** | `Pending Manager` | *In Canvas App*: Business submits formal narrative & agreed target date; returns to Manager. |
| **Audit Manager** | **Submit** (Non-last issue) | `Review Completed Manager` | Review completed on individual issue while awaiting completion of remaining siblings. |
| **Audit Manager** | **Submit** (Last issue in batch) | `Ready for Director Submission` | Triggered automatically when all active issues in engagement have completed Manager review. |
| **Audit Manager** | **Send as Report** | `Pending Director` | Bundles all active findings into official Audit Report and routes to Director queue. |
| **Audit Director** | **Send as Report** | `Pending VP` | **If $\ge 1$ Critical issue present**: Escalates full report to VP for executive review. |
| **Audit Director** | **Sign Off** | `Completed` | **If 0 Critical issues**: Officially signs off and seals the Audit Report. |
| **Vice President (VP)** | **Sign Off** | `Completed` | Final executive sign-off and seal for reports containing $\ge 1$ Critical issue. |
| **Audit Manager** | **Call Back** | `Re-evaluation Manager` | Recalls finding from Director/VP back to Manager tier. |
| **Audit Director** | **Call Back** | `Re-evaluation Director` | Recalls finding from VP back to Director tier. |
| **Vice President (VP)** | **Call Back** | `Re-evaluation VP` | Recalls report/issue for executive re-evaluation. |
| **Any Authorized Persona** | **Send To** | `Re-evaluation [Recipient Role]` | Peer/cross-tier routing transfers finding to recipient with re-evaluation status. |
| **Any Authorized Persona** | **Exclude** | `Excluded` | Freezes finding from all actions and removes it from active report scope. |
| **Any Authorized Persona** | **Include** | `Pending [Caller Role]` | Restores finding into the active report under the including persona's queue. |
| **Any Authorized Persona** | **Mark Not My Function** | `Pending Staff` (Other Function) | Toggles track (`IT` $\leftrightarrow$ `FinOps`); resets to Staff queue of receiving track. |

---

## 10. Call Back, "Send To", and State Transition Rules

1. **Re-Evaluation Status Assignment**:
   - Whenever an issue is targeted via **Call Back** or **Send To**, its status explicitly adopts:
     $$\text{Status} = \text{"Re-evaluation [Target Role Name]"}$$
   - **Examples**:
     - Call back / Send to Staff $\rightarrow$ `Re-evaluation Staff`
     - Call back / Send to TC $\rightarrow$ `Re-evaluation TC`
     - Call back / Send to Manager $\rightarrow$ `Re-evaluation Manager`
     - Call back / Send to Director $\rightarrow$ `Re-evaluation Director`
     - Call back / Send to VP $\rightarrow$ `Re-evaluation VP`
2. **Transition Out of Re-Evaluation**:
   - **If Actor clicks Save**: Finding shifts from `Re-evaluation [Role]` $\longrightarrow$ **`In progress [Role]`** (indicating active rework is now underway).
   - **If Actor clicks Submit**: Finding immediately clears re-evaluation and advances forward to the **next hierarchy queue** (e.g., TC Submits $\rightarrow$ `Pending Manager`).
3. **Initial Issue Creation (Two-Button Action)**:
   - The `Create Issue` modal provides two explicit actions:
     - **Save (Draft)**: Finding enters **`In progress [Creator Role]`** (e.g., Staff creates $\rightarrow$ `In progress Staff`; Manager creates $\rightarrow$ `In progress Manager`).
     - **Submit**: Finding advances immediately to the **next level role** (e.g., Staff creates and submits $\rightarrow$ `Pending TC`; TC creates and submits $\rightarrow$ `Pending Manager`; Manager creates and submits $\rightarrow$ `Review Completed Manager` or `Ready for Director Submission`).
4. **Director / VP Level Report Unbundling**:
   - When Director or VP calls back or sends an issue backward:
     - The **selected/routed issue** moves to `Re-evaluation [Recipient Role]` (or `Pending Staff` if Mark Not My Function).
     - **All other sibling issues** in the engagement report revert to the Audit Manager's queue as **`Review Completed Manager`** (preserving the Manager's completed work while waiting for the routed issue to be resolved and re-submitted).

---

## 11. Dataverse Choice Definitions (`iar_issuestatus`)

The following is the complete master list of integer option set choices required in Dataverse table **`iar_issueses`**, column **`iar_issuestatus`**:

| Option Set Value | Display Name / Choice Label | Category / Tier | Status in Flow |
| :---: | :--- | :--- | :--- |
| `822500000` | **Pending Staff** | Staff (Tier 1) | Waiting in Staff queue |
| `822500001` | **Pending TC** | TC (Tier 2) | Waiting in TC queue |
| `822500002` | **Pending Manager** | Manager (Tier 3) | Waiting in Manager queue |
| `822500003` | **Review Completed Manager** | Manager (Tier 3) | Manager review done on issue (waiting on siblings) |
| `822500004` | **Ready for Director Submission** | Manager (Tier 3) | All active issues completed by Manager |
| `822500005` | **Pending Director** | Director (Tier 4) | In Director report review queue |
| `822500006` | **Pending Business Manager** | Business Auditee | Submitted to Business Contact by Manager |
| `822500007` | **Pending VP** | Vice President (Tier 5) | In VP executive report review queue |
| `822500008` | **Completed** | Finalized | Fully signed off and sealed |
| `822500009` | **Excluded** | Governance | Soft-deleted / de-scoped |
| `822500010` | **In progress Staff** | Staff (Tier 1) | Active drafting / editing by Staff |
| `822500011` | **In progress TC** | TC (Tier 2) | Active review / editing by TC |
| `822500012` | **In progress Manager** | Manager (Tier 3) | Active review / editing by Manager |
| `822500013` | **Re-evaluation Staff** | Staff (Tier 1) | Called back or Sent to Staff for rework |
| `822500014` | **Re-evaluation TC** | TC (Tier 2) | Called back or Sent to TC for rework |
| `822500015` | **Re-evaluation Manager** | Manager (Tier 3) | Called back or Sent to Manager for rework |
| `822500016` | **Re-evaluation Director** | Director (Tier 4) | Called back or Sent to Director for rework |
| `822500017` | **Re-evaluation VP** | Vice President (Tier 5) | Called back or Sent to VP for rework |

---

## 12. Engagement Report Lifecycle & Late Issue Ingestion Rules

### 12.1 Revised 5-Stage Engagement Report Lifecycle (`iar_reportstatus`)
The engagement lifecycle transitions through 5 distinct official states:
1. **`Not Started`** (`822500000`): No findings created; fieldwork/reporting not initiated.
2. **`Audit Report Inprogress`** (`822500001`): Active drafting, review, and clearance of findings.
3. **`Audit Report Completed`** (`822500004`): Official sign-off of the Audit Report has been executed by Director (or VP).
4. **`Executive Report Inprogress`** (`822500002`): Executive Summary drafting, editing, or review is underway.
5. **`Completed`** (`822500003`): Executive Report officially signed off; full engagement concluded.

### 12.2 Executive Summary Drafting Independence & Transition Gates
- **Independent Initiation**: The audit team can begin authoring or editing the Executive Summary at **any time** (even while the Audit Report is still `Audit Report Inprogress`).
- **Audit Report Clearance Transition Rules**:
  - When the final sign-off of the Audit Report occurs:
    - **Scenario A (Executive Report is ALREADY In-Progress)**: The engagement status transitions directly from `Audit Report Inprogress` $\longrightarrow$ **`Executive Report Inprogress`** (`822500002`).
    - **Scenario B (Executive Report NOT yet started)**: The engagement status transitions from `Audit Report Inprogress` $\longrightarrow$ **`Audit Report Completed`** (`822500004`).
    - **Subsequent Action**: When an auditor later begins editing the Executive Summary from `Audit Report Completed`, the status advances to **`Executive Report Inprogress`** (`822500002`).

### 12.3 Late-Added Findings & Universal Report Unbundling Rules
Findings may be authored and added at advanced stages of the engagement lifecycle:
- While bundled in the **Audit Director Review Queue** (`Pending Director`)
- While bundled in the **Vice President Review Queue** (`Pending VP`)
- After Audit Report sign-off (**`Audit Report Completed`**)
- During Executive Summary authoring (**`Executive Report Inprogress`**)

#### Universal Unbundling Invariant
Whenever a new finding is created during any of the above 4 bundled stages:
1. **The Newly Created Finding**:
   - Originates in the **creator's queue** based on standard creation logic:
     - Staff creator $\rightarrow$ `In progress Staff` (or `Pending Staff`) in the issue's designated functional track.
     - TC creator $\rightarrow$ `In progress TC` (or `Pending TC`).
     - Manager creator $\rightarrow$ `In progress Manager`.
2. **All Existing Sibling Findings (Report Unbundling)**:
   - **All other findings** in the engagement report (whether previously `Pending Director`, `Pending VP`, or `Completed`) **automatically unbundle and revert to the Audit Manager's Queue** with status:
     $$\text{Status} = \textbf{Review Completed Manager}$$
   - **Core Benefit**: Preserves the Audit Manager's completed review on those findings without requiring junior rework, while pulling the batch back from Director/VP/Completed so the Manager can reconcile the new finding once it clears its respective tiers.
3. **Engagement Status Alignment**:
   - The engagement lifecycle status becomes **`Audit Report Inprogress`** (`822500001`).
   - If the Executive Summary was already being drafted, all executive text and comments remain safely preserved; only the engagement status reflects that findings reconciliation is actively underway.
4. **Re-Submission Gate**:
   - Once the new finding completes its review cycle and reaches the Manager, the Manager completes review on it $\rightarrow$ all active issues transition to **`Ready for Director Submission`** $\rightarrow$ Manager executes **"Send as Report"** to route the complete re-bundled report back to the Audit Director.

---

## 13. Dataverse Choice Definitions (`iar_engagementses` $\rightarrow$ `iar_reportstatus`)

| Option Set Value | Display Name / Choice Label | Progression Stage |
| :---: | :--- | :--- |
| `822500000` | **Not Started** | Initial state prior to any finding creation |
| `822500001` | **Audit Report Inprogress** | Active findings drafting and clearance |
| `822500004` | **Audit Report Completed** | *(NEW)* Audit Report signed off (Exec Report not yet started) |
| `822500002` | **Executive Report Inprogress** | Executive Summary drafting/review underway |
| `822500003` | **Completed** | Full engagement signed off and sealed |

---

## 14. Mandatory Stage-Gate Field Validations

To ensure high data quality and GxP regulatory compliance, validation gates prevent advancing findings without mandatory fields. Validation is tiered across 3 progressive milestones:

### 14.1 Gate 1 — Issue Creation & AI Generation / Regeneration
Applies to:
- Initial issue creation in `CreateIssueDialog` / `CreateIssueStudioView`.
- Triggering **"Generate with AI"** (`AIIssueGeneration` flow).
- Triggering **"Regenerate with AI"** from the workpaper card banner.

**Strictly Mandatory Fields (3 Fields)**:
1. **Original Issue** (`iar_originalissue`): Freeform finding observation / field test notes.
2. **Function Track** (`iar_function`): `IT` (`822500000`) or `FinOps` (`822500001`). Note: drives the AI `technology_related` flag.
3. **Test Procedure** (`iar_TestProcedure` lookup to `iar_procedureses`): The parent audit procedure under the engagement.

*(All other attributes like Criticality, Primary Business Owner, Process Area, and Taxonomies remain optional during initial creation and AI synthesis).*

---

### 14.2 Gate 2 — Manager Submission to Business ("Send to Business" Gate)
Applies when the **Audit Manager** clicks **"Submit to Business"** / **"Send to Business"**:

**Strictly Mandatory Fields**:
1. **Primary Business Contact** (`iar_PrimaryBusinessOwner` lookup to `systemusers`): Must be assigned so the auditee can view the issue in the Canvas App.
2. **Agreed / Target Remediation Date** (`iar_agreedremediationdate`): The proposed implementation target date.
3. **Issue Title & Narrative** (`iar_issuetitle`, `iar_description`).
4. **Root Cause** (`iar_rootcause`).
5. **Impact** (`iar_impact`).
6. **Recommendations** (`iar_recommendation`).

*(Ensures the business auditee receives a complete, coherent finding ready for formal management response and commitment).*

---

### 14.3 Gate 3 — Manager Submission to Director ("Submit as Report" Gate)
Applies when the **Audit Manager** executes the final batch action **"Send as Report"** to the **Audit Director**:

**Strictly Mandatory Fields**:
All Gate 1 and Gate 2 fields, **PLUS**:
1. **Criticality** (`iar_Criticality` taxonomy lookup): Must be assigned (`Critical`, `Major`, `Moderate`, or `Minor`) to enforce the VP escalation gate rule ($\ge 1$ Critical routes to VP).
2. **Business Management Response** (`iar_businessmanagementresponse`): The formal management narrative and corrective action plan (populated either directly by Business Contact or on-behalf by the audit team).

---

### 14.4 Stage-Gate Validation Summary Matrix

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

---

## 15. Automated Notification Engine & Dataverse Table Specification

### 15.1 Business Notification Scenarios & Triggers

The IAR notification system delivers immediate, context-rich alerts to auditors and auditees across 5 primary event triggers:

| Trigger Scenario | Event Source | Recipients | Remarks Included | Target Navigation |
| :--- | :--- | :--- | :---: | :--- |
| **1. Issue Queue Arrival / Stage Transition** | Creator Submit, Tier Submit, Send To, Call Back, Rejection, Return | Target Queue Persona(s) in Engagement | **Yes** (Workflow remarks / reasons mandatory in Send To / Call Back) | Opens Engagement $\rightarrow$ Target Finding Workpaper |
| **2. Tagged Comment (`@mention`)** | User `@mentioned` in Audit Issue Comment (`iar_issuecommentses`) or Executive Report Comment | The tagged individual(s) exclusively | **Yes** (Comment narrative preview) | Opens Engagement $\rightarrow$ Finding $\rightarrow$ Expands Comment Drawer on specific field |
| **3. Report Milestone Finalization** | Audit Report Signed Off or Executive Report Signed Off (Director / VP) | All audit team members assigned to engagement (`iar_securityassignmentses`) | **Yes** (Sign-off remarks / milestone statement) | Opens Engagement $\rightarrow$ Audit Report Studio or Executive Report Studio |
| **4. Security Assignment Added** | New team member staffed on an engagement (via TeamMate 1-hr flow sync or admin assignment) | Newly assigned user + Existing assigned team members | **No** (System event) | Opens Audit Queue with focus on newly assigned Engagement |
| **5. Business Response Submitted** | Business Contact submits formal response in Canvas App (or on-behalf entry) | Audit Manager of the finding's track (IT or FinOps) | **Yes** (Management Response narrative) | Opens Engagement $\rightarrow$ Finding Workpaper $\rightarrow$ Business Response section |

---

### 15.2 Provisioned Dataverse Table Schema: `iar_usernotificationses` (Logical: `iar_usernotifications`)

> **Verified in Dataverse Environment & Synced**:
> - **Logical Name**: `iar_usernotifications`
> - **Entity Set**: `iar_usernotificationses`
> - **Primary ID Attribute**: `iar_usernotificationsid` (Uniqueidentifier)
> - **Primary Name Attribute**: `iar_notificationid` (Single Line of Text)
> - **Local Schema**: `.power/schemas/dataverse/usernotifications.Schema.json`

| Logical Column Name | Schema Name | Data Type | Required | Description / Reference |
| :--- | :--- | :--- | :---: | :--- |
| `iar_usernotificationsid` | `iar_usernotificationsId` | Uniqueidentifier | **Yes** (PK) | Dataverse record unique identifier |
| `iar_notificationid` | `iar_NotificationId` | Single Line of Text (100) | **Yes** (Primary Name) | Unique business reference (e.g. `NOTIF-2026-0001` or GUID) |
| `iar_title` | `iar_Title` | Single Line of Text (200) | **Yes** | Headline (e.g. *"Issue #1 Routed to Your Queue (Pending TC)"*) |
| `iar_message` | `iar_Message` | Multiple Lines of Text (2000) | **Yes** | Full notification narrative / preview |
| `iar_workflowremarks` | `iar_WorkflowRemarks` | Multiple Lines of Text (2000) | No | Specific remarks supplied during submit, send-to, or call back |
| `iar_type` | `iar_Type` | Choice / OptionSet | **Yes** | Category: Queue Transition, Comment Mention, Milestone, Assignment, Business Response |
| `iar_severity` | `iar_Severity` | Choice / OptionSet | No | Visual priority indicator: `Info`, `Action Required`, `Critical` |
| `iar_isread` | `iar_IsRead` | Two Options (Yes/No) | **Yes** | Read state (Default: `No` / `0`) |
| `iar_readat` | `iar_ReadAt` | Date and Time (User Local) | No | Timestamp when the user clicked/opened the notification |
| `iar_recipient` | `iar_Recipient` | Customer / Lookup (`systemusers`) | **Yes** | Target recipient user in Dataverse |
| `iar_recipientemail` | `iar_RecipientEmail` | Single Line of Text (100) | **Yes** | Recipient email matching `iar_securityassignmentses.iar_useremailid` |
| `iar_sender` | `iar_Sender` | Customer / Lookup (`systemusers`) | No | Originating actor who executed the action |
| `iar_sendername` | `iar_SenderName` | Single Line of Text (100) | No | Originating actor display name (e.g. *"Jane Doe (IT Manager)"*) |
| `iar_engagementid` | `iar_EngagementID` | Lookup (`iar_engagementses`) | No | Associated engagement for 1-click navigation |
| `iar_issueid` | `iar_IssueID` | Lookup (`iar_issueses`) | No | Associated finding for 1-click navigation |
| `iar_commentid` | `iar_CommentID` | Single Line of Text (100) | No | ID of tagged comment in `iar_issuecommentses` |
| `iar_fieldkey` | `iar_FieldKey` | Single Line of Text (100) | No | Target finding field key (e.g. `iar_rootcause`) for deep linking |
| `iar_navigationcontext` | `iar_NavigationContext` | Single Line of Text (500) | No | JSON payload storing `{ engagementId, issueId, tab, fieldKey }` |
| `createdon` | `CreatedOn` | Date and Time | System | Creation timestamp for chronological ordering |

#### OptionSet: `iar_notificationtype` (`iar_type`)
- `822500000` — **`Queue Transition`** (Issue entered user's queue via Submit, Send To, Call Back, Re-evaluation)
- `822500001` — **`Comment Mention`** (User was `@mentioned` in field comment or report comment)
- `822500002` — **`Report Milestone`** (Audit Report or Executive Report completed/signed off)
- `822500003` — **`Security Assignment`** (New team assignment added to engagement)
- `822500004` — **`Business Response`** (Business auditee submitted formal response)

#### OptionSet: `iar_notificationseverity` (`iar_severity`)
- `822500000` — **`Info`** (Standard update, milestone, or assignment)
- `822500001` — **`Action Required`** (Issue waiting in user's queue, tagged comment requiring response)
- `822500002` — **`Critical`** (Critical issue escalation, VP sign-off gate triggered)

---

### 15.3 Frontend Header Notification Center Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│  J&J Logo   GA&A INTERNAL AUDIT REPORTING    [Reporting]   [🔔 3] [JD] │
└──────────────────────────────────────────────────────────────┬─────────┘
                                                               │
                                       ┌───────────────────────▼─────────┐
                                       │ Notifications (3 Unread)        │
                                       │ [Mark all as read]              │
                                       ├─────────────────────────────────┤
                                       │ [All]  [Unread]  [Mentions]     │
                                       ├─────────────────────────────────┤
                                       │ 🔵 [Queue Transition]   5m ago  │
                                       │ Ethicon Robotics · Finding #2   │
                                       │ "Routed to Pending TC review"   │
                                       │ ❝Please check section 3 root❞   │
                                       ├─────────────────────────────────┤
                                       │ 🟣 [@Mention in Comment] 25m ago│
                                       │ Biosense Webster · Finding #1   │
                                       │ @John Doe please verify criteria│
                                       ├─────────────────────────────────┤
                                       │ 🟢 [Report Milestone]    2h ago │
                                       │ DePuy Synthes Q4 Audit          │
                                       │ "Audit Report Completed by Dir" │
                                       └─────────────────────────────────┘
```

#### Frontend Implementation Components:
1. **`NotificationDrawer.tsx` (in `src/components/layout/`)**:
   - Header bell icon with real-time dynamic red counter badge showing `unreadCount`.
   - Popover flyout with filter tabs (`All`, `Unread`, `Action Required`).
   - Card rows displaying category icon, sender avatar/initials, relative time, title, workflow remarks blockquote, and engagement badge.
   - "Mark all as read" button to dismiss unread indicators in bulk.
2. **`useNotifications` Custom Hook & Service (`src/services/notificationService.ts`)**:
   - Fetches active notifications for current user via Dataverse Web API:
     `iar_notificationses?$filter=iar_recipientemail eq '${currentUserEmail}' and statecode eq 0&$orderby=createdon desc&$top=50`
   - Polling / Refresh mechanism: Lightweight polling (e.g. 45s interval) and instant re-fetch on in-app action completion (after Submit, Send To, Comment save).
3. **1-Click Deep Navigation**:
   - Clicking a notification card executes:
     1. Marks the notification `iar_isread = true` in Dataverse.
     2. Parses `iar_navigationcontext` (or columns `iar_EngagementID`, `iar_IssueID`, `iar_fieldkey`).
     3. Selects the target engagement, opens the workpaper, focuses on the specific finding, and if a field/comment is referenced, scrolls directly to that field with an active highlight.*

---

## 16. Implementation Plan & Phases

- **Phase 1: Dataverse Schema Refresh & Generated Model Alignment**
  - Add the new choices (`822500010`–`822500017`) and update labels in Dataverse `iar_issuestatus`.
  - Run `pa app refresh data-source` to update `.power/schemas/dataverse/` and regenerate TypeScript models.
- **Phase 2: State Machine & Workflow Engine Core (`reportingWorkflowEngine.ts` & `dataverseReportingService.ts`)**
  - Update `ISSUE_STATUS_MAP` and status code resolution.
  - Implement the two-button actions (Save $\rightarrow$ In-Progress, Submit $\rightarrow$ Next Queue).
  - Implement Call Back & Send To routing with `Re-evaluation [Role]`.
  - Implement report unbundling (selected issue $\rightarrow$ `Re-evaluation [Role]`, siblings $\rightarrow$ `Review Completed Manager`).
  - Implement Manager-exclusive "Send to Business" and mandatory response validation gate.
- **Phase 3: Workpaper UI & Center Pane Toolbar (`FindingWorkpaperCard.tsx`, `WorkpaperHeaderToolbar.tsx`)**
  - Update top action buttons dynamically based on current queue, user persona, and track.
  - Handle cross-function edit & save permission (Save enabled for peer, Submit disabled).
  - Update `CreateIssueDialog.tsx` with dual "Save" (In-progress) and "Submit" (Next tier) actions.
- **Phase 4: Audit Queue & Filter Alignment (`AuditQueueView.tsx`, `AuditQueueCardRow.tsx`)**
  - Align queue avatar assignments and tab counts (`My Action Audits` & `All Associated`) to account for `In progress` and `Re-evaluation` states.
- **Phase 5: Verification & End-to-End Build**
  - Full TypeScript build check (`npm run build`) and publishing.
