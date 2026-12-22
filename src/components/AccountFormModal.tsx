import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { summarizeAccountSkins } from '../services/skinCatalogService';
import {
  AccountDraft,
  GAME_LABELS,
  GameAccount,
  GameSkinItem,
  GameType,
  PhoneNumberRecord,
} from '../types/account';
import { parseBatchAccountsText } from '../utils/batchAccountParser';
import {
  getPhoneChangeStatus,
  normalizeChangeDate,
  normalizePhoneDigits,
  parseRichPhoneField,
  resolvePhoneAccCount,
} from '../utils/phoneParser';
import { parseSmartAccountText } from '../utils/smartPaste';
import { generateTotp } from '../utils/totp';
import { SkinPickerModal } from './SkinPickerModal';

interface AccountFormModalProps {
  visible: boolean;
  activeGame: GameType;
  existingGameAccounts: GameAccount[];
  phones?: PhoneNumberRecord[];
  editingAccount: GameAccount | null;
  initialBatchMode?: boolean;
  prefillSkinDraft?: { ownedSkinIds: string[]; reportedTotalSkins?: number } | null;
  skinCatalog: GameSkinItem[];
  nowMs: number;
  onClose: () => void;
  onSave: (draft: AccountDraft, existingId?: string) => void;
  onSaveBatch: (drafts: AccountDraft[]) => void;
  onRefreshSkinCatalog: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const AccountFormModal: React.FC<AccountFormModalProps> = ({
  visible,
  activeGame,
  existingGameAccounts,
  phones = [],
  editingAccount,
  initialBatchMode = false,
  prefillSkinDraft,
  skinCatalog,
  nowMs,
  onClose,
  onSave,
  onSaveBatch,
  onRefreshSkinCatalog,
  onToast,
}) => {
  const [entryMode, setEntryMode] = useState<'single' | 'batch'>('single');
  const [batchRawText, setBatchRawText] = useState('');
  const [autoResolveSttConflict, setAutoResolveSttConflict] = useState(true);
  const [skipDuplicateUsername, setSkipDuplicateUsername] = useState(false);

  const [game, setGame] = useState<GameType>(activeGame);
  const [sttText, setSttText] = useState('');
  const [sttTag, setSttTag] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneChangeDate, setPhoneChangeDate] = useState('');
  const [phoneHolder, setPhoneHolder] = useState('');
  const [installmentNote, setInstallmentNote] = useState('');
  const [email, setEmail] = useState('');
  const [authenticatorSecret, setAuthenticatorSecret] = useState('');
  const [ownedSkinIds, setOwnedSkinIds] = useState<string[]>([]);
  const [reportedTotalSkinsText, setReportedTotalSkinsText] = useState('');
  const [skinPickerVisible, setSkinPickerVisible] = useState(false);
  const [isSold, setIsSold] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showSmartBox, setShowSmartBox] = useState(false);
  const [smartRawText, setSmartRawText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Tính STT gợi ý tiếp theo cho game đang chọn
  const suggestedNextStt = useMemo(() => {
    const sameGame = existingGameAccounts.filter((a) => a.game === game);
    if (sameGame.length === 0) return 1;
    const maxStt = sameGame.reduce((max, item) => (item.stt > max ? item.stt : max), 0);
    return maxStt + 1;
  }, [existingGameAccounts, game]);

  useEffect(() => {
    if (editingAccount) {
      setEntryMode('single');
      setGame(editingAccount.game);
      setSttText(String(editingAccount.stt));
      setSttTag(editingAccount.sttTag || '');
      setUsername(editingAccount.username);
      setPassword(editingAccount.password);
      setPhone(editingAccount.phone);
      setPhoneChangeDate(editingAccount.phoneChangeDate || '');
      setPhoneHolder(editingAccount.phoneHolder || '');
      setInstallmentNote(editingAccount.installmentNote || '');
      setEmail(editingAccount.email);
      setAuthenticatorSecret(editingAccount.authenticatorSecret);
      setOwnedSkinIds(editingAccount.ownedSkinIds || []);
      setReportedTotalSkinsText(
        editingAccount.reportedTotalSkins ? String(editingAccount.reportedTotalSkins) : ''
      );
      setIsSold(editingAccount.isSold);
    } else {
      setEntryMode(initialBatchMode ? 'batch' : 'single');
      setBatchRawText('');
      setAutoResolveSttConflict(true);
      setSkipDuplicateUsername(false);
      setGame(activeGame);
      setSttText('');
      setSttTag('');
      setUsername('');
      setPassword('');
      setPhone('');
      setPhoneChangeDate('');
      setPhoneHolder('');
      setInstallmentNote('');
      setEmail('');
      setAuthenticatorSecret('');
      setOwnedSkinIds(prefillSkinDraft?.ownedSkinIds || []);
      setReportedTotalSkinsText(
        prefillSkinDraft?.reportedTotalSkins ? String(prefillSkinDraft.reportedTotalSkins) : ''
      );
      setIsSold(false);
    }
    setShowSmartBox(false);
    setSmartRawText('');
    setErrorMsg('');
  }, [editingAccount, initialBatchMode, prefillSkinDraft, activeGame, visible]);

  // Kiểm tra trùng STT trong cùng 1 game để cảnh báo sớm tránh tìm nhầm
  const parsedSttNum = parseInt(sttText.trim(), 10);
  const duplicateSttAccount = useMemo(() => {
    if (!Number.isFinite(parsedSttNum)) return null;
    return (
      existingGameAccounts.find(
        (a) =>
          a.game === game &&
          a.stt === parsedSttNum &&
          a.id !== editingAccount?.id
      ) || null
    );
  }, [existingGameAccounts, game, parsedSttNum, editingAccount]);

  const applyParsedFields = (raw: string) => {
    const parsed = parseSmartAccountText(raw);
    let count = 0;
    if (parsed.stt !== undefined) {
      setSttText(String(parsed.stt));
      count++;
    }
    if (parsed.username) {
      setUsername(parsed.username);
      count++;
    }
    if (parsed.password) {
      setPassword(parsed.password);
      count++;
    }
    if (parsed.phone) {
      setPhone(parsed.phone);
      count++;
    }
    if (parsed.phoneChangeDate) {
      setPhoneChangeDate(parsed.phoneChangeDate);
      count++;
    }
    if (parsed.email) {
      setEmail(parsed.email);
      count++;
    }
    if (parsed.authenticatorSecret) {
      setAuthenticatorSecret(parsed.authenticatorSecret);
      count++;
    }
    return count;
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (!clip.trim()) {
        onToast('Bộ nhớ tạm (Clipboard) đang trống');
        return;
      }
      const filled = applyParsedFields(clip);
      if (filled > 0) {
        onToast(`Đã tự động điền ${filled} trường từ Clipboard`);
        setShowSmartBox(false);
      } else {
        onToast('Không nhận diện được định dạng trong Clipboard');
      }
    } catch {
      setShowSmartBox(true);
    }
  };

  const parsedBatchItems = useMemo(() => {
    if (entryMode !== 'batch' || !batchRawText.trim()) return [];
    return parseBatchAccountsText(batchRawText, game, existingGameAccounts);
  }, [entryMode, batchRawText, game, existingGameAccounts]);

  const finalBatchDrafts = useMemo(() => {
    return parsedBatchItems
      .filter((item) => !(skipDuplicateUsername && item.hasUsernameConflict))
      .map((item) => ({
        ...item.draft,
        stt: autoResolveSttConflict ? item.resolvedStt : item.originalStt,
      }));
  }, [parsedBatchItems, autoResolveSttConflict, skipDuplicateUsername]);

  const handleBatchSubmit = () => {
    if (finalBatchDrafts.length === 0) {
      setErrorMsg('Chưa nhận diện được tài khoản hợp lệ nào. Hãy dán danh sách theo mẫu 5 dòng!');
      return;
    }
    onSaveBatch(finalBatchDrafts);
    onClose();
  };

  const handleSubmit = () => {
    if (!editingAccount && entryMode === 'batch') {
      handleBatchSubmit();
      return;
    }
    const cleanStt = sttText.trim().replace(/[^\d]/g, '');
    const sttNumber = parseInt(cleanStt, 10);
    if (!cleanStt || !Number.isFinite(sttNumber) || sttNumber < 0) {
      setErrorMsg('Vui lòng nhập Số thứ tự (STT) hợp lệ (ví dụ: 1, 2, 15...)');
      return;
    }
    if (!username.trim()) {
      setErrorMsg('Vui lòng nhập Tài khoản');
      return;
    }
    if (!password.trim()) {
      setErrorMsg('Vui lòng nhập Mật khẩu');
      return;
    }

    const parsedPhone = parseRichPhoneField(phone);
    const finalChangeDate = phoneChangeDate.trim()
      ? normalizeChangeDate(phoneChangeDate)
      : parsedPhone.phoneChangeDate;
    const finalHolder = phoneHolder.trim() || parsedPhone.phoneHolder || '';

    const parsedReported = parseInt(reportedTotalSkinsText.trim(), 10);

    onSave(
      {
        game,
        stt: sttNumber,
        sttTag: sttTag.trim() || undefined,
        username: username.trim(),
        password: password.trim(),
        phone: parsedPhone.phone,
        phoneChangeDate: finalChangeDate,
        phoneHolder: finalHolder || undefined,
        installmentNote: installmentNote.trim() || undefined,
        email: email.trim(),
        authenticatorSecret: authenticatorSecret.trim(),
        ownedSkinIds: game === 'lienquan' ? ownedSkinIds : [],
        reportedTotalSkins:
          game === 'lienquan' && Number.isFinite(parsedReported) && parsedReported > 0
            ? parsedReported
            : undefined,
        isSold,
      },
      editingAccount?.id
    );
    onClose();
  };

  // Thống kê số acc đang lưu theo từng SĐT theo thời gian thực để gợi ý SIM < 3 acc
  const phoneUsageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of existingGameAccounts) {
      const clean = normalizePhoneDigits(acc.phone || '');
      if (/^0\d{9}$/.test(clean)) {
        map.set(clean, (map.get(clean) || 0) + 1);
      }
    }
    for (const p of phones) {
      const clean = normalizePhoneDigits(p.phone);
      const linked = map.get(clean) || 0;
      map.set(clean, resolvePhoneAccCount(p, linked));
    }
    return map;
  }, [existingGameAccounts, phones]);

  const availableGreenSims = useMemo(() => {
    return phones
      .map((p) => {
        const clean = normalizePhoneDigits(p.phone);
        const count = phoneUsageMap.get(clean) ?? 0;
        return { phone: clean, carrier: p.carrier, count };
      })
      .filter((s) => s.count < 3)
      .sort((a, b) => a.count - b.count)
      .slice(0, 12);
  }, [phones, phoneUsageMap]);

  const skinSummary = useMemo(() => {
    const parsedReported = parseInt(reportedTotalSkinsText.trim(), 10);
    return summarizeAccountSkins(
      ownedSkinIds,
      skinCatalog,
      Number.isFinite(parsedReported) ? parsedReported : undefined
    );
  }, [ownedSkinIds, skinCatalog, reportedTotalSkinsText]);

  const livePhoneSplit = parseRichPhoneField(phone);
  const currentNormPhone = livePhoneSplit.phone ? normalizePhoneDigits(livePhoneSplit.phone) : '';
  const currentPhoneLiveCount =
    currentNormPhone && /^0\d{9}$/.test(currentNormPhone)
      ? phoneUsageMap.get(currentNormPhone) ?? 0
      : null;
  const effectiveChangeDate = phoneChangeDate.trim()
    ? normalizeChangeDate(phoneChangeDate)
    : livePhoneSplit.phoneChangeDate;
  const phoneChangeStatus = effectiveChangeDate
    ? getPhoneChangeStatus(effectiveChangeDate, nowMs)
    : null;

  const previewTotp = authenticatorSecret.trim()
    ? generateTotp(authenticatorSecret, nowMs)
    : null;
  const gameTheme = GAME_LABELS[game];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerSide}>
            <Text style={styles.cancelText}>Hủy</Text>
          </Pressable>
          <Text style={styles.headerTitle}>
            {editingAccount
              ? `Sửa Acc #${editingAccount.stt}`
              : entryMode === 'batch'
                ? `Nhập nhiều Acc ${gameTheme.short}`
                : `Nhập Acc ${gameTheme.short}`}
          </Text>
          <Pressable onPress={handleSubmit} style={styles.headerSide}>
            <Text style={styles.saveText}>
              {entryMode === 'batch' && !editingAccount
                ? `Lưu (${finalBatchDrafts.length})`
                : 'Lưu'}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Chế độ Nhập 1 Acc / Nhập nhiều Acc hàng loạt */}
          {!editingAccount && (
            <View style={styles.modeSwitchWrap}>
              <Pressable
                onPress={() => {
                  setEntryMode('single');
                  setErrorMsg('');
                }}
                style={[styles.modeTab, entryMode === 'single' && styles.modeTabActive]}
              >
                <Ionicons
                  name="person-add-outline"
                  size={15}
                  color={entryMode === 'single' ? '#38BDF8' : '#64748B'}
                />
                <Text
                  style={[
                    styles.modeTabText,
                    entryMode === 'single' && styles.modeTabTextActive,
                  ]}
                >
                  Nhập 1 Acc
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setEntryMode('batch');
                  setErrorMsg('');
                }}
                style={[styles.modeTab, entryMode === 'batch' && styles.modeTabActive]}
              >
                <Ionicons
                  name="layers-outline"
                  size={15}
                  color={entryMode === 'batch' ? '#F59E0B' : '#64748B'}
                />
                <Text
                  style={[
                    styles.modeTabText,
                    entryMode === 'batch' && { color: '#FDE68A', fontWeight: '800' },
                  ]}
                >
                  Nhập nhiều Acc
                </Text>
              </Pressable>
            </View>
          )}
          {/* Nhãn Kho Game đang nhập (hoặc cho phép chuyển nhanh nếu bấm nhầm kho) */}
          <View style={styles.gameSwitchBar}>
            {(['lienquan', 'freefire'] as GameType[]).map((g) => {
              const info = GAME_LABELS[g];
              const selected = game === g;
              return (
                <Pressable
                  key={g}
                  onPress={() => setGame(g)}
                  style={[
                    styles.gameOptionBtn,
                    selected && {
                      backgroundColor: info.bgTint,
                      borderColor: info.accent,
                    },
                  ]}
                >
                  <Ionicons
                    name={g === 'lienquan' ? 'shield-half-outline' : 'flame-outline'}
                    size={16}
                    color={selected ? info.accent : '#64748B'}
                  />
                  <Text
                    style={[
                      styles.gameOptionText,
                      selected && { color: '#F8FAFC', fontWeight: '800' },
                    ]}
                  >
                    {info.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* CHẾ ĐỘ NHẬP NHIỀU TÀI KHOẢN CÙNG LÚC (THEO MẪU 5 DÒNG) */}
          {!editingAccount && entryMode === 'batch' ? (
            <View>
              <View style={styles.batchGuideCard}>
                <View style={styles.batchGuideTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.batchGuideTitle}>
                      Định dạng mẫu (lặp lại mỗi acc 5 dòng)
                    </Text>
                    <Text style={styles.batchGuideExample}>
                      1{'\n'}tk/mk{'\n'}sdt (hoặc sdt 28/12){'\n'}mail{'\n'}authen
                    </Text>
                  </View>

                  <Pressable
                    onPress={async () => {
                      const clip = await Clipboard.getStringAsync();
                      if (!clip.trim()) {
                        onToast('Clipboard đang trống');
                        return;
                      }
                      setBatchRawText(clip);
                      setErrorMsg('');
                      onToast('Đã dán danh sách vào khung nhập hàng loạt');
                    }}
                    style={styles.batchClipBtn}
                  >
                    <Ionicons name="clipboard-outline" size={16} color="#0B1120" />
                    <Text style={styles.batchClipText}>Dán Clipboard</Text>
                  </Pressable>
                </View>

                <TextInput
                  style={styles.batchTextarea}
                  multiline
                  placeholder={
                    '1\ntaikhoan1/matkhau1\n0935099123 28/12\nmail1@gmail.com\nJBSWY3DPEHPK3PXP\n2\ntaikhoan2/matkhau2\n0912345678\nmail2@gmail.com\n-'
                  }
                  placeholderTextColor="#475569"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={batchRawText}
                  onChangeText={(t) => {
                    setBatchRawText(t);
                    if (errorMsg) setErrorMsg('');
                  }}
                />

                <View style={styles.batchSwitchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.batchSwitchLabel}>
                      Tự đánh lại STT nếu trùng (chống xung đột)
                    </Text>
                    <Text style={styles.batchSwitchSub}>
                      Tự đổi sang STT trống tiếp theo nếu trùng với kho hoặc trong danh sách
                    </Text>
                  </View>
                  <Switch
                    value={autoResolveSttConflict}
                    onValueChange={setAutoResolveSttConflict}
                    trackColor={{ false: '#1E293B', true: '#10B981' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View style={[styles.batchSwitchRow, { marginTop: 8 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.batchSwitchLabel}>Bỏ qua tài khoản đã có</Text>
                    <Text style={styles.batchSwitchSub}>
                      Không nhập lại các username đã tồn tại trong {gameTheme.short}
                    </Text>
                  </View>
                  <Switch
                    value={skipDuplicateUsername}
                    onValueChange={setSkipDuplicateUsername}
                    trackColor={{ false: '#1E293B', true: '#F59E0B' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>

              {errorMsg !== '' && (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={17} color="#EF4444" />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              )}

              {/* Danh sách xem trước từng acc đã bóc tách */}
              {parsedBatchItems.length > 0 && (
                <View style={styles.batchPreviewSection}>
                  <Text style={styles.batchPreviewHeader}>
                    Xem trước: {finalBatchDrafts.length}/{parsedBatchItems.length} acc sẵn sàng
                    lưu
                  </Text>

                  {parsedBatchItems.map((item) => {
                    const skipped = skipDuplicateUsername && item.hasUsernameConflict;
                    const displayStt = autoResolveSttConflict
                      ? item.resolvedStt
                      : item.originalStt;
                    return (
                      <View
                        key={`${item.index}_${item.draft.username}`}
                        style={[
                          styles.batchItemCard,
                          skipped && { opacity: 0.45 },
                        ]}
                      >
                        <View style={styles.batchItemTop}>
                          <Text style={styles.batchItemStt}>
                            #{displayStt}
                            {autoResolveSttConflict &&
                            item.hasSttConflict &&
                            item.resolvedStt !== item.originalStt
                              ? ` (đổi từ #${item.originalStt})`
                              : ''}
                          </Text>

                          {item.hasUsernameConflict && (
                            <Text style={styles.batchDupTag}>
                              {skipped ? 'Bỏ qua (trùng TK)' : 'Trùng TK'}
                            </Text>
                          )}
                          {item.warning && (
                            <Text style={styles.batchWarnTag}>{item.warning}</Text>
                          )}
                        </View>

                        <Text style={styles.batchItemMain} numberOfLines={1}>
                          {item.draft.username} / {item.draft.password}
                        </Text>
                        <Text style={styles.batchItemMeta} numberOfLines={1}>
                          SĐT: {item.draft.phone || '—'}
                          {item.draft.phoneChangeDate
                            ? ` (${item.draft.phoneChangeDate})`
                            : ''}{' '}
                          • Mail: {item.draft.email || '—'} • 2FA:{' '}
                          {item.draft.authenticatorSecret ? 'Có' : 'Không'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}

              <Pressable
                onPress={handleBatchSubmit}
                style={({ pressed }) => [
                  styles.bottomSaveBtn,
                  { backgroundColor: '#10B981' },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="checkmark-done" size={20} color="#0B1120" />
                <Text style={styles.bottomSaveText}>
                  Lưu {finalBatchDrafts.length} tài khoản vào {gameTheme.short}
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
          {/* Thanh Dán thông minh (Smart Paste) */}
          {!editingAccount && (
            <View style={styles.smartPasteCard}>
              <View style={styles.smartPasteRow}>
                <Pressable
                  onPress={handlePasteFromClipboard}
                  style={({ pressed }) => [
                    styles.smartPasteBtn,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name="sparkles" size={16} color="#0B1120" />
                  <Text style={styles.smartPasteBtnText}>
                    Dán nhanh từ Clipboard
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setShowSmartBox((v) => !v)}
                  style={styles.smartManualToggle}
                >
                  <Text style={styles.smartManualText}>
                    {showSmartBox ? 'Ẩn ô dán' : 'Nhập đoạn mẫu'}
                  </Text>
                </Pressable>
              </View>

              {showSmartBox && (
                <View style={styles.smartBoxWrap}>
                  <TextInput
                    style={styles.smartTextarea}
                    multiline
                    placeholder={
                      'Dán nguyên đoạn khách gửi vào đây:\ntaikhoan - matkhau\n0912345678\nemail@gmail.com\nJBSWY3DPEHPK3PXP'
                    }
                    placeholderTextColor="#475569"
                    value={smartRawText}
                    onChangeText={setSmartRawText}
                  />
                  <Pressable
                    onPress={() => {
                      const count = applyParsedFields(smartRawText);
                      if (count > 0) {
                        onToast(`Đã tách thành công ${count} mục`);
                        setShowSmartBox(false);
                        setSmartRawText('');
                      }
                    }}
                    style={styles.parseApplyBtn}
                  >
                    <Text style={styles.parseApplyText}>Tự động tách vào các ô</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {errorMsg !== '' && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={17} color="#EF4444" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* SỐ THỨ TỰ (MÃ ACC) DO NGƯỜI DÙNG NHẬP */}
          <View style={styles.labelRow}>
            <Text style={styles.inputLabel}>Mã Acc (STT) *</Text>
            <Pressable
              onPress={() => {
                setSttText(String(suggestedNextStt));
                if (errorMsg) setErrorMsg('');
              }}
              style={styles.suggestSttChip}
            >
              <Text style={styles.suggestSttText}>
                Điền nhanh Mã tiếp: #{suggestedNextStt}
              </Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            <TextInput
              style={[styles.sttInput, { flex: 1.5, marginBottom: 0 }]}
              placeholder={`Mã Acc (VD: ${suggestedNextStt})`}
              placeholderTextColor="#475569"
              keyboardType="number-pad"
              value={sttText}
              onChangeText={(t) => {
                setSttText(t.replace(/[^\d]/g, ''));
                if (errorMsg) setErrorMsg('');
              }}
            />
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0, textAlign: 'center' }]}
              placeholder="Nhãn (VD: V10)"
              placeholderTextColor="#475569"
              value={sttTag}
              onChangeText={setSttTag}
            />
          </View>

          {duplicateSttAccount && (
            <View style={styles.warnBanner}>
              <Ionicons name="warning-outline" size={16} color="#F59E0B" />
              <Text style={styles.warnText}>
                STT #{parsedSttNum} đã dùng cho tài khoản "{duplicateSttAccount.username}" trong{' '}
                {gameTheme.short}. Bạn nên nhập số khác để tránh nhầm!
              </Text>
            </View>
          )}

          {/* 1. Tài khoản - Mật khẩu */}
          <Text style={styles.inputLabel}>Tài khoản *</Text>
          <TextInput
            style={styles.input}
            placeholder="Nhập tên tài khoản / ID đăng nhập"
            placeholderTextColor="#475569"
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={(t) => {
              setUsername(t);
              if (errorMsg) setErrorMsg('');
            }}
          />

          <Text style={styles.inputLabel}>Mật khẩu *</Text>
          <View style={styles.passwordInputWrap}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Nhập mật khẩu"
              placeholderTextColor="#475569"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (errorMsg) setErrorMsg('');
              }}
            />
            <Pressable
              onPress={() => setShowPassword((prev) => !prev)}
              style={styles.eyeBtn}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color="#94A3B8"
              />
            </Pressable>
          </View>

          {/* 2. SĐT / Ngày Thay Số & Chủ giữ SIM */}
          <Text style={styles.inputLabel}>
            SĐT / Ngày Thay Số (tự tách 0877462171 - Quyền 7/12)
          </Text>
          <View style={styles.phoneRow}>
            <TextInput
              style={[styles.input, { flex: 1.5, marginBottom: 0 }]}
              placeholder="VD: 0877462171 - Quyền 7/12"
              placeholderTextColor="#475569"
              keyboardType="default"
              value={phone}
              onChangeText={setPhone}
              onBlur={() => {
                const split = parseRichPhoneField(phone);
                if (split.phone) {
                  setPhone(split.phone);
                }
                if (split.phoneChangeDate && !phoneChangeDate.trim()) {
                  setPhoneChangeDate(split.phoneChangeDate);
                }
                if (split.phoneHolder && !phoneHolder.trim()) {
                  setPhoneHolder(split.phoneHolder);
                }
              }}
            />
            <TextInput
              style={[styles.input, { flex: 0.9, marginBottom: 0, textAlign: 'center' }]}
              placeholder="Ngày (7/12)"
              placeholderTextColor="#475569"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              value={phoneChangeDate}
              onChangeText={setPhoneChangeDate}
              onBlur={() => {
                if (phoneChangeDate.trim()) {
                  setPhoneChangeDate(normalizeChangeDate(phoneChangeDate));
                }
              }}
            />
          </View>

          <TextInput
            style={styles.input}
            placeholder="Người giữ số / Ghi chú SIM (VD: Quyền, A Huy, Itel, Trắng...)"
            placeholderTextColor="#475569"
            value={phoneHolder}
            onChangeText={setPhoneHolder}
          />

          {/* Chọn nhanh SIM còn dưới 3 acc theo thời gian thực */}
          {availableGreenSims.length > 0 && (
            <View style={{ marginBottom: 14, marginTop: -4 }}>
              <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
                Chọn nhanh SIM còn chỗ (&lt; 3 acc):
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {availableGreenSims.map((sim) => (
                  <Pressable
                    key={sim.phone}
                    onPress={() => {
                      setPhone(sim.phone);
                      if (sim.carrier && !phoneHolder.trim()) {
                        setPhoneHolder(sim.carrier);
                      }
                    }}
                    style={[
                      styles.simQuickChip,
                      currentNormPhone === sim.phone && styles.simQuickChipActive,
                    ]}
                  >
                    <Text style={styles.simQuickNum}>{sim.phone}</Text>
                    <Text style={styles.simQuickCount}>{sim.count}/3</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {currentPhoneLiveCount !== null && currentPhoneLiveCount >= 3 && (
            <View style={[styles.warnBanner, { borderColor: '#EF4444', backgroundColor: 'rgba(239, 68, 68, 0.14)' }]}>
              <Ionicons name="alert-circle" size={16} color="#EF4444" />
              <Text style={[styles.warnText, { color: '#FCA5A5' }]}>
                SĐT {currentNormPhone} hiện đã lưu {currentPhoneLiveCount}/3 acc (Đỏ). Hãy cân nhắc chọn SIM xanh lá còn trống!
              </Text>
            </View>
          )}

          {(livePhoneSplit.phoneChangeDate !== '' || phoneChangeStatus !== null) && (
            <View style={styles.phonePreviewPill}>
              <Ionicons name="calendar-outline" size={15} color="#FBBF24" />
              <Text style={styles.phonePreviewText}>
                SĐT: <Text style={{ color: '#F8FAFC', fontWeight: '800' }}>{livePhoneSplit.phone || phone}</Text>
                {phoneChangeStatus ? ` • ${phoneChangeStatus.statusText}` : ''}
              </Text>
            </View>
          )}

          {/* 3. Khách Đang Góp */}
          <Text style={styles.inputLabel}>Khách Đang Góp</Text>
          <TextInput
            style={styles.input}
            placeholder="Thông tin khách đang trả góp (nếu có)"
            placeholderTextColor="#475569"
            value={installmentNote}
            onChangeText={setInstallmentNote}
          />

          {/* 4. Gmail Đang Cầm Đợi Xoá / Email */}
          <Text style={styles.inputLabel}>
            {game === 'lienquan' ? 'Gmail Đang Cầm Đợi Xoá' : 'Email'}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="VD: example@gmail.com | pass 17/12 hoặc mail Quyền"
            placeholderTextColor="#475569"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
          />

          {/* 4. Authenticator */}
          <Text style={styles.inputLabel}>Authenticator (Mã Secret Key 2FA)</Text>
          <TextInput
            style={styles.input}
            placeholder="Nhập Secret Key (VD: JBSWY3DPEHPK3PXP) hoặc link otpauth://"
            placeholderTextColor="#475569"
            autoCapitalize="characters"
            autoCorrect={false}
            value={authenticatorSecret}
            onChangeText={setAuthenticatorSecret}
          />

          {previewTotp && (
            <View
              style={[
                styles.totpPreviewBox,
                !previewTotp.isValid && styles.totpPreviewError,
              ]}
            >
              {previewTotp.isValid ? (
                <>
                  <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                  <Text style={styles.totpPreviewLabel}>Mã 6 số hiện tại:</Text>
                  <Text style={styles.totpPreviewCode}>
                    {previewTotp.formattedCode}
                  </Text>
                  <Text style={styles.totpPreviewTimer}>
                    ({previewTotp.remainingSeconds}s)
                  </Text>
                </>
              ) : (
                <>
                  <Ionicons name="warning-outline" size={18} color="#EF4444" />
                  <Text style={styles.totpPreviewErrorText}>
                    {previewTotp.error || 'Secret Key không đúng chuẩn Base32'}
                  </Text>
                </>
              )}
            </View>
          )}

          {/* Kho Trang Phục Liên Quân (Chỉ hiện khi chọn Liên Quân Mobile) */}
          {game === 'lienquan' && (
            <View style={styles.skinSectionCard}>
              <View style={styles.skinSectionTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.skinSectionTitle}>Kho Trang Phục (Skin)</Text>
                  <Text style={styles.skinSectionSub}>
                    Tổng: {skinSummary.displayTotal}/{skinSummary.totalGameSkins} • SSS:{' '}
                    {skinSummary.sssCount} • SS: {skinSummary.ssCount} • Anime:{' '}
                    {skinSummary.animeVipCount}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setSkinPickerVisible(true)}
                  style={styles.openSkinPickerBtn}
                >
                  <Ionicons name="shirt-outline" size={16} color="#0B1120" />
                  <Text style={styles.openSkinPickerText}>Chọn Skin</Text>
                </Pressable>
              </View>

              <TextInput
                style={styles.reportedSkinInput}
                placeholder="Tổng số skin trên hồ sơ (tùy chọn nếu chỉ tick skin VIP)"
                placeholderTextColor="#475569"
                keyboardType="number-pad"
                value={reportedTotalSkinsText}
                onChangeText={(t) => setReportedTotalSkinsText(t.replace(/[^\d]/g, ''))}
              />
            </View>
          )}

          {/* 5. Tình trạng đã bán */}
          <View style={styles.soldToggleCard}>
            <View>
              <Text style={styles.soldTitle}>Tình trạng đã bán</Text>
              <Text style={styles.soldSub}>
                {isSold
                  ? 'Đánh dấu tài khoản này ĐÃ BÁN'
                  : 'Tài khoản đang SẴN KHO (Chưa bán)'}
              </Text>
            </View>
            <Switch
              value={isSold}
              onValueChange={setIsSold}
              trackColor={{ false: '#1E293B', true: '#F59E0B' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Pressable
            onPress={handleSubmit}
            style={({ pressed }) => [
              styles.bottomSaveBtn,
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons name="checkmark-circle-outline" size={20} color="#0B1120" />
            <Text style={styles.bottomSaveText}>
              {editingAccount
                ? 'Cập nhật thay đổi'
                : `Lưu vào kho ${gameTheme.name}`}
            </Text>
          </Pressable>
            </>
          )}
        </ScrollView>

        <SkinPickerModal
          visible={skinPickerVisible}
          catalog={skinCatalog}
          initialSelectedIds={ownedSkinIds}
          onClose={() => setSkinPickerVisible(false)}
          onConfirm={(ids) => setOwnedSkinIds(ids)}
          onRefreshCatalog={onRefreshSkinCatalog}
          onToast={onToast}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    backgroundColor: '#0F172A',
  },
  headerSide: {
    minWidth: 54,
  },
  cancelText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: '600',
  },
  saveText: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'right',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
  },
  gameSwitchBar: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  gameOptionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#131C31',
    borderWidth: 1.5,
    borderColor: '#1E293B',
  },
  gameOptionText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  smartPasteCard: {
    backgroundColor: '#131C31',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#1E3A5F',
  },
  smartPasteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  smartPasteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#38BDF8',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  smartPasteBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  smartManualToggle: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  smartManualText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
  },
  smartBoxWrap: {
    marginTop: 12,
    gap: 10,
  },
  smartTextarea: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
    minHeight: 105,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  parseApplyBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  parseApplyText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderWidth: 1,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#F87171',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderWidth: 1,
    padding: 10,
    borderRadius: 11,
    marginTop: -6,
    marginBottom: 14,
  },
  warnText: {
    color: '#FBBF24',
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  inputLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
    marginLeft: 2,
  },
  suggestSttChip: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 4,
  },
  suggestSttText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  sttInput: {
    backgroundColor: '#131C31',
    color: '#38BDF8',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#1E3A5F',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 14,
  },
  input: {
    backgroundColor: '#131C31',
    color: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: 14,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  phonePreviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginTop: -6,
    marginBottom: 14,
  },
  phonePreviewText: {
    color: '#FDE68A',
    fontSize: 12,
    flex: 1,
  },
  passwordInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 14,
  },
  passwordInput: {
    flex: 1,
    color: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  eyeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  totpPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: -6,
    marginBottom: 16,
  },
  totpPreviewError: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  totpPreviewLabel: {
    color: '#94A3B8',
    fontSize: 13,
  },
  totpPreviewCode: {
    color: '#34D399',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
  totpPreviewTimer: {
    color: '#6EE7B7',
    fontSize: 12,
    fontWeight: '700',
  },
  totpPreviewErrorText: {
    color: '#F87171',
    fontSize: 12,
    flex: 1,
  },
  soldToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#131C31',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    marginTop: 4,
    marginBottom: 22,
  },
  soldTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
  },
  soldSub: {
    color: '#94A3B8',
    fontSize: 12,
  },
  bottomSaveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 15,
    borderRadius: 14,
  },
  bottomSaveText: {
    color: '#0B1120',
    fontSize: 16,
    fontWeight: '800',
  },
  skinSectionCard: {
    backgroundColor: '#131C31',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 13,
    marginBottom: 14,
    gap: 10,
  },
  skinSectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  skinSectionTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  skinSectionSub: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  openSkinPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  openSkinPickerText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  reportedSkinInput: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  modeSwitchWrap: {
    flexDirection: 'row',
    backgroundColor: '#131C31',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 14,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  modeTabActive: {
    backgroundColor: '#1E293B',
  },
  modeTabText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  batchGuideCard: {
    backgroundColor: '#131C31',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 13,
    marginBottom: 14,
  },
  batchGuideTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  batchGuideTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  batchGuideExample: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    backgroundColor: '#0B1120',
    padding: 8,
    borderRadius: 8,
    lineHeight: 15,
  },
  batchClipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
  },
  batchClipText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  batchTextarea: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
    minHeight: 175,
    textAlignVertical: 'top',
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 12,
  },
  batchSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  batchSwitchLabel: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  batchSwitchSub: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 1,
  },
  batchPreviewSection: {
    marginBottom: 16,
    gap: 8,
  },
  batchPreviewHeader: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  batchItemCard: {
    backgroundColor: '#131C31',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 11,
  },
  batchItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  batchItemStt: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '800',
  },
  batchDupTag: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  batchWarnTag: {
    color: '#FCA5A5',
    fontSize: 10,
    fontWeight: '700',
  },
  batchItemMain: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  batchItemMeta: {
    color: '#94A3B8',
    fontSize: 11,
  },
  simQuickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  simQuickChipActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderColor: '#10B981',
  },
  simQuickNum: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  simQuickCount: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '900',
  },
});
