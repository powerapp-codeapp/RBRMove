import React from 'react';
import Drawer from '@mui/material/Drawer';
import { BookOpen, ExternalLink, X, Download, FileText, AlertCircle, RotateCcw } from 'lucide-react';
import { PdfCanvasViewer } from './PdfCanvasViewer';

export interface PdfPreviewDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  filename?: string;
  fileExtension?: string;
  pageNumber?: number | string;
  pdfUrl: string;
  pdfBytes?: Uint8Array | null;
  docxHtml?: string;
  externalLinkUrl?: string;
  reason?: string;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
const INLINE_FRAME_EXTENSIONS = new Set(['pdf', 'txt', 'csv', 'log', 'html', 'htm', '']);

export const PdfPreviewDrawer: React.FC<PdfPreviewDrawerProps> = ({
  open,
  onClose,
  title = 'Standard Reference',
  subtitle = 'Regulatory Framework Citation',
  filename = 'document.pdf',
  fileExtension,
  pageNumber,
  pdfUrl,
  pdfBytes,
  docxHtml,
  externalLinkUrl,
  isLoading = false,
  error = null,
  onRetry,
}) => {
  const normalizedExt = (
    fileExtension ||
    (filename.includes('.') ? filename.split('.').pop() : '') ||
    'pdf'
  )
    .trim()
    .toLowerCase()
    .replace(/^\./, '');

  const parsedPage = pageNumber !== undefined && pageNumber !== null
    ? String(pageNumber).match(/\d+/)?.[0]
    : undefined;

  const isImage = IMAGE_EXTENSIONS.has(normalizedExt);
  const isDocxHtml = Boolean(docxHtml && docxHtml.trim().length > 0);
  const isInlineFrame = INLINE_FRAME_EXTENSIONS.has(normalizedExt);
  const isPdf = normalizedExt === 'pdf' || normalizedExt === '';
  const externalHref = externalLinkUrl || (isInlineFrame || isImage ? pdfUrl : undefined);

  const iframeSrc = pdfUrl ? pdfUrl : '';
  const initialPageNum = parsedPage ? parseInt(parsedPage, 10) : undefined;

  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={onClose}
      slotProps={{
        backdrop: {
          style: { backgroundColor: 'rgba(15, 23, 42, 0.45)' },
        },
        paper: {
          className: 'slim-light-scrollbar pdf-preview-drawer-paper',
          style: {
            width: 'clamp(540px, 50vw, 840px)',
            maxWidth: '94vw',
            height: '100%',
            backgroundColor: '#FFFFFF',
            boxShadow: '6px 0 24px rgba(0, 0, 0, 0.15)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
            zIndex: 1500,
          },
        },
      }}
    >
      {/* Drawer Header (Light Grey Background with Dark Text & Accent Controls) */}
      <div
        style={{
          backgroundColor: '#F4F4F4',
          borderBottom: '1px solid #E2E8F0',
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#000099',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              flexShrink: 0,
            }}
          >
            <BookOpen size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 700,
                color: '#1E293B',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {title}
            </div>
            <div
              style={{
                fontSize: '11.5px',
                color: '#64748B',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {subtitle}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {!isLoading && pdfUrl && (
            <a
              href={pdfUrl}
              download={filename}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                color: '#000099',
                borderRadius: '4px',
                fontSize: '11.5px',
                fontWeight: 600,
                textDecoration: 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <Download size={13} />
              <span>Download</span>
            </a>
          )}

          {!isLoading && externalHref && (
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                color: '#000099',
                borderRadius: '4px',
                fontSize: '11.5px',
                fontWeight: 600,
                textDecoration: 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <ExternalLink size={13} />
              <span>Open Tab</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748B',
              cursor: 'pointer',
              padding: '5px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '4px',
              transition: 'all 0.15s ease',
            }}
            title="Close drawer"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Drawer Body */}
      <div
        className="slim-light-scrollbar pdf-preview-drawer-body"
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          backgroundColor: isLoading || error || (!isInlineFrame && !isDocxHtml) ? '#F8FAFC' : '#374151',
          overflowY: 'auto',
          scrollbarWidth: 'thin',
          scrollbarColor: '#CBD5E1 transparent',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {isLoading ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              padding: '32px',
              color: '#475569',
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '3px solid #E2E8F0',
                borderTopColor: '#000099',
                animation: 'spin 0.8s linear infinite',
              }}
            />
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#1E293B' }}>
              Loading policy document...
            </div>
            {filename && (
              <div style={{ fontSize: '11.5px', color: '#64748B' }}>{filename}</div>
            )}
          </div>
        ) : error ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              padding: '32px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#EB1700',
              }}
            >
              <AlertCircle size={20} />
            </div>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1E293B' }}>
              Unable to load referenced document
            </div>
            <div style={{ fontSize: '12px', color: '#64748B', maxWidth: '420px', lineHeight: 1.5 }}>
              {error}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    backgroundColor: '#000099',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={13} />
                  <span>Retry</span>
                </button>
              )}
              {externalLinkUrl && (
                <a
                  href={externalLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    backgroundColor: '#FFFFFF',
                    color: '#000099',
                    border: '1px solid #000099',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <ExternalLink size={13} />
                  <span>Open Reference URL</span>
                </a>
              )}
            </div>
          </div>
        ) : !pdfUrl ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748B',
              fontSize: '13px',
            }}
          >
            No document preview available.
          </div>
        ) : isDocxHtml ? (
          <div
            className="slim-light-scrollbar"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '24px',
              backgroundColor: '#374151',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
            }}
          >
            <style>{`
              .iar-docx-sheet h1 { font-size: 18px; font-weight: 700; color: #0F172A; margin: 18px 0 10px; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; }
              .iar-docx-sheet h2 { font-size: 15.5px; font-weight: 700; color: #000099; margin: 16px 0 8px; }
              .iar-docx-sheet h3 { font-size: 14px; font-weight: 700; color: #1E293B; margin: 12px 0 6px; }
              .iar-docx-sheet h4 { font-size: 13px; font-weight: 600; color: #334155; margin: 10px 0 4px; }
              .iar-docx-sheet p { font-size: 13px; line-height: 1.6; color: #1E293B; margin: 0 0 8px; }
              .iar-docx-sheet p.docx-empty { margin: 0 0 4px; line-height: 0.7; }
              .iar-docx-sheet ul { margin: 4px 0 10px 20px; padding: 0; font-size: 13px; line-height: 1.55; color: #1E293B; }
              .iar-docx-sheet li { margin-bottom: 4px; }
              .iar-docx-sheet .docx-table-wrap { overflow-x: auto; margin: 12px 0; }
              .iar-docx-sheet table { width: 100%; border-collapse: collapse; font-size: 12px; color: #1E293B; }
              .iar-docx-sheet th, .iar-docx-sheet td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
              .iar-docx-sheet th { background-color: #F1F5F9; font-weight: 700; color: #0F172A; }
            `}</style>
            <div
              className="iar-docx-sheet"
              style={{
                width: '100%',
                maxWidth: '780px',
                backgroundColor: '#FFFFFF',
                borderRadius: '4px',
                boxShadow: '0 4px 18px rgba(0, 0, 0, 0.25)',
                padding: '32px 36px',
                boxSizing: 'border-box',
                wordBreak: 'break-word',
              }}
              dangerouslySetInnerHTML={{ __html: docxHtml || '' }}
            />
          </div>
        ) : isPdf && (pdfBytes || pdfUrl) ? (
          <PdfCanvasViewer
            pdfBytes={pdfBytes}
            pdfUrl={pdfUrl}
            initialPage={initialPageNum}
            filename={filename}
            downloadUrl={pdfUrl}
          />
        ) : isImage ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
              backgroundColor: '#1E293B',
              overflow: 'auto',
            }}
          >
            <img
              src={pdfUrl}
              alt={filename || title}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain',
                borderRadius: '4px',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
              }}
            />
          </div>
        ) : isInlineFrame ? (
          <iframe
            src={iframeSrc}
            title={title}
            className="slim-light-scrollbar"
            style={{
              width: '100%',
              height: '100%',
              flex: 1,
              border: 'none',
              backgroundColor: normalizedExt === 'txt' || normalizedExt === 'csv' || normalizedExt === 'log' ? '#FFFFFF' : '#374151',
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              padding: '32px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '10px',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#000099',
              }}
            >
              <FileText size={24} />
            </div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#1E293B' }}>
              {filename}
            </div>
            <div style={{ fontSize: '12px', color: '#64748B', maxWidth: '380px', lineHeight: 1.5 }}>
              Inline browser preview is not supported for <strong>.{normalizedExt}</strong> files. Use the button below to download and open the document.
            </div>
            <a
              href={pdfUrl}
              download={filename}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 16px',
                backgroundColor: '#000099',
                color: '#FFFFFF',
                borderRadius: '4px',
                fontSize: '12.5px',
                fontWeight: 600,
                textDecoration: 'none',
                marginTop: '4px',
              }}
            >
              <Download size={14} />
              <span>Download {filename}</span>
            </a>
          </div>
        )}
      </div>
    </Drawer>
  );
};

export default PdfPreviewDrawer;
