import React from 'react';
import {
  SharedSelect,
  SharedMultiSelect,
  SharedTextInput,
  SharedAutocomplete,
} from '../../../components/shared';
import { SharedRichTextInput } from '../../../components/shared/inputs/SharedRichTextInput';
import type { CriticalityLevel } from '../../../types/dataverse.types';

export interface IssueAdditionalFieldsState {
  // Additional Fields
  criticality: CriticalityLevel;
  setCriticality: (v: CriticalityLevel) => void;
  criticalityOptions: Array<{ value: string; label: string }>;

  accountableContact: string;
  setAccountableContact: (v: string) => void;

  supportingContacts: string[];
  setSupportingContacts: (v: string[]) => void;

  reasonToAddManagementResponse: string;
  setReasonToAddManagementResponse: (v: string) => void;

  // Teammate fields
  details: string;
  setDetails: (v: string) => void;

  summaryFinding: string;
  setSummaryFinding: (v: string) => void;

  exceptionRemedComments: string;
  setExceptionRemedComments: (v: string) => void;

  properties: string;
  setProperties: (v: string) => void;

  reportReference: number | string;
  setReportReference: (v: number | string) => void;

  issueCauseType: string;
  setIssueCauseType: (v: string) => void;
  issueCauseTypeOptions: Array<{ value: string; label: string }>;

  soxReportable: string;
  setSoxReportable: (v: string) => void;
  soxReportableOptions: Array<{ value: string; label: string }>;

  keyTheme: string;
  setKeyTheme: (v: string) => void;
  keyThemeOptions: Array<{ value: string; label: string }>;

  area: string;
  setArea: (v: string) => void;
  areaOptions: Array<{ value: string; label: string }>;

  repeatFinding: string;
  setRepeatFinding: (v: string) => void;
  repeatFindingOptions: Array<{ value: string; label: string }>;

  itAssetAccountableSector: string;
  setItAssetAccountableSector: (v: string) => void;
  itAssetAccountableSectorOptions: Array<{ value: string; label: string }>;

  accountableFunction: string;
  setAccountableFunction: (v: string) => void;
  accountableFunctionOptions: Array<{ value: string; label: string }>;

  impactedRegion: string;
  setImpactedRegion: (v: string) => void;
  impactedRegionOptions: Array<{ value: string; label: string }>;

  impactedSector: string;
  setImpactedSector: (v: string) => void;
  impactedSectorOptions: Array<{ value: string; label: string }>;

  impactedMrc: string;
  setImpactedMrc: (v: string) => void;
  impactedMrcOptions: Array<{ value: string; label: string }>;

  findingOwners: string[];
  setFindingOwners: (v: string[]) => void;

  recommendationTitle: string;
  setRecommendationTitle: (v: string) => void;

  recommendationDetails: string;
  setRecommendationDetails: (v: string) => void;

  managementResponse: string;
  setManagementResponse: (v: string) => void;

  workflow: string;
  setWorkflow: (v: string) => void;

  initialAgreedRemediationDate: string;
  setInitialAgreedRemediationDate: (v: string) => void;

  revisedRemediationDate: string;
  setRevisedRemediationDate: (v: string) => void;

  assignments: string;
  setAssignments: (v: string) => void;

  // Options & Lookups
  systemUsers: Array<{ value: string; label: string; email?: string }>;
}

export interface IssueAdditionalFieldsSectionProps {
  state: IssueAdditionalFieldsState;
  isNested?: boolean;
}

