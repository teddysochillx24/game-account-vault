import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { extractTextFromImage, isSupported as isOcrSupported } from 'expo-text-extractor';
import * as WebBrowser from 'expo-web-browser';
import React, { useMemo, useRef, useState } from 'react';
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
import type {
  IOSWebViewProps,
  WebViewMessageEvent,
  WebViewNavigation,
} from 'react-native-webview/lib/WebViewTypes';

type WebViewHandle = {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  injectJavaScript: (script: string) => void;
};

const NativeWebView = WebView as unknown as React.ForwardRefExoticComponent<
  IOSWebViewProps & React.RefAttributes<WebViewHandle>
>;
import {
  DEFAULT_SKIN_VALUATION_RATES,
  estimateAccountValuation,
  formatVndFromK,
  normalizeVietnameseText,
  scanSkinsFromMixedText,
  summarizeAccountSkins,
} from '../services/skinCatalogService';
import { GameSkinItem, SkinValuationRates, VaultSettings } from '../types/account';
import { SkinPickerModal } from './SkinPickerModal';
import {
  ShowcaseFilter,
  SkinShowcaseCard,
  SkinSummaryDashboard,
  SkinTierFilterBar,
  SkinZoomModal,
} from './SkinShowcaseParts';

type CheckerTab = 'web' | 'scan' | 'result';

