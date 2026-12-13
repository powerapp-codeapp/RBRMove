import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { SharedButton, SharedFieldLabel, SharedTooltip } from '../../../../components/shared';
import type { ExecutiveProcessBreakdownItem } from '../../../../types/dataverse.types';

export interface ExecutiveProcessMatrixEditorProps {
  rows: ExecutiveProcessBreakdownItem[];
  onChange: (nextRows: ExecutiveProcessBreakdownItem[]) => void;
  remark?: string;
  onRemarkChange?: (nextRemark: string) => void;
  headerCommentTrigger?: React.ReactNode;
  onFocusField?: () => void;
  disabled?: boolean;
  readOnly?: boolean;
}

/**
 * Editable Process Breakdown Matrix (`f`).
 * - Process Area is a plain editable text input (no Dataverse lookup FK constraint).
 * - Counts come from AI / manual edits; UI computes Row Totals and Classification Totals dynamically.
 * - Exposes a single whole-matrix Comment trigger and AI Feedback panel (no row-level comments, no AI formatting).
 */
export const ExecutiveProcessMatrixEditor: React.FC<ExecutiveProcessMatrixEditorProps> = ({
  rows,
  onChange,
  remark = '',
  onRemarkChange,
  headerCommentTrigger,
  onFocusField,
  disabled = false,
  readOnly = false,
}) => {
  const isEditable = !disabled && !readOnly;
  const [isRemarkOpen, setIsRemarkOpen] = useState(false);
  const [localRemark, setLocalRemark] = useState(remark);

  const toggleRemarkPanel = () => {
    setIsRemarkOpen((prev) => {
      if (!prev) setLocalRemark(remark || '');
      return !prev;
    });
  };

  const handleRowChange = (
    idx: number,
    patch: Partial<ExecutiveProcessBreakdownItem>
  ) => {
    const next = rows.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onChange(next);
  };

  const handleCountChange = (
    idx: number,
    key: 'critical' | 'major' | 'minor',
    raw: string
  ) => {
    const cleaned = parseInt(raw.replace(/[^0-9]/g, ''), 10);
    handleRowChange(idx, { [key]: Number.isNaN(cleaned) ? 0 : Math.max(0, cleaned) });
  };

  const handleAddRow = () => {
    onFocusField?.();
    onChange([
      ...rows,
      {
        id: `proc-${Date.now()}-${rows.length + 1}`,
        name: '',
        critical: 0,
        major: 0,
        minor: 0,
      },
    ]);
  };

  const handleDeleteRow = (idx: number) => {
    onFocusField?.();
    onChange(rows.filter((_, i) => i !== idx));
  };

  const handleSaveRemark = () => {
    onRemarkChange?.(localRemark.trim());
    setIsRemarkOpen(false);
  };

  const totCritical = rows.reduce((sum, r) => sum + (Number(r.critical) || 0), 0);
  const totMajor = rows.reduce((sum, r) => sum + (Number(r.major) || 0), 0);
  const totMinor = rows.reduce((sum, r) => sum + (Number(r.minor) || 0), 0);
  const totAll = totCritical + totMajor + totMinor;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
      {/* Header Row: Title + Single Matrix Comment Button + AI Feedback */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <SharedFieldLabel
          label="Process Breakdown Matrix"
          style={{ marginBottom: 0 }}
          disabled={disabled}
        />

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          {headerCommentTrigger}

          {remark ? (
            <SharedTooltip
              title={`Feedback: "${remark}"${!isEditable ? '' : ' (Click to edit)'}`}
              placement="top"
            >
              <button
                type="button"
                onClick={() => isEditable && toggleRemarkPanel()}
                disabled={!isEditable}
                style={{
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '10px',
                  padding: '0 7px',
                  height: '18px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#1D4ED8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: isEditable ? 'pointer' : 'default',
                }}
              >
                <Plus size={11} style={{ color: '#1D4ED8' }} />
                <span>Feedback Added</span>
              </button>
            </SharedTooltip>
          ) : isEditable ? (
            <SharedTooltip title={isRemarkOpen ? 'Hide feedback' : 'Add feedback for AI'} placement="top">
              <button
                type="button"
                onClick={toggleRemarkPanel}
                style={{
                  background: isRemarkOpen ? '#EFF6FF' : 'transparent',
                  border: isRemarkOpen ? '1px solid #BFDBFE' : 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: isRemarkOpen ? '#000099' : '#64748B',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0 5px',
                  height: '18px',
                  borderRadius: '3px',
                }}
              >
                <Plus size={11} style={{ color: isRemarkOpen ? '#000099' : '#64748B' }} />
                <span>{isRemarkOpen ? 'Hide Feedback' : 'Add Feedback'}</span>
              </button>
            </SharedTooltip>
          ) : null}
        </div>
      </div>

      {/* Table */}
      <div
        style={{
          border: '1px solid #CBD5E1',
          borderRadius: '6px',
          overflow: 'hidden',
          backgroundColor: '#FFFFFF',
        }}
      >
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '12.5px',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
              <th style={{ textAlign: 'left', padding: '8px 10px', fontWeight: 700, color: '#334155' }}>
                Process Area
              </th>
              <th style={{ textAlign: 'center', padding: '8px 6px', fontWeight: 700, color: '#EB1700', width: '70px' }}>
                Crit
              </th>
              <th style={{ textAlign: 'center', padding: '8px 6px', fontWeight: 700, color: '#B45309', width: '70px' }}>
                Maj
              </th>
              <th style={{ textAlign: 'center', padding: '8px 6px', fontWeight: 700, color: '#15803D', width: '70px' }}>
                Min
              </th>
              <th style={{ textAlign: 'center', padding: '8px 6px', fontWeight: 700, color: '#0F172A', width: '64px' }}>
                Total
              </th>
              {isEditable && <th style={{ width: '36px' }} />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={isEditable ? 6 : 5}
                  style={{
                    padding: '14px',
                    textAlign: 'center',
                    color: '#64748B',
                    fontSize: '12px',
                  }}
                >
                  No process breakdown rows yet.{isEditable ? ' Click "Add Row" below to add one.' : ''}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const rowTotal =
                  (Number(row.critical) || 0) +
                  (Number(row.major) || 0) +
                  (Number(row.minor) || 0);
                return (
                  <tr key={row.id || `proc-row-${idx}`} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '5px 8px' }}>
                      <input
                        type="text"
                        value={row.name}
                        disabled={!isEditable}
                        placeholder=""
                        onFocus={() => onFocusField?.()}
                        onChange={(e) => handleRowChange(idx, { name: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '5px 8px',
                          fontSize: '12.5px',
                          borderRadius: '4px',
                          border: isEditable ? '1px solid #CBD5E1' : '1px solid transparent',
                          backgroundColor: isEditable ? '#FFFFFF' : '#FAFAFA',
                          color: '#212121',
                          outline: 'none',
                        }}
                      />
                    </td>
                    {(['critical', 'major', 'minor'] as const).map((fieldKey) => (
                      <td key={fieldKey} style={{ padding: '5px 4px', textAlign: 'center' }}>
                        <input
                          type="number"
                          min={0}
                          value={row[fieldKey]}
                          disabled={!isEditable}
                          onFocus={() => onFocusField?.()}
                          onChange={(e) => handleCountChange(idx, fieldKey, e.target.value)}
                          style={{
                            width: '54px',
                            padding: '4px 6px',
                            textAlign: 'center',
                            fontSize: '12.5px',
                            borderRadius: '4px',
                            border: isEditable ? '1px solid #CBD5E1' : '1px solid transparent',
                            backgroundColor: isEditable ? '#FFFFFF' : '#FAFAFA',
                            color: '#212121',
                            outline: 'none',
                          }}
                        />
                      </td>
                    ))}
                    <td
                      style={{
                        padding: '5px 6px',
                        textAlign: 'center',
                        fontWeight: 700,
                        color: '#0F172A',
                        backgroundColor: '#F8FAFC',
                      }}
                    >
                      {rowTotal}
                    </td>
                    {isEditable && (
                      <td style={{ padding: '4px', textAlign: 'center' }}>
                        <SharedTooltip title="Delete Row" placement="top">
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(idx)}
                            aria-label="Delete matrix row"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#94A3B8',
                              cursor: 'pointer',
                              padding: '4px',
                              display: 'inline-flex',
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </SharedTooltip>
                      </td>
                    )}
                  </tr>
                );
              })
            )}

            {/* Classification Totals Row */}
            <tr style={{ backgroundColor: '#F1F5F9', borderTop: '1px solid #CBD5E1', fontWeight: 800 }}>
              <td style={{ padding: '8px 10px', color: '#0F172A' }}>Total Issues</td>
              <td style={{ padding: '8px 6px', textAlign: 'center', color: '#EB1700' }}>{totCritical}</td>
              <td style={{ padding: '8px 6px', textAlign: 'center', color: '#B45309' }}>{totMajor}</td>
              <td style={{ padding: '8px 6px', textAlign: 'center', color: '#15803D' }}>{totMinor}</td>
              <td style={{ padding: '8px 6px', textAlign: 'center', color: '#000099' }}>{totAll}</td>
              {isEditable && <td />}
            </tr>
          </tbody>
        </table>
      </div>

      {isEditable && (
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <SharedButton
            variant="outline"
            size="small"
            startIcon={<Plus size={13} />}
            onClick={handleAddRow}
          >
            Add Row
          </SharedButton>
        </div>
      )}

      {/* Collapsible AI Feedback Panel */}
      {isRemarkOpen && (
        <div
          style={{
            marginTop: '4px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: '#EFF6FF',
            border: '1px solid #BFDBFE',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#1E40AF' }}>
              Feedback to AI
            </span>
            <button
              type="button"
              onClick={() => setIsRemarkOpen(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1D4ED8' }}
              aria-label="Close feedback"
            >
              <X size={13} />
            </button>
          </div>
          <input
            type="text"
            value={localRemark}
            onChange={(e) => setLocalRemark(e.target.value)}
            placeholder="Enter feedback or fine-tuning instructions for Process Breakdown AI..."
            style={{
              width: '100%',
              padding: '6px 10px',
              fontSize: '12px',
              border: '1px solid #93C5FD',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              color: '#1E293B',
              outline: 'none',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            {remark && (
              <button
                type="button"
                onClick={() => {
                  setLocalRemark('');
                  onRemarkChange?.('');
                  setIsRemarkOpen(false);
                }}
                style={{
                  padding: '3px 9px',
                  fontSize: '11px',
                  fontWeight: 600,
                  backgroundColor: '#FFFFFF',
                  color: '#475569',
                  borderRadius: '4px',
                  border: '1px solid #BFDBFE',
                  cursor: 'pointer',
                }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveRemark}
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                borderRadius: '4px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Save Feedback
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExecutiveProcessMatrixEditor;
