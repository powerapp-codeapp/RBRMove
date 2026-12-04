import { useState } from 'react';
import type { Issue } from '../../../types/dataverse.types';
import {
  areSameCriticalityBucket,
  isIssueExcluded,
  sequenceActiveAndExcludedIssues,
} from '../utils/issueOrdering';

interface UseFindingReorderProps {
  sortedIssues: Issue[];
  filteredIssues: Issue[];
  onReorderIssues: (newIssues: Issue[], isCrossPriority?: boolean, fromCrit?: string, toCrit?: string) => void;
}

export const useFindingReorder = ({
  sortedIssues,
  filteredIssues,
  onReorderIssues,
}: UseFindingReorderProps) => {
  const [draggedIssueId, setDraggedIssueId] = useState<string | null>(null);
  const [dragOverIssueId, setDragOverIssueId] = useState<string | null>(null);
  const [draggableCardId, setDraggableCardId] = useState<string | null>(null);

  const performReorder = (draggedId: string, targetId: string) => {
    const dragIdx = sortedIssues.findIndex((i) => i.id === draggedId);
    const targetIdx = sortedIssues.findIndex((i) => i.id === targetId);
    if (dragIdx === -1 || targetIdx === -1 || dragIdx === targetIdx) return;

    const currentItem = sortedIssues[dragIdx];
    const targetItem = sortedIssues[targetIdx];
    if (isIssueExcluded(currentItem) || isIssueExcluded(targetItem)) return;

    const isCrossPriority = !areSameCriticalityBucket(currentItem.criticality, targetItem.criticality);

    const updated = [...sortedIssues];
    const [moved] = updated.splice(dragIdx, 1);
    updated.splice(targetIdx, 0, moved);

    const sequenced = sequenceActiveAndExcludedIssues(updated);

    onReorderIssues(
      sequenced,
      isCrossPriority,
      currentItem.criticality || 'Unassigned',
      targetItem.criticality || 'Unassigned'
    );
  };

  const handleMoveIssueById = (issueId: string, direction: 'up' | 'down') => {
    const activeFiltered = filteredIssues.filter((i) => !isIssueExcluded(i));
    const currentFilteredIdx = activeFiltered.findIndex((i) => i.id === issueId);
    if (currentFilteredIdx === -1) return;
    const targetFilteredIdx = direction === 'up' ? currentFilteredIdx - 1 : currentFilteredIdx + 1;
    if (targetFilteredIdx < 0 || targetFilteredIdx >= activeFiltered.length) return;

    const targetIssueId = activeFiltered[targetFilteredIdx].id;
    performReorder(issueId, targetIssueId);
  };

  const handleDragStart = (e: React.DragEvent, issueId: string) => {
    setDraggedIssueId(issueId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', issueId);
  };

  const handleDragOver = (e: React.DragEvent, issueId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIssueId !== issueId) {
      setDragOverIssueId(issueId);
    }
  };

  const handleDragLeave = (_e: React.DragEvent, issueId: string) => {
    if (dragOverIssueId === issueId) {
      setDragOverIssueId(null);
    }
  };

  const handleDrop = (e: React.DragEvent, targetIssueId: string) => {
    e.preventDefault();
    if (!draggedIssueId || draggedIssueId === targetIssueId) {
      setDraggedIssueId(null);
      setDragOverIssueId(null);
      setDraggableCardId(null);
      return;
    }
    performReorder(draggedIssueId, targetIssueId);
    setDraggedIssueId(null);
    setDragOverIssueId(null);
    setDraggableCardId(null);
  };

  const handleDragEnd = () => {
    setDraggedIssueId(null);
    setDragOverIssueId(null);
    setDraggableCardId(null);
  };

  return {
    draggedIssueId,
    dragOverIssueId,
    draggableCardId,
    setDraggableCardId,
    handleMoveIssueById,
    handleDragStart,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDragEnd,
  };
};

export default useFindingReorder;

