import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  GameAccount,
  GoogleUserProfile,
  PhoneNumberRecord,
  VaultPayload,
} from '../types/account';
import { decryptBackupWithPassword, encryptBackupWithPassword } from './cryptoService';

WebBrowser.maybeCompleteAuthSession();

const SUPABASE_CONFIG_KEY = 'game_vault_supabase_config_v1';
const SUPABASE_AUTH_PREFIX = 'gv_sb_auth_';

export interface SupabaseCustomConfig {
  url: string;
  anonKey: string;
}

// Adapter lưu phiên đăng nhập Google an toàn trên thiết bị
const secureAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    const safeKey = (SUPABASE_AUTH_PREFIX + key).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (Platform.OS === 'web') {
      return globalThis.localStorage?.getItem(safeKey) ?? null;
    }
    return SecureStore.getItemAsync(safeKey);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    const safeKey = (SUPABASE_AUTH_PREFIX + key).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(safeKey, value);
      return;
    }
    // SecureStore giới hạn ~2048 byte mỗi mục; chia nhỏ nếu JWT session lớn hơn
    if (value.length <= 1800) {
      await SecureStore.setItemAsync(safeKey, value);
      await SecureStore.deleteItemAsync(`${safeKey}_chunks`);
    } else {
      const chunks = Math.ceil(value.length / 1800);
      await SecureStore.setItemAsync(`${safeKey}_chunks`, String(chunks));
      for (let i = 0; i < chunks; i++) {
        await SecureStore.setItemAsync(`${safeKey}_${i}`, value.slice(i * 1800, (i + 1) * 1800));
      }
    }
  },
  removeItem: async (key: string): Promise<void> => {
    const safeKey = (SUPABASE_AUTH_PREFIX + key).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (Platform.OS === 'web') {
      globalThis.localStorage?.removeItem(safeKey);
      return;
    }
    const chunkStr = await SecureStore.getItemAsync(`${safeKey}_chunks`);
    if (chunkStr) {
      const count = Number(chunkStr);
      for (let i = 0; i < count; i++) {
        await SecureStore.deleteItemAsync(`${safeKey}_${i}`);
      }
      await SecureStore.deleteItemAsync(`${safeKey}_chunks`);
    }
    await SecureStore.deleteItemAsync(safeKey);
  },
};

// Sửa getItem để ghép các chunk nếu phiên đăng nhập dài hơn 1800 byte
const chunkAwareAuthStorage = {
  ...secureAuthStorage,
  getItem: async (key: string): Promise<string | null> => {
    const safeKey = (SUPABASE_AUTH_PREFIX + key).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (Platform.OS === 'web') {
      return globalThis.localStorage?.getItem(safeKey) ?? null;
    }
    const chunkStr = await SecureStore.getItemAsync(`${safeKey}_chunks`);
    if (chunkStr) {
      const count = Number(chunkStr);
      let out = '';
      for (let i = 0; i < count; i++) {
        out += (await SecureStore.getItemAsync(`${safeKey}_${i}`)) || '';
      }
      return out || null;
    }
    return SecureStore.getItemAsync(safeKey);
  },
};

let cachedClient: SupabaseClient | null = null;
let cachedConfigSig = '';

export async function loadSupabaseConfig(): Promise<SupabaseCustomConfig> {
  const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const envKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

  try {
    const raw =
      Platform.OS === 'web'
        ? globalThis.localStorage?.getItem(SUPABASE_CONFIG_KEY) ?? null
        : await SecureStore.getItemAsync(SUPABASE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SupabaseCustomConfig;
      if (parsed.url && parsed.anonKey) {
        return parsed;
      }
    }
  } catch {
    // Bỏ qua lỗi đọc cấu hình tùy chỉnh
  }

  return { url: envUrl, anonKey: envKey };
}

export async function saveSupabaseConfig(config: SupabaseCustomConfig): Promise<void> {
  const clean: SupabaseCustomConfig = {
    url: config.url.trim().replace(/\/+$/, ''),
    anonKey: config.anonKey.trim(),
  };
  const serialized = JSON.stringify(clean);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(SUPABASE_CONFIG_KEY, serialized);
  } else {
    await SecureStore.setItemAsync(SUPABASE_CONFIG_KEY, serialized);
  }
  cachedClient = null;
  cachedConfigSig = '';
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const cfg = await loadSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) {
    return null;
  }

  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedConfigSig === sig) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      storage: chunkAwareAuthStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });
  cachedConfigSig = sig;
  return cachedClient;
}

