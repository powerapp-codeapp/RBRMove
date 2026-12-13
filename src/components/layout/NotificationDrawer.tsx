import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bell,
  ArrowRightCircle,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Briefcase,
  UserCheck,
  Check,
  ExternalLink
} from 'lucide-react';
import { useNotifications } from '../../services/hooks/useNotifications';
import { useNavigation } from '../../context/NavigationContext';
import { useEngagement } from '../../context/EngagementContext';
import { extractCleanGuid, getCachedReportingPayload } from '../../services/dataverseReportingService';
import type { IARNotification, NotificationType } from '../../types/notification';

type FilterTab = 'all' | 'unread' | 'mentions';

export const NotificationDrawer: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications(30000);
  const { setCurrentPhase } = useNavigation();
  const { setSelectedEngagementId, setActiveReportingView, setSelectedIssueId, setActiveEngagement } = useEngagement();

  // Close flyout when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter notifications based on active tab
  const filteredNotifications = useMemo(() => {
    if (activeTab === 'unread') {
      return notifications.filter(n => !n.isRead);
    }
    if (activeTab === 'mentions') {
      return notifications.filter(n => n.type === 'comment_mention');
    }
    return notifications;
  }, [notifications, activeTab]);

  const mentionsCount = useMemo(
    () => notifications.filter(n => n.type === 'comment_mention').length,
    [notifications]
  );

  // 1-Click Navigation handler
  const handleNotificationClick = async (notif: IARNotification) => {
    if (!notif.isRead) {
      await markAsRead(notif.id);
    }

    const nav = notif.navigationContext;
    const targetEngagementId = nav?.engagementId || notif.engagementId;
    const targetIssueId = nav?.issueId || notif.issueId;
    const targetTab = nav?.tab;

    if (targetEngagementId) {
      setCurrentPhase('reporting');
      const cached = getCachedReportingPayload();
      const cleanTargetEng = extractCleanGuid(targetEngagementId).toLowerCase();
      const matchedJob = cached?.jobs?.find(
        (j: any) =>
          (cleanTargetEng && extractCleanGuid(j.id).toLowerCase() === cleanTargetEng) ||
          j.id === targetEngagementId
      );
      if (matchedJob) {
        setActiveEngagement(matchedJob);
      }
      setSelectedEngagementId(targetEngagementId);

      if (targetTab === 'executive') {
        setActiveReportingView('executive-studio');
      } else {
        setActiveReportingView('audit-studio');
      }

      if (targetIssueId) {
        setSelectedIssueId(targetIssueId);
      }

      // If a specific field or comment is targeted, expand target section (if Executive Studio) & auto-scroll
      if (nav?.fieldKey) {
        if (targetTab === 'executive') {
          window.dispatchEvent(
            new CustomEvent('iar:focus-exec-field', {
              detail: { engagementId: targetEngagementId, fieldKey: nav.fieldKey },
            })
          );
        }
        setTimeout(() => {
          const el = document.getElementById(`field-${nav.fieldKey}`) || document.getElementById(nav.fieldKey!);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('jnj-field-highlight');
            setTimeout(() => el.classList.remove('jnj-field-highlight'), 2000);
          }
        }, 350);
      }
    }

    setIsOpen(false);
  };

  const renderCategoryIcon = (type: NotificationType, severity?: string) => {
    if (severity === 'critical') {
      return <AlertTriangle size={16} color="#eb1700" style={{ marginTop: '2px', flexShrink: 0 }} />;
    }
    switch (type) {
      case 'comment_mention':
        return <MessageSquare size={16} color="#6b21a8" style={{ marginTop: '2px', flexShrink: 0 }} />;
      case 'report_milestone':
        return <CheckCircle2 size={16} color="#087d0d" style={{ marginTop: '2px', flexShrink: 0 }} />;
      case 'business_response':
        return <Briefcase size={16} color="#007788" style={{ marginTop: '2px', flexShrink: 0 }} />;
      case 'security_assignment':
        return <UserCheck size={16} color="#d97706" style={{ marginTop: '2px', flexShrink: 0 }} />;
      case 'queue_transition':
      default:
        return <ArrowRightCircle size={16} color="#000099" style={{ marginTop: '2px', flexShrink: 0 }} />;
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      {/* Trigger Bell Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="jnj-bell-button"
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
        style={{
          position: 'relative',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background-color 0.15s ease'
        }}
      >
        <Bell size={20} strokeWidth={1.8} color="#212121" />
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '1px',
              right: '1px',
              backgroundColor: '#eb1700',
              color: '#ffffff',
              fontSize: '10px',
              fontWeight: 700,
              lineHeight: '14px',
              height: '16px',
              minWidth: '16px',
              borderRadius: '8px',
              padding: '0 4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid #ffffff',
              boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Flyout */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 10px)',
            width: '380px',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.16)',
            border: '1px solid #d8d8d8',
            zIndex: 1100,
            overflow: 'hidden',
            fontFamily: '"jj-circular", Arial, Helvetica, sans-serif'
          }}
        >
          {/* Header Bar */}
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid #e5e5e5',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: '#ffffff'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#212121' }}>Notifications</span>
              {unreadCount > 0 && (
                <span
                  style={{
                    backgroundColor: '#eef2ff',
                    color: '#000099',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '12px'
                  }}
                >
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '11px',
                  color: '#000099',
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: 0
                }}
              >
                <Check size={12} strokeWidth={2.5} />
                Mark all as read
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div
            style={{
              display: 'flex',
              borderBottom: '1px solid #e5e5e5',
              backgroundColor: '#fbfbfb',
              padding: '0 8px'
            }}
          >
            <button
              onClick={() => setActiveTab('all')}
              style={{
                padding: '8px 12px',
                border: 'none',
                background: 'none',
                fontSize: '12px',
                fontWeight: activeTab === 'all' ? 700 : 500,
                color: activeTab === 'all' ? '#000099' : '#63666a',
                borderBottom: activeTab === 'all' ? '2px solid #000099' : '2px solid transparent',
                cursor: 'pointer'
              }}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => setActiveTab('unread')}
              style={{
                padding: '8px 12px',
                border: 'none',
                background: 'none',
                fontSize: '12px',
                fontWeight: activeTab === 'unread' ? 700 : 500,
                color: activeTab === 'unread' ? '#000099' : '#63666a',
                borderBottom: activeTab === 'unread' ? '2px solid #000099' : '2px solid transparent',
                cursor: 'pointer'
              }}
            >
              Unread ({unreadCount})
            </button>
            <button
              onClick={() => setActiveTab('mentions')}
              style={{
                padding: '8px 12px',
                border: 'none',
                background: 'none',
                fontSize: '12px',
                fontWeight: activeTab === 'mentions' ? 700 : 500,
                color: activeTab === 'mentions' ? '#000099' : '#63666a',
                borderBottom: activeTab === 'mentions' ? '2px solid #000099' : '2px solid transparent',
                cursor: 'pointer'
              }}
            >
              Mentions {mentionsCount > 0 ? `(${mentionsCount})` : ''}
            </button>
          </div>

          {/* Notifications List */}
          <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
            {filteredNotifications.length === 0 ? (
              <div
                style={{
                  padding: '36px 16px',
                  textAlign: 'center',
                  color: '#888b8d',
                  fontSize: '12px'
                }}
              >
                <Bell size={28} strokeWidth={1.5} color="#c0c0c0" style={{ margin: '0 auto 8px' }} />
                <div>No notifications in this view</div>
              </div>
            ) : (
              filteredNotifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid #f0f0f0',
                    display: 'flex',
                    gap: '12px',
                    alignItems: 'flex-start',
                    backgroundColor: n.isRead ? '#ffffff' : '#f8faff',
                    borderLeft: n.isRead ? '3px solid transparent' : '3px solid #000099',
                    cursor: 'pointer',
                    transition: 'background-color 0.15s ease'
                  }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#f4f4f4')}
                  onMouseLeave={e =>
                    (e.currentTarget.style.backgroundColor = n.isRead ? '#ffffff' : '#f8faff')
                  }
                >
                  {/* Category / Severity Icon */}
                  {renderCategoryIcon(n.type, n.severity)}

                  {/* Body Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#212121',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          maxWidth: '240px'
                        }}
                      >
                        {n.title}
                      </span>
                      <span style={{ fontSize: '10px', color: '#888b8d', whiteSpace: 'nowrap', marginLeft: '6px' }}>
                        {n.timeAgo || 'Just now'}
                      </span>
                    </div>

                    <div style={{ fontSize: '11.5px', color: '#424242', marginTop: '3px', lineHeight: 1.4 }}>
                      {n.message}
                    </div>

                    {/* Workflow Remarks Quote Box */}
                    {n.workflowRemarks && (
                      <div
                        style={{
                          marginTop: '6px',
                          padding: '6px 8px',
                          backgroundColor: '#f5f6f8',
                          borderRadius: '4px',
                          borderLeft: '2px solid #000099',
                          fontSize: '11px',
                          color: '#333333',
                          fontStyle: 'italic',
                          lineHeight: 1.35
                        }}
                      >
                        ❝ {n.workflowRemarks} ❞
                      </div>
                    )}

                    {/* Footer Info: Sender & Reference Tags */}
                    <div
                      style={{
                        marginTop: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '10.5px',
                        color: '#63666a'
                      }}
                    >
                      {n.senderName ? (
                        <span>From: <strong>{n.senderName}</strong></span>
                      ) : (
                        <span />
                      )}

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          color: '#000099',
                          fontWeight: 600
                        }}
                      >
                        Open <ExternalLink size={10} />
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
