import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import type { IOSWebViewProps, WebViewMessageEvent } from 'react-native-webview/lib/WebViewTypes';
import { normalizePhoneDigits } from '../utils/phoneParser';

type WebViewHandle = {
  reload: () => void;
  injectJavaScript: (script: string) => void;
};

const NativeWebView = WebView as unknown as React.ForwardRefExoticComponent<
  IOSWebViewProps & React.RefAttributes<WebViewHandle>
>;

const MOBILE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

export interface SimCheckQueueItem {
  id: string;
  phone: string;
  currentCount: number;
}

interface GarenaRecoveryModalProps {
  visible: boolean;
  phone: string;
  currentCount: number;
  /** Hàng đợi kiểm tra nối tiếp (chỉ lấy từ danh sách Kho SIM, không lấy từ Kho Acc) */
  queue?: SimCheckQueueItem[];
  queueIndex?: number;
  onSelectCount: (count: number, phoneId?: string) => Promise<void> | void;
  onSkipQueueItem?: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

/**
 * Đoạn hàm JS dùng chung để phân tích thụ động số lượng tài khoản Garena gắn với SĐT.
 * Hỗ trợ chính xác định dạng Garena Recovery:
 *   "Vui lòng nhập tên đăng nhập Garena của bạn (ch*****33, To*****67, Th*****97)" -> 3 acc
 *   "Vui lòng nhập tên đăng nhập Garena của bạn (tu*****08, Ua*****71)" -> 2 acc
 */
const PARSE_GARENA_PAGE_FN_JS = `
  function parseGarenaRecoveryState() {
    var text = (document.body && document.body.innerText) ? document.body.innerText : '';
    var low = text.toLowerCase();

    // 1) Trường hợp Garena báo SĐT chưa liên kết tài khoản nào (0 acc)
    var noAccount =
      low.indexOf('không tìm thấy') !== -1 ||
      low.indexOf('không tồn tại') !== -1 ||
      low.indexOf('chưa liên kết') !== -1 ||
      low.indexOf('chưa được liên kết') !== -1 ||
      low.indexOf('không có tài khoản') !== -1 ||
      low.indexOf('no account') !== -1 ||
      low.indexOf('not linked') !== -1 ||
      low.indexOf('does not exist') !== -1;

    if (noAccount) {
      return {
        found: true,
        count: 0,
        accounts: [],
        note: 'Chưa liên kết tài khoản nào'
      };
    }

    // 2) Đọc chính xác danh sách tên đăng nhập ẩn sao trong ngoặc:
    //    VD: "(ch*****33, To*****67, Th*****97)" hoặc "(tu*****08, Ua*****71)"
    var parenRegex = /\\(([^()]*\\*{2,}[^()]*)\\)/g;
    var parenMatch;
    var maskedAccounts = [];
    var seen = {};
    while ((parenMatch = parenRegex.exec(text)) !== null) {
      var inside = parenMatch[1];
      var parts = inside.split(/[,;\\r\\n]+/);
      for (var i = 0; i < parts.length; i++) {
        var token = parts[i].trim();
        if (!token || token.length > 45) continue;
        // Bỏ qua SĐT bị che (chỉ gồm số và dấu * như +84****507 hoặc 038****635)
        if (/^\\+?\\d{2,4}\\*+\\d{2,4}$/.test(token)) continue;
        if (/\\*{2,}/.test(token) && !seen[token]) {
          seen[token] = true;
          maskedAccounts.push(token);
        }
      }
    }

    if (maskedAccounts.length > 0) {
      var cnt = Math.min(3, maskedAccounts.length);
      return {
        found: true,
        count: cnt,
        accounts: maskedAccounts,
        note: maskedAccounts.length + ' acc (' + maskedAccounts.join(', ') + ')'
      };
    }

    // Chỉ kiểm tra các bước sau khi đã rời khỏi màn hình nhập SĐT ban đầu
    var mobileInput = document.getElementById('account_mobile');
    var stillOnEntry = mobileInput && mobileInput.offsetParent !== null;
    if (stillOnEntry) {
      return { found: false };
    }

    // 3) Fallback: tìm radio chọn tài khoản (nếu Garena đổi giao diện sang radio)
    var accRadios = Array.prototype.slice.call(
      document.querySelectorAll('input[type="radio"]:not([name="login-type"])')
    );
    if (accRadios.length > 0 && accRadios.length <= 5) {
      return {
        found: true,
        count: Math.min(3, accRadios.length),
        accounts: [],
        note: 'Phát hiện ' + accRadios.length + ' lựa chọn tài khoản'
      };
    }

    // 4) Fallback: quét toàn trang tìm các token dạng tên tài khoản ẩn sao (loại trừ SĐT)
    var globalTokens = text.match(/[A-Za-z0-9_.-]{1,20}\\*{3,}[A-Za-z0-9_.-]{0,20}/g) || [];
    var fallbackAccounts = [];
    var seenFb = {};
    for (var j = 0; j < globalTokens.length; j++) {
      var tk = globalTokens[j].trim();
      if (/^\\+?\\d{2,4}\\*+\\d{2,4}$/.test(tk)) continue;
      if (!seenFb[tk]) {
        seenFb[tk] = true;
        fallbackAccounts.push(tk);
      }
    }
    if (fallbackAccounts.length > 0) {
      return {
        found: true,
        count: Math.min(3, fallbackAccounts.length),
        accounts: fallbackAccounts,
        note: fallbackAccounts.length + ' acc (' + fallbackAccounts.join(', ') + ')'
      };
    }

    // 5) Nếu vào thẳng bước chọn phương thức đặt lại mật khẩu (OTP/Email/Auth) của 1 tài khoản duy nhất
    var isResetMethodStep =
      low.indexOf('xác nhận mã') !== -1 ||
      low.indexOf('gửi mã') !== -1 ||
      low.indexOf('authenticator') !== -1 ||
      low.indexOf('verification code') !== -1 ||
      low.indexOf('send code') !== -1;

    if (isResetMethodStep) {
      return {
        found: true,
        count: 1,
        accounts: [],
        note: '1 acc (bước xác minh)'
      };
    }

    return { found: false };
  }
`;

/**
 * Sinh đoạn JS CHỈ chọn tab Số điện thoại (+84), điền sẵn số vào ô #account_mobile
 * và gắn bộ quan sát thụ động (MutationObserver + interval nhẹ) để tự đọc kết quả
 * ngay khi trang chuyển sang bước hiển thị danh sách tên đăng nhập Garena
 * (tuyệt đối không tự bấm NEXT hay can thiệp CAPTCHA).
 */
function buildAutofillAndObserveJs(localDigits: string, autoDetectEnabled: boolean): string {
  const safeDigits = JSON.stringify(localDigits);
  const enableWatch = autoDetectEnabled ? 'true' : 'false';
  return `
(function() {
  try {
    ${PARSE_GARENA_PAGE_FN_JS}

    var radios = document.querySelectorAll('input[type="radio"][name="login-type"]');
    if (radios && radios.length >= 2 && !radios[1].checked) {
      radios[1].click();
    }
    setTimeout(function() {
      var input = document.getElementById('account_mobile');
      if (!input) return;
      var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      if (setter) {
        setter.call(input, ${safeDigits});
      } else {
        input.value = ${safeDigits};
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, 260);

    if (!${enableWatch}) return;
    if (window.__kagObserverInstalledFor === ${safeDigits}) return;
    window.__kagObserverInstalledFor = ${safeDigits};
    window.__kagReportedFor = null;

    function checkAndReport() {
      if (window.__kagReportedFor === ${safeDigits}) return;
      var res = parseGarenaRecoveryState();
      if (res && res.found) {
        window.__kagReportedFor = ${safeDigits};
        if (window.__kagPollTimer) {
          clearInterval(window.__kagPollTimer);
          window.__kagPollTimer = null;
        }
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'GARENA_AUTO_DETECTED',
          count: res.count,
          note: res.note
        }));
      }
    }

    if (window.__kagMutationObserver) {
      window.__kagMutationObserver.disconnect();
    }
    var debounceTimer = null;
    window.__kagMutationObserver = new MutationObserver(function() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(checkAndReport, 450);
    });
    if (document.body) {
      window.__kagMutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }

    if (window.__kagPollTimer) {
      clearInterval(window.__kagPollTimer);
    }
    window.__kagPollTimer = setInterval(checkAndReport, 800);
  } catch (e) {}
})();
true;
`;
}

/**
 * Đọc thụ động nội dung hiển thị ngay lập tức khi người dùng bấm nút "Đọc trang".
 */
const SCAN_RECOVERY_ACCOUNTS_JS = `
(function() {
  try {
    ${PARSE_GARENA_PAGE_FN_JS}
    var res = parseGarenaRecoveryState();
    if (res && res.found) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'GARENA_COUNT_SCAN',
        count: res.count,
        note: res.note
      }));
    } else {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'GARENA_SCAN_UNCLEAR'
      }));
    }
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'GARENA_SCAN_UNCLEAR'
    }));
  }
})();
true;
`;

export const GarenaRecoveryModal: React.FC<GarenaRecoveryModalProps> = ({
  visible,
  phone,
  currentCount,
  queue,
  queueIndex = 0,
  onSelectCount,
  onSkipQueueItem,
  onClose,
  onToast,
}) => {
  const webViewRef = useRef<WebViewHandle | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCount, setSavingCount] = useState(false);
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isQueueMode = Boolean(queue && queue.length > 0);
  const activeQueueItem = isQueueMode && queue ? queue[queueIndex] : undefined;
  const activePhone = activeQueueItem ? activeQueueItem.phone : phone;
  const activeCount = activeQueueItem ? activeQueueItem.currentCount : currentCount;
  const activePhoneId = activeQueueItem?.id;

