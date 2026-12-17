import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { GAME_LABELS, GameAccount } from '../types/account';
import { getPhoneChangeStatus } from '../utils/phoneParser';
import { generateTotp } from '../utils/totp';
import { TotpBadge } from './TotpBadge';

interface AccountDetailModalProps {
  account: GameAccount | null;
  visible: boolean;
  nowMs: number;
  onClose: () => void;
  onEdit: (account: GameAccount) => void;
  onDelete: (id: string) => void;
  onToggleSold: (id: string) => void;
  onCopyText: (label: string, value: string) => void;
}

export const AccountDetailModal: React.FC<AccountDetailModalProps> = ({
  account,
  visible,
  nowMs,
  onClose,
  onEdit,
  onDelete,
  onToggleSold,
  onCopyText,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showRawSecret, setShowRawSecret] = useState(false);

  if (!account) return null;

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
            {gameTheme.short} • STT #{account.stt}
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
              label="Số điện thoại"
              value={account.phone || 'Chưa cập nhật'}
              isEmpty={!account.phone}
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

            <View style={styles.divider} />

            <FieldRow
              icon="mail-outline"
              label="Email"
              value={account.email || 'Chưa cập nhật'}
              isEmpty={!account.email}
              onCopy={
                account.email ? () => onCopyText('Email', account.email) : undefined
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
        <Pressable onPress={extraAction.onPress} style={styles.smallIconBtn}>
          <Ionicons name={extraAction.icon} size={18} color="#94A3B8" />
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
});
