import React from 'react';
import type { Issue, CriticalityLevel } from '../../../../types/dataverse.types';
import {
  SharedTextInput,
  SharedSelect,
  SharedMultiSelect,
  SharedAutocomplete,
  SharedButton,
} from '../../../../components/shared';
import { SharedRichTextInput } from '../../../../components/shared/inputs/SharedRichTextInput';
import { Edit3, CheckCircle2 } from 'lucide-react';
import type { ContactDropdownSearchBundle } from '../../hooks/useSystemUserSearch';
import { getTodayLocalIsoDate, isPastDate } from '../../utils/workflowValidation';

interface WorkpaperTaxonomiesTabProps {
  issue: Issue;
  isFieldDisabled: boolean;
  criticalityOptions: { value: string; label: string }[];
  rootCauseTypeOptions: { value: string; label: string }[];
  soxReportableOptions?: { value: string; label: string }[];
  keyThemeOptions: { value: string; label: string }[];
  processAreaOptions: { value: string; label: string }[];
  repeatFindingOptions: { value: string; label: string }[];
  itAssetAccountableSectorOptions: { value: string; label: string }[];
  accountableFunctionOptions: { value: string; label: string }[];
  impactedRegionOptions: { value: string; label: string }[];
  impactedSectorOptions: { value: string; label: string }[];
  impactedMrcOptions: { value: string; label: string }[];
  systemUsers: { value: string; label: string; email?: string }[];
  isUsersLoading?: boolean;
  isLoadingMoreUsers?: boolean;
  hasMoreUsers?: boolean;
  onSearchUsers?: (query: string, reason?: string) => void;
  onLoadMoreUsers?: () => void;
  accountableSearch?: ContactDropdownSearchBundle;
  supportingSearch?: ContactDropdownSearchBundle;
  observerSearch?: ContactDropdownSearchBundle;
  findingOwnerSearch?: ContactDropdownSearchBundle;
  onFieldChange: (field: keyof Issue, value: any) => void;
  onFieldsPatch?: (patch: Partial<Issue>) => void;
  renderCommentTrigger: (fieldKey: string, fieldLabel: string) => React.ReactNode;
  canAddBizOnBehalf?: boolean;
  onOpenBizOnBehalf?: () => void;
}

