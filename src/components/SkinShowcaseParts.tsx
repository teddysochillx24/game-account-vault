import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SkinSummaryStats } from '../services/skinCatalogService';
import { GameSkinItem, SkinTier } from '../types/account';
import { getTierVisual } from './SkinPickerModal';

export type ShowcaseFilter = 'all' | SkinTier;

/**
 * Bảng thống kê 4 chỉ số trang phục: Tổng hiện có / Toàn game, SSS, SS, Anime VIP.
 */
export const SkinSummaryDashboard: React.FC<{
  summary: SkinSummaryStats;
  filterTier: ShowcaseFilter;
  onToggleTier: (tier: SkinTier) => void;
  title?: string;
}> = ({ summary, filterTier, onToggleTier, title = 'Tổng trang phục hiện có' }) => (
  <View style={styles.dashboardCard}>
    <View style={styles.totalRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.totalTitle}>{title}</Text>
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
        onPress={() => onToggleTier('sss')}
      />
      <TierStatBox
        title="SS"
        count={summary.ssCount}
        color="#C084FC"
        active={filterTier === 'ss'}
        onPress={() => onToggleTier('ss')}
      />
      <TierStatBox
        title="Anime VIP"
        count={summary.animeVipCount}
        color="#EC4899"
        active={filterTier === 'anime_vip'}
        onPress={() => onToggleTier('anime_vip')}
      />
    </View>
  </View>
);

export const SkinTierFilterBar: React.FC<{
  summary: SkinSummaryStats;
  filterTier: ShowcaseFilter;
  onSelectTier: (tier: ShowcaseFilter) => void;
}> = ({ summary, filterTier, onSelectTier }) => (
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
        onPress={() => onSelectTier('all')}
      />
      <FilterPill
        label={`SSS (${summary.sssCount})`}
        active={filterTier === 'sss'}
        color="#F59E0B"
        onPress={() => onSelectTier('sss')}
      />
      <FilterPill
        label={`SS (${summary.ssCount})`}
        active={filterTier === 'ss'}
        color="#C084FC"
        onPress={() => onSelectTier('ss')}
      />
      <FilterPill
        label={`Anime VIP (${summary.animeVipCount})`}
        active={filterTier === 'anime_vip'}
        color="#EC4899"
        onPress={() => onSelectTier('anime_vip')}
      />
      <FilterPill
        label={`Khác (${summary.otherCount})`}
        active={filterTier === 'other'}
        color="#94A3B8"
        onPress={() => onSelectTier('other')}
      />
    </ScrollView>
  </View>
);

export const SkinShowcaseCard: React.FC<{
  item: GameSkinItem;
  onPress: () => void;
  onRemove?: () => void;
}> = ({ item, onPress, onRemove }) => {
  const tierMeta = getTierVisual(item.tier);
  return (
    <Pressable
      onPress={onPress}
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
        {onRemove && (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            hitSlop={8}
            style={styles.removeBadge}
          >
            <Ionicons name="close" size={13} color="#F8FAFC" />
          </Pressable>
        )}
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
};

export const SkinZoomModal: React.FC<{
  skin: GameSkinItem | null;
  onClose: () => void;
}> = ({ skin, onClose }) => (
  <Modal
    visible={skin !== null}
    transparent
    animationType="fade"
    onRequestClose={onClose}
  >
    <Pressable style={styles.zoomBackdrop} onPress={onClose}>
      {skin && (
        <View style={styles.zoomCard}>
          <Image
            source={{ uri: skin.splash || skin.thumb }}
            style={styles.zoomImg}
            resizeMode="contain"
          />
          <Text style={styles.zoomTitle}>{skin.name}</Text>
          <Text style={styles.zoomSub}>
            Tướng {skin.hero} • {skin.subLabel}
          </Text>
        </View>
      )}
    </Pressable>
  </Modal>
);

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
  dashboardCard: {
    marginHorizontal: 14,
    marginTop: 10,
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
  removeBadge: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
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
