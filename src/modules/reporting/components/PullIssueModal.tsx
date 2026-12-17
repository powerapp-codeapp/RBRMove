import React, { useState, useEffect } from 'react';
import { ArrowUpRight, ArrowRight } from 'lucide-react';
import type { Issue } from '../../../types/dataverse.types';
import { SharedButton } from '../../../components/shared/buttons/SharedButton';
import { SharedTextArea } from '../../../components/shared/inputs/SharedTextArea';
import { derivePullTargetStatusForRole } from '../../../services/dataverseReportingService';

interface PullIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  issue: Issue | null;
  allIssues?: Issue[];
  currentUser?: { name?: string; role?: string; email?: string; userId?: string };
  userRole?: string;
  onConfirmPullIssue: (issueId: string, reason: string, targetStatus: string) => Promise<void> | void;
}

export const PullIssueModal: React.FC<PullIssueModalProps> = ({
  isOpen,
  onClose,
  issue,
  currentUser,
  userRole,
  onConfirmPullIssue,
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setError('');
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen || !issue) return null;

  const effectiveRole = userRole || currentUser?.role || 'Team Coordinator';
  const targetInfo = derivePullTargetStatusForRole(effectiveRole);

  const handleConfirm = async () => {
    if (!reason.trim()) {
      setError('Please provide a reason for pulling this finding forward.');
      return;
    }
    try {
      setIsSubmitting(true);
      await onConfirmPullIssue(issue.id, reason.trim(), targetInfo.statusText);
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Failed to pull issue forward. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '8px',
          maxWidth: '500px',
          width: '100%',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.16)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid #E2E8F0',
          padding: '20px 24px',
          gap: '18px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#000099',
              flexShrink: 0,
            }}
          >
            <ArrowUpRight style={{ width: '16px', height: '16px' }} />
          </div>
          <h3
            className="type-modal-title"
            style={{
              margin: 0,
              fontSize: 'var(--type-modal-title-size, 15px)',
              fontWeight: 700,
              color: '#0F172A',
              lineHeight: 1.35,
            }}
          >
            Pull Issue
          </h3>
        </div>

        {/* Stage Transition Preview + Reason Input */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 500 }}>Current Stage</span>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#334155',
                  backgroundColor: '#FFFFFF',
                  padding: '3px 10px',
                  borderRadius: '4px',
                  border: '1px solid #CBD5E1',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {issue.status || 'Pending Staff'}
              </span>
            </div>

            <ArrowRight size={15} color="#94A3B8" style={{ marginTop: '16px' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 500 }}>Pulling Forward To</span>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#000099',
                  backgroundColor: '#EFF6FF',
                  padding: '3px 10px',
                  borderRadius: '4px',
                  border: '1px solid #BFDBFE',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {targetInfo.statusText}
              </span>
            </div>
          </div>

          <SharedTextArea
            label="Pull Reason"
            required
            value={reason}
            onChange={(val) => {
              setReason(val);
              if (error) setError('');
            }}
            placeholder="State why you are pulling this finding forward into your queue..."
            rows={4}
            error={Boolean(error)}
            errorMessage={error || undefined}
            disabled={isSubmitting}
          />
        </div>

        {/* Modal Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
          }}
        >
          <SharedButton variant="outline" size="small" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </SharedButton>
          <SharedButton variant="primary" size="small" onClick={handleConfirm} disabled={isSubmitting}>
            {isSubmitting ? 'Pulling Issue...' : 'Confirm Pull Issue'}
          </SharedButton>
        </div>
      </div>
    </div>
  );
};

export default PullIssueModal;
