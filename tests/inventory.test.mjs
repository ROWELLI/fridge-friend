import assert from 'node:assert/strict';
import test from 'node:test';
import {
  daysUntil,
  decodeInventory,
  encodeInventory,
  parseDateKey,
  toDateKey,
  upsertItem,
  validateDraft,
} from '../src/inventory.ts';

const item = {
  id: 'milk-1',
  name: '우유',
  iconId: 'milk',
  purchaseDate: '2026-12-02',
  expiryDate: '2026-12-09',
  deadlineType: 'useBy',
};

test('registration requires a name and real dates in chronological order', () => {
  assert.equal(validateDraft(item), null);
  assert.ok(validateDraft({ ...item, name: '  ' }));
  assert.ok(validateDraft({ ...item, expiryDate: '' }));
  assert.ok(validateDraft({ ...item, purchaseDate: '2026-02-30' }));
  assert.ok(validateDraft({ ...item, expiryDate: '2026-12-01' }));
  assert.equal(validateDraft({ ...item, expiryDate: item.purchaseDate }), null);
});

test('date keys preserve local calendar dates and reject impossible leap dates', () => {
  assert.equal(toDateKey(new Date(2026, 11, 2, 0, 15)), '2026-12-02');
  assert.equal(toDateKey(parseDateKey('2028-02-29')), '2028-02-29');
  assert.equal(parseDateKey('2026-02-29'), null);
  assert.equal(parseDateKey('2026-13-01'), null);
  assert.equal(parseDateKey('2026-2-01'), null);
});

test('remaining days use calendar days, including daylight-saving boundaries', () => {
  assert.equal(daysUntil('2026-12-09', '2026-12-02'), 7);
  assert.equal(daysUntil('2026-12-02', '2026-12-02'), 0);
  assert.equal(daysUntil('2026-12-01', '2026-12-02'), -1);
  assert.equal(daysUntil('2026-03-09', '2026-03-07'), 2);
  assert.equal(daysUntil('2026-11-02', '2026-10-31'), 2);
  assert.throws(() => daysUntil('invalid', '2026-12-02'));
});

test('editing dates replaces the saved item without creating a duplicate', () => {
  const other = { ...item, id: 'egg-1', name: '달걀', iconId: 'egg' };
  const original = [item, other];
  const updated = { ...item, purchaseDate: '2026-12-03', expiryDate: '2026-12-12', deadlineType: 'bestBefore' };
  const result = upsertItem(original, updated);
  assert.equal(result.length, 2);
  assert.deepEqual(result, [updated, other]);
  assert.equal(original[0].expiryDate, '2026-12-09');
  assert.deepEqual(decodeInventory(encodeInventory(result)), result);
});

test('storage restores icons, deadline types and dates; a missing key is an empty inventory', () => {
  const items = upsertItem([], item);
  assert.deepEqual(decodeInventory(encodeInventory(items)), items);
  assert.deepEqual(decodeInventory(null), []);
});

test('corrupted or unsupported storage is rejected rather than overwritten as empty', () => {
  assert.throws(() => decodeInventory('not json'));
  assert.throws(() => decodeInventory('{"version":2,"items":[]}'));
  for (const invalid of [
    { ...item, iconId: 'unknown' },
    { ...item, expiryDate: '2026-02-30' },
    { ...item, expiryDate: '2026-12-01' },
    { ...item, deadlineType: 'unknown' },
    { ...item, name: 123 },
  ]) {
    assert.throws(() => decodeInventory(JSON.stringify({ version: 1, items: [invalid] })));
  }
  assert.throws(() => decodeInventory(encodeInventory([item, item])));
});
