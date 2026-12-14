import React, { useEffect, useRef, useState } from 'react';
import type { Issue } from '../../../types/dataverse.types';
import { PanelLeftOpen } from 'lucide-react';
import { IssueNavCard } from '../../../components/shared';
import type { ListBoxFilterOption } from '../../../components/shared';
import { FindingNavigatorHeader } from './FindingNavigatorHeader';
import { useFindingReorder } from '../hooks/useFindingReorder';
import { isITIssue, evaluateIssueStageEditability } from '../utils/reportingWorkflowEngine';
import { isIssueExcluded, sortAndSequenceIssues } from '../utils/issueOrdering';

export interface FindingNavigatorProps {
  issues: Issue[];
  selectedIssueId: string | null;
  onSelectIssue: (issueId: string | null) => void;
  onReorderIssues: (newIssues: Issue[], isCrossPriority?: boolean, fromCrit?: string, toCrit?: string) => void;
  onOpenCreateDialog: () => void;
  onIncludeIssue?: (issueId: string) => void;
  canReorder?: boolean;
  userRole?: string;
  isUnassignedAdmin?: boolean;
  isAdmin?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: (collapsed: boolean) => void;
}

export const FindingNavigator: React.FC<FindingNavigatorProps> = ({
  issues,
  selectedIssueId,
  onSelectIssue,
  onReorderIssues,
  onOpenCreateDialog,
  onIncludeIssue,
  canReorder = true,
  userRole,
  isUnassignedAdmin = false,
  isAdmin = false,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const [filterDomain, setFilterDomain] = useState<'all' | 'IT' | 'FinOps'>('all');
  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefsMap = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastScrolledKeyRef = useRef<string | null>(null);
  const hasPerformedInitialScrollRef = useRef<boolean>(false);

  const itCount = issues.filter(isITIssue).length;
  const finOpsCount = issues.length - itCount;

  const filterOptions: ListBoxFilterOption<'all' | 'IT' | 'FinOps'>[] = [
    { value: 'all', label: 'All', count: issues.length },
    { value: 'IT', label: 'IT', count: itCount },
    { value: 'FinOps', label: 'FinOps', count: finOpsCount },
  ];

  // Sort active issues by Ref # (criticality bucket fallback) first, excluded issues latest-to-oldest at bottom
  const sortedIssues = sortAndSequenceIssues(issues);

  // Filtered list (maintaining ascending Ref # order)
  const filteredIssues = sortedIssues.filter((issue) => {
    if (filterDomain === 'all') return true;
    const isIT = isITIssue(issue);
    if (filterDomain === 'IT') return isIT;
    return !isIT;
  });

  const {
    draggedIssueId,
    dragOverIssueId,
    setDraggableCardId,
    handleMoveIssueById,
    handleDragStart,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDragEnd,
  } = useFindingReorder({
    sortedIssues,
    filteredIssues,
    onReorderIssues,
  });

  // Evaluate Read-Only / active-stage editability identically to Pane 2 (FindingWorkpaperCard)
  const checkIssueEditability = (item: Issue) => {
    const res = evaluateIssueStageEditability(item, userRole, {
      isUnassignedAdmin,
      isStaffedAdmin: isAdmin && !isUnassignedAdmin,
    });
    return { canEdit: !res.isReadOnly, reason: res.reason };
  };

  // Scroll Pane 1 list container to bring the highlighted/selected issue card into view
  // (e.g. when navigating from Audit Queue Edit in My Action Audits or All Associated).
  useEffect(() => {
    if (isCollapsed) {
      lastScrolledKeyRef.current = null;
      return;
    }
    if (!selectedIssueId) {
      lastScrolledKeyRef.current = null;
      return;
    }

    const selectionKey = `${selectedIssueId}::${filterDomain}`;
    if (lastScrolledKeyRef.current === selectionKey) {
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      const container = listContainerRef.current;
      const cardEl = cardRefsMap.current.get(selectedIssueId);
      if (!container || !cardEl) return;

      lastScrolledKeyRef.current = selectionKey;

      const containerRect = container.getBoundingClientRect();
      const cardRect = cardEl.getBoundingClientRect();
      const isComfortablyVisible =
        cardRect.top >= containerRect.top + 4 &&
        cardRect.bottom <= containerRect.bottom - 4;

      if (!isComfortablyVisible) {
        const targetTop =
          container.scrollTop +
          (cardRect.top - containerRect.top) -
          container.clientHeight / 2 +
          cardRect.height / 2;
        container.scrollTo({
          top: Math.max(0, targetTop),
          behavior: hasPerformedInitialScrollRef.current ? 'smooth' : 'auto',
        });
      }
      hasPerformedInitialScrollRef.current = true;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [selectedIssueId, filteredIssues, filterDomain, isCollapsed]);

  // If collapsed, render 36px rail
  if (isCollapsed) {
    return (
      <div
        style={{
          width: '36px',
          minWidth: '36px',
          backgroundColor: '#F4F6F8',
          borderRight: 'none',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: '10px',
          gap: '16px',
          userSelect: 'none',
          flexShrink: 0,
          height: '100%',
        }}
      >
        <button
          type="button"
          onClick={() => onToggleCollapse?.(false)}
          title="Expand Issues List"
          aria-label="Expand Issues List"
          style={{
            background: 'none',
            border: 'none',
            padding: '4px',
            color: '#64748B',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '4px',
            width: '28px',
            height: '28px',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#000099';
            e.currentTarget.style.backgroundColor = '#E2E8F0';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#64748B';
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
        >
          <PanelLeftOpen style={{ width: '16px', height: '16px' }} />
        </button>
        <div
          className="type-caption"
          style={{
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
            fontSize: 'var(--type-caption-size, 11px)',
            fontWeight: 800,
            color: '#475569',
            letterSpacing: '1px',
            whiteSpace: 'nowrap',
          }}
        >
          ISSUES ({issues.length})
        </div>
      </div>
    );
  }

  return (
    <aside
      style={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        backgroundColor: '#F4F6F8',
        borderRight: 'none',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Pane 1 Header Toolbar */}
      <FindingNavigatorHeader
        filterDomain={filterDomain}
        onChangeFilterDomain={setFilterDomain}
        filterOptions={filterOptions}
        onOpenCreateDialog={onOpenCreateDialog}
        onToggleCollapse={onToggleCollapse}
      />

      {/* Cards List */}
      <div
        ref={listContainerRef}
        className="slim-light-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          scrollbarWidth: 'thin',
          scrollbarColor: '#CBD5E1 transparent',
          padding: '6px 10px 10px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          backgroundColor: '#F4F6F8',
        }}
      >
        {filteredIssues.length === 0 ? (
          <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748B' }}>
            <div className="type-section-title" style={{ fontSize: 'var(--type-section-title-size, 13px)', fontWeight: 800, color: '#1E293B' }}>
              No {filterDomain !== 'all' ? filterDomain : ''} Findings
            </div>
            <div className="type-caption" style={{ fontSize: 'var(--type-caption-size, 11.5px)', color: '#64748B', marginTop: '4px' }}>
              No findings recorded matching the active filter.
            </div>
          </div>
        ) : (
          filteredIssues.map((item, filteredIdx) => {
            const editability = checkIssueEditability(item);
            const isItemExcluded = isIssueExcluded(item);
            const activeFilteredCount = filteredIssues.filter((i) => !isIssueExcluded(i)).length;
            const allowReorderCard = canReorder && !isItemExcluded;
            return (
              <IssueNavCard
                key={item.id}
                cardRef={(el) => {
                  if (el) {
                    cardRefsMap.current.set(item.id, el);
                  } else {
                    cardRefsMap.current.delete(item.id);
                  }
                }}
                issue={item}
                index={filteredIdx}
                isSelected={selectedIssueId === item.id}
                isReadOnly={!editability.canEdit}
                readOnlyReason={editability.reason || undefined}
                isFirst={!allowReorderCard || filteredIdx === 0}
                isLast={!allowReorderCard || filteredIdx >= activeFilteredCount - 1}
                isDragging={draggedIssueId === item.id}
                isOver={dragOverIssueId === item.id}
                draggable={allowReorderCard}
                onSelect={() => onSelectIssue(selectedIssueId === item.id ? null : item.id)}
                onMoveUp={allowReorderCard ? () => handleMoveIssueById(item.id, 'up') : undefined}
                onMoveDown={allowReorderCard ? () => handleMoveIssueById(item.id, 'down') : undefined}
                onInclude={() => onIncludeIssue?.(item.id)}
                onDragStart={allowReorderCard ? (e) => handleDragStart(e, item.id) : undefined}
                onDragOver={allowReorderCard ? (e) => handleDragOver(e, item.id) : undefined}
                onDragLeave={allowReorderCard ? (e) => handleDragLeave(e, item.id) : undefined}
                onDrop={allowReorderCard ? (e) => handleDrop(e, item.id) : undefined}
                onDragEnd={allowReorderCard ? handleDragEnd : undefined}
                onDragHandleMouseEnter={allowReorderCard ? () => setDraggableCardId(item.id) : undefined}
                onDragHandleMouseLeave={() => {
                  if (!draggedIssueId) setDraggableCardId(null);
                }}
                onDragHandleMouseDown={
                  allowReorderCard
                    ? (e) => {
                        e.stopPropagation();
                        setDraggableCardId(item.id);
                      }
                    : undefined
                }
              />
            );
          })
        )}
      </div>
    </aside>
  );
};

export default FindingNavigator;
