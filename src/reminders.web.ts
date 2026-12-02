import type { FoodItem } from './inventory';

export const REMINDERS_ENABLED_KEY = 'fridge-friends.expiry-reminders.enabled.v1';

export async function requestReminderPermission(): Promise<boolean> {
  return false;
}

export async function sendTestReminder(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) {
    throw new Error('이 브라우저는 알림을 지원하지 않아요.');
  }
  if (Notification.permission !== 'granted') {
    throw new Error('기한 알림을 켜고 브라우저 알림 권한을 허용해 주세요.');
  }
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification('냉장고 친구 테스트 알림', {
    body: '기한 알림이 정상적으로 표시돼요.',
    icon: '/pwa-icon.png',
    badge: '/pwa-icon.png',
    tag: 'fridge-friends-test',
  });
}

export async function syncExpiryReminders(_items: FoodItem[]): Promise<number> {
  return 0;
}

export async function clearExpiryReminders(): Promise<void> {
  // Scheduled background notifications require the native iOS or Android app.
}
