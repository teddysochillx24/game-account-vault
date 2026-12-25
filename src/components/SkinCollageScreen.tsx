import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { extractTextFromImage, isSupported as isOcrSupported } from 'expo-text-extractor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import {
  buildCollageCanvasHtml,
  buildSkinRenderItem,
  CollageRenderPayload,
} from '../services/collageHtmlBuilder';
import {
  clearCollageResourceCache,
  COLLAGE_TIER_VISUALS,
  CollageResourceManifest,
  downloadAllCollageResources,
  getCachedLabelUri,
  getCachedThumbUri,
  imageFileOrUrlToDataUrl,
  isEligibleForCollage,
  loadCollageResourceStatus,
  PRESET_KILL_NOTIFICATIONS,
  PRESET_SKILL_BUTTONS,
  ResourceDownloadProgress,
  sortSkinsForCollage,
  summarizeCollageTiers,
} from '../services/collageResourceService';
import { resolveAccountPhotoUri, saveBase64AccountPhoto } from '../services/photoStorage';
import { normalizeVietnameseText, scanSkinsFromMixedText } from '../services/skinCatalogService';
import { GameAccount, GameSkinItem } from '../types/account';

interface SkinCollageScreenProps {
  accounts: GameAccount[];
  skinCatalog: GameSkinItem[];
  onCatalogUpdated?: (catalog: GameSkinItem[]) => void;
  onAttachCollageToAccount: (accountId: string, photoRef: string, ownedSkinIds?: string[]) => void;
  onShowToast: (msg: string) => void;
  onBack: () => void;
}

type CollageStep = 'resources' | 'setup' | 'preview';

interface ScannerImportJson {
  accountCode?: string;
  vipLevel?: string | number;
  vipProgress?: string;
  scrollSCount?: string | number;
  scrollTuyetSacCount?: string | number;
  heroCount?: string | number;
  skinCount?: string | number;
  matchCount?: string | number;
  winRate?: string;
  reputation?: string | number;
  skinIds?: string[];
  skinNames?: string[];
}

