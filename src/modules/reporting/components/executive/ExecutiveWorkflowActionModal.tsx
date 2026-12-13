import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Send, CheckCircle2, X, Loader2, AlertTriangle } from 'lucide-react';
import { SharedButton, SharedSelect } from '../../../../components/shared';
import type {
  ExecutivePersonaTier,
  ExecutiveTrack,
} from '../../../../types/dataverse.types';
import type { EngagementExecAssignmentProfile } from '../../utils/executiveWorkflowEngine';

export type ExecutiveWorkflowModalAction =
  | 'pull'
  | 'call_back'
  | 'send_to'
  | 'complete_both'
  | 'submit_complete_confirm';

export interface ExecutiveWorkflowActionModalProps {
  isOpen: boolean;
  action: ExecutiveWorkflowModalAction;
  track: ExecutiveTrack;
  callerTier: ExecutivePersonaTier | null;
  profile: EngagementExecAssignmentProfile;
  availableTiers?: ExecutivePersonaTier[];
  defaultTargetTier?: ExecutivePersonaTier | null;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    targetTier?: ExecutivePersonaTier;
    remarks: string;
  }) => void | Promise<void>;
}

/**
 * Unified modal for Executive Summary workflow actions (Q14-Q22, Q30-Q31, Q35):
 * - pull: Select assigned downward tier (unassigned omitted) + mandatory reason -> In progress [Fn] [Caller]
 * - call_back: Mandatory reason -> Re-evaluation [Fn] [Caller]
 * - send_to: Select single-track assigned peer + mandatory reason -> Re-evaluation [Fn] [Target]
 * - complete_both: Confirm completing both IT and FinOps functions
 * - submit_complete_confirm: Confirm completing track when all upper tiers are unassigned
 */
