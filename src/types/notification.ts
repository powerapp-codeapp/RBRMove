/**
 * IAR Notification Domain Types
 * Johnson & Johnson Internal Audit Reporting (IAR)
 */

export type NotificationType =
  | 'queue_transition'
  | 'comment_mention'
  | 'report_milestone'
  | 'security_assignment'
  | 'business_response';

export type NotificationSeverity = 'info' | 'action_required' | 'critical';

export const NOTIFICATION_TYPE_CODES = {
  QUEUE_TRANSITION: 822500000,
  COMMENT_MENTION: 822500001,
  REPORT_MILESTONE: 822500002,
  SECURITY_ASSIGNMENT: 822500003,
  BUSINESS_RESPONSE: 822500004
} as const;

export const NOTIFICATION_SEVERITY_CODES = {
  INFO: 822500000,
  ACTION_REQUIRED: 822500001,
  CRITICAL: 822500002
} as const;

export interface NotificationNavigationContext {
  engagementId?: string;
  issueId?: string;
  fieldKey?: string;
  tab?: 'workpaper' | 'comments' | 'overview' | 'executive';
  engagementName?: string;
  issueTitle?: string;
  senderName?: string;
}

export interface IARNotification {
  id: string; // Dataverse GUID (iar_usernotificationsid)
  notificationId: string; // Business identifier (iar_notificationid)
  title: string;
  message: string;
  workflowRemarks?: string;
  type: NotificationType;
  rawType: number;
  severity: NotificationSeverity;
  rawSeverity?: number;
  isRead: boolean;
  readAt?: string;
  recipientEmail: string;
  recipientId?: string;
  recipientName?: string;
  senderId?: string;
  senderName?: string;
  engagementId?: string;
  engagementName?: string;
  issueId?: string;
  issueTitle?: string;
  commentId?: string;
  fieldKey?: string;
  navigationContext?: NotificationNavigationContext;
  createdOn: string;
  timeAgo?: string;
}

export interface CreateNotificationInput {
  title: string;
  message: string;
  workflowRemarks?: string;
  type: NotificationType | number;
  severity?: NotificationSeverity | number;
  recipientEmail: string;
  recipientGuid?: string;
  senderName?: string;
  senderGuid?: string;
  engagementGuid?: string;
  engagementName?: string;
  issueGuid?: string;
  issueTitle?: string;
  commentId?: string;
  fieldKey?: string;
  navigationContext?: NotificationNavigationContext;
}
