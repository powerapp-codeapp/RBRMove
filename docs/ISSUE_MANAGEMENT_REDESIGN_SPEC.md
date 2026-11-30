# Comprehensive Issue Fields, Rich Text & UI Architecture Specification

> **Document Title**: Issue Creation Dialog, Report Studio Center Pane, and Rich Text Component Specification  
> **Document Status**: Requirements Specification (Awaiting Stakeholder Sign-Off)  
> **Date**: November 30, 2026  
> **Source Inputs**: User Master Screenshot (`media_1796023001975_b70c7fcc.jpg`), Refreshed Dataverse Schema, and Live Architecture  

---

## 1. Executive Overview & Design System Directives

To support the updated Dataverse schema, corporate J&J brand guidelines, and seamless auditor workflow, the system introduces:

1. **Two Standardized Rich Text Components**:
   - **`SharedRichTextInput`**: Base rich text editor providing formatting toolbar: **Bold**, *Italic*, <u>Underline</u>, Font Size selector, Bullets (`•`), and Numbered lists (`1.`). Used for all narrative non-AI fields.
   - **`SharedAiRichTextInput`**: Rich text variant of `AIInput`. Inherits the full AI suite (Sparkles icon, feedback/remarks drawer, inline AI reformat/rewrite popover, proposal acceptance) combined with the rich text formatting toolbar. Used for all 5 AI-synthesized fields.
2. **Standardized Field Sequencing Across the Application**:
   - Both the **Draft Issue Dialog (`CreateIssueDialog.tsx`)** and the **Audit Report Studio Center Pane (`FindingWorkpaperCard.tsx`)** strictly adhere to the exact order from the master specification.
3. **Dedicated On-Behalf Response Placement**:
   - Positioned in-situ directly alongside **Reason to add Management response** in the field progression.

---

## 2. Standardized Field Order & Input Component Mapping

Every finding field across both the Creation Dialog and Report Studio Center Pane follows this exact sequence:

### Group 1: Base Mandatory Fields (First 3 Fields)
| # | Field Label | Dataverse Column | Input Component | Notes & Validation |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Test Procedure** | `iar_testprocedure` | `SharedSelect` | Mandatory. Dropdown scoped to parent engagement. |
| **2** | **Original Issue** | `iar_originalissue` | **`SharedRichTextInput`** | Mandatory. Initial unvarnished auditor notes (Rich text). |
| **3** | **Function** | `iar_function` | `SharedSelect` | Mandatory. Choice (`IT`: `822500000`, `FinOps`: `822500001`). Supplies `technology_related` to AI. |

---

### Group 2: AI Synthesized Fields
| # | Field Label | Dataverse Column | Input Component | Notes & Validation |
| :-: | :--- | :--- | :--- | :--- |
| **4** | **Issue / Finding Title** | `iar_issuetitle` | **`SharedAiRichTextInput`** | Headline finding title with AI rewrite & inline remark. |
| **5** | **Issue / Finding -- Description**| `iar_description` | **`SharedAiRichTextInput`** | Synthesized narrative condition with AI rewrite & inline remark. |
| **6** | **Root Cause** | `iar_rootcause` | **`SharedAiRichTextInput`** | Underlying cause narrative with AI rewrite & inline remark. |
| **7** | **Impact** | `iar_impact` | **`SharedAiRichTextInput`** | Risk / exposure consequence with AI rewrite & inline remark. |
| **8** | **Recommendation** | `iar_recommendation` | **`SharedAiRichTextInput`** | Remediation guidance with AI rewrite & inline remark. |

---

### Group 3: Additional & Governance Fields (With On-Behalf Response Option)
| # | Field Label | Dataverse Column | Input Component | Notes & Validation |
| :-: | :--- | :--- | :--- | :--- |
| **9** | **Rating / Criticality** | `iar_criticality` | `SharedSelect` | Critical / Major / Minor (Lookup to `iar_taxonomieses`). |
| **10** | **Accountable Contact** | `iar_primarybusinessowner` | `SharedAutocomplete` | Primary operational contact (Searchable user lookup to `systemusers`). |
| **11** | **Supporting Contact(s)** | `iar_issuebusinessownerses` | `SharedMultiSelect` | Secondary business owners & delegates (Child table). |
| **12** | **Reason to add Management response** | `iar_businessmanagementreason` | **`SharedRichTextInput`** + On-Behalf Card | **Dedicated On-Behalf Section**: When authoring on-behalf of auditee, captures justification and toggles on-behalf response dialog. |

---

