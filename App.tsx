import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountCard } from './src/components/AccountCard';
import { AccountDetailModal } from './src/components/AccountDetailModal';
import { AccountFormModal } from './src/components/AccountFormModal';
import { GameHubScreen } from './src/components/GameHubScreen';
import { GoogleAuthModal } from './src/components/GoogleAuthModal';
import { LockScreen } from './src/components/LockScreen';
import { PhoneFilter, PhoneManagerScreen } from './src/components/PhoneManagerScreen';
import { SettingsModal } from './src/components/SettingsModal';
import { SkinCheckerScreen } from './src/components/SkinCheckerScreen';
import { UpdateModal } from './src/components/UpdateModal';
import { generateId } from './src/services/cryptoService';
import {
  exportLienQuanToExcel,
  exportVaultToExcel,
  fetchAndParseExcelFromGoogleLink,
  pickAndParseExcelFile,
} from './src/services/excelService';
import { syncSimExpiryNotifications } from './src/services/notificationService';
import {
  getBundledSkinCatalog,
  loadActiveSkinCatalog,
  refreshSkinCatalogFromRemote,
} from './src/services/skinCatalogService';
import { getCurrentCloudUser } from './src/services/supabaseService';
import { checkAppUpdates } from './src/services/updateService';
import {
  DEFAULT_SETTINGS,
  loadPhoneRecords,
  loadVaultAccounts,
  loadVaultSettings,
  normalizePhoneRecords,
  performSilentAutoBackup,
  reconcilePhonesWithAccounts,
  savePhoneRecords,
  saveVaultAccounts,
  saveVaultSettings,
} from './src/services/vaultStorage';
import {
  AccountDraft,
  AppVersionManifest,
  CloudUserProfile,
  FilterStatus,
  GAME_LABELS,
  GameAccount,
  GameSkinItem,
  GameType,
  PhoneNumberDraft,
  PhoneNumberRecord,
  SortOrder,
  VaultSettings,
} from './src/types/account';
import { getAppIconOption } from './src/utils/appIcons';
import {
  getPhoneChangeStatus,
  normalizePhoneDigits,
  resolvePhoneAccCount,
} from './src/utils/phoneParser';

