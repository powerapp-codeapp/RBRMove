import React, { useState, useEffect } from 'react';
import type { Issue, AuditTrailLog } from '../../../types/dataverse.types';
import { WorkflowModal } from './WorkflowModal';
import { AiVersionCompareModal, type AiFields } from './AiVersionCompareModal';
import { synthesizeAiDraft } from '../utils/aiSynthesisHelper';
import { CreateIssueDialog } from './CreateIssueDialog';
import { IssueLogsDialog } from './IssueLogsDialog';
import { CallbackModal } from './CallbackModal';
import { PullIssueModal } from './PullIssueModal';
import { SendToModal } from './SendToModal';
import { ExcludeIssueModal } from './ExcludeIssueModal';
import { InactivityCountdownModal } from './InactivityCountdownModal';
import { WorkflowRemarksModal } from './WorkflowRemarksModal';

export interface StudioDialogContainerProps {
  // Workflow Modal
  isWorkflowModalOpen: boolean;
  onCloseWorkflowModal: () => void;
  workflowScope: 'issue' | 'report';
  activeEngagement: any;
  selectedIssue: Issue | null;
  issues: Issue[];

  // AI Compare Dialog
  isAiCompareOpen: boolean;
  onCloseAiCompare: () => void;
  onApplyAiMerge: (mergedFields: Partial<Issue>) => void;

  // Create Issue Dialog
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  selectedEngagementId?: string | null;
  currentRole: string;
  currentUser: any;
  onCreateNewIssue: (newFinding: any, statusAction?: 'draft' | 'submit') => Promise<boolean | void> | void;

  // Issue / Report Logs Dialog
  isLogsOpen: boolean;
  onCloseLogs: () => void;
  logsScope: 'issue' | 'report';
  auditLogs: AuditTrailLog[];

  // Callback Modal
  isCallbackModalOpen: boolean;
  onCloseCallback: () => void;
  callbackTargetIssue: Issue | null;
  onConfirmCallback: (issueId: string, reason: string, targetStatus: string) => Promise<void> | void;

  // Pull Issue Modal
  isPullModalOpen?: boolean;
  onClosePullModal?: () => void;
  pullTargetIssue?: Issue | null;
  onConfirmPullIssue?: (issueId: string, reason: string, targetStatus: string) => Promise<void> | void;

  // Send To Modal
  isSendToModalOpen: boolean;
  onCloseSendTo: () => void;
  sendToTargetIssue: Issue | null;
  onConfirmSendTo: (issueId: string, recipient: any, remarks: string) => Promise<void> | void;

  // Exclude Modal
  isExcludeModalOpen: boolean;
  onCloseExclude: () => void;
  issueToExclude: Issue | null;
  onConfirmExclude: (issueId: string, reason: string) => Promise<void>;

  // Inactivity Lock Modal
  isWarningOpen: boolean;
  secondsRemaining: number;
  onKeepWorking: () => void;
  onManualUnlock: () => void;

  // Report Workflow Remarks Modal
  reportRemarksConfig: {
    isOpen: boolean;
    title: string;
    actionLabel: string;
    currentStatus?: string;
    targetStatus: string;
    actionType: string;
  } | null;
  onCloseReportRemarks: () => void;
  onConfirmReportRemarks: (remarks: string) => Promise<boolean | void>;
}