### Group 4: TeamMate Master Fields (Items `a` through `x` in Exact Sequence)
| # | Field Label | Dataverse Column | Input Component | Notes & Type |
| :-: | :--- | :--- | :--- | :--- |
| **13** | **Details** | `iar_details` | **`SharedRichTextInput`** | Detailed observation notes from TeamMate (Rich Text). |
| **14** | **Summary finding (Exec Summary)**| `iar_summaryfinding` | **`SharedRichTextInput`** | Executive summary finding synopsis (Rich Text). |
| **15** | **Exception Remed comments** | `iar_exceptionremedcomments` | **`SharedRichTextInput`** | Exception remediation commentary (Rich Text). |
| **16** | **Properties** | `iar_properties` | **`SharedRichTextInput`** | Upstream metadata attributes from TeamMate (Rich Text). |
| **17** | **Report Reference** | `iar_reportreference` | `SharedTextInput` (Number) | Integer number representing finding order in report. |
| **18** | **Issue / Finding Cause type** | `iar_issuecausetype` | `SharedSelect` | Taxonomy dropdown lookup. |
| **19** | **SOX Reportable** | `iar_soxreportable` | `SharedSelect` | Taxonomy dropdown lookup (`Yes` / `No` / `TBD`). |
| **20** | **Key Theme** | `iar_keytheme` | `SharedSelect` | Taxonomy dropdown lookup. |
| **21** | **Area** | `iar_processarea` | `SharedSelect` | Accountable process area taxonomy dropdown lookup. |
| **22** | **Repeat Finding** | `iar_repeatfinding` | `SharedSelect` | Prior occurrence flag (`Yes` / `No`). |
| **23** | **IT asset accountable sector** | `iar_itassetaccountablesector`| `SharedSelect` | Responsible IT asset sector taxonomy dropdown. |
| **24** | **Accountable Function** | `iar_accountablefunction` | `SharedSelect` | Operational business function taxonomy dropdown. |
| **25** | **Impacted Region** | `iar_impactedregion` | `SharedSelect` | Geographic region taxonomy dropdown. |
| **26** | **Impacted Sector** | `iar_impactedsector` | `SharedSelect` | Enterprise sector taxonomy dropdown. |
| **27** | **Impacted MRC** | `iar_impactedmrc` | `SharedSelect` | Management Review Committee taxonomy dropdown. |
| **28** | **Issue / Finding Owner(s)** | `iar_issueownerses` | `SharedMultiSelect` | Multiple finding owners (Child table `iar_issueownerses` to `systemusers`). |
| **29** | **Recommendation Title** | `iar_recommendationtitle` | **`SharedRichTextInput`** | Distinct headline title for the recommendation (Rich Text). |
| **30** | **Recommendation Details** | `iar_recommendationdetails` | **`SharedRichTextInput`** | Detailed actionable steps for remediation (Rich Text). |
| **31** | **Management Response** | `iar_businessmanagementresponse`| **`SharedRichTextInput`** | Formal business auditee response narrative (Rich Text). |
| **32** | **Workflow** | `iar_workflow` | **`SharedRichTextInput`** | TeamMate workflow notes / progress remarks (Rich Text). |
| **33** | **Initial agreed remediation date**| `iar_agreedremediationdate` | Date Picker | Original agreed remediation deadline. |
| **34** | **Revised Remediation date** | `iar_revisedremeddate` | Date Picker | Revised remediation target deadline if modified. |
| **35** | **Assignments** | `iar_assignments` | **`SharedRichTextInput`** | Assigned auditor notes from TeamMate (Rich Text). |

---

## 3. Detailed UI Screen Blueprint

### 3.1 Draft Issue Dialog (`CreateIssueDialog.tsx`)
1. **Initial Screen (Stage 1)**:
   - **Top Section**: The **3 Base Fields** rendered prominently:
     - `Test Procedure` (dropdown)
     - `Original Issue` (`SharedRichTextInput` with formatting toolbar)
     - `Function` (IT / FinOps dropdown)
   - **Action Bar**:
     - **"Generate with AI"** (Contained Blue Button)
     - **"Save as Draft"** (Outlined Red Button — saves manual draft immediately without AI; sets status to `In progress Staff`, `In progress TC`, or `In progress Manager`)
     - **"Cancel"** (Text Button)
   - **Collapsible Additional Fields Section**:
     - Placed below the primary 3 fields.
     - Contains all remaining fields in the exact master order (Items 9 through 35 above).
