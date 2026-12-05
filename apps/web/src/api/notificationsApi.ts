import { request } from './reviewApi';

export type NotificationType = 'review_done' | 'review_failed' | 'review_critical' | 'invited' | 'role_changed' | 'member_joined';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  organizationId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface EmailSettings {
  emailCritical: boolean;
  emailFailed: boolean;
  emailDone: boolean;
  emailMemberJoined: boolean;
  emailRoleChanged: boolean;
}

export const notificationsApi = {
  list: (limit = 20) => request<{ success: true; items: AppNotification[]; unread: number }>(`/notifications?limit=${limit}`),
  markRead: (ids?: string[]) =>
    request<{ success: true; unread: number }>('/notifications/read', { method: 'POST', body: JSON.stringify(ids ? { ids } : {}) }),
  getEmailSettings: () => request<{ success: true; settings: EmailSettings }>('/settings/notifications'),
  saveEmailSettings: (settings: EmailSettings) =>
    request<{ success: true; settings: EmailSettings }>('/settings/notifications', { method: 'PUT', body: JSON.stringify(settings) }),
};
