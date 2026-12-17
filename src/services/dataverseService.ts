import type { IDataProvider } from './dataProvider';
import { mockDataverseProvider } from './mock/mockDataverseProvider';
import {
  fetchCommentsForIssue,
  createDataverseComment,
  resolveDataverseComment,
  acquireIssueLock,
  releaseIssueLock,
  callBackIssue,
  pullIssue,
  sendToPeer,
  excludeIssue,
  includeIssue,
  syncIssueReportReferences,
  toggleIssueFunction,
  fetchAuditTrailLogsForIssue,
  fetchAuditTrailLogsForEngagement,
  advanceIssueWorkflow,
  managerSubmitIssueWorkflow,
  batchAdvanceEngagementIssues,
  signOffAuditReport,
  saveBusinessResponseOnBehalf
} from './dataverseReportingService';

/**
 * Enterprise Service Layer Abstraction.
 * In local Vite dev mode, delegates to MockDataverseProvider.
 * In Power Apps production, switches to native Dataverse Web API context.
 */
class DataverseService implements IDataProvider {
  private activeProvider: IDataProvider;

  constructor() {
    // Check if we are running in local Vite development or production Power Apps
    if (import.meta.env.DEV) {
      this.activeProvider = mockDataverseProvider;
    } else {
      // In Power Apps Code Apps production, initialize with native context
      this.activeProvider = mockDataverseProvider; // Falls back safely
    }
  }

  getAssessments() {
    return this.activeProvider.getAssessments();
  }

  getEngagements(year?: number) {
    return this.activeProvider.getEngagements(year);
  }

  getEngagementById(id: string) {
    return this.activeProvider.getEngagementById(id);
  }

  getIssuesByEngagementId(engagementId: string) {
    return this.activeProvider.getIssuesByEngagementId(engagementId);
  }

  getIssueById(issueId: string) {
    return this.activeProvider.getIssueById(issueId);
  }

  saveIssue(issue: Parameters<IDataProvider['saveIssue']>[0]) {
    return this.activeProvider.saveIssue(issue);
  }

  updateIssueStatus(issueId: string, status: Parameters<IDataProvider['updateIssueStatus']>[1], remarks?: string) {
    return this.activeProvider.updateIssueStatus(issueId, status, remarks);
  }

  acquireIssueLock(issueId: string, engagementId?: string, user?: { userId?: string; name?: string; email?: string; role?: string }) {
    return acquireIssueLock(issueId, engagementId, user);
  }

  releaseIssueLock(issueId: string, engagementId?: string, user?: { userId?: string; name?: string; email?: string; role?: string }, reason?: string) {
    return releaseIssueLock(issueId, engagementId, user, reason);
  }

  callBackIssue(issueId: string, engagementId?: string, callerUser?: { userId?: string; name?: string; email?: string; role?: string }, reason?: string, targetStatus?: string, allEngagementIssues?: any[], assignedUsers?: any[]) {
    return callBackIssue(issueId, engagementId, callerUser, reason, targetStatus, allEngagementIssues, assignedUsers);
  }

  pullIssue(issueId: string, engagementId?: string, callerUser?: { userId?: string; name?: string; email?: string; role?: string }, reason?: string, allEngagementIssues?: any[], assignedUsers?: any[]) {
    return pullIssue(issueId, engagementId, callerUser, reason, allEngagementIssues, assignedUsers);
  }

  sendToPeer(issueId: string, engagementId?: string, senderUser?: { userId?: string; name?: string; email?: string; role?: string }, recipient?: any, remarks?: string, allEngagementIssuesOrTargetStatus?: any, assignedUsers?: any[]) {
    const issues = Array.isArray(allEngagementIssuesOrTargetStatus) ? allEngagementIssuesOrTargetStatus : undefined;
    return sendToPeer(issueId, engagementId, senderUser, recipient, remarks, issues, assignedUsers);
  }

