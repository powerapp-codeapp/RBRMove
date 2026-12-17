import React from 'react';
import { PageHeader, SharedSelectButton } from '../../../components/shared';
import { WorkflowSubmitButton } from './WorkflowSubmitButton';
import {
  FileText,
  Download,
  GitBranch,
  History,
  CheckCircle2,
  Eye,
} from 'lucide-react';

export interface AuditReportHeaderToolbarProps {
  onBack: () => void;
  engagementTitle: string;
  isUnassignedAdmin: boolean;
  isManager: boolean;
  isDirector: boolean;
  isVP: boolean;
  isPreDirectorStage: boolean;
  allReadyForDirector: boolean;
  hasHigherTierBlockingReport?: boolean;
  allFunctionAtDirectorStage: boolean;
  allFunctionAtVpStage: boolean;
  isCallerFunctionCompleted?: boolean;
  callerDomainLabel?: string;
  allCompleted: boolean;
  hasCriticalFinding: boolean;
  readyIssuesCount: number;
  totalActiveIssuesCount: number;
  onManagerSubmitToDirector: () => Promise<boolean | void> | boolean | void;
  onOpenSubmitToDirectorRemarks: () => void;
  onDirectorSubmitToVP: () => Promise<boolean | void> | boolean | void;
  onOpenSubmitToVPRemarks: () => void;
  onSignOffAuditReport: () => Promise<boolean | void> | boolean | void;
  onOpenSignOffRemarks: () => void;
  hasSelectedIssue?: boolean;
  onDownloadReport: (format: 'pdf' | 'docx') => void;
  onOpenExecutiveReport: () => void;
  onOpenWorkflowModal: () => void;
  onOpenAuditTrailLogs: () => void;
}

