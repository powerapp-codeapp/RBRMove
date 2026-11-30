/**
 * Dataverse User Notification Service
 * Johnson & Johnson Internal Audit Reporting (IAR)
 * Backed by table: iar_usernotificationses (Logical: iar_usernotifications)
 */

import { Iar_usernotificationsesService } from '../generated/services/Iar_usernotificationsesService';
import type { Iar_usernotificationsesBase, Iar_usernotificationses } from '../generated/models/Iar_usernotificationsesModel';
import { resolveUserGuid } from './dataverseReportingService';
import {
  NOTIFICATION_TYPE_CODES,
  NOTIFICATION_SEVERITY_CODES,
  type IARNotification,
  type NotificationType,
  type NotificationSeverity,
  type CreateNotificationInput
} from '../types/notification';

// Helper to format relative time
export function formatRelativeTime(dateString?: string): string {
  if (!dateString) return 'Just now';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// In-memory fallback notifications store for offline / local play
let localNotificationStore: IARNotification[] = [
  {
    id: 'mock-notif-001',
    notificationId: 'NOTIF-2026-001',
    title: 'Ethicon Robotics (REP-2026-001)',
    message: 'Finding #2 has been routed to your queue for Team Coordinator review.',
    workflowRemarks: 'Please review Root Cause analysis and recommend mitigation actions before manager clearance.',
    type: 'queue_transition',
    rawType: NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION,
    severity: 'action_required',
    rawSeverity: NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED,
    isRead: false,
    recipientEmail: 'tamilselvan@jnj.com',
    senderName: 'Sarah Jenkins (IT Staff)',
    engagementId: 'REP-2026-001',
    engagementName: 'Ethicon Robotics Supply Chain Audit',
    issueId: 'iss-002',
    issueTitle: 'Inadequate Segregation of Duties in ERP Access Controls',
    navigationContext: {
      engagementId: 'REP-2026-001',
      issueId: 'iss-002',
      tab: 'workpaper'
    },
    createdOn: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    timeAgo: '15m ago'
  },
  {
    id: 'mock-notif-002',
    notificationId: 'NOTIF-2026-002',
    title: 'Biosense Webster (REP-2026-006)',
    message: 'You were tagged in a finding comment by Alex Rivera.',
    workflowRemarks: '@Tamilselvan please check if this finding has SOX ITGC implications for the EU plant.',
    type: 'comment_mention',
    rawType: NOTIFICATION_TYPE_CODES.COMMENT_MENTION,
    severity: 'action_required',
    rawSeverity: NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED,
    isRead: false,
    recipientEmail: 'tamilselvan@jnj.com',
    senderName: 'Alex Rivera (IT Lead)',
    engagementId: 'REP-2026-006',
    engagementName: 'Biosense Webster Medical Devices Audit',
    issueId: 'iss-001',
    issueTitle: 'Unencrypted Data Transmission Over Internal Mesh Network',
    fieldKey: 'iar_rootcause',
    navigationContext: {
      engagementId: 'REP-2026-006',
      issueId: 'iss-001',
      fieldKey: 'iar_rootcause',
      tab: 'comments'
    },
    createdOn: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    timeAgo: '45m ago'
  },
  {
    id: 'mock-notif-003',
    notificationId: 'NOTIF-2026-003',
    title: 'DePuy Synthes Q3 Audit',
    message: 'Audit Report officially completed and signed off by Audit Director.',
    workflowRemarks: 'All 4 findings cleared and agreed with auditee management. Moving to Executive Summary phase.',
    type: 'report_milestone',
    rawType: NOTIFICATION_TYPE_CODES.REPORT_MILESTONE,
    severity: 'info',
    rawSeverity: NOTIFICATION_SEVERITY_CODES.INFO,
    isRead: true,
    recipientEmail: 'tamilselvan@jnj.com',
    senderName: 'Marcus Vance (Audit Director)',
    engagementId: 'REP-2026-003',
    engagementName: 'DePuy Synthes Joint Reconstruction Manufacturing Review',
    navigationContext: {
      engagementId: 'REP-2026-003',
      tab: 'overview'
    },
    createdOn: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    timeAgo: '3h ago'
  }
];

// Helper to map Dataverse record to UI IARNotification
function mapDataverseToNotification(rec: Iar_usernotificationses): IARNotification {
  const rawType = rec.iar_type ?? NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION;
  let type: NotificationType = 'queue_transition';
  if (rawType === NOTIFICATION_TYPE_CODES.COMMENT_MENTION) type = 'comment_mention';
  else if (rawType === NOTIFICATION_TYPE_CODES.REPORT_MILESTONE) type = 'report_milestone';
  else if (rawType === NOTIFICATION_TYPE_CODES.SECURITY_ASSIGNMENT) type = 'security_assignment';
  else if (rawType === NOTIFICATION_TYPE_CODES.BUSINESS_RESPONSE) type = 'business_response';

  const rawSeverity = rec.iar_severity ?? NOTIFICATION_SEVERITY_CODES.INFO;
  let severity: NotificationSeverity = 'info';
  if (rawSeverity === NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED) severity = 'action_required';
  else if (rawSeverity === NOTIFICATION_SEVERITY_CODES.CRITICAL) severity = 'critical';

  let navContext: any = undefined;
  if (rec.iar_navigationcontext) {
    try {
      navContext = JSON.parse(rec.iar_navigationcontext);
    } catch {
      navContext = undefined;
    }
  }

  const createdOn = rec.createdon || new Date().toISOString();

  return {
    id: rec.iar_usernotificationsid || rec.ownerid || `notif-${Date.now()}`,
    notificationId: rec.iar_notificationid || 'NOTIF',
    title: rec.iar_title || 'Notification',
    message: rec.iar_message || '',
    workflowRemarks: rec.iar_workflowremarks || undefined,
    type,
    rawType,
    severity,
    rawSeverity,
    isRead: Boolean(rec.iar_isread),
    readAt: rec.iar_readat,
    recipientEmail: rec.iar_recipientemail || '',
    recipientId: rec._iar_recipient_value,
    senderId: rec._iar_sender_value,
    senderName: (rec as any).iar_sendername || (rec as any)._iar_sender_value_name,
    engagementId: rec._iar_engagementid_value,
    engagementName: (rec as any)._iar_engagementid_value_name,
    issueId: rec._iar_issueid_value,
    issueTitle: (rec as any)._iar_issueid_value_name,
    commentId: rec.iar_commentid,
    fieldKey: rec.iar_fieldkey,
    navigationContext: navContext,
    createdOn,
    timeAgo: formatRelativeTime(createdOn)
  };
}

export class NotificationService {
  /**
   * Fetches notifications for the active logged-in user.
   */
  public static async fetchUserNotifications(
    userEmail: string,
    top: number = 50
  ): Promise<IARNotification[]> {
    const cleanEmail = (userEmail || '').trim().toLowerCase();

    try {
      const result = await Iar_usernotificationsesService.getAll({
        filter: cleanEmail ? `iar_recipientemail eq '${cleanEmail}' and statecode eq 0` : 'statecode eq 0',
        orderBy: ['createdon desc'],
        top
      });

      if (result && Array.isArray(result.data) && result.data.length > 0) {
        return result.data.map(mapDataverseToNotification);
      }
    } catch (err) {
      console.warn('[NotificationService] Failed retrieving from Dataverse, using memory fallback:', err);
    }

    // Fallback: Return in-memory notifications filtered by user email or returning all mocks
    return localNotificationStore
      .filter(n => !cleanEmail || n.recipientEmail.toLowerCase() === cleanEmail || n.recipientEmail.includes('@jnj.com'))
      .sort((a, b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime());
  }

  /**
   * Gets the total unread notification count for badge display.
   */
  public static async getUnreadNotificationCount(userEmail: string): Promise<number> {
    const notifications = await this.fetchUserNotifications(userEmail, 50);
    return notifications.filter(n => !n.isRead).length;
  }

  /**
   * Marks a specific notification as read.
   */
  public static async markAsRead(notificationId: string): Promise<boolean> {
    if (!notificationId) return false;

    // Update in-memory fallback
    const local = localNotificationStore.find(n => n.id === notificationId || n.notificationId === notificationId);
    if (local) {
      local.isRead = true;
      local.readAt = new Date().toISOString();
    }

    try {
      await Iar_usernotificationsesService.update(notificationId, {
        iar_isread: true,
        iar_readat: new Date().toISOString()
      });
      return true;
    } catch (err) {
      console.warn(`[NotificationService] Dataverse update for ${notificationId} failed:`, err);
      return Boolean(local);
    }
  }

  /**
   * Marks all notifications as read for a given user email.
   */
  public static async markAllAsRead(userEmail: string): Promise<boolean> {
    const cleanEmail = (userEmail || '').trim().toLowerCase();

    localNotificationStore.forEach(n => {
      if (!cleanEmail || n.recipientEmail.toLowerCase() === cleanEmail) {
        n.isRead = true;
        n.readAt = new Date().toISOString();
      }
    });

    try {
      const unreadList = await this.fetchUserNotifications(cleanEmail, 100);
      const updatePromises = unreadList
        .filter(n => !n.isRead)
        .map(n =>
          Iar_usernotificationsesService.update(n.id, {
            iar_isread: true,
            iar_readat: new Date().toISOString()
          }).catch(e => console.warn(`Failed marking ${n.id} read:`, e))
        );
      await Promise.all(updatePromises);
      return true;
    } catch (err) {
      console.warn('[NotificationService] markAllAsRead bulk update failed:', err);
      return true;
    }
  }

  /**
   * Inserts a new notification into Dataverse (with fallback to local store).
   */
  public static async createNotification(
    input: CreateNotificationInput
  ): Promise<IARNotification | null> {
    const nowIso = new Date().toISOString();
    const notifNum = `NOTIF-${Date.now().toString().slice(-6)}`;

    // Resolve type code
    let typeCode: number = NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION;
    if (typeof input.type === 'number') {
      typeCode = input.type;
    } else {
      if (input.type === 'comment_mention') typeCode = NOTIFICATION_TYPE_CODES.COMMENT_MENTION;
      else if (input.type === 'report_milestone') typeCode = NOTIFICATION_TYPE_CODES.REPORT_MILESTONE;
      else if (input.type === 'security_assignment') typeCode = NOTIFICATION_TYPE_CODES.SECURITY_ASSIGNMENT;
      else if (input.type === 'business_response') typeCode = NOTIFICATION_TYPE_CODES.BUSINESS_RESPONSE;
    }

    // Resolve severity code
    let severityCode: number = NOTIFICATION_SEVERITY_CODES.INFO;
    if (typeof input.severity === 'number') {
      severityCode = input.severity;
    } else if (input.severity === 'action_required') {
      severityCode = NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED;
    } else if (input.severity === 'critical') {
      severityCode = NOTIFICATION_SEVERITY_CODES.CRITICAL;
    }

    // Resolve recipient GUID
    let recipientGuid = input.recipientGuid;
    if (!recipientGuid && input.recipientEmail) {
      recipientGuid = await resolveUserGuid({ email: input.recipientEmail });
    }
    const cleanRecipientGuid = recipientGuid ? recipientGuid.replace(/[{}]/g, '') : '00000000-0000-0000-0000-000000000000';

    const payload: Omit<Iar_usernotificationsesBase, 'iar_usernotificationsid'> = {
      iar_notificationid: notifNum,
      iar_title: input.title,
      iar_message: input.message,
      iar_workflowremarks: input.workflowRemarks,
      iar_type: typeCode as any,
      iar_severity: severityCode as any,
      iar_isread: false,
      iar_recipientemail: (input.recipientEmail || '').trim().toLowerCase(),
      'iar_Recipient@odata.bind': `/systemusers(${cleanRecipientGuid})`,
      iar_navigationcontext: input.navigationContext ? JSON.stringify(input.navigationContext) : undefined,
      iar_commentid: input.commentId,
      iar_fieldkey: input.fieldKey,
      statecode: 0 as any
    };

    // Bind other lookups if GUIDs provided
    if (input.senderGuid) {
      payload['iar_Sender@odata.bind'] = `/systemusers(${input.senderGuid.replace(/[{}]/g, '')})`;
    }
    if (input.engagementGuid) {
      payload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${input.engagementGuid.replace(/[{}]/g, '')})`;
    }
    if (input.issueGuid) {
      payload['iar_IssueID@odata.bind'] = `/iar_issueses(${input.issueGuid.replace(/[{}]/g, '')})`;
    }

    try {
      const res = await Iar_usernotificationsesService.create(payload);
      if (res && res.data) {
        return mapDataverseToNotification(res.data);
      }
    } catch (err) {
      console.warn('[NotificationService] Dataverse create failed, storing locally:', err);
    }

    // Local fallback
    const localNotif: IARNotification = {
      id: `local-${Date.now()}`,
      notificationId: notifNum,
      title: input.title,
      message: input.message,
      workflowRemarks: input.workflowRemarks,
      type: (typeof input.type === 'string' ? input.type : 'queue_transition') as NotificationType,
      rawType: typeCode,
      severity: (typeof input.severity === 'string' ? input.severity : 'info') as NotificationSeverity,
      rawSeverity: severityCode,
      isRead: false,
      recipientEmail: input.recipientEmail,
      senderName: input.senderName,
      engagementId: input.engagementGuid,
      engagementName: input.engagementName,
      issueId: input.issueGuid,
      issueTitle: input.issueTitle,
      commentId: input.commentId,
      fieldKey: input.fieldKey,
      navigationContext: input.navigationContext,
      createdOn: nowIso,
      timeAgo: 'Just now'
    };
    localNotificationStore.unshift(localNotif);
    return localNotif;
  }

  // =========================================================================
  // Workflow Trigger Helpers
  // =========================================================================

  /**
   * Dispatches a notification when an issue enters a user's review queue.
   */
  public static async notifyQueueArrival(params: {
    issueTitle: string;
    targetRole: string;
    track: string;
    statusLabel: string;
    recipientEmail: string;
    recipientGuid?: string;
    senderName?: string;
    senderGuid?: string;
    engagementId?: string;
    engagementName?: string;
    issueId?: string;
    remarks?: string;
  }): Promise<void> {
    await this.createNotification({
      title: `${params.engagementName || 'Engagement'} · ${params.issueTitle}`,
      message: `Finding routed to your queue with status "${params.statusLabel}" (${params.track} ${params.targetRole}).`,
      workflowRemarks: params.remarks,
      type: 'queue_transition',
      severity: 'action_required',
      recipientEmail: params.recipientEmail,
      recipientGuid: params.recipientGuid,
      senderName: params.senderName,
      senderGuid: params.senderGuid,
      engagementGuid: params.engagementId,
      engagementName: params.engagementName,
      issueGuid: params.issueId,
      issueTitle: params.issueTitle,
      navigationContext: {
        engagementId: params.engagementId,
        issueId: params.issueId,
        tab: 'workpaper'
      }
    });
  }

  /**
   * Dispatches a notification when a user is @tagged in an audit or executive comment.
   */
  public static async notifyCommentMention(params: {
    taggedUserEmail: string;
    taggedUserGuid?: string;
    commentText: string;
    senderName: string;
    senderGuid?: string;
    engagementId?: string;
    engagementName?: string;
    issueId?: string;
    issueTitle?: string;
    commentId?: string;
    fieldKey?: string;
  }): Promise<void> {
    await this.createNotification({
      title: `${params.engagementName || 'Audit Finding'} · Comment Mention`,
      message: `${params.senderName} tagged you in a discussion comment.`,
      workflowRemarks: params.commentText,
      type: 'comment_mention',
      severity: 'action_required',
      recipientEmail: params.taggedUserEmail,
      recipientGuid: params.taggedUserGuid,
      senderName: params.senderName,
      senderGuid: params.senderGuid,
      engagementGuid: params.engagementId,
      engagementName: params.engagementName,
      issueGuid: params.issueId,
      issueTitle: params.issueTitle,
      commentId: params.commentId,
      fieldKey: params.fieldKey,
      navigationContext: {
        engagementId: params.engagementId,
        issueId: params.issueId,
        fieldKey: params.fieldKey,
        tab: 'comments'
      }
    });
  }

  /**
   * Dispatches a notification when an Audit Report or Executive Report is completed/signed off.
   */
  public static async notifyReportMilestone(params: {
    engagementId: string;
    engagementName: string;
    milestoneType: 'audit_report_completed' | 'executive_report_completed';
    recipientEmails: string[];
    senderName: string;
    senderGuid?: string;
    remarks?: string;
  }): Promise<void> {
    const isAudit = params.milestoneType === 'audit_report_completed';
    const title = `${params.engagementName} · ${isAudit ? 'Audit Report Completed' : 'Executive Report Completed'}`;
    const message = isAudit
      ? `Audit Report has been officially completed and sealed by ${params.senderName}. Proceeding to Executive Report.`
      : `Executive Report officially approved and signed off by ${params.senderName}. Engagement closed.`;

    const promises = params.recipientEmails.map(email =>
      this.createNotification({
        title,
        message,
        workflowRemarks: params.remarks,
        type: 'report_milestone',
        severity: 'info',
        recipientEmail: email,
        senderName: params.senderName,
        senderGuid: params.senderGuid,
        engagementGuid: params.engagementId,
        engagementName: params.engagementName,
        navigationContext: {
          engagementId: params.engagementId,
          tab: isAudit ? 'workpaper' : 'executive'
        }
      })
    );

    await Promise.all(promises);
  }

  /**
   * Dispatches a notification when a Business Contact submits a management response.
   */
  public static async notifyBusinessResponse(params: {
    engagementId: string;
    engagementName: string;
    issueId: string;
    issueTitle: string;
    managerEmail: string;
    businessContactName: string;
    managementResponse: string;
    agreedDate?: string;
  }): Promise<void> {
    await this.createNotification({
      title: `${params.engagementName} · Management Response Submitted`,
      message: `${params.businessContactName} has submitted the formal business management response. Returned to Manager review.`,
      workflowRemarks: `Response: "${params.managementResponse}" (Target: ${params.agreedDate || 'TBD'})`,
      type: 'business_response',
      severity: 'action_required',
      recipientEmail: params.managerEmail,
      senderName: params.businessContactName,
      engagementGuid: params.engagementId,
      engagementName: params.engagementName,
      issueGuid: params.issueId,
      issueTitle: params.issueTitle,
      navigationContext: {
        engagementId: params.engagementId,
        issueId: params.issueId,
        tab: 'workpaper'
      }
    });
  }
}
