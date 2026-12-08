import React from 'react';

interface ReportPreviewFooterProps {
  pageText: string;
}

export const ReportPreviewFooter: React.FC<ReportPreviewFooterProps> = ({ pageText }) => {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '8px 16px',
        marginTop: 'auto',
        paddingTop: '16px',
        fontSize: '10px',
        color: '#555555',
      }}
    >
      {/* Left: Page Number / Exclusion Status */}
      <div
        style={{
          color: '#555555',
          flex: '1 1 140px',
          minWidth: 0,
          textAlign: 'left',
          lineHeight: 1.35,
        }}
      >
        {pageText}
      </div>

      {/* Center: Confidential Statement */}
      <div
        style={{
          textAlign: 'center',
          color: '#555555',
          fontSize: '10px',
          flex: '0 1 auto',
          margin: '0 auto',
          lineHeight: 1.35,
        }}
      >
        Confidential – Use Pursuant to Company Instructions
      </div>

      {/* Right spacer to keep Confidential statement optically centered on wide viewports */}
      <div aria-hidden="true" style={{ flex: '1 1 140px', minWidth: 0 }} />
    </div>
  );
};