export async function getCurrentGoogleUser(): Promise<GoogleUserProfile | null> {
  const supabase = await getSupabaseClient();
  if (!supabase) return null;

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;

  return {
    id: user.id,
    email: user.email || 'Tài khoản Google',
    name: user.user_metadata?.full_name || user.user_metadata?.name,
    avatarUrl: user.user_metadata?.avatar_url,
  };
}

/**
 * Đăng nhập Google qua trình duyệt hệ thống an toàn (ASWebAuthenticationSession trên iOS)
 * Hoạt động ổn định ngay cả khi ứng dụng được ký lại qua ESign / Feather / GBox.
 */
export async function signInWithGoogle(): Promise<GoogleUserProfile> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình cổng Supabase Cloud. Vui lòng dán Supabase URL & Anon Key trong mục Thiết lập Cloud.'
    );
  }

  const redirectTo =
    Platform.OS === 'web'
      ? globalThis.location.origin
      : Linking.createURL('auth/callback', { scheme: 'khoaccgame' });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: Platform.OS !== 'web',
    },
  });

  if (error || !data.url) {
    throw new Error(error?.message || 'Không thể khởi tạo phiên đăng nhập Google');
  }

  if (Platform.OS === 'web') {
    globalThis.location.href = data.url;
    throw new Error('Đang chuyển hướng sang Google...');
  }

  const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (res.type !== 'success' || !res.url) {
    throw new Error('Đã hủy đăng nhập Google');
  }

  // Trích xuất access_token & refresh_token hoặc code từ callback URL
  const callbackUrl = res.url;
  const hashPart = callbackUrl.includes('#') ? callbackUrl.split('#')[1] : '';
  const queryPart = callbackUrl.includes('?') ? callbackUrl.split('?')[1].split('#')[0] : '';
  const hashParams = new URLSearchParams(hashPart);
  const queryParams = new URLSearchParams(queryPart);

  const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token');
  const authCode = queryParams.get('code');

  if (accessToken && refreshToken) {
    const { error: sessionErr } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionErr) throw new Error(sessionErr.message);
  } else if (authCode) {
    const { error: codeErr } = await supabase.auth.exchangeCodeForSession(authCode);
    if (codeErr) throw new Error(codeErr.message);
  } else {
    throw new Error('Không nhận được mã xác thực từ Google');
  }

  const profile = await getCurrentGoogleUser();
  if (!profile) {
    throw new Error('Đăng nhập thành công nhưng không đọc được thông tin tài khoản');
  }
  return profile;
}

export async function signOutGoogle(): Promise<void> {
  const supabase = await getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
}

/**
 * Khóa mã hóa đám mây dẫn xuất riêng theo định danh Google UID (AES-256-GCM đầu cuối).
 */
function deriveCloudKeySecret(userId: string): string {
  return `khoaccgame_e2ee_v1_${userId}`;
}

/**
 * Tự động sao lưu ngầm toàn bộ danh sách tài khoản đã mã hóa AES-256 lên Supabase Cloud.
 */
export async function syncVaultToGoogleCloud(
  accounts: GameAccount[],
  appVersion: string = '1.4.0',
  phones?: PhoneNumberRecord[]
): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (!supabase) return false;

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return false;

  const payload: VaultPayload = {
    version: 2,
    accounts,
    phones,
    updatedAt: Date.now(),
  };

  const encryptedPayload = await encryptBackupWithPassword(
    JSON.stringify(payload),
    deriveCloudKeySecret(user.id)
  );

  const { error } = await supabase.from('user_vaults').upsert(
    {
      user_id: user.id,
      email: user.email || null,
      encrypted_payload: encryptedPayload,
      account_count: accounts.length,
      app_version: appVersion,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    console.warn('Cloud auto-backup warning:', error.message);
    return false;
  }
  return true;
}

/**
 * Tải và giải mã bản sao lưu gần nhất từ tài khoản Google Cloud.
 */
export async function pullVaultFromGoogleCloud(): Promise<{
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  updatedAt: string;
} | null> {
  const supabase = await getSupabaseClient();
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return null;

  const { data, error } = await supabase
    .from('user_vaults')
    .select('encrypted_payload, updated_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể tải bản sao lưu Cloud: ${error.message}`);
  }
  if (!data || !data.encrypted_payload) {
    return null;
  }

  const decryptedJson = await decryptBackupWithPassword(
    data.encrypted_payload,
    deriveCloudKeySecret(user.id)
  );
  const parsed = JSON.parse(decryptedJson) as VaultPayload;
  return {
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
    phones: Array.isArray(parsed.phones) ? parsed.phones : [],
    updatedAt: data.updated_at,
  };
}