export const StudioDialogContainer: React.FC<StudioDialogContainerProps> = ({
  isWorkflowModalOpen,
  onCloseWorkflowModal,
  workflowScope,
  activeEngagement,
  selectedIssue,
  issues,
  isAiCompareOpen,
  onCloseAiCompare,
  onApplyAiMerge,
  isCreateOpen,
  onCloseCreate,
  selectedEngagementId,
  currentRole,
  currentUser,
  onCreateNewIssue,
  isLogsOpen,
  onCloseLogs,
  logsScope,
  auditLogs: _auditLogs,
  isCallbackModalOpen,
  onCloseCallback,
  callbackTargetIssue,
  onConfirmCallback,
  isPullModalOpen = false,
  onClosePullModal,
  pullTargetIssue = null,
  onConfirmPullIssue,
  isSendToModalOpen,
  onCloseSendTo,
  sendToTargetIssue,
  onConfirmSendTo,
  isExcludeModalOpen,
  onCloseExclude,
  issueToExclude,
  onConfirmExclude,
  isWarningOpen,
  secondsRemaining,
  onKeepWorking,
  onManualUnlock,
  reportRemarksConfig,
  onCloseReportRemarks,
  onConfirmReportRemarks,
}) => {
  const resolvedEngagementId = selectedEngagementId || activeEngagement?.id || '';
  const resolvedEngagementTitle =
    activeEngagement?.engagementName ||
    activeEngagement?.title ||
    activeEngagement?.engagement ||
    activeEngagement?.fileName ||
    resolvedEngagementId ||
    'Audit Report';

  const [previousAiData, setPreviousAiData] = useState<AiFields | null>(null);
  const [candidateAiData, setCandidateAiData] = useState<AiFields | null>(null);
  const [selectedComparisonVersions, setSelectedComparisonVersions] = useState<
    Record<keyof AiFields, 'candidate' | 'previous'>
  >({
    updatedIssueHeader: 'candidate',
    description: 'candidate',
    rootCause: 'candidate',
    impact: 'candidate',
    recommendation: 'candidate',
    nonComplianceReferences: 'candidate',
  });

  useEffect(() => {
    if (isAiCompareOpen && selectedIssue) {
      const prev: AiFields = {
        updatedIssueHeader: selectedIssue.title || '',
        description: selectedIssue.issueNarrative || selectedIssue.description || selectedIssue.issue || '',
        rootCause: selectedIssue.rootCause || '',
        impact: selectedIssue.impact || '',
        recommendation: selectedIssue.recommendation || '',
        nonComplianceReferences: selectedIssue.nonComplianceReferences || '',
      };
      setPreviousAiData(prev);

      const funcTrack: 'IT' | 'FinOps' =
        String(selectedIssue.function || selectedIssue.tech || '').toUpperCase().includes('FIN')
          ? 'FinOps'
          : 'IT';
      const synthesized = synthesizeAiDraft(
        selectedIssue.testProcedureCode || '',
        selectedIssue.originalIssue || prev.description || prev.updatedIssueHeader,
        funcTrack,
        {},
        (selectedIssue.activeAiVersionNumber || 1) + 1,
        selectedIssue.processArea || 'Access Control & IAM',
        selectedIssue.criticality || 'Major',
        resolvedEngagementId || 'REP-2026-001'
      );
      setCandidateAiData(synthesized);
      setSelectedComparisonVersions({
        updatedIssueHeader: 'candidate',
        description: 'candidate',
        rootCause: 'candidate',
        impact: 'candidate',
        recommendation: 'candidate',
        nonComplianceReferences: 'candidate',
      });
    }
  }, [isAiCompareOpen, selectedIssue, resolvedEngagementId]);

  return (
    <>
      {/* Workflow Modal */}
      <WorkflowModal
        isOpen={isWorkflowModalOpen}
        onClose={onCloseWorkflowModal}
        job={activeEngagement}
        issue={workflowScope === 'issue' ? (selectedIssue || undefined) : undefined}
        issues={issues}
        title={workflowScope === 'issue' ? 'Issue Workflow Pipeline' : 'Audit Report Workflow Pipeline'}
        type="audit"
      />

      {/* AI Version Comparison & Merge Modal (Unified Rich Text Compare Dialog) */}
      {selectedIssue && (
        <AiVersionCompareModal
          open={isAiCompareOpen}
          currentVersionNumber={selectedIssue.activeAiVersionNumber || 1}
          previousAiData={previousAiData}
          candidateAiData={candidateAiData}
          selectedComparisonVersions={selectedComparisonVersions}
          onSelectVersion={(field, ver) =>
            setSelectedComparisonVersions((prev) => ({ ...prev, [field]: ver }))
          }
          onEditPreviousField={(field, val) =>
            setPreviousAiData((prev) => (prev ? { ...prev, [field]: val } : null))
          }
          onEditCandidateField={(field, val) =>
            setCandidateAiData((prev) => (prev ? { ...prev, [field]: val } : null))
          }
          onKeepPrevious={() => {
            if (previousAiData) {
              onApplyAiMerge({
                title: previousAiData.updatedIssueHeader,
                issueNarrative: previousAiData.description,
                description: previousAiData.description,
                rootCause: previousAiData.rootCause,
                impact: previousAiData.impact,
                recommendation: previousAiData.recommendation,
                nonComplianceReferences: previousAiData.nonComplianceReferences,
              });
            }
            onCloseAiCompare();
          }}
          onKeepSelected={() => {
            if (previousAiData && candidateAiData) {
              const pick = (k: keyof AiFields) =>
                selectedComparisonVersions[k] === 'candidate' ? candidateAiData[k] : previousAiData[k];
              const desc = pick('description');
              onApplyAiMerge({
                title: pick('updatedIssueHeader'),
                issueNarrative: desc,
                description: desc,
                rootCause: pick('rootCause'),
                impact: pick('impact'),
                recommendation: pick('recommendation'),
                nonComplianceReferences: pick('nonComplianceReferences'),
              });
            }
            onCloseAiCompare();
          }}
          onDiscard={onCloseAiCompare}
        />
      )}

      {/* Add New Finding Dialog */}
      <CreateIssueDialog
        open={isCreateOpen}
        onClose={onCloseCreate}
        engagementId={resolvedEngagementId}
        engagementName={resolvedEngagementTitle}
        job={activeEngagement}
        userRole={currentRole}
        currentUser={currentUser}
        onSave={onCreateNewIssue}
      />

      {/* Event History & Track Changes Dialog */}
      <IssueLogsDialog
        open={isLogsOpen}
        onClose={onCloseLogs}
        issueId={selectedIssue?.id || ''}
        issueTitle={selectedIssue?.title || 'Audit Finding'}
        issue={selectedIssue}
        issues={issues}
        assignedUsers={activeEngagement?.assignedUsers || []}
        engagementId={resolvedEngagementId}
        engagementTitle={resolvedEngagementTitle}
        initialScope={logsScope}
      />

      {/* Call Back Modal */}
      <CallbackModal
        isOpen={isCallbackModalOpen}
        onClose={onCloseCallback}
        issue={callbackTargetIssue}
        currentUser={currentUser}
        userRole={currentRole}
        onConfirmCallback={onConfirmCallback}
      />

      {/* Pull Issue Forward Modal */}
      {onClosePullModal && onConfirmPullIssue && (
        <PullIssueModal
          isOpen={isPullModalOpen}
          onClose={onClosePullModal}
          issue={pullTargetIssue}
          allIssues={issues}
          currentUser={currentUser}
          userRole={currentRole}
          onConfirmPullIssue={onConfirmPullIssue}
        />
      )}

      {/* Send To Peer Handover Modal */}
      <SendToModal
        isOpen={isSendToModalOpen}
        onClose={onCloseSendTo}
        issue={sendToTargetIssue}
        assignedUsers={activeEngagement?.assignedUsers || []}
        currentUser={currentUser}
        userRole={currentRole}
        onConfirmSendTo={onConfirmSendTo}
      />

      {/* Exclude Finding Modal */}
      <ExcludeIssueModal
        isOpen={isExcludeModalOpen}
        onClose={onCloseExclude}
        issue={issueToExclude}
        currentUser={currentUser}
        onConfirmExclude={onConfirmExclude}
      />

      {/* Inactivity Warning & Auto-Unlock Countdown Modal */}
      <InactivityCountdownModal
        isOpen={isWarningOpen}
        secondsRemaining={secondsRemaining}
        onKeepWorking={onKeepWorking}
        onUnlockNow={onManualUnlock}
        issueTitle={selectedIssue?.title}
      />

      {/* Report-Level Workflow Transition with Remarks Modal */}
      <WorkflowRemarksModal
        isOpen={Boolean(reportRemarksConfig?.isOpen)}
        onClose={onCloseReportRemarks}
        title={reportRemarksConfig?.title || 'Report Workflow Transition'}
        actionLabel={reportRemarksConfig?.actionLabel || 'Submit'}
        itemTitle={resolvedEngagementTitle}
        currentStatusText={reportRemarksConfig?.currentStatus}
        targetStatusText={reportRemarksConfig?.targetStatus}
        onConfirm={onConfirmReportRemarks}
      />
    </>
  );
};

export default StudioDialogContainer;