export const SkinCollageScreen: React.FC<SkinCollageScreenProps> = ({
  accounts,
  skinCatalog,
  onCatalogUpdated,
  onAttachCollageToAccount,
  onShowToast,
  onBack,
}) => {
  const [step, setStep] = useState<CollageStep>('resources');

  // Bước 1: Trạng thái gói tài nguyên offline
  const [manifest, setManifest] = useState<CollageResourceManifest | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ResourceDownloadProgress | null>(null);
  const abortSignalRef = useRef<{ aborted: boolean }>({ aborted: false });

  // Bước 2: Thông tin acc & dữ liệu ghép
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [accountPickerVisible, setAccountPickerVisible] = useState(false);
  const [accountCode, setAccountCode] = useState('');
  const [shopWatermark, setShopWatermark] = useState('');
  const [vipLevel, setVipLevel] = useState('');
  const [vipProgress, setVipProgress] = useState('');
  const [scrollSCount, setScrollSCount] = useState('');
  const [scrollTuyetSacCount, setScrollTuyetSacCount] = useState('');
  const [heroCount, setHeroCount] = useState('');
  const [skinCount, setSkinCount] = useState('');
  const [matchCount, setMatchCount] = useState('');
  const [winRate, setWinRate] = useState('');
  const [reputation, setReputation] = useState('100');
  const [columnsMode, setColumnsMode] = useState<number>(0); // 0 = tự động

  // Ảnh chụp thực tế
  const [profilePhotoUri, setProfilePhotoUri] = useState('');
  const [vipPhotoUri, setVipPhotoUri] = useState('');
  const [masteryPhotoUri, setMasteryPhotoUri] = useState('');
  const [buttonPhotoUris, setButtonPhotoUris] = useState<string[]>([]);
  const [killPhotoUris, setKillPhotoUris] = useState<string[]>([]);

  // Preset Nút bấm & Thông báo hạ gục
  const [selectedButtonIds, setSelectedButtonIds] = useState<string[]>([]);
  const [selectedKillIds, setSelectedKillIds] = useState<string[]>([]);

  // Danh sách skin đã nhận diện / chọn
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrProgressText, setOcrProgressText] = useState('');
  const [skinSearchModalVisible, setSkinSearchModalVisible] = useState(false);
  const [skinSearchQuery, setSkinSearchQuery] = useState('');

  // Bước 3: Dựng ảnh & Xuất
  const [buildingHtml, setBuildingHtml] = useState(false);
  const [collageHtml, setCollageHtml] = useState<string | null>(null);
  const [generatedDataUrl, setGeneratedDataUrl] = useState<string | null>(null);
  const [generatedMeta, setGeneratedMeta] = useState<{ width: number; height: number; skinCount: number } | null>(null);
  const [savingResult, setSavingResult] = useState(false);

  const catalogById = useMemo(() => {
    const m = new Map<string, GameSkinItem>();
    for (const s of skinCatalog) m.set(s.id, s);
    return m;
  }, [skinCatalog]);

  const eligibleCatalog = useMemo(
    () => sortSkinsForCollage(skinCatalog),
    [skinCatalog]
  );

  const selectedSkinsRaw = useMemo(() => {
    const list: GameSkinItem[] = [];
    for (const id of selectedSkinIds) {
      const s = catalogById.get(id);
      if (s) list.push(s);
    }
    return list;
  }, [selectedSkinIds, catalogById]);

  const sortedCollageSkins = useMemo(
    () => sortSkinsForCollage(selectedSkinsRaw),
    [selectedSkinsRaw]
  );

  const tierSummary = useMemo(
    () => summarizeCollageTiers(selectedSkinsRaw),
    [selectedSkinsRaw]
  );

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId]
  );

  const refreshStatus = useCallback(async () => {
    const status = await loadCollageResourceStatus(skinCatalog);
    setManifest(status);
  }, [skinCatalog]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleDownloadResources = async (skipRemoteRefresh = false) => {
    if (downloading) return;
    setDownloading(true);
    abortSignalRef.current = { aborted: false };
    try {
      const res = await downloadAllCollageResources(
        skinCatalog,
        (p) => setDownloadProgress(p),
        { skipRemoteRefresh, signal: abortSignalRef.current }
      );
      setManifest(res.manifest);
      if (res.catalog !== skinCatalog && onCatalogUpdated) {
        onCatalogUpdated(res.catalog);
      }
      onShowToast(
        abortSignalRef.current.aborted
          ? 'Đã tạm dừng tải tài nguyên'
          : `Đã tải xong ${res.manifest.cachedThumbs} ảnh skin & ${res.manifest.cachedLabels} nhãn bậc!`
      );
    } catch (err) {
      Alert.alert(
        'Lỗi tải tài nguyên',
        err instanceof Error ? err.message : 'Không thể tải gói tài nguyên.'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleStopDownload = () => {
    abortSignalRef.current.aborted = true;
  };

  const handleClearCache = () => {
    Alert.alert(
      'Xóa bộ nhớ đệm tài nguyên?',
      'Bạn sẽ cần tải lại ảnh skin và nhãn bậc trước khi ghép ảnh offline.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa cache',
          style: 'destructive',
          onPress: async () => {
            await clearCollageResourceCache();
            await refreshStatus();
            onShowToast('Đã xóa cache tài nguyên ghép ảnh');
          },
        },
      ]
    );
  };

  const handleSelectAccount = (acc: GameAccount) => {
    setSelectedAccountId(acc.id);
    setAccountCode(`Mã ${acc.stt}${acc.sttTag ? ` ${acc.sttTag}` : ''}`);
    if (acc.ownedSkinIds && acc.ownedSkinIds.length > 0) {
      setSelectedSkinIds(acc.ownedSkinIds);
    }
    if (acc.reportedTotalSkins) {
      setSkinCount(String(acc.reportedTotalSkins));
    }
    setAccountPickerVisible(false);
    onShowToast(`Đã chọn Mã ${acc.stt}`);
  };

  const pickSingleImage = async (setter: (uri: string) => void) => {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Thiếu quyền', 'Cần quyền Thư viện ảnh để chọn ảnh.');
        return;
      }
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      quality: 0.9,
    });
    if (!picked.canceled && picked.assets?.[0]?.uri) {
      setter(picked.assets[0].uri);
    }
  };

  const pickMultipleImages = async (
    current: string[],
    setter: (uris: string[]) => void,
    limit: number
  ) => {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Thiếu quyền', 'Cần quyền Thư viện ảnh để chọn ảnh.');
        return;
      }
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: limit,
      quality: 0.85,
    });
    if (!picked.canceled && picked.assets && picked.assets.length > 0) {
      const next = [...current, ...picked.assets.map((a) => a.uri)].slice(0, limit);
      setter(next);
    }
  };

  const handleScanSkinsByOcr = async () => {
    if (!isOcrSupported) {
      Alert.alert(
        'OCR không khả dụng',
        'Tính năng quét ảnh OCR hoạt động trên iOS/Android thật. Bạn có thể nhập file JSON từ Tool PC Scanner hoặc chọn skin thủ công.'
      );
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Thiếu quyền', 'Cần cấp quyền Thư viện ảnh để quét trang phục.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 60,
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets || picked.assets.length === 0) return;

    setOcrScanning(true);
    try {
      const allTextParts: string[] = [];
      for (let i = 0; i < picked.assets.length; i++) {
        setOcrProgressText(`Đang quét ảnh ${i + 1}/${picked.assets.length}...`);
        const uri = picked.assets[i].uri;
        if (!uri) continue;
        try {
          const lines = await extractTextFromImage(uri);
          if (lines && lines.length > 0) {
            allTextParts.push(lines.join('\n'));
          }
        } catch {
          // Bỏ qua 1 ảnh lỗi
        }
      }
      const res = scanSkinsFromMixedText(allTextParts.join('\n'), skinCatalog);
      const merged = new Set<string>(selectedSkinIds);
      for (const s of res.matched) {
        if (isEligibleForCollage(s)) {
          merged.add(s.id);
        }
      }
      setSelectedSkinIds(Array.from(merged));
      if (res.reportedTotal && !skinCount) {
        setSkinCount(String(res.reportedTotal));
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onShowToast(
        `Quét xong! Tìm thấy ${res.matched.length} skin (tự loại bỏ bậc A).`
      );
    } catch (err) {
      Alert.alert('Lỗi OCR', err instanceof Error ? err.message : 'Không thể quét ảnh.');
    } finally {
      setOcrScanning(false);
      setOcrProgressText('');
    }
  };

  const handleImportScannerJson = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      let rawText = '';
      if (Platform.OS === 'web') {
        const resp = await fetch(picked.assets[0].uri);
        rawText = await resp.text();
      } else {
        const f = new File(picked.assets[0].uri);
        rawText = await f.text();
      }

      const data = JSON.parse(rawText) as ScannerImportJson;
      if (data.accountCode) setAccountCode(String(data.accountCode));
      if (data.vipLevel !== undefined) setVipLevel(String(data.vipLevel));
      if (data.vipProgress) setVipProgress(String(data.vipProgress));
      if (data.scrollSCount !== undefined) setScrollSCount(String(data.scrollSCount));
      if (data.scrollTuyetSacCount !== undefined) {
        setScrollTuyetSacCount(String(data.scrollTuyetSacCount));
      }
      if (data.heroCount !== undefined) setHeroCount(String(data.heroCount));
      if (data.skinCount !== undefined) setSkinCount(String(data.skinCount));
      if (data.matchCount !== undefined) setMatchCount(String(data.matchCount));
      if (data.winRate) setWinRate(String(data.winRate));
      if (data.reputation !== undefined) setReputation(String(data.reputation));

      const importedIds = new Set<string>(selectedSkinIds);
      if (Array.isArray(data.skinIds)) {
        for (const id of data.skinIds) {
          const item = catalogById.get(id);
          if (item && isEligibleForCollage(item)) importedIds.add(id);
        }
      }
      if (Array.isArray(data.skinNames) && data.skinNames.length > 0) {
        const res = scanSkinsFromMixedText(data.skinNames.join('\n'), skinCatalog);
        for (const s of res.matched) {
          if (isEligibleForCollage(s)) importedIds.add(s.id);
        }
      }

      setSelectedSkinIds(Array.from(importedIds));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onShowToast(`Đã nhập dữ liệu PC Scanner (${importedIds.size} skin S/2S/3S/EVO)`);
    } catch (err) {
      Alert.alert(
        'Lỗi nhập JSON',
        err instanceof Error ? err.message : 'Tệp JSON không hợp lệ.'
      );
    }
  };

  const toggleSkinId = (id: string) => {
    setSelectedSkinIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const togglePreset = (id: string, list: string[], setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleGenerateCollage = async () => {
    if (sortedCollageSkins.length === 0) {
      Alert.alert(
        'Chưa có trang phục hợp lệ',
        'Hãy quét ảnh kho trang phục, nhập JSON từ PC Scanner, hoặc chọn ít nhất 1 skin từ bậc S trở lên (skin bậc A tự động bị loại).'
      );
      return;
    }

    if (Platform.OS !== 'web' && manifest && !manifest.ready) {
      Alert.alert(
        'Chưa tải đủ tài nguyên offline',
        'Bạn chưa tải trọn bộ ảnh skin & khung bậc về máy. Bạn có muốn vẫn ghép trực tiếp bằng mạng (chậm hơn) hay quay lại tải tài nguyên trước?',
        [
          { text: 'Tải tài nguyên trước', onPress: () => setStep('resources') },
          { text: 'Vẫn ghép ngay', onPress: () => void runBuildCollage() },
        ]
      );
      return;
    }

    await runBuildCollage();
  };

  const runBuildCollage = async () => {
    setBuildingHtml(true);
    setGeneratedDataUrl(null);
    setGeneratedMeta(null);
    setStep('preview');

    try {
      const [
        profileDataUrl,
        vipDataUrl,
        masteryDataUrl,
        btnDataUrls,
        killDataUrls,
      ] = await Promise.all([
        imageFileOrUrlToDataUrl(profilePhotoUri),
        imageFileOrUrlToDataUrl(vipPhotoUri),
        imageFileOrUrlToDataUrl(masteryPhotoUri),
        Promise.all(buttonPhotoUris.map((u) => imageFileOrUrlToDataUrl(u))),
        Promise.all(killPhotoUris.map((u) => imageFileOrUrlToDataUrl(u))),
      ]);

      // Chuyển ảnh skin + nhãn bậc đã lưu offline sang data URL để Canvas không bao giờ dính lỗi CORS
      const renderItems = await Promise.all(
        sortedCollageSkins.map(async (skin) => {
          const thumbUri = getCachedThumbUri(skin);
          const labelUri = getCachedLabelUri(skin.rarityIcon);
          const [thumbSrc, labelSrc] = await Promise.all([
            thumbUri.startsWith('file://') ? imageFileOrUrlToDataUrl(thumbUri) : Promise.resolve(thumbUri),
            labelUri.startsWith('file://') ? imageFileOrUrlToDataUrl(labelUri) : Promise.resolve(labelUri),
          ]);
          return buildSkinRenderItem(skin, thumbSrc, labelSrc);
        })
      );

      const payload: CollageRenderPayload = {
        accountCode: accountCode.trim(),
        shopWatermark: shopWatermark.trim(),
        vipLevel: vipLevel.trim(),
        vipProgress: vipProgress.trim(),
        scrollSCount: scrollSCount.trim(),
        scrollTuyetSacCount: scrollTuyetSacCount.trim(),
        heroCount: heroCount.trim(),
        skinCount: skinCount.trim() || String(sortedCollageSkins.length),
        matchCount: matchCount.trim(),
        winRate: winRate.trim(),
        reputation: reputation.trim() || '100',
        profilePhotoDataUrl: profileDataUrl,
        vipPhotoDataUrl: vipDataUrl,
        masteryPhotoDataUrl: masteryDataUrl,
        buttonPhotoDataUrls: btnDataUrls.filter(Boolean),
        killPhotoDataUrls: killDataUrls.filter(Boolean),
        presetButtons: PRESET_SKILL_BUTTONS.filter((b) => selectedButtonIds.includes(b.id)),
        presetKills: PRESET_KILL_NOTIFICATIONS.filter((k) => selectedKillIds.includes(k.id)),
        skins: renderItems,
        columns: columnsMode,
      };

      setCollageHtml(buildCollageCanvasHtml(payload));
    } catch (err) {
      Alert.alert('Lỗi dựng ảnh', err instanceof Error ? err.message : 'Không thể dựng ảnh ghép.');
    } finally {
      setBuildingHtml(false);
    }
  };

  const handleWebViewMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'COLLAGE_READY' && msg.dataUrl) {
        setGeneratedDataUrl(msg.dataUrl);
        setGeneratedMeta({
          width: msg.width || 1800,
          height: msg.height || 1800,
          skinCount: msg.skinCount || sortedCollageSkins.length,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else if (msg.type === 'COLLAGE_ERROR') {
        Alert.alert('Lỗi vẽ Canvas', msg.error || 'Không thể xuất ảnh.');
      }
    } catch {
      // Bỏ qua thông điệp không hợp lệ
    }
  };

  const handleSaveToVaultAccount = async () => {
    if (!generatedDataUrl) return;
    if (!selectedAccount) {
      setAccountPickerVisible(true);
      onShowToast('Hãy chọn 1 tài khoản trong Kho Acc để gắn ảnh ghép');
      return;
    }
    setSavingResult(true);
    try {
      const photoRef = await saveBase64AccountPhoto(generatedDataUrl, `collage_${selectedAccount.stt}`);
      onAttachCollageToAccount(
        selectedAccount.id,
        photoRef,
        sortedCollageSkins.map((s) => s.id)
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onShowToast(`Đã lưu ảnh ghép vào mục Ảnh Acc (Mã ${selectedAccount.stt})!`);
    } catch (err) {
      Alert.alert('Lỗi lưu ảnh', err instanceof Error ? err.message : 'Không thể lưu ảnh.');
    } finally {
      setSavingResult(false);
    }
  };

  const handleShareCollage = async () => {
    if (!generatedDataUrl) return;
    setSavingResult(true);
    try {
      const savedRef = await saveBase64AccountPhoto(generatedDataUrl, 'lq_collage_share');
      const uri = resolveAccountPhotoUri(savedRef);
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = generatedDataUrl;
        a.download = `collage_${accountCode.replace(/\s+/g, '_') || 'lienquan'}.jpg`;
        a.click();
        onShowToast('Đã tải ảnh ghép xuống máy');
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/jpeg',
          dialogTitle: 'Lưu hoặc chia sẻ ảnh ghép Liên Quân',
        });
      } else {
        onShowToast('Đã lưu ảnh cục bộ thành công');
      }
    } catch (err) {
      Alert.alert('Lỗi chia sẻ', err instanceof Error ? err.message : 'Không thể chia sẻ ảnh.');
    } finally {
      setSavingResult(false);
    }
  };

  const handleCopyShopCaption = async () => {
    const parts: string[] = [];
    if (accountCode.trim()) parts.push(`🔥 ${accountCode.trim().toUpperCase()}`);
    const stats: string[] = [];
    if (heroCount.trim()) stats.push(`${heroCount.trim()} Tướng`);
    stats.push(`${skinCount.trim() || sortedCollageSkins.length} Skin`);
    if (vipLevel.trim()) stats.push(`VIP ${vipLevel.trim().replace(/[^0-9]/g, '') || vipLevel.trim()}`);
    parts.push(`⚔️ ${stats.join(' • ')}`);

    const tiers: string[] = [];
    if (tierSummary.evo > 0) tiers.push(`${tierSummary.evo} EVO`);
    if (tierSummary.sss > 0) tiers.push(`${tierSummary.sss} Skin 3S`);
    if (tierSummary.anime > 0) tiers.push(`${tierSummary.anime} Anime/Collab`);
    if (tierSummary.ss > 0) tiers.push(`${tierSummary.ss} Skin 2S`);
    if (tierSummary.s > 0) tiers.push(`${tierSummary.s} Skin S/S+`);
    if (tiers.length > 0) parts.push(`💎 ${tiers.join(' • ')}`);

    const topHighlights = sortedCollageSkins
      .slice(0, 8)
      .map((s) => s.name)
      .join(', ');
    if (topHighlights) parts.push(`✨ Nổi bật: ${topHighlights}`);

    await Clipboard.setStringAsync(parts.join('\n'));
    Haptics.selectionAsync().catch(() => {});
    onShowToast('Đã sao chép Caption đăng bán acc!');
  };

  const filteredSearchSkins = useMemo(() => {
    const q = normalizeVietnameseText(skinSearchQuery.trim());
    if (!q) return eligibleCatalog.slice(0, 60);
    return eligibleCatalog
      .filter((s) => normalizeVietnameseText(`${s.hero} ${s.name} ${s.subLabel}`).includes(q))
      .slice(0, 80);
  }, [eligibleCatalog, skinSearchQuery]);

  const progressPct =
    downloadProgress && downloadProgress.total > 0
      ? Math.round((downloadProgress.current / downloadProgress.total) * 100)
      : 0;

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color="#F8FAFC" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Ghép Ảnh Skin Liên Quân</Text>
          <Text style={styles.headerSub}>
            Ưu tiên EVO → 3S → 2S → S • Tự động bỏ bậc A
          </Text>
        </View>
      </View>

      {/* Thanh chuyển 3 bước */}
      <View style={styles.stepTabs}>
        {(
          [
            { key: 'resources', label: '1. Tài nguyên', icon: 'cloud-download-outline' },
            { key: 'setup', label: '2. Nhập Acc & Skin', icon: 'layers-outline' },
            { key: 'preview', label: '3. Ảnh Ghép HD', icon: 'image-outline' },
          ] as const
        ).map((tab) => {
          const active = step === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setStep(tab.key)}
              style={[styles.stepTab, active && styles.stepTabActive]}
            >
              <Ionicons
                name={tab.icon}
                size={15}
                color={active ? '#0F172A' : '#94A3B8'}
              />
              <Text style={[styles.stepTabText, active && styles.stepTabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* ==================== BƯỚC 1: TẢI TÀI NGUYÊN OFFLINE ==================== */}
      {step === 'resources' && (
        <ScrollView contentContainerStyle={styles.scrollBody}>
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="server-outline" size={20} color="#F59E0B" />
              <Text style={styles.cardTitle}>Gói Tài Nguyên Ghép Ảnh (Offline)</Text>
            </View>
            <Text style={styles.cardDesc}>
              Trước khi ghép, hãy tải bộ ảnh bìa trang phục S / 2S / 3S / EVO và khung nhãn bậc chính thức về máy để ảnh ghép sắc nét 4K và chạy cực nhanh.
            </Text>

            <View style={styles.statGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>
                  {manifest ? `${manifest.cachedThumbs}/${manifest.totalEligibleSkins}` : '--'}
                </Text>
                <Text style={styles.statLbl}>Ảnh Skin (bỏ A)</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>
                  {manifest ? `${manifest.cachedLabels}/${manifest.totalLabelIcons}` : '--'}
                </Text>
                <Text style={styles.statLbl}>Khung & Nhãn bậc</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>
                  {PRESET_SKILL_BUTTONS.length + PRESET_KILL_NOTIFICATIONS.length}
                </Text>
                <Text style={styles.statLbl}>Nút & Hạ gục</Text>
              </View>
            </View>

            {manifest?.ready ? (
              <View style={styles.readyBadge}>
                <Ionicons name="checkmark-circle" size={18} color="#34D399" />
                <Text style={styles.readyBadgeText}>
                  Tài nguyên đã sẵn sàng để ghép ảnh offline!
                </Text>
              </View>
            ) : (
              <View style={styles.warnBadge}>
                <Ionicons name="alert-circle" size={18} color="#FBBF24" />
                <Text style={styles.warnBadgeText}>
                  Chưa tải đủ tài nguyên offline. Bấm nút bên dưới để tải 1 lần duy nhất.
                </Text>
              </View>
            )}

            {downloading && downloadProgress && (
              <View style={styles.progressBox}>
                <Text style={styles.progressMsg}>{downloadProgress.message}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                </View>
                <Text style={styles.progressPct}>{progressPct}%</Text>
              </View>
            )}

            <View style={styles.btnRow}>
              {!downloading ? (
                <Pressable
                  onPress={() => handleDownloadResources(false)}
                  style={[styles.primaryBtn, { flex: 1 }]}
                >
                  <Ionicons name="cloud-download" size={18} color="#0F172A" />
                  <Text style={styles.primaryBtnText}>
                    {manifest?.ready ? 'Cập nhật & Tải bổ sung' : 'Tải toàn bộ tài nguyên'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={handleStopDownload}
                  style={[styles.dangerBtn, { flex: 1 }]}
                >
                  <Ionicons name="stop-circle" size={18} color="#FFF" />
                  <Text style={styles.dangerBtnText}>Tạm dừng tải</Text>
                </Pressable>
              )}
              {!downloading && (
                <Pressable onPress={handleClearCache} style={styles.secondaryIconBtn}>
                  <Ionicons name="trash-outline" size={18} color="#F87171" />
                </Pressable>
              )}
            </View>
          </View>

          {/* Gợi ý quy trình Máy phụ iPhone + PC */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="phone-portrait-outline" size={20} color="#38BDF8" />
              <Text style={styles.cardTitle}>Quy trình Máy Phụ iPhone + Tool PC</Text>
            </View>
            <Text style={styles.cardDesc}>
              1. Cắm iPhone phụ vào PC/Laptop bằng cáp USB và chạy script{' '}
              <Text style={{ color: '#38BDF8', fontWeight: '700' }}>pc-scanner/iphone_scanner.py</Text>.{'\n'}
              2. Tool tự đăng nhập, tự chụp Profile / VIP / Kho Skin / Tướng thông thạo và xuất sẵn{' '}
              <Text style={{ color: '#FBBF24', fontWeight: '700' }}>ảnh ghép 4K + file JSON</Text>.{'\n'}
              3. Hoặc bạn có thể nhập file JSON / quét trực tiếp ảnh kho skin ngay ở Bước 2!
            </Text>

            <Pressable
              onPress={() => setStep('setup')}
              style={[styles.primaryBtn, { marginTop: 10, backgroundColor: '#38BDF8' }]}
            >
              <Text style={styles.primaryBtnText}>Tiếp tục sang Bước 2: Nhập Acc & Skin</Text>
              <Ionicons name="arrow-forward" size={18} color="#0F172A" />
            </Pressable>
          </View>
        </ScrollView>
      )}

      {/* ==================== BƯỚC 2: NHẬP DỮ LIỆU ACC & SKIN ==================== */}
      {step === 'setup' && (
        <ScrollView contentContainerStyle={styles.scrollBody}>
          {/* Chọn Acc từ Kho */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="folder-open-outline" size={19} color="#F59E0B" />
              <Text style={styles.cardTitle}>Liên kết Kho Acc (Tùy chọn)</Text>
            </View>
            <Pressable
              onPress={() => setAccountPickerVisible(true)}
              style={styles.selectBox}
            >
              <Text style={styles.selectBoxText}>
                {selectedAccount
                  ? `Mã ${selectedAccount.stt}${selectedAccount.sttTag ? ` ${selectedAccount.sttTag}` : ''} • ${selectedAccount.username}`
                  : 'Chọn 1 acc từ Kho Acc để tự điền Mã & lưu thẳng ảnh ghép'}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#94A3B8" />
            </Pressable>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Mã Acc hiển thị</Text>
                <TextInput
                  value={accountCode}
                  onChangeText={setAccountCode}
                  placeholder="VD: Mã 541"
                  placeholderTextColor="#64748B"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Watermark Shop</Text>
                <TextInput
                  value={shopWatermark}
                  onChangeText={setShopWatermark}
                  placeholder="VD: Shop Liên Quân Uy Tín"
                  placeholderTextColor="#64748B"
                  style={styles.input}
                />
              </View>
            </View>
          </View>

          {/* Nhập Danh sách Skin */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="sparkles-outline" size={19} color="#EC4899" />
              <Text style={styles.cardTitle}>
                Danh sách Trang phục ({sortedCollageSkins.length} skin)
              </Text>
            </View>

            <View style={styles.tierPillsRow}>
              <View style={[styles.tierPill, { borderColor: '#FF3B30' }]}>
                <Text style={styles.tierPillText}>EVO: {tierSummary.evo}</Text>
              </View>
              <View style={[styles.tierPill, { borderColor: '#EC4899' }]}>
                <Text style={styles.tierPillText}>3S: {tierSummary.sss}</Text>
              </View>
              <View style={[styles.tierPill, { borderColor: '#A855F7' }]}>
                <Text style={styles.tierPillText}>Anime: {tierSummary.anime}</Text>
              </View>
              <View style={[styles.tierPill, { borderColor: '#F59E0B' }]}>
                <Text style={styles.tierPillText}>2S: {tierSummary.ss}</Text>
              </View>
              <View style={[styles.tierPill, { borderColor: '#38BDF8' }]}>
                <Text style={styles.tierPillText}>S/S+: {tierSummary.s}</Text>
              </View>
            </View>

            {ocrScanning && (
              <View style={styles.ocrBanner}>
                <ActivityIndicator size="small" color="#F59E0B" />
                <Text style={styles.ocrBannerText}>{ocrProgressText || 'Đang quét OCR...'}</Text>
              </View>
            )}

            <View style={styles.actionGrid}>
              <Pressable onPress={handleImportScannerJson} style={styles.actionTile}>
                <Ionicons name="document-text-outline" size={20} color="#38BDF8" />
                <Text style={styles.actionTileText}>Nhập JSON PC</Text>
              </Pressable>
              <Pressable onPress={handleScanSkinsByOcr} style={styles.actionTile}>
                <Ionicons name="scan-outline" size={20} color="#F59E0B" />
                <Text style={styles.actionTileText}>Quét Ảnh OCR</Text>
              </Pressable>
              <Pressable
                onPress={() => setSkinSearchModalVisible(true)}
                style={styles.actionTile}
              >
                <Ionicons name="add-circle-outline" size={20} color="#34D399" />
                <Text style={styles.actionTileText}>Chọn / Sửa Skin</Text>
              </Pressable>
              {selectedSkinIds.length > 0 && (
                <Pressable
                  onPress={() => setSelectedSkinIds([])}
                  style={styles.actionTile}
                >
                  <Ionicons name="trash-outline" size={20} color="#F87171" />
                  <Text style={styles.actionTileText}>Xóa hết</Text>
                </Pressable>
              )}
            </View>

            {sortedCollageSkins.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: 10 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {sortedCollageSkins.slice(0, 24).map((s) => (
                  <View key={s.id} style={styles.miniSkinCard}>
                    <Image
                      source={{ uri: getCachedThumbUri(s) }}
                      style={styles.miniSkinImg}
                    />
                    <Text numberOfLines={1} style={styles.miniSkinName}>
                      {s.shortName}
                    </Text>
                  </View>
                ))}
                {sortedCollageSkins.length > 24 && (
                  <View style={[styles.miniSkinCard, styles.miniSkinMore]}>
                    <Text style={styles.miniSkinMoreText}>
                      +{sortedCollageSkins.length - 24}
                    </Text>
                  </View>
                )}
              </ScrollView>
            )}
          </View>

          {/* Ảnh Hồ Sơ, VIP, Tướng Thông Thạo */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="images-outline" size={19} color="#38BDF8" />
              <Text style={styles.cardTitle}>Ảnh Hồ Sơ, VIP & Tướng Thông Thạo</Text>
            </View>

            <View style={styles.photoPickerRow}>
              <Pressable
                onPress={() => pickSingleImage(setProfilePhotoUri)}
                style={styles.photoSlot}
              >
                {profilePhotoUri ? (
                  <Image source={{ uri: profilePhotoUri }} style={styles.photoSlotImg} />
                ) : (
                  <Ionicons name="person-circle-outline" size={26} color="#94A3B8" />
                )}
                <Text style={styles.photoSlotLbl}>Thông tin kiện tướng</Text>
              </Pressable>

              <Pressable
                onPress={() => pickSingleImage(setVipPhotoUri)}
                style={styles.photoSlot}
              >
                {vipPhotoUri ? (
                  <Image source={{ uri: vipPhotoUri }} style={styles.photoSlotImg} />
                ) : (
                  <Ionicons name="ribbon-outline" size={26} color="#FBBF24" />
                )}
                <Text style={styles.photoSlotLbl}>Ảnh VIP (tùy chọn)</Text>
              </Pressable>

              <Pressable
                onPress={() => pickSingleImage(setMasteryPhotoUri)}
                style={styles.photoSlot}
              >
                {masteryPhotoUri ? (
                  <Image source={{ uri: masteryPhotoUri }} style={styles.photoSlotImg} />
                ) : (
                  <Ionicons name="trophy-outline" size={26} color="#38BDF8" />
                )}
                <Text style={styles.photoSlotLbl}>Tướng thông thạo</Text>
              </Pressable>
            </View>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Cấp VIP</Text>
                <TextInput
                  value={vipLevel}
                  onChangeText={setVipLevel}
                  placeholder="VD: 9"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Giấy vẽ bùa S</Text>
                <TextInput
                  value={scrollSCount}
                  onChangeText={setScrollSCount}
                  placeholder="VD: 42"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Tuyệt Sắc</Text>
                <TextInput
                  value={scrollTuyetSacCount}
                  onChangeText={setScrollTuyetSacCount}
                  placeholder="VD: 384"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Số Tướng</Text>
                <TextInput
                  value={heroCount}
                  onChangeText={setHeroCount}
                  placeholder="126"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Tổng Skin</Text>
                <TextInput
                  value={skinCount}
                  onChangeText={setSkinCount}
                  placeholder="369"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Số Trận</Text>
                <TextInput
                  value={matchCount}
                  onChangeText={setMatchCount}
                  placeholder="4541"
                  placeholderTextColor="#64748B"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Tỷ lệ thắng</Text>
                <TextInput
                  value={winRate}
                  onChangeText={setWinRate}
                  placeholder="52.3%"
                  placeholderTextColor="#64748B"
                  style={styles.input}
                />
              </View>
            </View>
          </View>

          {/* Nút bấm & Thông báo hạ gục */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="game-controller-outline" size={19} color="#A855F7" />
              <Text style={styles.cardTitle}>Nút Bấm & Thông Báo Hạ Gục</Text>
            </View>

            <View style={styles.btnRow}>
              <Pressable
                onPress={() => pickMultipleImages(buttonPhotoUris, setButtonPhotoUris, 4)}
                style={styles.smallOutlineBtn}
              >
                <Ionicons name="add" size={16} color="#38BDF8" />
                <Text style={styles.smallOutlineBtnText}>
                  Ảnh Nút bấm ({buttonPhotoUris.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => pickMultipleImages(killPhotoUris, setKillPhotoUris, 6)}
                style={styles.smallOutlineBtn}
              >
                <Ionicons name="add" size={16} color="#F472B6" />
                <Text style={styles.smallOutlineBtnText}>
                  Ảnh Hạ gục ({killPhotoUris.length})
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Hoặc chọn nhanh Nút bấm:</Text>
            <View style={styles.chipWrap}>
              {PRESET_SKILL_BUTTONS.map((item) => {
                const active = selectedButtonIds.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => togglePreset(item.id, selectedButtonIds, setSelectedButtonIds)}
                    style={[
                      styles.chip,
                      active && { backgroundColor: 'rgba(56, 189, 248, 0.2)', borderColor: '#38BDF8' },
                    ]}
                  >
                    <Text style={[styles.chipText, active && { color: '#38BDF8' }]}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 10 }]}>Chọn nhanh Thông báo hạ gục:</Text>
            <View style={styles.chipWrap}>
              {PRESET_KILL_NOTIFICATIONS.map((item) => {
                const active = selectedKillIds.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => togglePreset(item.id, selectedKillIds, setSelectedKillIds)}
                    style={[
                      styles.chip,
                      active && { backgroundColor: 'rgba(244, 114, 182, 0.2)', borderColor: '#F472B6' },
                    ]}
                  >
                    <Text style={[styles.chipText, active && { color: '#F472B6' }]}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Số cột lưới trang phục:</Text>
            <View style={styles.chipWrap}>
              {[
                { val: 0, lbl: 'Tự động' },
                { val: 8, lbl: '8 cột (To)' },
                { val: 12, lbl: '12 cột' },
                { val: 16, lbl: '16 cột (Chuẩn shop)' },
              ].map((opt) => {
                const active = columnsMode === opt.val;
                return (
                  <Pressable
                    key={opt.val}
                    onPress={() => setColumnsMode(opt.val)}
                    style={[
                      styles.chip,
                      active && { backgroundColor: 'rgba(245, 158, 11, 0.22)', borderColor: '#F59E0B' },
                    ]}
                  >
                    <Text style={[styles.chipText, active && { color: '#FBBF24' }]}>
                      {opt.lbl}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Nút Bắt đầu Ghép */}
          <Pressable
            onPress={handleGenerateCollage}
            style={[styles.primaryBtn, { marginBottom: 24 }]}
          >
            <Ionicons name="color-wand" size={20} color="#0F172A" />
            <Text style={styles.primaryBtnText}>
              Ghép Ảnh Skin Ngay ({sortedCollageSkins.length} skin)
            </Text>
          </Pressable>
        </ScrollView>
      )}

      {/* ==================== BƯỚC 3: XEM TRƯỚC & XUẤT ẢNH HD ==================== */}
      {step === 'preview' && (
        <View style={{ flex: 1 }}>
          {buildingHtml ? (
            <View style={styles.centerLoader}>
              <ActivityIndicator size="large" color="#F59E0B" />
              <Text style={styles.loaderText}>Đang nạp tài nguyên và dựng ảnh ghép HD...</Text>
            </View>
          ) : collageHtml ? (
            <View style={{ flex: 1 }}>
              <WebView
                originWhitelist={['*']}
                source={{ html: collageHtml }}
                onMessage={handleWebViewMessage}
                style={{ flex: 1, backgroundColor: '#070B14' }}
                javaScriptEnabled
                domStorageEnabled
              />
              <View style={styles.previewFooter}>
                {generatedMeta && (
                  <Text style={styles.metaText}>
                    Ảnh HD {generatedMeta.width}×{generatedMeta.height}px • {generatedMeta.skinCount} skin (EVO → 3S → 2S → S)
                  </Text>
                )}
                <View style={styles.btnRow}>
                  <Pressable
                    disabled={!generatedDataUrl || savingResult}
                    onPress={handleSaveToVaultAccount}
                    style={[
                      styles.primaryBtn,
                      { flex: 1, opacity: !generatedDataUrl || savingResult ? 0.5 : 1 },
                    ]}
                  >
                    <Ionicons name="bookmark" size={17} color="#0F172A" />
                    <Text style={styles.primaryBtnText}>Lưu vào Ảnh Acc</Text>
                  </Pressable>
                  <Pressable
                    disabled={!generatedDataUrl || savingResult}
                    onPress={handleShareCollage}
                    style={[
                      styles.secondaryBtn,
                      { opacity: !generatedDataUrl || savingResult ? 0.5 : 1 },
                    ]}
                  >
                    <Ionicons name="share-outline" size={18} color="#F8FAFC" />
                    <Text style={styles.secondaryBtnText}>Lưu / Gửi</Text>
                  </Pressable>
                  <Pressable onPress={handleCopyShopCaption} style={styles.secondaryIconBtn}>
                    <Ionicons name="copy-outline" size={18} color="#38BDF8" />
                  </Pressable>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.centerLoader}>
              <Ionicons name="image-outline" size={44} color="#475569" />
              <Text style={styles.loaderText}>Chưa có ảnh ghép. Hãy cấu hình ở Bước 2.</Text>
              <Pressable onPress={() => setStep('setup')} style={[styles.primaryBtn, { marginTop: 12 }]}>
                <Text style={styles.primaryBtnText}>Quay lại Bước 2</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      {/* Modal chọn Acc từ Kho */}
      <Modal
        visible={accountPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAccountPickerVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn Tài Khoản Liên Quân</Text>
              <Pressable onPress={() => setAccountPickerVisible(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {accounts.map((acc) => (
                <Pressable
                  key={acc.id}
                  onPress={() => handleSelectAccount(acc)}
                  style={styles.modalRow}
                >
                  <Text style={styles.modalRowTitle}>
                    Mã {acc.stt}{acc.sttTag ? ` ${acc.sttTag}` : ''} • {acc.username}
                  </Text>
                  <Text style={styles.modalRowSub}>
                    {acc.isSold ? 'Đã bán' : 'Còn hàng'} • {acc.photoUris?.length || 0} ảnh
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal tìm & chọn skin thủ công (chỉ hiện skin từ S trở lên, không hiện bậc A) */}
      <Modal
        visible={skinSearchModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSkinSearchModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '82%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Chọn Skin ({sortedCollageSkins.length} đã chọn • bỏ bậc A)
              </Text>
              <Pressable onPress={() => setSkinSearchModalVisible(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </Pressable>
            </View>
            <TextInput
              value={skinSearchQuery}
              onChangeText={setSkinSearchQuery}
              placeholder="Tìm tên tướng hoặc tên trang phục..."
              placeholderTextColor="#64748B"
              style={[styles.input, { marginBottom: 10 }]}
            />
            <ScrollView>
              {filteredSearchSkins.map((s) => {
                const checked = selectedSkinIds.includes(s.id);
                const rank = COLLAGE_TIER_VISUALS[isEligibleForCollage(s) ? 'sss_limited' : 'a_excluded'];
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => toggleSkinId(s.id)}
                    style={[styles.skinPickRow, checked && styles.skinPickRowActive]}
                  >
                    <Image source={{ uri: getCachedThumbUri(s) }} style={styles.skinPickImg} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalRowTitle}>{s.name}</Text>
                      <Text style={styles.modalRowSub}>{s.subLabel}</Text>
                    </View>
                    <Ionicons
                      name={checked ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={checked ? '#34D399' : rank.borderColor}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B1120' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#F8FAFC', fontSize: 18, fontWeight: '800' },
  headerSub: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  stepTabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  stepTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#1E293B',
  },
  stepTabActive: { backgroundColor: '#F59E0B' },
  stepTabText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  stepTabTextActive: { color: '#0F172A' },
  scrollBody: { padding: 14, gap: 14 },
  card: {
    backgroundColor: '#111C33',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '800' },
  cardDesc: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  statGrid: { flexDirection: 'row', gap: 8, marginTop: 12 },
  statBox: {
    flex: 1,
    backgroundColor: '#0B1325',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  statVal: { color: '#F8FAFC', fontSize: 15, fontWeight: '800' },
  statLbl: { color: '#94A3B8', fontSize: 11, marginTop: 3 },
  readyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderColor: '#10B981',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  readyBadgeText: { color: '#6EE7B7', fontSize: 12.5, fontWeight: '600', flex: 1 },
  warnBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  warnBadgeText: { color: '#FDE68A', fontSize: 12.5, fontWeight: '600', flex: 1 },
  progressBox: { marginTop: 12 },
  progressMsg: { color: '#CBD5E1', fontSize: 12, marginBottom: 6 },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#F59E0B' },
  progressPct: { color: '#FBBF24', fontSize: 12, fontWeight: '700', marginTop: 4, textAlign: 'right' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: '#0F172A', fontSize: 14, fontWeight: '800' },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  dangerBtnText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  secondaryBtnText: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  secondaryIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0B1325',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  selectBoxText: { color: '#E2E8F0', fontSize: 13, flex: 1 },
  inputRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  fieldLabel: { color: '#94A3B8', fontSize: 11.5, fontWeight: '600', marginBottom: 4 },
  input: {
    backgroundColor: '#0B1325',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: '#F8FAFC',
    fontSize: 13,
  },
  tierPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  tierPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#0B1325',
  },
  tierPillText: { color: '#E2E8F0', fontSize: 11.5, fontWeight: '700' },
  ocrBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    marginBottom: 8,
  },
  ocrBannerText: { color: '#FDE68A', fontSize: 12.5, fontWeight: '600' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0B1325',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  actionTileText: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700' },
  miniSkinCard: {
    width: 68,
    backgroundColor: '#0B1325',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#334155',
  },
  miniSkinImg: { width: 68, height: 84, backgroundColor: '#1E293B' },
  miniSkinName: { color: '#E2E8F0', fontSize: 10, padding: 3, textAlign: 'center' },
  miniSkinMore: { alignItems: 'center', justifyContent: 'center', height: 104 },
  miniSkinMoreText: { color: '#FBBF24', fontSize: 15, fontWeight: '800' },
  photoPickerRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  photoSlot: {
    flex: 1,
    height: 88,
    borderRadius: 12,
    backgroundColor: '#0B1325',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoSlotImg: { width: '100%', height: '100%', position: 'absolute', opacity: 0.75 },
  photoSlotLbl: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    backgroundColor: 'rgba(11,17,32,0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  smallOutlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0B1325',
  },
  smallOutlineBtnText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0B1325',
  },
  chipText: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '600' },
  centerLoader: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  loaderText: { color: '#94A3B8', fontSize: 13.5, marginTop: 12, textAlign: 'center' },
  previewFooter: {
    padding: 12,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  metaText: { color: '#94A3B8', fontSize: 12, textAlign: 'center', marginBottom: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#111C33',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    borderTopWidth: 1,
    borderColor: '#334155',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  modalRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  modalRowTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  modalRowSub: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  skinPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    marginBottom: 4,
    backgroundColor: '#0B1325',
  },
  skinPickRowActive: {
    borderWidth: 1,
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  skinPickImg: { width: 42, height: 52, borderRadius: 6, backgroundColor: '#1E293B' },
});
