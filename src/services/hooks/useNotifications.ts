/**
 * React Hook for Real-time Notification Management
 * Johnson & Johnson Internal Audit Reporting (IAR)
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useUserSession } from '../../context/UserSessionContext';
import { NotificationService } from '../notificationService';
import type { IARNotification } from '../../types/notification';

export interface UseNotificationsResult {
  notifications: IARNotification[];
  unreadCount: number;
  loading: boolean;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useNotifications(pollIntervalMs: number = 30000): UseNotificationsResult {
  const { currentUser } = useUserSession();
  const [notifications, setNotifications] = useState<IARNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const isMounted = useRef<boolean>(true);

  const userEmail = (currentUser?.email || '').trim();

  const loadNotifications = useCallback(async () => {
    if (!userEmail) {
      if (isMounted.current) {
        setNotifications([]);
        setLoading(false);
      }
      return;
    }
    try {
      const data = await NotificationService.fetchUserNotifications(userEmail);
      if (isMounted.current) {
        setNotifications(data);
        setLoading(false);
      }
    } catch (err) {
      console.warn('[useNotifications] Error loading notifications:', err);
      if (isMounted.current) {
        setLoading(false);
      }
    }
  }, [userEmail]);

  useEffect(() => {
    isMounted.current = true;
    loadNotifications();

    const handleUpdated = () => {
      loadNotifications();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('iar:notifications-updated', handleUpdated);
    }

    const interval = setInterval(() => {
      loadNotifications();
    }, pollIntervalMs);

    return () => {
      isMounted.current = false;
      clearInterval(interval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('iar:notifications-updated', handleUpdated);
      }
    };
  }, [loadNotifications, pollIntervalMs]);

  const markAsRead = useCallback(async (id: string) => {
    // Optimistic UI update
    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
    );
    await NotificationService.markAsRead(id);
  }, []);

  const markAllAsRead = useCallback(async () => {
    // Optimistic UI update
    setNotifications(prev =>
      prev.map(n => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
    );
    await NotificationService.markAllAsRead(userEmail);
  }, [userEmail]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  return {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    refresh: loadNotifications
  };
}
