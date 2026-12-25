import { Ionicons } from '@expo/vector-icons';
import {
  getAppIconName,
  setAlternateAppIcon,
  supportsAlternateIcons,
} from 'expo-alternate-app-icons';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { hashPin } from '../services/cryptoService';
import {
  exportVaultToExcel,
  fetchAndParseExcelFromGoogleLink,
  pickAndParseExcelFile,
} from '../services/excelService';
import {
  getStoredSyncKey,
  pullVaultFromCloud,
  signOutCloud,
  syncVaultToCloud,
} from '../services/supabaseService';
import { CURRENT_APP_VERSION } from '../services/updateService';
import {
  loadAutoSnapshotList,
  parseBackupBundle,
  pickBackupFileContent,
  restoreFromAutoSnapshot,
} from '../services/vaultStorage';
import {
  AppIconKey,
  AutoSnapshotMeta,
  CloudUserProfile,
  GameAccount,
  PhoneNumberRecord,
  VaultSettings,
} from '../types/account';
import { APP_ICON_OPTIONS, normalizeNativeIconKey } from '../utils/appIcons';

interface SettingsModalProps {
  visible: boolean;
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  settings: VaultSettings;
  googleUser: CloudUserProfile | null;
  onClose: () => void;
  onUpdateSettings: (next: VaultSettings) => Promise<void>;
  onImportAccounts: (imported: GameAccount[], mode: 'merge' | 'replace') => Promise<void>;
  onImportExcelBundle: (
    importedAccounts: GameAccount[],
    importedPhones: PhoneNumberRecord[],
    mode: 'merge' | 'replace'
  ) => Promise<void>;
  onOpenGoogleLogin: () => void;
  onSignedOutGoogle: () => void;
  onCheckUpdate: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  accounts,
  phones,
  settings,
  googleUser,
  onClose,
  onUpdateSettings,
  onImportExcelBundle,
  onOpenGoogleLogin,
  onSignedOutGoogle,
  onCheckUpdate,
  onToast,
}) => {
  const [newPin, setNewPin] = useState('');
  const [showPinSetup, setShowPinSetup] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [googleExcelUrl, setGoogleExcelUrl] = useState(settings.googleExcelSyncUrl || '');
  const [excelImporting, setExcelImporting] = useState(false);
  const [pendingExcelImport, setPendingExcelImport] = useState<{
    sourceName: string;
    accounts: GameAccount[];
    phones: PhoneNumberRecord[];
  } | null>(null);

  const [pendingRestore, setPendingRestore] = useState<{
    name: string;
    content: string;
    isEncrypted: boolean;
  } | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const [activeIcon, setActiveIcon] = useState<AppIconKey>(settings.preferredIcon || 'Default');
  const [changingIcon, setChangingIcon] = useState(false);
  const [autoSnapshots, setAutoSnapshots] = useState<AutoSnapshotMeta[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  // Chỉ nạp trạng thái khi MỞ modal (không chạy lại khi preferredIcon đổi để tránh bị reset về Default)
  useEffect(() => {
    if (!visible) return;
    setStatusMessage('');
    setGoogleExcelUrl(settings.googleExcelSyncUrl || '');
    setPendingExcelImport(null);

    const savedIcon: AppIconKey = settings.preferredIcon || 'Default';
    setActiveIcon(savedIcon);

    (async () => {
      const snaps = await loadAutoSnapshotList();
      setAutoSnapshots(snaps);

      if (Platform.OS !== 'web') {
        try {
          const nativeName = getAppIconName();
          const normalized = normalizeNativeIconKey(nativeName);
          // Chỉ ghi đè nếu native trả về tên icon hợp lệ (tránh trường hợp iOS/ESign trả null làm reset về Default)
          if (normalized) {
            setActiveIcon(normalized);
          }
        } catch {
          // Giữ nguyên savedIcon đã lưu
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleSelectAppIcon = async (iconKey: AppIconKey) => {
    if (changingIcon) return;
    if (iconKey === activeIcon) {
      onToast(`Đang sử dụng biểu tượng "${iconKey}"`);
      return;
    }

    if (Platform.OS === 'web') {
      setStatusMessage('Đổi Icon màn hình chính chỉ hoạt động trực tiếp trên iPhone.');
      setActiveIcon(iconKey);
      await onUpdateSettings({ ...settings, preferredIcon: iconKey });
      return;
    }

    try {
      setChangingIcon(true);
      setStatusMessage('');
      if (!supportsAlternateIcons) {
        setStatusMessage('Thiết bị hoặc chứng chỉ ký hiện tại không bật quyền Alternate Icons.');
        return;
      }

      await setAlternateAppIcon(iconKey === 'Default' ? null : iconKey);
      setActiveIcon(iconKey);
      await onUpdateSettings({ ...settings, preferredIcon: iconKey });
      onToast(`Đã đổi biểu tượng ứng dụng sang "${iconKey}"`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? `Không thể đổi Icon: ${err.message}`
          : 'Không thể đổi Icon (hãy kiểm tra tùy chọn giữ Alternate Icons khi ký ESign/Feather)'
      );
    } finally {
      setChangingIcon(false);
    }
  };

  const handleToggleBiometric = async (enabled: boolean) => {
    if (Platform.OS === 'web') {
      setStatusMessage('Face ID chỉ hoạt động khi cài đặt ứng dụng lên iPhone.');
      return;
    }

    if (enabled) {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        setStatusMessage('Thiết bị chưa thiết lập Face ID / Touch ID.');
        return;
      }
      const check = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Xác nhận bật khóa Face ID',
      });
      if (!check.success) return;
    }

    await onUpdateSettings({ ...settings, biometricEnabled: enabled });
    onToast(enabled ? 'Đã bật khóa Face ID' : 'Đã tắt khóa Face ID');
  };

  const handleSavePin = async () => {
    const clean = newPin.trim();
    if (clean.length < 4) {
      setStatusMessage('Mã PIN cần ít nhất 4 chữ số');
      return;
    }
    const { hash, salt } = await hashPin(clean);
    await onUpdateSettings({
      ...settings,
      pinEnabled: true,
      pinHash: hash,
      pinSalt: salt,
    });
    setNewPin('');
    setShowPinSetup(false);
    setStatusMessage('');
    onToast('Đã thiết lập mã PIN khóa ứng dụng');
  };

  const handleDisablePin = async () => {
    await onUpdateSettings({
      ...settings,
      pinEnabled: false,
      pinHash: undefined,
      pinSalt: undefined,
    });
    setShowPinSetup(false);
    onToast('Đã tắt khóa mã PIN');
  };

  const handleSyncCloudNow = async () => {
    try {
      setCloudBusy(true);
      setStatusMessage('');
      const ok = await syncVaultToCloud(accounts, CURRENT_APP_VERSION, phones);
      if (ok) {
        onToast(
          `Đã đồng bộ AES-256 lên Cloud (${accounts.length} acc, ${phones.length} SIM)`
        );
      } else {
        setStatusMessage('Chưa thể đồng bộ lên Supabase. Hãy kiểm tra lại bảng SQL hoặc kết nối.');
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Lỗi đồng bộ Cloud');
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePullCloudNow = async () => {
    try {
      setCloudBusy(true);
      setStatusMessage('');
      const res = await pullVaultFromCloud();
      if (!res || (res.accounts.length === 0 && res.phones.length === 0)) {
        setStatusMessage('Chưa có bản sao lưu nào trên Cloud cho phiên này.');
        return;
      }
      await onImportExcelBundle(res.accounts, res.phones, 'merge');
      onToast(
        `Đã khôi phục & gộp ${res.accounts.length} acc & ${res.phones.length} SIM từ Cloud`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Lỗi tải từ Cloud');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleExportExcel = async () => {
    if (accounts.length === 0 && phones.length === 0) {
      setStatusMessage('Kho hiện chưa có tài khoản hoặc SĐT nào để xuất Excel.');
      return;
    }

    try {
      setExporting(true);
      setStatusMessage('');
      await exportVaultToExcel(accounts, phones);
      onToast(`Đã xuất file Excel (${accounts.length} acc, ${phones.length} SĐT)`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Lỗi xuất file Excel');
    } finally {
      setExporting(false);
    }
  };

  const handlePickExcelFile = async () => {
    try {
      setExcelImporting(true);
      setStatusMessage('');
      const parsed = await pickAndParseExcelFile('lienquan');
      if (!parsed) return;
      setPendingExcelImport({
        sourceName: parsed.sourceName,
        accounts: parsed.accounts,
        phones: parsed.phones,
      });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Không đọc được file Excel');
    } finally {
      setExcelImporting(false);
    }
  };

  const handleFetchGoogleExcel = async () => {
    if (!googleExcelUrl.trim()) {
      setStatusMessage('Vui lòng dán link Google Sheets hoặc Google Drive chứa file Excel.');
      return;
    }
    try {
      setExcelImporting(true);
      setStatusMessage('');
      const parsed = await fetchAndParseExcelFromGoogleLink(googleExcelUrl.trim(), 'lienquan');
      await onUpdateSettings({
        ...settings,
        googleExcelSyncUrl: googleExcelUrl.trim(),
      });
      setPendingExcelImport({
        sourceName: `Link Google (${parsed.sheetsRead.join(', ')})`,
        accounts: parsed.accounts,
        phones: parsed.phones,
      });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Không tải được file từ link Google');
    } finally {
      setExcelImporting(false);
    }
  };

  const handleApplyPendingExcel = async (mode: 'merge' | 'replace') => {
    if (!pendingExcelImport) return;
    try {
      setRestoring(true);
      setStatusMessage('');
      await onImportExcelBundle(
        pendingExcelImport.accounts,
        pendingExcelImport.phones,
        mode
      );
      onToast(
        `Đã nhập ${pendingExcelImport.accounts.length} acc & ${pendingExcelImport.phones.length} SĐT!`
      );
      setPendingExcelImport(null);
      onClose();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Nhập Excel thất bại');
    } finally {
      setRestoring(false);
    }
  };

  const handlePickRestoreFile = async () => {
    try {
      setStatusMessage('');
      const picked = await pickBackupFileContent();
      if (!picked) return;
      setPendingRestore(picked);
      setRestorePassword('');
    } catch {
      setStatusMessage('File được chọn không phải định dạng sao lưu hợp lệ.');
    }
  };

  const handleExecuteRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    try {
      setRestoring(true);
      setStatusMessage('');
      const bundle = await parseBackupBundle(
        pendingRestore.content,
        restorePassword.trim()
      );
      await onImportExcelBundle(bundle.accounts, bundle.phones, mode);
      setPendingRestore(null);
      setRestorePassword('');
      onToast(
        `Đã khôi phục ${bundle.accounts.length} acc${bundle.phones.length > 0 ? ` & ${bundle.phones.length} SIM` : ''} thành công`
      );
      onClose();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Khôi phục thất bại');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ width: 50 }} />
          <Text style={styles.headerTitle}>Cài đặt & Tùy biến</Text>
          <Pressable onPress={onClose} style={{ width: 50, alignItems: 'flex-end' }}>
            <Text style={styles.doneText}>Xong</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {statusMessage !== '' && (
            <View style={styles.alertBox}>
              <Ionicons name="information-circle" size={18} color="#F59E0B" />
              <Text style={styles.alertText}>{statusMessage}</Text>
            </View>
          )}

          {/* 1. ĐỒNG BỘ ĐA THIẾT BỊ (KHÔNG CẦN GOOGLE) */}
          <Text style={styles.sectionTitle}>ĐỒNG BỘ 2 THIẾT BỊ (KHÔNG CẦN GOOGLE)</Text>
          <View style={styles.card}>
            {googleUser ? (
              <View>
                <View style={styles.googleProfileRow}>
                  <View style={styles.googleAvatar}>
                    <Ionicons
                      name={googleUser.provider === 'sync_key' ? 'key-outline' : 'mail-outline'}
                      size={20}
                      color="#38BDF8"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.googleEmail} numberOfLines={1}>
                      {googleUser.label}
                    </Text>
                    <Text style={styles.googleStatusText}>
                      ✓ Tự động đồng bộ Acc & SIM mã hóa AES-256
                    </Text>
                  </View>
                  <Pressable
                    onPress={async () => {
                      await signOutCloud();
                      onSignedOutGoogle();
                      onToast('Đã ngắt kết nối đồng bộ Cloud');
                    }}
                    style={styles.outlineDangerBtn}
                  >
                    <Text style={styles.outlineDangerText}>Ngắt</Text>
                  </Pressable>
                </View>

                {googleUser.provider === 'sync_key' && (
                  <Pressable
                    onPress={async () => {
                      const rawKey = await getStoredSyncKey();
                      if (rawKey) {
                        await Clipboard.setStringAsync(rawKey);
                        onToast('Đã copy Mã Đồng Bộ để dán sang máy thứ 2');
                      }
                    }}
                    style={[styles.secondaryBtn, { marginBottom: 10 }]}
                  >
                    <Ionicons name="copy-outline" size={15} color="#38BDF8" />
                    <Text style={[styles.secondaryBtnText, { color: '#38BDF8' }]}>
                      Copy Mã Đồng Bộ sang máy thứ 2
                    </Text>
                  </Pressable>
                )}

                <View style={styles.cloudBtnsRow}>
                  <Pressable
                    disabled={cloudBusy}
                    onPress={handleSyncCloudNow}
                    style={[styles.primaryBtn, { flex: 1 }]}
                  >
                    <Ionicons name="cloud-upload-outline" size={16} color="#0B1120" />
                    <Text style={styles.primaryBtnText}>Đẩy lên Cloud</Text>
                  </Pressable>

                  <Pressable
                    disabled={cloudBusy}
                    onPress={handlePullCloudNow}
                    style={[styles.secondaryBtn, { flex: 1 }]}
                  >
                    <Ionicons name="cloud-download-outline" size={16} color="#E2E8F0" />
                    <Text style={styles.secondaryBtnText}>Tải từ Cloud</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View>
                <Text style={styles.helperText}>
                  Đồng bộ 2 máy tự động bằng Mã Đồng Bộ (Sync Key) hoặc Email & Mật khẩu mà không
                  cần đăng nhập Google. Toàn bộ dữ liệu được mã hóa đầu cuối AES-256.
                </Text>
                <Pressable
                  onPress={() => {
                    onClose();
                    setTimeout(onOpenGoogleLogin, 250);
                  }}
                  style={[styles.primaryBtn, { marginTop: 12 }]}
                >
                  <Ionicons name="sync-circle-outline" size={18} color="#0B1120" />
                  <Text style={styles.primaryBtnText}>Bật đồng bộ 2 thiết bị</Text>
                </Pressable>
              </View>
            )}
          </View>

          {/* 2. TÙY BIẾN THAY ĐỔI ICON ỨNG DỤNG (6 MẪU) */}
          <Text style={styles.sectionTitle}>TÙY BIẾN ICON ỨNG DỤNG</Text>
          <View style={styles.card}>
            <Text style={[styles.helperText, { marginBottom: 12 }]}>
              Chạm để đổi ngay biểu tượng Kho Acc Game ngoài màn hình chính iPhone:
            </Text>
            <View style={styles.iconGrid}>
              {APP_ICON_OPTIONS.map((opt) => {
                const selected = activeIcon === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectAppIcon(opt.key)}
                    style={[
                      styles.iconChoiceCard,
                      selected && styles.iconChoiceCardActive,
                    ]}
                  >
                    <Image source={opt.source} style={styles.iconPreviewImg} />
                    <Text
                      style={[
                        styles.iconChoiceLabel,
                        selected && { color: '#38BDF8' },
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                    <Text style={styles.iconChoiceSub} numberOfLines={1}>
                      {opt.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 3. PHIÊN BẢN & CẬP NHẬT */}
          <Text style={styles.sectionTitle}>PHIÊN BẢN & CẬP NHẬT</Text>
          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>
                  Kho Acc Game v{CURRENT_APP_VERSION}
                </Text>
                <Text style={styles.settingDesc}>
                  Tự động sao lưu ngầm trước mọi bản cập nhật
                </Text>
              </View>
              <Pressable
                disabled={checkingUpdate}
                onPress={async () => {
                  setCheckingUpdate(true);
                  await onCheckUpdate();
                  setCheckingUpdate(false);
                }}
                style={styles.outlineBtn}
              >
                {checkingUpdate ? (
                  <ActivityIndicator size="small" color="#38BDF8" />
                ) : (
                  <Text style={styles.outlineBtnText}>Kiểm tra bản mới</Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* 4. KHÓA BẢO VỆ NỘI BỘ */}
          <Text style={styles.sectionTitle}>KHÓA BẢO VỆ NỘI BỘ</Text>
          <View style={styles.card}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>Mở khóa bằng Face ID</Text>
                <Text style={styles.settingDesc}>
                  Yêu cầu quét khuôn mặt khi mở ứng dụng trên iPhone
                </Text>
              </View>
              <Switch
                value={settings.biometricEnabled}
                onValueChange={handleToggleBiometric}
                trackColor={{ false: '#1E293B', true: '#38BDF8' }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>Khóa bằng Mã PIN</Text>
                <Text style={styles.settingDesc}>
                  {settings.pinEnabled
                    ? 'Đang bật mã PIN bảo vệ'
                    : 'Đặt mã số cá nhân để khóa kho tài khoản'}
                </Text>
              </View>
              {settings.pinEnabled ? (
                <Pressable onPress={handleDisablePin} style={styles.outlineDangerBtn}>
                  <Text style={styles.outlineDangerText}>Tắt PIN</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setShowPinSetup((v) => !v)}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>Đặt PIN</Text>
                </Pressable>
              )}
            </View>

            {showPinSetup && (
              <View style={styles.pinSetupBox}>
                <TextInput
                  style={styles.input}
                  placeholder="Nhập mã PIN mới (4 - 8 số)"
                  placeholderTextColor="#475569"
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={8}
                  value={newPin}
                  onChangeText={setNewPin}
                />
                <Pressable onPress={handleSavePin} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Lưu mã PIN</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.divider} />

            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>Tự khóa khi thoát ra ngoài</Text>
                <Text style={styles.settingDesc}>
                  Tự động che màn hình đa nhiệm và khóa lại khi ẩn app
                </Text>
              </View>
              <Switch
                value={settings.autoLockOnBackground}
                onValueChange={(val) =>
                  onUpdateSettings({ ...settings, autoLockOnBackground: val })
                }
                trackColor={{ false: '#1E293B', true: '#38BDF8' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* 5. CÁC BẢN TỰ ĐỘNG SAO LƯU NGẦM GẦN NHẤT */}
          {autoSnapshots.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>
                BẢN TỰ ĐỘNG SAO LƯU NGẦM TRÊN MÁY ({autoSnapshots.length})
              </Text>
              <View style={styles.card}>
                {autoSnapshots.map((snap, idx) => (
                  <View key={snap.id}>
                    {idx > 0 && <View style={styles.divider} />}
                    <View style={styles.settingRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.settingLabel}>
                          {snap.accountCount} tài khoản •{' '}
                          {snap.reason === 'pre_update' ? 'Trước cập nhật' : 'Tự động'}
                        </Text>
                        <Text style={styles.settingDesc}>
                          {new Date(snap.createdAt).toLocaleString('vi-VN')}
                        </Text>
                      </View>
                      <Pressable
                        onPress={async () => {
                          const restored = await restoreFromAutoSnapshot(snap);
                          await onImportExcelBundle(restored.accounts, restored.phones, 'merge');
                          onToast(`Đã khôi phục ${restored.accounts.length} acc từ bản tự động`);
                        }}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>Khôi phục</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            </>
          )}

          {/* 6. XUẤT / NHẬP FILE EXCEL (.XLSX) & LINK GOOGLE */}
          <Text style={styles.sectionTitle}>XUẤT / NHẬP EXCEL (.XLSX) & LINK GOOGLE</Text>
          <View style={styles.card}>
            <Text style={[styles.helperText, { marginBottom: 12 }]}>
              Xuất file Excel gồm đủ 2 sheet (<Text style={{ color: '#F59E0B', fontWeight: '700' }}>LienQuan</Text>,{' '}
              <Text style={{ color: '#10B981', fontWeight: '700' }}>SoDienThoai</Text>) để lưu lâu dài trên Google Drive / Google Sheets.
            </Text>

            <Pressable
              disabled={exporting}
              onPress={handleExportExcel}
              style={({ pressed }) => [
                styles.primaryBtn,
                { marginBottom: 12, backgroundColor: '#10B981' },
                pressed && { opacity: 0.85 },
              ]}
            >
              {exporting ? (
                <ActivityIndicator color="#0B1120" size="small" />
              ) : (
                <>
                  <Ionicons name="share-outline" size={18} color="#0B1120" />
                  <Text style={styles.primaryBtnText}>
                    Xuất file Excel (.xlsx) • {accounts.length} acc & {phones.length} SĐT
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              disabled={excelImporting}
              onPress={handlePickExcelFile}
              style={({ pressed }) => [
                styles.secondaryBtn,
                { marginBottom: 14 },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="folder-open-outline" size={18} color="#34D399" />
              <Text style={styles.secondaryBtnText}>
                Nhập từ file Excel trên máy (.xlsx / .csv)
              </Text>
            </Pressable>

            <View style={styles.divider} />

            <Text style={[styles.settingLabel, { fontSize: 14, marginBottom: 4 }]}>
              Nhập trực tiếp từ Link Google Sheets / Drive
            </Text>
            <Text style={[styles.helperText, { fontSize: 12, marginBottom: 10 }]}>
              Dán link Google chia sẻ chế độ &quot;Bất kỳ ai có đường liên kết&quot; để đồng bộ
              Tài khoản & Số điện thoại:
            </Text>

            <TextInput
              style={styles.input}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              placeholderTextColor="#475569"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={googleExcelUrl}
              onChangeText={setGoogleExcelUrl}
            />

            <Pressable
              disabled={excelImporting}
              onPress={handleFetchGoogleExcel}
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              {excelImporting ? (
                <ActivityIndicator color="#0B1120" size="small" />
              ) : (
                <>
                  <Ionicons name="cloud-download-outline" size={17} color="#0B1120" />
                  <Text style={styles.primaryBtnText}>Tải dữ liệu từ Link Google</Text>
                </>
              )}
            </Pressable>

            {pendingExcelImport && (
              <View style={styles.restoreBox}>
                <Text style={styles.restoreFileName}>
                  Đã đọc: {pendingExcelImport.sourceName}
                </Text>
                <Text style={[styles.helperText, { fontSize: 12, marginBottom: 10 }]}>
                  Tìm thấy <Text style={{ color: '#38BDF8', fontWeight: '800' }}>{pendingExcelImport.accounts.length}</Text> tài khoản và{' '}
                  <Text style={{ color: '#10B981', fontWeight: '800' }}>{pendingExcelImport.phones.length}</Text> số điện thoại. Chọn cách nhập:
                </Text>

                <View style={styles.restoreBtnsRow}>
                  <Pressable
                    disabled={restoring}
                    onPress={() => handleApplyPendingExcel('merge')}
                    style={[styles.primaryBtn, { flex: 1 }]}
                  >
                    <Text style={styles.primaryBtnText}>Gộp thêm (an toàn)</Text>
                  </Pressable>

                  <Pressable
                    disabled={restoring}
                    onPress={() => handleApplyPendingExcel('replace')}
                    style={[styles.replaceBtn, { flex: 1 }]}
                  >
                    <Text style={styles.replaceBtnText}>Ghi đè kho</Text>
                  </Pressable>
                </View>
              </View>
            )}

            <Pressable
              onPress={handlePickRestoreFile}
              style={{ marginTop: 14, alignItems: 'center' }}
            >
              <Text style={{ color: '#64748B', fontSize: 12, fontWeight: '600' }}>
                Hoặc mở file sao lưu .gvault.json cũ...
              </Text>
            </Pressable>

            {pendingRestore && (
              <View style={styles.restoreBox}>
                <Text style={styles.restoreFileName}>
                  Tệp đã chọn: {pendingRestore.name}
                </Text>

                {pendingRestore.isEncrypted && (
                  <TextInput
                    style={styles.input}
                    placeholder="Nhập mật khẩu của file sao lưu"
                    placeholderTextColor="#475569"
                    secureTextEntry
                    value={restorePassword}
                    onChangeText={setRestorePassword}
                  />
                )}

                <View style={styles.restoreBtnsRow}>
                  <Pressable
                    disabled={restoring}
                    onPress={() => handleExecuteRestore('merge')}
                    style={[styles.primaryBtn, { flex: 1 }]}
                  >
                    <Text style={styles.primaryBtnText}>Gộp thêm vào kho</Text>
                  </Pressable>

                  <Pressable
                    disabled={restoring}
                    onPress={() => handleExecuteRestore('replace')}
                    style={[styles.replaceBtn, { flex: 1 }]}
                  >
                    <Text style={styles.replaceBtnText}>Ghi đè toàn bộ</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      </View>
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
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
  },
  doneText: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 48,
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  alertText: {
    color: '#FBBF24',
    fontSize: 13,
    flex: 1,
  },
  sectionTitle: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    marginBottom: 22,
  },
  googleProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 14,
  },
  googleAvatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleEmail: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  googleStatusText: {
    color: '#34D399',
    fontSize: 12,
    marginTop: 2,
  },
  cloudBtnsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconChoiceCard: {
    width: '31%',
    backgroundColor: '#0B1120',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#1E293B',
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  iconChoiceCardActive: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.09)',
  },
  iconPreviewImg: {
    width: 56,
    height: 56,
    borderRadius: 13,
    marginBottom: 7,
  },
  iconChoiceLabel: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  iconChoiceSub: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 1,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  settingInfo: {
    flex: 1,
  },
  settingLabel: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
  },
  settingDesc: {
    color: '#94A3B8',
    fontSize: 12,
  },
  divider: {
    height: 1,
    backgroundColor: '#1E293B',
    marginVertical: 13,
  },
  outlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  outlineBtnText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  outlineDangerBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  outlineDangerText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
  },
  pinSetupBox: {
    marginTop: 12,
    gap: 10,
  },
  helperText: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 19,
  },
  input: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  secondaryBtnText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  restoreBox: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  restoreFileName: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
  },
  restoreBtnsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  replaceBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    paddingVertical: 12,
    borderRadius: 12,
  },
  replaceBtnText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '700',
  },
});
