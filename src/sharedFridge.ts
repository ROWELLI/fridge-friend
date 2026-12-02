import { Platform } from 'react-native';
import type { FoodItem } from './inventory';

export const SHARED_FRIDGE_TOKEN_KEY = 'fridge-friends.shared-fridge.token.v1';
export const SHARED_FRIDGE_OWNER_KEY = 'fridge-friends.shared-fridge.owner.v1';
export const SHARED_FRIDGE_LOCAL_BACKUP_KEY = 'fridge-friends.shared-fridge.local-backup.v1';

type SharedFridgeResponse = { token: string; items: FoodItem[] };

function getSiteUrl(): string {
  if (Platform.OS === 'web') return window.location.origin;
  const siteUrl = process.env.EXPO_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (!siteUrl) throw new Error('공유 링크를 만들려면 웹 앱 주소를 설정해야 해요. 웹 버전에서 다시 시도해 주세요.');
  return siteUrl;
}

async function requestSharedFridge(method: 'GET' | 'POST' | 'PUT' | 'DELETE', token?: string, items?: FoodItem[]) {
  const url = new URL('/api/shared-fridge', getSiteUrl());
  if (method === 'GET' && token) url.searchParams.set('token', token);
  const response = await fetch(url, {
    method,
    headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify({ token, items }),
    cache: 'no-store',
  });
  if (!response.ok) {
    if (response.status === 404 && method === 'POST') {
      throw new Error('공유 서버를 찾을 수 없어요. Netlify에 저장소를 연결해 함수와 함께 배포했는지 확인해 주세요.');
    }
    if (response.status === 404) throw new Error('공유 냉장고를 찾을 수 없어요. 초대 링크를 확인해 주세요.');
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error ?? '공유 목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  return response.json() as Promise<SharedFridgeResponse>;
}

export async function createSharedFridge(items: FoodItem[]): Promise<SharedFridgeResponse> {
  return requestSharedFridge('POST', undefined, items);
}

export async function getSharedFridge(token: string): Promise<SharedFridgeResponse> {
  return requestSharedFridge('GET', token);
}

export async function updateSharedFridge(token: string, items: FoodItem[]): Promise<void> {
  await requestSharedFridge('PUT', token, items);
}

export async function revokeSharedFridge(token: string): Promise<void> {
  await requestSharedFridge('DELETE', token);
}

export function getSharedFridgeInviteUrl(token: string): string {
  const url = new URL('/', getSiteUrl());
  url.searchParams.set('share', token);
  return url.toString();
}

export function getInviteTokenFromUrl(): string | null {
  if (Platform.OS !== 'web') return null;
  return new URL(window.location.href).searchParams.get('share');
}

export function removeInviteTokenFromUrl(): void {
  if (Platform.OS !== 'web') return;
  const url = new URL(window.location.href);
  url.searchParams.delete('share');
  window.history.replaceState(window.history.state, '', url);
}
