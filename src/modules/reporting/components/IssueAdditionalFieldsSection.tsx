import React from 'react';
import { CheckCircle2, Edit3, Paperclip, Trash2 } from 'lucide-react';
import {
  SharedSelect,
  SharedMultiSelect,
  SharedTextInput,
  SharedAutocomplete,
  SharedButton,
} from '../../../components/shared';
import { SharedRichTextInput } from '../../../components/shared/inputs/SharedRichTextInput';
import type { CriticalityLevel } from '../../../types/dataverse.types';
import type { ContactDropdownSearchBundle } from '../hooks/useSystemUserSearch';
import { getTodayLocalIsoDate, isPastDate } from '../utils/workflowValidation';

export interface IssueAdditionalFieldsState {
  // Additional Fields
  criticality: CriticalityLevel;
  setCriticality: (v: CriticalityLevel) => void;
  criticalityOptions: Array<{ value: string; label: string }>;

  accountableContact: string;
  setAccountableContact: (v: string) => void;

  supportingContacts: string[];
  setSupportingContacts: (v: string[]) => void;

  complianceObserver: string;
  setComplianceObserver: (v: string) => void;

  reasonToAddManagementResponse: string;
  setReasonToAddManagementResponse: (v: string) => void;
  canAddBizOnBehalf?: boolean;
  bizOnBehalfBlockedReason?: string;
  businessManagementAttachment?: string;
  onOpenBizOnBehalf?: () => void;
  onClearBizOnBehalf?: () => void;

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
  isUsersLoading?: boolean;
  isLoadingMoreUsers?: boolean;
  hasMoreUsers?: boolean;
  onSearchUsers?: (query: string, reason?: string) => void;
  onLoadMoreUsers?: () => void;
  accountableSearch?: ContactDropdownSearchBundle;
  supportingSearch?: ContactDropdownSearchBundle;
  observerSearch?: ContactDropdownSearchBundle;
  findingOwnerSearch?: ContactDropdownSearchBundle;
}

export interface IssueAdditionalFieldsSectionProps {
  state: IssueAdditionalFieldsState;
  isNested?: boolean;
}