interface SkinCheckerScreenProps {
  catalog: GameSkinItem[];
  settings: VaultSettings;
  onUpdateSettings: (next: VaultSettings) => Promise<void>;
  onRefreshSkinCatalog: () => Promise<void>;
  onSaveToVault: (ownedSkinIds: string[], reportedTotalSkins?: number) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

const MOBILE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const EXTRACT_PAGE_SKINS_JS = `
(function() {
  try {
    var parts = [];
    if (document.body && document.body.innerText) {
      parts.push(document.body.innerText);
    }
    var imgs = document.querySelectorAll('img[alt], img[title]');
    for (var i = 0; i < imgs.length; i++) {
      var alt = imgs[i].getAttribute('alt') || imgs[i].getAttribute('title') || '';
      if (alt && alt.trim().length >= 3) parts.push(alt.trim());
    }
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'SKIN_SCAN',
      url: window.location.href,
      text: parts.join('\\n')
    }));
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'SKIN_SCAN_ERROR',
      message: String(e)
    }));
  }
})();
true;
`;

function normalizeWebUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const SkinCheckerScreen: React.FC<SkinCheckerScreenProps> = ({
  catalog,
  settings,
  onUpdateSettings,
  onRefreshSkinCatalog,
  onSaveToVault,
  onBack,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<CheckerTab>('web');

  // Trình duyệt Web Check (người dùng tự nhập đường dẫn & tự đăng nhập tài khoản của họ)
  const [urlInput, setUrlInput] = useState(settings.skinCheckerWebUrl || '');
  const [activeWebUrl, setActiveWebUrl] = useState(settings.skinCheckerWebUrl || '');
  const [webLoading, setWebLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const webViewRef = useRef<WebViewHandle | null>(null);

  // Dán văn bản / Quét ảnh OCR
  const [manualText, setManualText] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [lastScanNote, setLastScanNote] = useState('');

  // Kết quả kiểm tra & Định giá
  const [checkedSkinIds, setCheckedSkinIds] = useState<string[]>([]);
  const [reportedTotalText, setReportedTotalText] = useState('');
  const [filterTier, setFilterTier] = useState<ShowcaseFilter>('all');
  const [resultSearch, setResultSearch] = useState('');
  const [zoomSkin, setZoomSkin] = useState<GameSkinItem | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [showRateEditor, setShowRateEditor] = useState(false);

  const bookmarks = settings.skinCheckerBookmarks || [];
  const rates: SkinValuationRates = {
    ...DEFAULT_SKIN_VALUATION_RATES,
    ...(settings.skinValuationRates || {}),
  };

  const parsedReportedTotal = useMemo(() => {
    const n = parseInt(reportedTotalText.trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }, [reportedTotalText]);

  const summary = useMemo(
    () => summarizeAccountSkins(checkedSkinIds, catalog, parsedReportedTotal),
    [checkedSkinIds, catalog, parsedReportedTotal]
  );

  const valuation = useMemo(
    () => estimateAccountValuation(summary, rates),
    [summary, rates]
  );

  const filteredResultSkins = useMemo(() => {
    const q = normalizeVietnameseText(resultSearch);
    return summary.ownedSkins.filter((s) => {
      if (filterTier !== 'all' && s.tier !== filterTier) return false;
      if (!q) return true;
      return (
        normalizeVietnameseText(s.name).includes(q) ||
        normalizeVietnameseText(s.hero).includes(q)
      );
    });
  }, [summary.ownedSkins, filterTier, resultSearch]);

  const persistWebUrl = async (url: string) => {
    await onUpdateSettings({
      ...settings,
      skinCheckerWebUrl: url,
    });
  };

  const handleOpenWebUrl = async (rawUrl?: string) => {
    const normalized = normalizeWebUrl(rawUrl ?? urlInput);
    if (!normalized) {
      onToast('Vui lòng nhập đường dẫn trang web cần mở');
      return;
    }
    setUrlInput(normalized);
    setActiveWebUrl(normalized);
    await persistWebUrl(normalized);
  };

  const handleToggleBookmark = async () => {
    const target = normalizeWebUrl(activeWebUrl || urlInput);
    if (!target) {
      onToast('Hãy mở hoặc nhập đường dẫn web trước khi lưu');
      return;
    }
    const exists = bookmarks.includes(target);
    const nextBookmarks = exists
      ? bookmarks.filter((b) => b !== target)
      : [target, ...bookmarks.filter((b) => b !== target)].slice(0, 8);
    await onUpdateSettings({
      ...settings,
      skinCheckerBookmarks: nextBookmarks,
    });
    onToast(exists ? 'Đã bỏ lưu đường dẫn web' : 'Đã lưu đường dẫn web vào lối tắt!');
  };

  const handleOpenInSafari = async () => {
    const target = normalizeWebUrl(activeWebUrl || urlInput);
    if (!target) {
      onToast('Vui lòng nhập đường dẫn web trước');
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(target);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể mở trình duyệt ngoài');
    }
  };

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

  const handleTriggerWebScan = () => {
    if (!activeWebUrl || !webViewRef.current) {
      onToast('Hãy mở trang web có danh sách trang phục trước');
      return;
    }
    webViewRef.current.injectJavaScript(EXTRACT_PAGE_SKINS_JS);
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
        selectionLimit: 12,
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
      const allLines: string[] = [];
      for (const asset of picked.assets) {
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

      processDetectedText(allLines.join('\n'), `${picked.assets.length} ảnh màn hình`, false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi khi quét ảnh màn hình');
    } finally {
      setOcrBusy(false);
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

  const handleUpdateRate = async (field: keyof SkinValuationRates, text: string) => {
    const parsed = parseInt(text.replace(/\D/g, ''), 10);
    const nextRates: SkinValuationRates = {
      ...rates,
      [field]: Number.isFinite(parsed) ? parsed : 0,
    };
    await onUpdateSettings({
      ...settings,
      skinValuationRates: nextRates,
    });
  };

  const handleResetSession = () => {
    setCheckedSkinIds([]);
    setReportedTotalText('');
    setManualText('');
    setLastScanNote('');
    setFilterTier('all');
    setResultSearch('');
    onToast('Đã làm mới phiên kiểm tra skin');
  };

  const handleCopyValuationReport = async () => {
    const lines: string[] = [
      `[KIỂM TRA & ĐỊNH GIÁ SKIN LIÊN QUÂN]`,
      `Tổng skin hiện có: ${summary.displayTotal} / ${summary.totalGameSkins} skin toàn game`,
      `• SSS: ${summary.sssCount} | SS: ${summary.ssCount} | Anime VIP: ${summary.animeVipCount}`,
      `• Ước tính bán tham khảo: ${formatVndFromK(valuation.totalEstimatedK)}`,
      `• Gợi ý giá nhập thu mua: ${formatVndFromK(valuation.buyLowK)} – ${formatVndFromK(valuation.buyHighK)}`,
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
    onToast('Đã copy báo cáo kiểm tra & định giá!');
  };

  return (
    <View style={styles.container}>
      {/* Thanh đỉnh */}
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color="#38BDF8" />
          <Text style={styles.backText}>Kho</Text>
        </Pressable>

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Kiểm Tra & Định Giá Skin
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            Liên Quân Mobile • {catalog.length} trang phục chuẩn
          </Text>
        </View>

        <Pressable
          onPress={() => onSaveToVault(checkedSkinIds, parsedReportedTotal)}
          style={styles.saveVaultBtn}
        >
          <Ionicons name="bookmark-outline" size={14} color="#0B1120" />
          <Text style={styles.saveVaultText}>Lưu Kho</Text>
        </Pressable>
      </View>

      {/* 3 Tab chức năng tách riêng */}
      <View style={styles.tabBar}>
        <CheckerTabBtn
          icon="globe-outline"
          label="Web Check"
          active={activeTab === 'web'}
          onPress={() => setActiveTab('web')}
        />
        <CheckerTabBtn
          icon="scan-outline"
          label="Quét ảnh / Dán"
          active={activeTab === 'scan'}
          onPress={() => setActiveTab('scan')}
        />
        <CheckerTabBtn
          icon="pricetag-outline"
          label={`Kết quả (${summary.displayTotal})`}
          active={activeTab === 'result'}
          onPress={() => setActiveTab('result')}
        />
      </View>

      {/* TAB 1: TRÌNH DUYỆT WEB CHECK */}
      {activeTab === 'web' && (
        <View style={{ flex: 1 }}>
          {/* Thanh nhập Đường dẫn Web */}
          <View style={styles.urlBarWrap}>
            <View style={styles.urlInputBox}>
              <Ionicons name="link-outline" size={16} color="#64748B" />
              <TextInput
                style={styles.urlInput}
                placeholder="Nhập đường dẫn web (VD: https://...)"
                placeholderTextColor="#64748B"
                value={urlInput}
                onChangeText={setUrlInput}
                onSubmitEditing={() => handleOpenWebUrl()}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
              />
              {urlInput !== '' && (
                <Pressable onPress={() => setUrlInput('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color="#64748B" />
                </Pressable>
              )}
            </View>

            <Pressable onPress={() => handleOpenWebUrl()} style={styles.goBtn}>
              <Text style={styles.goBtnText}>Mở</Text>
            </Pressable>

            <Pressable onPress={handleToggleBookmark} style={styles.iconSquareBtn}>
              <Ionicons
                name={
                  bookmarks.includes(normalizeWebUrl(activeWebUrl || urlInput))
                    ? 'star'
                    : 'star-outline'
                }
                size={17}
                color="#F59E0B"
              />
            </Pressable>
          </View>

          {/* Lối tắt đường dẫn web đã lưu */}
          {bookmarks.length > 0 && (
            <View style={{ maxHeight: 38 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.bookmarkRow}
              >
                {bookmarks.map((bm) => {
                  const shortHost = bm.replace(/^https?:\/\//i, '').slice(0, 28);
                  const isCurrent = activeWebUrl === bm;
                  return (
                    <Pressable
                      key={bm}
                      onPress={() => handleOpenWebUrl(bm)}
                      style={[
                        styles.bookmarkChip,
                        isCurrent && styles.bookmarkChipActive,
                      ]}
                    >
                      <Ionicons
                        name="globe-outline"
                        size={12}
                        color={isCurrent ? '#38BDF8' : '#94A3B8'}
                      />
                      <Text
                        style={[
                          styles.bookmarkText,
                          isCurrent && { color: '#F8FAFC' },
                        ]}
                      >
                        {shortHost}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Nội dung WebView */}
          {!activeWebUrl ? (
            <ScrollView contentContainerStyle={styles.webEmptyContainer}>
              <View style={styles.webEmptyCard}>
                <View style={styles.webHeroIcon}>
                  <Ionicons name="globe" size={32} color="#38BDF8" />
                </View>
                <Text style={styles.webEmptyTitle}>Mở trang web kiểm tra tài khoản</Text>
                <Text style={styles.webEmptyDesc}>
                  Dán đường dẫn trang web kiểm tra acc mà bạn đang sử dụng vào ô phía trên, tự
                  đăng nhập tài khoản của bạn trên trang đó, rồi bấm{' '}
                  <Text style={{ color: '#34D399', fontWeight: '800' }}>
                    &quot;Quét skin từ trang này&quot;
                  </Text>{' '}
                  để app tự phân loại ảnh, đếm SSS / SS / Anime VIP và định giá.
                </Text>

                <View style={styles.webEmptyBtns}>
                  <Pressable
                    onPress={async () => {
                      const clip = await Clipboard.getStringAsync();
                      if (clip.trim()) {
                        await handleOpenWebUrl(clip);
                      } else {
                        onToast('Clipboard đang trống');
                      }
                    }}
                    style={styles.webPasteUrlBtn}
                  >
                    <Ionicons name="clipboard-outline" size={16} color="#0B1120" />
                    <Text style={styles.webPasteUrlText}>Dán link từ Clipboard & Mở</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setActiveTab('scan')}
                    style={styles.switchScanBtn}
                  >
                    <Ionicons name="images-outline" size={16} color="#CBD5E1" />
                    <Text style={styles.switchScanText}>
                      Hoặc quét ảnh chụp màn hình game
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.webHintNote}>
                  Mẹo: Nếu trang web dùng đăng nhập Google bị chặn trong khung trình duyệt nhúng,
                  hãy bấm nút &quot;Safari&quot; ở thanh điều khiển bên dưới để đăng nhập qua
                  Safari rồi copy kết quả sang tab Quét ảnh / Dán.
                </Text>
              </View>
            </ScrollView>
          ) : Platform.OS === 'web' ? (
            <View style={styles.webEmptyContainer}>
              <View style={styles.webEmptyCard}>
                <Text style={styles.webEmptyTitle}>Đang chạy bản xem trước Web</Text>
                <Text style={styles.webEmptyDesc}>
                  WebView nội bộ hoạt động đầy đủ trên iPhone (.ipa). Hãy dùng tab Quét ảnh / Dán
                  hoặc mở link bằng trình duyệt ngoài: {activeWebUrl}
                </Text>
                <Pressable onPress={handleOpenInSafari} style={styles.webPasteUrlBtn}>
                  <Text style={styles.webPasteUrlText}>Mở đường dẫn trên trình duyệt</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              {webLoading && (
                <View style={styles.webLoadingStrip}>
                  <ActivityIndicator size="small" color="#38BDF8" />
                  <Text style={styles.webLoadingText}>Đang tải trang web...</Text>
                </View>
              )}
              <NativeWebView
                ref={webViewRef}
                source={{ uri: activeWebUrl }}
                style={{ flex: 1, backgroundColor: '#0F172A' }}
                userAgent={MOBILE_SAFARI_UA}
                sharedCookiesEnabled
                javaScriptEnabled
                allowsBackForwardNavigationGestures
                onLoadStart={() => setWebLoading(true)}
                onLoadEnd={() => setWebLoading(false)}
                onNavigationStateChange={(nav: WebViewNavigation) => {
                  setCanGoBack(nav.canGoBack);
                  setCanGoForward(nav.canGoForward);
                  if (nav.url && nav.url.startsWith('http')) {
                    setUrlInput(nav.url);
                  }
                }}
                onMessage={(event: WebViewMessageEvent) => {
                  try {
                    const payload = JSON.parse(event.nativeEvent.data);
                    if (payload?.type === 'SKIN_SCAN' && typeof payload.text === 'string') {
                      processDetectedText(payload.text, 'Trang web', false);
                    }
                  } catch {
                    // Ignore unrelated postMessage calls from third-party pages
                  }
                }}
              />

              {/* Thanh điều khiển Web + nút Quét skin từ trang đang mở */}
              <View style={styles.webBottomBar}>
                <Pressable
                  onPress={() => webViewRef.current?.goBack()}
                  disabled={!canGoBack}
                  style={[styles.webNavBtn, !canGoBack && { opacity: 0.35 }]}
                >
                  <Ionicons name="arrow-back" size={18} color="#CBD5E1" />
                </Pressable>
                <Pressable
                  onPress={() => webViewRef.current?.goForward()}
                  disabled={!canGoForward}
                  style={[styles.webNavBtn, !canGoForward && { opacity: 0.35 }]}
                >
                  <Ionicons name="arrow-forward" size={18} color="#CBD5E1" />
                </Pressable>
                <Pressable
                  onPress={() => webViewRef.current?.reload()}
                  style={styles.webNavBtn}
                >
                  <Ionicons name="refresh" size={18} color="#CBD5E1" />
                </Pressable>
                <Pressable onPress={handleOpenInSafari} style={styles.webSafariBtn}>
                  <Ionicons name="compass-outline" size={16} color="#38BDF8" />
                  <Text style={styles.webSafariText}>Safari</Text>
                </Pressable>

                <Pressable onPress={handleTriggerWebScan} style={styles.scanWebBtn}>
                  <Ionicons name="sparkles" size={15} color="#0B1120" />
                  <Text style={styles.scanWebText}>Quét skin trên trang</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}

      {/* TAB 2: QUÉT ẢNH CHỤP MÀN HÌNH (OCR) & DÁN VĂN BẢN */}
      {activeTab === 'scan' && (
        <ScrollView contentContainerStyle={styles.scanScroll} keyboardShouldPersistTaps="handled">
          {/* Khối 1: Quét ảnh chụp màn hình game */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="images-outline" size={20} color="#38BDF8" />
              <Text style={styles.sectionTitle}>Quét ảnh chụp màn hình trong game</Text>
            </View>
            <Text style={styles.sectionDesc}>
              Chụp màn hình mục Trang phục / Bộ sưu tập trong Liên Quân (tối đa 12 ảnh cùng lúc).
              App dùng Apple Vision nhận diện chữ ngay trên iPhone và đối chiếu với 1.130 skin.
            </Text>

            <Pressable
              onPress={handlePickImagesOcr}
              disabled={ocrBusy}
              style={({ pressed }) => [
                styles.primaryWideBtn,
                pressed && { opacity: 0.88 },
                ocrBusy && { opacity: 0.65 },
              ]}
            >
              {ocrBusy ? (
                <ActivityIndicator size="small" color="#0B1120" />
              ) : (
                <Ionicons name="scan" size={18} color="#0B1120" />
              )}
              <Text style={styles.primaryWideText}>
                {ocrBusy ? 'Đang quét chữ trên ảnh...' : 'Chọn ảnh trang phục để quét tự động'}
              </Text>
            </Pressable>
          </View>

          {/* Khối 2: Dán danh sách văn bản */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="document-text-outline" size={20} color="#F59E0B" />
              <Text style={styles.sectionTitle}>Dán danh sách skin từ bài bán / web</Text>
            </View>
            <Text style={styles.sectionDesc}>
              Hỗ trợ danh sách xuống dòng, cách nhau bởi dấu phẩy hoặc trích từ kết quả web check.
              Nếu có dòng &quot;Tổng: 245/1130&quot;, app cũng tự ghi nhận tổng số skin.
            </Text>

            <TextInput
              style={styles.pasteInput}
              multiline
              placeholder={
                'Ví dụ:\nNakroth Thứ Nguyên Vệ Thần\nTulen Satoru Gojo\nLauriel Thứ Nguyên Vệ Thần\nTổng: 215/1130'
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
                <Text style={styles.analyzeBtnText}>Phân tích & Định giá</Text>
              </Pressable>
            </View>
          </View>

          {/* Khối 3: Chọn trực quan từ kho 1.130 skin */}
          <Pressable onPress={() => setPickerVisible(true)} style={styles.manualPickRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.manualPickTitle}>Hoặc chọn trực quan từ 1.130 trang phục</Text>
              <Text style={styles.manualPickSub}>
                Đang chọn sẵn: {checkedSkinIds.length} skin • Có nút cập nhật catalog từ Garena
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#38BDF8" />
          </Pressable>
        </ScrollView>
      )}

      {/* TAB 3: KẾT QUẢ & ĐỊNH GIÁ MUA BÁN */}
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
                  title="Kết quả kiểm tra tài khoản"
                />

                {lastScanNote !== '' && (
                  <Text style={styles.scanNoteText}>{lastScanNote}</Text>
                )}

                {/* Ô nhập tổng skin trên hồ sơ + Bảng định giá nhanh */}
                <View style={styles.valuationCard}>
                  <View style={styles.valTopRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.valTitle}>Ước tính định giá tài khoản</Text>
                      <Text style={styles.valSellPrice}>
                        {formatVndFromK(valuation.totalEstimatedK)}
                      </Text>
                      <Text style={styles.valBuyRange}>
                        Gợi ý giá nhập (-35% ~ -22%):{' '}
                        <Text style={{ color: '#34D399', fontWeight: '800' }}>
                          {formatVndFromK(valuation.buyLowK)} – {formatVndFromK(valuation.buyHighK)}
                        </Text>
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => setShowRateEditor((p) => !p)}
                      style={styles.rateEditBtn}
                    >
                      <Ionicons name="options-outline" size={15} color="#CBD5E1" />
                      <Text style={styles.rateEditText}>Đơn giá</Text>
                    </Pressable>
                  </View>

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

                  {showRateEditor && (
                    <View style={styles.rateGrid}>
                      <RateInputCell
                        label="SSS (K/skin)"
                        value={rates.sssPriceK}
                        color="#F59E0B"
                        onChange={(v) => handleUpdateRate('sssPriceK', v)}
                      />
                      <RateInputCell
                        label="Anime (K/skin)"
                        value={rates.animePriceK}
                        color="#EC4899"
                        onChange={(v) => handleUpdateRate('animePriceK', v)}
                      />
                      <RateInputCell
                        label="SS (K/skin)"
                        value={rates.ssPriceK}
                        color="#C084FC"
                        onChange={(v) => handleUpdateRate('ssPriceK', v)}
                      />
                      <RateInputCell
                        label="Thường (K)"
                        value={rates.otherPriceK}
                        color="#94A3B8"
                        onChange={(v) => handleUpdateRate('otherPriceK', v)}
                      />
                    </View>
                  )}

                  <View style={styles.valActionsRow}>
                    <Pressable onPress={handleCopyValuationReport} style={styles.copyReportBtn}>
                      <Ionicons name="copy-outline" size={15} color="#0B1120" />
                      <Text style={styles.copyReportText}>Copy báo giá</Text>
                    </Pressable>

                    <Pressable onPress={() => setPickerVisible(true)} style={styles.addMoreBtn}>
                      <Ionicons name="add-circle-outline" size={15} color="#38BDF8" />
                      <Text style={styles.addMoreText}>Chọn thêm</Text>
                    </Pressable>

                    <Pressable onPress={handleResetSession} style={styles.resetBtn}>
                      <Ionicons name="trash-outline" size={15} color="#F87171" />
                    </Pressable>
                  </View>
                </View>

                {/* Tìm kiếm & Lọc bậc skin trong kết quả */}
                <View style={styles.resultSearchWrap}>
                  <Ionicons name="search-outline" size={16} color="#64748B" />
                  <TextInput
                    style={styles.resultSearchInput}
                    placeholder="Tìm trong kết quả đã quét..."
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
                <View style={{ height: 6 }} />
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
                    ? 'Chưa có trang phục nào trong phiên kiểm tra này'
                    : 'Không có trang phục khớp bộ lọc'}
                </Text>
                {summary.ownedCount === 0 && (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable
                      onPress={() => setActiveTab('web')}
                      style={styles.emptyCtaBtn}
                    >
                      <Text style={styles.emptyCtaText}>Mở Web Check</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setActiveTab('scan')}
                      style={styles.emptySecondaryBtn}
                    >
                      <Text style={styles.emptySecondaryText}>Quét ảnh / Dán</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            }
          />
        </View>
      )}

      <SkinPickerModal
        visible={pickerVisible}
        catalog={catalog}
        initialSelectedIds={checkedSkinIds}
        onClose={() => setPickerVisible(false)}
        onConfirm={(ids) => {
          setCheckedSkinIds(ids);
          setPickerVisible(false);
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
    <Ionicons name={icon} size={15} color={active ? '#F59E0B' : '#64748B'} />
    <Text style={[styles.tabBtnText, active && styles.tabBtnTextActive]} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

const RateInputCell: React.FC<{
  label: string;
  value: number;
  color: string;
  onChange: (val: string) => void;
}> = ({ label, value, color, onChange }) => (
  <View style={styles.rateCell}>
    <Text style={[styles.rateLabel, { color }]}>{label}</Text>
    <TextInput
      style={styles.rateInput}
      keyboardType="number-pad"
      value={String(value)}
      onChangeText={onChange}
    />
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
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 64,
  },
  backText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '900',
  },
  headerSub: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  saveVaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  saveVaultText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '800',
  },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#131C31',
    borderRadius: 12,
    padding: 3,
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
    paddingVertical: 8,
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
  urlBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 7,
    marginBottom: 6,
  },
  urlInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    paddingHorizontal: 10,
    height: 40,
    gap: 6,
  },
  urlInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  goBtn: {
    backgroundColor: '#38BDF8',
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goBtnText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  iconSquareBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkRow: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    gap: 7,
    alignItems: 'center',
  },
  bookmarkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  bookmarkChipActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#1E293B',
  },
  bookmarkText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  webEmptyContainer: {
    padding: 16,
    paddingTop: 22,
  },
  webEmptyCard: {
    backgroundColor: '#131C31',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 20,
    alignItems: 'center',
  },
  webHeroIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  webEmptyTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  webEmptyDesc: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  webEmptyBtns: {
    width: '100%',
    gap: 10,
    marginBottom: 14,
  },
  webPasteUrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#38BDF8',
    paddingVertical: 13,
    borderRadius: 12,
  },
  webPasteUrlText: {
    color: '#0B1120',
    fontSize: 14,
    fontWeight: '800',
  },
  switchScanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 12,
  },
  switchScanText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  webHintNote: {
    color: '#64748B',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
  webLoadingStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
    backgroundColor: '#0F172A',
  },
  webLoadingText: {
    color: '#94A3B8',
    fontSize: 12,
  },
  webBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    gap: 6,
  },
  webNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#131C31',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webSafariBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E3A5F',
  },
  webSafariText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  scanWebBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#34D399',
    paddingHorizontal: 10,
  },
  scanWebText: {
    color: '#0B1120',
    fontSize: 12,
    fontWeight: '900',
  },
  scanScroll: {
    padding: 14,
    paddingBottom: 42,
    gap: 14,
  },
  sectionCard: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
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
    fontSize: 14,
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
    minHeight: 118,
    marginBottom: 10,
  },
  pasteActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  clipBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    paddingVertical: 11,
    borderRadius: 11,
  },
  clipBtnText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  analyzeBtn: {
    flex: 1.3,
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
    fontSize: 13,
    fontWeight: '800',
  },
  manualPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
  },
  manualPickTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  manualPickSub: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  scanNoteText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '600',
    marginHorizontal: 14,
    marginBottom: 8,
  },
  valuationCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    padding: 14,
  },
  valTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  valTitle: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  valSellPrice: {
    color: '#F59E0B',
    fontSize: 22,
    fontWeight: '900',
    marginVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  valBuyRange: {
    color: '#94A3B8',
    fontSize: 12,
  },
  rateEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  rateEditText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },
  reportedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    marginBottom: 10,
  },
  reportedLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  reportedInput: {
    width: 86,
    height: 34,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 8,
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  rateGrid: {
    flexDirection: 'row',
    gap: 7,
    marginBottom: 10,
  },
  rateCell: {
    flex: 1,
    backgroundColor: '#0B1120',
    borderRadius: 9,
    padding: 7,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  rateLabel: {
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 4,
  },
  rateInput: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    padding: 0,
  },
  valActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  copyReportBtn: {
    flex: 1.3,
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
  addMoreBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    paddingVertical: 10,
    borderRadius: 10,
  },
  addMoreText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  resetBtn: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: 10,
  },
  resultSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 11,
    marginHorizontal: 14,
    paddingHorizontal: 10,
    height: 38,
    gap: 7,
    marginBottom: 4,
  },
  resultSearchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    height: '100%',
  },
  gridContent: {
    paddingBottom: 42,
  },
  gridRow: {
    paddingHorizontal: 14,
    gap: 10,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 42,
    paddingHorizontal: 20,
    gap: 12,
  },
  emptyTitle: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
  },
  emptyCtaBtn: {
    backgroundColor: '#38BDF8',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptyCtaText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  emptySecondaryBtn: {
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptySecondaryText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
});
