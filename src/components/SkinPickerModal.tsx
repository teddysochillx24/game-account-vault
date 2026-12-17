import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  matchSkinsFromText,
  normalizeVietnameseText,
  summarizeAccountSkins,
} from '../services/skinCatalogService';
import { GameSkinItem, SkinTier } from '../types/account';

type PickerTab = 'all' | SkinTier | 'selected';

interface SkinPickerModalProps {
  visible: boolean;
  catalog: GameSkinItem[];
  initialSelectedIds: string[];
  onClose: () => void;
  onConfirm: (selectedIds: string[]) => void;
  onRefreshCatalog: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const SkinPickerModal: React.FC<SkinPickerModalProps> = ({
  visible,
  catalog,
  initialSelectedIds,
  onClose,
  onConfirm,
  onRefreshCatalog,
  onToast,
}) => {
  const [selectedSet, setSelectedSet] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<PickerTab>('sss');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedSet(new Set(initialSelectedIds));
      setSearchQuery('');
      setShowPasteBox(false);
      setPasteText('');
    }
  }, [visible, initialSelectedIds]);

  const tierTotals = useMemo(() => {
    let sss = 0;
    let ss = 0;
    let anime = 0;
    let other = 0;
    for (const s of catalog) {
      if (s.tier === 'sss') sss++;
      else if (s.tier === 'ss') ss++;
      else if (s.tier === 'anime_vip') anime++;
      else other++;
    }
    return { total: catalog.length, sss, ss, anime, other };
  }, [catalog]);

  const selectedSummary = useMemo(
    () => summarizeAccountSkins(Array.from(selectedSet), catalog),
    [selectedSet, catalog]
  );

  const filteredSkins = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery);
    return catalog.filter((skin) => {
      if (activeTab === 'selected') {
        if (!selectedSet.has(skin.id)) return false;
      } else if (activeTab !== 'all') {
        if (skin.tier !== activeTab) return false;
      }

      if (!q) return true;
      return (
        normalizeVietnameseText(skin.name).includes(q) ||
        normalizeVietnameseText(skin.hero).includes(q) ||
        normalizeVietnameseText(skin.subLabel).includes(q)
      );
    });
  }, [catalog, activeTab, searchQuery, selectedSet]);

  const toggleSkin = (id: string) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApplyPasteList = () => {
    if (!pasteText.trim()) return;
    const { matched, unmatchedLines } = matchSkinsFromText(pasteText, catalog);
    if (matched.length === 0) {
      onToast('Không tìm thấy trang phục khớp trong danh sách vừa dán');
      return;
    }

    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (const s of matched) next.add(s.id);
      return next;
    });
    setShowPasteBox(false);
    setPasteText('');
    setActiveTab('selected');
    onToast(
      unmatchedLines.length > 0
        ? `Đã khớp ${matched.length} skin (${unmatchedLines.length} dòng chưa rõ)`
        : `Đã khớp & chọn tự động ${matched.length} trang phục!`
    );
  };

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      await onRefreshCatalog();
      onToast('Đã cập nhật kho trang phục Liên Quân mới nhất!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật kho skin');
    } finally {
      setRefreshing(false);
    }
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
          <Pressable onPress={onClose} style={styles.headerSide}>
            <Text style={styles.cancelText}>Hủy</Text>
          </Pressable>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.headerTitle}>Chọn Trang Phục Acc</Text>
            <Text style={styles.headerSub}>
              Kho game: {tierTotals.total} skin • Đã chọn: {selectedSummary.ownedCount}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              onConfirm(Array.from(selectedSet));
              onClose();
            }}
            style={styles.headerSide}
          >
            <Text style={styles.saveText}>Xong ({selectedSummary.ownedCount})</Text>
          </Pressable>
        </View>

        {/* Thanh thống kê nhanh số lượng đã chọn theo từng bậc */}
        <View style={styles.liveStatsBar}>
          <StatPill label="SSS" count={selectedSummary.sssCount} color="#F59E0B" />
          <StatPill label="SS" count={selectedSummary.ssCount} color="#A855F7" />
          <StatPill label="Anime VIP" count={selectedSummary.animeVipCount} color="#EC4899" />
          <StatPill label="Khác" count={selectedSummary.otherCount} color="#94A3B8" />
        </View>

        {/* Thanh tìm kiếm + Dán danh sách + Cập nhật CDN */}
        <View style={styles.toolbarRow}>
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={17} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder="Tìm tên skin hoặc tướng (VD: Gojo, Nakroth)..."
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery !== '' && (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={17} color="#64748B" />
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={() => setShowPasteBox((v) => !v)}
            style={[styles.toolBtn, showPasteBox && styles.toolBtnActive]}
          >
            <Ionicons name="document-text-outline" size={18} color="#38BDF8" />
          </Pressable>

          <Pressable
            disabled={refreshing}
            onPress={handleRefresh}
            style={styles.toolBtn}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#34D399" />
            ) : (
              <Ionicons name="cloud-download-outline" size={18} color="#34D399" />
            )}
          </Pressable>
        </View>

        {/* Ô dán danh sách skin để tự động khớp hàng loạt */}
        {showPasteBox && (
          <View style={styles.pasteBox}>
            <Text style={styles.pasteTitle}>
              Dán danh sách tên skin (mỗi skin 1 dòng hoặc ngăn cách dấu phẩy) để tự động tick:
            </Text>
            <TextInput
              style={styles.pasteInput}
              multiline
              placeholder="VD: Nakroth Thứ Nguyên Vệ Thần, Tulen Gojo, Airi Bích Hải, Raz Saitama..."
              placeholderTextColor="#475569"
              value={pasteText}
              onChangeText={setPasteText}
            />
            <View style={styles.pasteActions}>
              <Pressable
                onPress={() => setShowPasteBox(false)}
                style={styles.pasteCancelBtn}
              >
                <Text style={{ color: '#94A3B8', fontWeight: '600', fontSize: 13 }}>Đóng</Text>
              </Pressable>
              <Pressable onPress={handleApplyPasteList} style={styles.pasteApplyBtn}>
                <Ionicons name="sparkles" size={15} color="#0B1120" />
                <Text style={{ color: '#0B1120', fontWeight: '800', fontSize: 13 }}>
                  Tự động dò & Tick
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Bộ lọc 6 Tab */}
        <View style={{ maxHeight: 46 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            <TabChip
              label={`SSS (${tierTotals.sss})`}
              active={activeTab === 'sss'}
              color="#F59E0B"
              onPress={() => setActiveTab('sss')}
            />
            <TabChip
              label={`Anime VIP (${tierTotals.anime})`}
              active={activeTab === 'anime_vip'}
              color="#EC4899"
              onPress={() => setActiveTab('anime_vip')}
            />
            <TabChip
              label={`SS (${tierTotals.ss})`}
              active={activeTab === 'ss'}
              color="#A855F7"
              onPress={() => setActiveTab('ss')}
            />
            <TabChip
              label={`Khác (${tierTotals.other})`}
              active={activeTab === 'other'}
              color="#94A3B8"
              onPress={() => setActiveTab('other')}
            />
            <TabChip
              label={`Tất cả (${tierTotals.total})`}
              active={activeTab === 'all'}
              color="#38BDF8"
              onPress={() => setActiveTab('all')}
            />
            <TabChip
              label={`Đã chọn (${selectedSummary.ownedCount})`}
              active={activeTab === 'selected'}
              color="#34D399"
              onPress={() => setActiveTab('selected')}
            />
          </ScrollView>
        </View>

        {/* Danh sách Skin có hình ảnh + tên */}
        <FlatList
          data={filteredSkins}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.listContent}
          initialNumToRender={16}
          maxToRenderPerBatch={18}
          windowSize={7}
          renderItem={({ item }) => {
            const isSelected = selectedSet.has(item.id);
            const tierMeta = getTierVisual(item.tier);
            return (
              <Pressable
                onPress={() => toggleSkin(item.id)}
                style={[
                  styles.skinCard,
                  isSelected && {
                    borderColor: tierMeta.color,
                    backgroundColor: 'rgba(56, 189, 248, 0.08)',
                  },
                ]}
              >
                <View style={styles.thumbWrap}>
                  {item.thumb ? (
                    <Image
                      source={{ uri: item.thumb }}
                      style={styles.thumbImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Ionicons name="image-outline" size={24} color="#475569" />
                    </View>
                  )}
                  <View
                    style={[
                      styles.tierBadgeOverlay,
                      { backgroundColor: tierMeta.badgeBg, borderColor: tierMeta.color },
                    ]}
                  >
                    <Text style={[styles.tierBadgeText, { color: tierMeta.color }]}>
                      {tierMeta.short}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.checkCircle,
                      isSelected && { backgroundColor: '#34D399', borderColor: '#34D399' },
                    ]}
                  >
                    {isSelected && <Ionicons name="checkmark" size={14} color="#0B1120" />}
                  </View>
                </View>

                <View style={styles.skinInfo}>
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
            <View style={styles.emptyWrap}>
              <Ionicons name="shirt-outline" size={34} color="#475569" />
              <Text style={styles.emptyText}>Không có trang phục phù hợp bộ lọc</Text>
            </View>
          }
        />
      </View>
    </Modal>
  );
};

export function getTierVisual(tier: SkinTier): {
  short: string;
  color: string;
  badgeBg: string;
} {
  switch (tier) {
    case 'sss':
      return { short: 'SSS', color: '#F59E0B', badgeBg: 'rgba(15, 23, 42, 0.88)' };
    case 'anime_vip':
      return { short: 'ANIME VIP', color: '#EC4899', badgeBg: 'rgba(15, 23, 42, 0.88)' };
    case 'ss':
      return { short: 'SS', color: '#C084FC', badgeBg: 'rgba(15, 23, 42, 0.88)' };
    default:
      return { short: 'SKIN', color: '#94A3B8', badgeBg: 'rgba(15, 23, 42, 0.82)' };
  }
}

const StatPill: React.FC<{ label: string; count: number; color: string }> = ({
  label,
  count,
  color,
}) => (
  <View style={styles.statPill}>
    <Text style={[styles.statPillLabel, { color }]}>{label}:</Text>
    <Text style={styles.statPillValue}>{count}</Text>
  </View>
);

const TabChip: React.FC<{
  label: string;
  active: boolean;
  color: string;
  onPress: () => void;
}> = ({ label, active, color, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.tabChip,
      active && { backgroundColor: 'rgba(30, 41, 59, 0.95)', borderColor: color },
    ]}
  >
    <Text style={[styles.tabChipText, active && { color }]}>{label}</Text>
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
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerSide: {
    minWidth: 68,
  },
  cancelText: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
  },
  saveText: {
    color: '#34D399',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'right',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  headerSub: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  liveStatsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 6,
  },
  statPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#131C31',
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  statPillLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
  statPillValue: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 11,
    height: 40,
    gap: 7,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  toolBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtnActive: {
    borderColor: '#38BDF8',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  pasteBox: {
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: '#131C31',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 12,
  },
  pasteTitle: {
    color: '#CBD5E1',
    fontSize: 12,
    marginBottom: 8,
  },
  pasteInput: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 10,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 13,
    marginBottom: 10,
  },
  pasteActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  pasteCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#1E293B',
  },
  pasteApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#38BDF8',
  },
  tabsRow: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 7,
    alignItems: 'center',
  },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  tabChipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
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
    borderWidth: 1.5,
    borderColor: '#1E293B',
    overflow: 'hidden',
    marginBottom: 10,
  },
  thumbWrap: {
    width: '100%',
    height: 112,
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierBadgeOverlay: {
    position: 'absolute',
    top: 7,
    left: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  tierBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  checkCircle: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skinInfo: {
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
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 50,
    gap: 10,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
  },
});
