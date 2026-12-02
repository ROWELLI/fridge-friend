import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { parseDateKey, type FoodItem } from './inventory';

export const REMINDERS_ENABLED_KEY = 'fridge-friends.expiry-reminders.enabled.v1';

const SCHEDULED_IDS_KEY = 'fridge-friends.expiry-reminders.scheduled.v1';
const CHANNEL_ID = 'expiry-reminders';
let pendingSync: Promise<unknown> = Promise.resolve();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: '식품 기한 알림',
      importance: AndroidImportance.DEFAULT,
      sound: 'default',
      vibrationPattern: [0, 250, 150, 250],
    });
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function sendTestReminder(): Promise<void> {
  const granted = await requestReminderPermission();
  if (!granted) throw new Error('휴대폰 설정에서 냉장고 친구의 알림을 허용해 주세요.');
  await Notifications.scheduleNotificationAsync({
    content: {
      title: '냉장고 친구 테스트 알림',
      body: '기한 알림이 정상적으로 표시돼요.',
      sound: 'default',
      data: { kind: 'expiry-reminder-test' },
    },
    trigger: null,
  });
}

export function syncExpiryReminders(items: FoodItem[]): Promise<number> {
  const task = pendingSync.then(() => replaceScheduledReminders(items));
  pendingSync = task.catch(() => undefined);
  return task;
}

export function clearExpiryReminders(): Promise<void> {
  const task = pendingSync.then(async () => {
    await cancelManagedReminders();
  });
  pendingSync = task.catch(() => undefined);
  return task;
}

async function replaceScheduledReminders(items: FoodItem[]): Promise<number> {
  await cancelManagedReminders();
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 0;

  const reminders = new Map<string, { date: Date; daysAhead: number; names: string[] }>();
  for (const item of items) {
    const expiry = parseDateKey(item.expiryDate);
    if (!expiry) continue;

    for (const daysAhead of [3, 0]) {
      const date = new Date(expiry);
      date.setDate(date.getDate() - daysAhead);
      date.setHours(9, 0, 0, 0);
      if (date.getTime() <= Date.now()) continue;

      const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}:${daysAhead}`;
      const reminder = reminders.get(key) ?? { date, daysAhead, names: [] };
      reminder.names.push(item.name);
      reminders.set(key, reminder);
    }
  }

  const ordered = [...reminders.values()].sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 60);
  const identifiers: string[] = [];
  try {
    for (const reminder of ordered) {
      const names = reminder.names.slice(0, 5).join(', ');
      const extra = reminder.names.length > 5 ? ` 외 ${reminder.names.length - 5}개` : '';
      const timing = reminder.daysAhead === 0 ? '오늘' : `${reminder.daysAhead}일 전`;
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: `냉장고 기한 알림 · ${timing}`,
          body: `기한을 확인해 주세요: ${names}${extra}`,
          sound: 'default',
          data: { kind: 'expiry-reminder' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminder.date,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
      identifiers.push(identifier);
    }
    await AsyncStorage.setItem(SCHEDULED_IDS_KEY, JSON.stringify(identifiers));
    return identifiers.length;
  } catch (error) {
    await Promise.all(identifiers.map((identifier) => Notifications.cancelScheduledNotificationAsync(identifier)));
    throw error;
  }
}

async function cancelManagedReminders(): Promise<void> {
  const raw = await AsyncStorage.getItem(SCHEDULED_IDS_KEY);
  if (!raw) return;

  let identifiers: unknown;
  try {
    identifiers = JSON.parse(raw);
  } catch {
    identifiers = [];
  }
  if (Array.isArray(identifiers)) {
    await Promise.all(identifiers.filter((id): id is string => typeof id === 'string')
      .map((identifier) => Notifications.cancelScheduledNotificationAsync(identifier)));
  }
  await AsyncStorage.removeItem(SCHEDULED_IDS_KEY);
}
