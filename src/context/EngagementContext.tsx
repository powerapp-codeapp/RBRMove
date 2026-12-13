import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import type {
  Engagement,
  ExecutiveAiFieldChoiceCode,
  ExecutiveIssueEligibilityItem,
  ExecutiveSummaryRecord,
  Issue,
} from '../types/dataverse.types';
import {
  fetchDataverseReportingData,
  getCachedReportingPayload,
  extractCleanGuid,
} from '../services/dataverseReportingService';

export interface ExecutiveAiTransitionPayload {
  engagementId: string;
  mode: 'generate' | 'regenerate';
  record: ExecutiveSummaryRecord;
  fieldLogIdMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>>;
  aiGenerationLogId: string;
  previousRecordBeforeRegen: ExecutiveSummaryRecord | null;
  eligibleIssuesUsed: ExecutiveIssueEligibilityItem[];
  removedIssueCount: number;
  hasPendingPostRegenCompare: boolean;
}

export type ReportingSubView = 'queue' | 'audit-studio' | 'executive-studio' | 'issues-ledger';

interface PersistedRouteState {
  activeReportingView: ReportingSubView;
  selectedEngagementId: string | null;
  selectedIssueId: string | null;
}

const ROUTE_STORAGE_KEY = 'iar_reporting_route';

function parseHashRoute(): PersistedRouteState | null {
  try {
    const rawHash = window.location.hash || '';
    if (!rawHash.startsWith('#/reporting')) return null;
    const parts = rawHash
      .replace(/^#\/reporting\/?/, '')
      .split('/')
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));

    const view = parts[0] as ReportingSubView | undefined;
    if (view === 'audit-studio' && parts[1]) {
      return {
        activeReportingView: 'audit-studio',
        selectedEngagementId: parts[1],
        selectedIssueId: parts[2] || null,
      };
    }
    if (view === 'executive-studio' && parts[1]) {
      return {
        activeReportingView: 'executive-studio',
        selectedEngagementId: parts[1],
        selectedIssueId: null,
      };
    }
    if (view === 'queue') {
      return {
        activeReportingView: 'queue',
        selectedEngagementId: null,
        selectedIssueId: null,
      };
    }
  } catch {
    // Ignore malformed URL hash
  }
  return null;
}

