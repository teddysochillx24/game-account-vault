import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CURRENT_APP_VERSION,
  runBackgroundOtaUpdate,
  triggerFullIpaRedownload,
} from '../services/updateService';
import { exportEncryptedBackup, performSilentAutoBackup } from '../services/vaultStorage';
import {
  AppVersionManifest,
  CloudUserProfile,
  GameAccount,
  PhoneNumberRecord,
} from '../types/account';

interface UpdateModalProps {
  visible: boolean;
  manifest: AppVersionManifest | null;
  hasOtaUpdate: boolean;
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  googleUser: CloudUserProfile | null;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  manifest,
  hasOtaUpdate,
  accounts,
  phones,
  googleUser,
  onClose,
  onToast,
}) => {
  const [autoBackedUp, setAutoBackedUp] = useState(false);
  const [cloudBackedUp, setCloudBackedUp] = useState(false);
  const [busyAction, setBusyAction] = useState<'backup' | 'ota' | 'ipa' | null>(null);
  const [errorText, setErrorText] = useState('');

  // Ngay khi người dùng mở thông báo cập nhật -> TỰ ĐỘNG SAO LƯU NGẦM KHÔNG CẦN HỎI Ý KIẾN
  useEffect(() => {
    if (!visible) return;
    setErrorText('');
    (async () => {
      setBusyAction('backup');
      const res = await performSilentAutoBackup(accounts, 'pre_update', phones);
      setAutoBackedUp(res.localSaved);
      setCloudBackedUp(res.cloudSynced);
      setBusyAction(null);
    })();
  }, [visible, accounts, phones]);

  const handleBackgroundOta = async () => {
    try {
      setBusyAction('ota');
      setErrorText('');
      await runBackgroundOtaUpdate(accounts, phones);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật nền, vui lòng chọn Tải lại ứng dụng (.ipa).'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleFullRedownload = async () => {
    try {
      setBusyAction('ipa');
      setErrorText('');
      const url =
        manifest?.downloadUrl ||
        'https://github.com/teddysochillx24/game-account-vault/releases/latest';
      await triggerFullIpaRedownload(accounts, url, phones);
      onToast('Đã tự động sao lưu bảo vệ dữ liệu & mở trang tải bản mới');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không thể mở trang tải bản mới');
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickExportExternal = async () => {
    try {
      await exportEncryptedBackup(accounts, undefined, phones);
      onToast('Đã lưu thêm bản sao lưu (Acc + SIM) ra Tệp / iCloud');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không thể xuất tệp');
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
          <View style={{ width: 54 }} />
          <Text style={styles.headerTitle}>Cập nhật ứng dụng</Text>
          <Pressable onPress={onClose} style={{ width: 54, alignItems: 'flex-end' }}>
            <Text style={styles.closeText}>Đóng</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.heroCard}>
            <View style={styles.iconWrap}>
              <Ionicons name="rocket-outline" size={32} color="#38BDF8" />
            </View>
            <Text style={styles.versionTag}>
              Phiên bản hiện tại: v{CURRENT_APP_VERSION} → Mới nhất: v
              {manifest?.latestVersion || CURRENT_APP_VERSION}
            </Text>
            <Text style={styles.heroTitle}>
              {manifest?.title || 'Đã có bản cập nhật mới'}
            </Text>
            {manifest?.releaseDate && (
              <Text style={styles.releaseDate}>Ngày phát hành: {manifest.releaseDate}</Text>
            )}
          </View>

          {/* THÔNG BÁO & BẢO ĐẢM QUYỀN LỢI TỰ ĐỘNG SAO LƯU */}
          <View style={styles.protectionCard}>
            <View style={styles.protectionHeader}>
              {busyAction === 'backup' ? (
                <ActivityIndicator size="small" color="#34D399" />
              ) : (
                <Ionicons name="shield-checkmark" size={20} color="#34D399" />
              )}
              <Text style={styles.protectionTitle}>
                Bảo vệ dữ liệu tự động (Quyền lợi người dùng)
              </Text>
            </View>

            <Text style={styles.protectionDesc}>
              {autoBackedUp
                ? `✓ Hệ thống đã TỰ ĐỘNG sao lưu ngầm toàn bộ ${accounts.length} tài khoản & ${phones.length} SIM trên máy${
                    cloudBackedUp
                      ? ` và đồng bộ lên Cloud (${googleUser?.label})`
                      : ''
                  } để phòng trường hợp bạn quên sao lưu.`
                : 'Đang tự động sao lưu ngầm toàn bộ tài khoản & SIM của bạn...'}
            </Text>

            {!googleUser && (accounts.length > 0 || phones.length > 0) && (
              <View style={styles.offlineReminderBox}>
                <Text style={styles.offlineReminderText}>
                  Lưu ý: Bạn đang dùng chế độ Offline (chưa bật Đồng bộ Cloud). Nếu bạn định{' '}
                  <Text style={{ fontWeight: '800', color: '#FBBF24' }}>
                    xóa ứng dụng cũ
                  </Text>{' '}
                  trước khi cài lại bản .ipa mới (thay vì cài đè), hãy bấm lưu thêm 1 bản ra
                  Tệp / iCloud bên dưới để an toàn tuyệt đối:
                </Text>
                <Pressable
                  onPress={handleQuickExportExternal}
                  style={styles.quickExportBtn}
                >
                  <Ionicons name="download-outline" size={16} color="#FBBF24" />
                  <Text style={styles.quickExportText}>
                    Lưu thêm bản sao lưu ra Tệp / iCloud
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          {/* Nội dung thay đổi */}
          {manifest?.changelog && (
            <View style={styles.changelogCard}>
              <Text style={styles.changelogHeader}>CÓ GÌ MỚI TRONG BẢN NÀY</Text>
              <Text style={styles.changelogBody}>{manifest.changelog}</Text>
            </View>
          )}

          {errorText !== '' && (
            <View style={styles.errorBox}>
              <Ionicons name="information-circle-outline" size={18} color="#F87171" />
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          )}

          {/* 2 TÙY CHỌN CẬP NHẬT: CẬP NHẬT NỀN HOẶC TẢI LẠI TỪ ĐẦU */}
          <Text style={styles.sectionLabel}>CHỌN PHƯƠNG THỨC CẬP NHẬT</Text>

          <Pressable
            disabled={busyAction !== null}
            onPress={handleBackgroundOta}
            style={({ pressed }) => [
              styles.otaBtn,
              pressed && { opacity: 0.85 },
            ]}
          >
            {busyAction === 'ota' ? (
              <ActivityIndicator color="#0B1120" />
            ) : (
              <>
                <Ionicons name="cloud-download-outline" size={20} color="#0B1120" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.otaBtnTitle}>
                    Cập nhật nền ngay trong ứng dụng{' '}
                    {hasOtaUpdate ? '(Khuyên dùng)' : ''}
                  </Text>
                  <Text style={styles.otaBtnSub}>
                    Tải gói giao diện/tính năng mới mà không cần cài lại .ipa, giữ nguyên dữ liệu
                  </Text>
                </View>
              </>
            )}
          </Pressable>

          <Pressable
            disabled={busyAction !== null}
            onPress={handleFullRedownload}
            style={({ pressed }) => [
              styles.ipaBtn,
              pressed && { opacity: 0.85 },
            ]}
          >
            {busyAction === 'ipa' ? (
              <ActivityIndicator color="#F8FAFC" />
            ) : (
              <>
                <Ionicons name="refresh-circle-outline" size={22} color="#38BDF8" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.ipaBtnTitle}>
                    Tải lại ứng dụng từ đầu (File .ipa mới)
                  </Text>
                  <Text style={styles.ipaBtnSub}>
                    Tự động sao lưu trước khi mở link tải file .ipa cho ESign / Feather / GBox
                  </Text>
                </View>
              </>
            )}
          </Pressable>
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
  closeText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: '600',
  },
  content: {
    padding: 16,
    paddingBottom: 44,
  },
  heroCard: {
    backgroundColor: '#131C31',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 14,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  versionTag: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  heroTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  releaseDate: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  protectionCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.09)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    padding: 14,
    marginBottom: 14,
  },
  protectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  protectionTitle: {
    color: '#34D399',
    fontSize: 14,
    fontWeight: '800',
  },
  protectionDesc: {
    color: '#D1FAE5',
    fontSize: 13,
    lineHeight: 19,
  },
  offlineReminderBox: {
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: 'rgba(245, 158, 11, 0.28)',
    gap: 10,
  },
  offlineReminderText: {
    color: '#FDE68A',
    fontSize: 12,
    lineHeight: 18,
  },
  quickExportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    paddingVertical: 10,
    borderRadius: 10,
  },
  quickExportText: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '700',
  },
  changelogCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    marginBottom: 16,
  },
  changelogHeader: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  changelogBody: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 21,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    flex: 1,
    lineHeight: 18,
  },
  sectionLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 10,
    marginLeft: 4,
  },
  otaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#38BDF8',
    padding: 15,
    borderRadius: 14,
    marginBottom: 11,
  },
  otaBtnTitle: {
    color: '#0B1120',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 2,
  },
  otaBtnSub: {
    color: '#0F172A',
    fontSize: 12,
    opacity: 0.85,
  },
  ipaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#334155',
    padding: 15,
    borderRadius: 14,
  },
  ipaBtnTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  ipaBtnSub: {
    color: '#94A3B8',
    fontSize: 12,
  },
});
