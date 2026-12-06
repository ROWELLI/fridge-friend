import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Image,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DatePicker } from './src/DatePicker';
import {
  clearExpiryReminders,
  REMINDERS_ENABLED_KEY,
  requestReminderPermission,
  sendTestReminder,
  syncExpiryReminders,
} from './src/reminders';
import { disableWebPush, enableWebPush, syncWebPush } from './src/webPush';
import {
  createSharedFridge,
  getInviteTokenFromUrl,
  getSharedFridge,
  getSharedFridgeInviteUrl,
  removeInviteTokenFromUrl,
  revokeSharedFridge,
  SHARED_FRIDGE_LOCAL_BACKUP_KEY,
  SHARED_FRIDGE_OWNER_KEY,
  SHARED_FRIDGE_TOKEN_KEY,
  updateSharedFridge,
} from './src/sharedFridge';
import {
  createDraft,
  daysUntil,
  decodeInventory,
  encodeInventory,
  FOOD_ICONS,
  formatDate,
  STORAGE_KEY,
  upsertItem,
  validateDraft,
  type FoodDraft,
  type FoodItem,
} from './src/inventory';
import { colors } from './src/theme';

type DateField = 'purchaseDate' | 'expiryDate';
type RecipeIngredient = { name: string; amount: string };
type Recipe = { id: string; name: string; ingredients: RecipeIngredient[] | string; steps: string; servings: string; createdAt: string };
const RECIPES_KEY = 'fridge-friends.recipes.v1';

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <InventoryScreen />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function InventoryScreen() {
  const [activeTab, setActiveTab] = useState<'register' | 'list' | 'recipes' | 'reminders' | 'share'>('register');
  const [draft, setDraft] = useState<FoodDraft>(createDraft);
  const [items, setItems] = useState<FoodItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateField, setDateField] = useState<DateField | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);
  const [testReminderSending, setTestReminderSending] = useState(false);
  const [sharedToken, setSharedToken] = useState<string | null>(null);
  const [sharedOwner, setSharedOwner] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeSection, setRecipeSection] = useState<'write' | 'saved'>('write');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [recipeName, setRecipeName] = useState('');
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([]);
  const [ingredientName, setIngredientName] = useState('');
  const [ingredientAmount, setIngredientAmount] = useState('');
  const [recipeSteps, setRecipeSteps] = useState<string[]>(['']);
  const [recipeServings, setRecipeServings] = useState('2');
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const selectedIcon = FOOD_ICONS.find((icon) => icon.id === draft.iconId)!;
  const deadlineLabel = draft.deadlineType === 'useBy' ? '소비기한' : '유통기한';
  const blocked = !loaded || saving;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoadError(null);
      try {
        const [raw, reminderSetting, savedToken, savedOwner, savedRecipes] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(REMINDERS_ENABLED_KEY),
          AsyncStorage.getItem(SHARED_FRIDGE_TOKEN_KEY),
          AsyncStorage.getItem(SHARED_FRIDGE_OWNER_KEY),
          AsyncStorage.getItem(RECIPES_KEY),
        ]);
        const inviteToken = getInviteTokenFromUrl();
        const token = inviteToken ?? savedToken;
        let savedItems = decodeInventory(raw);
        if (token) {
          const remote = await getSharedFridge(token);
          savedItems = remote.items;
          if (!await AsyncStorage.getItem(SHARED_FRIDGE_LOCAL_BACKUP_KEY)) {
            await AsyncStorage.setItem(SHARED_FRIDGE_LOCAL_BACKUP_KEY, raw ?? encodeInventory([]));
          }
          await AsyncStorage.setItem(SHARED_FRIDGE_TOKEN_KEY, token);
          const isOwner = token === savedToken && savedOwner === 'true';
          await AsyncStorage.setItem(SHARED_FRIDGE_OWNER_KEY, String(isOwner));
          if (inviteToken) removeInviteTokenFromUrl();
          try {
            setInviteLink(getSharedFridgeInviteUrl(token));
          } catch {
            setInviteLink(null);
          }
        }
        if (active) {
          setItems(savedItems);
          try { setRecipes(savedRecipes ? JSON.parse(savedRecipes) as Recipe[] : []); } catch { setRecipes([]); }
          setSharedToken(token);
          setSharedOwner(token === savedToken && savedOwner === 'true');
          if (inviteToken) {
            setActiveTab('list');
            if (token !== savedToken) setShareMessage('초대 링크로 공유 냉장고에 참여했어요.');
          }
          setRemindersEnabled(reminderSetting === 'true');
          setLoaded(true);
        }
      } catch (error) {
        console.error('Failed to load refrigerator inventory', error);
        if (active) {
          const message = getInviteTokenFromUrl() && error instanceof Error
            ? error.message
            : '저장된 재고를 불러오지 못했어요. 기존 데이터를 보호하기 위해 등록을 잠시 멈췄어요.';
          setLoadError(message);
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [loadAttempt]);

  useEffect(() => {
    if (!loaded || !sharedToken) return;
    let active = true;
    let syncing = false;
    const syncSharedItems = async () => {
      if (syncing) return;
      syncing = true;
      try {
        const remote = await getSharedFridge(sharedToken);
        if (active) {
          setItems((current) => JSON.stringify(current) === JSON.stringify(remote.items) ? current : remote.items);
          setShareMessage('공유 목록과 연결되어 있어요. 변경 내용은 자동으로 동기화돼요.');
        }
      } catch (error) {
        if (active) setShareMessage(error instanceof Error ? error.message : '공유 목록에 연결하지 못했어요.');
      } finally {
        syncing = false;
      }
    };
    const interval = setInterval(() => void syncSharedItems(), 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loaded, sharedToken]);

  useEffect(() => {
    if (!loaded) return;
    if (Platform.OS === 'web') {
      if (!remindersEnabled) return;
      void syncWebPush(items)
        .then((subscribed) => {
          if (subscribed) setReminderMessage('알림이 켜져 있어요. 기한 3일 전과 당일 오전 9시에 알려드려요.');
        })
        .catch((error) => {
          console.error('Failed to sync web push reminders', error);
          setReminderMessage('알림 정보를 동기화하지 못했어요. 인터넷 연결을 확인해 주세요.');
        });
      return;
    }
    if (!remindersEnabled) {
      void clearExpiryReminders().catch((error) => {
        console.error('Failed to clear expiry reminders', error);
      });
      return;
    }

    void syncExpiryReminders(items)
      .then((count) => {
        setReminderMessage(`알림 ${count}개를 예약했어요. 기한 3일 전과 당일 오전 9시에 알려드려요.`);
      })
      .catch((error) => {
        console.error('Failed to schedule expiry reminders', error);
        setReminderMessage('알림을 예약하지 못했어요. 휴대폰 설정에서 알림 권한을 확인해 주세요.');
      });
  }, [items, loaded, remindersEnabled]);

  async function toggleExpiryReminders() {
    if (remindersEnabled) {
      setRemindersEnabled(false);
      setReminderMessage('기한 알림을 껐어요.');
      try {
        await AsyncStorage.setItem(REMINDERS_ENABLED_KEY, 'false');
        if (Platform.OS === 'web') await disableWebPush();
        else await clearExpiryReminders();
      } catch (error) {
        console.error('Failed to disable expiry reminders', error);
      }
      return;
    }

    try {
      if (Platform.OS === 'web') {
        await enableWebPush(items);
        await AsyncStorage.setItem(REMINDERS_ENABLED_KEY, 'true');
        setRemindersEnabled(true);
        setReminderMessage('알림을 켰어요. 매일 오전 9시에 기한 알림을 보내드려요.');
        return;
      }
      const granted = await requestReminderPermission();
      if (!granted) {
        setReminderMessage('휴대폰 설정에서 냉장고 친구의 알림을 허용해 주세요.');
        return;
      }
      await AsyncStorage.setItem(REMINDERS_ENABLED_KEY, 'true');
      setRemindersEnabled(true);
      setReminderMessage('알림을 켰어요. 기한 3일 전과 당일 오전 9시에 알려드려요.');
    } catch (error) {
      console.error('Failed to enable expiry reminders', error);
      const message = error instanceof Error ? error.message : '알림을 켜지 못했어요. 다시 시도해 주세요.';
      setReminderMessage(message);
      if (Platform.OS !== 'web') Alert.alert('알림을 켤 수 없어요', message);
    }
  }

  async function sendReminderTest() {
    if (!remindersEnabled || testReminderSending) return;
    setTestReminderSending(true);
    try {
      await sendTestReminder();
      setReminderMessage('테스트 알림을 보냈어요. 기기 알림을 확인해 주세요.');
    } catch (error) {
      console.error('Failed to send test reminder', error);
      setReminderMessage(error instanceof Error ? error.message : '테스트 알림을 보내지 못했어요.');
    } finally {
      setTestReminderSending(false);
    }
  }

  async function createShareInvite() {
    if (shareBusy || sharedToken) return;
    setShareBusy(true);
    setShareMessage(null);
    try {
      const result = await createSharedFridge(items);
      const localItems = await AsyncStorage.getItem(STORAGE_KEY);
      await AsyncStorage.setItem(SHARED_FRIDGE_LOCAL_BACKUP_KEY, localItems ?? encodeInventory([]));
      await AsyncStorage.setItem(SHARED_FRIDGE_TOKEN_KEY, result.token);
      await AsyncStorage.setItem(SHARED_FRIDGE_OWNER_KEY, 'true');
      setSharedToken(result.token);
      setSharedOwner(true);
      setInviteLink(getSharedFridgeInviteUrl(result.token));
      setItems(result.items);
      setShareMessage('초대 링크를 만들었어요. 링크를 받은 사람과 목록을 함께 관리할 수 있어요.');
    } catch (error) {
      console.error('Failed to create a shared fridge', error);
      setShareMessage(error instanceof Error ? error.message : '초대 링크를 만들지 못했어요.');
    } finally {
      setShareBusy(false);
    }
  }

  async function shareInviteLink() {
    if (!inviteLink) return;
    try {
      if (Platform.OS === 'web') {
        if (navigator.share) {
          await navigator.share({ title: '냉장고 친구 초대', text: '우리 냉장고 목록을 같이 관리해요.', url: inviteLink });
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(inviteLink);
          setShareMessage('초대 링크를 복사했어요. 메신저에 붙여넣어 보내 주세요.');
        } else {
          setShareMessage('아래 초대 링크를 길게 눌러 복사해 보내 주세요.');
        }
      } else {
        await Share.share({ message: `우리 냉장고 목록을 같이 관리해요. ${inviteLink}` });
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      console.error('Failed to share fridge invite', error);
      setShareMessage('초대 링크를 공유하지 못했어요. 아래 링크를 직접 복사해 주세요.');
    }
  }

  async function stopSharing() {
    if (!sharedToken || shareBusy) return;
    setShareBusy(true);
    try {
      if (sharedOwner) {
        const previousLocal = await AsyncStorage.getItem(STORAGE_KEY);
        await AsyncStorage.setItem(STORAGE_KEY, encodeInventory(items));
        try {
          await revokeSharedFridge(sharedToken);
        } catch (error) {
          if (previousLocal === null) await AsyncStorage.removeItem(STORAGE_KEY);
          else await AsyncStorage.setItem(STORAGE_KEY, previousLocal);
          throw error;
        }
        setShareMessage('공유를 종료하고 현재 목록을 이 기기에 저장했어요. 초대 링크는 더 이상 열리지 않아요.');
      } else {
        const backup = await AsyncStorage.getItem(SHARED_FRIDGE_LOCAL_BACKUP_KEY);
        if (backup !== null) {
          await AsyncStorage.setItem(STORAGE_KEY, backup);
          setItems(decodeInventory(backup));
        }
        setShareMessage('이 기기에서 공유 목록을 나갔어요. 다른 멤버의 공유는 계속돼요.');
      }
      await AsyncStorage.multiRemove([SHARED_FRIDGE_TOKEN_KEY, SHARED_FRIDGE_OWNER_KEY, SHARED_FRIDGE_LOCAL_BACKUP_KEY]);
      setSharedToken(null);
      setSharedOwner(false);
      setInviteLink(null);
      setActiveTab('list');
    } catch (error) {
      console.error('Failed to stop sharing fridge', error);
      setShareMessage(error instanceof Error ? error.message : '공유를 종료하지 못했어요.');
    } finally {
      setShareBusy(false);
    }
  }

  function confirmStopSharing() {
    const message = sharedOwner
      ? '공유를 종료하면 초대 링크가 폐기되고 다른 멤버도 목록을 볼 수 없어요.'
      : '이 기기에서 나가도 다른 멤버의 공유 목록은 계속 유지돼요.';
    if (Platform.OS === 'web') {
      if (window.confirm(message)) void stopSharing();
      return;
    }
    Alert.alert(sharedOwner ? '공유 링크를 폐기할까요?' : '공유 목록에서 나갈까요?', message, [
      { text: '취소', style: 'cancel' },
      { text: sharedOwner ? '링크 폐기' : '나가기', style: 'destructive', onPress: () => void stopSharing() },
    ]);
  }

  function updateDraft<K extends keyof FoodDraft>(field: K, value: FoodDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFormError(null);
    setNotice(null);
  }

  function resetForm() {
    setDraft(createDraft());
    setEditingId(null);
    setFormError(null);
    setNotice(null);
    setDateField(null);
  }

  function editItem(item: FoodItem) {
    if (savingRef.current) return;
    setActiveTab('register');
    setDraft({
      name: item.name,
      iconId: item.iconId,
      purchaseDate: item.purchaseDate,
      expiryDate: item.expiryDate,
      deadlineType: item.deadlineType,
    });
    setEditingId(item.id);
    setFormError(null);
    setNotice(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function saveItem() {
    if (savingRef.current || !loaded) return;
    const validationError = validateDraft(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    Keyboard.dismiss();
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    setNotice(null);
    const item: FoodItem = {
      ...draft,
      name: draft.name.trim(),
      id: editingId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    };
    const nextItems = upsertItem(items, item);
    try {
      if (sharedToken) await updateSharedFridge(sharedToken, nextItems);
      else await AsyncStorage.setItem(STORAGE_KEY, encodeInventory(nextItems));
      setItems(nextItems);
      resetForm();
      setNotice(editingId ? '수정한 내용을 저장했어요.' : `${item.name}, 냉장고에 쏙 넣었어요!`);
    } catch (error) {
      console.error('Failed to save refrigerator inventory', error);
      setFormError('저장하지 못했어요. 입력한 내용은 그대로 있으니 다시 시도해 주세요.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function deleteItem(item: FoodItem) {
    const remove = async () => {
      if (!loaded || savingRef.current) return;
      const nextItems = items.filter((entry) => entry.id !== item.id);
      savingRef.current = true;
      setSaving(true);
      try {
        if (sharedToken) await updateSharedFridge(sharedToken, nextItems);
        else await AsyncStorage.setItem(STORAGE_KEY, encodeInventory(nextItems));
        setItems(nextItems);
        if (editingId === item.id) resetForm();
      } catch (error) {
        console.error('Failed to delete refrigerator item', error);
        Alert.alert('삭제하지 못했어요', '잠시 후 다시 시도해 주세요.');
      } finally { savingRef.current = false; setSaving(false); }
    };
    const message = `${item.name}을(를) 목록에서 삭제할까요?`;
    if (Platform.OS === 'web') { if (window.confirm(message)) await remove(); return; }
    Alert.alert('목록에서 삭제', message, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  async function saveRecipe() {
    const name = recipeName.trim();
    const steps = recipeSteps.map((step) => step.trim()).filter(Boolean);
    const hasUnaddedIngredient = Boolean(ingredientName.trim()) !== Boolean(ingredientAmount.trim()) || Boolean(ingredientName.trim() && ingredientAmount.trim());
    if (!name || recipeIngredients.length === 0 || hasUnaddedIngredient || steps.length === 0) {
      setRecipeError('레시피 이름과 재료명·분량, 조리 순서를 모두 입력해 주세요.');
      return;
    }
    const recipe: Recipe = { id: editingRecipeId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, ingredients: recipeIngredients, steps: steps.join('\n'), servings: recipeServings.trim() || '2', createdAt: editingRecipeId ? recipes.find((entry) => entry.id === editingRecipeId)?.createdAt ?? new Date().toISOString() : new Date().toISOString() };
    const next = editingRecipeId ? recipes.map((entry) => entry.id === editingRecipeId ? recipe : entry) : [recipe, ...recipes];
    try {
      await AsyncStorage.setItem(RECIPES_KEY, JSON.stringify(next));
      setRecipes(next); setRecipeName(''); setRecipeIngredients([]); setIngredientName(''); setIngredientAmount(''); setRecipeSteps(['']); setRecipeServings('2'); setRecipeError(null); setEditingRecipeId(null); setRecipeSection('saved'); setSelectedRecipeId(recipe.id);
    } catch (error) { console.error('Failed to save recipe', error); setRecipeError('저장하지 못했어요. 다시 시도해 주세요.'); }
  }

  async function deleteRecipe(recipe: Recipe) {
    const next = recipes.filter((entry) => entry.id !== recipe.id);
    try { await AsyncStorage.setItem(RECIPES_KEY, JSON.stringify(next)); setRecipes(next); if (selectedRecipeId === recipe.id) setSelectedRecipeId(null); }
    catch (error) { console.error('Failed to delete recipe', error); Alert.alert('삭제하지 못했어요', '다시 시도해 주세요.'); }
  }

  function editRecipe(recipe: Recipe) {
    const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [{ name: recipe.ingredients, amount: '기록' }];
    setRecipeName(recipe.name);
    setRecipeIngredients(ingredients);
    setIngredientName('');
    setIngredientAmount('');
    setRecipeSteps(recipe.steps.split('\n'));
    setRecipeServings(recipe.servings);
    setEditingRecipeId(recipe.id);
    setRecipeError(null);
    setRecipeSection('write');
  }

  function addRecipeIngredient() {
    const name = ingredientName.trim();
    const amount = ingredientAmount.trim();
    if (!name || !amount) { setRecipeError('재료명과 분량을 모두 입력해 주세요.'); return; }
    setRecipeIngredients((current) => [...current, { name, amount }]);
    setIngredientName('');
    setIngredientAmount('');
    setRecipeError(null);
  }

  function openDate(field: DateField) {
    Keyboard.dismiss();
    setDateField(field);
  }

  return (
    <KeyboardAvoidingView style={[styles.flex, styles.screen]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brandIcon}><Image source={require('./assets/android-icon-foreground.png')} style={styles.brandImage} /></View>
          <View style={styles.flex}>
            <Text style={styles.brand}>냉장고 친구</Text>
            <Text style={styles.brandCaption}>우리 집 작은 신선함 보관소</Text>
          </View>
          <View style={styles.countPill}><Text style={styles.countText}>{loaded ? `${items.length}개 보관 중` : '불러오는 중'}</Text></View>
        </View>

        {activeTab !== 'list' && <View style={styles.hero}>
          <View style={styles.heroCopy}>
            <Text style={styles.eyebrow}>MY LITTLE FRIDGE</Text>
            <Text style={styles.heroTitle}>맛있는 친구들,{'\n'}차곡차곡 기록해요</Text>
            <Text style={styles.heroCaption}>잊기 전에 쏙, 아깝지 않게 꼭.</Text>
          </View>
          <View style={styles.mascot} accessible accessibilityLabel="웃고 있는 귀여운 냉장고">
            <View style={styles.fridgeTop}><View style={styles.handle} /></View>
            <View style={styles.fridgeBottom}>
              <View style={styles.handle} />
              <View style={styles.face}>
                <View style={styles.eye} /><Text style={styles.smile}>ᴗ</Text><View style={styles.eye} />
              </View>
              <View style={styles.cheeks}><View style={styles.cheek} /><View style={styles.cheek} /></View>
            </View>
            <View style={styles.fridgeFeet}><View style={styles.foot} /><View style={styles.foot} /></View>
            <Text style={styles.mascotSpark}>✦</Text>
          </View>
        </View>}

        {loadError ? (
          <View style={styles.errorBox}>
            <Text style={styles.messageText} accessibilityRole="alert">{loadError}</Text>
            <Pressable accessibilityRole="button" onPress={() => setLoadAttempt((attempt) => attempt + 1)} style={styles.retryButton}>
              <Text style={styles.smallAction}>다시 불러오기</Text>
            </Pressable>
          </View>
        ) : !loaded ? (
          <View style={styles.loadingRow}><ActivityIndicator color={colors.ink} /><Text style={styles.helper}>냉장고를 열고 있어요…</Text></View>
        ) : null}

        {activeTab === 'register' && <View style={styles.formCard}>
          <View style={styles.sectionHeading}>
            <View style={styles.sectionDot} />
            <Text style={styles.sectionTitle}>{editingId ? '친구 정보 수정' : '새 친구 등록'}</Text>
            <Text style={styles.sectionAside}>{editingId ? '다시 꼼꼼하게' : '하나씩 차근차근'}</Text>
          </View>

          <View style={styles.preview}>
            <View style={styles.previewIcon}><Text style={styles.previewEmoji}>{selectedIcon.emoji}</Text></View>
            <View style={styles.flex}>
              <Text style={styles.previewName}>{draft.name.trim() || '어떤 친구가 왔나요?'}</Text>
              <Text style={styles.previewCaption}>{selectedIcon.label} · 나만의 냉장고에 쏙</Text>
            </View>
            <Text style={styles.previewSpark}>✧</Text>
          </View>

          <Text style={styles.label}>물품 이름 <Text style={styles.required}>*</Text></Text>
          <TextInput
            accessibilityLabel="물품 이름"
            editable={!blocked}
            value={draft.name}
            onChangeText={(value) => updateDraft('name', value)}
            placeholder="예: 우유, 달걀, 엄마표 반찬"
            placeholderTextColor={colors.muted}
            maxLength={40}
            returnKeyType="done"
            style={styles.input}
          />
          <View style={styles.labelRow}>
            <Text style={styles.label}>음식 아이콘</Text>
            <Text style={styles.helper}>닮은 친구를 골라 주세요</Text>
          </View>
          <View style={styles.iconGrid}>
            {FOOD_ICONS.map((icon) => {
              const selected = draft.iconId === icon.id;
              return (
                <View key={icon.id} style={styles.iconCell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${icon.label} 아이콘`}
                    accessibilityState={{ selected, disabled: blocked }}
                    disabled={blocked}
                    onPress={() => updateDraft('iconId', icon.id)}
                    style={({ pressed }) => [styles.iconButton, selected && styles.iconSelected, pressed && styles.pressed]}
                  >
                    <Text style={styles.foodEmoji}>{icon.emoji}</Text>
                    <Text style={[styles.iconLabel, selected && styles.iconLabelSelected]}>{icon.label}</Text>
                    {selected && <View style={styles.iconCheck}><Text style={styles.checkText}>✓</Text></View>}
                  </Pressable>
                </View>
              );
            })}
          </View>

          <View style={styles.divider} />
          <Text style={styles.label}>구입 날짜 <Text style={styles.required}>*</Text></Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`구입 날짜 ${formatDate(draft.purchaseDate)} 수정`}
            disabled={blocked}
            onPress={() => openDate('purchaseDate')}
            style={styles.dateInput}
          >
            <View style={styles.dateIcon}><Text style={styles.calendarEmoji}>🗓️</Text></View>
            <Text style={styles.dateValue}>{formatDate(draft.purchaseDate)}</Text>
            <Text style={styles.dateAction}>변경 ›</Text>
          </Pressable>

          <View style={styles.labelRow}>
            <Text style={styles.label}>기한 종류 <Text style={styles.required}>*</Text></Text>
            <View style={styles.segment}>
              {(['useBy', 'bestBefore'] as const).map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityState={{ selected: draft.deadlineType === type }}
                  disabled={blocked}
                  onPress={() => updateDraft('deadlineType', type)}
                  style={[styles.segmentButton, draft.deadlineType === type && styles.segmentSelected]}
                ><Text style={styles.segmentText}>{type === 'useBy' ? '소비기한' : '유통기한'}</Text></Pressable>
              ))}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${deadlineLabel} ${draft.expiryDate ? formatDate(draft.expiryDate) : '날짜 선택'}`}
            disabled={blocked}
            onPress={() => openDate('expiryDate')}
            style={[styles.dateInput, styles.expiryInput]}
          >
            <View style={[styles.dateIcon, styles.expiryIcon]}><Text style={styles.calendarEmoji}>⏳</Text></View>
            <Text style={[styles.dateValue, !draft.expiryDate && styles.placeholder]}>
              {draft.expiryDate ? formatDate(draft.expiryDate) : `${deadlineLabel}을 선택해 주세요`}
            </Text>
            <Text style={styles.dateAction}>{draft.expiryDate ? '변경 ›' : '선택 ›'}</Text>
          </Pressable>
          <Text style={styles.dateHint}>포장에 적힌 날짜를 확인해 주세요.{'\n'}유통기한과 소비기한은 서로 달라요.</Text>

          {formError && <View style={styles.formError}><Text style={styles.messageText} accessibilityRole="alert">{formError}</Text></View>}
          {notice && <View style={styles.successBox}><Text style={styles.messageText} accessibilityLiveRegion="polite">✓ {notice}</Text></View>}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: blocked, busy: saving }}
            disabled={blocked}
            onPress={() => void saveItem()}
            style={({ pressed }) => [styles.saveButton, blocked && styles.disabled, pressed && styles.pressed]}
          >
            {saving ? <ActivityIndicator color={colors.buttonInk} /> : (
              <Text style={styles.saveText}>{editingId ? '수정한 내용 저장하기' : '+  냉장고에 쏙 넣기'}</Text>
            )}
          </Pressable>
          {editingId && (
            <Pressable accessibilityRole="button" disabled={saving} onPress={resetForm} style={styles.cancelEdit}>
              <Text style={styles.smallAction}>수정 취소</Text>
            </Pressable>
          )}
          <Text style={styles.localNote}>내 기기에 차곡차곡 저장돼요</Text>
        </View>}

        {activeTab === 'share' && <View style={styles.reminderPage}>
          <Text style={styles.sectionTitle}>함께 쓰기</Text>
          {sharedToken ? (
            <>
              <Text style={styles.reminderIntro}>공유 냉장고에 연결되어 있어요. 변경 내용은 약 5초마다 동기화돼요.</Text>
              {inviteLink ? <Text selectable style={styles.inviteLink}>{inviteLink}</Text> : (
                <Text style={styles.reminderCaption}>초대 링크를 준비하지 못했어요. 웹 앱 주소 설정을 확인해 주세요.</Text>
              )}
              <Pressable
                accessibilityRole="button"
                disabled={!inviteLink || shareBusy}
                onPress={() => void shareInviteLink()}
                style={({ pressed }) => [styles.testReminderButton, (!inviteLink || shareBusy) && styles.disabled, pressed && styles.pressed]}
              >
                <Text style={styles.testReminderText}>초대 링크 보내기</Text>
              </Pressable>
              <Text style={styles.shareWarning}>링크를 받은 사람은 목록을 보고 수정할 수 있어요. 초대할 사람에게만 보내 주세요.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={shareBusy}
                onPress={confirmStopSharing}
                style={({ pressed }) => [styles.leaveShareButton, shareBusy && styles.disabled, pressed && styles.pressed]}
              >
                <Text style={styles.leaveShareText}>{shareBusy ? '처리 중…' : sharedOwner ? '공유 종료하고 링크 폐기' : '이 기기에서 나가기'}</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.reminderIntro}>초대 링크를 만들면 링크를 받은 사람과 지금 목록을 함께 보고 수정할 수 있어요.</Text>
              <Text style={styles.shareWarning}>링크를 가진 사람은 누구나 목록에 접근할 수 있으니 믿을 수 있는 사람에게만 보내 주세요.</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: shareBusy, busy: shareBusy }}
                disabled={shareBusy || !loaded}
                onPress={() => void createShareInvite()}
                style={({ pressed }) => [styles.testReminderButton, (shareBusy || !loaded) && styles.disabled, pressed && styles.pressed]}
              >
                <Text style={styles.testReminderText}>{shareBusy ? '초대 링크 만드는 중…' : '초대 링크 만들기'}</Text>
              </Pressable>
            </>
          )}
          {shareMessage && <Text style={styles.shareMessage}>{shareMessage}</Text>}
        </View>}

        {activeTab === 'recipes' && <View style={styles.reminderPage}>
          <Text style={styles.sectionTitle}>나만의 레시피</Text>
          <Text style={styles.reminderIntro}>냉장고 재료로 만든 요리를 기록해 두세요.</Text>
          <View style={styles.recipeSectionTabs}>
            <Pressable accessibilityRole="tab" accessibilityState={{ selected: recipeSection === 'write' }} onPress={() => setRecipeSection('write')} style={[styles.recipeSectionTab, recipeSection === 'write' && styles.recipeSectionTabActive]}><Text style={[styles.recipeSectionTabText, recipeSection === 'write' && styles.recipeSectionTabTextActive]}>기록하기</Text></Pressable>
            <Pressable accessibilityRole="tab" accessibilityState={{ selected: recipeSection === 'saved' }} onPress={() => setRecipeSection('saved')} style={[styles.recipeSectionTab, recipeSection === 'saved' && styles.recipeSectionTabActive]}><Text style={[styles.recipeSectionTabText, recipeSection === 'saved' && styles.recipeSectionTabTextActive]}>저장한 레시피 {recipes.length}</Text></Pressable>
          </View>
          {recipeSection === 'write' ? <>
          <Text style={styles.label}>레시피 이름 *</Text>
          <TextInput value={recipeName} onChangeText={setRecipeName} placeholder="예: 남은 채소 볶음" placeholderTextColor={colors.muted} maxLength={60} style={styles.input} returnKeyType="next" />
          <View style={styles.recipeIngredientsHeading}><Text style={styles.label}>재료와 분량 *</Text><Text style={styles.helper}>예: 물 · 500ml</Text></View>
          <View style={styles.ingredientTagList}>
            {recipeIngredients.map((ingredient, index) => (
              <View key={`${ingredient.name}-${index}`} style={styles.ingredientPill}>
                <Text style={styles.ingredientPillText}>{ingredient.name} {ingredient.amount}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`${ingredient.name} 삭제`} onPress={() => setRecipeIngredients((current) => current.filter((_, ingredientIndex) => ingredientIndex !== index))} style={styles.ingredientPillRemove}><Text style={styles.ingredientPillRemoveText}>×</Text></Pressable>
              </View>
            ))}
          </View>
          <View style={styles.ingredientEntryRow}>
            <TextInput value={ingredientName} onChangeText={setIngredientName} placeholder="재료명" placeholderTextColor={colors.muted} style={[styles.input, styles.ingredientEntryInput]} returnKeyType="next" />
            <TextInput value={ingredientAmount} onChangeText={setIngredientAmount} placeholder="분량" placeholderTextColor={colors.muted} style={[styles.input, styles.ingredientEntryInput]} returnKeyType="done" onSubmitEditing={addRecipeIngredient} />
            <Pressable accessibilityRole="button" onPress={addRecipeIngredient} style={styles.addIngredientButton}><Text style={styles.addIngredientText}>＋</Text></Pressable>
          </View>
          <Text style={styles.label}>조리 순서 *</Text>
          {recipeSteps.map((step, index) => (
            <View key={index} style={styles.recipeStepRow}>
              <View style={styles.recipeStepNumber}><Text style={styles.recipeStepNumberText}>{index + 1}</Text></View>
              <TextInput value={step} onChangeText={(value) => setRecipeSteps((current) => current.map((entry, stepIndex) => stepIndex === index ? value : entry))} placeholder={index === 0 ? '재료를 손질해요' : '다음 순서를 적어 주세요'} placeholderTextColor={colors.muted} multiline style={[styles.input, styles.recipeStepInput]} />
              {recipeSteps.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={`${index + 1}번 단계 삭제`} onPress={() => setRecipeSteps((current) => current.filter((_, stepIndex) => stepIndex !== index))} style={styles.recipeStepRemove}><Text style={styles.deleteAction}>−</Text></Pressable>}
            </View>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setRecipeSteps((current) => [...current, ''])} style={styles.addStepButton}><Text style={styles.smallAction}>＋ 조리 단계 추가</Text></Pressable>
          <Text style={styles.label}>인분</Text>
          <TextInput value={recipeServings} onChangeText={setRecipeServings} placeholder="2" placeholderTextColor={colors.muted} keyboardType="number-pad" maxLength={3} style={styles.input} />
          {recipeError && <View style={styles.formError}><Text style={styles.messageText}>{recipeError}</Text></View>}
          <Pressable accessibilityRole="button" onPress={() => void saveRecipe()} style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}><Text style={styles.saveText}>{editingRecipeId ? '수정 내용 저장하기' : '레시피 기록하기'}</Text></Pressable>
          </> : <>
          {selectedRecipeId && recipes.some((recipe) => recipe.id === selectedRecipeId) ? (() => {
            const recipe = recipes.find((entry) => entry.id === selectedRecipeId)!;
            return <View style={styles.recipeDetailCard}>
              <Pressable accessibilityRole="button" onPress={() => setSelectedRecipeId(null)} style={styles.recipeBackButton}><Text style={styles.smallAction}>‹  저장한 레시피</Text></Pressable>
              <Text style={styles.recipeDetailTitle}>{recipe.name}</Text>
              <Text style={styles.recipeMeta}>{recipe.servings}인분 · {new Date(recipe.createdAt).toLocaleDateString()}</Text>
              <View style={styles.recipeDetailDivider} />
              <Text style={styles.recipeDetailSectionTitle}>재료</Text>
              {Array.isArray(recipe.ingredients) ? <View style={styles.savedIngredientTags}>{recipe.ingredients.map((ingredient, index) => <View key={`${recipe.id}-ingredient-${index}`} style={styles.savedIngredientTag}><Text style={styles.savedIngredientText}>{ingredient.name} {ingredient.amount}</Text></View>)}</View> : <Text style={styles.recipeBody}>{recipe.ingredients}</Text>}
              <Text style={[styles.recipeDetailSectionTitle, styles.recipeStepsHeading]}>조리 순서</Text>
              {recipe.steps.split('\n').map((step, index) => <View key={`${recipe.id}-step-${index}`} style={styles.detailStepRow}><View style={styles.detailStepNumber}><Text style={styles.detailStepNumberText}>{index + 1}</Text></View><Text style={styles.detailStepText}>{step}</Text></View>)}
              <Pressable accessibilityRole="button" onPress={() => editRecipe(recipe)} style={({ pressed }) => [styles.recipeEditButton, pressed && styles.pressed]}><Text style={styles.recipeEditButtonText}>레시피 수정하기</Text></Pressable>
            </View>;
          })() : <>
            <View style={styles.recipeListHeading}><Text style={styles.sectionTitle}>저장한 레시피</Text><Text style={styles.helper}>{recipes.length}개</Text></View>
            {recipes.length === 0 ? <Text style={styles.emptyCaption}>아직 기록한 레시피가 없어요.</Text> : recipes.map((recipe) => (
              <View key={recipe.id} style={styles.recipeCard}>
                <View style={styles.recipeCardHeading}>
                  <Pressable accessibilityRole="button" onPress={() => setSelectedRecipeId(recipe.id)} style={styles.recipeTitlePress}><Text style={styles.recipeName}>{recipe.name}</Text><Text style={styles.recipeOpenHint}>자세히 ›</Text></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${recipe.name} 수정`} onPress={() => editRecipe(recipe)} style={styles.recipeListAction}><Text style={styles.smallAction}>수정</Text></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${recipe.name} 삭제`} onPress={() => void deleteRecipe(recipe)} style={styles.recipeListAction}><Text style={styles.deleteAction}>삭제</Text></Pressable>
                </View>
                <Text style={styles.recipeMeta}>{recipe.servings}인분 · {new Date(recipe.createdAt).toLocaleDateString()}</Text>
              </View>
            ))}
          </>}
          </>}
        </View>}

        {activeTab === 'reminders' && <View style={styles.reminderPage}>
          <Text style={styles.sectionTitle}>기한 알림</Text>
          <Text style={styles.reminderIntro}>식품 기한을 놓치지 않도록 알려드릴게요.</Text>
          <View style={styles.reminderCard}>
            <View style={styles.reminderCopy}>
              <Text style={styles.reminderTitle}>🔔 기한 알림</Text>
              <Text style={styles.reminderCaption}>
                {Platform.OS === 'web'
                  ? remindersEnabled
                    ? reminderMessage ?? '기한 3일 전과 당일 오전 9시에 알려드려요.'
                    : 'iPhone Safari의 공유 메뉴에서 홈 화면에 추가한 뒤 켜 주세요. 기한 3일 전과 당일 오전 9시에 알려드려요.'
                  : reminderMessage ?? '기한 3일 전과 당일 오전 9시에 알려드려요.'}
              </Text>
              {Platform.OS === 'web' && (
                <Text style={styles.reminderCaption}>알림을 켜면 식품 이름과 기한이 알림 전송을 위해 Netlify에 저장돼요.</Text>
              )}
            </View>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: remindersEnabled }}
              onPress={() => void toggleExpiryReminders()}
              style={[styles.reminderToggle, remindersEnabled && styles.reminderToggleOn]}
            >
              <Text style={styles.reminderToggleText}>{remindersEnabled ? '켜짐' : '켜기'}</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !remindersEnabled || testReminderSending, busy: testReminderSending }}
            disabled={!remindersEnabled || testReminderSending}
            onPress={() => void sendReminderTest()}
            style={({ pressed }) => [styles.testReminderButton, (!remindersEnabled || testReminderSending) && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={styles.testReminderText}>{testReminderSending ? '보내는 중…' : '테스트 알림 보내기'}</Text>
          </Pressable>
          {!remindersEnabled && <Text style={styles.testReminderHint}>알림을 켜면 테스트 버튼을 사용할 수 있어요.</Text>}
        </View>}

        {activeTab === 'list' && <View style={styles.flex}>
        <View style={styles.listHeading}>
          <Text style={styles.sectionTitle}>냉장고 속 친구들</Text>
          <View style={styles.listCount}><Text style={styles.countText}>{items.length}</Text></View>
          <Text style={styles.listHint}>기한이 가까운 순</Text>
        </View>
        {loaded && items.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>🧺</Text>
            <Text style={styles.emptyTitle}>아직은 텅 빈 냉장고</Text>
            <Text style={styles.emptyCaption}>첫 번째 맛있는 친구를 등록해 주세요.</Text>
          </View>
        )}
        {[...items].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)).map((item) => {
          const icon = FOOD_ICONS.find((foodIcon) => foodIcon.id === item.iconId)!;
          const remaining = daysUntil(item.expiryDate);
          const badge = remaining < 0 ? '기한 지남' : remaining === 0 ? '오늘까지' : `D-${remaining}`;
          return (
            <View key={item.id} style={[styles.itemCard, editingId === item.id && styles.editingCard]}>
              <View style={styles.itemTop}>
                <View style={styles.itemEmojiBox}><Text style={styles.itemEmoji}>{icon.emoji}</Text></View>
                <View style={styles.flex}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.itemPurchase}>구입 {formatDate(item.purchaseDate)}</Text>
                </View>
                <View style={[styles.badge, remaining <= 3 && styles.urgentBadge]}><Text style={styles.badgeText}>{badge}</Text></View>
              </View>
              <View style={styles.itemBottom}>
                <Text style={styles.itemExpiry}>{item.deadlineType === 'useBy' ? '소비기한' : '유통기한'} {formatDate(item.expiryDate)}</Text>
                <View style={styles.itemActions}><Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name} 날짜 및 정보 수정`}
                  disabled={blocked}
                  onPress={() => editItem(item)}
                  style={styles.editButton}
                ><Text style={styles.smallAction}>수정하기 ↗</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`${item.name} 삭제`} disabled={blocked} onPress={() => void deleteItem(item)} style={styles.deleteButton}><Text style={styles.deleteAction}>삭제</Text></Pressable></View>
              </View>
            </View>
          );
        })}
        <Text style={styles.footer}>작은 기록이 만드는, 덜 버리는 하루 ♡</Text>
        </View>}
      </ScrollView>
      <View style={styles.tabBar}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'recipes' }}
          onPress={() => { setActiveTab('recipes'); scrollRef.current?.scrollTo({ y: 0, animated: true }); }}
          style={[styles.tabButton, activeTab === 'recipes' && styles.activeTabButton]}
        >
          <Text style={styles.tabIcon}>♡</Text>
          <Text style={[styles.tabLabel, activeTab === 'recipes' && styles.activeTabLabel]}>레시피</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'register' }}
          onPress={() => {
            setActiveTab('register');
            scrollRef.current?.scrollTo({ y: 0, animated: true });
          }}
          style={[styles.tabButton, activeTab === 'register' && styles.activeTabButton]}
        >
          <Text style={styles.tabIcon}>＋</Text>
          <Text style={[styles.tabLabel, activeTab === 'register' && styles.activeTabLabel]}>등록하기</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'list' }}
          onPress={() => {
            setActiveTab('list');
            scrollRef.current?.scrollTo({ y: 0, animated: true });
          }}
          style={[styles.tabButton, activeTab === 'list' && styles.activeTabButton]}
        >
          <Text style={styles.tabIcon}>☷</Text>
          <Text style={[styles.tabLabel, activeTab === 'list' && styles.activeTabLabel]}>목록보기{loaded ? ` (${items.length})` : ''}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'reminders' }}
          onPress={() => {
            setActiveTab('reminders');
            scrollRef.current?.scrollTo({ y: 0, animated: true });
          }}
          style={[styles.tabButton, activeTab === 'reminders' && styles.activeTabButton]}
        >
          <View style={styles.tabBellIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.tabBellBody} />
            <View style={styles.tabBellBase} />
            <View style={styles.tabBellClapper} />
          </View>
          <Text style={[styles.tabLabel, activeTab === 'reminders' && styles.activeTabLabel]}>기한 알림</Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'share' }}
          onPress={() => {
            setActiveTab('share');
            scrollRef.current?.scrollTo({ y: 0, animated: true });
          }}
          style={[styles.tabButton, activeTab === 'share' && styles.activeTabButton]}
        >
          <Text style={styles.tabIcon}>↗</Text>
          <Text style={[styles.tabLabel, activeTab === 'share' && styles.activeTabLabel]}>공유하기</Text>
        </Pressable>
      </View>
      {dateField && (
        <DatePicker
          title={dateField === 'purchaseDate' ? '구입 날짜' : deadlineLabel}
          value={draft[dateField]}
          onClose={() => setDateField(null)}
          onConfirm={(value) => {
            updateDraft(dateField, value);
            setDateField(null);
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.paper },
  screen: { backgroundColor: colors.cream },
  scrollView: { backgroundColor: colors.cream },
  tabBar: { flexDirection: 'row', gap: 5, paddingHorizontal: 10, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 24 : 28, backgroundColor: colors.paper, borderTopWidth: 1, borderTopColor: colors.cream },
  tabButton: { flex: 1, minHeight: 56, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, borderRadius: 16, backgroundColor: colors.cream },
  activeTabButton: { backgroundColor: colors.sky },
  tabIcon: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  tabBellIcon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 },
  tabBellBody: { width: 13, height: 12, borderWidth: 1.7, borderColor: colors.ink, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  tabBellBase: { position: 'absolute', bottom: 4, width: 18, height: 2, borderRadius: 1, backgroundColor: colors.ink },
  tabBellClapper: { position: 'absolute', bottom: 1, width: 4, height: 3, borderRadius: 2, backgroundColor: colors.ink },
  tabLabel: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  activeTabLabel: { color: colors.ink },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 28, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22 },
  brandIcon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  brandImage: { width: 42, height: 42, resizeMode: 'contain' },
  brand: { fontSize: 20, fontWeight: '800', color: colors.ink, letterSpacing: -0.8 },
  brandCaption: { fontSize: 10, color: colors.muted, marginTop: 4 },
  countPill: { backgroundColor: colors.paper, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 9 },
  countText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  hero: { backgroundColor: colors.sky, borderRadius: 30, padding: 23, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22, overflow: 'hidden' },
  heroCopy: { flex: 1 },
  eyebrow: { color: colors.ink, fontSize: 9, letterSpacing: 1.7, fontWeight: '700', marginBottom: 10 },
  heroTitle: { color: colors.ink, fontSize: 24, lineHeight: 33, fontWeight: '800', letterSpacing: -1 },
  heroCaption: { color: colors.ink, fontSize: 11, marginTop: 10, lineHeight: 17 },
  mascot: { width: 83, transform: [{ rotate: '7deg' }], marginRight: 2 },
  fridgeTop: { height: 35, backgroundColor: colors.paper, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 3, borderColor: colors.blue, justifyContent: 'center' },
  fridgeBottom: { height: 73, backgroundColor: colors.paper, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, borderWidth: 3, borderTopWidth: 0, borderColor: colors.blue, paddingTop: 13 },
  handle: { width: 4, height: 12, backgroundColor: colors.blue, borderRadius: 3, marginLeft: 8 },
  face: { position: 'absolute', top: 28, left: 24, flexDirection: 'row', alignItems: 'center', gap: 5 },
  eye: { width: 4, height: 6, borderRadius: 3, backgroundColor: colors.ink },
  smile: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  cheeks: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 15, marginTop: 14 },
  cheek: { width: 11, height: 6, borderRadius: 5, backgroundColor: colors.peach },
  fridgeFeet: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 13 },
  foot: { width: 8, height: 6, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: colors.blue },
  mascotSpark: { position: 'absolute', top: -10, right: -10, color: colors.paper, fontSize: 22 },
  formCard: { backgroundColor: colors.paper, borderRadius: 30, padding: 20, borderWidth: 1, borderColor: colors.white },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 20, flexWrap: 'wrap' },
  sectionDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.peach },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  sectionAside: { color: colors.muted, fontSize: 10, marginLeft: 'auto' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.cream, borderRadius: 22, padding: 14, marginBottom: 24 },
  previewIcon: { width: 58, height: 58, borderRadius: 22, backgroundColor: colors.paper, justifyContent: 'center', alignItems: 'center' },
  previewEmoji: { fontSize: 34 },
  previewName: { color: colors.ink, fontSize: 15, fontWeight: '700', lineHeight: 22 },
  previewCaption: { color: colors.muted, fontSize: 10, marginTop: 5 },
  previewSpark: { color: colors.ink, fontSize: 25 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  required: { color: colors.ink },
  input: { minHeight: 54, borderRadius: 17, backgroundColor: colors.cream, paddingHorizontal: 16, paddingVertical: 14, fontSize: 14, color: colors.ink, marginTop: 10, marginBottom: 23 },
  recipeMultiline: { minHeight: 86, textAlignVertical: 'top' },
  recipeListHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12 },
  recipeSectionTabs: { flexDirection: 'row', backgroundColor: colors.cream, padding: 4, borderRadius: 15, gap: 4, marginBottom: 20 },
  recipeSectionTab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 6 },
  recipeSectionTabActive: { backgroundColor: colors.sky },
  recipeSectionTabText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  recipeSectionTabTextActive: { color: colors.ink },
  recipeCard: { backgroundColor: colors.cream, borderRadius: 20, padding: 15, marginTop: 10 },
  recipeCardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recipeTitlePress: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  recipeOpenHint: { color: colors.muted, fontSize: 10 },
  recipeListAction: { minWidth: 42, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  recipeDetailCard: { backgroundColor: colors.paper, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.white },
  recipeBackButton: { minHeight: 40, alignSelf: 'flex-start', justifyContent: 'center', marginBottom: 10 },
  recipeDetailTitle: { color: colors.ink, fontSize: 21, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6 },
  recipeDetailDivider: { height: 1, backgroundColor: colors.cream, marginVertical: 18 },
  recipeDetailSectionTitle: { color: colors.ink, fontSize: 14, fontWeight: '800', marginBottom: 8 },
  recipeStepsHeading: { marginTop: 14 },
  detailStepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingVertical: 8 },
  detailStepNumber: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  detailStepNumberText: { color: colors.ink, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  detailStepText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 20, paddingTop: 3 },
  recipeEditButton: { minHeight: 48, backgroundColor: colors.blue, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  recipeEditButtonText: { color: colors.buttonInk, fontSize: 13, fontWeight: '800' },
  recipeName: { color: colors.ink, fontSize: 15, fontWeight: '800', flex: 1 },
  recipeMeta: { color: colors.muted, fontSize: 10, marginTop: 2, marginBottom: 10 },
  recipeBody: { color: colors.ink, fontSize: 12, lineHeight: 19, marginTop: 6 },
  recipeLabel: { fontWeight: '800' },
  recipeStepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recipeStepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center' },
  recipeStepNumberText: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  recipeStepInput: { flex: 1, minHeight: 48, marginBottom: 10, textAlignVertical: 'center' },
  recipeStepRemove: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  addStepButton: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', marginBottom: 18, paddingHorizontal: 4 },
  savedRecipeStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  savedIngredientTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8, marginBottom: 8 },
  savedIngredientTag: { alignSelf: 'flex-start', backgroundColor: colors.peach, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 6 },
  savedIngredientText: { color: colors.ink, fontSize: 12, fontWeight: '400' },
  recipeIngredientsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  ingredientTagList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8, marginBottom: 10 },
  ingredientPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 36, paddingLeft: 12, paddingRight: 5, borderRadius: 18, backgroundColor: colors.peach },
  ingredientPillText: { color: colors.ink, fontSize: 12, fontWeight: '400' },
  ingredientPillRemove: { minWidth: 25, minHeight: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 3 },
  ingredientPillRemoveText: { color: colors.ink, fontSize: 17, lineHeight: 20, fontWeight: '400' },
  ingredientEntryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  ingredientEntryInput: { flex: 1, minWidth: 0, marginTop: 0, marginBottom: 0, paddingHorizontal: 12, fontSize: 12, fontWeight: '400' },
  addIngredientButton: { width: 42, height: 42, borderRadius: 15, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center' },
  addIngredientText: { color: colors.ink, fontSize: 20, fontWeight: '600', marginTop: -2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  helper: { fontSize: 10, color: colors.muted },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  iconCell: { width: '25%', padding: 4 },
  iconButton: { alignItems: 'center', justifyContent: 'center', minHeight: 76, paddingVertical: 10, borderRadius: 18, backgroundColor: colors.cream, borderWidth: 2, borderColor: colors.cream },
  iconSelected: { backgroundColor: colors.sky, borderColor: colors.blue },
  foodEmoji: { fontSize: 27 },
  iconLabel: { color: colors.muted, fontSize: 10, marginTop: 7 },
  iconLabelSelected: { color: colors.ink, fontWeight: '700' },
  iconCheck: { position: 'absolute', top: -5, right: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 11, color: colors.buttonInk, fontWeight: '800' },
  divider: { height: 1, backgroundColor: colors.cream, marginVertical: 22 },
  dateInput: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cream, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, marginTop: 10, marginBottom: 22 },
  dateIcon: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  calendarEmoji: { fontSize: 20 },
  dateValue: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '600' },
  dateAction: { color: colors.ink, fontSize: 11, fontWeight: '600' },
  segment: { flexDirection: 'row', backgroundColor: colors.cream, borderRadius: 14, padding: 3 },
  segmentButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: colors.peach },
  segmentText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  expiryInput: { marginTop: 0, marginBottom: 10 },
  expiryIcon: { backgroundColor: colors.peach },
  placeholder: { fontSize: 12, fontWeight: '400', color: colors.muted },
  dateHint: { fontSize: 10, color: colors.muted, lineHeight: 17, paddingHorizontal: 3, marginBottom: 22 },
  saveButton: { minHeight: 56, backgroundColor: colors.blue, borderRadius: 20, alignItems: 'center', justifyContent: 'center', padding: 12 },
  saveText: { color: colors.buttonInk, fontSize: 16, fontWeight: '800' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  localNote: { textAlign: 'center', fontSize: 9, color: colors.muted, marginTop: 12 },
  cancelEdit: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  smallAction: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  errorBox: { backgroundColor: colors.peach, padding: 16, borderRadius: 18, marginBottom: 18 },
  formError: { backgroundColor: colors.peach, padding: 13, borderRadius: 16, marginBottom: 14 },
  messageText: { color: colors.ink, fontSize: 12, lineHeight: 20 },
  successBox: { backgroundColor: colors.sky, padding: 13, borderRadius: 16, marginBottom: 14 },
  retryButton: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', marginTop: 5 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 18 },
  listHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 30, marginBottom: 15, flexWrap: 'wrap' },
  listCount: { backgroundColor: colors.sky, minWidth: 24, height: 24, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  listHint: { marginLeft: 'auto', color: colors.muted, fontSize: 10 },
  reminderCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.paper, borderRadius: 22, padding: 16, marginBottom: 18, borderWidth: 1, borderColor: colors.white },
  reminderPage: { flex: 1, backgroundColor: colors.paper, borderRadius: 30, padding: 20, minHeight: 210 },
  reminderIntro: { color: colors.muted, fontSize: 12, marginTop: 8, marginBottom: 18 },
  inviteLink: { color: colors.ink, fontSize: 12, lineHeight: 20, padding: 14, borderRadius: 14, backgroundColor: colors.cream, marginBottom: 12 },
  shareWarning: { color: colors.muted, fontSize: 10, lineHeight: 16, marginVertical: 12 },
  shareMessage: { color: colors.ink, fontSize: 11, lineHeight: 17, marginTop: 12, textAlign: 'center' },
  leaveShareButton: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: colors.peach, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  leaveShareText: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  testReminderButton: { minHeight: 50, borderRadius: 16, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  testReminderText: { color: colors.paper, fontSize: 13, fontWeight: '800' },
  testReminderHint: { color: colors.muted, fontSize: 10, textAlign: 'center', marginTop: 10 },
  reminderCopy: { flex: 1, gap: 5 },
  reminderTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  reminderCaption: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  reminderToggle: { minWidth: 58, minHeight: 40, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  reminderToggleOn: { backgroundColor: colors.sky },
  reminderToggleText: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  emptyState: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.blue, borderRadius: 26, alignItems: 'center', padding: 27 },
  emptyEmoji: { fontSize: 36, marginBottom: 12 },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  emptyCaption: { color: colors.muted, fontSize: 11, marginTop: 7 },
  itemCard: { backgroundColor: colors.paper, borderRadius: 24, padding: 16, marginBottom: 12, borderWidth: 2, borderColor: colors.paper },
  editingCard: { borderColor: colors.blue },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  itemEmojiBox: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  itemEmoji: { fontSize: 28 },
  itemName: { color: colors.ink, fontSize: 15, fontWeight: '700', lineHeight: 22 },
  itemPurchase: { color: colors.muted, fontSize: 10, marginTop: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 11, backgroundColor: colors.sky },
  urgentBadge: { backgroundColor: colors.peach },
  badgeText: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  itemBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.cream, marginTop: 13, paddingTop: 5 },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  deleteButton: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  deleteAction: { color: '#A64238', fontSize: 11, fontWeight: '700' },
  itemExpiry: { color: colors.ink, fontSize: 11 },
  editButton: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  footer: { textAlign: 'center', color: colors.muted, fontSize: 10, marginTop: 16 },
});
