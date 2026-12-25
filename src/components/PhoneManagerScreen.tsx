import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  exportPhonesOnlyToExcel,
  fetchAndParseExcelFromGoogleLink,
  pickAndParseExcelFile,
} from '../services/excelService';
import {
  GAME_LABELS,
  GameAccount,
  PhoneNumberDraft,
  PhoneNumberRecord,
  VaultSettings,
} from '../types/account';
import {
  addDaysToSimExpiryDate,
  detectVietnameseCarrier,
  getSimExpiryStatus,
  normalizePhoneDigits,
  resolvePhoneAccCount,
} from '../utils/phoneParser';
import { GarenaRecoveryModal, SimCheckQueueItem } from './GarenaRecoveryModal';

export type PhoneFilter = 'all' | 'unchecked' | 'under3' | 'full3' | 'expiring';

const MAX_ACC_PER_PHONE = 3;

interface PhoneManagerScreenProps {
  phones: PhoneNumberRecord[];
  accounts: GameAccount[];
  settings: VaultSettings;
  nowMs: number;
  initialFilter?: PhoneFilter;
  onSavePhone: (draft: PhoneNumberDraft, existingId?: string) => Promise<void>;
  onDeletePhone: (id: string) => Promise<void>;
  onImportExcelBundle: (
    importedAccounts: GameAccount[],
    importedPhones: PhoneNumberRecord[],
    mode: 'merge' | 'replace'
  ) => Promise<void>;
  onUpdateSettings: (next: VaultSettings) => Promise<void>;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export interface ComputedPhoneStatus {
  record: PhoneNumberRecord;
  linkedAccounts: GameAccount[];
  accCount: number;
  isFull: boolean;
  expiryInfo: ReturnType<typeof getSimExpiryStatus>;
}

export function computePhoneAccStatus(
  record: PhoneNumberRecord,
  accounts: GameAccount[],
  nowMs: number
): ComputedPhoneStatus {
  const normPhone = normalizePhoneDigits(record.phone);
  const linkedAccounts = accounts.filter(
    (a) => normalizePhoneDigits(a.phone) === normPhone
  );
  const accCount = resolvePhoneAccCount(record, linkedAccounts.length);
  return {
    record,
    linkedAccounts,
    accCount,
    isFull: accCount >= MAX_ACC_PER_PHONE,
    expiryInfo: getSimExpiryStatus(record.simExpiryDate, nowMs),
  };
}

function formatShortDayMonth(ts: number): string {
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

export const PhoneManagerScreen: React.FC<PhoneManagerScreenProps> = ({
  phones,
  accounts,
  settings,
  nowMs,
  initialFilter = 'all',
  onSavePhone,
  onDeletePhone,
  onImportExcelBundle,
  onUpdateSettings,
  onBack,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<PhoneFilter>(initialFilter);

  // Popup kiểm tra số lượng acc đang lưu (tối đa 3 acc: < 3 xanh lá, = 3 đỏ)
  const [checkedStatus, setCheckedStatus] = useState<ComputedPhoneStatus | null>(null);

  // Modal Thêm / Sửa SĐT
  const [formVisible, setFormVisible] = useState(false);
  const [editingPhone, setEditingPhone] = useState<PhoneNumberRecord | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [accCountInput, setAccCountInput] = useState('');
  const [expiryInput, setExpiryInput] = useState('');
  const [carrierInput, setCarrierInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const defaultSheetUrl =
    settings.googlePhoneExcelUrl ||
    settings.googleExcelSyncUrl ||
    process.env.EXPO_PUBLIC_DEFAULT_PHONE_SHEET_URL ||
    '';

  // Modal Nhập từ Link Google / File Excel
  const [googleModalVisible, setGoogleModalVisible] = useState(false);
  const [googleUrl, setGoogleUrl] = useState(defaultSheetUrl);
  const [busy, setBusy] = useState(false);
  const [garenaTarget, setGarenaTarget] = useState<ComputedPhoneStatus | null>(null);
  const [garenaQueue, setGarenaQueue] = useState<SimCheckQueueItem[]>([]);
  const [garenaQueueIndex, setGarenaQueueIndex] = useState(0);

  const handleSetCountExact = async (
    item: ComputedPhoneStatus,
    exactCount: number,
    markChecked: boolean = false
  ) => {
    const nextCount = Math.max(0, Math.min(3, exactCount));
    const checkedTs = markChecked ? Date.now() : item.record.lastCheckedAt;
    const updatedDraft: PhoneNumberDraft = {
      phone: item.record.phone,
      importedAccCount: nextCount,
      isManualCount: true,
      lastCheckedAt: checkedTs,
      lastTopUpAt: item.record.lastTopUpAt,
      simExpiryDate: item.record.simExpiryDate,
      carrier: item.record.carrier,
      note: item.record.note,
    };
    await onSavePhone(updatedDraft, item.record.id);
    if (checkedStatus && checkedStatus.record.id === item.record.id) {
      setCheckedStatus({
        ...item,
        record: {
          ...item.record,
          importedAccCount: nextCount,
          isManualCount: true,
          lastCheckedAt: checkedTs,
        },
        accCount: nextCount,
        isFull: nextCount >= MAX_ACC_PER_PHONE,
      });
    }
    onToast(`Đã cập nhật ${item.record.phone}: ${nextCount}/3 acc`);
  };

  /**
   * Đánh dấu SIM đã nạp tiền -> tự động cộng +30 ngày vào ngày hết hạn và lưu mốc đã nạp.
   */
  const handleTopUpSim = async (item: ComputedPhoneStatus) => {
    const nextExpiry = addDaysToSimExpiryDate(item.record.simExpiryDate, 30, nowMs);
    const topUpTs = Date.now();
    const updatedDraft: PhoneNumberDraft = {
      phone: item.record.phone,
      importedAccCount: item.record.importedAccCount,
      isManualCount: item.record.isManualCount,
      lastCheckedAt: item.record.lastCheckedAt,
      lastTopUpAt: topUpTs,
      simExpiryDate: nextExpiry,
      carrier: item.record.carrier,
      note: item.record.note,
    };
    await onSavePhone(updatedDraft, item.record.id);
    if (checkedStatus && checkedStatus.record.id === item.record.id) {
      const nextRec: PhoneNumberRecord = {
        ...item.record,
        simExpiryDate: nextExpiry,
        lastTopUpAt: topUpTs,
      };
      setCheckedStatus(computePhoneAccStatus(nextRec, accounts, nowMs));
    }
    onToast(`Đã nạp tiền ${item.record.phone} • Hạn mới: ${nextExpiry} (+30 ngày)`);
  };

  const handleQuickAdjustCount = async (item: ComputedPhoneStatus, delta: number) => {
    await handleSetCountExact(item, item.accCount + delta, false);
  };

  const computedList = useMemo(
    () =>
      phones
        .map((p) => computePhoneAccStatus(p, accounts, nowMs))
        .sort((a, b) => {
          if (a.isFull !== b.isFull) return a.isFull ? 1 : -1;
          return a.record.phone.localeCompare(b.record.phone);
        }),
    [phones, accounts, nowMs]
  );

  const stats = useMemo(() => {
    const unchecked = computedList.filter((i) => !i.record.lastCheckedAt).length;
    const under3 = computedList.filter((i) => !i.isFull).length;
    const full3 = computedList.filter((i) => i.isFull).length;
    const urgent3Days = computedList.filter((i) => i.expiryInfo?.isUrgent3Days).length;
    const expiring = computedList.filter(
      (i) =>
        i.expiryInfo?.tone === 'soon' ||
        i.expiryInfo?.tone === 'urgent' ||
        i.expiryInfo?.tone === 'expired'
    ).length;
    return { total: computedList.length, unchecked, under3, full3, urgent3Days, expiring };
  }, [computedList]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedList.filter((item) => {
      if (filter === 'unchecked' && item.record.lastCheckedAt) return false;
      if (filter === 'under3' && item.isFull) return false;
      if (filter === 'full3' && !item.isFull) return false;
      if (
        filter === 'expiring' &&
        item.expiryInfo?.tone !== 'soon' &&
        item.expiryInfo?.tone !== 'urgent' &&
        item.expiryInfo?.tone !== 'expired'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.record.phone.toLowerCase().includes(q) ||
        item.record.carrier.toLowerCase().includes(q) ||
        item.record.simExpiryDate.toLowerCase().includes(q) ||
        (item.record.note || '').toLowerCase().includes(q)
      );
    });
  }, [computedList, filter, searchQuery]);

  /**
   * Bắt đầu chế độ kiểm tra nối tiếp trên Garena Recovery.
   * QUY TẮC: Chỉ lấy từ danh sách Kho SIM hiện có (`filteredList` thuộc `phones`),
   * ưu tiên các SIM chưa kiểm tra trước, tuyệt đối không nhảy sang Kho Acc.
   */
  const startSequentialSimCheck = () => {
    if (filteredList.length === 0) {
      onToast('Không có SIM nào trong danh sách hiện tại để kiểm tra');
      return;
    }
    const ordered = [...filteredList].sort((a, b) => {
      const aChecked = a.record.lastCheckedAt || 0;
      const bChecked = b.record.lastCheckedAt || 0;
      return aChecked - bChecked;
    });
    const queueItems: SimCheckQueueItem[] = ordered.map((item) => ({
      id: item.record.id,
      phone: item.record.phone,
      currentCount: item.accCount,
    }));
    setGarenaTarget(null);
    setGarenaQueue(queueItems);
    setGarenaQueueIndex(0);
  };

  const advanceSimQueue = (completedToast?: string) => {
    if (garenaQueueIndex + 1 < garenaQueue.length) {
      setGarenaQueueIndex((idx) => idx + 1);
    } else {
      const total = garenaQueue.length;
      setGarenaQueue([]);
      setGarenaQueueIndex(0);
      onToast(completedToast || `Đã hoàn tất kiểm tra nối tiếp ${total} SIM trong kho!`);
    }
  };

  const openAddModal = () => {
    setEditingPhone(null);
    setPhoneInput('');
    setAccCountInput('');
    setExpiryInput('');
    setCarrierInput('');
    setNoteInput('');
    setFormVisible(true);
  };

  const openEditModal = (record: PhoneNumberRecord) => {
    setEditingPhone(record);
    setPhoneInput(record.phone);
    setAccCountInput(
      record.importedAccCount !== undefined ? String(record.importedAccCount) : ''
    );
    setExpiryInput(record.simExpiryDate || '');
    setCarrierInput(record.carrier || '');
    setNoteInput(record.note || '');
    setFormVisible(true);
  };

  const handleSaveForm = async () => {
    const cleanPhone = normalizePhoneDigits(phoneInput);
    if (!cleanPhone || cleanPhone.length < 8) {
      onToast('Vui lòng nhập số điện thoại hợp lệ');
      return;
    }
    const parsedCount = parseInt(accCountInput.replace(/\D/g, ''), 10);
    const carrier = carrierInput.trim() || detectVietnameseCarrier(cleanPhone);

    await onSavePhone(
      {
        phone: cleanPhone,
        importedAccCount:
          accCountInput.trim() !== '' && Number.isFinite(parsedCount)
            ? parsedCount
            : undefined,
        isManualCount: accCountInput.trim() !== '' && Number.isFinite(parsedCount),
        simExpiryDate: expiryInput.trim(),
        carrier,
        note: noteInput.trim() || undefined,
      },
      editingPhone?.id
    );
    setFormVisible(false);
  };

  const handleImportExcelFile = async () => {
    try {
      setBusy(true);
      const parsed = await pickAndParseExcelFile('lienquan');
      if (!parsed) return;
      if (parsed.phones.length === 0 && parsed.accounts.length === 0) {
        onToast('Không tìm thấy dữ liệu SĐT hoặc Tài khoản hợp lệ');
        return;
      }
      await onImportExcelBundle(parsed.accounts, parsed.phones, 'merge');
      onToast(
        `Đã nhập ${parsed.phones.length} SĐT${parsed.accounts.length > 0 ? ` & ${parsed.accounts.length} Acc` : ''} từ Excel!`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi đọc file Excel');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncFromSpecificGoogleUrl = async (
    targetUrl: string,
    mode: 'merge' | 'replace'
  ) => {
    if (!targetUrl.trim()) {
      onToast('Vui lòng dán link Google Sheets / Drive chứa file Excel');
      return;
    }
    try {
      setBusy(true);
      const parsed = await fetchAndParseExcelFromGoogleLink(targetUrl.trim(), 'lienquan');
      await onUpdateSettings({
        ...settings,
        googlePhoneExcelUrl: targetUrl.trim(),
      });
      await onImportExcelBundle(parsed.accounts, parsed.phones, mode);
      setGoogleModalVisible(false);
      onToast(
        `Đồng bộ Google xong: ${parsed.phones.length} SĐT${parsed.accounts.length > 0 ? `, ${parsed.accounts.length} Acc` : ''}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không tải được file Excel từ Google');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncGoogleLink = async (mode: 'merge' | 'replace') => {
    await handleSyncFromSpecificGoogleUrl(googleUrl, mode);
  };

  const handleExportExcel = async () => {
    try {
      setBusy(true);
      await exportPhonesOnlyToExcel(phones, accounts);
      onToast('Đã xuất file Excel Số điện thoại đúng mẫu Google!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi xuất file Excel');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (record: PhoneNumberRecord) => {
    if (Platform.OS === 'web') {
      if (globalThis.confirm(`Xóa SĐT ${record.phone} khỏi danh sách SIM?`)) {
        void onDeletePhone(record.id);
      }
      return;
    }
    Alert.alert(
      'Xóa số điện thoại',
      `Xóa SĐT "${record.phone}" khỏi danh sách quản lý SIM? (Tài khoản trong Kho vẫn được giữ nguyên)`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa',
          style: 'destructive',
          onPress: () => {
            void onDeletePhone(record.id);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Thanh đỉnh */}
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color="#38BDF8" />
          <Text style={styles.backText}>Kho</Text>
        </Pressable>

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle}>Số Điện Thoại (SIM)</Text>
          <Text style={styles.headerSub}>
            Chạm vào SĐT để kiểm tra số acc (tối đa 3)
          </Text>
        </View>

        <Pressable onPress={openAddModal} style={styles.addBtn}>
          <Ionicons name="add" size={18} color="#0B1120" />
          <Text style={styles.addBtnText}>Thêm</Text>
        </Pressable>
      </View>

      {/* Hàng nút Excel & Link Google */}
      <View style={styles.excelActionsRow}>
        <Pressable
          disabled={busy}
          onPress={handleImportExcelFile}
          style={styles.excelActionBtn}
        >
          <Ionicons name="document-outline" size={15} color="#34D399" />
          <Text style={[styles.excelActionText, { color: '#34D399' }]}>Nhập Excel</Text>
        </Pressable>

        <Pressable
          disabled={busy}
          onPress={() => setGoogleModalVisible(true)}
          style={styles.excelActionBtn}
        >
          <Ionicons name="logo-google" size={14} color="#38BDF8" />
          <Text style={[styles.excelActionText, { color: '#38BDF8' }]}>Link Google</Text>
        </Pressable>

        <Pressable
          disabled={busy}
          onPress={handleExportExcel}
          style={styles.excelActionBtn}
        >
          <Ionicons name="share-outline" size={15} color="#F59E0B" />
          <Text style={[styles.excelActionText, { color: '#F59E0B' }]}>Xuất Excel</Text>
        </Pressable>
      </View>

      {/* Cảnh báo khẩn khi có SIM đang ở 3 ngày cuối cùng / quá hạn */}
      {stats.urgent3Days > 0 && (
        <Pressable
          onPress={() => setFilter('expiring')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: 'rgba(239, 68, 68, 0.14)',
            borderWidth: 1,
            borderColor: 'rgba(239, 68, 68, 0.48)',
            marginHorizontal: 14,
            marginBottom: 9,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 11,
          }}
        >
          <Ionicons name="notifications-outline" size={17} color="#F87171" />
          <Text style={{ flex: 1, color: '#FECACA', fontSize: 12, fontWeight: '800' }}>
            Cảnh báo 3 ngày cuối: {stats.urgent3Days} SIM sắp/đã hết hạn! Bấm &quot;Đã nạp +30d&quot; sau khi nạp tiền.
          </Text>
        </Pressable>
      )}

      {/* Nút Kiểm tra nối tiếp toàn bộ Kho SIM trên Garena Recovery */}
      {filteredList.length > 0 && (
        <Pressable
          onPress={startSequentialSimCheck}
          style={({ pressed }) => [
            {
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              borderWidth: 1,
              borderColor: 'rgba(56, 189, 248, 0.45)',
              marginHorizontal: 14,
              marginBottom: 9,
              paddingVertical: 10,
              borderRadius: 11,
            },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="flash" size={16} color="#38BDF8" />
          <Text style={{ color: '#BAE6FD', fontSize: 12, fontWeight: '800' }}>
            Check nối tiếp Kho SIM ({filteredList.length} số • Tự điền & tự đọc kết quả)
          </Text>
        </Pressable>
      )}

      {/* Tìm kiếm */}
      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={17} color="#64748B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Tìm số điện thoại, nhà mạng, ngày hết hạn..."
          placeholderTextColor="#64748B"
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searchQuery !== '' && (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color="#64748B" />
          </Pressable>
        )}
      </View>

      {/* Bộ lọc trạng thái SIM */}
      <View style={{ maxHeight: 42 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <PhoneFilterChip
            label={`Tất cả (${stats.total})`}
            active={filter === 'all'}
            color="#38BDF8"
            onPress={() => setFilter('all')}
          />
          <PhoneFilterChip
            label={`Chưa check (${stats.unchecked})`}
            active={filter === 'unchecked'}
            color="#A855F7"
            onPress={() => setFilter('unchecked')}
          />
          <PhoneFilterChip
            label={`Dưới 3 acc (${stats.under3})`}
            active={filter === 'under3'}
            color="#10B981"
            onPress={() => setFilter('under3')}
          />
          <PhoneFilterChip
            label={`Đủ 3 acc (${stats.full3})`}
            active={filter === 'full3'}
            color="#EF4444"
            onPress={() => setFilter('full3')}
          />
          <PhoneFilterChip
            label={`Sắp/Hết hạn (${stats.expiring})`}
            active={filter === 'expiring'}
            color="#F59E0B"
            onPress={() => setFilter('expiring')}
          />
        </ScrollView>
      </View>

      {/* Danh sách SĐT */}
      <FlatList
        data={filteredList}
        keyExtractor={(item) => item.record.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const { record, accCount, isFull, expiryInfo } = item;
          const statusColor = isFull ? '#EF4444' : '#10B981';
          const isUrgentOrExpired =
            expiryInfo?.tone === 'expired' || expiryInfo?.tone === 'urgent';
          const showQuickTopUp =
            isUrgentOrExpired || expiryInfo?.tone === 'soon';

          return (
            <Pressable
              onPress={() => setCheckedStatus(item)}
              style={({ pressed }) => [
                styles.phoneCard,
                { borderColor: isFull ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.32)' },
                pressed && { backgroundColor: '#17233B' },
              ]}
            >
              <View style={styles.cardTopRow}>
                {/* Huy hiệu số lượng acc: < 3 xanh lá, >= 3 đỏ */}
                <View
                  style={[
                    styles.accCountBadge,
                    {
                      backgroundColor: isFull
                        ? 'rgba(239, 68, 68, 0.16)'
                        : 'rgba(16, 185, 129, 0.16)',
                      borderColor: statusColor,
                    },
                  ]}
                >
                  <Text style={[styles.accCountBig, { color: statusColor }]}>
                    {accCount}
                  </Text>
                  <Text style={[styles.accCountMax, { color: statusColor }]}>
                    /{MAX_ACC_PER_PHONE} acc
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <View style={styles.phoneNumRow}>
                    <Text style={styles.phoneNumText}>{record.phone}</Text>
                    <Pressable
                      hitSlop={8}
                      onPress={async (e) => {
                        e.stopPropagation();
                        await Clipboard.setStringAsync(record.phone);
                        onToast(`Đã sao chép ${record.phone}`);
                      }}
                    >
                      <Ionicons name="copy-outline" size={15} color="#94A3B8" />
                    </Pressable>
                  </View>

                  <View style={styles.metaPillsRow}>
                    {record.carrier !== '' && (
                      <View style={styles.carrierPill}>
                        <Ionicons name="cellular-outline" size={11} color="#38BDF8" />
                        <Text style={styles.carrierText}>{record.carrier}</Text>
                      </View>
                    )}

                    {expiryInfo && (
                      <View
                        style={[
                          styles.expiryPill,
                          isUrgentOrExpired && styles.expiryExpired,
                          expiryInfo.tone === 'soon' && styles.expirySoon,
                        ]}
                      >
                        <Ionicons
                          name={isUrgentOrExpired ? 'alert-circle-outline' : 'calendar-outline'}
                          size={11}
                          color={
                            isUrgentOrExpired
                              ? '#F87171'
                              : expiryInfo.tone === 'soon'
                                ? '#FBBF24'
                                : '#94A3B8'
                          }
                        />
                        <Text
                          style={[
                            styles.expiryText,
                            isUrgentOrExpired && { color: '#FCA5A5', fontWeight: '800' },
                            expiryInfo.tone === 'soon' && { color: '#FDE68A' },
                          ]}
                        >
                          {expiryInfo.text}
                        </Text>
                      </View>
                    )}

                    {record.lastTopUpAt && (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 3,
                          backgroundColor: 'rgba(16, 185, 129, 0.14)',
                          borderWidth: 1,
                          borderColor: 'rgba(16, 185, 129, 0.35)',
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: 6,
                        }}
                      >
                        <Ionicons name="checkmark-circle" size={11} color="#34D399" />
                        <Text style={{ color: '#6EE7B7', fontSize: 10, fontWeight: '700' }}>
                          Đã nạp {formatShortDayMonth(record.lastTopUpAt)}
                        </Text>
                      </View>
                    )}
                  </View>

                  {showQuickTopUp && (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleTopUpSim(item);
                      }}
                      style={{
                        alignSelf: 'flex-start',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        marginTop: 7,
                        backgroundColor: 'rgba(16, 185, 129, 0.18)',
                        borderWidth: 1,
                        borderColor: '#10B981',
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 8,
                      }}
                    >
                      <Ionicons name="cash-outline" size={13} color="#34D399" />
                      <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '800' }}>
                        Đã nạp tiền (+30 ngày)
                      </Text>
                    </Pressable>
                  )}
                </View>

                <View style={styles.rowActions}>
                  <Pressable
                    hitSlop={8}
                    onPress={(e) => {
                      e.stopPropagation();
                      setGarenaTarget(item);
                    }}
                    style={[styles.smallIconBtn, { marginRight: 6 }]}
                  >
                    <Ionicons name="shield-checkmark-outline" size={16} color="#38BDF8" />
                  </Pressable>
                  <Pressable
                    hitSlop={8}
                    onPress={(e) => {
                      e.stopPropagation();
                      openEditModal(record);
                    }}
                    style={styles.smallIconBtn}
                  >
                    <Ionicons name="create-outline" size={16} color="#94A3B8" />
                  </Pressable>
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIcon}>
              <Ionicons name="phone-portrait-outline" size={34} color="#10B981" />
            </View>
            <Text style={styles.emptyTitle}>
              {phones.length === 0
                ? 'Chưa có danh sách Số điện thoại (SIM)'
                : 'Không tìm thấy số điện thoại phù hợp'}
            </Text>
            <Text style={styles.emptyDesc}>
              Nhập từ file Excel (.xlsx) hoặc dán link Google Sheets/Drive chứa danh sách SIM của
              bạn. Các số điện thoại bên ngoài trên tài khoản sẽ KHÔNG bị tự thêm vào đây.
            </Text>
            {phones.length === 0 && (
              <View style={styles.emptyBtnsRow}>
                {defaultSheetUrl !== '' && (
                  <Pressable
                    disabled={busy}
                    onPress={() => handleSyncFromSpecificGoogleUrl(defaultSheetUrl, 'merge')}
                    style={styles.emptyPrimaryBtn}
                  >
                    <Text style={styles.emptyPrimaryText}>
                      {busy ? 'Đang tải...' : 'Tải từ Link Google đã gắn'}
                    </Text>
                  </Pressable>
                )}
                <Pressable onPress={handleImportExcelFile} style={styles.emptySecondaryBtn}>
                  <Text style={styles.emptySecondaryText}>Nhập từ Excel</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
      />

      {/* POPUP KIỂM TRA SỐ ACC ĐANG LƯU KHI BẤM VÀO SĐT (CHỈ HIỂN THỊ SỐ ĐẬM + MÀU XANH/ĐỎ) */}
      <Modal
        visible={checkedStatus !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setCheckedStatus(null)}
      >
        <Pressable
          style={styles.checkBackdrop}
          onPress={() => setCheckedStatus(null)}
        >
          {checkedStatus && (
            <Pressable style={styles.checkCard} onPress={() => {}}>
              <Text style={styles.checkPhoneTitle}>{checkedStatus.record.phone}</Text>

              <View
                style={[
                  styles.bigCountCircle,
                  {
                    backgroundColor: checkedStatus.isFull
                      ? 'rgba(239, 68, 68, 0.16)'
                      : 'rgba(16, 185, 129, 0.16)',
                    borderColor: checkedStatus.isFull ? '#EF4444' : '#10B981',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.bigCountNum,
                    { color: checkedStatus.isFull ? '#EF4444' : '#10B981' },
                  ]}
                >
                  {checkedStatus.accCount}
                </Text>
              </View>

              <Text
                style={[
                  styles.checkRuleHint,
                  { color: checkedStatus.isFull ? '#FCA5A5' : '#6EE7B7' },
                ]}
              >
                {checkedStatus.isFull
                  ? `Đã đạt tối đa (${checkedStatus.accCount}/${MAX_ACC_PER_PHONE} acc)`
                  : `Đang lưu ${checkedStatus.accCount}/${MAX_ACC_PER_PHONE} acc`}
              </Text>

              <View style={styles.quickAdjustRow}>
                <Pressable
                  onPress={() => handleQuickAdjustCount(checkedStatus, -1)}
                  style={styles.quickAdjustBtn}
                >
                  <Ionicons name="remove" size={16} color="#CBD5E1" />
                  <Text style={styles.quickAdjustText}>-1</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleQuickAdjustCount(checkedStatus, 1)}
                  style={styles.quickAdjustBtn}
                >
                  <Ionicons name="add" size={16} color="#34D399" />
                  <Text style={[styles.quickAdjustText, { color: '#34D399' }]}>+1</Text>
                </Pressable>
              </View>

              {checkedStatus.linkedAccounts.length > 0 && (
                <View style={styles.linkedList}>
                  {checkedStatus.linkedAccounts.map((acc) => (
                    <View key={acc.id} style={styles.linkedRow}>
                      <Text style={styles.linkedStt}>#{acc.stt}</Text>
                      <Text style={styles.linkedGame}>{GAME_LABELS[acc.game].short}</Text>
                      <Text style={styles.linkedUser} numberOfLines={1}>
                        {acc.username}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              <Pressable
                onPress={() => void handleTopUpSim(checkedStatus)}
                style={[
                  styles.garenaCheckWideBtn,
                  { backgroundColor: '#10B981', marginBottom: 8 },
                ]}
              >
                <Ionicons name="cash-outline" size={16} color="#0B1120" />
                <Text style={styles.garenaCheckWideText}>
                  Đã nạp tiền (+30 ngày)
                  {checkedStatus.record.lastTopUpAt
                    ? ` • Đã nạp ${formatShortDayMonth(checkedStatus.record.lastTopUpAt)}`
                    : ''}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  const target = checkedStatus;
                  setCheckedStatus(null);
                  setGarenaTarget(target);
                }}
                style={styles.garenaCheckWideBtn}
              >
                <Ionicons name="globe-outline" size={16} color="#0B1120" />
                <Text style={styles.garenaCheckWideText}>
                  Check trên Garena Recovery
                </Text>
              </Pressable>

              <View style={styles.checkModalBtns}>
                <Pressable
                  onPress={() => {
                    const rec = checkedStatus.record;
                    setCheckedStatus(null);
                    openEditModal(rec);
                  }}
                  style={styles.checkEditBtn}
                >
                  <Text style={styles.checkEditText}>Sửa SĐT</Text>
                </Pressable>
                <Pressable
                  onPress={() => setCheckedStatus(null)}
                  style={styles.checkCloseBtn}
                >
                  <Text style={styles.checkCloseText}>Đóng</Text>
                </Pressable>
              </View>
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* MODAL THÊM / SỬA SỐ ĐIỆN THOẠI */}
      <Modal
        visible={formVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFormVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.formSheet}>
            <View style={styles.formHeader}>
              <Text style={styles.formTitle}>
                {editingPhone ? 'Cập nhật Số điện thoại' : 'Thêm Số điện thoại (SIM)'}
              </Text>
              <Pressable onPress={() => setFormVisible(false)}>
                <Ionicons name="close" size={22} color="#94A3B8" />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Số điện thoại *</Text>
            <TextInput
              style={styles.input}
              placeholder="VD: 0935099123"
              placeholderTextColor="#475569"
              keyboardType="phone-pad"
              value={phoneInput}
              onChangeText={(t) => {
                setPhoneInput(t);
                const autoCarrier = detectVietnameseCarrier(t);
                if (autoCarrier && !carrierInput.trim()) {
                  setCarrierInput(autoCarrier);
                }
              }}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Nhà mạng</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Viettel / Mobi..."
                  placeholderTextColor="#475569"
                  value={carrierInput}
                  onChangeText={setCarrierInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Tổng acc (nếu chưa nhập kho)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0 - 3"
                  placeholderTextColor="#475569"
                  keyboardType="number-pad"
                  value={accCountInput}
                  onChangeText={(t) => setAccCountInput(t.replace(/\D/g, ''))}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Ngày hết hạn SIM</Text>
            <TextInput
              style={styles.input}
              placeholder="VD: 28/12/2026"
              placeholderTextColor="#475569"
              value={expiryInput}
              onChangeText={setExpiryInput}
            />

            <Text style={styles.inputLabel}>Ghi chú</Text>
            <TextInput
              style={styles.input}
              placeholder="Khay SIM / ghi chú..."
              placeholderTextColor="#475569"
              value={noteInput}
              onChangeText={setNoteInput}
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              {editingPhone && (
                <Pressable
                  onPress={() => {
                    const target = editingPhone;
                    setFormVisible(false);
                    confirmDelete(target);
                  }}
                  style={styles.deleteSimBtn}
                >
                  <Ionicons name="trash-outline" size={18} color="#EF4444" />
                </Pressable>
              )}
              <Pressable onPress={handleSaveForm} style={[styles.saveSimBtn, { flex: 1 }]}>
                <Text style={styles.saveSimText}>Lưu Số Điện Thoại</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL ĐỒNG BỘ FILE EXCEL TỪ LINK GOOGLE SHEETS / DRIVE */}
      <Modal
        visible={googleModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setGoogleModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.formSheet}>
            <View style={styles.formHeader}>
              <Text style={styles.formTitle}>Nhập Excel từ Link Google</Text>
              <Pressable onPress={() => setGoogleModalVisible(false)}>
                <Ionicons name="close" size={22} color="#94A3B8" />
              </Pressable>
            </View>

            <Text style={styles.googleHelper}>
              Dán link Google Sheets hoặc Google Drive chứa file Excel (nhớ bật quyền &quot;Bất kỳ
              ai có đường liên kết&quot;). App sẽ tự đọc cả sheet SĐT (`Số điện thoại`, `Tổng acc
              đang lưu`, `Ngày hết hạn sim`, `Nhà mạng`) và sheet Tài khoản.
            </Text>

            <TextInput
              style={styles.input}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              placeholderTextColor="#475569"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={googleUrl}
              onChangeText={setGoogleUrl}
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                disabled={busy}
                onPress={() => handleSyncGoogleLink('merge')}
                style={[styles.saveSimBtn, { flex: 1, backgroundColor: '#38BDF8' }]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="#0B1120" />
                ) : (
                  <Text style={styles.saveSimText}>Gộp từ Link Google</Text>
                )}
              </Pressable>
              <Pressable
                disabled={busy}
                onPress={() => handleSyncGoogleLink('replace')}
                style={styles.replaceSimBtn}
              >
                <Text style={styles.replaceSimText}>Ghi đè</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {/* TRÌNH WEBVIEW MỞ GARENA RECOVERY (KIỂM TRA LẺ HOẶC NỐI TIẾP TRONG KHO SIM) */}
      <GarenaRecoveryModal
        visible={garenaTarget !== null || garenaQueue.length > 0}
        phone={garenaTarget?.record.phone || ''}
        currentCount={garenaTarget?.accCount ?? 0}
        queue={garenaQueue.length > 0 ? garenaQueue : undefined}
        queueIndex={garenaQueueIndex}
        onSelectCount={async (cnt, phoneId) => {
          if (garenaQueue.length > 0 && phoneId) {
            const targetItem = computedList.find((c) => c.record.id === phoneId);
            if (targetItem) {
              await handleSetCountExact(targetItem, cnt, true);
            }
            advanceSimQueue();
          } else if (garenaTarget) {
            await handleSetCountExact(garenaTarget, cnt, true);
          }
        }}
        onSkipQueueItem={() => advanceSimQueue('Đã đi hết danh sách SIM trong hàng đợi')}
        onClose={() => {
          setGarenaTarget(null);
          setGarenaQueue([]);
          setGarenaQueueIndex(0);
        }}
        onToast={onToast}
      />
    </View>
  );
};

const PhoneFilterChip: React.FC<{
  label: string;
  active: boolean;
  color: string;
  onPress: () => void;
}> = ({ label, active, color, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.filterChip,
      active && { borderColor: color, backgroundColor: '#1E293B' },
    ]}
  >
    <Text style={[styles.filterChipText, active && { color }]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 64,
  },
  backText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '900',
  },
  headerSub: {
    color: '#64748B',
    fontSize: 11,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#10B981',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  addBtnText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  excelActionsRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 8,
    marginBottom: 10,
  },
  excelActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 9,
    borderRadius: 11,
  },
  excelActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    marginHorizontal: 14,
    paddingHorizontal: 11,
    height: 40,
    gap: 8,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  filterRow: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    gap: 7,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  filterChipText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    padding: 14,
    paddingTop: 6,
    paddingBottom: 40,
  },
  phoneCard: {
    backgroundColor: '#131C31',
    borderRadius: 15,
    borderWidth: 1.2,
    padding: 13,
    marginBottom: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  accCountBadge: {
    width: 60,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accCountBig: {
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 22,
  },
  accCountMax: {
    fontSize: 10,
    fontWeight: '800',
  },
  phoneNumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  phoneNumText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metaPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  carrierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  carrierText: {
    color: '#BAE6FD',
    fontSize: 11,
    fontWeight: '700',
  },
  expiryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0B1120',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  expirySoon: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  expiryExpired: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  expiryText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  smallIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#0B1120',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 22,
  },
  emptyIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyDesc: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  emptyBtnsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyPrimaryBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptyPrimaryText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  emptySecondaryBtn: {
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptySecondaryText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  checkBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  checkCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#131C31',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#1E293B',
    padding: 22,
    alignItems: 'center',
  },
  checkPhoneTitle: {
    color: '#CBD5E1',
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginBottom: 16,
  },
  bigCountCircle: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  bigCountNum: {
    fontSize: 52,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  checkRuleHint: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 12,
  },
  quickAdjustRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  quickAdjustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  quickAdjustText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '800',
  },
  linkedList: {
    width: '100%',
    backgroundColor: '#0B1120',
    borderRadius: 12,
    padding: 10,
    gap: 6,
    marginBottom: 16,
  },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  linkedStt: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '800',
  },
  linkedGame: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  linkedUser: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  checkModalBtns: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  garenaCheckWideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    width: '100%',
    backgroundColor: '#38BDF8',
    paddingVertical: 11,
    borderRadius: 11,
    marginBottom: 10,
  },
  garenaCheckWideText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  checkEditBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
  },
  checkEditText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  checkCloseBtn: {
    flex: 1,
    backgroundColor: '#38BDF8',
    paddingVertical: 11,
    borderRadius: 11,
    alignItems: 'center',
  },
  checkCloseText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.8)',
    justifyContent: 'flex-end',
  },
  formSheet: {
    backgroundColor: '#131C31',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 18,
    paddingBottom: 34,
  },
  formHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  formTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
  },
  inputLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  input: {
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#F8FAFC',
    fontSize: 14,
    marginBottom: 12,
  },
  deleteSimBtn: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  saveSimBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveSimText: {
    color: '#0B1120',
    fontSize: 14,
    fontWeight: '800',
  },
  replaceSimBtn: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replaceSimText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '800',
  },
  googleHelper: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
});
