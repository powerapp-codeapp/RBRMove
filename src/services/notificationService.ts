/**
 * Dataverse User Notification Service
 * Johnson & Johnson Internal Audit Reporting (IAR)
 * Backed by table: iar_usernotificationses (Logical: iar_usernotifications)
 */

import { Iar_usernotificationsesService } from '../generated/services/Iar_usernotificationsesService';
import type { Iar_usernotificationses } from '../generated/models/Iar_usernotificationsesModel';
import { resolveUserGuid } from './dataverseReportingService';
import { stripHtmlToText } from '../utils/richTextUtils';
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

// Live Dataverse backing: empty when offline/disconnected (no hardcoded mock store)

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

  const anyRec = rec as any;
  const createdOn = rec.createdon || '';
  const senderDisplay =
    anyRec['_iar_sender_value@OData.Community.Display.V1.FormattedValue'] ||
    anyRec._iar_sender_value_name ||
    anyRec.iar_sender?.fullname ||
    navContext?.senderName ||
    undefined;
  const engagementDisplay =
    anyRec['_iar_engagementid_value@OData.Community.Display.V1.FormattedValue'] ||
    anyRec._iar_engagementid_value_name ||
    navContext?.engagementName ||
    undefined;
  const issueDisplay =
    anyRec['_iar_issueid_value@OData.Community.Display.V1.FormattedValue'] ||
    anyRec._iar_issueid_value_name ||
    navContext?.issueTitle ||
    undefined;

  return {
    id: rec.iar_usernotificationsid || rec.ownerid || `notif-${Date.now()}`,
    notificationId: rec.iar_notificationid || '',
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
    senderName: senderDisplay,
    engagementId: rec._iar_engagementid_value || navContext?.engagementId,
    engagementName: engagementDisplay,
    issueId: rec._iar_issueid_value || navContext?.issueId,
    issueTitle: issueDisplay,
    commentId: rec.iar_commentid,
    fieldKey: rec.iar_fieldkey,
    navigationContext: navContext,
    createdOn,
    timeAgo: formatRelativeTime(createdOn)
  };
}

export class NotificationService {
  /**
   * Fetches notifications for the active logged-in user directly from Dataverse iar_usernotificationses.
   */
  public static async fetchUserNotifications(
    userEmail: string,
    top: number = 50
  ): Promise<IARNotification[]> {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    if (!cleanEmail) return [];

    try {
      const escapedEmail = cleanEmail.replace(/'/g, "''");
      const result = await Iar_usernotificationsesService.getAll({
        filter: `iar_recipientemail eq '${escapedEmail}' and statecode eq 0`,
        orderBy: ['createdon desc'],
        top
      });

      if (result && Array.isArray(result.data)) {
        return result.data.map(mapDataverseToNotification);
      }
    } catch (err) {
      console.warn('[NotificationService] Failed retrieving from Dataverse:', err);
    }

    return [];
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

    try {
      await Iar_usernotificationsesService.update(notificationId, {
        iar_isread: true,
        iar_readat: new Date().toISOString()
      });
      return true;
    } catch (err) {
      console.warn(`[NotificationService] Dataverse update for ${notificationId} failed:`, err);
      return false;
    }
  }

  /**
   * Marks all notifications as read for a given user email.
   */
  public static async markAllAsRead(userEmail: string): Promise<boolean> {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    if (!cleanEmail) return false;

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
      return false;
    }
  }

