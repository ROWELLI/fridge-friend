import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { parseDateKey, toDateKey } from './inventory';
import { colors } from './theme';

type Props = {
  title: string;
  value: string;
  onConfirm: (value: string) => void;
  onClose: () => void;
};

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

export function DatePicker({ title, value, onConfirm, onClose }: Props) {
  const initial = parseDateKey(value) ?? new Date();
  const [month, setMonth] = useState(new Date(initial.getFullYear(), initial.getMonth(), 1, 12));
  const [selected, setSelected] = useState(toDateKey(initial));
  const firstWeekday = month.getDay();
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((firstWeekday + dayCount) / 7) * 7 }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day > 0 && day <= dayCount ? day : null;
  });
  const today = toDateKey(new Date());

  function moveMonth(offset: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1, 12));
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="날짜 선택 닫기" accessibilityRole="button" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.eyebrow}>날짜를 콕 골라 주세요</Text>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.monthRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 달"
              disabled={month.getFullYear() === 1900 && month.getMonth() === 0}
              onPress={() => moveMonth(-1)}
              style={styles.arrow}
            ><Text style={styles.arrowText}>‹</Text></Pressable>
            <Text style={styles.month}>{month.getFullYear()}년 {month.getMonth() + 1}월</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="다음 달"
              disabled={month.getFullYear() === 9999 && month.getMonth() === 11}
              onPress={() => moveMonth(1)}
              style={styles.arrow}
            ><Text style={styles.arrowText}>›</Text></Pressable>
          </View>
          <View style={styles.grid}>
            {weekdays.map((day) => <Text key={day} style={styles.weekday}>{day}</Text>)}
            {cells.map((day, index) => {
              if (day === null) return <View key={`empty-${index}`} style={styles.cell} />;
              const key = toDateKey(new Date(month.getFullYear(), month.getMonth(), day, 12));
              const isSelected = key === selected;
              return (
                <View key={key} style={styles.cell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${month.getFullYear()}년 ${month.getMonth() + 1}월 ${day}일`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelected(key)}
                    style={[styles.day, key === today && styles.today, isSelected && styles.selected]}
                  ><Text style={[styles.dayText, isSelected && styles.selectedText]}>{day}</Text></Pressable>
                </View>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const date = new Date();
              setSelected(toDateKey(date));
              setMonth(new Date(date.getFullYear(), date.getMonth(), 1, 12));
            }}
            style={styles.todayButton}
          ><Text style={styles.todayText}>오늘로 선택</Text></Pressable>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancel}>
              <Text style={styles.actionText}>취소</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onConfirm(selected)} style={styles.confirm}>
              <Text style={styles.actionText}>이 날짜로 선택</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(19,45,62,0.35)' },
  sheet: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 32, backgroundColor: colors.paper, padding: 22 },
  eyebrow: { color: colors.muted, fontSize: 12, textAlign: 'center', marginBottom: 7 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 20 },
  month: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.cream },
  arrowText: { fontSize: 29, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.285714%', color: colors.muted, textAlign: 'center', fontSize: 12, paddingBottom: 10 },
  cell: { width: '14.285714%', alignItems: 'center', justifyContent: 'center', height: 44 },
  day: { width: '100%', maxWidth: 42, height: 42, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, color: colors.ink },
  today: { borderWidth: 1, borderColor: colors.blue },
  selected: { backgroundColor: colors.sky, borderWidth: 0 },
  selectedText: { fontWeight: '800' },
  todayButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  todayText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  cancel: { flex: 1, minHeight: 50, borderRadius: 18, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  confirm: { flex: 2, minHeight: 50, borderRadius: 18, backgroundColor: colors.peach, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.buttonInk, fontSize: 14, fontWeight: '700' },
});
