import React from 'react';
import { ArrowUpDown } from 'lucide-react';

export interface AuditQueueHeaderProps {
  auditTab: 'my-actions' | 'all-associated';
  onSort: (field: string) => void;
}

export const AuditQueueHeader: React.FC<AuditQueueHeaderProps> = ({
  auditTab,
  onSort,
}) => {
  return (
    <div
      className={`audit-queue-header-grid ${
        auditTab === 'my-actions' ? 'my-actions-layout' : 'all-associated-layout'
      }`}
    >
      {/* Column 1: Expand Spacer */}
      <div style={{ width: '44px', textAlign: 'center' }}></div>

      {/* Column 2: Engagement */}
      <div
        className="audit-queue-header-col sortable"
        onClick={() => onSort('engagement')}
        role="button"
        tabIndex={0}
      >
        <span>Engagement</span>
        <ArrowUpDown size={12} className="th-sort-icon" />
      </div>

      {/* Column 3: Engagement Status */}
      <div
        className="audit-queue-header-col sortable"
        onClick={() => onSort('status')}
        role="button"
        tabIndex={0}
      >
        <span>Status</span>
        <ArrowUpDown size={12} className="th-sort-icon" />
      </div>

      {/* Column 4: Action Issues (My Action Audits) or Active Issues (All Associated) right next to Status */}
      <div className="audit-queue-header-col">
        <span>{auditTab === 'my-actions' ? 'Action Issues' : 'Active Issues'}</span>
      </div>

      {/* Column 5: Current Queue */}
      <div
        className="audit-queue-header-col sortable"
        onClick={() => onSort('currentQueue')}
        role="button"
        tabIndex={0}
      >
        <span>Current Queue</span>
        <ArrowUpDown size={12} className="th-sort-icon" />
      </div>

      {/* Column 6: Current Owner */}
      <div
        className="audit-queue-header-col sortable"
        onClick={() => onSort('currentOwner')}
        role="button"
        tabIndex={0}
      >
        <span>Current Owner</span>
        <ArrowUpDown size={12} className="th-sort-icon" />
      </div>

      {/* Column 7: Actions */}
      <div className="audit-queue-header-col right">
        <span>Actions</span>
      </div>
    </div>
  );
};

export default AuditQueueHeader;

