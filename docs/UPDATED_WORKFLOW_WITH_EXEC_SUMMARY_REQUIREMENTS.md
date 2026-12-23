# Updated Workflow Requirements with Executive Summary (Living Document)
## IAR Module: Reporting — Combined Audit Report & Executive Summary Joint Workflow Specification

---

## 1. Document Control & Status

| Property | Value |
| :--- | :--- |
| **Document Title** | Updated Workflow Requirements with Executive Summary |
| **System Name** | Intelligent Audit Reporting (IAR) Platform |
| **Module Scope** | Reporting Module — Combined Audit Report & Executive Summary Workflow (`Manager` -> `Director` -> `VP` -> `Completed`), Function-Wise `IT` / `FinOps` Gate Rules, Joint Escalation / Send Back / Call Back / Pull / Sign-Off |
| **Related Specs** | [AUDIT_WORKFLOW_MODIFICATION_REQUIREMENTS.md](file:///d:/IAR/docs/AUDIT_WORKFLOW_MODIFICATION_REQUIREMENTS.md), [EXECUTIVE_SUMMARY_REQUIREMENTS.md](file:///d:/IAR/docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md), [FRD_REPORTING_MODULE.md](file:///d:/IAR/docs/FRD_REPORTING_MODULE.md), [DATAVERSE_SCHEMA_SPEC.md](file:///d:/IAR/docs/DATAVERSE_SCHEMA_SPEC.md) |
| **Current Phase** | ✅ All Requirements & Clarifications Finalized *(awaiting your sign-off to start code implementation)* |

### 1.1 Stream Tracker

| Stream | Scope | Requirements Status | Implementation Status | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Stream A — Function-Wise Manager, Director & VP Progression (`IT` vs `FinOps`)** | Issue-level & track-level Manager/Director/VP completion (`IT` vs `FinOps`), new `Submit` buttons | ✅ Finalized | ⏳ Pending | ⏳ Pending |
| **Stream B — Joint Audit Report + Executive Summary Package (`Director` & `VP`)** | Cross-report readiness gates (`Submit to Director`, `Submit to VP`), simultaneous transitions across both studios, **`is integrated` (`iar_isintegrated`)** gate | ✅ Finalized | ⏳ Pending | ⏳ Pending |
| **Stream C — VP Level, Sign-Off & Criticality Escalation** | Single `Sign Off` button -> `VP Completed` / `[IT/FinOps] VP Completed` -> joint `Completed`, optional Director `Sign Off` (`0 Critical`), VP-only `Push to TeamMate` | ✅ Finalized | ⏳ Pending | ⏳ Pending |
| **Stream D — Reverse Transitions & Impact Matrix** | `Call Back` + Exec Regen (`Staff` reset), `Send To`, `Pull`, `Add Issue`, `Not My Function`, VP <-> Director mirror revert | ✅ Finalized | ⏳ Pending | ⏳ Pending |
| **Stream E — Zero-Issue Audits, Dataverse Choices & Audit Queue Display** | Zero-issue bypass, new Dataverse Choice options + `iar_isintegrated`, `iar_reportstatus` lifecycle, Audit Queue pills & counts | ✅ Finalized | ⏳ Pending | ⏳ Pending |

---

## 2. Core Architectural Highlights

1. **Function-Wise Director & VP Progression (`IT` vs `FinOps`)**:
   - Director and VP review/completion progression runs **by function (`IT` and `FinOps`)**, not across both functions together.
   - Audit Report tracks this **using existing issue-level statuses (`iar_issuestatus`) + `iar_function`** (no new separate IT/FinOps report-level status columns needed on Audit Report).
   - Executive Summary tracks function-wise progression across dedicated per-function workflow states (`IT` workflow and `FinOps` workflow).
2. **Joint Audit Report + Executive Summary Package at Director & VP Levels**:
   - Lower tiers (`Staff` -> `TC` -> `Manager` completion) proceed on independent tracks per report.
   - Once reports jump to **`Director`** and **`VP`** levels, **Audit Report and Executive Summary move and are reviewed together as a combined package** (never two separate sequential Director/VP approval cycles).

---

## 3. Detailed Audit Report Workflow Rules (`Manager` -> `Director` -> `VP`)

1. Issues are submitted to the respective **`IT` or `FinOps` Manager**.
2. Each Manager reviews the issues assigned to their function (`IT Manager` reviews `IT` issues; `FinOps Manager` reviews `FinOps` issues).
3. Upon clicking **Submit** at the issue level, the respective issue transitions to **`Manager Completed`**.
4. This continues until **all active issues across the applicable functions** reach **`Manager Completed`**.
5. Before enabling Director submission, the system must also verify that the **Executive Summary has completed the required Manager-level reviews** (`IT Manager Completed` / `FinOps Manager Completed` as applicable).
6. **Only when BOTH conditions are satisfied** (all applicable Audit Report issues = `Manager Completed` **AND** required Executive Summary Manager reviews completed) does the **`Submit to Director`** button become active.
7. Clicking **`Submit to Director`** from **either report** (`Audit Report` or `Executive Summary`) moves the **complete package** to the Director level:
   - **Action Ownership**: Once all required Manager conditions are met across Audit Report & Executive Summary, **either Manager** (`IT Manager` or `FinOps Manager`) can click **`Submit to Director`** from either studio.
   - **Audit Report issues**: transition to **`Pending Director`**.
   - **Executive Summary**: transitions to **`Pending IT Director`** (for IT workflow) and **`Pending FinOps Director`** (for FinOps workflow) as applicable.
8. The **`Submit to Director`** button MUST remain **disabled** if even one required Audit Report issue or Executive Summary Manager review is incomplete (including if Executive Summary is still `Not Started` or still in `Staff` / `TC` / `Pending Manager` stages).
9. Once the complete package is submitted from the Manager level, Audit Report issues reside in the **Director queue**.
10. **`IT Director`** and **`FinOps Director`** review the issues belonging to their respective functions.
11. **New Report-Level `Submit` Button for Director (`IT` / `FinOps`)**:
    - Introduce a **new report-level `Submit` button** for the Director tier (existing `Submit to VP` and `Sign Off` buttons are insufficient for per-function Director completion).
    - When **`IT Director`** clicks **`Submit`**, **only issues belonging to the `IT` function** move to **`Director Completed`**.
12. Similarly, when **`FinOps Director`** clicks **`Submit`**, **only `FinOps` issues** move to **`Director Completed`**.
13. Submitting one function's Director review **MUST NOT** alter the status of issues belonging to the other function.
14. **Send to VP Requirement (4-Condition Gate for Integrated Engagement)**:
    - Before enabling VP submission, the system must verify **all four** Director completion conditions across the integrated engagement:
      1. **Audit Report — IT**: IT Director review completed *(all active IT issues in `Director Completed`)*.
      2. **Audit Report — FinOps**: FinOps Director review completed *(all active FinOps issues in `Director Completed`)*.
      3. **Executive Summary — IT**: IT Director review completed *(`IT Director Completed`)*.
      4. **Executive Summary — FinOps**: FinOps Director review completed *(`FinOps Director Completed`)*.
    - **Only after all four conditions are met** should the complete package become eligible for **`Submit to VP`** (for single-function / subset cases, only applicable functions apply; awaiting details if single-function vs integrated differs).
15. *(Included in 4-condition gate above — Executive Summary Director reviews across applicable functions completed before VP submission.)*
16. **Only when all four integrated conditions are satisfied** does the **`Submit to VP`** action become active.
17. **No New Report-Level Function Columns on Audit Report**:
    - The Audit Report continues to maintain **issue-level statuses** (`iar_issuestatus`). Separate IT and FinOps report-level status columns are **not** required on Audit Report; function-wise completion is derived from the statuses of issues belonging to each function (`IT` vs `FinOps`).

### 3.1 Audit Report Status Transitions Captured

| Trigger / Action | Previous Status | New Status | Scope |
| :--- | :--- | :--- | :--- |
| Manager starts reviewing / editing issue | `Pending Manager` | `In Progress Manager` | Target issue |
| Manager submits at issue level | `Pending Manager` / `In Progress Manager` | `Manager Completed` | Target issue |
| Report-level **`Submit to Director`** *(clicked from either Audit Report or Exec Summary when both reports are Manager-ready)* | `Manager Completed` | `Pending Director` | All active issues in package *(+ moves Exec Summary to `Pending IT Director` / `Pending FinOps Director`)* |
| Respective Function Director clicks new report-level **`Submit`** | `Pending Director` / `In Progress Director` | `Director Completed` | Only issues matching that Director's function (`IT` or `FinOps`); other function untouched |
| Report-level **`Submit to VP`** *(when all 4 conditions across both Audit Report issues & Exec Summary Director reviews are complete)* | `Director Completed` | `Pending VP` | All active issues in package *(+ moves Exec Summary to `Pending IT VP` / `Pending FinOps VP`)* |
| Respective Function VP completes review *(while other function / report VP approval is still pending)* | `Pending VP` / `In Progress VP` | `VP Completed` | Only issues matching that VP's function (`IT` or `FinOps`); other function untouched |
| Final **`Sign Off`** *(when all applicable VP approvals across Audit Report IT/FinOps & Exec Summary IT/FinOps are completed)* | `VP Completed` | `Completed` | Complete integrated package (`Audit Report` + `Executive Summary`) |

---

## 4. Detailed Executive Summary Workflow Rules (`Manager` -> `Director` -> `VP`)

1. The Executive Summary reaches the respective **`IT Manager`** and **`FinOps Manager`** queues after TC-level submission.
2. Both Managers review the Executive Summary independently for their function.
3. **New Manager `Submit` Button (Separate from `Submit to Director`)**:
   - Introduce a new **`Submit`** button for Manager-level completion (distinct from the **`Submit to Director`** button).
   - When the **`IT Manager`** clicks **`Submit`**, the IT workflow status changes to **`IT Manager Completed`**.
4. When the **`FinOps Manager`** clicks **`Submit`**, the FinOps workflow status changes to **`FinOps Manager Completed`**.
5. Completion of one function **MUST NOT** automatically complete the other function's review.
   - Once `IT Manager` (or `FinOps Manager`) clicks **`Submit`** -> **`IT Manager Completed`** (or **`FinOps Manager Completed`**), that track is **locked / read-only** from further edits unless a **Call Back** is performed.
6. Once all required Manager reviews in Executive Summary are completed, the system verifies whether **all applicable Audit Report issues** are also in **`Manager Completed`** status.
7. The **`Submit to Director`** button becomes active **only after both reports** satisfy their Manager completion conditions.
8. Clicking **`Submit to Director`** moves **both reports** to the Director queue (`Pending Director` on Audit issues; `Pending IT Director` / `Pending FinOps Director` on Executive Summary).
9. The **`Submit to Director`** button **MUST NOT** activate based solely on completion of one function where reviews from both functions are mandatory.
10. An additional **`Submit`** button MUST also be introduced at the **Director level** (matching the new **`Submit`** button pattern introduced at the Manager level).
11. The new **`Submit`** button introduced at the Manager level is likewise available at the **Director level**.
12. The Executive Summary reaches the Director queue with **separate `IT` and `FinOps` workflow statuses**.
13. Each Director (`IT Director`, `FinOps Director`) reviews the Executive Summary for their respective function.
14. When the **`IT Director`** clicks **`Submit`**, the IT workflow changes to **`IT Director Completed`**.
15. When the **`FinOps Director`** clicks **`Submit`**, the FinOps workflow changes to **`FinOps Director Completed`**.
16. Completion of one function **MUST NOT** automatically complete the other.
17. Once **all applicable Director reviews are completed for BOTH reports** (`Director Completed` for Audit Report issues across applicable functions + `IT Director Completed` / `FinOps Director Completed` for Executive Summary), the **`Submit to VP`** button becomes active.
18. Clicking **`Submit to VP`** moves **both** the Audit Report and Executive Summary to the **VP queue**.

### 4.1 Executive Summary Status Transitions Captured

| Function | Before Submission | After Submission | Trigger |
| :--- | :--- | :--- | :--- |
| **IT** | `Pending IT Manager` | `IT Manager Completed` | IT Manager clicks **`Submit`** |
| **FinOps** | `Pending FinOps Manager` | `FinOps Manager Completed` | FinOps Manager clicks **`Submit`** |
| **IT** | `Pending IT Director` | `IT Director Completed` | IT Director clicks **`Submit`** |
| **FinOps** | `Pending FinOps Director` | `FinOps Director Completed` | FinOps Director clicks **`Submit`** |
| **IT** | `Pending IT VP` | `IT VP Completed` | IT VP completes IT Exec Summary review *(must not trigger final sign-off if FinOps / Audit Report VP approvals are pending)* |
| **FinOps** | `Pending FinOps VP` | `FinOps VP Completed` | FinOps VP completes FinOps Exec Summary review *(must not trigger final sign-off if IT / Audit Report VP approvals are pending)* |

---

## 5. VP-Level Workflow and Final Sign-Off Rules

The VP-level approval process follows the **same function-wise dependency principle** as the Send to VP requirement. Sign-off / completion from VP of **both functions** (across both reports) is required to consider the report finally signed off:

1. Both reports reach the **VP queue** (`Pending VP` for Audit Report issues; `Pending IT VP` / `Pending FinOps VP` for Executive Summary) after completion of all required Director reviews.
2. The respective **`IT VP`** and **`FinOps VP`** review the reports for their functions.
3. For **integrated audits**, both functions (`IT` and `FinOps`) must provide their required VP approvals.
4. **Single `Sign Off` Button at VP Tier (`VP Completed` -> `Completed`)**:
   - Only **one** action button (`Sign Off`) is needed per report at VP tier (no separate `Submit` + `Sign Off` buttons at VP).
   - **Audit Report**: Clicking `Sign Off` as `IT VP` (or `FinOps VP`) while any other VP approval (the opposite function on Audit Report or Executive Summary, or same-function Executive Summary) is still pending transitions **only that function's issues** to **`VP Completed`** (`822500021`) and locks them from editing.
   - **Executive Summary**: Clicking `Sign Off` as `IT VP` (or `FinOps VP`) while any other VP approval is still pending transitions **only that function track** to **`IT VP Completed`** / **`FinOps VP Completed`** and locks that track.
   - **Final Approval Completion**: When the **last pending VP approval** clicks `Sign Off` (completing all 4 conditions for Integrated with issues; both Audit & Exec for single-function with issues; all applicable Exec VP approvals for Zero-Issue), that final `Sign Off` atomically transitions **both reports** to **`Completed`** (`iar_issuestatus = 822500008`, Exec Summary tracks = `Completed`, `iar_execstatus = 3`) and sets engagement **`iar_reportstatus = 822500003` (`Completed`)**.
5. **`Push to TeamMate` & Engagement `iar_reportstatus` Lifecycle**:
   - **`Push to TeamMate`**: Remains a **VP-only** action (on Executive Summary Studio) unlocked **only after the entire joint package reaches Final `Completed` state**; **any function's VP** (`IT VP` or `FinOps VP`) can click it to permanently seal both reports.
   - **`iar_reportstatus` Lifecycle**:
     - With Audit Issues (`>= 1`): Stays **`Audit Report Inprogress`** (`822500001`) through Manager, Joint Director, and Joint VP review (skipping `Audit Report Completed` `822500004`), then moves directly to **`Completed`** (`822500003`) on final Joint Sign-Off.
     - Zero-Issue Audits (`0` Active Issues): Uses **`Executive Report Inprogress`** (`822500002`) -> **`Completed`** (`822500003`).

### 5.1 Integrated vs. Function-Specific Classification (`is integrated` Column)

To deterministically identify whether an engagement is **Integrated** or **Function-Specific**:
- **New Engagement Column**: Add Boolean column **`is integrated`** *(logical name e.g. `iar_isintegrated`)* on **`iar_engagementses`**, populated via **Power Automate** from upstream/engagement classification.
- **Integrated Audit (`is integrated = Yes / true`)**:
  1. **Both `IT` and `FinOps` workflows must be maintained** across the engagement (both Executive Summary and Audit Report).
  2. **Both functions must independently complete** their required reviews at each gate (`Manager`, `Director`, `VP`).
  3. **Both Functions Required When Audit Issues Exist (`> 0` Active Issues)**: If an integrated engagement has at least 1 Audit issue overall (`> 0`) and one function (`IT` or `FinOps`) has **0 active Audit issues**, **`Submit to Director` stays blocked at the Manager level** (cannot progress until both `IT` and `FinOps` have active issues completed, unless all issues are excluded so it becomes a Zero-Issue audit).
  4. **The package must NOT progress** (`Submit to Director`, `Submit to VP`) until the required approvals from **both** functions are received.
  5. **Final sign-off requires VP approval from both `IT VP` and `FinOps VP`** (system must not consider the package fully signed off until both VPs have provided their sign-offs).
  6. **Zero-Issue Integrated Engagement (`0` Active Audit Issues Overall)**: If an engagement has **0 active Audit Report issues** in total, the Audit Report check is skipped completely — `Submit to Director`, `Submit to VP`, and `Sign-Off` evaluate **only Executive Summary** (still requiring both `IT` and `FinOps` workflows when `is integrated = Yes`).
- **Function-Specific Audit (`is integrated = No / false`)**:
  - Single function (`IT` or `FinOps`) is identified deterministically from **`iar_securityassignmentses` -> `iar_tmroleses.iar_logickey`** (existing LogicKey role mapping).
  - Follows only that single function's workflow across Executive Summary and Audit Report gates (`Submit to Director`, `Submit to VP`, `Sign-Off`). If 0 active Audit issues exist, Audit Report check is skipped and Executive Summary follows only that single function.

### 5.2 Director Tier Actions (`Submit`, `Submit to VP`, & Optional `Sign Off`)
1. **Two Separate Per-Report Director `Submit` Buttons**:
   - In **Audit Report Studio**, Director **`Submit`** advances only that Director's function issues (`Pending/In progress Director` -> `Director Completed`).
   - In **Executive Summary Studio**, Director **`Submit`** advances only that Director's function track (`Pending IT/FinOps Director` -> `IT/FinOps Director Completed`, locked from further edits unless called back).
2. **Who Can Submit to VP / Sign Off**:
   - Once all applicable Director conditions (`IT` + `FinOps` for Integrated; single function for Function-Specific) are completed across both Audit Report & Executive Summary, **anyone on the Director list** (`IT Director` or `FinOps Director`) can click **`Submit to VP`** (or **`Sign Off`** when `0 Critical`) from either studio to advance the complete package.
3. **Optional `Submit to VP` vs `Sign Off` (`0 Critical` Rule)**:
   - If **`>= 1 Critical` issue** exists anywhere in the engagement, **`Submit to VP` is mandatory** and Director **`Sign Off` is disabled**.
   - If **`0 Critical` issues** exist, **`Submit to VP` is optional** and Director **`Sign Off`** is enabled once all applicable Director reviews across both reports are completed — signing off **both Audit Report and Executive Summary together** to `Completed`.

### 5.3 Scenario: Issue Callback, Reverse Transitions, Pull Forward & Exec Regeneration

1. **Distinction Between Call Back Alone vs. Content-Affecting Regeneration**:
   - **Call Back Alone (No Content Change Affecting Exec Summary)**:
     - Does **NOT** reset Executive Summary down to Staff (`Pending Staff`).
     - Reverts Executive Summary **only to the tier matching the callback/unbundling stage** (e.g., **`[IT/FinOps] Manager Completed`** when reverted below Director) because the callback may only edit non-Executive fields.
   - **Executive Summary Regeneration (When Issue Edits Affect Exec Content)**:
     - Because shared Executive Summary sections (e.g., `Objective`) synthesize findings across both functions, regenerating Executive Summary resets **BOTH `IT` and `FinOps` Executive Summary workflows (for Integrated audits; or the single active function for Function-Specific audits) back to `Pending [IT/FinOps] Staff`**!
     - Once regenerated, Executive Summary must re-clear the entire hierarchy (`Staff` -> `TC` -> `Manager` -> `Director` -> `VP`), and **package progression remains blocked** until both reports satisfy all submission conditions.
2. **Bidirectional Joint Stage Sync on Reverse Actions (`Call Back` / `Send To` Backward / `Add Issue` / `Not My Function`)**:
   - **Audit Report -> Executive Summary**: Whenever an Audit Report callback, backward `Send To`, late `Add Issue`, or `Not My Function` unbundles the report below Director (reverting Audit siblings to `Manager Completed`), **Executive Summary tracks also revert to `[IT/FinOps] Manager Completed`**.
   - **Executive Summary -> Audit Report**: Whenever an Executive Summary `Call Back` or backward `Send To` moves an Executive track below Director, **all Audit Report issues also revert back to `Manager Completed` (`822500003`)**.
3. **Pull Forward (`Pull Issue` / `Pull Summary`)**:
   - Higher tiers (`Manager`, `Director`, `VP`) may pull a lower-tier Audit issue or Executive track forward into their own **`In Progress [Role]`** state **without unbundling** sibling items.
   - If an issue is pulled above Manager directly (bypassing `Manager Completed`), `Submit to Director` remains blocked until Manager calls that item back (`Call Back`) and re-submits it cleanly for report bundling.
4. **VP -> Director Revert (`VP Send To Director` / `Director Call Back from VP`)**:
   - **Audit Report Initiated (`IT Director` calls back `IT-1` from VP, or `VP` sends `IT-1` to Director)**:
     - Target called-back / sent-back issue (`IT-1`) -> **`Pending Director`** / **`Re-evaluation Director`**.
     - **Same-function siblings** (e.g. `IT-2`) **and other-function siblings** (`FinOps` issues) -> **`Director Completed`** (`822500020`).
     - **Executive Summary** mirrors by function: called-back function (`IT`) -> **`Pending IT Director`**, other function (`FinOps`) -> **`FinOps Director Completed`**.
   - **Executive Summary Initiated (`IT Director` calls back `IT` Exec Summary from VP, or `VP` sends `IT` track to Director)**:
     - Target Executive track (`IT`) -> **`Pending IT Director`** / **`Re-evaluation IT Director`**; other Executive track (`FinOps`) -> **`FinOps Director Completed`**.
     - **Audit Report `IT` issues** -> **`Pending Director`** (returning with Exec IT to Director review), while **`FinOps` Audit issues** -> **`Director Completed`** (`822500020`).

### 5.4 Confirmations & Edge Cases Resolved (Decisions 1–4)

1. **`Complete Both Functions` Removed for Integrated Audits**:
   - Remove/hide the `"Complete Both Functions"` button on Executive Summary Studio for Integrated engagements so `IT` and `FinOps` always complete their reviews and Sign-Offs independently.
2. **Forward `Send To` Allowed (Does Not Satisfy Bundling Gates)**:
   - Lower tiers (`Staff`/`TC`/`Manager`) may still trigger forward **`Send To`** (e.g. `TC -> Director`, `Manager -> VP`) on both Audit Report and Executive Summary (`Re-evaluation Director` / `Re-evaluation VP`).
   - However, because `Re-evaluation [Director/VP]` does **not** satisfy `Manager Completed` / `[IT/FinOps] Manager Completed` (or `Director Completed`), **package gates (`Submit to Director`, `Submit to VP`, `Sign Off`) remain blocked** until the skipped Manager (or Director) manually **`Calls Back`** that item, reviews it, and completes it to `Manager Completed` / `Director Completed` for joint submission.
3. **Unbundling Non-Promotion Safety Guard**:
   - During bidirectional unbundling (reverting from Director/VP below Director -> `Manager Completed`), **only** items currently at or above Director (`Pending/In Progress/Re-evaluation/Completed Director`, `VP`, or `Completed`) revert to `Manager Completed`.
   - Any sibling issue or Executive track still in `Not Started`, `Staff`, `TC`, or `Pending/In Progress Manager` (e.g., when someone used `Send To -> Director` early before `Submit to Director`) remains at its lower stage and is **never** auto-promoted to `Manager Completed`.
4. **Multi-Function / Dual-Role Users**:
   - If the same user holds roles in **both `IT` and `FinOps`** on the engagement (e.g., `IT Director` & `FinOps Director`, or `IT VP` & `FinOps VP`), the UI grants cumulative access across **both** functions so they can work on and submit/sign off whichever function(s) they hold.
5. **`Exclude` & `Include` Unbundling + Queue Ownership Guard**:
   - Exclude/Include is strictly restricted to the **current active queue owner** (e.g., `Director` can exclude/include when in the Director queue; if `TC` wants to exclude/include a higher-tier issue, `TC` must **Call Back** first to bring it into TC queue).
   - **Excluding** an active issue (specifically when excluding the last remaining issue of a function on an Integrated engagement while `> 0` issues remain in the other function) or **Including** a previously excluded issue while at `Director` / `VP` / `Completed` **unbundles** bundled Audit siblings & Executive Summary tracks back to **`Manager Completed`** / **`[IT/FinOps] Manager Completed`** (and `iar_reportstatus` -> `822500001`). *(If excluding leaves `0` active issues overall, Zero-Issue rules apply.)*
6. **Missing Role Assignments Cascade / Skipping Rules (TeamMate `iar_securityassignmentses`)**:
   - **Lower-Tier Missing (`Staff` missing -> `Pending TC`)**: On Executive Summary drafting or regeneration, if `Staff` is unassigned on a track, it starts cleanly at the lowest assigned tier (`Pending TC` -> `Manager` -> etc.).
   - **Missing `Director` (`Skip to VP` / `Director Completed` Hold)**:
     - If **neither** function has an assigned Director, package skips straight to **`VP`** (`Pending [IT/FinOps] VP`).
     - If **ONLY one function** is missing a Director on an Integrated engagement *(e.g., `IT Director` exists, `FinOps Director` is missing)*: upon `Submit to Director`, **`FinOps`** enters **`FinOps Director Completed`** (`Director Completed` on FinOps Audit issues) directly so it waits cleanly for `IT Director`, rather than jumping to VP ahead of IT.
   - **Director / VP Completion Editing Lock**:
     - Once a function clicks **`Submit`** (`Director Completed` / `[IT/FinOps] Director Completed`) or partial VP **`Sign Off`** (`VP Completed` / `[IT/FinOps] VP Completed`), editing is **locked** on that function's issues / Exec track — **`Call Back` is required before making edits**. Directors can click **`Submit`** directly from `Pending Director`, `In Progress Director`, or `Re-evaluation Director`.
   - **Missing `VP` on All Applicable Functions**: If no `VP` is assigned, **Director submission/sign-off itself serves as the final upper approval** (`Completed` at Director level).
   - **Missing `VP` on Only One Function in Integrated Audit (`e.g., IT VP assigned, FinOps VP missing`)**:
     - **`FinOps Director`'s review/submission (`FinOps Director Completed`) itself counts as FinOps's final upper submission** (so FinOps does not stall waiting for a non-existent `FinOps VP`).
     - When **`IT VP`** completes final **`Sign Off`**, both `IT` and the non-VP `FinOps` function automatically transition to **`Completed`** (`822500008` / `16`) together.
7. **Executive Summary Scope Fields (`a–d`) Validation Timing**:
   - Mandatory scope fields (`Assessment Period`, `Entity Sector`, `Entity Location`, `Metric`) are validated when `IT Manager` or `FinOps Manager` clicks the new **`Submit`** button to mark **`[IT/FinOps] Manager Completed`**.
8. **Post-Completion Call Back After Director `0 Critical` Direct Sign-Off**:
   - When an engagement with `0 Critical` issues is directly **`Signed Off` by Director** (`Completed`, pre-TeamMate seal) and a **Director** subsequently clicks **`Call Back`** from **`Completed`**, the target item becomes **`Re-evaluation Director`** (with siblings reverting to `Director Completed` / `[IT/FinOps] Director Completed`, and `iar_reportstatus` reverting from `822500003` -> `822500001` or `822500002` for 0-issue). Calling back as `Staff` / `TC` / `Manager` from `Completed` moves target to `Re-evaluation [Role]` and reverts bundled siblings + Exec tracks to `Manager Completed`.
9. **`Mark Not My Function` & Single-Function `Create Issue` Lock (`is integrated = No`)**:
   - **`Mark Not My Function`**: Disabled when `is integrated = No` (with a clear tooltip explaining why — single-function engagement has no opposite function workflow). Remains enabled when `is integrated = Yes` up through `VP Completed` (blocked only after final `Completed` / `Pushed to TeamMate`), triggering bidirectional unbundling to `Manager Completed` and Exec regeneration flag.
   - **`CreateIssueDialog` (`Add Issue`)**: When `is integrated = No`, `Function` (`IT` or `FinOps`) is automatically defaulted and locked to the engagement's single function, accompanied by an **info icon + tooltip/note** explaining why the other function cannot be selected. (Late `Add Issue` at `Director` / `VP` / `Completed` reverts `>= Director` Exec tracks + Audit siblings to `Manager Completed` and resets `iar_reportstatus` to `822500001`.)
10. **Approved Header Action Button Labels**:
   - Exact approved labels across studios: **`Submit`** *(per-function Manager / Director completion)*, **`Submit to Director`** *(package)*, **`Submit to VP`** *(package)*, and **`Sign Off`** *(Director optional `0 Critical` / VP completion & final Sign-Off)*.

### 5.5 Audit Queue Display & Action Rules
1. **`Status` Column (`iar_reportstatus`)**:
   - With Audit Issues (`>= 1`): Stays **`Audit Report Inprogress`** (`822500001`) across Manager, Joint Director, and Joint VP review (no separate `Audit Report Completed` step), then becomes **`Completed`** (`822500003`) -> **`Pushed to Teammate`**.
   - Zero-Issue Audits (`0` Active Issues): Uses **`Not Started`** -> **`Executive Report Inprogress`** (`822500002`) -> **`Completed`** (`822500003`) -> **`Pushed to Teammate`**.
2. **`Current Queue` Column (`IT` / `FinOps` Pills)**:
   - Displays function pills (`IT` / `FinOps`) according to `is integrated` / LogicKey, showing **`STF` / `TC` / `MGR` / `DIR` / `VP`** whenever **either** Audit Report OR Executive Summary in that function still has pending work at that tier.
   - Before issues are created (`Not Started`), displays the lowest assigned tier on the engagement (`STF`, or `TC` if Staff missing, or `MGR` if Staff & TC missing).
   - Clears only once both Audit Report and Executive Summary complete Final Sign-Off (`Completed`).
3. **`Action Issues` / `Active Issues` & Row Buttons**:
   - Shows numeric issue counts while **`Audit Report Inprogress`** (through Manager, Joint Director, Joint VP).
   - Shows **`-`** on **`Not Started`**, **`Executive Report Inprogress`**, **`Completed`**, and **`Pushed to Teammate`**.
   - Row action buttons (`Create Issue`, `Audit Report`, `Executive Summary` / `Work on Executive Summary`) remain unchanged.

### 5.6 Missing Role Fallback Cascade & Multiple Users Per Role

1. **Missing Role Fallback Cascade (Security Assignments)**:
   - **`Add Issue`**: Any assigned reviewer can still create an issue into **`Pending [Creator Role]`**.
   - **`Staff` Missing**: Workflows requiring Staff entry (e.g. Executive Summary initial queue / regeneration, `Not My Function` routing, Audit Queue `Not Started` display) start at **`Pending TC`** (or **`Pending Manager`** if both Staff & TC are missing).
   - **`TC` Missing**: `Staff` clicking **Submit** on Audit Report (`CreateIssueDialog` / Workpaper) or Executive Summary skips `Pending TC` and routes directly to **`Pending Manager`**.
   - **`Manager` Missing (`TC` / `Staff` Inherits Full Manager Workflow)**:
     - If `Manager` is unassigned on a function, **`TC` inherits the entire Manager workflow** on both Audit Report & Executive Summary:
       - `TC` holds **`Submit to Business`** (when Business Owner response needed).
       - `TC` holds Manager mandatory validations & **`Submit`** to mark issues **`Manager Completed`** (`822500003`) and Executive Summary **`[IT/FinOps] Manager Completed`**.
       - Once both reports reach Manager Completed, **`TC` itself holds `Submit to Director`**!
     - If **both `TC` and `Manager`** are unassigned on a function, **`Staff`** inherits those same full Manager duties (`Submit to Business`, `Submit -> Manager Completed`, and `Submit to Director`).
   - **`Director` / `VP` Missing**: Follows Decision #6 above (missing single-function Director -> `[IT/FinOps] Director Completed`; missing both Directors -> `Pending VP`; missing single-function VP -> Director approval acts as final upper submission and auto-completes on other VP's `Sign Off`; missing all VPs -> Director completes at Director level).
   - **`Send To` & `Pull` Filtering**: Unassigned role tiers are hidden/excluded from `Send To` target dropdowns and `Pull` options.

2. **Multiple Users Assigned to the Same Role + Function (`e.g., 2 IT Staff, 2 IT TCs, 2 IT Managers`)**:
   - **Shared Queue Permissions & Single Approval**: Any user assigned to the active `(Role, Function)` in `iar_securityassignmentses` can view, edit, `Save`, `Submit`, `Call Back`, `Exclude`, `Include`, and `Sign Off` (only **one** user's approval/submission is needed to clear that queue, even if User A already moved it to `In Progress`). Locking (`iar_lockedby`) still protects against concurrent editing.
   - **Multi-Owner UI Display (`+1`, `+2` Popover)**:
     - In **Audit Report Pane 1 (`Current Owner`)** and **Audit Queue**, show all users assigned to the current queue's `(Role, Function)` using **`Primary Name (+1 / +2)`**, with a click popover listing all allocated owners and their details.
   - **Notifications to All Shared Role Owners (Queue Transitions vs Individual `Send To`)**:
     - When a queue transitions forward/backward (`Pending TC`, `Pending Manager`, `Pending Director`, `Pending VP`, etc.) where multiple users hold that `(Role, Function)`, dispatch notifications (email + in-app) to **all** users assigned to that queue.
     - On **`Send To`** (individual peer handover), notify **ONLY the specific targeted recipient** (`e.g., Alice IT TC`), while keeping the status in that target tier's queue (`Re-evaluation [Role]`) so **any peer sharing that queue** (`Alice` or `Bob`) can still take action.
   - **`Current Owner` Dataverse Storage Strategy (Option A — Confirmed)**:
     - Keep existing single-user lookup columns (`iar_CurrentOwner`, `iar_ITCurrentOwner`, `iar_FinOpsCurrentOwner`) storing the **acting/targeted individual** (`Add Issue` creator, `In Progress` editor, `Send To` recipient, signer) or primary assignee (first alphabetically on shared forward submits).
     - Derive the complete live multi-owner list dynamically from **`Status + Function + iar_securityassignmentses`** for UI (`+1/+2` popover), permissions, and shared queue notifications so TeamMate updates reflect immediately without stale owner snapshots.

---

## 6. Stakeholder Sign-Off Checklist *(All 6 Topics + 8 Edge Cases Confirmed ✅)*
1. **Topic 1 (`is integrated` & Zero-Issue)**: ✅ Confirmed (`iar_isintegrated` flag on `iar_engagementses`; LogicKeys for function-specific; `0` issues skips Audit Report check; Integrated with `>0` total issues requires both `IT` & `FinOps` issues at Manager level).
2. **Topic 2 (`Manager` -> `Submit to Director`)**: ✅ Confirmed (`IT/FinOps Manager Completed` locks editing unless Call Back; either Manager can submit package from either studio; blocked if Exec Summary incomplete).
3. **Topic 3 (`Director` -> `Submit to VP` / `Sign Off`)**: ✅ Confirmed (separate per-report `Submit` buttons; optional `Sign Off` on `0 Critical`; either Director can trigger package action once all applicable Director conditions meet).
4. **Topic 4 (`VP` Single `Sign Off` & `Push to TeamMate`)**: ✅ Confirmed (single `Sign Off` button -> `VP Completed` / `[IT/FinOps] VP Completed` -> last remaining VP click finalizes `Completed`; VP-only `Push to TeamMate` afterward).
5. **Topic 5 (`Reverse Actions` & `Exec Regeneration`)**: ✅ Confirmed (`Call Back` aligns at Manager/Director Completed tier without forcing Staff unless Exec content changes trigger Regeneration, which resets both tracks to Staff; Pull stays unbundled).
6. **Topic 6 (`VP <-> Director Revert` & `Audit Queue Display`)**: ✅ Confirmed (`IT-1` -> `Pending Director`, `IT-2` & other function -> `Director Completed`, Exec target -> `Pending Director` / other -> `Director Completed`; Exec VP->Dir callback moves target function's Audit issues to `Pending Director`; Audit Queue Status/Current Queue/Action Issues confirmed).
8. **Decisions `1–10` & Missing Roles / Multi-User Role Rules (`Section 5.6`)**: ✅ All Confirmed *(Option A dynamic multi-owner resolution, Staff fallback when both `TC` + `Manager` missing, individual `Send To` notifies targeted recipient only)*.
