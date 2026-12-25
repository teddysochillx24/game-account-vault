import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { extractTextFromImage, isSupported as isOcrSupported } from 'expo-text-extractor';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import type { IOSWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import {
  buildSkinShowcaseHtml,
  normalizeVietnameseText,
  scanSkinsFromMixedText,
  summarizeAccountSkins,
} from '../services/skinCatalogService';
import { GameSkinItem } from '../types/account';
import { SkinPickerModal } from './SkinPickerModal';
import {
  ShowcaseFilter,
  SkinShowcaseCard,
  SkinSummaryDashboard,
  SkinTierFilterBar,
  SkinZoomModal,
} from './SkinShowcaseParts';

const NativeWebView = WebView as unknown as React.ComponentType<IOSWebViewProps>;

type CheckerTab = 'scan' | 'result' | 'web_preview';

interface SkinCheckerScreenProps {
  catalog: GameSkinItem[];
  onRefreshSkinCatalog: () => Promise<void>;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export const SkinCheckerScreen: React.FC<SkinCheckerScreenProps> = ({
  catalog,
  onRefreshSkinCatalog,
  onBack,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<CheckerTab>('scan');

  // Nhập / Quét OCR hàng loạt
  const [accountTitle, setAccountTitle] = useState('');
  const [manualText, setManualText] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgressText, setOcrProgressText] = useState('');
  const [lastScanNote, setLastScanNote] = useState('');

  // Kết quả Check Skin
  const [checkedSkinIds, setCheckedSkinIds] = useState<string[]>([]);
  const [reportedTotalText, setReportedTotalText] = useState('');
  const [filterTier, setFilterTier] = useState<ShowcaseFilter>('all');
  const [resultSearch, setResultSearch] = useState('');
  const [zoomSkin, setZoomSkin] = useState<GameSkinItem | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [exportingHtml, setExportingHtml] = useState(false);

  const parsedReportedTotal = useMemo(() => {
    const n = parseInt(reportedTotalText.trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }, [reportedTotalText]);

  const summary = useMemo(
    () => summarizeAccountSkins(checkedSkinIds, catalog, parsedReportedTotal),
    [checkedSkinIds, catalog, parsedReportedTotal]
  );

  const filteredResultSkins = useMemo(() => {
    const q = normalizeVietnameseText(resultSearch);
    return summary.ownedSkins.filter((s) => {
      if (filterTier !== 'all' && s.tier !== filterTier) return false;
      if (!q) return true;
      return (
        normalizeVietnameseText(s.name).includes(q) ||
        normalizeVietnameseText(s.hero).includes(q) ||
        normalizeVietnameseText(s.subLabel).includes(q)
      );
    });
  }, [summary.ownedSkins, filterTier, resultSearch]);

  const webCheckHtml = useMemo(
    () =>
      buildSkinShowcaseHtml(
        summary,
        accountTitle.trim() || 'Tài Khoản Liên Quân Mobile'
      ),
    [summary, accountTitle]
  );

  const missingCount =
    parsedReportedTotal && parsedReportedTotal > summary.ownedCount
      ? parsedReportedTotal - summary.ownedCount
      : 0;

  const processDetectedText = (
    rawText: string,
    sourceLabel: string,
    replaceExisting: boolean = false
  ) => {
    const { matched, reportedTotal } = scanSkinsFromMixedText(rawText, catalog);
    if (matched.length === 0 && !reportedTotal) {
      onToast(`Chưa nhận diện được tên skin nào từ ${sourceLabel}`);
      return;
    }

    setCheckedSkinIds((prev) => {
      const merged = replaceExisting ? new Set<string>() : new Set<string>(prev);
      for (const s of matched) merged.add(s.id);
      return Array.from(merged);
    });

    if (reportedTotal && (!parsedReportedTotal || reportedTotal > parsedReportedTotal)) {
      setReportedTotalText(String(reportedTotal));
    }

    setLastScanNote(`Nguồn: ${sourceLabel} • Khớp ${matched.length} trang phục`);
    setActiveTab('result');
    onToast(`Đã quét & nhận diện ${matched.length} skin từ ${sourceLabel}!`);
  };

  const handlePickImagesOcr = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          onToast('Cần quyền Thư viện ảnh để chọn ảnh chụp màn hình skin');
          return;
        }
      }

      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 60,
        quality: 1,
      });

      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return;
      }

      if (Platform.OS === 'web' || !isOcrSupported) {
        onToast('Thiết bị hiện tại chưa hỗ trợ OCR trực tiếp, hãy dán văn bản danh sách skin');
        return;
      }

      setOcrBusy(true);
      const totalImgs = picked.assets.length;
      const allLines: string[] = [];

      for (let i = 0; i < totalImgs; i++) {
        setOcrProgressText(`Đang quét ảnh ${i + 1}/${totalImgs}...`);
        const asset = picked.assets[i];
        try {
          const lines = await extractTextFromImage(asset.uri);
          if (Array.isArray(lines) && lines.length > 0) {
            allLines.push(...lines);
          }
        } catch {
          // Tiếp tục quét các ảnh còn lại nếu 1 ảnh lỗi
        }
      }

      if (allLines.length === 0) {
        onToast('Không đọc được chữ nào trên các ảnh đã chọn');
        return;
      }

      processDetectedText(allLines.join('\n'), `${totalImgs} ảnh màn hình`, false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi khi quét ảnh màn hình');
    } finally {
      setOcrBusy(false);
      setOcrProgressText('');
    }
  };

  const handlePasteFromClipboard = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip.trim()) {
      onToast('Clipboard đang trống');
      return;
    }
    setManualText(clip);
    processDetectedText(clip, 'Clipboard', false);
  };

  const handleResetSession = () => {
    setCheckedSkinIds([]);
    setReportedTotalText('');
    setManualText('');
    setLastScanNote('');
    setFilterTier('all');
    setResultSearch('');
    onToast('Đã làm mới phiên Check Skin');
  };

  const handleCopySkinReport = async () => {
    const title = accountTitle.trim() || 'Acc Liên Quân Mobile';
    const lines: string[] = [
      `[CHECK SKIN LIÊN QUÂN • ${title}]`,
      `Tổng skin hiện có: ${summary.displayTotal} / ${summary.totalGameSkins} skin toàn game`,
      `• SSS: ${summary.sssCount} | Anime VIP: ${summary.animeVipCount} | SS: ${summary.ssCount} | Khác: ${summary.otherCount}`,
    ];
    const vipList = summary.ownedSkins.filter((s) => s.tier !== 'other');
    if (vipList.length > 0) {
      lines.push('', 'Trang phục VIP nổi bật:');
      for (const s of vipList) {
        const tag = s.tier === 'sss' ? 'SSS' : s.tier === 'anime_vip' ? 'Anime VIP' : 'SS';
        lines.push(`- [${tag}] ${s.name}`);
      }
    }
    await Clipboard.setStringAsync(lines.join('\n'));
    onToast('Đã copy danh sách skin gửi khách!');
  };

  const handleExportHtmlWebCheck = async () => {
    if (summary.ownedSkins.length === 0) {
      onToast('Chưa có skin nào để xuất trang Web Check');
      return;
    }
    try {
      setExportingHtml(true);
      const dateTag = new Date().toISOString().slice(0, 10);
      const fileName = `web-check-skin-${dateTag}.html`;

      if (Platform.OS === 'web') {
        const blob = new Blob([webCheckHtml], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        onToast('Đã tải trang Web Check (.html)!');
        return;
      }

      const tempFile = new File(Paths.cache, fileName);
      await tempFile.write(webCheckHtml);
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        onToast('Thiết bị không hỗ trợ chia sẻ tệp');
        return;
      }
      await Sharing.shareAsync(tempFile.uri, {
        mimeType: 'text/html',
        dialogTitle: 'Chia sẻ trang Web Check Skin Liên Quân',
        UTI: 'public.html',
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi xuất trang Web Check');
    } finally {
      setExportingHtml(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Thanh đỉnh */}
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color="#38BDF8" />
          <Text style={styles.backText}>Sảnh</Text>
        </Pressable>

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Web Check Skin Liên Quân
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Tích hợp nội bộ • {catalog.length} trang phục chuẩn
          </Text>
        </View>

        <Pressable onPress={handleResetSession} style={styles.resetTopBtn}>
          <Ionicons name="refresh-outline" size={16} color="#94A3B8" />
        </Pressable>
      </View>

      {/* 3 Tab chức năng tích hợp hoàn toàn trong app */}
      <View style={styles.tabBar}>
        <CheckerTabBtn
          icon="scan-outline"
          label="Quét & Nhập"
          active={activeTab === 'scan'}
          onPress={() => setActiveTab('scan')}
        />
        <CheckerTabBtn
          icon="grid-outline"
          label={`Danh sách (${summary.displayTotal})`}
          active={activeTab === 'result'}
          onPress={() => setActiveTab('result')}
        />
        <CheckerTabBtn
          icon="globe-outline"
          label="Web Check"
          active={activeTab === 'web_preview'}
          onPress={() => setActiveTab('web_preview')}
        />
      </View>

      {/* TAB 1: QUÉT ẢNH HÀNG LOẠT (TỐI ĐA 60 ẢNH) / DÁN TEXT / CHỌN THỦ CÔNG */}
      {activeTab === 'scan' && (
        <ScrollView contentContainerStyle={styles.scanScroll} keyboardShouldPersistTaps="handled">
          {/* Tên/Mã Acc hiển thị trên Web Check */}
          <View style={styles.titleInputCard}>
            <Ionicons name="pricetag-outline" size={16} color="#38BDF8" />
            <TextInput
              style={styles.titleInput}
              placeholder="Tên / Mã Acc hiển thị trên Web Check (VD: Acc #775 V10)"
              placeholderTextColor="#475569"
              value={accountTitle}
              onChangeText={setAccountTitle}
            />
          </View>

          {/* Khối 1: Quét hàng loạt ảnh chụp kho trang phục trong game */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="images-outline" size={20} color="#38BDF8" />
              <Text style={styles.sectionTitle}>Quét toàn bộ ảnh kho skin trong game</Text>
            </View>
            <Text style={styles.sectionDesc}>
              Chọn tối đa <Text style={{ color: '#38BDF8', fontWeight: '800' }}>60 ảnh</Text> mỗi
              đợt (có thể bấm quét nhiều đợt để cộng dồn đủ 100% skin). Hỗ trợ tự nhận diện cả tên
              bị cắt dấu &quot;...&quot; và tổng skin trên hồ sơ.
            </Text>

            <Pressable
              onPress={handlePickImagesOcr}
              disabled={ocrBusy}
              style={({ pressed }) => [
                styles.primaryWideBtn,
                pressed && { opacity: 0.88 },
                ocrBusy && { opacity: 0.7 },
              ]}
            >
              {ocrBusy ? (
                <ActivityIndicator size="small" color="#0B1120" />
              ) : (
                <Ionicons name="scan" size={18} color="#0B1120" />
              )}
              <Text style={styles.primaryWideText}>
                {ocrBusy
                  ? ocrProgressText || 'Đang quét chữ trên ảnh...'
                  : 'Chọn ảnh kho trang phục (tối đa 60 ảnh)'}
              </Text>
            </Pressable>
          </View>

          {/* Khối 2: Dán danh sách skin (hỗ trợ viết tắt Liên Quân) */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="document-text-outline" size={20} color="#F59E0B" />
              <Text style={styles.sectionTitle}>Dán danh sách skin (hỗ trợ viết tắt)</Text>
            </View>
            <Text style={styles.sectionDesc}>
              Tự hiểu tên viết tắt thông dụng (VD: Nak vệ thần, Vio vệ thần, Tulen gojo, Raz
              saitama...). Nếu có dòng &quot;Tổng: 245/1130&quot;, app tự đối chiếu thiếu/đủ.
            </Text>

            <TextInput
              style={styles.pasteInput}
              multiline
              placeholder={
                'Ví dụ:\nNak vệ thần, Tulen gojo, Lauriel vệ thần\nMurad Chí Tôn\nTổng: 215/1130'
              }
              placeholderTextColor="#475569"
              value={manualText}
              onChangeText={setManualText}
              textAlignVertical="top"
            />

            <View style={styles.pasteActionRow}>
              <Pressable onPress={handlePasteFromClipboard} style={styles.clipBtn}>
                <Ionicons name="clipboard-outline" size={16} color="#38BDF8" />
                <Text style={styles.clipBtnText}>Dán Clipboard</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (!manualText.trim()) {
                    onToast('Vui lòng dán hoặc nhập danh sách skin');
                    return;
                  }
                  processDetectedText(manualText, 'Văn bản đã dán', false);
                }}
                style={styles.analyzeBtn}
              >
                <Ionicons name="flash-outline" size={16} color="#0B1120" />
                <Text style={styles.analyzeBtnText}>Phân tích & Lên Web Check</Text>
              </Pressable>
            </View>
          </View>

          {/* Khối 3: Chọn trực quan từ kho 1.130+ skin */}
          <Pressable onPress={() => setPickerVisible(true)} style={styles.manualPickRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.manualPickTitle}>
                Chọn trực quan từ kho {catalog.length} trang phục
              </Text>
              <Text style={styles.manualPickSub}>
                Đang có: {checkedSkinIds.length} skin • Có nút cập nhật dữ liệu skin mới nhất
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#38BDF8" />
          </Pressable>
        </ScrollView>
      )}

      {/* TAB 2: KẾT QUẢ DANH SÁCH SKIN TRỰC QUAN */}
      {activeTab === 'result' && (
        <View style={{ flex: 1 }}>
          <FlatList
            data={filteredResultSkins}
            keyExtractor={(item) => item.id}
            numColumns={2}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            ListHeaderComponent={
              <View>
                <SkinSummaryDashboard
                  summary={summary}
                  filterTier={filterTier}
                  onToggleTier={(t) => setFilterTier((p) => (p === t ? 'all' : t))}
                  title={accountTitle.trim() || 'Kết quả Check Skin Liên Quân'}
                />

                {lastScanNote !== '' && (
                  <Text style={styles.scanNoteText}>{lastScanNote}</Text>
                )}

                {/* Đối chiếu tổng skin trên hồ sơ game */}
                <View style={styles.profileCheckCard}>
                  <View style={styles.reportedRow}>
                    <Text style={styles.reportedLabel}>Tổng skin trên hồ sơ game:</Text>
                    <TextInput
                      style={styles.reportedInput}
                      placeholder={String(summary.ownedCount)}
                      placeholderTextColor="#475569"
                      keyboardType="number-pad"
                      value={reportedTotalText}
                      onChangeText={(t) => setReportedTotalText(t.replace(/\D/g, ''))}
                    />
                  </View>
                  {missingCount > 0 && (
                    <Text style={styles.missingHintText}>
                      Đã nhận diện {summary.ownedCount}/{parsedReportedTotal} skin (còn thiếu{' '}
                      {missingCount} skin — bạn có thể quét thêm ảnh hoặc chọn bổ sung).
                    </Text>
                  )}

                  <View style={styles.actionRow}>
                    <Pressable onPress={handleCopySkinReport} style={styles.copyReportBtn}>
                      <Ionicons name="copy-outline" size={15} color="#0B1120" />
                      <Text style={styles.copyReportText}>Copy gửi khách</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setActiveTab('web_preview')}
                      style={styles.openWebPreviewBtn}
                    >
                      <Ionicons name="globe-outline" size={15} color="#38BDF8" />
                      <Text style={styles.openWebPreviewText}>Xem Web Check</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPickerVisible(true)}
                      style={styles.addMoreBtn}
                    >
                      <Ionicons name="add" size={16} color="#34D399" />
                      <Text style={styles.addMoreText}>Thêm</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.resultSearchWrap}>
                  <Ionicons name="search-outline" size={16} color="#64748B" />
                  <TextInput
                    style={styles.resultSearchInput}
                    placeholder="Tìm skin hoặc tướng trong kết quả..."
                    placeholderTextColor="#64748B"
                    value={resultSearch}
                    onChangeText={setResultSearch}
                    autoCorrect={false}
                  />
                </View>

                <SkinTierFilterBar
                  summary={summary}
                  filterTier={filterTier}
                  onSelectTier={setFilterTier}
                />
              </View>
            }
            renderItem={({ item }) => (
              <SkinShowcaseCard
                item={item}
                onPress={() => setZoomSkin(item)}
                onRemove={() =>
                  setCheckedSkinIds((prev) => prev.filter((id) => id !== item.id))
                }
              />
            )}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="shirt-outline" size={38} color="#475569" />
                <Text style={styles.emptyTitle}>
                  {summary.ownedCount === 0
                    ? 'Chưa có trang phục nào được quét hoặc chọn'
                    : 'Không có trang phục thuộc nhóm đang lọc'}
                </Text>
                {summary.ownedCount === 0 && (
                  <Pressable
                    onPress={() => setActiveTab('scan')}
                    style={styles.goScanBtn}
                  >
                    <Ionicons name="scan-outline" size={16} color="#0B1120" />
                    <Text style={styles.goScanText}>Quay lại Quét ảnh / Chọn skin</Text>
                  </Pressable>
                )}
              </View>
            }
          />
        </View>
      )}

      {/* TAB 3: TRANG WEB CHECK SKIN LIÊN QUÂN NỘI BỘ (HTML 3 CỘT ĐẸP ĐỂ CHỤP ẢNH / CHIA SẺ) */}
      {activeTab === 'web_preview' && (
        <View style={{ flex: 1 }}>
          <View style={styles.webPreviewBar}>
            <Text style={styles.webPreviewInfo} numberOfLines={1}>
              Trang Web Check nội bộ • {summary.displayTotal} skin (lưới 3 cột)
            </Text>
            <Pressable
              disabled={exportingHtml}
              onPress={handleExportHtmlWebCheck}
              style={styles.exportHtmlBtn}
            >
              {exportingHtml ? (
                <ActivityIndicator size="small" color="#0B1120" />
              ) : (
                <>
                  <Ionicons name="share-outline" size={14} color="#0B1120" />
                  <Text style={styles.exportHtmlText}>Xuất HTML</Text>
                </>
              )}
            </Pressable>
          </View>

          {summary.ownedSkins.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="globe-outline" size={40} color="#475569" />
              <Text style={styles.emptyTitle}>
                Hãy quét ảnh hoặc chọn skin ở tab &quot;Quét &amp; Nhập&quot; để dựng trang Web
                Check tự động
              </Text>
              <Pressable onPress={() => setActiveTab('scan')} style={styles.goScanBtn}>
                <Ionicons name="scan-outline" size={16} color="#0B1120" />
                <Text style={styles.goScanText}>Đi tới Quét &amp; Nhập</Text>
              </Pressable>
            </View>
          ) : Platform.OS === 'web' ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                Trang Web Check HTML đã sẵn sàng ({summary.displayTotal} skin). Bấm &quot;Xuất
                HTML&quot; phía trên để mở trên trình duyệt!
              </Text>
            </View>
          ) : (
            <NativeWebView
              originWhitelist={['*']}
              source={{ html: webCheckHtml }}
              style={{ flex: 1, backgroundColor: '#0B1120' }}
            />
          )}
        </View>
      )}

      <SkinPickerModal
        visible={pickerVisible}
        catalog={catalog}
        initialSelectedIds={checkedSkinIds}
        onClose={() => setPickerVisible(false)}
        onConfirm={(ids) => {
          setCheckedSkinIds(ids);
          setActiveTab('result');
        }}
        onRefreshCatalog={onRefreshSkinCatalog}
        onToast={onToast}
      />

      <SkinZoomModal skin={zoomSkin} onClose={() => setZoomSkin(null)} />
    </View>
  );
};

