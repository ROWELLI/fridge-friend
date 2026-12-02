export const FOOD_ICONS = [
  { id: 'milk', emoji: '🥛', label: '유제품' },
  { id: 'egg', emoji: '🥚', label: '달걀' },
  { id: 'carrot', emoji: '🥕', label: '채소' },
  { id: 'sauce', emoji: '🫙', label: '소스' },
  { id: 'apple', emoji: '🍎', label: '과일' },
  { id: 'meat', emoji: '🥩', label: '고기' },
  { id: 'fish', emoji: '🐟', label: '생선' },
  { id: 'bread', emoji: '🍞', label: '빵' },
  { id: 'cheese', emoji: '🧀', label: '치즈' },
  { id: 'rice', emoji: '🍚', label: '밥' },
  { id: 'frozen', emoji: '🧊', label: '냉동식품' },
  { id: 'meal', emoji: '🍱', label: '반찬' },
] as const;

export type FoodIconId = (typeof FOOD_ICONS)[number]['id'];
export type DeadlineType = 'useBy' | 'bestBefore';

export type FoodDraft = {
  name: string;
  iconId: FoodIconId;
  purchaseDate: string;
  expiryDate: string;
  deadlineType: DeadlineType;
};

export type FoodItem = FoodDraft & { id: string };

export const STORAGE_KEY = 'fridge-friends.inventory.v1';

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDateKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 9999) return null;
  const date = new Date(year, month - 1, day, 12);
  return toDateKey(date) === value ? date : null;
}

export function createDraft(): FoodDraft {
  return {
    name: '',
    iconId: 'milk',
    purchaseDate: toDateKey(new Date()),
    expiryDate: '',
    deadlineType: 'useBy',
  };
}

export function validateDraft(draft: FoodDraft): string | null {
  if (!draft.name.trim()) return '물품 이름을 입력해 주세요.';
  if (draft.name.trim().length > 40) return '물품 이름은 40자 이내로 입력해 주세요.';
  if (!FOOD_ICONS.some((icon) => icon.id === draft.iconId)) return '음식 아이콘을 선택해 주세요.';
  if (!parseDateKey(draft.purchaseDate)) return '구입 날짜를 선택해 주세요.';
  if (!parseDateKey(draft.expiryDate)) return '소비기한 또는 유통기한을 선택해 주세요.';
  if (draft.expiryDate < draft.purchaseDate) return '기한은 구입 날짜와 같거나 그 이후여야 해요.';
  if (draft.deadlineType !== 'useBy' && draft.deadlineType !== 'bestBefore') return '기한 종류를 선택해 주세요.';
  return null;
}

export function formatDate(value: string): string {
  return value.replaceAll('-', '.');
}

export function daysUntil(expiryDate: string, today = toDateKey(new Date())): number {
  const expiry = parseDateKey(expiryDate);
  const current = parseDateKey(today);
  if (!expiry || !current) throw new Error('기한을 계산할 날짜가 올바르지 않습니다.');
  const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (dayNumber(expiry) - dayNumber(current)) / 86_400_000;
}

export function upsertItem(items: FoodItem[], item: FoodItem): FoodItem[] {
  if (items.some((existing) => existing.id === item.id)) {
    return items.map((existing) => existing.id === item.id ? item : existing);
  }
  return [item, ...items];
}

export function encodeInventory(items: FoodItem[]): string {
  return JSON.stringify({ version: 1, items });
}

export function decodeInventory(raw: string | null): FoodItem[] {
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.items)) {
    throw new Error('저장된 재고 형식을 확인할 수 없습니다.');
  }
  const ids = new Set<string>();
  const items: FoodItem[] = [];
  for (const value of data.items) {
    const iconId = isRecord(value) && value.iconId === 'broccoli' ? 'sauce'
      : isRecord(value) && value.iconId === 'strawberry' ? 'frozen'
        : isRecord(value) ? value.iconId : undefined;
    if (!isRecord(value)
      || typeof value.id !== 'string' || !value.id
      || typeof value.name !== 'string'
      || !isFoodIcon(iconId)
      || typeof value.purchaseDate !== 'string'
      || typeof value.expiryDate !== 'string'
      || (value.deadlineType !== 'useBy' && value.deadlineType !== 'bestBefore')) {
      throw new Error('저장된 물품 정보가 올바르지 않습니다.');
    }
    const item: FoodItem = {
      id: value.id,
      name: value.name,
      iconId,
      purchaseDate: value.purchaseDate,
      expiryDate: value.expiryDate,
      deadlineType: value.deadlineType,
    };
    if (validateDraft(item) || ids.has(item.id)) {
      throw new Error('저장된 물품의 날짜 또는 식별자가 올바르지 않습니다.');
    }
    ids.add(item.id);
    items.push(item);
  }
  return items;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFoodIcon(value: unknown): value is FoodIconId {
  return FOOD_ICONS.some((icon) => icon.id === value);
}
