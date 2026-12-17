import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  normalizeVietnameseText,
  summarizeAccountSkins,
} from '../services/skinCatalogService';
import { GameAccount, GameSkinItem, SkinTier } from '../types/account';
import { getTierVisual } from './SkinPickerModal';

type ShowcaseFilter = 'all' | SkinTier;

interface AccountSkinsModalProps {
  visible: boolean;
  account: GameAccount | null;
  catalog: GameSkinItem[];
  onClose: () => void;
  onEditSkins: () => void;
  onCopySkinSummary: (text: string) => void;
}

export const AccountSkinsModal: React.FC<AccountSkinsModalProps> = ({
  visible,
  account,
  catalog,
  onClose,
  onEditSkins,
  onCopySkinSummary,
}) => {
  const [filterTier, setFilterTier] = useState<ShowcaseFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomSkin, setZoomSkin] = useState<GameSkinItem | null>(null);

  const summary = useMemo(() => {
    if (!account) {
      return summarizeAccountSkins([], catalog);
    }
    return summarizeAccountSkins(
      account.ownedSkinIds,
      catalog,
      account.reportedTotalSkins
    );
  }, [account, catalog]);

  const filteredSkins = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery);
    return summary.ownedSkins.filter((s) => {
      if (filterTier !== 'all' && s.tier !== filterTier) return false;
      if (!q) return true;
      return (
        normalizeVietnameseText(s.name).includes(q) ||
        normalizeVietnameseText(s.hero).includes(q)
      );
    });
  }, [summary.ownedSkins, filterTier, searchQuery]);

  if (!account) return null;

  const buildCopyText = () => {
    const lines: string[] = [
      `[Tủ Trang Phục Liên Quân • STT #${account.stt}]`,
      `Tổng skin hiện có: ${summary.displayTotal} / ${summary.totalGameSkins} skin trong game`,
      `- SSS: ${summary.sssCount} | SS: ${summary.ssCount} | Anime VIP: ${summary.animeVipCount}`,
    ];
    const vipList = summary.ownedSkins.filter((s) => s.tier !== 'other');
    if (vipList.length > 0) {
      lines.push('Danh sách trang phục VIP:');
      for (const s of vipList) {
        const tag = s.tier === 'sss' ? 'SSS' : s.tier === 'anime_vip' ? 'Anime VIP' : 'SS';
        lines.push(`• [${tag}] ${s.name}`);
      }
    }
    return lines.join('\n');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="chevron-back" size={20} color="#38BDF8" />
            <Text style={styles.backText}>Đóng</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Trang phục • STT #{account.stt}</Text>
          <Pressable onPress={onEditSkins} style={styles.headerEditBtn}>
            <Text style={styles.editText}>Chọn skin</Text>
          </Pressable>
        </View>

        {/* Bảng tổng hợp 4 chỉ số theo yêu cầu */}
        <View style={styles.dashboardCard}>
          <View style={styles.totalRow}>
            <View>
              <Text style={styles.totalTitle}>Tổng trang phục hiện có</Text>
              <Text style={styles.totalGameSub}>
                Tổng skin toàn game hiện nay: {summary.totalGameSkins} trang phục
              </Text>
            </View>
            <Text style={styles.totalBigNum}>
              {summary.displayTotal}
              <Text style={styles.totalSlash}>/{summary.totalGameSkins}</Text>
            </Text>
          </View>

          <View style={styles.tierCardsRow}>
            <TierStatBox
              title="SSS"
              count={summary.sssCount}
              color="#F59E0B"
              active={filterTier === 'sss'}
              onPress={() => setFilterTier((p) => (p === 'sss' ? 'all' : 'sss'))}
            />
            <TierStatBox
              title="SS"
              count={summary.ssCount}
              color="#C084FC"
              active={filterTier === 'ss'}
              onPress={() => setFilterTier((p) => (p === 'ss' ? 'all' : 'ss'))}
            />
            <TierStatBox
              title="Anime VIP"
              count={summary.animeVipCount}
              color="#EC4899"
              active={filterTier === 'anime_vip'}
              onPress={() =>
                setFilterTier((p) => (p === 'anime_vip' ? 'all' : 'anime_vip'))
              }
            />
          </View>
        </View>

        {/* Tìm kiếm + Copy danh sách skin */}
        <View style={styles.searchRow}>
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={16} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder="Tìm trong tủ đồ acc này..."
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
          </View>

          <Pressable
            onPress={() => onCopySkinSummary(buildCopyText())}
            style={styles.copyBtn}
          >
            <Ionicons name="copy-outline" size={15} color="#0B1120" />
            <Text style={styles.copyBtnText}>Copy gửi khách</Text>
          </Pressable>
        </View>

        {/* Tab lọc nhanh */}
        <View style={{ maxHeight: 42 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterTabsRow}
          >
            <FilterPill
              label={`Tất cả (${summary.ownedCount})`}
              active={filterTier === 'all'}
              color="#38BDF8"
              onPress={() => setFilterTier('all')}
            />
            <FilterPill
              label={`SSS (${summary.sssCount})`}
              active={filterTier === 'sss'}
              color="#F59E0B"
              onPress={() => setFilterTier('sss')}
            />
            <FilterPill
              label={`SS (${summary.ssCount})`}
              active={filterTier === 'ss'}
              color="#C084FC"
              onPress={() => setFilterTier('ss')}
            />
            <FilterPill
              label={`Anime VIP (${summary.animeVipCount})`}
              active={filterTier === 'anime_vip'}
              color="#EC4899"
              onPress={() => setFilterTier('anime_vip')}
            />
            <FilterPill
              label={`Khác (${summary.otherCount})`}
              active={filterTier === 'other'}
              color="#94A3B8"
              onPress={() => setFilterTier('other')}
            />
          </ScrollView>
        </View>

        {/* Lưới hình ảnh & tên trang phục */}
        <FlatList
          data={filteredSkins}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          renderItem={({ item }) => {
            const tierMeta = getTierVisual(item.tier);
            return (
              <Pressable
                onPress={() => setZoomSkin(item)}
                style={[styles.skinCard, { borderColor: tierMeta.color }]}
              >
                <View style={styles.imageWrap}>
                  {item.thumb ? (
                    <Image
                      source={{ uri: item.thumb }}
                      style={styles.skinImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.noImg}>
                      <Ionicons name="image-outline" size={24} color="#475569" />
                    </View>
                  )}
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: tierMeta.badgeBg, borderColor: tierMeta.color },
                    ]}
                  >
                    <Text style={[styles.badgeText, { color: tierMeta.color }]}>
                      {tierMeta.short}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardFooter}>
                  <Text style={styles.skinName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={styles.skinSub} numberOfLines={1}>
                    {item.subLabel}
                  </Text>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="shirt-outline" size={38} color="#475569" />
              <Text style={styles.emptyTitle}>
                {summary.ownedCount === 0
                  ? 'Chưa chọn trang phục cho tài khoản này'
                  : 'Không có trang phục thuộc nhóm đang lọc'}
              </Text>
              {summary.ownedCount === 0 && (
                <Pressable onPress={onEditSkins} style={styles.emptyBtn}>
                  <Ionicons name="add-circle-outline" size={18} color="#0B1120" />
                  <Text style={styles.emptyBtnText}>
                    Mở kho {summary.totalGameSkins} Skin để chọn
                  </Text>
                </Pressable>
              )}
            </View>
          }
        />

        {/* Modal phóng to ảnh nền (Splash Art) khi chạm vào skin */}
        <Modal
          visible={zoomSkin !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setZoomSkin(null)}
        >
          <Pressable style={styles.zoomBackdrop} onPress={() => setZoomSkin(null)}>
            {zoomSkin && (
              <View style={styles.zoomCard}>
                <Image
                  source={{ uri: zoomSkin.splash || zoomSkin.thumb }}
                  style={styles.zoomImg}
                  resizeMode="contain"
                />
                <Text style={styles.zoomTitle}>{zoomSkin.name}</Text>
                <Text style={styles.zoomSub}>
                  Tướng {zoomSkin.hero} • {zoomSkin.subLabel}
                </Text>
              </View>
            )}
          </Pressable>
        </Modal>
      </View>
    </Modal>
  );
};

