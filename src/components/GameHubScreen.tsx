import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CURRENT_APP_VERSION } from '../services/updateService';
import {
  AppVersionManifest,
  GameAccount,
  GameType,
  GoogleUserProfile,
  PhoneNumberRecord,
} from '../types/account';
import { normalizePhoneDigits, resolvePhoneAccCount } from '../utils/phoneParser';

interface GameHubScreenProps {
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  googleUser: GoogleUserProfile | null;
  hasUpdate: boolean;
  updateManifest: AppVersionManifest | null;
  canLock: boolean;
  onSelectGame: (game: GameType) => void;
  onQuickAddGame: (game: GameType) => void;
  onOpenSkinChecker: () => void;
  onOpenPhoneManager: () => void;
  onOpenSettings: () => void;
  onOpenGoogle: () => void;
  onOpenUpdate: () => void;
  onLockNow: () => void;
}

export const GameHubScreen: React.FC<GameHubScreenProps> = ({
  accounts,
  phones,
  googleUser,
  hasUpdate,
  updateManifest,
  canLock,
  onSelectGame,
  onQuickAddGame,
  onOpenSkinChecker,
  onOpenPhoneManager,
  onOpenSettings,
  onOpenGoogle,
  onOpenUpdate,
  onLockNow,
}) => {
  const lqAccounts = accounts.filter((a) => a.game === 'lienquan');
  const lqAvailable = lqAccounts.filter((a) => !a.isSold).length;
  const lqSold = lqAccounts.length - lqAvailable;

  const ffAccounts = accounts.filter((a) => a.game === 'freefire');
  const ffAvailable = ffAccounts.filter((a) => !a.isSold).length;
  const ffSold = ffAccounts.length - ffAvailable;

  let phonesUnder3 = 0;
  let phonesFull3 = 0;
  for (const p of phones) {
    const norm = normalizePhoneDigits(p.phone);
    const linked = accounts.filter((a) => normalizePhoneDigits(a.phone) === norm).length;
    const count = resolvePhoneAccCount(p, linked);
    if (count >= 3) phonesFull3++;
    else phonesUnder3++;
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Thanh đỉnh */}
      <View style={styles.header}>
        <View>
          <Text style={styles.appTitle}>Kho Acc Game</Text>
          <Text style={styles.appSub}>Chọn kho game để quản lý & nhập tài khoản</Text>
        </View>

        <View style={styles.headerBtns}>
          {canLock && (
            <Pressable onPress={onLockNow} style={styles.iconBtn}>
              <Ionicons name="lock-closed-outline" size={20} color="#CBD5E1" />
            </Pressable>
          )}
          <Pressable onPress={onOpenSettings} style={styles.iconBtn}>
            <Ionicons name="settings-outline" size={20} color="#CBD5E1" />
          </Pressable>
        </View>
      </View>

      {/* Banner thông báo có bản cập nhật mới */}
      {hasUpdate && (
        <Pressable
          onPress={onOpenUpdate}
          style={({ pressed }) => [
            styles.updateBanner,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={styles.updateIconBox}>
            <Ionicons name="sparkles" size={18} color="#0B1120" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.updateBannerTitle}>
              Đã có phiên bản mới v{updateManifest?.latestVersion || ''}
            </Text>
            <Text style={styles.updateBannerSub}>
              Bấm để tự động sao lưu dữ liệu & cập nhật ngay
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#38BDF8" />
        </Pressable>
      )}

      {/* Thanh trạng thái Google / Tự động sao lưu */}
      <Pressable
        onPress={googleUser ? onOpenSettings : onOpenGoogle}
        style={styles.syncStatusBar}
      >
        <Ionicons
          name={googleUser ? 'cloud-done' : 'shield-checkmark-outline'}
          size={17}
          color={googleUser ? '#34D399' : '#38BDF8'}
        />
        <Text style={styles.syncStatusText} numberOfLines={1}>
          {googleUser
            ? `Google Cloud: ${googleUser.email} (Tự động sao lưu bật)`
            : 'Chế độ Offline (Tự sao lưu trên máy • Bấm để gắn Google)'}
        </Text>
        <Ionicons name="chevron-forward" size={15} color="#64748B" />
      </Pressable>

      {/* THẺ 1: LIÊN QUÂN MOBILE */}
      <Pressable
        onPress={() => onSelectGame('lienquan')}
        style={({ pressed }) => [
          styles.gameCard,
          styles.lqCard,
          pressed && { opacity: 0.9 },
        ]}
      >
        <View style={styles.gameCardTop}>
          <Image
            source={require('../../assets/icons/icon-lienquan.png')}
            style={styles.gameThumb}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.lqTag}>KHO TÀI KHOẢN #1</Text>
            <Text style={styles.gameName}>Liên Quân Mobile</Text>
            <Text style={styles.gameStats}>
              Sẵn kho: <Text style={styles.greenNum}>{lqAvailable}</Text> • Đã bán:{' '}
              <Text style={styles.mutedNum}>{lqSold}</Text> • Tổng: {lqAccounts.length}
            </Text>
          </View>
          <Ionicons name="chevron-forward-circle" size={28} color="#F59E0B" />
        </View>

        <View style={styles.gameCardActions}>
          <Pressable
            onPress={() => onSelectGame('lienquan')}
            style={styles.enterVaultBtn}
          >
            <Ionicons name="list-outline" size={16} color="#F8FAFC" />
            <Text style={styles.enterVaultText}>Mở danh sách</Text>
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onQuickAddGame('lienquan');
            }}
            style={[styles.quickAddBtn, { backgroundColor: '#F59E0B' }]}
          >
            <Ionicons name="add-circle-outline" size={17} color="#0B1120" />
            <Text style={styles.quickAddText}>Nhập Acc Liên Quân</Text>
          </Pressable>
        </View>
      </Pressable>

      {/* THẺ 2: FREE FIRE */}
      <Pressable
        onPress={() => onSelectGame('freefire')}
        style={({ pressed }) => [
          styles.gameCard,
          styles.ffCard,
          pressed && { opacity: 0.9 },
        ]}
      >
        <View style={styles.gameCardTop}>
          <Image
            source={require('../../assets/icons/icon-freefire.png')}
            style={styles.gameThumb}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.ffTag}>KHO TÀI KHOẢN #2</Text>
            <Text style={styles.gameName}>Free Fire</Text>
            <Text style={styles.gameStats}>
              Sẵn kho: <Text style={styles.greenNum}>{ffAvailable}</Text> • Đã bán:{' '}
              <Text style={styles.mutedNum}>{ffSold}</Text> • Tổng: {ffAccounts.length}
            </Text>
          </View>
          <Ionicons name="chevron-forward-circle" size={28} color="#F97316" />
        </View>

        <View style={styles.gameCardActions}>
          <Pressable
            onPress={() => onSelectGame('freefire')}
            style={styles.enterVaultBtn}
          >
            <Ionicons name="list-outline" size={16} color="#F8FAFC" />
            <Text style={styles.enterVaultText}>Mở danh sách</Text>
          </Pressable>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onQuickAddGame('freefire');
            }}
            style={[styles.quickAddBtn, { backgroundColor: '#F97316' }]}
          >
            <Ionicons name="add-circle-outline" size={17} color="#0B1120" />
            <Text style={styles.quickAddText}>Nhập Acc Free Fire</Text>
          </Pressable>
        </View>
      </Pressable>

      {/* THẺ CHUYÊN BIỆT: QUẢN LÝ SỐ ĐIỆN THOẠI (SIM & ĐẾM TỐI ĐA 3 ACC) */}
      <Pressable
        onPress={onOpenPhoneManager}
        style={({ pressed }) => [
          styles.phoneHubCard,
          pressed && { opacity: 0.9 },
        ]}
      >
        <View style={styles.phoneHubIconWrap}>
          <Ionicons name="call" size={22} color="#10B981" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.phoneHubTag}>QUẢN LÝ SIM & EXCEL GOOGLE</Text>
          <Text style={styles.checkerTitle}>Số Điện Thoại ({phones.length})</Text>
          <Text style={styles.checkerSub}>
            Còn chỗ (&lt;3): <Text style={{ color: '#10B981', fontWeight: '800' }}>{phonesUnder3}</Text> • Đủ 3 acc:{' '}
            <Text style={{ color: '#EF4444', fontWeight: '800' }}>{phonesFull3}</Text> • Nhập/Xuất Excel
          </Text>
        </View>
        <View style={[styles.checkerGoPill, { backgroundColor: '#10B981' }]}>
          <Text style={styles.checkerGoText}>Mở</Text>
          <Ionicons name="arrow-forward" size={14} color="#0B1120" />
        </View>
      </Pressable>

      {/* THẺ CHUYÊN BIỆT: KIỂM TRA & ĐỊNH GIÁ SKIN LIÊN QUÂN (TÁCH RIÊNG) */}
      <Pressable
        onPress={onOpenSkinChecker}
        style={({ pressed }) => [
          styles.checkerCard,
          pressed && { opacity: 0.9 },
        ]}
      >
        <View style={styles.checkerIconWrap}>
          <Ionicons name="sparkles" size={24} color="#38BDF8" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.checkerTag}>CÔNG CỤ ĐỊNH GIÁ TÁCH RIÊNG</Text>
          <Text style={styles.checkerTitle}>Kiểm Tra & Định Giá Skin</Text>
          <Text style={styles.checkerSub}>
            Mở Web Check riêng • Quét ảnh game • Thống kê SSS / SS / Anime VIP
          </Text>
        </View>
        <View style={styles.checkerGoPill}>
          <Text style={styles.checkerGoText}>Mở</Text>
          <Ionicons name="arrow-forward" size={14} color="#0B1120" />
        </View>
      </Pressable>

      <Text style={styles.footerText}>
        Kho Acc Game v{CURRENT_APP_VERSION} • Bảo mật AES-256 & 2FA TOTP
      </Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  appTitle: {
    color: '#F8FAFC',
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  appSub: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 2,
  },
  headerBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: '#38BDF8',
    borderRadius: 15,
    padding: 13,
    marginBottom: 12,
  },
  updateIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#38BDF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateBannerTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  updateBannerSub: {
    color: '#BAE6FD',
    fontSize: 12,
    marginTop: 1,
  },
  syncStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#131C31',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 18,
  },
  syncStatusText: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  gameCard: {
    backgroundColor: '#131C31',
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1.5,
  },
  lqCard: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  ffCard: {
    borderColor: 'rgba(249, 115, 22, 0.45)',
  },
  gameCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  gameThumb: {
    width: 62,
    height: 62,
    borderRadius: 16,
  },
  lqTag: {
    color: '#F59E0B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  ffTag: {
    color: '#F97316',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  gameName: {
    color: '#F8FAFC',
    fontSize: 21,
    fontWeight: '900',
    marginBottom: 4,
  },
  gameStats: {
    color: '#94A3B8',
    fontSize: 13,
  },
  greenNum: {
    color: '#34D399',
    fontWeight: '800',
  },
  mutedNum: {
    color: '#CBD5E1',
    fontWeight: '700',
  },
  gameCardActions: {
    flexDirection: 'row',
    gap: 10,
  },
  enterVaultBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 12,
  },
  enterVaultText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  quickAddBtn: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  quickAddText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  footerText: {
    color: '#475569',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
  checkerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#131C31',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.45)',
  },
  checkerIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkerTag: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  checkerTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 2,
  },
  checkerSub: {
    color: '#94A3B8',
    fontSize: 11,
    lineHeight: 16,
  },
  checkerGoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  checkerGoText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  phoneHubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#131C31',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  phoneHubIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneHubTag: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
});