const CheckerTabBtn: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}> = ({ icon, label, active, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[styles.tabBtn, active && styles.tabBtnActive]}
  >
    <Ionicons name={icon} size={15} color={active ? '#38BDF8' : '#64748B'} />
    <Text style={[styles.tabBtnText, active && styles.tabBtnTextActive]} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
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
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 62,
  },
  backText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '900',
  },
  headerSub: {
    color: '#64748B',
    fontSize: 11,
  },
  resetTopBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: '#131C31',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 9,
  },
  tabBtnActive: {
    backgroundColor: '#1E293B',
  },
  tabBtnText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  scanScroll: {
    padding: 14,
    paddingBottom: 42,
    gap: 12,
  },
  titleInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#131C31',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 12,
    height: 44,
  },
  titleInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  sectionCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  sectionTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '800',
  },
  sectionDesc: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  primaryWideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 13,
    borderRadius: 12,
  },
  primaryWideText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  pasteInput: {
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    color: '#F8FAFC',
    fontSize: 13,
    minHeight: 105,
    marginBottom: 10,
  },
  pasteActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  clipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 11,
  },
  clipBtnText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  analyzeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F59E0B',
    paddingVertical: 11,
    borderRadius: 11,
  },
  analyzeBtnText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  manualPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#131C31',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E3A5F',
    padding: 14,
  },
  manualPickTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  manualPickSub: {
    color: '#94A3B8',
    fontSize: 12,
  },
  gridContent: {
    paddingBottom: 42,
  },
  gridRow: {
    paddingHorizontal: 14,
    gap: 10,
  },
  scanNoteText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '700',
    marginHorizontal: 16,
    marginBottom: 8,
  },
  profileCheckCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: '#131C31',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 12,
    gap: 8,
  },
  reportedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reportedLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  reportedInput: {
    width: 84,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  missingHintText: {
    color: '#FBBF24',
    fontSize: 11,
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 7,
  },
  copyReportBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingVertical: 10,
    borderRadius: 10,
  },
  copyReportText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  openWebPreviewBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingVertical: 10,
    borderRadius: 10,
  },
  openWebPreviewText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
  },
  addMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 10,
  },
  addMoreText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '800',
  },
  resultSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginBottom: 4,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 10,
    height: 38,
    gap: 7,
  },
  resultSearchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  webPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 10,
  },
  webPreviewInfo: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  exportHtmlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  exportHtmlText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyTitle: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  goScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  goScanText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
});