export const WorkpaperTaxonomiesTab: React.FC<WorkpaperTaxonomiesTabProps> = ({
  issue,
  isFieldDisabled,
  criticalityOptions,
  rootCauseTypeOptions,
  soxReportableOptions = [
    { value: 'Yes', label: 'Yes' },
    { value: 'No', label: 'No' },
    { value: 'TBD', label: 'TBD' },
  ],
  keyThemeOptions,
  processAreaOptions,
  repeatFindingOptions,
  itAssetAccountableSectorOptions,
  accountableFunctionOptions,
  impactedRegionOptions,
  impactedSectorOptions,
  impactedMrcOptions,
  systemUsers,
  isUsersLoading = false,
  isLoadingMoreUsers = false,
  hasMoreUsers = false,
  onSearchUsers,
  onLoadMoreUsers,
  accountableSearch,
  supportingSearch,
  observerSearch,
  findingOwnerSearch,
  onFieldChange,
  onFieldsPatch,
  renderCommentTrigger,
  canAddBizOnBehalf = true,
  onOpenBizOnBehalf,
}) => {
  const fallbackSearch = {
    systemUsers,
    isUsersLoading,
    isLoadingMoreUsers,
    hasMoreUsers,
    handleSearchUsers: onSearchUsers,
    handleLoadMoreUsers: onLoadMoreUsers,
  };
  const accSearch = accountableSearch || fallbackSearch;
  const supSearch = supportingSearch || fallbackSearch;
  const obsSearch = observerSearch || fallbackSearch;
  const ownerSearch = findingOwnerSearch || fallbackSearch;

  const selectedAccountableContact = React.useMemo(() => {
    const contactId = issue.primaryBusinessOwnerId || issue.businessContactId;
    if (contactId) {
      const found = accSearch.systemUsers.find((u) => u.value.toLowerCase() === contactId.toLowerCase());
      if (found) return found;
    }
    const contactName = issue.accountableContact || issue.primaryBusinessOwnerName || issue.businessContactName;
    if (contactName) {
      const found = accSearch.systemUsers.find((u) => u.label.toLowerCase() === contactName.toLowerCase());
      if (found) return found;
      return { value: contactId || contactName, label: contactName };
    }
    return null;
  }, [accSearch.systemUsers, issue.primaryBusinessOwnerId, issue.businessContactId, issue.accountableContact, issue.primaryBusinessOwnerName, issue.businessContactName]);

  const selectedComplianceObserver = React.useMemo(() => {
    const observerId = issue.complianceObserverId;
    if (observerId) {
      const found = obsSearch.systemUsers.find((u) => u.value.toLowerCase() === observerId.toLowerCase());
      if (found) return found;
    }
    const observerName = issue.complianceObserverName;
    if (observerName) {
      const found = obsSearch.systemUsers.find((u) => u.label.toLowerCase() === observerName.toLowerCase());
      if (found) return found;
      return { value: observerId || observerName, label: observerName };
    }
    return null;
  }, [obsSearch.systemUsers, issue.complianceObserverId, issue.complianceObserverName]);

  const findingOwnerIds = React.useMemo(() => {
    if (Array.isArray(issue.findingOwners) && issue.findingOwners.length > 0) {
      return issue.findingOwners.map((o) => o.ownerId || o.id).filter(Boolean);
    }
    return [];
  }, [issue.findingOwners]);

  const supportingContactIds = React.useMemo(() => {
    if (issue.secondaryBusinessOwnerIds !== undefined) {
      return issue.secondaryBusinessOwnerIds;
    }
    return findingOwnerIds;
  }, [issue.secondaryBusinessOwnerIds, findingOwnerIds]);

  const patchFields = React.useCallback(
    (patch: Partial<Issue>) => {
      if (onFieldsPatch) {
        onFieldsPatch(patch);
      } else {
        Object.entries(patch).forEach(([k, v]) => onFieldChange(k as keyof Issue, v));
      }
    },
    [onFieldsPatch, onFieldChange]
  );

  const hasBizResponse = Boolean(issue.businessManagementResponse || issue.managementResponse);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        flexShrink: 0,
      }}
    >
      {/* 1. Rating */}
      <SharedSelect
        label="Rating"
        value={issue.criticality || ''}
        onChange={(val) => onFieldChange('criticality', val as CriticalityLevel)}
        options={criticalityOptions}
        disabled={isFieldDisabled}
        extraHeaderActions={renderCommentTrigger('criticality', 'Rating')}
      />

      {/* 2. Accountable contact */}
      <SharedAutocomplete
        label="Accountable contact"
        value={selectedAccountableContact}
        onChange={(option) => {
          const contactPatch: Partial<Issue> = {
            primaryBusinessOwnerId: option?.value || '',
            accountableContact: option?.label || '',
            primaryBusinessOwnerName: option?.label || '',
            businessContactName: option?.label || '',
          };
          if (onFieldsPatch) {
            onFieldsPatch(contactPatch);
          } else {
            onFieldChange('primaryBusinessOwnerId', contactPatch.primaryBusinessOwnerId);
          }
        }}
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
        disabled={isFieldDisabled}
        extraHeaderActions={renderCommentTrigger('primaryBusinessOwnerId', 'Accountable contact')}
      />

      {/* 3. Supporting Contact(s) */}
      <SharedMultiSelect
        label="Supporting Contact(s)"
        value={supportingContactIds}
        onChange={(vals) => {
          const existingNamesById = new Map<string, string>();
          if (Array.isArray(issue.secondaryBusinessOwnerIds) && issue.secondaryBusinessOwnerNames) {
            const parts = String(issue.secondaryBusinessOwnerNames)
              .split(',')
              .map((s) => s.trim());
            issue.secondaryBusinessOwnerIds.forEach((sid, idx) => {
              if (sid && parts[idx]) existingNamesById.set(sid, parts[idx]);
            });
          }
          const resolvedNames = vals.map(
            (id) =>
              supSearch.systemUsers.find((u) => u.value === id)?.label ||
              systemUsers.find((u) => u.value === id)?.label ||
              existingNamesById.get(id) ||
              id
          );
          patchFields({
            secondaryBusinessOwnerIds: vals,
            secondaryBusinessOwnerNames: resolvedNames.join(', '),
          });
        }}
        onInputChange={(val, reason) => supSearch.handleSearchUsers?.(val, reason)}
        loading={supSearch.isUsersLoading}
        loadingText="Searching contacts..."
        hasMore={supSearch.hasMoreUsers}
        isLoadingMore={supSearch.isLoadingMoreUsers}
        onLoadMore={supSearch.handleLoadMoreUsers}
        options={supSearch.systemUsers}
        disabled={isFieldDisabled}
        placeholder="Search Supporting Contact(s) by name or email..."
        extraHeaderActions={renderCommentTrigger('secondaryBusinessOwnerIds', 'Supporting Contact(s)')}
      />

      {/* 3b. Compliance Observer */}
      <SharedAutocomplete
        label="Compliance Observer"
        value={selectedComplianceObserver}
        onChange={(option) => {
          const observerPatch: Partial<Issue> = {
            complianceObserverId: option?.value || '',
            complianceObserverName: option?.label || '',
            complianceObserverEmail: (option as any)?.email || '',
          };
          if (onFieldsPatch) {
            onFieldsPatch(observerPatch);
          } else {
            onFieldChange('complianceObserverId', observerPatch.complianceObserverId);
          }
        }}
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
        disabled={isFieldDisabled}
        extraHeaderActions={renderCommentTrigger('complianceObserverId', 'Compliance Observer')}
      />

      {/* 4. On-Behalf Management Response Trigger Card (hidden for Staff / read-only personas) */}
      {onOpenBizOnBehalf && canAddBizOnBehalf && (
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '8px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
              Management Response & On-Behalf Entry
            </div>
            <SharedButton
              variant="outline"
              size="small"
              startIcon={<Edit3 size={13} />}
              onClick={onOpenBizOnBehalf}
              style={{
                borderColor: '#000099',
                color: '#000099',
                fontWeight: 700,
                fontSize: '11.5px',
                height: '32px',
              }}
            >
              {hasBizResponse ? 'Edit On-Behalf Response' : 'Add Response on Behalf'}
            </SharedButton>
          </div>

          {hasBizResponse && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 10px',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#000099',
              }}
            >
              <CheckCircle2 size={14} color="#000099" />
              <span>
                Management response recorded ({issue.businessResponseBy || 'Audit Team'}).
              </span>
            </div>
          )}
        </div>
      )}

      {/* 5. Details */}
      <SharedRichTextInput
        label="Details"
        value={issue.details || ''}
        onChange={(val) => onFieldChange('details', val)}
        placeholder="Teammate details..."
        disabled={isFieldDisabled}
        minHeight={90}
        extraHeaderActions={renderCommentTrigger('details', 'Details')}
      />

      {/* 6. Summary finding(Exec Summary) */}
      <SharedRichTextInput
        label="Summary finding(Exec Summary)"
        value={issue.summaryFinding || ''}
        onChange={(val) => onFieldChange('summaryFinding', val)}
        placeholder="Brief executive summary narrative of finding..."
        disabled={isFieldDisabled}
        minHeight={90}
        extraHeaderActions={renderCommentTrigger('summaryFinding', 'Summary finding(Exec Summary)')}
      />

      {/* 7. Exception Remed comments */}
      <SharedRichTextInput
        label="Exception Remed comments"
        value={issue.exceptionRemedComments || ''}
        onChange={(val) => onFieldChange('exceptionRemedComments', val)}
        placeholder="Remediation comments..."
        disabled={isFieldDisabled}
        minHeight={80}
        extraHeaderActions={renderCommentTrigger('exceptionRemedComments', 'Exception Remed comments')}
      />

      {/* 8. Properties */}
      <SharedRichTextInput
        label="Properties"
        value={issue.properties || ''}
        onChange={(val) => onFieldChange('properties', val)}
        placeholder="Teammate properties..."
        disabled={isFieldDisabled}
        minHeight={80}
        extraHeaderActions={renderCommentTrigger('properties', 'Properties')}
      />

      {/* 9. Report Reference & 10. Issue/ Finding Cause type */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <SharedTextInput
          label="Report Reference"
          type="number"
          value={
            issue.isExcluded ||
            issue.status === 'Excluded' ||
            issue.reportRef === undefined ||
            issue.reportRef === null
              ? ''
              : String(issue.reportRef)
          }
          onChange={(val) => onFieldChange('reportRef', val ? Number(val) : 1)}
          disabled={isFieldDisabled}
          readOnly
          placeholder={issue.isExcluded || issue.status === 'Excluded' ? 'Excluded' : '1'}
          extraHeaderActions={renderCommentTrigger('reportRef', 'Report Reference')}
        />
        <SharedSelect
          label="Issue/ Finding Cause type"
          value={issue.rootCauseType || issue.issueCauseType || ''}
          onChange={(val) => {
            patchFields({ rootCauseType: val, issueCauseType: val });
          }}
          options={rootCauseTypeOptions}
          disabled={isFieldDisabled}
          placeholder="Select Cause Type..."
          extraHeaderActions={renderCommentTrigger('rootCauseType', 'Issue/ Finding Cause type')}
        />
      </div>

      {/* 11. Sox Reportable & 12. Key Theme */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <SharedSelect
          label="Sox Reportable"
          value={issue.soxReportable || ''}
          onChange={(val) => onFieldChange('soxReportable', val)}
          options={soxReportableOptions}
          disabled={isFieldDisabled}
          placeholder="Select SOX Reportable..."
          extraHeaderActions={renderCommentTrigger('soxReportable', 'Sox Reportable')}
        />
        <SharedSelect
          label="Key Theme"
          value={issue.keyTheme || ''}
          onChange={(val) => onFieldChange('keyTheme', val)}
          options={keyThemeOptions}
          disabled={isFieldDisabled}
          placeholder="Select Key Theme..."
          extraHeaderActions={renderCommentTrigger('keyTheme', 'Key Theme')}
        />
      </div>

      {/* 13. Area & 14. Repeat Finding */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <SharedSelect
          label="Area"
          value={issue.processArea || issue.accountableProcessArea || ''}
          onChange={(val) => {
            patchFields({ processArea: val, accountableProcessArea: val });
          }}
          options={processAreaOptions}
          disabled={isFieldDisabled}
          placeholder="Select Area..."
          extraHeaderActions={renderCommentTrigger('processArea', 'Area')}
        />
        <SharedSelect
          label="Repeat Finding"
          value={issue.repeatFinding || ''}
          onChange={(val) => onFieldChange('repeatFinding', val)}
          options={repeatFindingOptions.length > 0 ? repeatFindingOptions : [{ value: 'No', label: 'No' }, { value: 'Yes', label: 'Yes' }]}
          disabled={isFieldDisabled}
          placeholder="Select Repeat Finding..."
          extraHeaderActions={renderCommentTrigger('repeatFinding', 'Repeat Finding')}
        />
      </div>

      {/* 15. IT asset accountable sector & 16. Accountable Function */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <SharedSelect
          label="IT asset accountable sector"
          value={issue.itAssetAccountableSector || ''}
          onChange={(val) => onFieldChange('itAssetAccountableSector', val)}
          options={itAssetAccountableSectorOptions}
          disabled={isFieldDisabled}
          placeholder="Select Sector..."
          extraHeaderActions={renderCommentTrigger('itAssetAccountableSector', 'IT asset accountable sector')}
        />
        <SharedSelect
          label="Accountable Function"
          value={issue.accountableFunction || ''}
          onChange={(val) => onFieldChange('accountableFunction', val)}
          options={accountableFunctionOptions}
          disabled={isFieldDisabled}
          placeholder="Select Accountable Function..."
          extraHeaderActions={renderCommentTrigger('accountableFunction', 'Accountable Function')}
        />
      </div>

      {/* 17. Impacted Region & 18. Impacted Sector */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        <SharedSelect
          label="Impacted Region"
          value={issue.impactedRegion || ''}
          onChange={(val) => onFieldChange('impactedRegion', val)}
          options={impactedRegionOptions}
          disabled={isFieldDisabled}
          placeholder="Select Region..."
          extraHeaderActions={renderCommentTrigger('impactedRegion', 'Impacted Region')}
        />
        <SharedSelect
          label="Impacted Sector"
          value={issue.impactedSector || ''}
          onChange={(val) => onFieldChange('impactedSector', val)}
          options={impactedSectorOptions}
          disabled={isFieldDisabled}
          placeholder="Select Sector..."
          extraHeaderActions={renderCommentTrigger('impactedSector', 'Impacted Sector')}
        />
      </div>

      {/* 19. Impacted MRC */}
      <SharedSelect
        label="Impacted MRC"
        value={issue.impactedMrc || ''}
        onChange={(val) => onFieldChange('impactedMrc', val)}
        options={impactedMrcOptions}
        disabled={isFieldDisabled}
        placeholder="Select Impacted MRC..."
        extraHeaderActions={renderCommentTrigger('impactedMrc', 'Impacted MRC')}
      />

      {/* 20. Issue/Finding Owner(s) */}
      <SharedMultiSelect
        label="Issue/Finding Owner(s)"
        value={findingOwnerIds}
        onChange={(vals) => {
          const existingOwnerMap = new Map(
            (Array.isArray(issue.findingOwners) ? issue.findingOwners : []).map((fo) => [
              fo.ownerId || fo.id,
              fo,
            ])
          );
          const mappedOwners = vals.map((id) => {
            const u = ownerSearch.systemUsers.find((usr) => usr.value === id);
            const prevOwner = existingOwnerMap.get(id);
            return {
              id,
              ioid: id,
              issueId: issue.id,
              ownerId: id,
              ownerName: u?.label || prevOwner?.ownerName || id,
              ownerEmail: u?.email || prevOwner?.ownerEmail || '',
            };
          });
          onFieldChange('findingOwners', mappedOwners);
        }}
        onInputChange={(val, reason) => ownerSearch.handleSearchUsers?.(val, reason)}
        loading={ownerSearch.isUsersLoading}
        loadingText="Searching users..."
        hasMore={ownerSearch.hasMoreUsers}
        isLoadingMore={ownerSearch.isLoadingMoreUsers}
        onLoadMore={ownerSearch.handleLoadMoreUsers}
        options={ownerSearch.systemUsers}
        disabled={isFieldDisabled}
        placeholder="Search Issue/Finding Owner(s) by name or email..."
      />

      {/* 21. Recommendation Title */}
      <SharedRichTextInput
        label="Recommendation Title"
        value={issue.recommendationTitle || ''}
        onChange={(val) => onFieldChange('recommendationTitle', val)}
        placeholder="Recommendation title..."
        disabled={isFieldDisabled}
        minHeight={80}
        extraHeaderActions={renderCommentTrigger('recommendationTitle', 'Recommendation Title')}
      />

      {/* 22. Recommendation Details */}
      <SharedRichTextInput
        label="Recommendation Details"
        value={issue.recommendationDetails || ''}
        onChange={(val) => onFieldChange('recommendationDetails', val)}
        placeholder="Detailed recommendation narrative..."
        disabled={isFieldDisabled}
        minHeight={90}
        extraHeaderActions={renderCommentTrigger('recommendationDetails', 'Recommendation Details')}
      />

      {/* 23. Workflow */}
      <SharedRichTextInput
        label="Workflow"
        value={issue.workflow || ''}
        onChange={(val) => onFieldChange('workflow', val)}
        placeholder="Workflow instructions or stage notes..."
        disabled={isFieldDisabled}
        minHeight={80}
        extraHeaderActions={renderCommentTrigger('workflow', 'Workflow')}
      />

      {/* 25. Initial agreed remediation date & 26. Revised Remediation date */}
      {(() => {
        const toDateInput = (raw?: string | null): string => {
          if (!raw) return '';
          const s = String(raw).trim();
          if (!s) return '';
          if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
          const d = new Date(s);
          if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1753) return '';
          return d.toISOString().slice(0, 10);
        };
        const initialAgreedVal = toDateInput(
          issue.initialAgreedRemediationDate !== undefined
            ? issue.initialAgreedRemediationDate
            : issue.agreedRemediationDate !== undefined
              ? issue.agreedRemediationDate
              : issue.remediationTargetDate
        );
        const revisedVal = toDateInput(
          issue.revisedRemediationDate !== undefined
            ? issue.revisedRemediationDate
            : issue.exceptionRemedDate
        );
        const todayIso = getTodayLocalIsoDate();
        const isPastInitial = !isFieldDisabled && isPastDate(initialAgreedVal);
        const isPastRevised = !isFieldDisabled && isPastDate(revisedVal);
        return (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <SharedTextInput
              label="Initial agreed remediation date"
              type="date"
              min={todayIso}
              value={initialAgreedVal}
              onChange={(val) => {
                patchFields({
                  initialAgreedRemediationDate: val,
                  agreedRemediationDate: val,
                  remediationTargetDate: val,
                });
              }}
              error={isPastInitial}
              errorMessage={isPastInitial ? 'Initial agreed remediation date cannot be a past date.' : undefined}
              disabled={isFieldDisabled}
              extraHeaderActions={renderCommentTrigger('agreedRemediationDate', 'Initial agreed remediation date')}
            />
            <SharedTextInput
              label="Revised Remediation date"
              type="date"
              min={todayIso}
              value={revisedVal}
              onChange={(val) => {
                patchFields({
                  revisedRemediationDate: val,
                  exceptionRemedDate: val,
                  hasExceptionRemedDate: Boolean(val),
                });
              }}
              error={isPastRevised}
              errorMessage={isPastRevised ? 'Revised Remediation date cannot be a past date.' : undefined}
              disabled={isFieldDisabled}
              extraHeaderActions={renderCommentTrigger('revisedRemediationDate', 'Revised Remediation date')}
            />
          </div>
        );
      })()}

      {/* 27. Assignments */}
      <SharedRichTextInput
        label="Assignments"
        value={issue.assignments || ''}
        onChange={(val) => onFieldChange('assignments', val)}
        placeholder="Staff and review assignments notes..."
        disabled={isFieldDisabled}
        minHeight={80}
        extraHeaderActions={renderCommentTrigger('assignments', 'Assignments')}
      />
    </div>
  );
};

export default WorkpaperTaxonomiesTab;