2. **AI Review Screen (Stage 2)**:
   - Renders the **5 AI Synthesized Fields** using **`SharedAiRichTextInput`**:
     - Includes AI Sparkles icon, inline reformat/rewrite popover (Rewrite, Make More Professional, Expand, Shorten), and field-level feedback remarks (`iar_remark`).
     - Includes rich text toolbar (Bold, Italic, Underline, Bullet list, Numbered list).
   - Below AI fields, the Additional Fields section displays the remaining fields in the same exact sequence.
   - Action bar provides **"Save as Draft"** and **"Submit Finding"**.

---

### 3.2 Report Studio Center Pane (`FindingWorkpaperCard.tsx`)
In the Audit Report Studio, each finding workpaper displays:
1. **Card Header**:
   - Finding ID (`ISS-01`), Title, Status Badge, Criticality Pill, Lock Status indicator, and Finding Action Buttons (Send To, Call Back, Exclude, Mark Not My Function).
2. **Unified Center Body**:
   - **Section 1: Base Fields** (Test Procedure, Original Issue with `SharedRichTextInput`, Function).
   - **Section 2: AI Generated Narrative** (5 fields with `SharedAiRichTextInput`).
   - **Section 3: Additional & On-Behalf Response Section**:
     - Rating / Criticality, Accountable Contact, Supporting Contacts.
     - **Reason to add Management response**: Contains the rich text reason field alongside the **"Add Response On-Behalf of Business"** action card/button.
   - **Section 4: TeamMate Master Fields & Taxonomies**:
     - Details, Summary Finding, Exception Remed comments, Properties, Report Reference (Number), Taxonomies, Finding Owners chips (`iar_issueownerses`), Recommendation Title, Recommendation Details, Management Response, Workflow, Remediation Dates, and Assignments.

---

---

## 5. Confirmed Implementation Decisions (Stakeholder Sign-Off)

1. **Rich Text Content Storage**: Stored as clean, semantic HTML (`<b>`, `<i>`, `<u>`, `<ul><li>`, `<ol><li>`) inside Dataverse string columns (up to 4,000 characters).
2. **Draft Issue Popup Presentation**: Initial view presents the **3 Base Fields** (`Test Procedure`, `Original Issue`, `Function`) with the Additional Fields section implemented as an expandable accordion that is **default collapsed**, keeping initial drafting fast and uncluttered.
3. **Rich Text Font Sizes**: Preset options: `12px`, `14px`, `16px`, `18px`.
4. **On-Behalf Response Placement**: The Management Response narrative and evidence attachment are housed directly inside the **Reason to add Management response / On-Behalf Response** section, keeping auditee response inputs unified.
5. **Exact Verbatim Labels**: All UI field labels strictly mirror the screenshot text verbatim (e.g., `Issue/Finding-- Description`, `Rating/Criticality`, `Summary finding(Exec Summary)`, `Issue/Finding Owner(s)`).

---

## 6. Phased Development Roadmap

1. **Phase 1: Rich Text Components**:
   - Build `SharedRichTextInput.tsx` with basic toolbar (Bold, Italic, Underline, Font size [12, 14, 16, 18], Bullets, Numbered list).
   - Build `SharedAiRichTextInput.tsx` extending `AIInput` with the rich text toolbar while preserving Sparkles icon, AI rewrite popover, inline proposals, and feedback drawer.
2. **Phase 2: Service Layer & Payload Cleanup**:
   - In `dataverseReportingService.ts`:
     - Purge removed columns (`iar_salesusd`, `iar_ibtusd`, `iar_netincomeusd`, `iar_totalassetsusd`, `iar_mitigatingcontrol`, `iar_auditorresponse`, `iar_issuesource`, `iar_issuetype`, `iar_quarterimpacted`).
     - Wire new columns (`iar_details`, `iar_recommendationtitle`, `iar_workflow`).
     - Bind `iar_soxreportable` as taxonomy lookup.
     - Add CRUD helpers for child table `iar_issueownerses`.
3. **Phase 3: Draft Issue Dialog (`CreateIssueDialog.tsx`)**:
   - 3 Base Fields at top.
   - Expandable Additional Fields accordion (default collapsed) with verbatim screenshot labels in exact order.
   - Stage 2 AI synthesis screen with `SharedAiRichTextInput`.
4. **Phase 4: Workpaper Studio Center Section (`FindingWorkpaperCard.tsx`)**:
   - Re-sequence fields to match master order.
   - Embed On-Behalf Response directly alongside Reason to add Management response.
   - Render `SharedRichTextInput` and `SharedAiRichTextInput` across all narrative sections.
5. **Phase 5: Build Verification**:
   - Verify `npm run build` / `pa app run` with zero errors.
