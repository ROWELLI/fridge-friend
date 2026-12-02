import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FoodItem } from './inventory';

const CLIENT_ID_KEY = 'fridge-friends.web-push.client-id.v1';

type PushConfig = { publicKey: string };

function isIOSHomeScreenApp(): boolean {
  const userAgent = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIOS) return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function decodeVapidKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`;
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function getClientId(): Promise<string> {
  const stored = await AsyncStorage.getItem(CLIENT_ID_KEY);
  if (stored) return stored;
  const clientId = crypto.randomUUID();
  await AsyncStorage.setItem(CLIENT_ID_KEY, clientId);
  return clientId;
}

async function saveSubscription(subscription: PushSubscription, items: FoodItem[]): Promise<void> {
  const clientId = await getClientId();
  const saved = await fetch('/api/push/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId,
      subscription: subscription.toJSON(),
      items: items.map(({ id, name, expiryDate }) => ({ id, name, expiryDate })),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    }),
  });
  if (!saved.ok) throw new Error('알림 정보를 서버에 등록하지 못했어요.');
}

export async function enableWebPush(items: FoodItem[]): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('이 브라우저는 푸시 알림을 지원하지 않아요.');
  }
  if (!isIOSHomeScreenApp()) {
    throw new Error('Safari의 공유 메뉴에서 “홈 화면에 추가”를 한 뒤, 홈 화면 아이콘으로 앱을 열어 주세요.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('iPhone 알림 권한을 허용해 주세요.');

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const configResponse = await fetch('/api/push/config', { cache: 'no-store' });
    if (!configResponse.ok) throw new Error('푸시 알림 서버 설정을 불러오지 못했어요.');
    const { publicKey } = await configResponse.json() as PushConfig;
    if (!publicKey) throw new Error('Netlify에 VAPID 공개키가 설정되지 않았어요.');
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(publicKey),
    });
  }
  await saveSubscription(subscription, items);
}

export async function syncWebPush(items: FoodItem[]): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return false;
  await saveSubscription(subscription, items);
  return true;
}

export async function disableWebPush(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  const clientId = await AsyncStorage.getItem(CLIENT_ID_KEY);
  if (clientId) {
    await fetch('/api/push/register', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId }),
    });
    await AsyncStorage.removeItem(CLIENT_ID_KEY);
  }
  await subscription?.unsubscribe();
}
