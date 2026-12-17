import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  loadSupabaseConfig,
  pullVaultFromGoogleCloud,
  saveSupabaseConfig,
  signInWithGoogle,
} from '../services/supabaseService';
import { GameAccount, GoogleUserProfile } from '../types/account';

interface GoogleAuthModalProps {
  visible: boolean;
  isFirstOnboarding: boolean;
  onSkipOrClose: () => void;
  onSignedIn: (user: GoogleUserProfile, cloudAccounts?: GameAccount[]) => Promise<void>;
  onToast: (msg: string) => void;
}

export const GoogleAuthModal: React.FC<GoogleAuthModalProps> = ({
  visible,
  isFirstOnboarding,
  onSkipOrClose,
  onSignedIn,
  onToast,
}) => {
  const [sbUrl, setSbUrl] = useState('');
  const [sbAnonKey, setSbAnonKey] = useState('');
  const [showConfigBox, setShowConfigBox] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible) return;
    setErrorMsg('');
    (async () => {
      const cfg = await loadSupabaseConfig();
      setSbUrl(cfg.url);
      setSbAnonKey(cfg.anonKey);
    })();
  }, [visible]);

  const handleGoogleSignIn = async () => {
    try {
      setLoading(true);
      setErrorMsg('');

      if (sbUrl.trim() && sbAnonKey.trim()) {
        await saveSupabaseConfig({ url: sbUrl, anonKey: sbAnonKey });
      } else {
        setShowConfigBox(true);
        throw new Error(
          'Vui lòng nhập Supabase Project URL & Anon Key (Miễn phí) bên dưới trước khi đăng nhập Google, hoặc bấm "Bỏ qua" để dùng Offline.'
        );
      }

      const profile = await signInWithGoogle();
      let cloudAccounts: GameAccount[] | undefined;
      try {
        const cloudVault = await pullVaultFromGoogleCloud();
        if (cloudVault && cloudVault.accounts.length > 0) {
          cloudAccounts = cloudVault.accounts;
        }
      } catch {
        // Bỏ qua nếu lần đầu chưa có bảng hoặc chưa có bản backup trên Cloud
      }

      await onSignedIn(profile, cloudAccounts);
      onToast(`Xin chào ${profile.email}! Đã bật tự động sao lưu Cloud.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Đăng nhập Google thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onSkipOrClose}
    >
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.trialBadge}>
            <Ionicons name="sparkles-outline" size={14} color="#34D399" />
            <Text style={styles.trialBadgeText}>
              Bản thử nghiệm • Miễn phí 100% mọi tính năng
            </Text>
          </View>

          <View style={styles.heroIcon}>
            <Ionicons name="logo-google" size={36} color="#F8FAFC" />
          </View>

          <Text style={styles.title}>Đăng nhập tài khoản Google</Text>
          <Text style={styles.subtitle}>
            Liên kết Gmail để{' '}
            <Text style={{ color: '#38BDF8', fontWeight: '700' }}>
              tự động sao lưu ngầm
            </Text>{' '}
            toàn bộ kho tài khoản Liên Quân & Free Fire đã mã hóa AES-256 lên Cloud riêng của
            bạn. Cài lại máy hay đổi chứng chỉ ESign cũng không lo mất dữ liệu.
          </Text>

          {errorMsg !== '' && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color="#F87171" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Nút Đăng nhập Google chính */}
          <Pressable
            disabled={loading}
            onPress={handleGoogleSignIn}
            style={({ pressed }) => [
              styles.googleBtn,
              pressed && { opacity: 0.88 },
            ]}
          >
            {loading ? (
              <ActivityIndicator color="#0B1120" />
            ) : (
              <>
                <Ionicons name="logo-google" size={20} color="#0B1120" />
                <Text style={styles.googleBtnText}>Tiếp tục với Google</Text>
              </>
            )}
          </Pressable>

          {/* Cấu hình cổng Supabase miễn phí ngay trong app */}
          <Pressable
            onPress={() => setShowConfigBox((v) => !v)}
            style={styles.configToggle}
          >
            <Ionicons
              name={showConfigBox ? 'chevron-up' : 'server-outline'}
              size={15}
              color="#94A3B8"
            />
            <Text style={styles.configToggleText}>
              {showConfigBox
                ? 'Ẩn cấu hình cổng Supabase Cloud'
                : sbUrl
                  ? 'Đã gắn cổng Supabase Cloud (Bấm để sửa)'
                  : 'Thiết lập cổng Supabase Cloud miễn phí'}
            </Text>
          </Pressable>

          {showConfigBox && (
            <View style={styles.configCard}>
              <Text style={styles.configHelp}>
                Dán thông tin Project miễn phí từ supabase.com (chỉ cần nhập 1 lần duy nhất,
                Redirect URL trong Supabase đặt là:{' '}
                <Text style={{ color: '#38BDF8', fontWeight: '700' }}>
                  khoaccgame://auth/callback
                </Text>
                ):
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Supabase Project URL (https://xxxx.supabase.co)"
                placeholderTextColor="#475569"
                autoCapitalize="none"
                autoCorrect={false}
                value={sbUrl}
                onChangeText={setSbUrl}
              />
              <TextInput
                style={styles.input}
                placeholder="Supabase Anon / Publishable Key"
                placeholderTextColor="#475569"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                value={sbAnonKey}
                onChangeText={setSbAnonKey}
              />
              <Pressable
                onPress={async () => {
                  await saveSupabaseConfig({ url: sbUrl, anonKey: sbAnonKey });
                  onToast('Đã lưu cấu hình Supabase Cloud');
                  setShowConfigBox(false);
                }}
                style={styles.saveCfgBtn}
              >
                <Text style={styles.saveCfgText}>Lưu cấu hình Cloud</Text>
              </Pressable>
            </View>
          )}

          {/* Nút Bỏ qua để dùng Offline trước */}
          <Pressable
            onPress={onSkipOrClose}
            style={({ pressed }) => [
              styles.skipBtn,
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={styles.skipBtnText}>
              {isFirstOnboarding
                ? 'Bỏ qua – Dùng Offline trên máy trước'
                : 'Đóng cửa sổ này'}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  scrollContent: {
    padding: 24,
    paddingTop: 42,
    alignItems: 'center',
  },
  trialBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 24,
  },
  trialBadgeText: {
    color: '#34D399',
    fontSize: 12,
    fontWeight: '700',
  },
  heroIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 23,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 26,
  },
  errorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#F87171',
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  googleBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    paddingVertical: 15,
    borderRadius: 14,
    marginBottom: 14,
  },
  googleBtnText: {
    color: '#0B1120',
    fontSize: 16,
    fontWeight: '800',
  },
  configToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    marginBottom: 8,
  },
  configToggleText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  configCard: {
    width: '100%',
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
    marginBottom: 16,
  },
  configHelp: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13,
    marginBottom: 10,
  },
  saveCfgBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveCfgText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  skipBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    marginTop: 6,
  },
  skipBtnText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '700',
  },
});
