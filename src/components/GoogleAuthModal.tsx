import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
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
  connectWithSyncKey,
  generateSyncKey,
  getStoredSyncKey,
  loadSupabaseConfig,
  pullVaultFromCloud,
  saveSupabaseConfig,
  signInWithEmailPassword,
  signUpWithEmailPassword,
} from '../services/supabaseService';
import { CloudUserProfile, GameAccount, PhoneNumberRecord } from '../types/account';

type SyncTab = 'sync_key' | 'email';

interface GoogleAuthModalProps {
  visible: boolean;
  isFirstOnboarding: boolean;
  onSkipOrClose: () => void;
  onSignedIn: (
    user: CloudUserProfile,
    cloudAccounts?: GameAccount[],
    cloudPhones?: PhoneNumberRecord[]
  ) => Promise<void>;
  onToast: (msg: string) => void;
}

export const GoogleAuthModal: React.FC<GoogleAuthModalProps> = ({
  visible,
  isFirstOnboarding,
  onSkipOrClose,
  onSignedIn,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<SyncTab>('sync_key');
  const [syncKeyInput, setSyncKeyInput] = useState('');

  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [sbUrl, setSbUrl] = useState('');
  const [sbAnonKey, setSbAnonKey] = useState('');
  const [showConfigBox, setShowConfigBox] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible) return;
    setErrorMsg('');
    (async () => {
      const [cfg, existingKey] = await Promise.all([
        loadSupabaseConfig(),
        getStoredSyncKey(),
      ]);
      setSbUrl(cfg.url);
      setSbAnonKey(cfg.anonKey);
      if (existingKey) {
        setSyncKeyInput(existingKey);
      }
      if (!cfg.url || !cfg.anonKey) {
        setShowConfigBox(true);
      }
    })();
  }, [visible]);

  const ensureSupabaseSaved = async () => {
    if (sbUrl.trim() && sbAnonKey.trim()) {
      await saveSupabaseConfig({ url: sbUrl, anonKey: sbAnonKey });
      return;
    }
    setShowConfigBox(true);
    throw new Error(
      'Vui lòng nhập Supabase Project URL & Anon Key (Miễn phí) bên dưới trước khi đồng bộ, hoặc bấm "Bỏ qua" để dùng Offline.'
    );
  };

  const finalizeConnected = async (profile: CloudUserProfile) => {
    let cloudAccounts: GameAccount[] | undefined;
    let cloudPhones: PhoneNumberRecord[] | undefined;
    try {
      const cloudVault = await pullVaultFromCloud();
      if (cloudVault) {
        if (cloudVault.accounts.length > 0) cloudAccounts = cloudVault.accounts;
        if (cloudVault.phones.length > 0) cloudPhones = cloudVault.phones;
      }
    } catch {
      // Lần đầu chưa có bản backup trên Cloud
    }

    await onSignedIn(profile, cloudAccounts, cloudPhones);
    onToast(`Đã bật đồng bộ Cloud (${profile.label})!`);
  };

  const handleConnectSyncKey = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      await ensureSupabaseSaved();
      const profile = await connectWithSyncKey(syncKeyInput);
      await finalizeConnected(profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kết nối Mã Đồng Bộ thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      await ensureSupabaseSaved();
      const profile =
        emailMode === 'login'
          ? await signInWithEmailPassword(emailInput, passwordInput)
          : await signUpWithEmailPassword(emailInput, passwordInput);
      await finalizeConnected(profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Đăng nhập Email thất bại');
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
            <Ionicons name="sync-circle-outline" size={15} color="#34D399" />
            <Text style={styles.trialBadgeText}>
              Đồng bộ 2 thiết bị • Không cần Google • Mã hóa AES-256
            </Text>
          </View>

          <View style={styles.heroIcon}>
            <Ionicons
              name={activeTab === 'sync_key' ? 'key-outline' : 'mail-outline'}
              size={34}
              color="#38BDF8"
            />
          </View>

          <Text style={styles.title}>Đồng bộ đa thiết bị</Text>
          <Text style={styles.subtitle}>
            Đồng bộ tự động cả{' '}
            <Text style={{ color: '#38BDF8', fontWeight: '700' }}>
              Kho Acc Liên Quân & Danh sách SIM
            </Text>{' '}
            giữa 2 máy mà không cần đăng nhập Google. Chọn dùng{' '}
            <Text style={{ color: '#F59E0B', fontWeight: '700' }}>Mã Đồng Bộ nhanh</Text> hoặc{' '}
            <Text style={{ color: '#34D399', fontWeight: '700' }}>Email & Mật khẩu</Text>.
          </Text>

          {/* 2 Tab phương thức đồng bộ */}
          <View style={styles.tabWrap}>
            <Pressable
              onPress={() => {
                setActiveTab('sync_key');
                setErrorMsg('');
              }}
              style={[styles.tabBtn, activeTab === 'sync_key' && styles.tabBtnActive]}
            >
              <Ionicons
                name="key-outline"
                size={15}
                color={activeTab === 'sync_key' ? '#38BDF8' : '#64748B'}
              />
              <Text
                style={[styles.tabText, activeTab === 'sync_key' && styles.tabTextActive]}
              >
                Mã Đồng Bộ (Nhanh)
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setActiveTab('email');
                setErrorMsg('');
              }}
              style={[styles.tabBtn, activeTab === 'email' && styles.tabBtnActive]}
            >
              <Ionicons
                name="mail-outline"
                size={15}
                color={activeTab === 'email' ? '#34D399' : '#64748B'}
              />
              <Text
                style={[styles.tabText, activeTab === 'email' && styles.tabTextActive]}
              >
                Email & Mật khẩu
              </Text>
            </Pressable>
          </View>

          {errorMsg !== '' && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color="#F87171" />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {activeTab === 'sync_key' ? (
            <View style={styles.methodCard}>
              <Text style={styles.methodDesc}>
                Không cần tạo tài khoản! Bấm <Text style={{ color: '#38BDF8', fontWeight: '700' }}>Tạo mã mới</Text> trên máy 1, rồi dán chính mã này vào máy 2 là cả 2 máy tự động đồng bộ mã hóa đầu cuối.
              </Text>

              <TextInput
                style={[styles.input, styles.syncKeyInput]}
                placeholder="VD: KAG-ABCD-EFGH-JKLM-NPQR"
                placeholderTextColor="#475569"
                autoCapitalize="characters"
                autoCorrect={false}
                value={syncKeyInput}
                onChangeText={setSyncKeyInput}
              />

              <View style={styles.keyToolsRow}>
                <Pressable
                  onPress={() => {
                    const fresh = generateSyncKey();
                    setSyncKeyInput(fresh);
                    setErrorMsg('');
                    onToast('Đã tạo Mã Đồng Bộ mới — hãy copy lưu lại cho máy thứ 2');
                  }}
                  style={styles.keyToolBtn}
                >
                  <Ionicons name="sparkles-outline" size={15} color="#38BDF8" />
                  <Text style={styles.keyToolText}>Tạo mã mới</Text>
                </Pressable>

                <Pressable
                  onPress={async () => {
                    if (!syncKeyInput.trim()) {
                      const clip = await Clipboard.getStringAsync();
                      if (clip.trim()) {
                        setSyncKeyInput(clip.trim().toUpperCase());
                        onToast('Đã dán Mã Đồng Bộ từ Clipboard');
                      } else {
                        onToast('Clipboard đang trống');
                      }
                      return;
                    }
                    await Clipboard.setStringAsync(syncKeyInput.trim());
                    onToast('Đã copy Mã Đồng Bộ để dán sang máy 2');
                  }}
                  style={styles.keyToolBtn}
                >
                  <Ionicons
                    name={syncKeyInput.trim() ? 'copy-outline' : 'clipboard-outline'}
                    size={15}
                    color="#34D399"
                  />
                  <Text style={[styles.keyToolText, { color: '#34D399' }]}>
                    {syncKeyInput.trim() ? 'Copy mã này' : 'Dán từ Clipboard'}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                disabled={loading}
                onPress={handleConnectSyncKey}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && { opacity: 0.88 },
                ]}
              >
                {loading ? (
                  <ActivityIndicator color="#0B1120" />
                ) : (
                  <>
                    <Ionicons name="cloud-done-outline" size={19} color="#0B1120" />
                    <Text style={styles.primaryBtnText}>Kết nối & Đồng bộ bằng Mã này</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.methodCard}>
              <View style={styles.subToggleRow}>
                <Pressable
                  onPress={() => setEmailMode('login')}
                  style={[styles.subPill, emailMode === 'login' && styles.subPillActive]}
                >
                  <Text
                    style={[
                      styles.subPillText,
                      emailMode === 'login' && { color: '#F8FAFC' },
                    ]}
                  >
                    Đăng nhập
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setEmailMode('register')}
                  style={[styles.subPill, emailMode === 'register' && styles.subPillActive]}
                >
                  <Text
                    style={[
                      styles.subPillText,
                      emailMode === 'register' && { color: '#F8FAFC' },
                    ]}
                  >
                    Tạo tài khoản mới
                  </Text>
                </Pressable>
              </View>

              <TextInput
                style={styles.input}
                placeholder="Email của bạn (VD: ten@gmail.com)"
                placeholderTextColor="#475569"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                value={emailInput}
                onChangeText={setEmailInput}
              />

              <View style={styles.passRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                  placeholderTextColor="#475569"
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry={!showPass}
                  value={passwordInput}
                  onChangeText={setPasswordInput}
                />
                <Pressable onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn}>
                  <Ionicons
                    name={showPass ? 'eye-off-outline' : 'eye-outline'}
                    size={19}
                    color="#94A3B8"
                  />
                </Pressable>
              </View>

              <Pressable
                disabled={loading}
                onPress={handleEmailAuth}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: '#10B981', marginTop: 12 },
                  pressed && { opacity: 0.88 },
                ]}
              >
                {loading ? (
                  <ActivityIndicator color="#0B1120" />
                ) : (
                  <>
                    <Ionicons name="log-in-outline" size={19} color="#0B1120" />
                    <Text style={styles.primaryBtnText}>
                      {emailMode === 'login'
                        ? 'Đăng nhập & Đồng bộ'
                        : 'Đăng ký & Bật đồng bộ'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          )}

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
                Dán thông tin Project miễn phí từ supabase.com (chỉ cần nhập 1 lần trên mỗi máy,
                nhớ chạy file <Text style={{ color: '#38BDF8', fontWeight: '700' }}>supabase-setup.sql</Text> trong SQL Editor):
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
    padding: 22,
    paddingTop: 34,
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
    marginBottom: 18,
  },
  trialBadgeText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '700',
  },
  heroIcon: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#131C31',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  tabWrap: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: '#131C31',
    borderRadius: 13,
    padding: 4,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 14,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: '#1E293B',
  },
  tabText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  methodCard: {
    width: '100%',
    backgroundColor: '#131C31',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    marginBottom: 12,
  },
  methodDesc: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  syncKeyInput: {
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
    fontSize: 14,
  },
  keyToolsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  keyToolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 9,
  },
  keyToolText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  subToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  subPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
  },
  subPillActive: {
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
  },
  subPillText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 14,
    borderRadius: 13,
  },
  primaryBtnText: {
    color: '#0B1120',
    fontSize: 14,
    fontWeight: '800',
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
    marginBottom: 12,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    flex: 1,
    lineHeight: 18,
  },
  configToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    marginBottom: 6,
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
    marginBottom: 14,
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