  const normalizedPhone = normalizePhoneDigits(activePhone);
  // Garena chọn sẵn mã vùng +84 nên dùng 9 số sau số 0 đầu
  const digitsForGarena = useMemo(
    () => normalizedPhone.replace(/^0/, ''),
    [normalizedPhone]
  );

  // Mỗi khi chuyển sang SIM mới trong hàng đợi -> tải lại sạch trang Garena Recovery
  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }, [visible, activePhone, queueIndex]);

  const handleApplyCount = async (count: number) => {
    if (savingCount) return;
    try {
      setSavingCount(true);
      await onSelectCount(Math.max(0, Math.min(3, count)), activePhoneId);
      if (!isQueueMode) {
        onClose();
      }
    } finally {
      setSavingCount(false);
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
        {/* Thanh đầu */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="chevron-back" size={20} color="#38BDF8" />
            <Text style={styles.closeText}>Đóng</Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.title} numberOfLines={1}>
              {isQueueMode && queue
                ? `SIM ${queueIndex + 1}/${queue.length} • ${normalizedPhone}`
                : `Garena Recovery • ${normalizedPhone}`}
            </Text>
            <Text style={styles.subTitle} numberOfLines={1}>
              {autoDetectEnabled
                ? 'Tự điền SĐT & tự đếm số acc ngay khi hiện danh sách'
                : 'Tự bấm TIẾP THEO & xác minh, rồi chọn số acc bên dưới'}
            </Text>
          </View>

          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(digitsForGarena);
              onToast(`Đã copy ${digitsForGarena}`);
            }}
            style={styles.copyPhonePill}
          >
            <Ionicons name="copy-outline" size={14} color="#38BDF8" />
            <Text style={styles.copyPhoneText}>Copy</Text>
          </Pressable>
        </View>

        {/* Thanh điều khiển tự động + điền lại SĐT + bỏ qua trong chế độ nối tiếp */}
        <View style={styles.helperStrip}>
          <Pressable
            onPress={() => setAutoDetectEnabled((v) => !v)}
            style={[
              styles.autoPill,
              autoDetectEnabled && styles.autoPillActive,
            ]}
          >
            <Ionicons
              name={autoDetectEnabled ? 'flash' : 'flash-off-outline'}
              size={12}
              color={autoDetectEnabled ? '#34D399' : '#64748B'}
            />
            <Text
              style={[
                styles.autoPillText,
                autoDetectEnabled && { color: '#34D399' },
              ]}
            >
              {autoDetectEnabled ? 'Tự đọc: Bật' : 'Tự đọc: Tắt'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              webViewRef.current?.injectJavaScript(
                buildAutofillAndObserveJs(digitsForGarena, autoDetectEnabled)
              );
              onToast(`Đã điền ${digitsForGarena} (+84)`);
            }}
            style={styles.refillBtn}
          >
            <Ionicons name="create-outline" size={13} color="#0B1120" />
            <Text style={styles.refillText}>Điền SĐT</Text>
          </Pressable>

          {isQueueMode && onSkipQueueItem && (
            <Pressable onPress={onSkipQueueItem} style={styles.skipSimBtn}>
              <Text style={styles.skipSimText}>Bỏ qua</Text>
              <Ionicons name="play-skip-forward" size={12} color="#FBBF24" />
            </Pressable>
          )}

          <Pressable
            onPress={() => webViewRef.current?.reload()}
            style={styles.reloadIconBtn}
          >
            <Ionicons name="refresh" size={15} color="#CBD5E1" />
          </Pressable>
        </View>

        {/* Khung WebView Garena trực tiếp */}
        {Platform.OS === 'web' ? (
          <View style={styles.webUnsupported}>
            <Text style={styles.webUnsupportedText}>
              Trình kiểm tra trực tiếp Garena Recovery hoạt động đầy đủ trên iPhone (.ipa). Bạn có
              thể chạm chọn nhanh 0 / 1 / 2 / 3 phía dưới để lưu & chuyển tiếp SIM.
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            {loading && (
              <View style={styles.loadingBar}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={styles.loadingText}>
                  Đang nạp Garena Recovery cho {normalizedPhone}...
                </Text>
              </View>
            )}
            <NativeWebView
              key={`${normalizedPhone}_${reloadNonce}`}
              ref={webViewRef}
              source={{ uri: 'https://account.garena.com/recovery#/' }}
              style={{ flex: 1, backgroundColor: '#FFFFFF' }}
              userAgent={MOBILE_SAFARI_UA}
              sharedCookiesEnabled
              javaScriptEnabled
              onLoadStart={() => setLoading(true)}
              onLoadEnd={() => {
                setLoading(false);
                webViewRef.current?.injectJavaScript(
                  buildAutofillAndObserveJs(digitsForGarena, autoDetectEnabled)
                );
              }}
              onMessage={(event: WebViewMessageEvent) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (
                    (data?.type === 'GARENA_COUNT_SCAN' ||
                      data?.type === 'GARENA_AUTO_DETECTED') &&
                    typeof data.count === 'number'
                  ) {
                    if (data.type === 'GARENA_AUTO_DETECTED' && !autoDetectEnabled) {
                      return;
                    }
                    onToast(`${data.note || 'Đã đọc từ trang'} → Lưu ${data.count}/3 acc`);
                    void handleApplyCount(data.count);
                  } else if (data?.type === 'GARENA_SCAN_UNCLEAR') {
                    onToast(
                      'Hãy hoàn tất xác minh Garena trước, hoặc chạm trực tiếp số 0 / 1 / 2 / 3 ở dưới'
                    );
                  }
                } catch {
                  // Ignore non-JSON page messages
                }
              }}
            />
          </View>
        )}

        {/* Thanh dưới: Quét kết quả hoặc Chạm trực tiếp 0 / 1 / 2 (Xanh lá) / 3 (Đỏ) để nhập ngược */}
        <View style={styles.bottomBar}>
          <Pressable
            disabled={savingCount}
            onPress={() => webViewRef.current?.injectJavaScript(SCAN_RECOVERY_ACCOUNTS_JS)}
            style={styles.scanPageBtn}
          >
            <Ionicons name="scan-outline" size={16} color="#0B1120" />
            <Text style={styles.scanPageText}>Đọc trang</Text>
          </Pressable>

          <View style={styles.quickNumsRow}>
            {[0, 1, 2, 3].map((num) => {
              const isRed = num >= 3;
              const isCurrent = num === activeCount;
              const color = isRed ? '#EF4444' : '#10B981';
              return (
                <Pressable
                  key={num}
                  disabled={savingCount}
                  onPress={() => handleApplyCount(num)}
                  style={[
                    styles.numChoiceBtn,
                    {
                      borderColor: color,
                      backgroundColor: isCurrent
                        ? isRed
                          ? 'rgba(239, 68, 68, 0.25)'
                          : 'rgba(16, 185, 129, 0.25)'
                        : '#0B1120',
                    },
                  ]}
                >
                  <Text style={[styles.numChoiceText, { color }]}>{num}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
    paddingTop: 46,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 58,
  },
  closeText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '900',
  },
  subTitle: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
  },
  copyPhonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
  },
  copyPhoneText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '700',
  },
  helperStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  autoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  autoPillActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  autoPillText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '800',
  },
  refillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  refillText: {
    color: '#0B1120',
    fontSize: 11,
    fontWeight: '800',
  },
  skipSimBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  skipSimText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '800',
  },
  reloadIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    backgroundColor: '#0F172A',
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  webUnsupported: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  webUnsupportedText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 24,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  scanPageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#38BDF8',
    paddingHorizontal: 13,
    height: 44,
    borderRadius: 11,
  },
  scanPageText: {
    color: '#0B1120',
    fontSize: 13,
    fontWeight: '800',
  },
  quickNumsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 7,
  },
  numChoiceBtn: {
    flex: 1,
    height: 44,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numChoiceText: {
    fontSize: 18,
    fontWeight: '900',
  },
});
