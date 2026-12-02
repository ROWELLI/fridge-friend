import type { Config } from '@netlify/functions';

export default async function handler(): Promise<Response> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) {
    return Response.json({ error: 'Push notifications are not configured.' }, { status: 503 });
  }
  return Response.json({ publicKey }, { headers: { 'Cache-Control': 'no-store' } });
}

export const config: Config = { path: '/api/push/config' };
