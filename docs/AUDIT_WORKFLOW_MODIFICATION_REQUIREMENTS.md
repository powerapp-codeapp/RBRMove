# Audit Workflow Modification Requirements Specification (Living Document)
## IAR Module: Reporting — Audit Report Issue & Report-Level Workflow Modifications

---

## 1. Document Control & Status

| Property | Value |
| :--- | :--- |
| **Document Title** | Audit Workflow Modification Requirements (`AuditWorkflowModificationRequirements`) |
| **System Name** | Intelligent Audit Reporting (IAR) Platform |
| **Module Scope** | Reporting Module — Audit Report Studio Workflow (`Pull Issue`, `Send To`, `Call Back`, `Bundling/Unbundling`, `Workflow Graph`, `Role/Stage Gates`) |
| **Related Master Specs** | [FRD_REPORTING_MODULE.md](file:///d:/IAR/docs/FRD_REPORTING_MODULE.md), [UPDATED_WORKFLOW_REQUIREMENTS.md](file:///d:/IAR/docs/UPDATED_WORKFLOW_REQUIREMENTS.md), [DATAVERSE_SCHEMA_SPEC.md](file:///d:/IAR/docs/DATAVERSE_SCHEMA_SPEC.md), [EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md) |

### 1.1 Delivery & Verification Tracker

| Modification Stream | Requirements Status | Implementation Status | Verification Status |
| :--- | :--- | :--- | :--- |
| **Stream 1 — Issue Creation (`Add Issue` Matrix Rows `1–168`)** | ✅ Finalized *(including late-add unbundling after report completion)* | ✅ Implemented | ⏳ Ready for QA |
| **Stream 2 — Center-Pane `Save`, `Auto-Save` & `Submit` (`Edit issue` & `Submit` Matrices)** | ✅ Finalized *(live Dataverse choices `822500018–822500020` synced)* | ✅ Implemented | ⏳ Ready for QA |
| **Stream 3 — Exclude & Include Issue (`Rows 9–173`)** | ✅ Finalized *(E1 & E2 confirmed)* | ✅ Implemented | ⏳ Ready for QA |
| **Stream 4 — Pull Issue Forward (`US 103, 104, 105, 137` & Rows `180–247`)** | ✅ Finalized *(In progress targets, Base validations, no Re-eval pull, no unbundling)* | ✅ Implemented | ⏳ Ready for QA |
| **Stream 5 — Send To Routing (`Rows 41–236`)** | ✅ Finalized *(ST1–ST4 resolved)* | ✅ Implemented | ⏳ Ready for QA |
| **Stream 6 — Call Back Alignment (`Rows 23–255` + Post-Completion)** | ✅ Finalized (`CB1`–`CB6` resolved) | ✅ Implemented | ⏳ Ready for QA |
| **Stream 7 — Management Response On Behalf (`Rows 18–166`)** | ✅ Finalized (`MR1`–`MR3` resolved) | ✅ Implemented | ⏳ Ready for QA |
| **Stream 8 — Report-Level Actions (`Submit to Director`, `Submit to VP`, `Sign Off`)** | ✅ Finalized (`RL1`–`RL4` resolved) | ✅ Implemented | ⏳ Ready for QA |
| **Stream 9 — `Not My Function`, `Re-evaluation` & `Workflow Graph`** | ✅ Finalized (`NMF1`, `RE1`, `WG1`–`WG3`) | ✅ Implemented | ⏳ Ready for QA |

---

## 2. Canonical Role Hierarchy & Dataverse Issue Statuses

### 2.1 Role Tiers & Functional Domains
- **Hierarchy Tiers**:
  - **Tier 0**: `Primary Business Contact` / `Business Manager` (Auditee — Canvas App / SharePoint)
  - **Tier 1**: `Staff Auditor` (`IT Staff`, `FinOps Staff`)
  - **Tier 2**: `Team Coordinator (TC)` (`IT TC`, `FinOps TC`)
  - **Tier 3**: `Audit Manager` (`IT Manager`, `FinOps Manager`)
  - **Tier 4**: `Audit Director` (`IT Director`, `FinOps Director`)
  - **Tier 5**: `Vice President (VP)` (`IT VP`, `FinOps VP`)
  - **Admin (`Tier 99`)**: Global Administrator (`iar_administratorses`) — Read-Only Oversight when unassigned on engagement; acts via **Impersonate User**.

### 2.2 Dataverse `iar_issuestatus` Choice Catalog
| Status Label (UI / Service) | Dataverse Choice Value | Tier Level | Category |
| :--- | :---: | :---: | :--- |
| `Pending Staff` | `822500000` | 1 | Staff Queue |
| `In progress Staff` | `822500010` | 1 | Staff Queue (Saved) |
| `Re-evaluation Staff` | `822500013` | 1 | Staff Queue (Recalled / Returned) |
| `Pending TC` | `822500001` | 2 | TC Queue |
| `In progress TC` | `822500011` | 2 | TC Queue (Saved) |
| `Re-evaluation TC` | `822500014` | 2 | TC Queue (Recalled / Returned) |
| `Pending Manager` | `822500002` | 3 | Manager Queue |
| `In Progress Manager` | `822500012` | 3 | Manager Queue (Saved) |
| `Re-evaluation Manager` | `822500015` | 3 | Manager Queue (Recalled / Returned) |
| `Review Completed Manager` *(UI: `Manager Completed`)* | `822500003` | 3 | Manager Completed |
| `Ready for Director Submission` *(legacy)* | `822500004` | 3 | Legacy Ready for Director Submission |
| `Pending Business Manager` / `Pending Business` | `822500006` | 3.5 | External Business Management Consultation |
| `Pending Director` | `822500005` | 4 | Director Queue |
| `In progress Director` | `822500018` | 4 | Director Queue (Saved) |
| `Re-evaluation Director` | `822500016` | 4 | Director Queue (Recalled / Returned) |
| `Director Completed` | `822500020` | 4.5 | Director Completed (Awaiting/Unbundled from VP) |
| `Pending VP` | `822500007` | 5 | VP Queue |
| `In progress VP` | `822500019` | 5 | VP Queue (Saved) |
| `Re-evaluation VP` | `822500017` | 5 | VP Queue (Recalled / Returned) |
| `Completed` | `822500008` | 6 | Signed Off / Completed |
| `Excluded` | `822500009` | — | Soft-Excluded (Read-only except `Include Issue`) |

> [!NOTE]
> Live Dataverse `iar_issueses.iar_issuestatus` (`Iar_issuesesModel.ts`) now contains `822500018: 'In progress Director'`, `822500019: 'In progress VP'`, and `822500020: 'Director Completed'`. Note `822500012` uses `'In Progress Manager'` (capital `P`), and `822500003` is named `'Review Completed Manager'` in Dataverse (UI normalizes display to `'Manager Completed'`).

---

## 3. Stream 1 — Issue Creation (`Add Issue` Matrix) ✅ Finalized *(for `Add Issue`)*

### 3.1 Status Matrix Specification (`Rows 1–168`)
Per the uploaded **Issue Creation Status Matrix**, adding a new issue assigns `New Status` strictly based on the **Creator's Role Tier**, while keeping `New Function` equal to the **selected `Issue Function`** (even when authored cross-function):

| S.No | Creator Role | Current Status | Issue Function | Action | New Status | New Function |
| :---: | :--- | :---: | :---: | :--- | :--- | :---: |
| `1` | **IT Staff** | `-` | `IT` | `Add Issue` | **`Pending Staff`** (`822500000`) | `IT` |
| `2` | **IT Staff** | `-` | `FinOps` | `Add Issue (cross function)` | **`Pending Staff`** (`822500000`) | `FinOps` |
| `3` | **FinOps Staff** | `-` | `IT` | `Add Issue (cross function)` | **`Pending Staff`** (`822500000`) | `IT` |
| `12` | **FinOps Staff** | `-` | `FinOps` | `Add Issue` | **`Pending Staff`** (`822500000`) | `FinOps` |
| `45` | **IT TC** | `-` | `IT` | `Add Issue` | **`Pending TC`** (`822500001`) | `IT` |
| `46` | **IT TC** | `-` | `FinOps` | `Add Issue (cross function)` | **`Pending TC`** (`822500001`) | `FinOps` |
| `47` | **FinOps TC** | `-` | `IT` | `Add Issue (cross function)` | **`Pending TC`** (`822500001`) | `IT` |
| `60` | **FinOps TC** | `-` | `FinOps` | `Add Issue` | **`Pending TC`** (`822500001`) | `FinOps` |
| `85` | **IT Manager** | `-` | `IT` | `Add Issue` | **`Pending Manager`** (`822500002`) | `IT` |
| `86` | **IT Manager** | `-` | `FinOps` | `Add Issue (cross function)` | **`Pending Manager`** (`822500002`) | `FinOps` |
| `87` | **FinOps Manager** | `-` | `IT` | `Add Issue (cross function)` | **`Pending Manager`** (`822500002`) | `IT` |
| `100` | **FinOps Manager** | `-` | `FinOps` | `Add Issue` | **`Pending Manager`** (`822500002`) | `FinOps` |
| `121` | **IT Director** | `-` | `IT` | `Add Issue` | **`Pending Director`** (`822500005`) | `IT` |
| `122` | **IT Director** | `-` | `FinOps` | `Add Issue (cross function)` | **`Pending Director`** (`822500005`) | `FinOps` |
| `123` | **FinOps Director** | `-` | `IT` | `Add Issue (cross function)` | **`Pending Director`** (`822500005`) | `IT` |
| `134` | **FinOps Director** | `-` | `FinOps` | `Add Issue` | **`Pending Director`** (`822500005`) | `FinOps` |
| `155` | **IT VP** | `-` | `IT` | `Add Issue` | **`Pending VP`** (`822500007`) | `IT` |
| `156` | **IT VP** | `-` | `FinOps` | `Add Issue (cross function)` | **`Pending VP`** (`822500007`) | `FinOps` |
| `157` | **FinOps VP** | `-` | `IT` | `Add Issue (cross function)` | **`Pending VP`** (`822500007`) | `IT` |
| `168` | **FinOps VP** | `-` | `FinOps` | `Add Issue` | **`Pending VP`** (`822500007`) | `FinOps` |

### 3.2 Finalized Rules & Deviations vs Current Behavior
1. **Button Rename & Direct Queue Placement (`Add Issue`)**:
   - The `Save Draft` button in `CreateIssueStudioView` is renamed to **`Add Issue`**.
   - Clicking **`Add Issue`** assigns `iar_issuestatus` directly to **`Pending [Creator Role]`** (`Pending Staff`, `Pending TC`, `Pending Manager`, `Pending Director`, `Pending VP`) for the chosen `Issue Function` (`IT` or `FinOps`), including cross-function creation.
   - **Director** and **VP** creations always land directly in **`Pending Director`** (`822500005`) and **`Pending VP`** (`822500007`) with no sibling/response downgrade on creation (sibling handling to be finalized with subsequent workflow rules).
   - *(Note: `Submit Finding` rules on creation and existing findings will be detailed next under Save & Submit.)*
2. **Mandatory Fields on `Add Issue` (Uniform Across All Roles)**:
   - Regardless of creator role (`Staff`, `TC`, `Manager`, `Director`, `VP`), `Add Issue` strictly validates:
     1. **Test Procedure**
     2. **Function** (`IT` or `FinOps`)
     3. **Original Issue**
     4. All **5 narrative AI fields** (`Issue/Finding Title`, `Issue/Finding`, `Root Cause`, `Impact`, `Recommendation`; `References` remains optional), plus non-past remediation dates if filled.
   - Other fields (Criticality, Accountable Contact, Taxonomies, Management Response, etc.) remain optional on `Add Issue`.
3. **Owner Assignment & Queue-Arrival Notification (`Add Issue` & Cross-Function)**:
   - `iar_CurrentOwner` resolves to the **assigned reviewer of the target `Function` (`IT` or `FinOps`) at the creator's tier** (e.g., `IT Manager` creates a `FinOps` finding $\rightarrow$ status `Pending Manager`, owner = `FinOps Manager`).
   - Because initial status is `Pending [Creator Role]` (not `In progress`), `createDataverseIssue` dispatches a queue-arrival notification (`NotificationService.notifyQueueArrival`) to the assigned target owner.
4. **Late-Added Finding Unbundling After Audit Report Completion**:
   - If any new issue is created (via `Add Issue` or `Submit Issue`) **after the Audit Report has already completed** (all prior active issues `Completed` `822500008` / engagement `iar_reportstatus` in `Audit Report Completed` `822500004`, `Executive Report Inprogress` `822500002`, or `Completed` `822500003`):
     - The **newly created issue** enters its normal Add/Submit status (`Pending [Creator Role]` on `Add Issue`, etc.).
     - All **existing already-`Completed` active sibling findings** revert to **`Manager Completed`** (`822500003`).
     - Parent engagement `iar_reportstatus` resets to **`Audit Report Inprogress`** (`822500001`).

---

---

## 4. Stream 2 — Center-Pane `Save`, `Auto-Save` & `Submit` ✅ Finalized *(except Re-evaluation & schema sync)*

### 4.1 `Save` & `Auto-Save` Status Matrix (`Edit issue` — Applicable to All Roles)
- **Scope**: Center pane of Audit Report Studio (`FindingWorkpaperCard`). Both **manual `Save`** and **5-minute / exit `Auto-Save`** apply the exact same status transition rules.
- **Cross-Function Rule**: All 5 tiers (`Staff`, `TC`, `Manager`, `Director`, `VP`) can edit and Save/Auto-Save both **home-function** and **cross-function** findings at their active tier without changing `Function` (`New Function` stays `IT` or `FinOps`).
- **Accepted Source Statuses**: `Pending [Role]` or `In progress [Role]` *(Re-evaluation Save/Auto-Save cases to be shared separately)*.

| Creator / Reviewer Role | Current Status (Accepted) | Issue Function | Action | New Status | New Function |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **IT / FinOps Staff** | `Pending Staff` / `In progress Staff` | `IT` or `FinOps` | `Save` / `Auto-Save` (`Edit issue`) | **`In progress Staff`** (`822500010`) | Same (`IT` / `FinOps`) |
| **IT / FinOps TC** | `Pending TC` / `In progress TC` | `IT` or `FinOps` | `Save` / `Auto-Save` (`Edit issue`) | **`In progress TC`** (`822500011`) | Same (`IT` / `FinOps`) |
| **IT / FinOps Manager** | `Pending Manager` / `In progress Manager` | `IT` or `FinOps` | `Save` / `Auto-Save` (`Edit issue`) | **`In progress Manager`** (`822500012`) | Same (`IT` / `FinOps`) |
| **IT / FinOps Director** | `Pending Director` / `In progress Director` | `IT` or `FinOps` | `Save` / `Auto-Save` (`Edit issue`) | **`In progress Director`** *(to be added to Dataverse)* | Same (`IT` / `FinOps`) |
| **IT / FinOps VP** | `Pending VP` / `In progress VP` | `IT` or `FinOps` | `Save` / `Auto-Save` (`Edit issue`) | **`In progress VP`** *(to be added to Dataverse)* | Same (`IT` / `FinOps`) |

### 4.2 Issue-Level `Submit` Status Matrix & End-to-End Flow
- **End-to-End Progression**:
  `Staff` $\rightarrow$ `TC` $\rightarrow$ `Manager` $\rightarrow$ `(Optional/Mandatory) Business` $\rightarrow$ `Manager` $\rightarrow$ **`Manager Completed`** $\rightarrow$ *(Report-level `Submit to Director`)* $\rightarrow$ `Director` $\rightarrow$ *(Report-level `Submit to VP` / Sign-Off)* $\rightarrow$ `VP` $\rightarrow$ `Completed`.
- **Role Availability**: Issue-level **`Submit`** applies ONLY to **Staff**, **TC**, and **Manager** (`Submit is NOT applicable for Director and VP` — applies to both Audit Report Center Pane AND `CreateIssueDialog`).
- **Create Issue Button Alignment**: Dynamically name the Submit button inside `CreateIssueStudioView` identically to the Audit Report center pane (**`Submit to TC`** for Staff, **`Submit to Manager`** for TC; for Manager without Biz Response show **`Submit to Business`**; **for Manager WITH Biz Response show BOTH `Submit Issue` (`Manager Completed`) AND `Submit to Business` (`Pending Business Manager`)**; **hidden** for Director and VP; **disabled** with tooltip for cross-function).
- **Direct Submit from `Pending` or `In progress`**: Reviewers can click `Submit` directly from `Pending [Role]` without clicking `Save` first (as well as from `In progress [Role]`).
- **Business Management Response Gate & On-Behalf Exemption**:
  - **Staff, TC, or Manager** can enter Management Response on behalf.
  - If Management Response is **NOT** yet populated: Manager must **`Submit to Business`** (`Pending Business Manager`), requiring only the Base fields + **`Accountable contact`** *(note: `Agreed remediation date` is NOT mandatory for `Submit to Business`)*.
  - If Management Response **IS** already populated (direct or on-behalf): sending to Business is **NOT mandatory**, **AND Manager still retains BOTH actions**:
    1. **`Submit Issue`** $\rightarrow$ **`Manager Completed`** (`822500003`, requiring full Manager Completed fields), **OR**
    2. **`Submit to Business`** $\rightarrow$ **`Pending Business Manager`** (`822500006`, requiring Base + `Accountable Contact`, if Manager still wants Business auditee confirmation/response via Canvas App).
- **Elimination of `Ready for Director Submission` Batch Conversion**:
  - Every Manager-submitted finding transitions directly to **`Manager Completed`** (`822500003`) — **even when the last active issue in the engagement is submitted** (`Ready for Director Submission` conversion is NOT required).
  - Whenever **all active issues** in the engagement are strictly **`Manager Completed`** (`822500003` — not beyond that, i.e., if any issue is already in `Pending Director` / `In progress Director` / `Director Completed` / `Pending VP` / `In progress VP`, Manager must Call Back first so all issues are `Manager Completed`), the report-level **`Submit to Director`** button in `AuditReportHeaderToolbar` becomes enabled.

| Reviewer Role | Current Status (Accepted) | Function (Must Match) | Action | New Status | New Function |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **IT / FinOps Staff** | `Pending Staff` / `In progress Staff` | Same (`IT` / `FinOps`) | `Submit to TC` | **`Pending TC`** (`822500001`) | Same |
| **IT / FinOps TC** | `Pending TC` / `In progress TC` | Same (`IT` / `FinOps`) | `Submit to Manager` | **`Pending Manager`** (`822500002`) | Same |
| **IT / FinOps Manager** | `Pending Manager` / `In progress Manager` | Same (`IT` / `FinOps`) | `Submit to Business` *(if no Biz Response)* | **`Pending Business Manager`** (`822500006`) | Same |
| **IT / FinOps Manager** | `Pending Manager` / `In progress Manager` | Same (`IT` / `FinOps`) | `Submit Issue` *(when Biz Response exists)* | **`Manager Completed`** (`822500003`) | Same |

### 4.3 Unified Progressive Mandatory Field Matrix (`Add Issue`, `Save`, `Submit`)
| Action & Tier | Mandatory Fields |
| :--- | :--- |
| **`Add Issue` (`CreateIssueDialog` — All Roles)** | `Test Procedure`, `Function`, `Original Issue`, **5 narrative AI fields** (`Issue/Finding Title`, `Issue/Finding`, `Root Cause`, `Impact`, `Recommendation`; `References` optional), non-past dates if filled |
| **`Save` & `Auto-Save` (All Roles: Staff, TC, Manager, Director, VP)** | Same **Base fields only** (`Test Procedure`, `Function`, `Original Issue`, **5 narrative AI fields**, non-past dates if filled) |
| **`Submit` (Staff $\rightarrow$ `Pending TC`, TC $\rightarrow$ `Pending Manager`)** | Same **Base fields** (`Test Procedure`, `Function`, `Original Issue`, **5 narrative AI fields**, non-past dates if filled) |
| **`Submit to Business` (Manager $\rightarrow$ `Pending Business Manager`)** | Base fields **+** **`Accountable Contact`** (`Primary Business Owner`) *(no `Agreed remediation date` required here)* |
| **`Submit Issue` (Manager $\rightarrow$ `Manager Completed`)** | Base fields **+** **`SOX Reportable` (non-empty & not `TBD`)**, **`Criticality` (non-empty & not `TBD`)**, **`Accountable Contact`**, **`Management Response`**, **`Agreed Remediation Date`**, **`Process Area`** *(`Accountable Function` is NOT mandatory)* |

### 4.4 Finalized Validation Rules & Remaining Deferred Notes
- **No `Accountable Function` Mandate (`V1` Resolved)**: `Accountable Function` (`iar_AccountableFunction`) is **optional** because `Function` (`IT` / `FinOps`) is mandatory.
- **Uniform Save Gate Across All Tiers**: `Save` and `Auto-Save` for **all roles including Director and VP** enforce **only the Base mandatory fields** (Manager-level extra fields are NOT required for Director/VP Save).
- **Auto-Save Validation Behavior (`V2` Resolved)**: Background 5-minute / exit `Auto-Save` **silently skips** persistence (without showing intrusive error popups) whenever Base mandatory fields are missing; once valid, `Auto-Save` persists changes and transitions `Pending [Role]` $\rightarrow$ `In progress [Role]`. Manual `Save` blocks with a validation message when Base fields are missing.
- **`S1` Dataverse Schema Sync**: Await addition of `In progress Director` & `In progress VP` choices on `iar_issuestatus`, then regenerate/sync model & `ISSUE_STATUS_MAP`.
- **`S3` Re-evaluation Cases**: To be provided by user alongside Re-evaluation / Call Back / Pull Issue follow-up.

---

## 5. Stream 3 — Exclude & Include Issue (`Rows 9–173`) ✅ Captured

### 5.1 `Exclude Issue` Status Matrix (`Rows 9–172`)
- **Queue Scope ("when its current queue")**: `Exclude` can be performed by any tier (`Staff`, `TC`, `Manager`, `Director`, `VP`) whenever the finding is currently in **that reviewer's active queue** — both **`Pending [Role]`** and **`In progress [Role]`** *(plus confirm `Re-evaluation [Role]`)*.
- **Function Scope (`Same Function Only`)**: Permitted strictly for **same-function reviewers** (`IT` excludes `IT`; `FinOps` excludes `FinOps`) across all 5 tiers including `IT VP` vs `FinOps VP`.

| S.No | Reviewer Role | Current Status (Accepted) | Issue Function (Must Match) | Action | New Status | New Function |
| :---: | :--- | :--- | :---: | :--- | :--- | :---: |
| `9` | **IT Staff** | `Pending Staff` / `In progress Staff` | `IT` | `Exclude` | **`Excluded`** (`822500009`) | `IT` |
| `16` | **FinOps Staff** | `Pending Staff` / `In progress Staff` | `FinOps` | `Exclude` | **`Excluded`** (`822500009`) | `FinOps` |
| `53` | **IT TC** | `Pending TC` / `In progress TC` | `IT` | `Exclude` | **`Excluded`** (`822500009`) | `IT` |
| `64` | **FinOps TC** | `Pending TC` / `In progress TC` | `FinOps` | `Exclude` | **`Excluded`** (`822500009`) | `FinOps` |
| `93` | **IT Manager** | `Pending Manager` / `In progress Manager` | `IT` | `Exclude` | **`Excluded`** (`822500009`) | `IT` |
| `104` | **FinOps Manager** | `Pending Manager` / `In progress Manager` | `FinOps` | `Exclude` | **`Excluded`** (`822500009`) | `FinOps` |
| `129` | **IT Director** | `Pending Director` / `In progress Director` | `IT` | `Exclude` | **`Excluded`** (`822500009`) | `IT` |
| `138` | **FinOps Director** | `Pending Director` / `In progress Director` | `FinOps` | `Exclude` | **`Excluded`** (`822500009`) | `FinOps` |
| `163` | **IT VP** | `Pending VP` / `In progress VP` | `IT` | `Exclude` | **`Excluded`** (`822500009`) | `IT` |
| `172` | **FinOps VP** | `Pending VP` / `In progress VP` | `FinOps` | `Exclude` | **`Excluded`** (`822500009`) | `FinOps` |

### 5.2 `Include Issue` Status Matrix (`Rows 10–173`)
- **Current Status Required**: **`Excluded`** (`822500009`).
- **Target Queue on Include**: Restores directly into **`In progress [Actor Role]`** of the reviewer performing `Include` (replacing the current hardcoded `'Pending Staff'` behavior!).
- **Function Scope (`Same Function Only`)**: Strictly limited to **same-function reviewers** (`IT` restores `IT`; `FinOps` restores `FinOps`, including `IT VP` vs `FinOps VP`), across all UI triggers (Pane 1 Navigator, Pane 2 Banner & Issue Actions, Pane 3 Excluded Preview).

| S.No | Reviewer Role | Current Status | Issue Function (Must Match) | Action | New Status | New Function |
| :---: | :--- | :--- | :---: | :--- | :--- | :---: |
| `10` | **IT Staff** | `Excluded` | `IT` | `Include` | **`In progress Staff`** (`822500010`) | `IT` |
| `17` | **FinOps Staff** | `Excluded` | `FinOps` | `Include` | **`In progress Staff`** (`822500010`) | `FinOps` |
| `54` | **IT TC** | `Excluded` | `IT` | `Include` | **`In progress TC`** (`822500011`) | `IT` |
| `65` | **FinOps TC** | `Excluded` | `FinOps` | `Include` | **`In progress TC`** (`822500011`) | `FinOps` |
| `94` | **IT Manager** | `Excluded` | `IT` | `Include` | **`In Progress Manager`** (`822500012`) | `IT` |
| `105` | **FinOps Manager** | `Excluded` | `FinOps` | `Include` | **`In Progress Manager`** (`822500012`) | `FinOps` |
| `130` | **IT Director** | `Excluded` | `IT` | `Include` | **`In progress Director`** *(Dataverse pending)* | `IT` |
| `139` | **FinOps Director** | `Excluded` | `FinOps` | `Include` | **`In progress Director`** *(Dataverse pending)* | `FinOps` |
| `164` | **IT VP** | `Excluded` | `IT` | `Include` | **`In progress VP`** *(Dataverse pending)* | `IT` |
| `173` | **FinOps VP** | `Excluded` | `FinOps` | `Include` | **`In progress VP`** *(Dataverse pending)* | `FinOps` |

### 5.3 Finalized Rules (`E1` & `E2`)
- **`E1` Exclude on `Re-evaluation [Role]` (Confirmed)**: Reviewers CAN also perform **`Exclude`** when a finding is at **`Re-evaluation [Role]`** (same function only), in addition to `Pending [Role]` and `In progress [Role]`.
- **`E2` Report Unbundling on `Include` (Confirmed)**: If a lower tier (`Staff`, `TC`, `Manager`) restores an `Excluded` issue back into their active queue (`In progress Staff / TC / Manager`) while sibling findings in the report are already at Director/VP/Completed stage, those higher-tier siblings revert to **`Manager Completed`** (`822500003`) with `iar_reportstatus` reset to `Audit Report Inprogress` (`822500001`).

---

## 6. Stream 4 — Pull Issue Forward (`US 103, 104, 105, 137` & Rows `180–247`) ✅ Finalized

### 6.1 Updated Functional Summary & Matrix Rules (`media_1797427473860_8ae31b7f.jpg` & `media_1797427489370_68cdb556.jpg`)
1. **Menu Location**: Exposed inside the **Issue Actions** dropdown (`WorkpaperHeaderToolbar.tsx`) as **`Pull Issue`** (`ArrowUpRight` icon).
2. **Who Can Pull**:
   - Permitted exclusively for **Team Coordinator (`Tier 2`)**, **Audit Manager (`Tier 3`)**, **Audit Director (`Tier 4`)**, and **VP (`Tier 5`)** pulling findings from a **strictly lower tier**.
   - **Blocked / Greyed Out (with descriptive tooltip)** for:
     - **Staff Auditor (`Tier 1`)**, **Business Manager (`Tier 0`)**, and **Unassigned Read-Only Admins** (`!canEdit`).
     - **Cross-Function Findings**: Strict **same-Function (`IT` vs `FinOps`)** enforcement, including between **`IT VP` and `FinOps VP`** (`US 137 #3`).
     - Findings **locked by another user** (`isLocked && !isLockedByCurrentUser`).
     - **`Pushed to Teammate`** permanently sealed engagements (`isSealedByTeamMate`).
     - **`Excluded`**, **`Completed` / `Signed Off`**, and **`Pending Business Manager`** findings.
     - Findings already at or above the caller's tier.

### 6.2 Allowed Source Queue $\rightarrow$ Target Queue Matrix (`Rows 180–247`)
- **No Pull from `Re-evaluation`**: Reviewers **CANNOT pull** findings currently at **`Re-evaluation [Role]`** (`Re-evaluation Staff`, `Re-evaluation TC`, `Re-evaluation Manager`, `Re-evaluation Director`, `Re-evaluation VP`).

| Caller Role | Pullable Source Statuses (Same Function Only) | Target `iar_issuestatus` (Dataverse Code) | Remaining Siblings (`Note`) |
| :--- | :--- | :--- | :--- |
| **IT / FinOps TC (`Tier 2`)** | `Draft`, `Drafting`, `Pending Staff`, `In progress Staff` *(NOT `Re-evaluation Staff`)* | **`In progress TC`** (`822500011`) | Unchanged (`Status of remaining issues will remain as it is`) |
| **IT / FinOps Manager (`Tier 3`)** | All pullable Staff statuses above **+** `Pending TC`, `In progress TC` *(NOT `Re-evaluation`)* | **`In Progress Manager`** (`822500012`) | Unchanged (`Status of remaining issues will remain as it is`) |
| **IT / FinOps Director (`Tier 4`)** | All pullable Staff & TC statuses above **+** `Pending Manager`, `In Progress Manager`, **`Manager Completed`** (`822500003`) *(NOT `Re-evaluation`)* | **`In progress Director`** *(updated from `Pending Director`!)* | Unchanged (`Status of remaining issues will remain as it is` — **NO automatic sibling unbundling**) |
| **IT / FinOps VP (`Tier 5`)** | All pullable Staff, TC & Manager statuses above **+** `Pending Director`, `In progress Director`, **`Director Completed`** *(NOT `Re-evaluation`)* | **`In progress VP`** *(updated from `Pending VP`!)* | Unchanged (`Status of remaining issues will remain as it is` — **NO automatic sibling unbundling**) |

### 6.3 Mandatory Field Validations on Pull Click
- **Confirmed Rule (`1.a`)**: Keep **Base mandatory field validation only** on `Pull Issue` across all pullable tiers (**`Test procedure`**, **`Original issue`**, **`Function`**, and the **5 narrative AI fields** `Issue/Finding Title`, `Issue/Finding`, `Root Cause`, `Impact`, `Recommendation`; `References` optional), and **skip Manager-bundling fields** (`SOX Reportable`, `Process Area`, `Management response`, `Accountable contact`, `Agreed remediation date`, `Criticality`) during Pull.
- **Validation Error Format**: `'Mandatory fields <field name> is empty'`.

### 6.4 Confirmation Modal, Logging, Notifications & No Sibling Unbundling
1. **Confirmation Modal**: [PullIssueModal.tsx](file:///d:/IAR/src/modules/reporting/components/PullIssueModal.tsx) displays `Current Stage` $\rightarrow$ `Pulling Forward To` (`In progress TC / Manager / Director / VP`), mandatory **Pull Reason** — **remove the old Director/VP unbundling warning banner** since remaining siblings stay as-is.
2. **Persistence & Ownership**: `pullIssue` ([dataverseReportingService.ts](file:///d:/IAR/src/services/dataverseReportingService.ts)) updates `iar_issueses.iar_issuestatus`, `iar_workflowremarks`, `iar_CurrentOwner`, and clears the lock, **leaving all other sibling findings untouched**. *(If a Manager needs to submit the entire engagement as a report afterward, Manager must Call Back the pulled Director/VP finding back to Manager so all issues are `Manager Completed`.)*
3. **Audit Trail & Notifications**: Logs `iar_logsubtype: 11` (`Pulled Issue Forward (<status>)`) and notifies the previous owner.

---

## 7. Stream 5 — "Send To" Modifications (`Rows 41–236`) ✅ Finalized

### 7.1 Updated Status & Sibling Unbundling Matrix (`media_1797428010581_28bd07f4.jpg`)
- **Same-Function Scope**: Strictly within the same `Function` (`IT` $\rightarrow$ `IT`, `FinOps` $\rightarrow$ `FinOps`).
- **Source Queue Eligibility**: Enabled when in sender's active queue (**`Pending [Role]`**, **`In progress [Role]`**, **`Re-evaluation [Role]`**; `Excluded` greyed out).
- **Target Scope**: Each role sees ONLY its designated targets (e.g., **TC** sends only to **Staff**, NOT Manager, since TC submits to Manager).
- **Target Status**: Routes to **`Re-evaluation [Recipient Role]`** per matrix (`ST1`–`ST4`; note: confirm `Re-evaluation VP/Manager` vs `Pending`).
- **No Manager-Level Validation Guards on Upward Send To (`ST3`)**: Upward `Send To` (`Staff -> Manager`, `Manager -> VP`) enforces **no Manager-bundling mandatory fields** (only Base fields / handover remarks; Manager calls back later when bundling the report).
- **No Unbundling on Upward Send To (`ST4`)**: Upward `Send To` leaves all sibling issues untouched. Backward `Send To` from Director/VP unbundles bundled siblings cleanly per `Note` column.

| Matrix Rows | Sender Role | Current Status (In Queue) | Function (Must Match) | Action / Target | New Status | Sibling Effect (`Note` Column) |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `41, 43` | **IT / FinOps Staff** | `Pending / In progress / Re-eval Staff` | Same | `Send to (Manager)` | **`Re-evaluation Manager`** (`822500015`) | **Unchanged** (no bundling/unbundling) |
| `83, 84` | **IT / FinOps TC** | `Pending / In progress / Re-eval TC` | Same | `Send to (Staff)` | **`Re-evaluation Staff`** (`822500013`) | **Unchanged** *(no TC $\rightarrow$ Manager option)* |
| `115–118` | **IT / FinOps Manager** | `Pending / In progress / Re-eval Manager` | Same | `Send to (TC / Staff)` | **`Re-evaluation TC`** / **`Re-evaluation Staff`** | **Unchanged** |
| `235, 236` | **IT / FinOps Manager** | `Pending / In progress / Re-eval Manager` | Same | `Send to (VP)` | **`Re-evaluation VP`** (`822500017`) | **Unchanged** (no bundling/unbundling; Manager must Call Back before Report Submit) |
| `147–152` | **IT / FinOps Director** | `Pending / In progress / Re-eval Director` | Same | `Send to (Manager / TC / Staff)` | **`Re-evaluation Manager / TC / Staff`** | **Remaining report issues $\rightarrow$ `Manager Completed`** (`822500003`) |
| `175, 176` | **IT / FinOps VP** | `Pending / In progress / Re-eval VP` | Same | `Send to (Director)` | **`Re-evaluation Director`** (`822500016`) | **Remaining report issues $\rightarrow$ `Director Completed`** *(new choice!)* |
| `177–182` | **IT / FinOps VP** | `Pending / In progress / Re-eval VP` | Same | `Send to (Manager / TC / Staff)` | **`Re-evaluation Manager / TC / Staff`** | **Remaining report issues $\rightarrow$ `Manager Completed`** (`822500003`) |

---

## 8. Stream 6 — "Call Back" Specification (`Rows 23–255`) ✅ Finalized

### 8.1 Call Back Status & Unbundling Matrix (`media_1797426694167_14234b35.png` & `media_1797426770161_e7b4d862.png`)
- **Same-Function Scope (`CB3`)**: Strictly **same `Function` only** across all tiers (`IT` calls back `IT`; `FinOps` calls back `FinOps` — no cross-function Call Back).
- **Consistent Target Status (`CB2`)**: **Every Call Back transitions to `Re-evaluation [Caller Role]`** (including calling back from `Director Completed`).
- **Business Manager Rule (`CB4`)**: Calling back from **`Pending Business Manager`** (`Rows 227–228`) is permitted **ONLY for Audit Manager** (same function $\rightarrow$ `Re-evaluation Manager`); disabled for Staff, TC, Director, and VP.
- **Post-Completion Call Back (`CB6`)**: Calling back a finding after it reaches **`Completed`** (`822500008`) is permitted for **ALL 5 roles (`Staff`, `TC`, `Manager`, `Director`, `VP`)** on the same `Function` (blocked only if permanently sealed via `Pushed to Teammate`). Target issue transitions to **`Re-evaluation [Caller Role]`**.
- **No Call Back During `Re-evaluation` (`RE1`)**: Findings currently at any **`Re-evaluation`** status (`Re-evaluation TC / Manager / Director / VP`) **CANNOT be called back** by any lower tier (`canCallBack = false` when status contains `'re-evaluation'`).

| Matrix Rows | Caller Role | Current Status (Callable) | Issue Function (Must Match) | New Status (Target Issue) | Sibling Unbundling Effect (`Note` Column) |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `23–30` | **IT / FinOps Staff** | `Pending/In progress/Re-evaluation TC`, `Pending/In progress/Re-evaluation Manager` | Same (`IT` / `FinOps`) | **`Re-evaluation Staff`** (`822500013`) | Unchanged (no report unbundling) |
| `231–232` | **IT / FinOps Staff** | `Manager Completed` (`822500003`) | Same (`IT` / `FinOps`) | **`Re-evaluation Staff`** (`822500013`) | **Status of remaining issues remains as-is** |
| `31–38, 253–254` | **IT / FinOps Staff** | `Pending/In progress/Re-evaluation Director`, **`Director Completed`**, `Pending/In progress/Re-evaluation VP` | Same (`IT` / `FinOps`) | **`Re-evaluation Staff`** (`822500013`) | **Remaining report issues $\rightarrow$ `Manager Completed`** (`822500003`) |
| `67–70` | **IT / FinOps TC** | `Pending/In progress/Re-evaluation Manager` | Same (`IT` / `FinOps`) | **`Re-evaluation TC`** (`822500014`) | Unchanged |
| `229–230` | **IT / FinOps TC** | `Manager Completed` (`822500003`) | Same (`IT` / `FinOps`) | **`Re-evaluation TC`** (`822500014`) | **Status of remaining issues remains as-is** |
| `71–78, 251–252` | **IT / FinOps TC** | `Pending/In progress/Re-evaluation Director`, **`Director Completed`**, `Pending/In progress/Re-evaluation VP` | Same (`IT` / `FinOps`) | **`Re-evaluation TC`** (`822500014`) | **Remaining report issues $\rightarrow$ `Manager Completed`** (`822500003`) |
| `227–228` | **IT / FinOps Manager** | **`Pending Business Manager`** (`822500006`) | Same (`IT` / `FinOps`) | **`Re-evaluation Manager`** (`822500015`) | Unchanged (Manager exclusive) |
| `107–110, 223–226, 248–250` | **IT / FinOps Manager** | `Pending/In progress/Re-evaluation Director`, **`Director Completed`**, `Pending/In progress/Re-evaluation VP` | Same (`IT` / `FinOps`) | **`Re-evaluation Manager`** (`822500015`) | **Remaining report issues $\rightarrow$ `Manager Completed`** (`822500003`) |
| `141–144` | **IT / FinOps Director** | `Pending/In progress/Re-evaluation VP` | Same (`IT` / `FinOps`) | **`Re-evaluation Director`** (`822500016`) | **Remaining report issues $\rightarrow$ `Director Completed`** *(new Dataverse choice `CB1`)* |

### 8.2 Finalized Rules Summary (`CB1`–`CB5`)
1. **`CB1` New `Director Completed` Choice**: User will add **`Director Completed`** alongside `In progress Director` & `In progress VP` in Dataverse `iar_issuestatus`.
2. **`CB2` All Call Backs Target `Re-evaluation [Role]`**: Even calling back from `Director Completed` (`Rows 248–255`) routes to **`Re-evaluation Staff / TC / Manager`** (not `In progress`).
3. **`CB3` No Cross-Function Call Back**: Enforce `!isCrossFunctionByDomain` across all roles (`IT` $\rightarrow$ `IT`, `FinOps` $\rightarrow$ `FinOps`).
4. **`CB4` `Pending Business Manager` Call Back**: Strictly restricted to **Manager** (`Rows 227–228`); blocked for Staff, TC, Director, and VP.
5. **`CB5` Precision Sibling Unbundling**: Staff/TC Call Back from `Manager Completed` leaves remaining siblings unchanged; Staff/TC/Manager Call Back from Director/`Director Completed`/VP moves remaining bundled siblings to **`Manager Completed`**; **Director** Call Back from VP moves remaining VP siblings to **`Director Completed`**.
6. **`CB6` Post-Completion Call Back Sibling Rule (Confirmed)**: When calling back a **`Completed`** (`822500008`) issue (target issue $\rightarrow$ `Re-evaluation [Caller Role]` — permitted even after Executive Report started or engagement Completed):
   - **Staff / TC / Manager** calls back `Completed` $\rightarrow$ remaining `Completed` siblings (across `IT` + `FinOps`) revert to **`Manager Completed`** (`822500003`) & engagement `iar_reportstatus` resets to `Audit Report Inprogress` (`822500001`).
   - **Director** calls back `Completed` $\rightarrow$ remaining same-function `Completed` siblings revert to **`Pending Director`** (`822500005`) & `iar_reportstatus` resets to `Audit Report Inprogress` (`822500001`).
   - **VP** calls back `Completed` $\rightarrow$ remaining same-function `Completed` siblings revert to **`Pending VP`** (`822500007`) & `iar_reportstatus` resets to `Audit Report Inprogress` (`822500001`).
7. **Confirmed Unbundling Cross-Function & Zero-Issue Edge Rules**:
   - **Dual-Function Partial Sign-Off + Unbundle**: While `IT` may be `Completed` and `FinOps` at Director/VP (`Audit Report Inprogress`), if any bundled finding unbundles back to Manager/TC/Staff (`Send To` backward or lower-tier `Call Back` from Director/VP), **both `IT` (including `Completed`) and `FinOps` bundled siblings** revert to **`Manager Completed`** (`822500003`) so Manager can re-bundle cleanly.
   - **VP `Send To (Director)` / Director `Call Back` from VP**: All bundled/VP-tier siblings (`Pending / In progress / Re-evaluation VP`, `Completed`) across **both `IT` and `FinOps`** (not scoped by function) revert to **`Director Completed`** (`822500020`), while any lower active-queue issues (`Staff`, `TC`, `Manager`, `Manager Completed`, `Pending Business Manager`) from a single-issue `Add / Pull / Send-To-VP` remain untouched until Manager Calls Back and bundles all issues via `Manager Completed` $\rightarrow$ `Submit to Director`.
   - **All Issues `Excluded` (`0` Active Issues)**: Report-level actions stay disabled until at least 1 active issue is Added or Included.

---

## 9. Stream 7 — Management Response On Behalf (`Rows 18–166`) ✅ Finalized

### 9.1 Status & Role Permissions Matrix (`media_1797427375533_445c5775.jpg`)
- **All 5 Tiers Authorized on Same Function (`IT` $\rightarrow$ `IT`, `FinOps` $\rightarrow$ `FinOps`)**:
  - **Staff, TC, Manager**: Can both **Add** (when empty) and **Edit** (when populated) Business Management Response on behalf within their active queue (`In progress [Role]`, `Pending [Role]`, `Re-evaluation [Role]`), plus **Manager** on **`Pending Business Manager`** (`MR1` — routes to `Pending Manager` / `In progress Manager` upon response save).
  - **Director & VP**: Can **ONLY Edit** an existing Business Management Response (`Rows 131–132, 165–166`). **Director & VP CANNOT Add** a missing Management Response (`MR2`: disabled with informational banner explaining Management Response must originate from Business or Manager before report submission).
- **Mandatory Audit Team Justification**: Entering or editing a response on behalf requires `Reason to add/update Management Response` (`iar_businessmanagementreason`).

| Matrix Rows | Actor Role | Current Status (In Queue) | Issue Function (Must Match) | Permitted Action(s) | New Status | New Function |
| :--- | :--- | :--- | :---: | :--- | :--- | :---: |
| `18–21` | **IT / FinOps Staff** | `Pending / In progress / Re-eval Staff` | Same (`IT` / `FinOps`) | **Add & Edit Management Response** | **`In progress Staff`** *(from Pending/In progress)* | Same |
| `55–58` | **IT / FinOps TC** | `Pending / In progress / Re-eval TC` | Same (`IT` / `FinOps`) | **Add & Edit Management Response** | **`In progress TC`** *(from Pending/In progress)* | Same |
| `95–98` | **IT / FinOps Manager** | `Pending / In progress / Re-eval Manager` + `Pending Business Manager` | Same (`IT` / `FinOps`) | **Add & Edit Management Response** | **`In progress Manager`** *(from Manager & Pending Business Manager!)* | Same |
| `131–132` | **IT / FinOps Director** | `Pending / In progress / Re-eval Director` | Same (`IT` / `FinOps`) | **Edit Existing Response Only** *(Add blocked)* | **`In progress Director`** | Same |
| `165–166` | **IT / FinOps VP** | `Pending / In progress / Re-eval VP` | Same (`IT` / `FinOps`) | **Edit Existing Response Only** *(Add blocked)* | **`In progress VP`** | Same |

### 9.2 Finalized Rules (`MR1`–`MR3`)
- **`MR1` `Pending Business Manager` On-Behalf Entry**: Allowed for **Audit Manager** (same function); saving the response transitions `Pending Business Manager` directly into **`In progress Manager`** (`822500012`), where Manager now has **both** **`Submit Issue`** (`Manager Completed`) and optional **`Submit to Business`** (`Pending Business Manager`) if Business auditee confirmation is still desired.
- **`MR2` Director / VP Cannot Add Response + Report Submission Invariant**:
  - Director & VP can **Edit** an existing Management Response, never **Add** a missing one (when empty, render an explicit informational notice instead of an Add control).
  - Manager's report-level **`Submit to Director`** strictly requires **every active issue to be `Manager Completed`** (no issue at `Pending Director` / `In progress Director` / `Director Completed` / `Pending VP` / `In progress VP`; if Director/VP created or pulled an issue earlier, Manager must **Call Back** first before submitting the whole report).
- **`MR3` Informational Notice Instead of Silently Hiding**: Both in [CreateIssueDialog.tsx](file:///d:/IAR/src/modules/reporting/components/CreateIssueDialog.tsx) (when creating cross-function, or when Director/VP creates an issue) and in [FindingWorkpaperCard.tsx](file:///d:/IAR/src/modules/reporting/components/FindingWorkpaperCard.tsx) (when Director/VP sees empty Management Response or cross-function viewer views Business Response), keep the section/control context visible with a clear **informational remarks notice** explaining why On-Behalf Add/Edit is restricted rather than silently hiding it.

---

## 10. Stream 8 — Report-Level Actions (`Submit to Director`, `Submit to VP`, `Sign Off`) ✅ Finalized

### 10.1 Report-Level Status Matrix (`media_1797428479878_3833bebe.png`)
| Matrix Rows | Actor Role | Current Status Gate | Issue Scope | Action | New Status |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `119, 120` | **IT / FinOps Manager** | **ALL active issues across both `IT` & `FinOps`** = `Manager Completed` (`822500003`) | Entire Report (`IT` + `FinOps`) | **`Submit to Director`** | **`Pending Director`** (`822500005`) |
| `153, 154` | **IT / FinOps Director** | **ALL active issues in caller's `Function`** = `Pending / In progress / Re-evaluation Director` or `Director Completed` | **Caller's Function Only** (`IT` or `FinOps`) | **`Submit to VP`** *(optional if 0 Critical in that function; mandatory if $\ge 1$ Critical in that function)* | **`Pending VP`** (`822500007`) |
| `153, 154` | **IT / FinOps Director** | **ALL active issues in caller's `Function`** = `Pending / In progress / Re-evaluation Director` or `Director Completed` | **Caller's Function Only** (`IT` or `FinOps`) | **`Sign Off`** *(ONLY if **0 Critical** active issues in caller's function)* | **`Completed`** (`822500008`) |
| `167, 174` | **IT / FinOps VP** | **ALL active issues in caller's `Function`** = `Pending / In progress / Re-evaluation VP` | **Caller's Function Only** (`IT` or `FinOps`) | **`Sign Off`** | **`Completed`** (`822500008`) |

- **Criticality Rule**:
  - **0 Critical Active Issues**: Audit Director has **both** **`Sign Off`** (`Completed`) **AND** **`Submit to VP`** (`Pending VP`) enabled.
  - **$\ge 1$ Critical Active Issues**: Director **cannot Sign Off** (`Sign Off` disabled with tooltip) and must use **`Submit to VP`**.

### 10.2 Finalized Rules (`RL1`–`RL3`) & `RL4` Edge Check
1. **`RL1` Expanded Stage Checks**: Report-level buttons for Director and VP evaluate across **`Pending` + `In progress` + `Re-evaluation`** (+ **`Director Completed`** for Director), so editing, saving, pulling, or recalling no longer hides report buttons.
2. **`RL2` Remove Director `Submit to Business`**: Remove Director's report-level `Submit to Business` button and `!hasBusinessResponses` lockout in `AuditReportHeaderToolbar`.
3. **`RL3` Cross-Function Manager Bundling vs. Function-Wise Director & VP**:
   - **Manager (`Submit to Director`)**: Operates **across both functions** — enabled only when EVERY active issue across both `IT` and `FinOps` is **`Manager Completed`** (`822500003`), transitioning all of them to `Pending Director`.
   - **Director & VP (`Submit to VP`, `Sign Off`)**: Operate strictly **function-wise** (`IT` Director / `IT` VP evaluates and transitions ONLY **`IT`** active issues; `FinOps` Director / `FinOps` VP evaluates and transitions ONLY **`FinOps`** active issues; criticality VP-escalation is also evaluated per function's issues!).
   - **Audit Report Final Completion (`iar_reportstatus`)**: When only one function (`IT` OR `FinOps`) signs off while the other function still has incomplete active issues, those signed-off issues become `Completed` while the engagement remains `Audit Report Inprogress` (`822500001`). **Only when ALL active issues across BOTH `IT` and `FinOps` reach `Completed`** does the Audit Report itself transition to completed (`Executive Report Inprogress` / `Audit Report Completed`) and fire the completion milestone.
4. **`RL4` Mandatory Manager-Completed Field Guardrails at Report Level (Confirmed)**:
   - Both **`Submit to VP`** and **`Sign Off`** (for Director and VP) strictly validate that **every active issue in the caller's function** has all `Manager Completed` mandatory fields populated (`Test Procedure`, `Function`, `Original Issue`, 5 narrative AI fields, `SOX Reportable != TBD`, `Criticality != TBD`, `Accountable Contact`, `Management Response`, `Agreed Remediation Date`, `Process Area`, non-past dates).
   - If any mandatory field is missing on any active issue in that function, **block `Submit to VP` / `Sign Off`** and surface which finding(s)/field(s) are incomplete so partial findings can never be escalated or sealed.

---

## 11. Stream 9 — Additional Workflow & UI Items (`Not My Function`, `Re-evaluation`, `Workflow Graph`) ✅ Finalized

### 11.1 `Mark Not My Function` (`toggleIssueFunction`)
- **Target Status (`2.1`)**: Switches `IT` $\leftrightarrow$ `FinOps` and routes directly to **`Pending Staff`** (`822500000`) assigned to target function's Staff Auditor.
- **Eligibility (`2.2`)**: In addition to active queue stages (`Pending`, `In progress`, `Re-evaluation`), same-function reviewers CAN trigger `Mark Not My Function` on **`Manager Completed`** (`Manager`) and **`Director Completed`** (`Director`). **NOT applicable once the finding/Audit Report is `Completed`** (`822500008`, including after VP/Director sign-off).
- **Sibling Unbundling (`2.3`)**: Whenever triggered at report-level stages (`Director`, `Director Completed`, `VP`), remaining bundled siblings revert to **`Manager Completed`** (`822500003`) and `iar_reportstatus` resets to `Audit Report Inprogress` (`822500001`).

### 11.2 `Re-evaluation` Stage Behavior (`RE1`)
- **Save & Auto-Save Transition (`3.1`)**: Editing & clicking **`Save`** (or triggering `Auto-Save`) while in **`Re-evaluation [Role]`** transitions the issue to **`In progress [Role]`** (`In progress Staff / TC / Manager / Director / VP`).
- **Call Back Restriction (`3.2`)**: Reviewers **CANNOT Call Back** any issue whose current status is **`Re-evaluation [Role]`** (same as Pull Issue; only the active `Re-evaluation` queue owner can act via `Save`, `Submit`, `Send To`, `Exclude`, `Not My Function`, or `Add/Edit Management Response`).

### 11.3 Issue-Level & Report-Level `Workflow Graph` ([WorkflowModal.tsx](file:///d:/IAR/src/modules/reporting/components/WorkflowModal.tsx))
1. **`WG1` New Status Mapping (`4.1`)**: Support **`In progress Director`**, **`In progress VP`**, **`Director Completed`**, and **`Manager Completed`** accurately in `resolveIssueStageStatuses` (`L191–327`) without legacy `Ready for Director Submission` labels.
2. **`WG2` Direct Upper-Tier Origin & Optional Director Sign-Off (`4.2`)**: Update `inferIssueOriginTier` (`L149–184`) to recognize findings created directly by **Director** or **VP** (`Pending/In progress Director/VP`), and fix Director log inspection (`dirLog`) so **Director optional Sign-Off (0 Critical)** shows `✓ Completed` / `✓ Signed Off` cleanly (and `Submit to VP` shows `Pending VP`).
3. **`WG3` Function-Wise Report Workflow Graphs (`4.3`)**: At Report level (`WorkflowModal`), render **two independent function-wise workflow graphs (`IT Audit Report Workflow` & `FinOps Audit Report Workflow`)**, reflecting Manager cross-function bundling and independent `IT` / `FinOps` Director & VP completion (`RL3`).

---

## 12. Consolidated Implementation & Verification Plan

All 9 workflow modification streams are documented and aligned in [AUDIT_WORKFLOW_MODIFICATION_CODE_CHANGES.md](file:///d:/IAR/docs/AUDIT_WORKFLOW_MODIFICATION_CODE_CHANGES.md).
- **Pre-Implementation Prerequisite ✅ Complete**: Live Dataverse `iar_issuestatus` (`Iar_issuesesModel.ts`) refreshed with `822500018: 'In progress Director'`, `822500019: 'In progress VP'`, and `822500020: 'Director Completed'`.
- **Execution**: Implement stream by stream, run unit/functional verification scenarios across `CreateIssueDialog`, `AuditQueueView`, `AuditReportStudioView`, and `WorkflowModal`, and verify `npm run build` (`tsc -b && vite build`) passes cleanly at each milestone.
