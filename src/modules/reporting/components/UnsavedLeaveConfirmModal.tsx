import React from 'react';
import { AlertTriangle, Loader2, Save, Unlock, X } from 'lucide-react';
import { SharedButton } from '../../../components/shared';

export interface UnsavedLeaveConfirmModalProps {
  isOpen: boolean;
  documentTitle: string;
  isBusy?: boolean;
  errorMessage?: string | null;
  onStay: () => void;
  onDiscardAndLeave: () => void | Promise<void>;
  onSaveAndLeave: () => void | Promise<void>;
}

/**
 * Confirmation dialog shown when a user holding an active editing lock tries to
 * navigate away without saving or submitting their uncommitted changes.
 */
export const UnsavedLeaveConfirmModal: React.FC<UnsavedLeaveConfirmModalProps> = ({
  isOpen,
  documentTitle,
  isBusy = false,
  errorMessage,
  onStay,
  onDiscardAndLeave,
  onSaveAndLeave,
}) => {
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
      }}
      onClick={() => {
        if (!isBusy) onStay();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-leave-title"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '500px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={18} color="#D97706" />
            </div>
            <div>
              <h3
                id="unsaved-leave-title"
                style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0F172A' }}
              >
                Unsaved Changes on Locked {documentTitle}
              </h3>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                Leaving this screen will release your editing lock
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onStay}
            aria-label="Stay on screen"
            style={{
              background: 'none',
              border: 'none',
              cursor: isBusy ? 'not-allowed' : 'pointer',
              padding: '5px',
              color: '#94A3B8',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <p style={{ margin: 0, fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
            You have unsaved changes and currently hold the editing lock on this{' '}
            <strong>{documentTitle}</strong>. Choose whether to save your changes before unlocking
            and leaving, or discard your unsaved edits.
          </p>

          {errorMessage && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: '6px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: '12px',
              }}
            >
              {errorMessage}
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
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <SharedButton variant="outline" size="small" disabled={isBusy} onClick={onStay}>
            Stay on Screen
          </SharedButton>
          <SharedButton
            variant="danger"
            size="small"
            disabled={isBusy}
            startIcon={isBusy ? <Loader2 size={13} className="animate-spin" /> : <Unlock size={13} />}
            onClick={() => void onDiscardAndLeave()}
          >
            Discard &amp; Unlock
          </SharedButton>
          <SharedButton
            variant="primary"
            size="small"
            disabled={isBusy}
            startIcon={isBusy ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            onClick={() => void onSaveAndLeave()}
          >
            Save, Unlock &amp; Leave
          </SharedButton>
        </div>
      </div>
    </div>
  );
};

export default UnsavedLeaveConfirmModal;