export const IssueAdditionalFieldsSection: React.FC<IssueAdditionalFieldsSectionProps> = ({
  state,
  isNested = false,
}) => {
  const selectedAccountableContact = React.useMemo(() => {
    return state.systemUsers.find((u) => u.value === state.accountableContact) || null;
  }, [state.systemUsers, state.accountableContact]);

  return (
    <div
      style={{
        backgroundColor: isNested ? 'transparent' : '#FAFAFA',
        border: isNested ? 'none' : '1px solid #EAEAEA',
        borderRadius: isNested ? '0' : '8px',
        padding: isNested ? '0' : '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        animation: 'fadeIn 0.2s ease',
      }}
    >
      {/* 1. Rating/Criticality */}
      <SharedSelect
        label="Rating/Criticality"
        value={state.criticality}
        onChange={(v) => state.setCriticality(v as CriticalityLevel)}
        options={state.criticalityOptions}
        placeholder="Select Rating/Criticality..."
      />

      {/* 2. Accountable contact */}
      <SharedAutocomplete
        label="Accountable contact"
        value={selectedAccountableContact}
        onChange={(option) => state.setAccountableContact(option?.value || '')}
        options={state.systemUsers}
        getOptionLabel={(option) => option.label || ''}
        placeholder="Search network ID, email, or name..."
      />

      {/* 3. Supporting Contact(s) */}
      <SharedMultiSelect
        label="Supporting Contact(s)"
        value={state.supportingContacts}
        onChange={(vals) => state.setSupportingContacts(vals)}
        options={state.systemUsers}
        placeholder="Select Supporting Contact(s)..."
      />

      {/* 4. Reason to add Management response */}
      <SharedRichTextInput
        label="Reason to add Management response"
        value={state.reasonToAddManagementResponse}
        onChange={state.setReasonToAddManagementResponse}
        placeholder="Mandatory only if the response is added/edited by any other persona..."
        minHeight={80}
      />

      {/* 5. Details */}
      <SharedRichTextInput
        label="Details"
        value={state.details}
        onChange={state.setDetails}
        placeholder="Teammate details..."
        minHeight={90}
      />

      {/* 6. Summary finding(Exec Summary) */}
      <SharedRichTextInput
        label="Summary finding(Exec Summary)"
        value={state.summaryFinding}
        onChange={state.setSummaryFinding}
        placeholder="Summary finding narrative for Executive Summary..."
        minHeight={90}
      />

      {/* 7. Exception Remed comments */}
      <SharedRichTextInput
        label="Exception Remed comments"
        value={state.exceptionRemedComments}
        onChange={state.setExceptionRemedComments}
        placeholder="Remediation comments..."
        minHeight={80}
      />

      {/* 8. Properties */}
      <SharedRichTextInput
        label="Properties"
        value={state.properties}
        onChange={state.setProperties}
        placeholder="Teammate properties..."
        minHeight={80}
      />

      {/* 9. Report Reference & 10. Issue/ Finding Cause type */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedTextInput
          label="Report Reference"
          type="number"
          value={state.reportReference === undefined ? '' : String(state.reportReference)}
          onChange={(val) => state.setReportReference(val ? Number(val) : '')}
          placeholder="1"
        />
        <SharedSelect
          label="Issue/ Finding Cause type"
          value={state.issueCauseType}
          onChange={state.setIssueCauseType}
          options={state.issueCauseTypeOptions}
          placeholder="Select Cause Type..."
        />
      </div>

      {/* 11. Sox Reportable & 12. Key Theme */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedSelect
          label="Sox Reportable"
          value={state.soxReportable}
          onChange={(v) => state.setSoxReportable(v as string)}
          options={state.soxReportableOptions}
          placeholder="Select SOX Reportable..."
        />
        <SharedSelect
          label="Key Theme"
          value={state.keyTheme}
          onChange={state.setKeyTheme}
          options={state.keyThemeOptions}
          placeholder="Select Key Theme..."
        />
      </div>

      {/* 13. Area & 14. Repeat Finding */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedSelect
          label="Area"
          value={state.area}
          onChange={state.setArea}
          options={state.areaOptions}
          placeholder="Select Area..."
        />
        <SharedSelect
          label="Repeat Finding"
          value={state.repeatFinding}
          onChange={(v) => state.setRepeatFinding(v as string)}
          options={state.repeatFindingOptions}
          placeholder="Select Repeat Finding..."
        />
      </div>

      {/* 15. IT asset accountable sector & 16. Accountable Function */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedSelect
          label="IT asset accountable sector"
          value={state.itAssetAccountableSector}
          onChange={state.setItAssetAccountableSector}
          options={state.itAssetAccountableSectorOptions}
          placeholder="Select Sector..."
        />
        <SharedSelect
          label="Accountable Function"
          value={state.accountableFunction}
          onChange={(v) => state.setAccountableFunction(v as string)}
          options={state.accountableFunctionOptions}
          placeholder="Select Accountable Function..."
        />
      </div>

      {/* 17. Impacted Region & 18. Impacted Sector */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedSelect
          label="Impacted Region"
          value={state.impactedRegion}
          onChange={state.setImpactedRegion}
          options={state.impactedRegionOptions}
          placeholder="Select Region..."
        />
        <SharedSelect
          label="Impacted Sector"
          value={state.impactedSector}
          onChange={state.setImpactedSector}
          options={state.impactedSectorOptions}
          placeholder="Select Sector..."
        />
      </div>

      {/* 19. Impacted MRC */}
      <SharedSelect
        label="Impacted MRC"
        value={state.impactedMrc}
        onChange={state.setImpactedMrc}
        options={state.impactedMrcOptions}
        placeholder="Select Impacted MRC..."
      />

      {/* 20. Issue/Finding Owner(s) */}
      <SharedMultiSelect
        label="Issue/Finding Owner(s)"
        value={state.findingOwners}
        onChange={(vals) => state.setFindingOwners(vals)}
        options={state.systemUsers}
        placeholder="Select Issue/Finding Owner(s)..."
      />

      {/* 21. Recommendation Title */}
      <SharedRichTextInput
        label="Recommendation Title"
        value={state.recommendationTitle}
        onChange={state.setRecommendationTitle}
        placeholder="Recommendation title..."
        minHeight={80}
      />

      {/* 22. Recommendation Details */}
      <SharedRichTextInput
        label="Recommendation Details"
        value={state.recommendationDetails}
        onChange={state.setRecommendationDetails}
        placeholder="Detailed recommendation narrative..."
        minHeight={90}
      />

      {/* 23. Management Response */}
      <SharedRichTextInput
        label="Management Response"
        value={state.managementResponse}
        onChange={state.setManagementResponse}
        placeholder="Formal business management response narrative..."
        minHeight={90}
      />

      {/* 24. Workflow */}
      <SharedRichTextInput
        label="Workflow"
        value={state.workflow}
        onChange={state.setWorkflow}
        placeholder="Workflow instructions or stage notes..."
        minHeight={80}
      />

      {/* 25. Initial agreed remediation date & 26. Revised Remediation date */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <SharedTextInput
          label="Initial agreed remediation date"
          type="date"
          value={state.initialAgreedRemediationDate}
          onChange={(val) => state.setInitialAgreedRemediationDate(val)}
        />
        <SharedTextInput
          label="Revised Remediation date"
          type="date"
          value={state.revisedRemediationDate}
          onChange={(val) => state.setRevisedRemediationDate(val)}
        />
      </div>

      {/* 27. Assignments */}
      <SharedRichTextInput
        label="Assignments"
        value={state.assignments}
        onChange={state.setAssignments}
        placeholder="Staff and review assignments notes..."
        minHeight={80}
      />
    </div>
  );
};

export default IssueAdditionalFieldsSection;