export const AuditReportHeaderToolbar: React.FC<AuditReportHeaderToolbarProps> = ({
  onBack,
  engagementTitle,
  isUnassignedAdmin,
  isManager,
  isDirector,
  isVP,
  isPreDirectorStage,
  allReadyForDirector,
  hasHigherTierBlockingReport = false,
  allFunctionAtDirectorStage,
  allFunctionAtVpStage,
  isCallerFunctionCompleted = false,
  callerDomainLabel = '',
  allCompleted,
  hasCriticalFinding,
  readyIssuesCount,
  totalActiveIssuesCount,
  onManagerSubmitToDirector,
  onOpenSubmitToDirectorRemarks,
  onDirectorSubmitToVP,
  onOpenSubmitToVPRemarks,
  onSignOffAuditReport,
  onOpenSignOffRemarks,
  hasSelectedIssue = false,
  onDownloadReport,
  onOpenExecutiveReport,
  onOpenWorkflowModal,
  onOpenAuditTrailLogs,
}) => {
  return (
    <PageHeader
      onBack={onBack}
      backTitle="Back to Reporting Queue"
      title={`Audit Report — ${engagementTitle}`}
      actions={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Administrator Oversight (Read-Only) Badge */}
          {isUnassignedAdmin && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                borderRadius: '6px',
                backgroundColor: '#FEF3C7',
                border: '1px solid #FCD34D',
                color: '#92400E',
                fontSize: '12px',
                fontWeight: 600,
              }}
              title="Administrator Oversight Mode (Read-Only): You are viewing this engagement across the portfolio. To advance review tiers or edit findings, use Impersonate User to act on behalf of an assigned auditor."
            >
              <Eye size={14} color="#B45309" />
              <span>Administrator Oversight (Read-Only)</span>
            </div>
          )}

          {/* 1. Pre-Director Stage: Manager Submit to Director (Engagement-wide IT + FinOps) */}
          {isManager && isPreDirectorStage && (
            <WorkflowSubmitButton
              label="Submit to Director"
              disabled={!allReadyForDirector || totalActiveIssuesCount === 0}
              title={
                totalActiveIssuesCount === 0
                  ? 'Add or include at least one active finding before submitting Audit Report to Director.'
                  : allReadyForDirector
                    ? 'Submit Audit Report to Director'
                    : hasHigherTierBlockingReport
                      ? 'Call Back any Director/VP findings first so every active issue is Manager Completed before submitting to Director.'
                      : `Complete Manager review on all active issues before submitting to Director (${readyIssuesCount} of ${totalActiveIssuesCount} ready).`
              }
              onClickDirect={onManagerSubmitToDirector}
              onOpenRemarks={onOpenSubmitToDirectorRemarks}
            />
          )}

          {/* 2. Audit Director: Submit to VP (Function-Wise RL1–RL3) */}
          {isDirector && allFunctionAtDirectorStage && (
            <WorkflowSubmitButton
              label="Submit to VP"
              variant={hasCriticalFinding ? 'primary' : 'secondary'}
              onClickDirect={onDirectorSubmitToVP}
              onOpenRemarks={onOpenSubmitToVPRemarks}
              title={
                hasCriticalFinding
                  ? `Escalate ${callerDomainLabel || 'function'} findings to Vice President (Mandatory VP Sign-Off Rule: Critical issue present)`
                  : `Escalate ${callerDomainLabel || 'function'} findings to Vice President for executive review`
              }
            />
          )}

          {/* 3. Audit Director: Complete & Sign Off (Function-Wise, enabled when 0 Critical in function) */}
          {isDirector && allFunctionAtDirectorStage && (
            <WorkflowSubmitButton
              label="Sign Off"
              variant="success"
              disabled={hasCriticalFinding}
              onClickDirect={onSignOffAuditReport}
              onOpenRemarks={onOpenSignOffRemarks}
              title={
                hasCriticalFinding
                  ? `Mandatory VP Sign-Off Rule: ${callerDomainLabel || 'Function'} contains Critical finding; sign-off must be performed by Vice President.`
                  : `Officially complete and sign off ${callerDomainLabel || 'function'} Audit Report findings`
              }
            />
          )}

          {/* 4. VP Report Action: Complete & Sign Off (Function-Wise) */}
          {isVP && allFunctionAtVpStage && (
            <WorkflowSubmitButton
              label="Sign Off"
              variant="success"
              onClickDirect={onSignOffAuditReport}
              onOpenRemarks={onOpenSignOffRemarks}
              title={`Officially complete and sign off ${callerDomainLabel || 'function'} Audit Report findings`}
            />
          )}

          {/* 5. Completed status indicator (Engagement-wide Completed, OR Function-Wise Completed while opposite track remains open) */}
          {(allCompleted || isCallerFunctionCompleted) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '4px',
                backgroundColor: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#059669',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={14} />
              <span>
                {allCompleted
                  ? 'Report Completed'
                  : `${callerDomainLabel || 'Track'} Completed (Waiting on Other Track)`}
              </span>
            </div>
          )}

          {/* Standard Report Actions Dropdown */}
          <SharedSelectButton
            label="Report Actions"
            size="small"
            menuWidth={260}
            title="Audit Report Actions"
            items={[
              {
                key: 'download-pdf',
                label: hasSelectedIssue ? 'Download Issue (PDF)' : 'Download Report (PDF)',
                title: hasSelectedIssue
                  ? 'Download PDF for the currently selected issue'
                  : 'Download PDF containing all active issues in the Audit Report',
                icon: <Download style={{ width: '14px', height: '14px', color: '#eb1700' }} />,
                onClick: () => onDownloadReport('pdf'),
              },
              ...(allCompleted
                ? [
                    {
                      key: 'download-docx',
                      label: hasSelectedIssue
                        ? 'Download Issue (Word .docx)'
                        : 'Download Report (Word .docx)',
                      title: hasSelectedIssue
                        ? 'Download Word (.docx) for the currently selected issue'
                        : 'Download Word (.docx) containing all active issues in the Audit Report',
                      icon: <Download style={{ width: '14px', height: '14px', color: '#000099' }} />,
                      onClick: () => onDownloadReport('docx'),
                    },
                  ]
                : []),
              {
                key: 'executive-report',
                label: 'Executive Report',
                icon: <FileText style={{ width: '14px', height: '14px', color: '#000099' }} />,
                onClick: onOpenExecutiveReport,
              },
              {
                key: 'workflow-stages',
                label: 'Workflow',
                icon: <GitBranch style={{ width: '14px', height: '14px', color: '#000099' }} />,
                onClick: onOpenWorkflowModal,
              },
              {
                key: 'audit-trail-logs',
                label: 'Track Changes',
                icon: <History style={{ width: '14px', height: '14px', color: '#eb1700' }} />,
                onClick: onOpenAuditTrailLogs,
              },
            ]}
          />
        </div>
      }
    />
  );
};

export default AuditReportHeaderToolbar;

