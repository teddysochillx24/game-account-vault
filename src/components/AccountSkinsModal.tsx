import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  normalizeVietnameseText,
  summarizeAccountSkins,
} from '../services/skinCatalogService';
import { GameAccount, GameSkinItem } from '../types/account';
import {
  ShowcaseFilter,
  SkinShowcaseCard,
  SkinSummaryDashboard,
  SkinTierFilterBar,
  SkinZoomModal,
} from './SkinShowcaseParts';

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

        <SkinSummaryDashboard
          summary={summary}
          filterTier={filterTier}
          onToggleTier={(t) => setFilterTier((p) => (p === t ? 'all' : t))}
        />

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

        <SkinTierFilterBar
          summary={summary}
          filterTier={filterTier}
          onSelectTier={setFilterTier}
        />

        {/* Lưới hình ảnh & tên trang phục */}
        <FlatList
          data={filteredSkins}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          renderItem={({ item }) => (
            <SkinShowcaseCard item={item} onPress={() => setZoomSkin(item)} />
          )}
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

        <SkinZoomModal skin={zoomSkin} onClose={() => setZoomSkin(null)} />
      </View>
    </Modal>
  );
};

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
  gridContent: {
    padding: 14,
    paddingBottom: 42,
  },
  gridRow: {
    gap: 10,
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
});
