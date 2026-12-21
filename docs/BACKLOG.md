# IAR Platform — Product & Engineering Backlog

## Document Purpose
Tracks deferred or upcoming enhancements and Dataverse schema dependencies scheduled for future sprints in the **Intelligent Audit Reporting (IAR)** application.

---

## BL-001: Enterprise User Login Session & Screen Traversal Logging (`iar_usersession` + `iar_userlog`)

| Attribute | Details |
| :--- | :--- |
| **Backlog ID** | `BL-001` |
| **Status** | ⏳ **Pending Dataverse Table Creation** *(Ready to implement once tables are created in Dataverse)* |
| **Module Scope** | Global Shell (`UserSessionContext`, `NavigationContext`, `EngagementContext`, Reporting Views) |
| **Priority** | Medium / Governance & Auditability |
| **Related Docs** | [DATAVERSE_SCHEMA_SPEC.md](file:///d:/IAR/docs/DATAVERSE_SCHEMA_SPEC.md), [REFERENCE_MAPPING.md](file:///d:/IAR/docs/REFERENCE_MAPPING.md) |

### 1. Business Objective
Capture structured telemetry and compliance audit trails whenever users access IAR:
- Who logged in and resolved identity/role context (`realUser` vs Admin impersonated user)
- Exact login timestamp, last activity timestamp, session exit timestamp, and total session duration
- Exact chronological screen/module/modal traversal path (`From Screen` $\rightarrow$ `Screen Name`), including `Engagement` / `Issue` opened and time spent per screen

---

### 2. Dataverse Schema Specification to Create

> **Dataverse Maker Portal Tip:** Use singular logical names (**`iar_usersession`** and **`iar_userlog`**) so Dataverse auto-pluralizes cleanly to **`iar_usersessions`** and **`iar_userlogs`**. Keep publisher prefix **`iar_`** and Choice integer numbering **`822500000+`**.

#### Option A (Recommended): 2 Linked Tables (`1:N`)

##### Table 1: `User Session` (`iar_usersession`)
*Stores 1 record per login / browser tab session.*
- **Plural Name**: `User Sessions`
- **Primary Column**: `Session Code` (`iar_sessioncode`, Single Line of Text, 100, Required) — e.g., `SES-20261217-849201`

| Display Name | Schema / Logical Name | Data Type | Requirement / Choices / Target | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **User** | `iar_User` | Lookup | Required $\rightarrow$ **`systemusers`** | Real authenticated user (`realUser`) |
| **User Email** | `iar_useremail` | Single Line of Text (200) | Required | Snapshot of UPN/email for fast queries |
| **User Name** | `iar_username` | Single Line of Text (200) | Optional | Display name at login time |
| **User Role** | `iar_userrole` | Single Line of Text (150) | Optional | Resolved role perspective at login |
| **Is Admin** | `iar_isadmin` | Yes/No (Boolean) | Optional *(Default: `No`)* | Whether user is in `iar_administratorses` |
| **Login Date Time** | `iar_logindatetime` | Date and Time (UTC) | Required | Session start timestamp |
| **Last Active Date Time** | `iar_lastactivedatetime` | Date and Time (UTC) | Optional | Refreshed on navigation / heartbeat |
| **Logout Date Time** | `iar_logoutdatetime` | Date and Time (UTC) | Optional | Captured on exit / `pagehide` / `beforeunload` |
| **Session Status** | `iar_sessionstatus` | Choice | Required:<br>`822500000`: Active<br>`822500001`: Ended<br>`822500002`: Timed Out | Live vs closed session state |
| **Duration Seconds** | `iar_durationseconds` | Whole Number | Optional | Total session duration (`logout - login`) |
| **Landing Screen** | `iar_landingscreen` | Single Line of Text (150) | Optional | First view opened (e.g., `Audit Queue`, deep link) |
| **Browser Info** | `iar_browserinfo` | Single Line of Text (500) | Optional | Browser / OS string (`navigator.userAgent`) |

---

##### Table 2: `User Log` (`iar_userlog`)
*Stores 1 record per screen, tab, modal traversal, or impersonation switch inside the session.*
- **Plural Name**: `User Logs`
- **Primary Column**: `User Log ID` (`iar_userlogid`, Single Line of Text, 100, Required) — e.g., `ULOG-1734423944-001`

| Display Name | Schema / Logical Name | Data Type | Requirement / Choices / Target | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **User Session** | `iar_UserSession` | Lookup | Required $\rightarrow$ **`iar_usersession`** | Parent session record (`1:N`) |
| **User** | `iar_User` | Lookup | Required $\rightarrow$ **`systemusers`** | Real authenticated user (never masked during impersonation) |
| **Impersonated User** | `iar_ImpersonatedUser` | Lookup | Optional $\rightarrow$ **`systemusers`** | Populated when Admin uses **Impersonate User** |
| **Is Impersonating** | `iar_isimpersonating` | Yes/No (Boolean) | Optional *(Default: `No`)* | Marks events performed while impersonating |
| **Sequence Order** | `iar_sequenceorder` | Whole Number | Required | `1, 2, 3...` monotonic sequence within session |
| **Event Type** | `iar_eventtype` | Choice | Required:<br>`822500000`: Login<br>`822500001`: Screen View<br>`822500002`: Modal / Drawer Open<br>`822500003`: Engagement Opened<br>`822500004`: Issue Selected<br>`822500005`: Impersonation Started<br>`822500006`: Impersonation Exited<br>`822500007`: Report Download<br>`822500008`: Session Exit | Classification of tracked user event |
| **Module Phase** | `iar_modulephase` | Choice | Required:<br>`822500000`: Pre-Planning<br>`822500001`: Planning<br>`822500002`: Fieldwork<br>`822500003`: Reporting<br>`822500004`: Wrap-up<br>`822500005`: Dashboards | Maps directly to `AuditPhase` in [NavigationContext.tsx](file:///d:/IAR/src/context/NavigationContext.tsx) |
| **Screen Name** | `iar_screenname` | Single Line of Text (150) | Required | e.g., `Audit Queue - My Action Audits`, `Audit Queue - All Associated`, `Audit Report Studio`, `Executive Report Studio`, `Create Issue Dialog`, `Workflow Modal`, `Issue Logs Modal`, `Notification Drawer` |
| **From Screen** | `iar_fromscreen` | Single Line of Text (150) | Optional | Previous screen navigated from |
| **Route Path** | `iar_routepath` | Single Line of Text (500) | Optional | Sub-route / hash URL (`#/reporting/audit-studio/<engId>/<issueId>`) |
| **Engagement** | `iar_Engagement` | Lookup | Optional $\rightarrow$ **`iar_engagements`** | Populated when inside an engagement studio/modal |
| **Issue** | `iar_Issue` | Lookup | Optional $\rightarrow$ **`iar_issues`** | Populated when viewing/selecting a specific issue |
| **Role Context** | `iar_rolecontext` | Single Line of Text (150) | Optional | Active role/domain perspective on that screen (`IT Manager`, `Administrator Oversight`, etc.) |
| **Entered Date Time** | `iar_entereddatetime` | Date and Time (UTC) | Required | Timestamp when screen/view opened |
| **Exited Date Time** | `iar_exiteddatetime` | Date and Time (UTC) | Optional | Updated when navigating away or closing tab |
| **Duration Seconds** | `iar_durationseconds` | Whole Number | Optional | Time spent on that screen (`exited - entered`) |
| **Metadata** | `iar_metadata` | Multiple Lines of Text (4000) | Optional | JSON context (e.g., export format `PDF`, active filter summary) |

---

#### Option B (Single-Table Alternative): `User Log` (`iar_userlog`) Only
If only **1 table** is created in Dataverse:
- Skip creating `iar_usersession` and omit the `iar_UserSession` lookup on `iar_userlog`.
- Add `Session Token` (`iar_sessiontoken`, Single Line of Text, 100, Required) and `Browser Info` (`iar_browserinfo`, Single Line of Text, 500, Optional) directly to `iar_userlog`.
- Group all events from the same login by `iar_sessiontoken`.

---

### 3. Security Roles & Indexing Guidelines (Dataverse Admin)
- **Permissions**: Grant standard app users **Create + Read + Write (User/BU level)** on `iar_usersession` and `iar_userlog` (Write is required so `iar_exiteddatetime` / `iar_durationseconds` / `iar_lastactivedatetime` can be updated cleanly). Do **not** grant Delete privilege.
- **Recommended Indexes**: Index `iar_User`, `iar_logindatetime`, `iar_UserSession`, and `iar_entereddatetime` for fast Admin / Power BI queries.

---

### 4. Planned Frontend Implementation Steps (After Tables Are Created)
1. **Regenerate Power Apps Data Sources & Models**: Add the new table(s) to the Code App connection (`pac code add-data-source`) so typed services/models appear in `src/generated/`.
2. **Create `src/services/userLogService.ts`**:
   - Fire-and-forget asynchronous queue / writer (non-blocking so Dataverse logging latency never stalls UI transitions).
   - Start session once per initialized `realUser` in [UserSessionContext.tsx](file:///d:/IAR/src/context/UserSessionContext.tsx); finalize previous screen's `iar_exiteddatetime` + `iar_durationseconds` whenever transitioning screens; close session cleanly on `pagehide` / `beforeunload`.
3. **Hook Into Navigation & Reporting Contexts**:
   - Track top-level phase changes in [NavigationContext.tsx](file:///d:/IAR/src/context/NavigationContext.tsx).
   - Track sub-views (`queue`, `audit-studio`, `executive-studio`), active engagement/issue context, and hash route transitions in [EngagementContext.tsx](file:///d:/IAR/src/context/EngagementContext.tsx).
   - Track key dialogs/drawers (`Create Issue`, `Workflow Modal`, `Issue Logs Modal`, `Notification Drawer`, PDF exports) and Admin `startImpersonation` / `exitImpersonation` events.
4. **Verification**: Verify new records in Dataverse `iar_usersessions` and `iar_userlogs`, verify impersonation logs preserve real Admin identity alongside impersonated user, and verify `npm run build` (`tsc -b && vite build`) passes cleanly.
