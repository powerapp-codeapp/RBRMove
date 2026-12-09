import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Pencil,
  Trash2,
  Plus,
  Check,
} from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedButton } from '../buttons/SharedButton';
import { PdfPreviewDrawer } from '../feedback/PdfPreviewDrawer';
import { fetchPolicyDocumentFromFlow } from '../../../services/dataverseReportingService';

export interface FrameworkReferenceItem {
  no?: number;
  framework_name: string;
  violated_section_clause?: string;
  reason?: string;
  references?: {
    page_number?: string;
    file_link?: string;
    filename?: string;
    file_id?: string;
  };
}

export interface ReferenceComponentProps {
  label?: string;
  value?: string | FrameworkReferenceItem[];
  onChange?: (val: string) => void;
  required?: boolean;
  disabled?: boolean;
  isAiLoading?: boolean;
  helperText?: string;
  extraHeaderActions?: React.ReactNode;
}

function resolveReferenceDocumentName(item: FrameworkReferenceItem): string {
  const stripExt = (name: string) => name.replace(/\.(docx?|pdf|xlsx?|pptx?|txt)$/i, '').trim();

  const rawFilename = item.references?.filename?.trim();
  if (rawFilename) return stripExt(rawFilename);

  const rawFramework = item.framework_name?.trim();
  if (rawFramework) return stripExt(rawFramework);

  const rawLink = item.references?.file_link?.trim();
  if (rawLink) {
    try {
      const pathPart = rawLink.split('?')[0].split('#')[0];
      const lastSeg = decodeURIComponent(pathPart.split('/').pop() || '').trim();
      if (lastSeg) return stripExt(lastSeg);
    } catch {
      // Fall through to file_id
    }
  }

  return item.references?.file_id?.trim() || '';
}

function normalizeRawReferenceEntries(rawList: any[]): FrameworkReferenceItem[] {
  const normalized: FrameworkReferenceItem[] = [];
  let seq = 1;

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;

    // Nested AI schema: { framework, framework_acronym, classification, violations: [...] }
    if (Array.isArray(entry.violations) || (entry.framework && !entry.framework_name)) {
      const frameworkTitle = String(
        entry.framework || entry.framework_name || entry.framework_acronym || ''
      ).trim();
      const violations = Array.isArray(entry.violations) ? entry.violations : [];

      if (violations.length > 0) {
        for (const v of violations) {
          if (!v || typeof v !== 'object') continue;
          const firstLoc = Array.isArray(v.source_locations) ? v.source_locations[0] : undefined;
          const sourceFile = String(
            v.source_file || firstLoc?.source_file || entry.source_file || ''
          ).trim();
          const locator = String(
            v.locator ||
              firstLoc?.locator ||
              (firstLoc?.page_start ? `Page ${firstLoc.page_start}` : '') ||
              ''
          ).trim();
          const blockId =
            (Array.isArray(firstLoc?.source_block_ids) ? firstLoc.source_block_ids[0] : undefined) ||
            v.file_id;

          normalized.push({
            no: seq++,
            framework_name: frameworkTitle || sourceFile || 'Reference Document',
            violated_section_clause: String(
              v.violated_section || v.violated_section_clause || entry.classification || ''
            ).trim(),
            reason: String(v.reason || entry.reason || entry.classification || '').trim(),
            references: {
              filename: sourceFile || frameworkTitle || undefined,
              page_number: locator || undefined,
              file_link: v.file_link || entry.file_link || undefined,
              file_id: blockId ? String(blockId) : undefined,
            },
          });
        }
      } else if (frameworkTitle) {
        normalized.push({
          no: seq++,
          framework_name: frameworkTitle,
          violated_section_clause: String(
            entry.violated_section_clause || entry.violated_section || entry.classification || ''
          ).trim(),
          reason: String(entry.reason || '').trim(),
          references: {
            filename: String(entry.source_file || frameworkTitle).trim(),
            file_link: entry.file_link || undefined,
          },
        });
      }
      continue;
    }

    // Legacy / flat FrameworkReferenceItem shape
    normalized.push({
      no: entry.no ?? seq,
      framework_name: String(entry.framework_name || entry.framework || '').trim(),
      violated_section_clause: entry.violated_section_clause
        ? String(entry.violated_section_clause).trim()
        : entry.violated_section
          ? String(entry.violated_section).trim()
          : undefined,
      reason: entry.reason ? String(entry.reason).trim() : undefined,
      references: entry.references || (entry.source_file ? { filename: String(entry.source_file).trim() } : undefined),
    });
    seq++;
  }

  return normalized;
}