  /**
   * Inserts a new notification into Dataverse table iar_usernotificationses.
   */
  public static async createNotification(
    input: CreateNotificationInput
  ): Promise<IARNotification | null> {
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

    const truncateSafe = (val: string | undefined, maxLen: number): string => {
      const plain = stripHtmlToText(val || '').replace(/\s+/g, ' ').trim();
      if (plain.length <= maxLen) return plain;
      return `${plain.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
    };

    const isValidGuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.replace(/[{}]/g, '').trim()));

    // Resolve recipient GUID
    let recipientGuid = input.recipientGuid;
    if (!isValidGuid(recipientGuid) && input.recipientEmail) {
      recipientGuid = await resolveUserGuid({ email: input.recipientEmail });
    }
    const cleanRecipientGuid = isValidGuid(recipientGuid) ? recipientGuid!.replace(/[{}]/g, '').trim() : '';

    // Resolve sender GUID for iar_Sender lookup (backup to formatted annotation & navContext.senderName)
    let senderGuid = input.senderGuid;
    if (!isValidGuid(senderGuid) && input.senderName) {
      senderGuid = await resolveUserGuid({ name: input.senderName });
    }
    const cleanSenderGuid = isValidGuid(senderGuid) ? senderGuid!.replace(/[{}]/g, '').trim() : '';

    // Build iar_navigationcontext JSON safely within Dataverse 500-char limit (includes senderName fallback)
    let navContextStr: string | undefined;
    const baseNav: Record<string, any> = {
      ...(input.navigationContext || {}),
      ...(input.senderName ? { senderName: truncateSafe(input.senderName, 80) } : {}),
    };
    const fullNavObj = {
      ...baseNav,
      ...(input.engagementName ? { engagementName: truncateSafe(input.engagementName, 120) } : {}),
      ...(input.issueTitle ? { issueTitle: truncateSafe(input.issueTitle, 120) } : {}),
    };
    const fullNavJson = JSON.stringify(fullNavObj);
    if (fullNavJson.length <= 500) {
      navContextStr = fullNavJson;
    } else {
      const compactNavJson = JSON.stringify(baseNav);
      navContextStr = compactNavJson.length <= 500 ? compactNavJson : JSON.stringify({
        engagementId: baseNav.engagementId,
        issueId: baseNav.issueId,
        tab: baseNav.tab,
        ...(baseNav.senderName ? { senderName: String(baseNav.senderName).slice(0, 60) } : {}),
      }).slice(0, 500);
    }

    const cleanRecipientEmail = (input.recipientEmail || '').trim().toLowerCase().slice(0, 100);
    const payload: any = {
      iar_notificationid: notifNum,
      iar_title: truncateSafe(input.title, 200) || 'IAR Notification',
      iar_message: truncateSafe(input.message, 2000),
      iar_type: typeCode as any,
      iar_severity: severityCode as any,
      iar_isread: false,
      iar_recipientemail: cleanRecipientEmail,
      statecode: 0 as any
    };

    if (input.workflowRemarks) {
      payload.iar_workflowremarks = truncateSafe(input.workflowRemarks, 2000);
    }
    if (navContextStr) {
      payload.iar_navigationcontext = navContextStr;
    }
    if (input.commentId) {
      payload.iar_commentid = String(input.commentId).slice(0, 100);
    }
    if (input.fieldKey) {
      payload.iar_fieldkey = String(input.fieldKey).slice(0, 100);
    }

    if (cleanRecipientGuid) {
      payload['iar_Recipient@odata.bind'] = `/systemusers(${cleanRecipientGuid})`;
    } else {
      console.warn('[NotificationService] Could not resolve recipient systemuser GUID for notification:', cleanRecipientEmail);
    }

    if (cleanSenderGuid) {
      payload['iar_Sender@odata.bind'] = `/systemusers(${cleanSenderGuid})`;
    }
    if (isValidGuid(input.engagementGuid)) {
      payload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${input.engagementGuid!.replace(/[{}]/g, '').trim()})`;
    }
    if (isValidGuid(input.issueGuid)) {
      payload['iar_IssueID@odata.bind'] = `/iar_issueses(${input.issueGuid!.replace(/[{}]/g, '').trim()})`;
    }

    try {
      const res: any = await Iar_usernotificationsesService.create(payload);
      if (res && res.success !== false && res.data) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('iar:notifications-updated'));
        }
        return mapDataverseToNotification(res.data);
      }
      console.warn('[NotificationService] Dataverse create rejected:', res?.error || res);
    } catch (err) {
      console.warn('[NotificationService] Dataverse create failed:', err);
    }

    return null;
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