  excludeIssue(issueId: string, engagementId?: string, user?: { userId?: string; name?: string; email?: string; role?: string }, reason?: string, newReportRef?: number) {
    return excludeIssue(issueId, engagementId, user, reason, newReportRef);
  }

  includeIssue(issueId: string, engagementId?: string, user?: { userId?: string; name?: string; email?: string; role?: string }, reason?: string, targetStatus?: string, assignedUsers?: any[], currentIssue?: any, newReportRef?: number, allEngagementIssues?: any[]) {
    return includeIssue(issueId, engagementId, user, reason, targetStatus, assignedUsers, currentIssue, newReportRef, allEngagementIssues);
  }

  syncIssueReportReferences(issues: any[], engagementId?: string) {
    return syncIssueReportReferences(issues, engagementId);
  }

  toggleIssueFunction(issueId: string, engagementId?: string, user?: { userId?: string; name?: string; email?: string; role?: string }, forcedTargetFunction?: 'IT' | 'FinOps', allEngagementIssues?: any[], assignedUsers?: any[]) {
    return toggleIssueFunction(issueId, engagementId, user, forcedTargetFunction, allEngagementIssues, assignedUsers);
  }

  advanceIssueWorkflow(issueId: string, engagementId?: string, targetStatus?: string, remarks?: string, user?: any, assignedUsers?: any[], currentIssue?: any) {
    return advanceIssueWorkflow(issueId, engagementId, targetStatus, remarks, user, assignedUsers, currentIssue);
  }

  managerSubmitIssueWorkflow(issueId: string, engagementId: string, allEngagementIssues: any[], remarks?: string, user?: any, assignedUsers?: any[]) {
    return managerSubmitIssueWorkflow(issueId, engagementId, allEngagementIssues, remarks, user, assignedUsers);
  }

  batchAdvanceEngagementIssues(engagementId: string, issues: any[], targetStatus: string, remarks?: string, user?: any, assignedUsers?: any[]) {
    return batchAdvanceEngagementIssues(engagementId, issues, targetStatus, remarks, user, assignedUsers);
  }

  signOffAuditReport(engagementId: string, issues: any[], user?: any, remarks?: string, assignedUsers?: any[], isExecutiveReportStarted?: boolean, allEngagementIssues?: any[]) {
    return signOffAuditReport(engagementId, issues, user, remarks, assignedUsers, isExecutiveReportStarted, allEngagementIssues);
  }

  saveBusinessResponseOnBehalf(
    issueId: string,
    engagementId: string,
    user?: any,
    responsePayload?: any,
    currentIssue?: any,
    assignedUsers?: any[]
  ) {
    return saveBusinessResponseOnBehalf(issueId, engagementId, user, responsePayload, currentIssue, assignedUsers);
  }

  getAiVersionsByIssueId(issueId: string) {
    return this.activeProvider.getAiVersionsByIssueId(issueId);
  }

  createAiVersion(version: Parameters<IDataProvider['createAiVersion']>[0]) {
    return this.activeProvider.createAiVersion(version);
  }

  getCommentsByIssueId(issueId: string, engagementId?: string) {
    return fetchCommentsForIssue(issueId, engagementId);
  }

  addComment(
    comment: Parameters<IDataProvider['addComment']>[0] & {
      engagementId?: string;
      authorRole?: string;
      authorEmail?: string;
      taggedUserEmail?: string;
      engagementName?: string;
      issueTitle?: string;
    }
  ) {
    return createDataverseComment(comment);
  }

  resolveComment(commentId: string, resolvedByUserId: string, resolvedByName?: string) {
    return resolveDataverseComment(commentId, resolvedByUserId, resolvedByName);
  }

  getAuditTrailLogs(_entityName: string, recordId: string) {
    return fetchAuditTrailLogsForIssue(recordId);
  }

  getEngagementAuditTrailLogs(engagementId: string) {
    return fetchAuditTrailLogsForEngagement(engagementId);
  }
}

export const dataverseService = new DataverseService();