export const ExecutiveWorkflowActionModal: React.FC<ExecutiveWorkflowActionModalProps> = ({
  isOpen,
  action,
  track,
  callerTier,
  profile,
  availableTiers = [],
  defaultTargetTier = null,
  isSubmitting = false,
  errorMessage,
  onClose,
  onConfirm,
}) => {
  const [selectedTier, setSelectedTier] = useState<string>(
    () => defaultTargetTier || availableTiers[0] || ''
  );
  const [remarks, setRemarks] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const tierOptions = useMemo(() => {
    return availableTiers.map((t) => {
      const holders = profile.ownersByTrackTier[track]?.[t] || [];
      const names = holders
        .map((h) => h.displayName || h.name)
        .filter(Boolean)
        .join(', ');
      return {
        value: t,
        label: names ? `${track} ${t} (${names})` : `${track} ${t}`,
      };
    });
  }, [availableTiers, profile.ownersByTrackTier, track]);

  if (!isOpen) return null;

  const requiresRemarks = action === 'pull' || action === 'call_back' || action === 'send_to';
  const requiresTierSelect = action === 'pull' || action === 'send_to';

  const modalConfig = (() => {
    switch (action) {
      case 'pull':
        return {
          title: `Pull ${track} Executive Summary`,
          subtitle: `Pull from a downward role into In Progress ${track} ${callerTier || ''}`,
          icon: <ArrowDownLeft size={19} color="#000099" />,
          toneBg: '#EFF6FF',
          toneBorder: '#BFDBFE',
          tierLabel: 'Pull From Role',
          remarksLabel: 'Mandatory Reason for Pulling Summary',
          remarksPlaceholder: 'Explain why you are pulling the summary forward...',
          confirmLabel: 'Pull Summary',
          confirmVariant: 'primary' as const,
        };
      case 'call_back':
        return {
          title: `Call Back ${track} Executive Summary`,
          subtitle: `Recall into Re-evaluation ${track} ${callerTier || ''}`,
          icon: <ArrowUpRight size={19} color="#B45309" />,
          toneBg: '#FFFBEB',
          toneBorder: '#FDE68A',
          tierLabel: '',
          remarksLabel: 'Mandatory Reason for Callback',
          remarksPlaceholder: 'Provide detailed justification for calling this summary back...',
          confirmLabel: 'Confirm Callback',
          confirmVariant: 'danger' as const,
        };
      case 'send_to':
        return {
          title: `Send To (${track} Track)`,
          subtitle: `Re-route within ${track} function to an assigned peer`,
          icon: <Send size={18} color="#000099" />,
          toneBg: '#EFF6FF',
          toneBorder: '#BFDBFE',
          tierLabel: `Select ${track} Recipient Role`,
          remarksLabel: 'Mandatory Routing Remarks',
          remarksPlaceholder: 'Provide instructions or review notes for the recipient...',
          confirmLabel: 'Send Summary',
          confirmVariant: 'primary' as const,
        };
      case 'complete_both':
        return {
          title: 'Mark Completed for Both Functions',
          subtitle: 'Finalize both IT and FinOps Executive Summary tracks',
          icon: <CheckCircle2 size={19} color="#15803D" />,
          toneBg: '#F0FDF4',
          toneBorder: '#BBF7D0',
          tierLabel: '',
          remarksLabel: 'Optional Completion Remarks',
          remarksPlaceholder: 'Optional notes for final completion log...',
          confirmLabel: 'Mark Completed for Both',
          confirmVariant: 'primary' as const,
        };
      case 'submit_complete_confirm':
        return {
          title: `Complete ${track} Executive Summary Track`,
          subtitle: `No upper reviewers assigned above ${callerTier || 'current tier'}`,
          icon: <AlertTriangle size={19} color="#B45309" />,
          toneBg: '#FFFBEB',
          toneBorder: '#FDE68A',
          tierLabel: '',
          remarksLabel: 'Optional Completion Remarks',
          remarksPlaceholder: 'Optional notes for final audit trail...',
          confirmLabel: `Complete ${track} Track`,
          confirmVariant: 'primary' as const,
        };
    }
  })();

  const handleConfirmClick = () => {
    if (requiresTierSelect && !selectedTier) {
      setValidationError('Please select a target role.');
      return;
    }
    if (requiresRemarks && !remarks.trim()) {
      setValidationError('Please provide a reason/remarks before proceeding.');
      return;
    }
    setValidationError(null);
    onConfirm({
      targetTier: (selectedTier || callerTier || undefined) as ExecutivePersonaTier | undefined,
      remarks: remarks.trim(),
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
      }}
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '500px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.16)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '15px 20px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '9px',
                backgroundColor: modalConfig.toneBg,
                border: `1px solid ${modalConfig.toneBorder}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {modalConfig.icon}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 700, color: '#0F172A' }}>
                {modalConfig.title}
              </h3>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                {modalConfig.subtitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            style={{
              background: 'none',
              border: 'none',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              padding: '5px',
              color: '#94A3B8',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {action === 'complete_both' && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: '#F0FDF4',
                border: '1px solid #BBF7D0',
                fontSize: '12.5px',
                color: '#166534',
                lineHeight: 1.5,
              }}
            >
              Both the <strong>IT Track</strong> and <strong>FinOps Track</strong> will be set to{' '}
              <strong>Completed</strong>, transitioning the engagement Executive Summary to{' '}
              <strong>Completed</strong>. (Report remains open to authorized Call Back until VP clicks{' '}
              <strong>Push to TeamMate</strong>.)
            </div>
          )}

          {action === 'submit_complete_confirm' && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                fontSize: '12.5px',
                color: '#92400E',
                lineHeight: 1.5,
              }}
            >
              There are no assigned reviewers above <strong>{track} {callerTier}</strong> on this
              engagement. Submitting now will mark the <strong>{track}</strong> Executive Summary track
              as <strong>Completed</strong>. Do you want to proceed?
            </div>
          )}

          {requiresTierSelect && (
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#334155',
                  marginBottom: '6px',
                }}
              >
                {modalConfig.tierLabel} <span style={{ color: '#EB1700' }}>*</span>
              </label>
              <SharedSelect
                value={selectedTier}
                onChange={(val) => {
                  setSelectedTier(val);
                  if (validationError) setValidationError(null);
                }}
                options={tierOptions}
                size="small"
                disabled={isSubmitting}
              />
            </div>
          )}

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '12.5px',
                fontWeight: 700,
                color: '#334155',
                marginBottom: '6px',
              }}
            >
              {modalConfig.remarksLabel}{' '}
              {requiresRemarks && <span style={{ color: '#EB1700' }}>*</span>}
            </label>
            <textarea
              rows={3}
              value={remarks}
              disabled={isSubmitting}
              onChange={(e) => {
                setRemarks(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder={modalConfig.remarksPlaceholder}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                fontFamily: 'inherit',
                color: '#0F172A',
                resize: 'vertical',
                outline: 'none',
              }}
            />
          </div>

          {(validationError || errorMessage) && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: '6px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                fontSize: '12px',
                color: '#991B1B',
              }}
            >
              {validationError || errorMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '13px 20px',
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
          }}
        >
          <SharedButton variant="outline" size="small" disabled={isSubmitting} onClick={onClose}>
            Cancel
          </SharedButton>
          <SharedButton
            variant={modalConfig.confirmVariant}
            size="small"
            disabled={isSubmitting}
            startIcon={isSubmitting ? <Loader2 size={14} className="animate-spin" /> : undefined}
            onClick={handleConfirmClick}
          >
            {isSubmitting ? 'Processing...' : modalConfig.confirmLabel}
          </SharedButton>
        </div>
      </div>
    </div>
  );
};

export default ExecutiveWorkflowActionModal;