const TierStatBox: React.FC<{
  title: string;
  count: number;
  color: string;
  active: boolean;
  onPress: () => void;
}> = ({ title, count, color, active, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.tierBox,
      active && { borderColor: color, backgroundColor: 'rgba(255,255,255,0.05)' },
    ]}
  >
    <Text style={[styles.tierBoxCount, { color }]}>{count}</Text>
    <Text style={styles.tierBoxLabel}>{title}</Text>
  </Pressable>
);

const FilterPill: React.FC<{
  label: string;
  active: boolean;
  color: string;
  onPress: () => void;
}> = ({ label, active, color, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.filterPill,
      active && { borderColor: color, backgroundColor: '#1E293B' },
    ]}
  >
    <Text style={[styles.filterPillText, active && { color }]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
    paddingTop: 48,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 72,
  },
  backText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  headerEditBtn: {
    minWidth: 72,
    alignItems: 'flex-end',
  },
  editText: {
    color: '#34D399',
    fontSize: 14,
    fontWeight: '800',
  },
  dashboardCard: {
    margin: 14,
    marginBottom: 10,
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 10,
  },
  totalTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '800',
  },
  totalGameSub: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 2,
  },
  totalBigNum: {
    color: '#38BDF8',
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  totalSlash: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '700',
  },
  tierCardsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tierBox: {
    flex: 1,
    backgroundColor: '#0B1120',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#1E293B',
    paddingVertical: 10,
    alignItems: 'center',
  },
  tierBoxCount: {
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  tierBoxLabel: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
    marginBottom: 6,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 10,
    height: 38,
    gap: 7,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 11,
    height: 38,
    borderRadius: 11,
  },
  copyBtnText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  filterTabsRow: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 7,
    alignItems: 'center',
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  filterPillText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  gridContent: {
    padding: 14,
    paddingBottom: 42,
  },
  gridRow: {
    gap: 10,
  },
  skinCard: {
    flex: 1,
    backgroundColor: '#131C31',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 10,
  },
  imageWrap: {
    width: '100%',
    height: 118,
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  skinImg: {
    width: '100%',
    height: '100%',
  },
  noImg: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 7,
    left: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '900',
  },
  cardFooter: {
    padding: 9,
  },
  skinName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    minHeight: 32,
  },
  skinSub: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 3,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
    gap: 12,
  },
  emptyTitle: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
  },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  zoomCard: {
    width: '100%',
    alignItems: 'center',
  },
  zoomImg: {
    width: '100%',
    height: 320,
    borderRadius: 16,
    marginBottom: 14,
  },
  zoomTitle: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  zoomSub: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
});