export const IssueAdditionalFieldsSection: React.FC<IssueAdditionalFieldsSectionProps> = ({
  state,
  isNested = false,
}) => {
  const fallbackSearch = {
    systemUsers: state.systemUsers,
    isUsersLoading: state.isUsersLoading,
    isLoadingMoreUsers: state.isLoadingMoreUsers,
    hasMoreUsers: state.hasMoreUsers,
    handleSearchUsers: state.onSearchUsers,
    handleLoadMoreUsers: state.onLoadMoreUsers,
  };
  const accSearch = state.accountableSearch || fallbackSearch;
  const supSearch = state.supportingSearch || fallbackSearch;
  const obsSearch = state.observerSearch || fallbackSearch;
  const ownerSearch = state.findingOwnerSearch || fallbackSearch;

  const selectedAccountableContact = React.useMemo(() => {
    return accSearch.systemUsers.find((u) => u.value === state.accountableContact) || null;
  }, [accSearch.systemUsers, state.accountableContact]);

  const selectedComplianceObserver = React.useMemo(() => {
    return obsSearch.systemUsers.find((u) => u.value === state.complianceObserver) || null;
  }, [obsSearch.systemUsers, state.complianceObserver]);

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
      {/* 1. Rating */}
      <SharedSelect
        label="Rating"
        value={state.criticality}
        onChange={(v) => state.setCriticality(v as CriticalityLevel)}
        options={state.criticalityOptions}
        placeholder="Select Rating..."
      />

      {/* 2. Accountable contact */}
      <SharedAutocomplete
        label="Accountable contact"
        value={selectedAccountableContact}
        onChange={(option) => state.setAccountableContact(option?.value || '')}
        onInputChange={(val, reason) => accSearch.handleSearchUsers?.(val, reason)}
        loading={accSearch.isUsersLoading}
        loadingText="Searching contacts..."
        hasMore={accSearch.hasMoreUsers}
        isLoadingMore={accSearch.isLoadingMoreUsers}
        onLoadMore={accSearch.handleLoadMoreUsers}
        options={accSearch.systemUsers}
        getOptionLabel={(option) => option.label || ''}
        isOptionEqualToValue={(option, val) => option.value === val.value}
        placeholder="Search by name or email..."
      />

      {/* 3. Supporting Contact(s) */}
      <SharedMultiSelect
        label="Supporting Contact(s)"
        value={state.supportingContacts}
        onChange={(vals) => state.setSupportingContacts(vals)}
        onInputChange={(val, reason) => supSearch.handleSearchUsers?.(val, reason)}
        loading={supSearch.isUsersLoading}
        loadingText="Searching contacts..."
        hasMore={supSearch.hasMoreUsers}
        isLoadingMore={supSearch.isLoadingMoreUsers}
        onLoadMore={supSearch.handleLoadMoreUsers}
        options={supSearch.systemUsers}
        placeholder="Search Supporting Contact(s) by name or email..."
      />

      {/* 3b. Compliance Observer */}
      <SharedAutocomplete
        label="Compliance Observer"
        value={selectedComplianceObserver}
        onChange={(option) => state.setComplianceObserver(option?.value || '')}
        onInputChange={(val, reason) => obsSearch.handleSearchUsers?.(val, reason)}
        loading={obsSearch.isUsersLoading}
        loadingText="Searching contacts..."
        hasMore={obsSearch.hasMoreUsers}
        isLoadingMore={obsSearch.isLoadingMoreUsers}
        onLoadMore={obsSearch.handleLoadMoreUsers}
        options={obsSearch.systemUsers}
        getOptionLabel={(option) => option.label || ''}
        isOptionEqualToValue={(option, val) => option.value === val.value}
        placeholder="Search Compliance Observer by name or email..."
      />

      {/* 4. On-Behalf Management Response (always visible per MR3 with informational restriction notice when blocked) */}
      <div
        style={{
          backgroundColor: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: '8px',
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
            Management Response & On-Behalf Entry
          </div>
          {state.canAddBizOnBehalf && state.onOpenBizOnBehalf && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {(state.managementResponse || state.reasonToAddManagementResponse) && state.onClearBizOnBehalf && (
                <button
                  type="button"
                  onClick={state.onClearBizOnBehalf}
                  style={{
                    border: 'none',
                    background: 'none',
                    color: '#DC2626',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 6px',
                  }}
                >
                  <Trash2 size={12} />
                  Clear
                </button>
              )}
              <SharedButton
                variant="outline"
                size="small"
                startIcon={<Edit3 size={13} />}
                onClick={state.onOpenBizOnBehalf}
                style={{
                  borderColor: '#000099',
                  color: '#000099',
                  fontWeight: 700,
                  fontSize: '11.5px',
                  height: '32px',
                }}
              >
                {state.managementResponse ? 'Edit On-Behalf Response' : 'Add Response on Behalf'}
              </SharedButton>
            </div>
          )}
        </div>

        {!state.canAddBizOnBehalf && state.bizOnBehalfBlockedReason && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              color: '#1E3A8A',
              fontSize: '11.5px',
              lineHeight: '1.4',
            }}
          >
            {state.bizOnBehalfBlockedReason}
          </div>
        )}

        {state.managementResponse ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              padding: '10px 12px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#1E293B',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#000099', fontWeight: 700 }}>
              <CheckCircle2 size={14} color="#000099" />
              <span>On-Behalf Management Response Recorded</span>
            </div>
            {state.reasonToAddManagementResponse && (
              <div style={{ fontSize: '11.5px', color: '#475569' }}>
                <strong>Reason:</strong> {state.reasonToAddManagementResponse}
              </div>
            )}
            <div style={{ fontSize: '12px', color: '#0F172A', whiteSpace: 'pre-wrap' }}>
              {state.managementResponse}
            </div>
            {state.businessManagementAttachment && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: '#1E40AF', fontWeight: 600 }}>
                <Paperclip size={12} />
                <span>{state.businessManagementAttachment}</span>
              </div>
            )}
          </div>
        ) : state.canAddBizOnBehalf ? (
          <div style={{ fontSize: '11.5px', color: '#64748B' }}>
            Optionally capture the official business management response, reason, and offline evidence attachment on behalf of the Business Owner.
          </div>
        ) : null}
      </div>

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
          readOnly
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
        onInputChange={(val, reason) => ownerSearch.handleSearchUsers?.(val, reason)}
        loading={ownerSearch.isUsersLoading}
        loadingText="Searching users..."
        hasMore={ownerSearch.hasMoreUsers}
        isLoadingMore={ownerSearch.isLoadingMoreUsers}
        onLoadMore={ownerSearch.handleLoadMoreUsers}
        options={ownerSearch.systemUsers}
        placeholder="Search Issue/Finding Owner(s) by name or email..."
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

      {/* 23. Workflow */}
      <SharedRichTextInput
        label="Workflow"
        value={state.workflow}
        onChange={state.setWorkflow}
        placeholder="Workflow instructions or stage notes..."
        minHeight={80}
      />

      {/* 25. Initial agreed remediation date & 26. Revised Remediation date */}
      {(() => {
        const todayIso = getTodayLocalIsoDate();
        const isPastInitial = isPastDate(state.initialAgreedRemediationDate);
        const isPastRevised = isPastDate(state.revisedRemediationDate);
        return (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <SharedTextInput
              label="Initial agreed remediation date"
              type="date"
              min={todayIso}
              value={state.initialAgreedRemediationDate}
              onChange={(val) => state.setInitialAgreedRemediationDate(val)}
              error={isPastInitial}
              errorMessage={isPastInitial ? 'Initial agreed remediation date cannot be a past date.' : undefined}
            />
            <SharedTextInput
              label="Revised Remediation date"
              type="date"
              min={todayIso}
              value={state.revisedRemediationDate}
              onChange={(val) => state.setRevisedRemediationDate(val)}
              error={isPastRevised}
              errorMessage={isPastRevised ? 'Revised Remediation date cannot be a past date.' : undefined}
            />
          </div>
        );
      })()}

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
