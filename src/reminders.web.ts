import type { FoodItem } from './inventory';

export const REMINDERS_ENABLED_KEY = 'fridge-friends.expiry-reminders.enabled.v1';

export async function requestReminderPermission(): Promise<boolean> {
  return false;
}

export async function syncExpiryReminders(_items: FoodItem[]): Promise<number> {
  return 0;
}

export async function clearExpiryReminders(): Promise<void> {
  // Scheduled background notifications require the native iOS or Android app.
}