/**
 * ReferenceComponent renders structured framework compliance citations and references.
 * Format: Framework Name (medium font weight, clickable) : Section (min font weight) : Reason (regular font weight).
 * Clicking a framework opens a slide-over left drawer previewing the cited PDF standard or workpaper.
 * Supports add, edit, and delete operations when not disabled.
 */
export const ReferenceComponent: React.FC<ReferenceComponentProps> = ({
  label = 'References',
  value,
  onChange,
  required = false,
  disabled = false,
  isAiLoading = false,
  helperText,
  extraHeaderActions,
}) => {
  const [activeItem, setActiveItem] = useState<FrameworkReferenceItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [docUrl, setDocUrl] = useState<string>('');
  const [docBytes, setDocBytes] = useState<Uint8Array | null>(null);
  const [docExt, setDocExt] = useState<string>('');
  const [docHtmlPreview, setDocHtmlPreview] = useState<string>('');
  const [isDocLoading, setIsDocLoading] = useState<boolean>(false);
  const [docError, setDocError] = useState<string | null>(null);
  const docUrlRef = useRef<string>('');
  const docFetchSeqRef = useRef<number>(0);

  const revokeCurrentDocUrl = useCallback(() => {
    if (docUrlRef.current && docUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(docUrlRef.current);
    }
    docUrlRef.current = '';
    setDocUrl('');
  }, []);

  useEffect(() => {
    return () => {
      docFetchSeqRef.current += 1;
      if (docUrlRef.current && docUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(docUrlRef.current);
      }
    };
  }, []);

  // Edit / Add state
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [formFramework, setFormFramework] = useState('');
  const [formSection, setFormSection] = useState('');
  const [formReason, setFormReason] = useState('');
  const [formError, setFormError] = useState('');

  // Safely parse raw JSON (flat or nested violations schema) or plain text into structured items
  const items: FrameworkReferenceItem[] = useMemo(() => {
    if (!value) return [];
    if (Array.isArray(value)) return normalizeRawReferenceEntries(value);
    if (typeof value === 'object') return normalizeRawReferenceEntries([value]);

    const strVal = String(value).trim();
    if (!strVal) return [];

    try {
      const parsed = JSON.parse(strVal);
      if (Array.isArray(parsed)) return normalizeRawReferenceEntries(parsed);
      if (parsed && typeof parsed === 'object') return normalizeRawReferenceEntries([parsed]);
    } catch {
      // Fallback parser for semicolon/newline delimited text
      const lines = strVal.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
      return lines.map((line, idx) => {
        const parts = line.split(':');
        if (parts.length >= 3) {
          return {
            no: idx + 1,
            framework_name: parts[0].trim(),
            violated_section_clause: parts[1].trim(),
            reason: parts.slice(2).join(':').trim(),
            references: {
              filename: parts[0].trim(),
            },
          };
        }
        if (parts.length === 2) {
          return {
            no: idx + 1,
            framework_name: parts[0].trim(),
            violated_section_clause: parts[1].trim(),
            reason: '',
            references: { filename: parts[0].trim() },
          };
        }
        return {
          no: idx + 1,
          framework_name: line,
          violated_section_clause: '',
          reason: '',
          references: { filename: line },
        };
      });
    }

    return [];
  }, [value]);

  const loadReferenceDocument = useCallback(
    async (item: FrameworkReferenceItem) => {
      const seq = ++docFetchSeqRef.current;
      revokeCurrentDocUrl();
      setDocExt('');
      setDocBytes(null);
      setDocHtmlPreview('');
      setDocError(null);
      setIsDocLoading(true);

      const docName = resolveReferenceDocumentName(item);
      try {
        const result = await fetchPolicyDocumentFromFlow(docName);
        if (seq !== docFetchSeqRef.current) return;
        const objectUrl = URL.createObjectURL(result.blob);
        docUrlRef.current = objectUrl;
        setDocUrl(objectUrl);
        setDocExt(result.extension);
        setDocHtmlPreview(result.htmlPreview || '');
        if (result.extension === 'pdf' || result.mimeType === 'application/pdf') {
          const buf = await result.blob.arrayBuffer();
          if (seq === docFetchSeqRef.current) {
            setDocBytes(new Uint8Array(buf));
          }
        }
      } catch (err: any) {
        if (seq !== docFetchSeqRef.current) return;
        setDocError(err?.message || 'Failed to load policy document.');
      } finally {
        if (seq === docFetchSeqRef.current) {
          setIsDocLoading(false);
        }
      }
    },
    [revokeCurrentDocUrl]
  );

  const handleOpenDrawer = (item: FrameworkReferenceItem) => {
    setActiveItem(item);
    setIsDrawerOpen(true);
    void loadReferenceDocument(item);
  };

  const handleCloseDrawer = () => {
    docFetchSeqRef.current += 1;
    setIsDrawerOpen(false);
    setActiveItem(null);
    setIsDocLoading(false);
    setDocError(null);
    setDocBytes(null);
    setDocExt('');
    setDocHtmlPreview('');
    revokeCurrentDocUrl();
  };

  const handleStartEdit = (idx: number, item: FrameworkReferenceItem) => {
    setEditingIdx(idx);
    setIsAddingNew(false);
    setFormFramework(item.framework_name || '');
    setFormSection(item.violated_section_clause || '');
    setFormReason(item.reason || '');
    setFormError('');
  };

  const handleStartAdd = () => {
    setIsAddingNew(true);
    setEditingIdx(null);
    setFormFramework('');
    setFormSection('');
    setFormReason('');
    setFormError('');
  };

  const handleCancelForm = () => {
    setEditingIdx(null);
    setIsAddingNew(false);
    setFormError('');
  };

  const handleSaveForm = () => {
    if (!formFramework.trim()) {
      setFormError('Framework Name is required.');
      return;
    }

    let updated: FrameworkReferenceItem[];
    if (isAddingNew) {
      const newItem: FrameworkReferenceItem = {
        no: items.length + 1,
        framework_name: formFramework.trim(),
        violated_section_clause: formSection.trim() || 'General Requirements',
        reason: formReason.trim(),
        references: {
          filename: formFramework.trim(),
        },
      };
      updated = [...items, newItem];
    } else if (editingIdx !== null) {
      updated = items.map((it, idx) => {
        if (idx === editingIdx) {
          return {
            ...it,
            framework_name: formFramework.trim(),
            violated_section_clause: formSection.trim() || 'General Requirements',
            reason: formReason.trim(),
            references: {
              ...(it.references || {}),
              filename: it.references?.filename?.trim() || formFramework.trim(),
            },
          };
        }
        return it;
      });
    } else {
      return;
    }

    onChange?.(JSON.stringify(updated));
    setEditingIdx(null);
    setIsAddingNew(false);
    setFormError('');
  };

  const handleDelete = (idx: number) => {
    const updated = items.filter((_, i) => i !== idx);
    onChange?.(JSON.stringify(updated));
    if (editingIdx === idx) {
      setEditingIdx(null);
    }
  };

  const rawFileLink = activeItem?.references?.file_link?.trim();
  const externalLinkUrl =
    rawFileLink && !rawFileLink.includes('example.com') && rawFileLink.startsWith('http')
      ? rawFileLink
      : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
      {/* Header: Label + extraHeaderActions (e.g. comment trigger) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '6px',
        }}
      >
        {label && <SharedFieldLabel label={label} required={required} />}
        {extraHeaderActions && <div>{extraHeaderActions}</div>}
      </div>

      {/* Main Container */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          padding: '2px 0',
        }}
      >
        {isAiLoading ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 0', color: '#64748B' }}>
            <div
              style={{
                width: '14px',
                height: '14px',
                borderRadius: '50%',
                border: '2px solid #CBD5E1',
                borderTopColor: '#000099',
                animation: 'spin 0.8s linear infinite',
              }}
            />
            <span style={{ fontSize: '12px' }}>Synthesizing non-compliance references...</span>
          </div>
        ) : items.length > 0 ? (
          items.map((item, idx) => {
            const isThisEditing = editingIdx === idx;

            if (isThisEditing) {
              return (
                <div
                  key={idx}
                  style={{
                    backgroundColor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    borderRadius: '6px',
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxShadow: '0 1px 3px rgba(0, 0, 153, 0.08)',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#1E3A8A' }}>
                    Edit Reference Citation #{idx + 1}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                        Framework Name *
                      </label>
                      <input
                        type="text"
                        value={formFramework}
                        onChange={(e) => setFormFramework(e.target.value)}
                        placeholder="e.g. ISO 27001, GxP Data Integrity"
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          fontSize: '12px',
                          borderRadius: '4px',
                          border: formError ? '1px solid #EF4444' : '1px solid #CBD5E1',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                        Violated Section / Clause
                      </label>
                      <input
                        type="text"
                        value={formSection}
                        onChange={(e) => setFormSection(e.target.value)}
                        placeholder="e.g. Section A.9.2.6, Annex 11"
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          fontSize: '12px',
                          borderRadius: '4px',
                          border: '1px solid #CBD5E1',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                      Reason / Non-Compliance Observation
                    </label>
                    <textarea
                      value={formReason}
                      onChange={(e) => setFormReason(e.target.value)}
                      placeholder="Detail why this standard was cited..."
                      rows={2}
                      style={{
                        width: '100%',
                        padding: '6px 10px',
                        fontSize: '12px',
                        borderRadius: '4px',
                        border: '1px solid #CBD5E1',
                        outline: 'none',
                        boxSizing: 'border-box',
                        resize: 'vertical',
                      }}
                    />
                  </div>

                  {formError && (
                    <div style={{ fontSize: '11px', color: '#EF4444', fontWeight: 600 }}>
                      {formError}
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end', paddingTop: '4px' }}>
                    <SharedButton variant="outline" size="small" onClick={handleCancelForm} style={{ minHeight: '1.625rem', fontSize: '11.5px', padding: '0 10px' }}>
                      Cancel
                    </SharedButton>
                    <SharedButton variant="primary" size="small" startIcon={<Check size={12} />} onClick={handleSaveForm} style={{ minHeight: '1.625rem', fontSize: '11.5px', padding: '0 12px' }}>
                      Save Reference
                    </SharedButton>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={idx}
                style={{
                  lineHeight: 1.55,
                  fontSize: '12.5px',
                  color: '#1E293B',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '3px 6px',
                  borderRadius: '4px',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  if (!disabled) e.currentTarget.style.backgroundColor = '#F8FAFC';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  {/* Framework Name (Medium font weight, clickable link) */}
                  <button
                    type="button"
                    onClick={() => handleOpenDrawer(item)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      margin: 0,
                      fontWeight: 600,
                      color: '#000099',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      textUnderlineOffset: '2px',
                      fontSize: 'inherit',
                      fontFamily: 'inherit',
                      textAlign: 'left',
                      display: 'inline',
                    }}
                    title="Click to view referenced policy/standard PDF in preview drawer"
                  >
                    {item.framework_name}
                  </button>

                  {/* Section / Clause (Min font weight) */}
                  <span style={{ fontWeight: 300, color: '#64748B' }}>
                    {' : '}
                    {item.violated_section_clause || 'General Requirements'}
                  </span>

                  {/* Reason (Regular font weight) */}
                  {item.reason && (
                    <span style={{ fontWeight: 400, color: '#334155' }}>
                      {' : '}
                      {item.reason}
                    </span>
                  )}
                </div>

                {/* Edit & Delete Action Buttons */}
                {!disabled && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0, opacity: 0.85 }}>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(idx, item)}
                      title="Edit reference citation"
                      aria-label="Edit reference citation"
                      style={{
                        border: 'none',
                        background: 'none',
                        color: '#64748B',
                        cursor: 'pointer',
                        padding: '2px 4px',
                        borderRadius: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = '#000099';
                        e.currentTarget.style.backgroundColor = '#EFF6FF';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = '#64748B';
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      <Pencil size={12} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(idx)}
                      title="Delete reference citation"
                      aria-label="Delete reference citation"
                      style={{
                        border: 'none',
                        background: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '2px 4px',
                        borderRadius: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = '#EF4444';
                        e.currentTarget.style.backgroundColor = '#FEE2E2';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = '#94A3B8';
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <span style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
            No framework citations recorded. Click &ldquo;+ Add Reference&rdquo; or synthesize via AI.
          </span>
        )}

        {/* Inline Add New Reference Form */}
        {isAddingNew && (
          <div
            style={{
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: '6px',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              boxShadow: '0 1px 3px rgba(0, 0, 153, 0.08)',
              marginTop: '4px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#1E3A8A' }}>
              Add New Framework Reference Citation
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                  Framework Name *
                </label>
                <input
                  type="text"
                  value={formFramework}
                  onChange={(e) => setFormFramework(e.target.value)}
                  placeholder="e.g. ISO 27001, GxP Annex 11, NIST CSF"
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    fontSize: '12px',
                    borderRadius: '4px',
                    border: formError ? '1px solid #EF4444' : '1px solid #CBD5E1',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                  Violated Section / Clause
                </label>
                <input
                  type="text"
                  value={formSection}
                  onChange={(e) => setFormSection(e.target.value)}
                  placeholder="e.g. Section A.9.2.6, Clause 4.1"
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    fontSize: '12px',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#334155', marginBottom: '3px' }}>
                Reason / Non-Compliance Observation
              </label>
              <textarea
                value={formReason}
                onChange={(e) => setFormReason(e.target.value)}
                placeholder="Detail the requirement and observed condition gap..."
                rows={2}
                style={{
                  width: '100%',
                  padding: '6px 10px',
                  fontSize: '12px',
                  borderRadius: '4px',
                  border: '1px solid #CBD5E1',
                  outline: 'none',
                  boxSizing: 'border-box',
                  resize: 'vertical',
                }}
              />
            </div>

            {formError && (
              <div style={{ fontSize: '11px', color: '#EF4444', fontWeight: 600 }}>
                {formError}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end', paddingTop: '4px' }}>
              <SharedButton variant="outline" size="small" onClick={handleCancelForm} style={{ minHeight: '1.625rem', fontSize: '11.5px', padding: '0 10px' }}>
                Cancel
              </SharedButton>
              <SharedButton variant="primary" size="small" startIcon={<Check size={12} />} onClick={handleSaveForm} style={{ minHeight: '1.625rem', fontSize: '11.5px', padding: '0 12px' }}>
                Add Reference
              </SharedButton>
            </div>
          </div>
        )}

        {/* Add Reference Button (when not disabled and form not active) */}
        {!disabled && !isAddingNew && editingIdx === null && (
          <div style={{ paddingTop: '2px' }}>
            <button
              type="button"
              onClick={handleStartAdd}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 10px',
                fontSize: '11.5px',
                fontWeight: 600,
                color: '#000099',
                backgroundColor: '#F8FAFC',
                border: '1px dashed #CBD5E1',
                borderRadius: '6px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#EFF6FF';
                e.currentTarget.style.borderColor = '#93C5FD';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#F8FAFC';
                e.currentTarget.style.borderColor = '#CBD5E1';
              }}
            >
              <Plus size={12} />
              <span>Add Reference Citation</span>
            </button>
          </div>
        )}
      </div>

      {helperText && (
        <span style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
          {helperText}
        </span>
      )}

      {/* Slide-Over Drawer on Left for Policy / Reference Document Preview */}
      <PdfPreviewDrawer
        open={isDrawerOpen}
        onClose={handleCloseDrawer}
        title={activeItem?.framework_name || 'Standard Reference'}
        subtitle={
          activeItem?.violated_section_clause
            ? `Section / Clause: ${activeItem.violated_section_clause}${
                activeItem?.references?.page_number ? ` • ${activeItem.references.page_number}` : ''
              }`
            : 'Regulatory Framework Citation'
        }
        filename={
          activeItem?.references?.filename
            ? (activeItem.references.filename.includes('.') ? activeItem.references.filename : `${activeItem.references.filename}.${docExt || 'docx'}`)
            : `${activeItem?.framework_name || 'document'}.${docExt || 'docx'}`
        }
        fileExtension={docExt}
        pageNumber={activeItem?.references?.page_number}
        pdfUrl={docUrl}
        pdfBytes={docBytes}
        docxHtml={docHtmlPreview}
        externalLinkUrl={externalLinkUrl}
        reason={activeItem?.reason}
        isLoading={isDocLoading}
        error={docError}
        onRetry={activeItem ? () => void loadReferenceDocument(activeItem) : undefined}
      />
    </div>
  );
};

export default ReferenceComponent;
