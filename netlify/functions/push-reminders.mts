import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import webpush from 'web-push';

type ReminderItem = { id: string; name: string; expiryDate: string };
type PushSubscriptionData = { endpoint: string; keys: { p256dh: string; auth: string } };
type ClientReminderRecord = {
  subscription: PushSubscriptionData;
  items: ReminderItem[];
  timeZone: string;
  sentKeys: string[];
  updatedAt: string;
};

function localParts(date: Date, timeZone: string): { dateKey: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    dateKey: `${values.year}-${values.month}-${values.day}`,
    hour: Number(values.hour),
  };
}

function daysBetween(from: string, to: string): number {
  const parse = (value: string) => {
    const [year, month, day] = value.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((parse(to) - parse(from)) / 86_400_000);
}

export default async function handler(): Promise<Response> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    console.error('Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT in Netlify environment variables.');
    return new Response('Push is not configured.', { status: 503 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const store = getStore('fridge-friends-push');
  const now = new Date();
  let sent = 0;
  let removed = 0;

  for await (const page of store.list({ paginate: true })) {
    for (const blob of page.blobs) {
      const record = await store.get(blob.key, { type: 'json' }) as ClientReminderRecord | null;
      if (!record?.subscription || !Array.isArray(record.items)) continue;
      let deletedThisClient = false;

      let local;
      try {
        local = localParts(now, record.timeZone);
      } catch {
        continue;
      }
      if (local.hour < 9) continue;

      const sentKeys = new Set(record.sentKeys ?? []);
      for (const daysAhead of [3, 0]) {
        const due = record.items.filter((item) => daysBetween(local.dateKey, item.expiryDate) === daysAhead
          && !sentKeys.has(`${item.id}:${item.expiryDate}:${daysAhead}`));
        if (due.length === 0) continue;

        const names = due.slice(0, 5).map((item) => item.name).join(', ');
        const extra = due.length > 5 ? ` 외 ${due.length - 5}개` : '';
        const timing = daysAhead === 0 ? '오늘' : '3일 전';
        try {
          await webpush.sendNotification(record.subscription, JSON.stringify({
            title: `냉장고 기한 알림 · ${timing}`,
            body: `기한을 확인해 주세요: ${names}${extra}`,
            tag: `expiry-${local.dateKey}-${daysAhead}`,
          }));
          due.forEach((item) => sentKeys.add(`${item.id}:${item.expiryDate}:${daysAhead}`));
          sent += 1;
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await store.delete(blob.key);
            removed += 1;
            deletedThisClient = true;
            break;
          }
          console.error(`Could not send reminder for ${blob.key}`, error);
        }
      }

      if (sentKeys.size > 0 && !deletedThisClient) {
        record.sentKeys = [...sentKeys].slice(-1000);
        await store.setJSON(blob.key, record);
      }
    }
  }

  return Response.json({ ok: true, sent, removed });
}

export const config: Config = { schedule: '@hourly' };
