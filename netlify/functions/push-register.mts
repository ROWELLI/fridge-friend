import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';

type PushSubscriptionData = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

type ReminderItem = {
  id: string;
  name: string;
  expiryDate: string;
};

type ClientReminderRecord = {
  subscription: PushSubscriptionData;
  items: ReminderItem[];
  timeZone: string;
  sentKeys: string[];
  updatedAt: string;
};

const clientIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const allowedPushHosts = [
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'notify.windows.com',
];

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function validItem(value: unknown): value is ReminderItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 100) return false;
  if (typeof item.name !== 'string' || item.name.trim().length < 1 || item.name.length > 80) return false;
  if (typeof item.expiryDate !== 'string' || !datePattern.test(item.expiryDate)) return false;
  const [year, month, day] = item.expiryDate.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.toISOString().slice(0, 10) === item.expiryDate;
}

function validSubscription(value: unknown): value is PushSubscriptionData {
  if (!value || typeof value !== 'object') return false;
  const subscription = value as Record<string, unknown>;
  if (typeof subscription.endpoint !== 'string' || subscription.endpoint.length > 2048) return false;
  try {
    const endpoint = new URL(subscription.endpoint);
    if (endpoint.protocol !== 'https:') return false;
    if (!allowedPushHosts.some((host) => endpoint.hostname === host || endpoint.hostname.endsWith(`.${host}`))) return false;
  } catch {
    return false;
  }
  if (!subscription.keys || typeof subscription.keys !== 'object') return false;
  const keys = subscription.keys as Record<string, unknown>;
  return typeof keys.p256dh === 'string' && keys.p256dh.length < 512
    && typeof keys.auth === 'string' && keys.auth.length < 512;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST' && request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'Origin not allowed.' }, 403);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 100_000) return json({ error: 'Request is too large.' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Invalid JSON.' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400);

  const payload = body as Record<string, unknown>;
  if (typeof payload.clientId !== 'string' || !clientIdPattern.test(payload.clientId)) {
    return json({ error: 'Invalid client ID.' }, 400);
  }

  if (request.method === 'DELETE') {
    await getStore('fridge-friends-push').delete(payload.clientId);
    return json({ ok: true });
  }

  if (!validSubscription(payload.subscription)) return json({ error: 'Invalid push subscription.' }, 400);
  if (!Array.isArray(payload.items) || payload.items.length > 250 || !payload.items.every(validItem)) {
    return json({ error: 'Invalid inventory.' }, 400);
  }
  if (typeof payload.timeZone !== 'string' || payload.timeZone.length > 100) {
    return json({ error: 'Invalid time zone.' }, 400);
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: payload.timeZone });
  } catch {
    return json({ error: 'Unsupported time zone.' }, 400);
  }

  const store = getStore('fridge-friends-push');
  const previous = await store.get(payload.clientId, { type: 'json' }) as ClientReminderRecord | null;
  const record: ClientReminderRecord = {
    subscription: payload.subscription,
    items: payload.items,
    timeZone: payload.timeZone,
    sentKeys: previous?.sentKeys ?? [],
    updatedAt: new Date().toISOString(),
  };
  await store.setJSON(payload.clientId, record);
  return json({ ok: true });
}

export const config: Config = { path: '/api/push/register' };
