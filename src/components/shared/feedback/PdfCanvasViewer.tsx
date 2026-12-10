import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
// @ts-expect-error -- bundle PDF.js worker inline so Power Apps runtimeproxy never blocks dynamic .mjs worker fetches
import * as pdfjsWorkerModule from 'pdfjs-dist/build/pdf.worker.min.mjs';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Download, AlertCircle } from 'lucide-react';

// Register in-process WorkerMessageHandler on globalThis so pdfjs-dist runs without external .mjs worker requests
if (!(globalThis as any).pdfjsWorker?.WorkerMessageHandler && pdfjsWorkerModule?.WorkerMessageHandler) {
  (globalThis as any).pdfjsWorker = { WorkerMessageHandler: pdfjsWorkerModule.WorkerMessageHandler };
}

interface PdfCanvasViewerProps {
  pdfBytes?: Uint8Array | null;
  pdfUrl?: string;
  initialPage?: number;
  filename?: string;
  downloadUrl?: string;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  pdfBytes,
  pdfUrl,
  initialPage,
  filename = 'document.pdf',
  downloadUrl,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageContainerRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const canvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});
  const renderTasksRef = useRef<RenderTask[]>([]);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoomMultiplier, setZoomMultiplier] = useState<number>(1);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const didScrollInitialRef = useRef<boolean>(false);

  // Load PDF document via PDF.js from raw bytes (avoids iframe/blob browser PDF plugin blocks)
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    didScrollInitialRef.current = false;
    setIsLoadingDoc(true);
    setRenderError(null);
    setPdfDoc(null);
    setNumPages(0);

    const load = async () => {
      try {
        let dataBytes: Uint8Array;
        if (pdfBytes && pdfBytes.byteLength > 0) {
          dataBytes = pdfBytes.slice();
        } else if (pdfUrl) {
          const resp = await fetch(pdfUrl);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} while loading PDF`);
          }
          dataBytes = new Uint8Array(await resp.arrayBuffer());
        } else {
          setIsLoadingDoc(false);
          return;
        }

        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: dataBytes });
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          return;
        }

        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
        const startPage =
          initialPage && initialPage >= 1 && initialPage <= loadedDoc.numPages ? initialPage : 1;
        setCurrentPage(startPage);
        setIsLoadingDoc(false);
      } catch (err: any) {
        if (!cancelled) {
          setRenderError(err?.message || 'Unable to parse PDF document for preview.');
          setIsLoadingDoc(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      renderTasksRef.current.forEach((t) => {
        try {
          t.cancel();
        } catch {
          // Ignore cancel errors
        }
      });
      renderTasksRef.current = [];
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes, pdfUrl, initialPage]);

  // Render pages onto canvases whenever pdfDoc or zoomMultiplier changes
  useEffect(() => {
    if (!pdfDoc || numPages <= 0) return;

    let cancelled = false;
    renderTasksRef.current.forEach((t) => {
      try {
        t.cancel();
      } catch {
        // Ignore cancel errors
      }
    });
    renderTasksRef.current = [];

    const renderPages = async () => {
      const containerWidth = containerRef.current?.clientWidth || 680;
      const targetWidth = Math.max(320, containerWidth - 48);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        if (cancelled) return;
        const canvas = canvasRefs.current[pageNum];
        if (!canvas) continue;

        try {
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = (targetWidth / baseViewport.width) * zoomMultiplier;
          const viewport = page.getViewport({ scale: fitScale });

          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          const task = page.render({
            canvasContext: ctx,
            canvas,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          });
          renderTasksRef.current.push(task);
          await task.promise;
        } catch (err: any) {
          if (err?.name === 'RenderingCancelledException' || cancelled) {
            return;
          }
          console.warn(`[PdfCanvasViewer] Notice rendering page ${pageNum}:`, err);
        }
      }

      if (!cancelled && initialPage && !didScrollInitialRef.current) {
        didScrollInitialRef.current = true;
        const clamped = Math.min(Math.max(1, initialPage), numPages);
        pageContainerRefs.current[clamped]?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    };

    const raf = requestAnimationFrame(() => {
      void renderPages();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      renderTasksRef.current.forEach((t) => {
        try {
          t.cancel();
        } catch {
          // Ignore
        }
      });
      renderTasksRef.current = [];
    };
  }, [pdfDoc, numPages, zoomMultiplier, initialPage]);

  const scrollToPage = useCallback(
    (pageNum: number) => {
      if (numPages <= 0) return;
      const clamped = Math.min(Math.max(1, pageNum), numPages);
      setCurrentPage(clamped);
      pageContainerRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [numPages]
  );

  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container || numPages <= 0) return;
    const containerTop = container.scrollTop + 40;
    let detected = 1;
    for (let i = 1; i <= numPages; i++) {
      const el = pageContainerRefs.current[i];
      if (el && el.offsetTop <= containerTop) {
        detected = i;
      }
    }
    setCurrentPage(detected);
  }, [numPages]);

  if (isLoadingDoc) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          padding: '32px',
          color: '#E2E8F0',
        }}
      >
        <div
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '50%',
            border: '3px solid rgba(255,255,255,0.2)',
            borderTopColor: '#FFFFFF',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <span style={{ fontSize: '12.5px', fontWeight: 500 }}>Rendering PDF document...</span>
      </div>
    );
  }

  if (renderError) {
    return (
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
          backgroundColor: '#F8FAFC',
        }}
      >
        <AlertCircle size={26} color="#EB1700" />
        <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1E293B' }}>
          Unable to preview PDF inline
        </div>
        <div style={{ fontSize: '12px', color: '#64748B', maxWidth: '400px' }}>
          {renderError}
        </div>
        {downloadUrl && (
          <a
            href={downloadUrl}
            download={filename}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              backgroundColor: '#000099',
              color: '#FFFFFF',
              borderRadius: '4px',
              fontSize: '12px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            <Download size={13} />
            <span>Download {filename}</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', backgroundColor: '#374151' }}>
      {/* Compact PDF Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 16px',
          backgroundColor: '#1F2937',
          borderBottom: '1px solid #4B5563',
          color: '#F1F5F9',
          fontSize: '12px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => scrollToPage(currentPage - 1)}
            style={{
              background: 'transparent',
              border: '1px solid #4B5563',
              color: currentPage <= 1 ? '#6B7280' : '#F1F5F9',
              borderRadius: '4px',
              padding: '2px 5px',
              cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            title="Previous page"
          >
            <ChevronLeft size={14} />
          </button>
          <span style={{ fontWeight: 500, minWidth: '84px', textAlign: 'center' }}>
            Page {currentPage} of {numPages || 1}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={() => scrollToPage(currentPage + 1)}
            style={{
              background: 'transparent',
              border: '1px solid #4B5563',
              color: currentPage >= numPages ? '#6B7280' : '#F1F5F9',
              borderRadius: '4px',
              padding: '2px 5px',
              cursor: currentPage >= numPages ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            title="Next page"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            disabled={zoomMultiplier <= 0.6}
            onClick={() => setZoomMultiplier((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            style={{
              background: 'transparent',
              border: '1px solid #4B5563',
              color: zoomMultiplier <= 0.6 ? '#6B7280' : '#F1F5F9',
              borderRadius: '4px',
              padding: '2px 6px',
              cursor: zoomMultiplier <= 0.6 ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <span style={{ minWidth: '44px', textAlign: 'center', fontWeight: 500 }}>
            {Math.round(zoomMultiplier * 100)}%
          </span>
          <button
            type="button"
            disabled={zoomMultiplier >= 2.2}
            onClick={() => setZoomMultiplier((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
            style={{
              background: 'transparent',
              border: '1px solid #4B5563',
              color: zoomMultiplier >= 2.2 ? '#6B7280' : '#F1F5F9',
              borderRadius: '4px',
              padding: '2px 6px',
              cursor: zoomMultiplier >= 2.2 ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      {/* Scrollable Page Canvases */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="slim-light-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'auto',
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        {Array.from({ length: numPages }, (_, idx) => {
          const pNum = idx + 1;
          return (
            <div
              key={pNum}
              ref={(el) => {
                pageContainerRefs.current[pNum] = el;
              }}
              style={{
                backgroundColor: '#FFFFFF',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
                borderRadius: '2px',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <canvas
                ref={(el) => {
                  canvasRefs.current[pNum] = el;
                }}
                style={{ display: 'block' }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
