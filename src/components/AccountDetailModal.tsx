import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  deletePersistedAccountPhoto,
  pickAndPersistAccountPhotos,
  resolveAccountPhotoUri,
} from '../services/photoStorage';
import { GAME_LABELS, GameAccount, PhoneNumberRecord } from '../types/account';
import {
  getPhoneChangeStatus,
  normalizePhoneDigits,
  resolvePhoneAccCount,
} from '../utils/phoneParser';
import { generateTotp } from '../utils/totp';
import { TotpBadge } from './TotpBadge';

interface AccountDetailModalProps {
  account: GameAccount | null;
  allAccounts?: GameAccount[];
  phones?: PhoneNumberRecord[];
  visible: boolean;
  nowMs: number;
  onClose: () => void;
  onEdit: (account: GameAccount) => void;
  onDelete: (id: string) => void;
  onToggleSold: (id: string) => void;
  onUpdateAccountPhotos: (id: string, photoUris: string[]) => Promise<void>;
  onCopyText: (label: string, value: string) => void;
  onToast: (msg: string) => void;
}

export const AccountDetailModal: React.FC<AccountDetailModalProps> = ({
  account,
  allAccounts = [],
  phones = [],
  visible,
  nowMs,
  onClose,
  onEdit,
  onDelete,
  onToggleSold,
  onUpdateAccountPhotos,
  onCopyText,
  onToast,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showRawSecret, setShowRawSecret] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [zoomPhotoIndex, setZoomPhotoIndex] = useState<number | null>(null);
  const [phoneCheckOpen, setPhoneCheckOpen] = useState(false);

  const linkedCount = useMemo(() => {
    if (!account?.phone?.trim()) return 0;
    const norm = normalizePhoneDigits(account.phone);
    const ownedSim = phones.find((p) => normalizePhoneDigits(p.phone) === norm);
    if (!ownedSim) return null;
    const linked = allAccounts.filter((a) => normalizePhoneDigits(a.phone) === norm).length;
    return resolvePhoneAccCount(ownedSim, linked);
  }, [account, allAccounts, phones]);

  if (!account) return null;

  const photos = account.photoUris || [];

  const handleUploadPhotos = async () => {
    try {
      setUploadingPhotos(true);
      const added = await pickAndPersistAccountPhotos(20);
      if (added.length === 0) return;
      const next = [...photos, ...added];
      await onUpdateAccountPhotos(account.id, next);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải ảnh tài khoản');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleRemovePhotoAt = async (index: number) => {
    const target = photos[index];
    const next = photos.filter((_, idx) => idx !== index);
    if (target) deletePersistedAccountPhoto(target);
    await onUpdateAccountPhotos(account.id, next);
    if (zoomPhotoIndex !== null) {
      if (next.length === 0) setZoomPhotoIndex(null);
      else if (zoomPhotoIndex >= next.length) setZoomPhotoIndex(next.length - 1);
    }
  };

  const gameTheme = GAME_LABELS[account.game];
  const hasTotp = account.authenticatorSecret.trim().length > 0;
  const totp = hasTotp ? generateTotp(account.authenticatorSecret, nowMs) : null;
  const phoneChangeStatus = getPhoneChangeStatus(account.phoneChangeDate, nowMs);

  const formatRawRecord = () => {
    const phoneLine = account.phone
      ? account.phoneChangeDate
        ? `${account.phone} ${account.phoneChangeDate}`
        : account.phone
      : '(Chưa có SĐT)';
    const lines = [
      `[${gameTheme.name} - STT #${account.stt}]`,
      `${account.username} - ${account.password}`,
      phoneLine,
      account.email || '(Chưa có Email)',
      account.authenticatorSecret || '(Không có 2FA)',
      `Tình trạng: ${account.isSold ? 'Đã bán' : 'Chưa bán'}`,
    ];
    return lines.join('\n');
  };

  const formatBuyerHandover = () => {
    const lines: string[] = [
      `Game: ${gameTheme.name} (Mã #${account.stt})`,
      `Tài khoản: ${account.username}`,
      `Mật khẩu: ${account.password}`,
    ];
    if (account.phone.trim()) {
      lines.push(
        account.phoneChangeDate
          ? `Số điện thoại: ${account.phone} (Ngày đổi số: ${account.phoneChangeDate})`
          : `Số điện thoại: ${account.phone}`
      );
    }
    if (account.email.trim()) lines.push(`Email: ${account.email}`);
    if (totp?.isValid) {
      lines.push(`Mã 2FA hiện tại: ${totp.code}`);
    }
    return lines.join('\n');
  };

  const confirmDelete = () => {
    if (Platform.OS === 'web') {
      if (
        globalThis.confirm(
          `Xóa vĩnh viễn tài khoản STT #${account.stt} (${account.username})?`
        )
      ) {
        onDelete(account.id);
        onClose();
      }
      return;
    }

    Alert.alert(
      'Xóa tài khoản',
      `Bạn có chắc muốn xóa tài khoản STT #${account.stt} ("${account.username}") khỏi kho ${gameTheme.name} không?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa vĩnh viễn',
          style: 'destructive',
          onPress: () => {
            onDelete(account.id);
            onClose();
          },
        },
      ]
    );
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
          <Pressable onPress={onClose} style={styles.headerBtn}>
            <Text style={styles.closeText}>Đóng</Text>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {gameTheme.short} • Mã #{account.stt}
            {account.sttTag ? ` ${account.sttTag}` : ''}
          </Text>
          <Pressable
            onPress={() => {
              onEdit(account);
            }}
            style={styles.headerBtn}
          >
            <Text style={styles.editText}>Sửa</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Thẻ STT, Tựa game & Tình trạng đã bán */}
          <View style={styles.statusCard}>
            <View style={{ flex: 1 }}>
              <View style={styles.gameBadgeRow}>
                <View
                  style={[
                    styles.gamePill,
                    { backgroundColor: gameTheme.bgTint, borderColor: gameTheme.accent },
                  ]}
                >
                  <Text style={[styles.gamePillText, { color: gameTheme.accent }]}>
                    {gameTheme.name}
                  </Text>
                </View>
                <Text style={styles.sttHero}>STT #{account.stt}</Text>
              </View>
              <Text style={styles.dateText}>
                Lưu lúc: {new Date(account.createdAt).toLocaleString('vi-VN')}
              </Text>
            </View>

            <View style={styles.soldSwitchBox}>
              <Text
                style={[
                  styles.soldSwitchLabel,
                  { color: account.isSold ? '#F59E0B' : '#10B981' },
                ]}
              >
                {account.isSold ? 'Đã bán' : 'Chưa bán'}
              </Text>
              <Switch
                value={account.isSold}
                onValueChange={() => onToggleSold(account.id)}
                trackColor={{ false: '#1E293B', true: '#F59E0B' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* Bộ tạo mã 6 số Authenticator */}
          {totp && (
            <TotpBadge
              totp={totp}
              onCopy={(code) => onCopyText('Mã Authenticator 6 số', code)}
            />
          )}

          {/* 5 Trường thông tin chuẩn */}
          <View style={styles.fieldsCard}>
            <FieldRow
              icon="person-outline"
              label="Tài khoản"
              value={account.username}
              onCopy={() => onCopyText('Tài khoản', account.username)}
            />

            <View style={styles.divider} />

            <FieldRow
              icon="key-outline"
              label="Mật khẩu"
              value={showPassword ? account.password : '••••••••••••'}
              isEmpty={!account.password}
              extraAction={{
                icon: showPassword ? 'eye-off-outline' : 'eye-outline',
                onPress: () => setShowPassword((prev) => !prev),
              }}
              onCopy={
                account.password
                  ? () => onCopyText('Mật khẩu', account.password)
                  : undefined
              }
            />

            <View style={styles.divider} />

            <FieldRow
              icon="call-outline"
              label="SĐT / Ngày Thay Số"
              value={
                [account.phone, account.phoneHolder]
                  .filter(Boolean)
                  .join(' • ') || 'Chưa cập nhật'
              }
              isEmpty={!account.phone && !account.phoneHolder}
              extraAction={
                linkedCount !== null && account.phone
                  ? {
                      icon: 'analytics-outline',
                      badgeText: String(linkedCount),
                      badgeColor: linkedCount >= 3 ? '#EF4444' : '#10B981',
                      onPress: () => setPhoneCheckOpen(true),
                    }
                  : undefined
              }
              onCopy={
                account.phone
                  ? () => onCopyText('Số điện thoại', account.phone)
                  : undefined
              }
            />

            {account.phoneChangeDate ? (
              <>
                <View style={styles.divider} />
                <FieldRow
                  icon="calendar-outline"
                  label="Ngày đến hạn đổi số cho khách"
                  value={phoneChangeStatus ? phoneChangeStatus.statusText : account.phoneChangeDate}
                  onCopy={() =>
                    onCopyText('Ngày đổi số', account.phoneChangeDate || '')
                  }
                />
              </>
            ) : null}

            {account.installmentNote ? (
              <>
                <View style={styles.divider} />
                <FieldRow
                  icon="wallet-outline"
                  label="Khách Đang Góp"
                  value={account.installmentNote}
                  onCopy={() =>
                    onCopyText('Khách đang góp', account.installmentNote || '')
                  }
                />
              </>
            ) : null}

            <View style={styles.divider} />

            <FieldRow
              icon="mail-outline"
              label={
                account.game === 'lienquan'
                  ? 'Gmail Đang Cầm Đợi Xoá'
                  : 'Email'
              }
              value={account.email || 'Chưa cập nhật'}
              isEmpty={!account.email}
              onCopy={
                account.email
                  ? () => onCopyText('Gmail / Email', account.email)
                  : undefined
              }
            />

            <View style={styles.divider} />

            <FieldRow
              icon="shield-outline"
              label="Khóa gốc Authenticator (Secret)"
              value={
                !account.authenticatorSecret
                  ? 'Không có'
                  : showRawSecret
                    ? account.authenticatorSecret
                    : '••••••••••••••••'
              }
              isEmpty={!account.authenticatorSecret}
              extraAction={
                account.authenticatorSecret
                  ? {
                      icon: showRawSecret ? 'eye-off-outline' : 'eye-outline',
                      onPress: () => setShowRawSecret((prev) => !prev),
                    }
                  : undefined
              }
              onCopy={
                account.authenticatorSecret
                  ? () => onCopyText('Secret Key 2FA', account.authenticatorSecret)
                  : undefined
              }
            />
          </View>

          {/* Ảnh Acc (Tải ảnh lên & hiển thị trực quan) */}
          <View style={styles.skinCard}>
            <View style={styles.skinCardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.skinCardTitle}>Ảnh Acc ({photos.length})</Text>
                <Text style={styles.skinCardSub}>
                  Tải ảnh chụp hồ sơ, tướng, trang phục hoặc thông tin acc lên để xem lại nhanh
                </Text>
              </View>
              <Pressable
                disabled={uploadingPhotos}
                onPress={handleUploadPhotos}
                style={styles.skinPickSmallBtn}
              >
                <Ionicons name="cloud-upload-outline" size={14} color="#34D399" />
                <Text style={styles.skinPickSmallText}>
                  {uploadingPhotos ? 'Đang tải...' : 'Tải ảnh'}
                </Text>
              </Pressable>
            </View>

            {photos.length > 0 ? (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                {photos.map((ref, idx) => (
                  <Pressable
                    key={`${ref}_${idx}`}
                    onPress={() => setZoomPhotoIndex(idx)}
                    style={{
                      width: '31%',
                      aspectRatio: 1,
                      borderRadius: 11,
                      overflow: 'hidden',
                      backgroundColor: '#0F172A',
                      borderWidth: 1,
                      borderColor: '#1E293B',
                      position: 'relative',
                    }}
                  >
                    <Image
                      source={{ uri: resolveAccountPhotoUri(ref) }}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="cover"
                    />
                    <Pressable
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleRemovePhotoAt(idx);
                      }}
                      style={{
                        position: 'absolute',
                        top: 5,
                        right: 5,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: 'rgba(15, 23, 42, 0.85)',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name="close" size={13} color="#F87171" />
                    </Pressable>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Pressable
                disabled={uploadingPhotos}
                onPress={handleUploadPhotos}
                style={styles.viewAllSkinsBtn}
              >
                <Ionicons name="images-outline" size={16} color="#0B1120" />
                <Text style={styles.viewAllSkinsText}>
                  Chọn ảnh Acc từ thư viện iPhone để tải lên
                </Text>
              </Pressable>
            )}
          </View>

          {/* Cụm nút Copy nhanh */}
          <Text style={styles.sectionHeader}>SAO CHÉP NHANH</Text>
          <View style={styles.quickActionsGrid}>
            <Pressable
              onPress={() => onCopyText('Form gửi khách', formatBuyerHandover())}
              style={({ pressed }) => [styles.actionBtnPrimary, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="paper-plane-outline" size={18} color="#0B1120" />
              <Text style={styles.actionBtnPrimaryText}>Copy gửi khách</Text>
            </Pressable>

            <Pressable
              onPress={() => onCopyText('Định dạng lưu gốc', formatRawRecord())}
              style={({ pressed }) => [styles.actionBtnSecondary, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="document-text-outline" size={18} color="#E2E8F0" />
              <Text style={styles.actionBtnSecondaryText}>Copy bản gốc đủ</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={confirmDelete}
            style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="trash-outline" size={18} color="#EF4444" />
            <Text style={styles.deleteBtnText}>Xóa tài khoản STT #{account.stt}</Text>
          </Pressable>
        </ScrollView>

        {/* Modal phóng to ảnh Acc toàn màn hình */}
        <Modal
          visible={zoomPhotoIndex !== null && Boolean(photos[zoomPhotoIndex])}
          transparent
          animationType="fade"
          onRequestClose={() => setZoomPhotoIndex(null)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: 'rgba(2, 6, 23, 0.96)',
              justifyContent: 'space-between',
              paddingTop: 52,
              paddingBottom: 34,
              paddingHorizontal: 16,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Pressable
                onPress={() => setZoomPhotoIndex(null)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: '#131C31',
                }}
              >
                <Ionicons name="close" size={18} color="#F8FAFC" />
                <Text style={{ color: '#F8FAFC', fontWeight: '700', fontSize: 13 }}>Đóng</Text>
              </Pressable>

              <Text style={{ color: '#CBD5E1', fontSize: 14, fontWeight: '800' }}>
                Ảnh {(zoomPhotoIndex ?? 0) + 1} / {photos.length}
              </Text>

              <Pressable
                onPress={() => {
                  if (zoomPhotoIndex !== null) {
                    void handleRemovePhotoAt(zoomPhotoIndex);
                  }
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: 'rgba(239, 68, 68, 0.16)',
                  borderWidth: 1,
                  borderColor: 'rgba(239, 68, 68, 0.4)',
                }}
              >
                <Ionicons name="trash-outline" size={15} color="#F87171" />
                <Text style={{ color: '#F87171', fontWeight: '700', fontSize: 12 }}>Xóa</Text>
              </Pressable>
            </View>

            {zoomPhotoIndex !== null && photos[zoomPhotoIndex] && (
              <Image
                source={{ uri: resolveAccountPhotoUri(photos[zoomPhotoIndex]) }}
                style={{ width: '100%', flex: 1, marginVertical: 16 }}
                resizeMode="contain"
              />
            )}

            {photos.length > 1 && zoomPhotoIndex !== null ? (
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
                <Pressable
                  disabled={zoomPhotoIndex <= 0}
                  onPress={() => setZoomPhotoIndex((i) => (i !== null && i > 0 ? i - 1 : i))}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#131C31',
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 12,
                    opacity: zoomPhotoIndex <= 0 ? 0.35 : 1,
                  }}
                >
                  <Ionicons name="chevron-back" size={18} color="#38BDF8" />
                  <Text style={{ color: '#F8FAFC', fontWeight: '700' }}>Ảnh trước</Text>
                </Pressable>
                <Pressable
                  disabled={zoomPhotoIndex >= photos.length - 1}
                  onPress={() =>
                    setZoomPhotoIndex((i) =>
                      i !== null && i < photos.length - 1 ? i + 1 : i
                    )
                  }
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#131C31',
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 12,
                    opacity: zoomPhotoIndex >= photos.length - 1 ? 0.35 : 1,
                  }}
                >
                  <Text style={{ color: '#F8FAFC', fontWeight: '700' }}>Ảnh sau</Text>
                  <Ionicons name="chevron-forward" size={18} color="#38BDF8" />
                </Pressable>
              </View>
            ) : (
              <View style={{ height: 20 }} />
            )}
          </View>
        </Modal>

        {/* Popup kiểm tra số acc đang lưu cho SĐT của tài khoản này (<3 xanh lá, =3 đỏ) */}
        <Modal
          visible={phoneCheckOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPhoneCheckOpen(false)}
        >
          <Pressable
            style={{
              flex: 1,
              backgroundColor: 'rgba(2, 6, 23, 0.8)',
              justifyContent: 'center',
              alignItems: 'center',
              padding: 24,
            }}
            onPress={() => setPhoneCheckOpen(false)}
          >
            <View
              style={{
                width: '100%',
                maxWidth: 300,
                backgroundColor: '#131C31',
                borderRadius: 20,
                borderWidth: 1.5,
                borderColor: '#1E293B',
                padding: 22,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#CBD5E1', fontSize: 15, fontWeight: '800', marginBottom: 14 }}>
                {account.phone}
              </Text>
              <View
                style={{
                  width: 98,
                  height: 98,
                  borderRadius: 49,
                  borderWidth: 3,
                  borderColor: (linkedCount ?? 0) >= 3 ? '#EF4444' : '#10B981',
                  backgroundColor:
                    (linkedCount ?? 0) >= 3
                      ? 'rgba(239, 68, 68, 0.16)'
                      : 'rgba(16, 185, 129, 0.16)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 44,
                    fontWeight: '900',
                    color: (linkedCount ?? 0) >= 3 ? '#EF4444' : '#10B981',
                  }}
                >
                  {linkedCount ?? 0}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: (linkedCount ?? 0) >= 3 ? '#FCA5A5' : '#6EE7B7',
                }}
              >
                {(linkedCount ?? 0) >= 3
                  ? `Đủ tối đa ${linkedCount ?? 0}/3 acc`
                  : `Đang lưu ${linkedCount ?? 0}/3 acc`}
              </Text>
            </View>
          </Pressable>
        </Modal>
      </View>
    </Modal>
  );
};

interface FieldRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  isEmpty?: boolean;
  onCopy?: () => void;
  extraAction?: {
    icon: keyof typeof Ionicons.glyphMap;
    badgeText?: string;
    badgeColor?: string;
    onPress: () => void;
  };
}

const FieldRow: React.FC<FieldRowProps> = ({
  icon,
  label,
  value,
  isEmpty,
  onCopy,
  extraAction,
}) => (
  <View style={styles.fieldRow}>
    <View style={styles.fieldIconWrap}>
      <Ionicons name={icon} size={18} color="#38BDF8" />
    </View>
    <View style={styles.fieldContent}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text
        style={[styles.fieldValue, isEmpty && styles.fieldValueEmpty]}
        selectable={!isEmpty}
      >
        {value}
      </Text>
    </View>
    <View style={styles.fieldActions}>
      {extraAction && (
        <Pressable
          onPress={extraAction.onPress}
          style={[
            styles.smallIconBtn,
            extraAction.badgeColor
              ? {
                  borderWidth: 1,
                  borderColor: extraAction.badgeColor,
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  width: 'auto',
                  paddingHorizontal: 9,
                  flexDirection: 'row',
                  gap: 4,
                }
              : undefined,
          ]}
        >
          {extraAction.badgeText ? (
            <Text style={{ color: extraAction.badgeColor || '#10B981', fontWeight: '900', fontSize: 13 }}>
              {extraAction.badgeText}
            </Text>
          ) : (
            <Ionicons name={extraAction.icon} size={18} color="#94A3B8" />
          )}
        </Pressable>
      )}
      {onCopy && (
        <Pressable onPress={onCopy} style={styles.copyFieldBtn}>
          <Ionicons name="copy-outline" size={16} color="#38BDF8" />
          <Text style={styles.copyFieldText}>Copy</Text>
        </Pressable>
      )}
    </View>
  </View>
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
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    backgroundColor: '#0F172A',
  },
  headerBtn: {
    minWidth: 54,
  },
  closeText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: '600',
  },
  editText: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'right',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 42,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#131C31',
    borderRadius: 16,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 12,
  },
  gameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  gamePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  gamePillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  sttHero: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '900',
  },
  dateText: {
    color: '#64748B',
    fontSize: 12,
  },
  soldSwitchBox: {
    alignItems: 'flex-end',
    gap: 6,
  },
  soldSwitchLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  fieldsCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
    marginBottom: 20,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  fieldIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldContent: {
    flex: 1,
  },
  fieldLabel: {
    color: '#94A3B8',
    fontSize: 12,
    marginBottom: 3,
  },
  fieldValue: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  fieldValueEmpty: {
    color: '#475569',
    fontStyle: 'italic',
    fontWeight: '400',
  },
  fieldActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallIconBtn: {
    padding: 7,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  copyFieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  copyFieldText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: '#1E293B',
    marginLeft: 60,
  },
  sectionHeader: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 4,
  },
  quickActionsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
  },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingVertical: 13,
    borderRadius: 13,
  },
  actionBtnPrimaryText: {
    color: '#0B1120',
    fontSize: 14,
    fontWeight: '800',
  },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#1E293B',
    paddingVertical: 13,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#334155',
  },
  actionBtnSecondaryText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 13,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  deleteBtnText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '700',
  },
  skinCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 14,
    marginBottom: 20,
  },
  skinCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 11,
    gap: 8,
  },
  skinCardTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '800',
  },
  skinCardSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  skinPickSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  skinPickSmallText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '800',
  },
  skinTierRow: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 12,
  },
  skinTierMiniBox: {
    flex: 1,
    backgroundColor: '#0B1120',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 8,
    alignItems: 'center',
  },
  skinTierCount: {
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  skinTierLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  skinThumbStrip: {
    gap: 8,
    paddingBottom: 12,
  },
  skinMiniItem: {
    width: 78,
    backgroundColor: '#0B1120',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  skinMiniImg: {
    width: 78,
    height: 60,
  },
  skinMiniName: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 5,
    paddingVertical: 4,
    textAlign: 'center',
  },
  viewAllSkinsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingVertical: 11,
    borderRadius: 11,
  },
  viewAllSkinsText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
});
