import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { decodeInventory, type FoodItem } from '../../src/inventory';

type SharedFridgeRecord = { items: FoodItem[]; createdAt: string; updatedAt: string };

const tokenPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const store = getStore('fridge-friends-shared');

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > 200_000) return null;
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? body as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function readItems(value: unknown): FoodItem[] | null {
  if (!Array.isArray(value) || value.length > 250) return null;
  try {
    return decodeInventory(JSON.stringify({ version: 1, items: value }));
  } catch {
    return null;
  }
}

export default async function handler(request: Request): Promise<Response> {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'Origin not allowed.' }, 403);

  if (request.method === 'GET') {
    const token = new URL(request.url).searchParams.get('token') ?? '';
    if (!tokenPattern.test(token)) return json({ error: 'Invalid invitation link.' }, 400);
    const record = await store.get(token, { type: 'json' }) as SharedFridgeRecord | null;
    if (!record) return json({ error: 'Shared fridge not found.' }, 404);
    return json({ token, items: record.items, updatedAt: record.updatedAt });
  }

  const body = await readBody(request);
  if (!body) return json({ error: 'Invalid request body.' }, 400);

  if (request.method === 'POST') {
    const items = readItems(body.items);
    if (!items) return json({ error: 'Inventory is invalid or too large.' }, 400);
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: SharedFridgeRecord = { items, createdAt: now, updatedAt: now };
    await store.setJSON(token, record, { onlyIfNew: true });
    return json({ token, items, updatedAt: now }, 201);
  }

  const token = typeof body.token === 'string' ? body.token : '';
  if (!tokenPattern.test(token)) return json({ error: 'Invalid invitation link.' }, 400);
  const existing = await store.get(token, { type: 'json' }) as SharedFridgeRecord | null;
  if (!existing) return json({ error: 'Shared fridge not found.' }, 404);

  if (request.method === 'DELETE') {
    await store.delete(token);
    return json({ ok: true });
  }

  const items = readItems(body.items);
  if (!items) return json({ error: 'Inventory is invalid or too large.' }, 400);
  const updatedAt = new Date().toISOString();
  await store.setJSON(token, { ...existing, items, updatedAt });
  return json({ token, items, updatedAt });
}

export const config: Config = { path: '/api/shared-fridge' };