function readInitialRouteState(): PersistedRouteState {
  const fromHash = parseHashRoute();
  if (fromHash) return fromHash;

  try {
    const raw = sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        (parsed?.activeReportingView === 'audit-studio' ||
          parsed?.activeReportingView === 'executive-studio') &&
        parsed?.selectedEngagementId
      ) {
        return {
          activeReportingView: parsed.activeReportingView,
          selectedEngagementId: String(parsed.selectedEngagementId),
          selectedIssueId: parsed.selectedIssueId ? String(parsed.selectedIssueId) : null,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    activeReportingView: 'queue',
    selectedEngagementId: 'REP-2026-001',
    selectedIssueId: null,
  };
}

function buildHashForRoute(state: PersistedRouteState): string {
  if (state.activeReportingView === 'audit-studio' && state.selectedEngagementId) {
    const engSeg = encodeURIComponent(state.selectedEngagementId);
    if (state.selectedIssueId) {
      return `#/reporting/audit-studio/${engSeg}/${encodeURIComponent(state.selectedIssueId)}`;
    }
    return `#/reporting/audit-studio/${engSeg}`;
  }
  if (state.activeReportingView === 'executive-studio' && state.selectedEngagementId) {
    return `#/reporting/executive-studio/${encodeURIComponent(state.selectedEngagementId)}`;
  }
  return '#/reporting/queue';
}

interface EngagementContextType {
  selectedEngagementId: string | null;
  setSelectedEngagementId: (id: string | null) => void;
  activeReportingView: ReportingSubView;
  setActiveReportingView: (view: ReportingSubView) => void;
  selectedIssueId: string | null;
  setSelectedIssueId: (id: string | null) => void;
  activeEngagement: Engagement | null;
  setActiveEngagement: (eng: Engagement | null) => void;
  activeIssue: Issue | null;
  setActiveIssue: (issue: Issue | null) => void;
  executiveTransitionState: ExecutiveAiTransitionPayload | null;
  setExecutiveTransitionState: React.Dispatch<React.SetStateAction<ExecutiveAiTransitionPayload | null>>;
}

const EngagementContext = createContext<EngagementContextType | undefined>(undefined);

export const EngagementProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialRouteRef = useRef<PersistedRouteState | null>(null);
  if (!initialRouteRef.current) {
    initialRouteRef.current = readInitialRouteState();
  }

  const [selectedEngagementId, setSelectedEngagementId] = useState<string | null>(
    initialRouteRef.current.selectedEngagementId
  );
  const [activeReportingView, setActiveReportingViewState] = useState<ReportingSubView>(
    initialRouteRef.current.activeReportingView
  );
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(
    initialRouteRef.current.selectedIssueId
  );
  const [activeEngagement, setActiveEngagement] = useState<Engagement | null>(null);
  const [activeIssue, setActiveIssue] = useState<Issue | null>(null);
  const [executiveTransitionState, setExecutiveTransitionState] =
    useState<ExecutiveAiTransitionPayload | null>(null);

  const hydratedEngIdRef = useRef<string | null>(null);

  const setActiveReportingView = useCallback((view: ReportingSubView) => {
    setActiveReportingViewState(view);
    if (view === 'queue') {
      setSelectedIssueId(null);
    }
    if (view !== 'executive-studio') {
      setExecutiveTransitionState(null);
    }
  }, []);

  // Persist route state to sessionStorage & URL hash so F5 / refresh restores the active studio & issue
  useEffect(() => {
    const routeState: PersistedRouteState = {
      activeReportingView,
      selectedEngagementId,
      selectedIssueId,
    };
    try {
      sessionStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(routeState));
    } catch {
      // Ignore storage write errors
    }

    const nextHash = buildHashForRoute(routeState);
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(null, '', nextHash);
      } catch {
        window.location.hash = nextHash;
      }
    }
  }, [activeReportingView, selectedEngagementId, selectedIssueId]);

  // Support browser back/forward navigation across studio views
  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseHashRoute();
      if (!parsed) return;
      setActiveReportingViewState(parsed.activeReportingView);
      if (parsed.selectedEngagementId) {
        setSelectedEngagementId(parsed.selectedEngagementId);
      }
      setSelectedIssueId(parsed.selectedIssueId);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Rehydrate activeEngagement metadata (assignedUsers, title, plant, status) after page reload inside Studio
  useEffect(() => {
    const isStudio =
      activeReportingView === 'audit-studio' || activeReportingView === 'executive-studio';
    if (!isStudio || !selectedEngagementId) return;

    const normTarget = (extractCleanGuid(selectedEngagementId) || selectedEngagementId).toLowerCase();
    const currentEngNorm = activeEngagement?.id
      ? (extractCleanGuid(activeEngagement.id) || activeEngagement.id).toLowerCase()
      : '';
    if (currentEngNorm && currentEngNorm === normTarget) return;
    if (hydratedEngIdRef.current === normTarget) return;

    const findMatchingJob = (jobs: any[]) =>
      (jobs || []).find((j: any) => {
        const jId = (extractCleanGuid(j?.id) || String(j?.id || '')).toLowerCase();
        const jRepId = (extractCleanGuid(j?.reportId) || String(j?.reportId || '')).toLowerCase();
        const jCode = String(j?.jobId || '').toLowerCase();
        return jId === normTarget || jRepId === normTarget || jCode === normTarget;
      });

    const cached = getCachedReportingPayload();
    if (cached?.jobs?.length) {
      const hit = findMatchingJob(cached.jobs);
      if (hit) {
        hydratedEngIdRef.current = normTarget;
        setActiveEngagement(hit);
        return;
      }
    }

    let isCancelled = false;
    hydratedEngIdRef.current = normTarget;
    fetchDataverseReportingData()
      .then((payload) => {
        if (isCancelled) return;
        const hit = findMatchingJob(payload?.jobs || []);
        if (hit) {
          setActiveEngagement(hit);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          hydratedEngIdRef.current = null;
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [activeReportingView, selectedEngagementId, activeEngagement?.id]);

  return (
    <EngagementContext.Provider
      value={{
        selectedEngagementId,
        setSelectedEngagementId,
        activeReportingView,
        setActiveReportingView,
        selectedIssueId,
        setSelectedIssueId,
        activeEngagement,
        setActiveEngagement,
        activeIssue,
        setActiveIssue,
        executiveTransitionState,
        setExecutiveTransitionState,
      }}
    >
      {children}
    </EngagementContext.Provider>
  );
};

export const useEngagement = (): EngagementContextType => {
  const context = useContext(EngagementContext);
  if (!context) {
    throw new Error('useEngagement must be used within an EngagementProvider');
  }
  return context;
};
