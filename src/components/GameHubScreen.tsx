import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CURRENT_APP_VERSION } from '../services/updateService';
import {
  AppIconKey,
  AppVersionManifest,
  CloudUserProfile,
  GameAccount,
  GameType,
  PhoneNumberRecord,
} from '../types/account';
import { getAppIconOption } from '../utils/appIcons';
import {
  getSimExpiryStatus,
  normalizePhoneDigits,
  resolvePhoneAccCount,
} from '../utils/phoneParser';

interface GameHubScreenProps {
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  googleUser: CloudUserProfile | null;
  preferredIcon?: AppIconKey;
  hasUpdate: boolean;
  updateManifest: AppVersionManifest | null;
  canLock: boolean;
  onSelectGame: (game: GameType) => void;
  onQuickAddGame: (game: GameType) => void;
  onOpenSkinChecker: () => void;
  onOpenSkinCollage: () => void;
  onOpenPhoneManager: () => void;
  onOpenExpiringPhones?: () => void;
  onOpenSettings: () => void;
  onOpenGoogle: () => void;
  onOpenUpdate: () => void;
  onLockNow: () => void;
}

export const GameHubScreen: React.FC<GameHubScreenProps> = ({
  accounts,
  phones,
  googleUser,
  preferredIcon,
  hasUpdate,
  updateManifest,
  canLock,
  onSelectGame,
  onQuickAddGame,
  onOpenSkinChecker,
  onOpenSkinCollage,
  onOpenPhoneManager,
  onOpenExpiringPhones,
  onOpenSettings,
  onOpenGoogle,
  onOpenUpdate,
  onLockNow,
}) => {
  const lqAvailable = accounts.filter((a) => !a.isSold).length;
  const lqSold = accounts.length - lqAvailable;
  const currentIconOpt = getAppIconOption(preferredIcon);

  let phonesUnder3 = 0;
  let phonesFull3 = 0;
  let urgentExpirySims = 0;
  const nowMs = Date.now();
  for (const p of phones) {
    const norm = normalizePhoneDigits(p.phone);
    const linked = accounts.filter((a) => normalizePhoneDigits(a.phone) === norm).length;
    const count = resolvePhoneAccCount(p, linked);
    if (count >= 3) phonesFull3++;
    else phonesUnder3++;
    if (getSimExpiryStatus(p.simExpiryDate, nowMs)?.isUrgent3Days) {
      urgentExpirySims++;
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Thanh đỉnh */}
      <View style={styles.header}>
        <View style={styles.headerBrandRow}>
          <Image source={currentIconOpt.source} style={styles.headerBrandIcon} />
          <View>
            <Text style={styles.appTitle}>Kho Acc Liên Quân</Text>
            <Text style={styles.appSub}>Quản lý tài khoản, SIM & định giá trang phục</Text>
          </View>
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

      {/* Banner cảnh báo khẩn: SIM còn <= 3 ngày hoặc đã quá hạn */}
      {urgentExpirySims > 0 && (
        <Pressable
          onPress={onOpenExpiringPhones || onOpenPhoneManager}
          style={({ pressed }) => [
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 11,
              backgroundColor: 'rgba(239, 68, 68, 0.14)',
              borderWidth: 1,
              borderColor: '#EF4444',
              borderRadius: 15,
              padding: 13,
              marginBottom: 12,
            },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              backgroundColor: '#EF4444',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="notifications" size={18} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FEE2E2', fontSize: 14, fontWeight: '800' }}>
              {urgentExpirySims} SIM đang ở 3 ngày cuối / hết hạn!
            </Text>
            <Text style={{ color: '#FCA5A5', fontSize: 12, marginTop: 1 }}>
              Bấm để xem ngay & đánh dấu Đã nạp tiền (+30 ngày)
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#F87171" />
        </Pressable>
      )}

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

      {/* Thanh trạng thái Đồng bộ Cloud 2 thiết bị */}
      <Pressable
        onPress={googleUser ? onOpenSettings : onOpenGoogle}
        style={styles.syncStatusBar}
      >
        <Ionicons
          name={googleUser ? 'cloud-done' : 'sync-circle-outline'}
          size={17}
          color={googleUser ? '#34D399' : '#38BDF8'}
        />
        <Text style={styles.syncStatusText} numberOfLines={1}>
          {googleUser
            ? `Đồng bộ Cloud: ${googleUser.label} (Đang bật)`
            : 'Chế độ Offline • Bấm để đồng bộ 2 máy (Mã Đồng Bộ / Email)'}
        </Text>
        <Ionicons name="chevron-forward" size={15} color="#64748B" />
      </Pressable>

      {/* THẺ CHÍNH: LIÊN QUÂN MOBILE */}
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
            <Text style={styles.lqTag}>KHO TÀI KHOẢN CHÍNH</Text>
            <Text style={styles.gameName}>Liên Quân Mobile</Text>
            <Text style={styles.gameStats}>
              Sẵn kho: <Text style={styles.greenNum}>{lqAvailable}</Text> • Đã bán:{' '}
              <Text style={styles.mutedNum}>{lqSold}</Text> • Tổng: {accounts.length}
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
          <Text style={styles.phoneHubTag}>QUẢN LÝ SIM & CHECK TỰ ĐỘNG</Text>
          <Text style={styles.checkerTitle}>Số Điện Thoại ({phones.length})</Text>
          <Text style={styles.checkerSub}>
            Còn chỗ (&lt;3): <Text style={{ color: '#10B981', fontWeight: '800' }}>{phonesUnder3}</Text> • Đủ 3 acc:{' '}
            <Text style={{ color: '#EF4444', fontWeight: '800' }}>{phonesFull3}</Text> • Check nối tiếp
          </Text>
        </View>
        <View style={[styles.checkerGoPill, { backgroundColor: '#10B981' }]}>
          <Text style={styles.checkerGoText}>Mở</Text>
          <Ionicons name="arrow-forward" size={14} color="#0B1120" />
        </View>
      </Pressable>

      {/* THẺ CHUYÊN BIỆT: WEB CHECK SKIN LIÊN QUÂN NỘI BỘ */}
      <Pressable
        onPress={onOpenSkinChecker}
        style={({ pressed }) => [
          styles.checkerCard,
          pressed && { opacity: 0.9 },
        ]}
      >
        <View style={styles.checkerIconWrap}>
          <Ionicons name="globe" size={24} color="#38BDF8" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.checkerTag}>WEB CHECK TÍCH HỢP SẴN</Text>
          <Text style={styles.checkerTitle}>Web Check Skin Liên Quân</Text>
          <Text style={styles.checkerSub}>
            Quét tới 60 ảnh game • Dán viết tắt • Bảng Web Check 3 cột &amp; Xuất HTML
          </Text>
        </View>
        <View style={styles.checkerGoPill}>
          <Text style={styles.checkerGoText}>Mở</Text>
          <Ionicons name="arrow-forward" size={14} color="#0B1120" />
        </View>
      </Pressable>

      {/* THẺ CHUYÊN BIỆT: GHÉP ẢNH SKIN LIÊN QUÂN CHUẨN SHOP */}
      <Pressable
        onPress={onOpenSkinCollage}
        style={({ pressed }) => [
          styles.checkerCard,
          {
            borderColor: 'rgba(236, 72, 153, 0.45)',
            backgroundColor: 'rgba(236, 72, 153, 0.08)',
          },
          pressed && { opacity: 0.9 },
        ]}
      >
        <View
          style={[
            styles.checkerIconWrap,
            {
              backgroundColor: 'rgba(236, 72, 153, 0.16)',
              borderColor: 'rgba(236, 72, 153, 0.38)',
            },
          ]}
        >
          <Ionicons name="grid" size={23} color="#F472B6" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.checkerTag, { color: '#F472B6' }]}>
            GHÉP ẢNH FULL ACC 4K • BỎ BẬC A
          </Text>
          <Text style={styles.checkerTitle}>Ghép Ảnh Skin Liên Quân</Text>
          <Text style={styles.checkerSub}>
            Tải gói tài nguyên offline • Ưu tiên EVO / 3S / 2S / S • Khung bậc, nút bấm &amp; hạ gục
          </Text>
        </View>
        <View style={[styles.checkerGoPill, { backgroundColor: '#F472B6' }]}>
          <Text style={styles.checkerGoText}>Ghép</Text>
          <Ionicons name="arrow-forward" size={14} color="#0B1120" />
        </View>
      </Pressable>

      <Text style={styles.footerText}>
        Kho Acc Liên Quân v{CURRENT_APP_VERSION} • Bảo mật AES-256 & 2FA TOTP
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
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  headerBrandIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  appTitle: {
    color: '#F8FAFC',
    fontSize: 22,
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