function VaultApp() {
  const [accounts, setAccounts] = useState<GameAccount[]>([]);
  const [phones, setPhones] = useState<PhoneNumberRecord[]>([]);
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [isPrivacyCurtain, setIsPrivacyCurtain] = useState(false);

  // null = màn hình Sảnh chính, 'lienquan' = danh sách tài khoản Liên Quân Mobile
  const [activeGame, setActiveGame] = useState<GameType | null>(null);
  const [skinCheckerActive, setSkinCheckerActive] = useState(false);
  const [phoneManagerActive, setPhoneManagerActive] = useState(false);
  const [phoneInitialFilter, setPhoneInitialFilter] = useState<PhoneFilter>('all');
  const [formTargetGame, setFormTargetGame] = useState<GameType>('lienquan');
  const [formInitialBatchMode, setFormInitialBatchMode] = useState(false);
  const [vaultExcelModalVisible, setVaultExcelModalVisible] = useState(false);
  const [vaultGoogleUrl, setVaultGoogleUrl] = useState('');
  const [vaultExcelBusy, setVaultExcelBusy] = useState(false);
  const [prefillSkinDraft, setPrefillSkinDraft] = useState<{
    ownedSkinIds: string[];
    reportedTotalSkins?: number;
  } | null>(null);

  // Bộ lọc & sắp xếp theo STT từ thấp nhất đến cao nhất (mặc định stt_asc)
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('stt_asc');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Trạng thái Modal
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [editingAccount, setEditingAccount] = useState<GameAccount | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);

  // Cloud Sync (Mã Đồng Bộ / Email) & Kiểm tra Cập nhật
  const [googleUser, setGoogleUser] = useState<CloudUserProfile | null>(null);
  const [googleModalVisible, setGoogleModalVisible] = useState(false);
  const [isFirstOnboarding, setIsFirstOnboarding] = useState(false);
  const [skinCatalog, setSkinCatalog] = useState<GameSkinItem[]>(() =>
    getBundledSkinCatalog()
  );

  const [hasUpdate, setHasUpdate] = useState(false);
  const [hasOtaUpdate, setHasOtaUpdate] = useState(false);
  const [updateManifest, setUpdateManifest] = useState<AppVersionManifest | null>(null);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountsRef = useRef<GameAccount[]>([]);
  accountsRef.current = accounts;
  const phonesRef = useRef<PhoneNumberRecord[]>([]);
  phonesRef.current = phones;

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2300);
  }, []);

  // Nhịp đồng hồ 1 giây cập nhật mã 6 số Authenticator (TOTP)
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const runVersionCheck = useCallback(
    async (notifyIfLatest: boolean = false) => {
      const res = await checkAppUpdates();
      setHasUpdate(res.hasNewVersion);
      setHasOtaUpdate(res.hasOtaUpdate);
      if (res.manifest) {
        setUpdateManifest(res.manifest);
      }
      if (res.hasNewVersion) {
        setUpdateModalVisible(true);
      } else if (notifyIfLatest) {
        showToast('Bạn đang sử dụng phiên bản mới nhất!');
      }
    },
    [showToast]
  );

  // Nạp dữ liệu, phiên đồng bộ Cloud và kiểm tra bản cập nhật khi khởi động
  useEffect(() => {
    (async () => {
      try {
        const [
          loadedSettings,
          loadedAccounts,
          loadedPhones,
          existingCloudUser,
          cachedSkins,
        ] = await Promise.all([
          loadVaultSettings(),
          loadVaultAccounts(),
          loadPhoneRecords(),
          getCurrentCloudUser().catch(() => null),
          loadActiveSkinCatalog().catch(() => getBundledSkinCatalog()),
        ]);

        setSettings(loadedSettings);
        setAccounts(loadedAccounts);
        setPhones(loadedPhones);
        setGoogleUser(existingCloudUser);
        setSkinCatalog(cachedSkins);

        if (loadedSettings.biometricEnabled || loadedSettings.pinEnabled) {
          setIsLocked(true);
        } else if (!loadedSettings.hasSeenAuthOnboarding && !existingCloudUser) {
          setIsFirstOnboarding(true);
          setGoogleModalVisible(true);
        }

        // Kiểm tra phiên bản mới trong nền
        runVersionCheck(false);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Lỗi nạp dữ liệu');
      } finally {
        setLoading(false);
      }
    })();
  }, [runVersionCheck, showToast]);

  // Tự động che màn hình đa nhiệm iOS, khóa lại & tự động sao lưu ngầm khi ẩn app
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'inactive' || nextState === 'background') {
        if (settings.autoLockOnBackground) {
          setIsPrivacyCurtain(true);
        }
        if (nextState === 'background') {
          if (accountsRef.current.length > 0) {
            performSilentAutoBackup(
              accountsRef.current,
              'background',
              phonesRef.current
            ).catch(() => {});
          }
          if (
            settings.autoLockOnBackground &&
            (settings.biometricEnabled || settings.pinEnabled)
          ) {
            setIsLocked(true);
          }
        }
      } else if (nextState === 'active') {
        setIsPrivacyCurtain(false);
        setNowMs(Date.now());
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, [settings]);

  // Tự động lập lịch thông báo cục bộ iOS cho 3 ngày cuối trước khi SIM hết hạn
  useEffect(() => {
    if (loading) return;
    syncSimExpiryNotifications(phones).catch(() => {});
  }, [phones, loading]);

  /**
   * Lưu kho chính + TỰ ĐỘNG HÓA ĐỒNG BỘ SĐT THỜI GIAN THỰC + TỰ ĐỘNG SAO LƯU NGẦM.
   */
  const persistAccountsWithAutoBackup = async (
    nextAccounts: GameAccount[],
    explicitPhones?: PhoneNumberRecord[]
  ) => {
    const prevAccounts = accountsRef.current;
    const basePhones = explicitPhones ?? phonesRef.current;
    const reconciledPhones = reconcilePhonesWithAccounts(
      basePhones,
      prevAccounts,
      nextAccounts
    );

    setAccounts(nextAccounts);
    setPhones(reconciledPhones);
    await saveVaultAccounts(nextAccounts);
    await savePhoneRecords(reconciledPhones);
    performSilentAutoBackup(nextAccounts, 'auto_change', reconciledPhones).catch(() => {});
  };

  const persistPhonesWithBackup = async (nextPhones: PhoneNumberRecord[]) => {
    setPhones(nextPhones);
    await savePhoneRecords(nextPhones);
    performSilentAutoBackup(accountsRef.current, 'auto_change', nextPhones).catch(() => {});
  };

  const handleCopyText = async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    showToast(`Đã sao chép ${label}`);
  };

  const handleSaveAccount = async (draft: AccountDraft, existingId?: string) => {
    const timestamp = Date.now();
    let updated: GameAccount[];

    if (existingId) {
      updated = accounts.map((acc) =>
        acc.id === existingId
          ? {
              ...acc,
              ...draft,
              updatedAt: timestamp,
            }
          : acc
      );
      showToast(`Đã cập nhật Acc STT #${draft.stt}`);
    } else {
      const newAcc: GameAccount = {
        id: generateId(),
        ...draft,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      updated = [newAcc, ...accounts];
      showToast(`Đã thêm Acc STT #${draft.stt} vào ${GAME_LABELS[draft.game].short}`);
    }

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    setPrefillSkinDraft(null);
    await persistAccountsWithAutoBackup(updated);
  };

  /**
   * Nhập nhiều tài khoản cùng lúc (không xảy ra xung đột STT hoặc ghi đè trạng thái).
   */
  const handleSaveAccountsBatch = async (drafts: AccountDraft[]) => {
    if (drafts.length === 0) return;
    const baseTs = Date.now();
    const usedSttsByGame: Record<GameType, Set<number>> = {
      lienquan: new Set(accounts.map((a) => a.stt)),
    };

    const newRecords: GameAccount[] = drafts.map((draft, i) => {
      const usedSet = usedSttsByGame[draft.game];
      let stt = draft.stt;
      if (usedSet.has(stt)) {
        let candidate = Math.max(1, ...Array.from(usedSet)) + 1;
        while (usedSet.has(candidate)) candidate++;
        stt = candidate;
      }
      usedSet.add(stt);

      return {
        id: generateId(),
        ...draft,
        stt,
        createdAt: baseTs + i,
        updatedAt: baseTs + i,
      };
    });

    const updated = [...newRecords, ...accounts];
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    setPrefillSkinDraft(null);
    await persistAccountsWithAutoBackup(updated);
    showToast(`Đã nhập ${newRecords.length} tài khoản không xung đột!`);
  };

  const handleSavePhoneRecord = async (draft: PhoneNumberDraft, existingId?: string) => {
    const cleanPhone = normalizePhoneDigits(draft.phone);
    const timestamp = Date.now();
    let updated: PhoneNumberRecord[];

    const sameTarget = phones.find(
      (p) => p.id === existingId || normalizePhoneDigits(p.phone) === cleanPhone
    );

    if (sameTarget) {
      updated = phones.map((p) =>
        p.id === sameTarget.id
          ? {
              ...p,
              ...draft,
              phone: cleanPhone,
              updatedAt: timestamp,
            }
          : p
      );
      showToast(`Đã cập nhật SĐT ${cleanPhone}`);
    } else {
      const created: PhoneNumberRecord = {
        id: `phone_${cleanPhone}`,
        ...draft,
        phone: cleanPhone,
        updatedAt: timestamp,
      };
      updated = [created, ...phones];
      showToast(`Đã thêm SĐT ${cleanPhone}`);
    }

    await persistPhonesWithBackup(updated);
  };

  const handleDeletePhoneRecord = async (id: string) => {
    const updated = phones.filter((p) => p.id !== id);
    await persistPhonesWithBackup(updated);
    showToast('Đã xóa số điện thoại khỏi danh sách SIM');
  };

  const handleToggleSold = async (id: string) => {
    const updated = accounts.map((acc) =>
      acc.id === id ? { ...acc, isSold: !acc.isSold, updatedAt: Date.now() } : acc
    );
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    setPrefillSkinDraft(null);
    await persistAccountsWithAutoBackup(updated);
  };

  const handleDeleteAccount = async (id: string) => {
    const updated = accounts.filter((acc) => acc.id !== id);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
    await persistAccountsWithAutoBackup(updated);
    showToast('Đã xóa tài khoản');
  };

  const handleUpdateAccountSkins = async (id: string, skinIds: string[]) => {
    const updated = accounts.map((acc) =>
      acc.id === id ? { ...acc, ownedSkinIds: skinIds, updatedAt: Date.now() } : acc
    );
    await persistAccountsWithAutoBackup(updated);
    showToast(`Đã lưu ${skinIds.length} trang phục cho tài khoản`);
  };

  const handleRefreshSkinCatalog = async () => {
    const fresh = await refreshSkinCatalogFromRemote();
    setSkinCatalog(fresh);
  };

  const handleUpdateSettings = async (nextSettings: VaultSettings) => {
    setSettings(nextSettings);
    await saveVaultSettings(nextSettings);
  };

  const mergeAccountsSafely = (
    baseAccounts: GameAccount[],
    imported: GameAccount[]
  ): GameAccount[] => {
    const existingById = new Map(baseAccounts.map((a) => [a.id, a]));
    const usedSttsByGame: Record<GameType, Set<number>> = {
      lienquan: new Set(baseAccounts.map((a) => a.stt)),
    };
    const existingByUserGame = new Map<string, GameAccount>();
    for (const acc of baseAccounts) {
      existingByUserGame.set(`${acc.game}::${acc.username.trim().toLowerCase()}`, acc);
    }

    for (const item of imported) {
      const idMatch = item.id ? existingById.get(item.id) : undefined;
      const userKey = `${item.game}::${item.username.trim().toLowerCase()}`;
      const userMatch = existingByUserGame.get(userKey);
      const target = idMatch || userMatch;

      if (target) {
        existingById.set(target.id, {
          ...target,
          ...item,
          id: target.id,
          stt: target.stt,
          ownedSkinIds:
            item.ownedSkinIds && item.ownedSkinIds.length > 0
              ? item.ownedSkinIds
              : target.ownedSkinIds,
          updatedAt: Date.now(),
        });
      } else {
        const usedSet = usedSttsByGame[item.game];
        let stt = item.stt;
        if (!stt || usedSet.has(stt)) {
          let next = usedSet.size > 0 ? Math.max(...Array.from(usedSet)) + 1 : 1;
          while (usedSet.has(next)) next++;
          stt = next;
        }
        usedSet.add(stt);

        const newId = item.id || generateId();
        const created: GameAccount = { ...item, id: newId, stt };
        existingById.set(newId, created);
        existingByUserGame.set(userKey, created);
      }
    }

    return Array.from(existingById.values());
  };

  const handleImportAccounts = async (
    imported: GameAccount[],
    mode: 'merge' | 'replace'
  ) => {
    if (mode === 'replace') {
      await persistAccountsWithAutoBackup(imported);
      return;
    }

    const merged = mergeAccountsSafely(accounts, imported);
    await persistAccountsWithAutoBackup(merged);
  };

  const handleImportExcelBundle = async (
    importedAccounts: GameAccount[],
    importedPhones: PhoneNumberRecord[],
    mode: 'merge' | 'replace'
  ) => {
    let nextPhones = phones;
    if (importedPhones.length > 0 || mode === 'replace') {
      if (mode === 'replace' && importedPhones.length > 0) {
        nextPhones = normalizePhoneRecords(importedPhones);
      } else if (importedPhones.length > 0) {
        const phoneMap = new Map(
          phones.map((p) => [normalizePhoneDigits(p.phone), p])
        );
        for (const inc of normalizePhoneRecords(importedPhones)) {
          const norm = normalizePhoneDigits(inc.phone);
          const prev = phoneMap.get(norm);
          phoneMap.set(norm, {
            ...prev,
            ...inc,
            id: prev?.id || inc.id,
            simExpiryDate: inc.simExpiryDate || prev?.simExpiryDate || '',
            carrier: inc.carrier || prev?.carrier || '',
            importedAccCount:
              inc.importedAccCount !== undefined
                ? inc.importedAccCount
                : prev?.importedAccCount,
            note: inc.note || prev?.note,
            updatedAt: Date.now(),
          });
        }
        nextPhones = Array.from(phoneMap.values());
      }
      setPhones(nextPhones);
      await savePhoneRecords(nextPhones);
    }

    let nextAccounts = accounts;
    if (importedAccounts.length > 0 || (mode === 'replace' && importedPhones.length === 0)) {
      nextAccounts =
        mode === 'replace'
          ? importedAccounts
          : mergeAccountsSafely(accounts, importedAccounts);
      setAccounts(nextAccounts);
      await saveVaultAccounts(nextAccounts);
    }

    const reconciledPhones = reconcilePhonesWithAccounts(
      nextPhones,
      accounts,
      nextAccounts,
      true
    );
    setPhones(reconciledPhones);
    await savePhoneRecords(reconciledPhones);

    performSilentAutoBackup(nextAccounts, 'auto_change', reconciledPhones).catch(() => {});
  };

  const openVaultExcelModal = () => {
    const defaultLq =
      settings.googleLqExcelUrl || process.env.EXPO_PUBLIC_DEFAULT_LQ_SHEET_URL || '';
    const defaultGeneral =
      activeGame === 'lienquan'
        ? defaultLq
        : settings.googleExcelSyncUrl || '';
    setVaultGoogleUrl(defaultGeneral);
    setVaultExcelModalVisible(true);
  };

  const handleVaultImportExcelFile = async () => {
    if (!activeGame) return;
    try {
      setVaultExcelBusy(true);
      const parsed = await pickAndParseExcelFile(activeGame);
      if (!parsed) return;
      await handleImportExcelBundle(parsed.accounts, parsed.phones, 'merge');
      setVaultExcelModalVisible(false);
      showToast(
        `Đã nhập ${parsed.accounts.length} acc${parsed.phones.length > 0 ? ` & ${parsed.phones.length} SĐT` : ''} từ Excel!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi đọc file Excel');
    } finally {
      setVaultExcelBusy(false);
    }
  };

  const handleVaultImportGoogleLink = async (mode: 'merge' | 'replace') => {
    if (!activeGame || !vaultGoogleUrl.trim()) {
      showToast('Vui lòng dán link Google Sheets chứa danh sách tài khoản');
      return;
    }
    try {
      setVaultExcelBusy(true);
      const parsed = await fetchAndParseExcelFromGoogleLink(
        vaultGoogleUrl.trim(),
        activeGame
      );
      if (activeGame === 'lienquan') {
        await handleUpdateSettings({
          ...settings,
          googleLqExcelUrl: vaultGoogleUrl.trim(),
        });
      }
      await handleImportExcelBundle(parsed.accounts, parsed.phones, mode);
      setVaultExcelModalVisible(false);
      showToast(
        `Đồng bộ Google xong: ${parsed.accounts.length} tài khoản (SĐT cập nhật tự động)!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không tải được từ Link Google');
    } finally {
      setVaultExcelBusy(false);
    }
  };

  const handleVaultExportExcel = async () => {
    try {
      setVaultExcelBusy(true);
      if (activeGame === 'lienquan') {
        await exportLienQuanToExcel(accounts);
        showToast('Đã xuất Excel Liên Quân (6 cột chuẩn)!');
      } else {
        await exportVaultToExcel(accounts, phones);
        showToast('Đã xuất toàn bộ Kho ra Excel (.xlsx)!');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lỗi xuất Excel');
    } finally {
      setVaultExcelBusy(false);
    }
  };

  const cycleSortOrder = () => {
    setSortOrder((prev) =>
      prev === 'stt_asc'
        ? 'stt_desc'
        : prev === 'stt_desc'
          ? 'change_date_asc'
          : prev === 'change_date_asc'
            ? 'newest'
            : 'stt_asc'
    );
  };

  const sortLabel =
    sortOrder === 'stt_asc'
      ? 'STT: Thấp → Cao'
      : sortOrder === 'stt_desc'
        ? 'STT: Cao → Thấp'
        : sortOrder === 'change_date_asc'
          ? 'Hạn đổi số'
          : 'Mới thêm';

  const currentGameAccounts = useMemo(() => {
    if (!activeGame) return [];
    return accounts.filter((a) => a.game === activeGame);
  }, [accounts, activeGame]);

  const stats = useMemo(() => {
    const total = currentGameAccounts.length;
    const sold = currentGameAccounts.filter((a) => a.isSold).length;
    const available = total - sold;
    return { total, available, sold };
  }, [currentGameAccounts]);

  const filteredAndSortedAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qStt = q.startsWith('#') ? q.slice(1) : q;

    const filtered = currentGameAccounts.filter((acc) => {
      if (filterStatus === 'available' && acc.isSold) return false;
      if (filterStatus === 'sold' && !acc.isSold) return false;

      if (!q) return true;
      const sttMatch =
        String(acc.stt) === qStt || `#${acc.stt}`.toLowerCase().includes(q);
      return (
        sttMatch ||
        (acc.sttTag || '').toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        acc.phone.toLowerCase().includes(q) ||
        (acc.phoneHolder || '').toLowerCase().includes(q) ||
        (acc.installmentNote || '').toLowerCase().includes(q) ||
        (acc.phoneChangeDate || '').toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'stt_asc') {
        return a.stt !== b.stt ? a.stt - b.stt : a.createdAt - b.createdAt;
      }
      if (sortOrder === 'stt_desc') {
        return a.stt !== b.stt ? b.stt - a.stt : b.createdAt - a.createdAt;
      }
      if (sortOrder === 'change_date_asc') {
        const da = getPhoneChangeStatus(a.phoneChangeDate, nowMs)?.diffDays ?? 999999;
        const db = getPhoneChangeStatus(b.phoneChangeDate, nowMs)?.diffDays ?? 999999;
        return da !== db ? da - db : a.stt - b.stt;
      }
      return b.createdAt - a.createdAt;
    });
  }, [currentGameAccounts, filterStatus, searchQuery, sortOrder, nowMs]);

  // Chỉ tính số acc đang lưu cho các SĐT thuộc danh sách SIM sở hữu (không gộp số bên ngoài)
  const phoneCountsMap = useMemo(() => {
    const map: Record<string, number> = {};
    const linkedByPhone = new Map<string, number>();
    for (const acc of accounts) {
      const clean = normalizePhoneDigits(acc.phone || '');
      if (/^0\d{9}$/.test(clean)) {
        linkedByPhone.set(clean, (linkedByPhone.get(clean) || 0) + 1);
      }
    }
    for (const p of phones) {
      const clean = normalizePhoneDigits(p.phone);
      if (!clean) continue;
      const linked = linkedByPhone.get(clean) || 0;
      map[clean] = resolvePhoneAccCount(p, linked);
    }
    return map;
  }, [accounts, phones]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId]
  );

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={styles.loadingText}>Đang giải mã kho lưu trữ...</Text>
      </View>
    );
  }

  if (isLocked) {
    return (
      <>
        <StatusBar style="light" />
        <LockScreen settings={settings} onUnlocked={() => setIsLocked(false)} />
      </>
    );
  }

  const activeGameTheme = activeGame ? GAME_LABELS[activeGame] : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      {phoneManagerActive ? (
        <PhoneManagerScreen
          phones={phones}
          accounts={accounts}
          settings={settings}
          nowMs={nowMs}
          initialFilter={phoneInitialFilter}
          onSavePhone={handleSavePhoneRecord}
          onDeletePhone={handleDeletePhoneRecord}
          onImportExcelBundle={handleImportExcelBundle}
          onUpdateSettings={handleUpdateSettings}
          onBack={() => {
            setPhoneManagerActive(false);
            setPhoneInitialFilter('all');
          }}
          onToast={showToast}
        />
      ) : skinCheckerActive ? (
        <SkinCheckerScreen
          catalog={skinCatalog}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onRefreshSkinCatalog={handleRefreshSkinCatalog}
          onSaveToVault={(ownedSkinIds, reportedTotalSkins) => {
            setSkinCheckerActive(false);
            setActiveGame('lienquan');
            setFormTargetGame('lienquan');
            setEditingAccount(null);
            setFormInitialBatchMode(false);
            setPrefillSkinDraft({ ownedSkinIds, reportedTotalSkins });
            setFormVisible(true);
          }}
          onBack={() => setSkinCheckerActive(false)}
          onToast={showToast}
        />
      ) : activeGame === null ? (
        /* MÀN HÌNH SẢNH CHÍNH LIÊN QUÂN MOBILE */
        <GameHubScreen
          accounts={accounts}
          phones={phones}
          googleUser={googleUser}
          preferredIcon={settings.preferredIcon}
          hasUpdate={hasUpdate}
          updateManifest={updateManifest}
          canLock={settings.biometricEnabled || settings.pinEnabled}
          onSelectGame={(game) => {
            setActiveGame(game);
            setFormTargetGame(game);
            setSearchQuery('');
            setFilterStatus('all');
          }}
          onQuickAddGame={(game) => {
            setActiveGame(game);
            setFormTargetGame(game);
            setEditingAccount(null);
            setFormInitialBatchMode(false);
            setPrefillSkinDraft(null);
            setFormVisible(true);
          }}
          onOpenSkinChecker={() => setSkinCheckerActive(true)}
          onOpenPhoneManager={() => {
            setPhoneInitialFilter('all');
            setPhoneManagerActive(true);
          }}
          onOpenExpiringPhones={() => {
            setPhoneInitialFilter('expiring');
            setPhoneManagerActive(true);
          }}
          onOpenSettings={() => setSettingsVisible(true)}
          onOpenGoogle={() => {
            setIsFirstOnboarding(false);
            setGoogleModalVisible(true);
          }}
          onOpenUpdate={() => setUpdateModalVisible(true)}
          onLockNow={() => setIsLocked(true)}
        />
      ) : (
        /* MÀN HÌNH DANH SÁCH TÀI KHOẢN LIÊN QUÂN MOBILE */
        <>
          <View style={styles.vaultHeader}>
            <Pressable
              onPress={() => setActiveGame(null)}
              style={styles.backHubBtn}
              hitSlop={8}
            >
              <Ionicons name="chevron-back" size={22} color="#38BDF8" />
              <Text style={styles.backHubText}>Sảnh</Text>
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text
                style={{ color: '#F59E0B', fontSize: 15, fontWeight: '900' }}
                numberOfLines={1}
              >
                Liên Quân Mobile
              </Text>
            </View>

            <View style={styles.headerActions}>
              {activeGame === 'lienquan' && (
                <Pressable
                  onPress={() => setSkinCheckerActive(true)}
                  style={styles.iconActionBtn}
                >
                  <Ionicons name="sparkles-outline" size={18} color="#38BDF8" />
                </Pressable>
              )}
              <Pressable
                onPress={openVaultExcelModal}
                style={styles.iconActionBtn}
              >
                <Ionicons name="document-text-outline" size={18} color="#10B981" />
              </Pressable>
              <Pressable
                onPress={() => {
                  setFormTargetGame(activeGame);
                  setEditingAccount(null);
                  setFormInitialBatchMode(true);
                  setPrefillSkinDraft(null);
                  setFormVisible(true);
                }}
                style={styles.iconActionBtn}
              >
                <Ionicons name="layers-outline" size={18} color="#F59E0B" />
              </Pressable>
              <Pressable
                onPress={() => setSettingsVisible(true)}
                style={styles.iconActionBtn}
              >
                <Ionicons name="settings-outline" size={19} color="#CBD5E1" />
              </Pressable>

              <Pressable
                onPress={() => {
                  setFormTargetGame(activeGame);
                  setEditingAccount(null);
                  setFormInitialBatchMode(false);
                  setPrefillSkinDraft(null);
                  setFormVisible(true);
                }}
                style={({ pressed }) => [
                  styles.addPrimaryBtn,
                  { backgroundColor: activeGameTheme?.accent || '#38BDF8' },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="add" size={21} color="#0B1120" />
                <Text style={styles.addPrimaryText}>Nhập</Text>
              </Pressable>
            </View>
          </View>

          {/* Thông báo bản cập nhật mới ngay trong kho game nếu có */}
          {hasUpdate && (
            <Pressable
              onPress={() => setUpdateModalVisible(true)}
              style={styles.compactUpdateStrip}
            >
              <Ionicons name="sparkles" size={14} color="#38BDF8" />
              <Text style={styles.compactUpdateText}>
                Có bản cập nhật mới v{updateManifest?.latestVersion} • Bấm để tự sao lưu & nâng cấp
              </Text>
              <Ionicons name="chevron-forward" size={14} color="#38BDF8" />
            </Pressable>
          )}

          {/* Thanh tìm kiếm theo STT, tài khoản, SĐT, Email */}
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder={`Tìm STT (VD: #1, 15) hoặc tài khoản ${activeGameTheme?.short}...`}
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery !== '' && (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color="#64748B" />
              </Pressable>
            )}
          </View>

          {/* Bộ lọc trạng thái + Nút sắp xếp STT Thấp -> Cao */}
          <View style={styles.controlsRow}>
            <View style={styles.filterTabs}>
              <FilterTab
                label={`Tất cả (${stats.total})`}
                active={filterStatus === 'all'}
                onPress={() => setFilterStatus('all')}
              />
              <FilterTab
                label={`Sẵn (${stats.available})`}
                active={filterStatus === 'available'}
                onPress={() => setFilterStatus('available')}
              />
              <FilterTab
                label={`Bán (${stats.sold})`}
                active={filterStatus === 'sold'}
                onPress={() => setFilterStatus('sold')}
              />
            </View>

            <Pressable onPress={cycleSortOrder} style={styles.sortBtn}>
              <Ionicons name="swap-vertical" size={14} color="#38BDF8" />
              <Text style={styles.sortBtnText}>{sortLabel}</Text>
            </Pressable>
          </View>

          {/* Danh sách tài khoản theo STT */}
          <FlatList
            data={filteredAndSortedAccounts}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <AccountCard
                account={item}
                skinCatalog={skinCatalog}
                phoneCountsMap={phoneCountsMap}
                nowMs={nowMs}
                onPress={() => setSelectedAccountId(item.id)}
                onCopyText={handleCopyText}
                onToggleSold={() => handleToggleSold(item.id)}
              />
            )}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrap}>
                  <Ionicons
                    name={activeGame === 'lienquan' ? 'shield-half-outline' : 'flame-outline'}
                    size={36}
                    color={activeGameTheme?.accent || '#38BDF8'}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {currentGameAccounts.length === 0
                    ? `Kho ${activeGameTheme?.name} đang trống`
                    : 'Không tìm thấy tài khoản khớp STT / từ khóa'}
                </Text>
                <Text style={styles.emptyDesc}>
                  {currentGameAccounts.length === 0
                    ? `Bấm "+ Nhập" để thêm tài khoản ${activeGameTheme?.name} kèm Số thứ tự (STT) và mã 2FA 6 số.`
                    : 'Hãy kiểm tra lại Số thứ tự (STT) hoặc đổi bộ lọc trạng thái.'}
                </Text>
                {currentGameAccounts.length === 0 && (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable
                      onPress={() => {
                        setFormTargetGame(activeGame);
                        setEditingAccount(null);
                        setFormVisible(true);
                      }}
                      style={[
                        styles.emptyCtaBtn,
                        { backgroundColor: activeGameTheme?.accent || '#38BDF8' },
                      ]}
                    >
                      <Ionicons name="add-circle-outline" size={19} color="#0B1120" />
                      <Text style={styles.emptyCtaText}>
                        Nhập Acc {activeGameTheme?.short}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={openVaultExcelModal}
                      style={[
                        styles.emptyCtaBtn,
                        { backgroundColor: '#10B981' },
                      ]}
                    >
                      <Ionicons name="document-text-outline" size={18} color="#0B1120" />
                      <Text style={styles.emptyCtaText}>Nhập Excel</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            }
          />
        </>
      )}

      {/* Modal Chi tiết */}
      <AccountDetailModal
        account={selectedAccount}
        allAccounts={accounts}
        phones={phones}
        visible={selectedAccount !== null}
        skinCatalog={skinCatalog}
        nowMs={nowMs}
        onClose={() => setSelectedAccountId(null)}
        onEdit={(acc) => {
          setSelectedAccountId(null);
          setFormTargetGame(acc.game);
          setEditingAccount(acc);
          setFormInitialBatchMode(false);
          setFormVisible(true);
        }}
        onDelete={handleDeleteAccount}
        onToggleSold={handleToggleSold}
        onUpdateAccountSkins={handleUpdateAccountSkins}
        onRefreshSkinCatalog={handleRefreshSkinCatalog}
        onCopyText={handleCopyText}
        onToast={showToast}
      />

      {/* Modal Thêm / Sửa (Hỗ trợ Nhập 1 Acc hoặc Nhập nhiều Acc hàng loạt không xung đột) */}
      <AccountFormModal
        visible={formVisible}
        activeGame={formTargetGame}
        existingGameAccounts={accounts}
        phones={phones}
        editingAccount={editingAccount}
        initialBatchMode={formInitialBatchMode}
        prefillSkinDraft={prefillSkinDraft}
        skinCatalog={skinCatalog}
        nowMs={nowMs}
        onClose={() => {
          setFormVisible(false);
          setEditingAccount(null);
          setFormInitialBatchMode(false);
          setPrefillSkinDraft(null);
        }}
        onSave={handleSaveAccount}
        onSaveBatch={handleSaveAccountsBatch}
        onRefreshSkinCatalog={handleRefreshSkinCatalog}
        onToast={showToast}
      />

      {/* Modal Cài đặt, Tùy biến 6 Icon, Excel / Google & Sao lưu */}
      <SettingsModal
        visible={settingsVisible}
        accounts={accounts}
        phones={phones}
        settings={settings}
        googleUser={googleUser}
        onClose={() => setSettingsVisible(false)}
        onUpdateSettings={handleUpdateSettings}
        onImportAccounts={handleImportAccounts}
        onImportExcelBundle={handleImportExcelBundle}
        onOpenGoogleLogin={() => {
          setIsFirstOnboarding(false);
          setGoogleModalVisible(true);
        }}
        onSignedOutGoogle={() => setGoogleUser(null)}
        onCheckUpdate={() => runVersionCheck(true)}
        onToast={showToast}
      />

      {/* Modal Đồng bộ 2 thiết bị (Mã Đồng Bộ / Email & Mật khẩu) */}
      <GoogleAuthModal
        visible={googleModalVisible}
        isFirstOnboarding={isFirstOnboarding}
        onSkipOrClose={async () => {
          setGoogleModalVisible(false);
          if (!settings.hasSeenAuthOnboarding) {
            await handleUpdateSettings({ ...settings, hasSeenAuthOnboarding: true });
          }
        }}
        onSignedIn={async (profile, cloudAccounts, cloudPhones) => {
          setGoogleUser(profile);
          setGoogleModalVisible(false);
          if (!settings.hasSeenAuthOnboarding) {
            await handleUpdateSettings({ ...settings, hasSeenAuthOnboarding: true });
          }
          const hasCloudData =
            (cloudAccounts && cloudAccounts.length > 0) ||
            (cloudPhones && cloudPhones.length > 0);
          if (hasCloudData) {
            await handleImportExcelBundle(
              cloudAccounts || [],
              cloudPhones || [],
              'merge'
            );
          } else if (accounts.length > 0 || phones.length > 0) {
            await performSilentAutoBackup(accounts, 'auto_change', phones);
          }
        }}
        onToast={showToast}
      />

      {/* Modal Cập nhật phiên bản & Tự động sao lưu bảo vệ dữ liệu */}
      <UpdateModal
        visible={updateModalVisible}
        manifest={updateManifest}
        hasOtaUpdate={hasOtaUpdate}
        accounts={accounts}
        phones={phones}
        googleUser={googleUser}
        onClose={() => setUpdateModalVisible(false)}
        onToast={showToast}
      />

      {/* Modal Nhập / Xuất Excel & Link Google trực tiếp cho Kho Tài khoản */}
      <Modal
        visible={vaultExcelModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setVaultExcelModalVisible(false)}
      >
        <View style={styles.excelModalBackdrop}>
          <View style={styles.excelModalCard}>
            <View style={styles.excelModalHeader}>
              <Text style={styles.excelModalTitle}>
                Excel & Link Google • {activeGameTheme?.short}
              </Text>
              <Pressable onPress={() => setVaultExcelModalVisible(false)}>
                <Ionicons name="close" size={22} color="#94A3B8" />
              </Pressable>
            </View>

            <Text style={styles.excelModalDesc}>
              Hỗ trợ đúng 6 cột: Mã Acc | Tài Khoản | MK | SĐT / Ngày Thay Số | AU Nếu Có |
              Khách Đang Góp | Gmail Đang Cầm Đợi Xoá. Khi nhập sẽ tự đồng bộ SĐT thời gian thực!
            </Text>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              <Pressable
                disabled={vaultExcelBusy}
                onPress={handleVaultImportExcelFile}
                style={[styles.excelModalBtn, { backgroundColor: '#10B981', flex: 1 }]}
              >
                <Ionicons name="folder-open-outline" size={16} color="#0B1120" />
                <Text style={styles.excelModalBtnText}>Chọn file Excel</Text>
              </Pressable>

              <Pressable
                disabled={vaultExcelBusy}
                onPress={handleVaultExportExcel}
                style={[styles.excelModalBtn, { backgroundColor: '#F59E0B', flex: 1 }]}
              >
                <Ionicons name="share-outline" size={16} color="#0B1120" />
                <Text style={styles.excelModalBtnText}>Xuất Excel</Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.excelUrlInput}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              placeholderTextColor="#475569"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={vaultGoogleUrl}
              onChangeText={setVaultGoogleUrl}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                disabled={vaultExcelBusy}
                onPress={() => handleVaultImportGoogleLink('merge')}
                style={[styles.excelModalBtn, { backgroundColor: '#38BDF8', flex: 1 }]}
              >
                {vaultExcelBusy ? (
                  <ActivityIndicator size="small" color="#0B1120" />
                ) : (
                  <Text style={styles.excelModalBtnText}>Tải & Gộp Google</Text>
                )}
              </Pressable>
              <Pressable
                disabled={vaultExcelBusy}
                onPress={() => handleVaultImportGoogleLink('replace')}
                style={styles.excelReplaceBtn}
              >
                <Text style={styles.excelReplaceText}>Ghi đè</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Thông báo Toast */}
      {toastMsg && (
        <View style={styles.toastContainer} pointerEvents="none">
          <View style={styles.toastPill}>
            <Ionicons name="checkmark-circle" size={17} color="#34D399" />
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        </View>
      )}

      {/* Màn chắn chống nhìn trộm đa nhiệm iOS */}
      {isPrivacyCurtain && (
        <View style={styles.privacyCurtain}>
          <Image
            source={getAppIconOption(settings.preferredIcon).source}
            style={{ width: 68, height: 68, borderRadius: 18 }}
          />
          <Text style={styles.privacyCurtainTitle}>Kho Acc Liên Quân</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const FilterTab: React.FC<{
  label: string;
  active: boolean;
  onPress: () => void;
}> = ({ label, active, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[styles.filterTab, active && styles.filterTabActive]}
  >
    <Text style={[styles.filterTabText, active && styles.filterTabTextActive]}>
      {label}
    </Text>
  </Pressable>
);

export default function App() {
  return (
    <SafeAreaProvider>
      <VaultApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: '#0B1120',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 14,
  },
  vaultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  backHubBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingRight: 4,
  },
  backHubText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  quickGamePillWrap: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#131C31',
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: '#1E293B',
    maxWidth: 210,
  },
  quickGameTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickGameTabText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 11,
  },
  addPrimaryText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  compactUpdateStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  compactUpdateText: {
    flex: 1,
    color: '#BAE6FD',
    fontSize: 12,
    fontWeight: '600',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    gap: 8,
  },
  filterTabs: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#131C31',
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  filterTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: '#1E293B',
  },
  filterTabText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  filterTabTextActive: {
    color: '#F8FAFC',
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 11,
  },
  sortBtnText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 52,
    paddingHorizontal: 24,
  },
  emptyIconWrap: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 7,
    textAlign: 'center',
  },
  emptyDesc: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyCtaText: {
    color: '#0B1120',
    fontSize: 14,
    fontWeight: '800',
  },
  toastContainer: {
    position: 'absolute',
    bottom: 34,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  toastText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  privacyCurtain: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0B1120',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 999,
  },
  privacyCurtainTitle: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '800',
  },
  excelModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  excelModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#131C31',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 18,
  },
  excelModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  excelModalTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  excelModalDesc: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  excelModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 11,
  },
  excelModalBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  excelUrlInput: {
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#F8FAFC',
    fontSize: 13,
    marginBottom: 10,
  },
  excelReplaceBtn: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excelReplaceText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '800',
  },
});
