import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  CloudUserProfile,
  GameAccount,
  PhoneNumberRecord,
  VaultPayload,
} from '../types/account';
import {
  decryptBackupWithPassword,
  encryptBackupWithPassword,
  getSecureRandomBytes,
} from './cryptoService';

WebBrowser.maybeCompleteAuthSession();

const SUPABASE_CONFIG_KEY = 'game_vault_supabase_config_v1';
const SUPABASE_AUTH_PREFIX = 'gv_sb_auth_';
const SYNC_KEY_STORAGE_ID = 'game_vault_sync_key_v1';
const SYNC_KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface SupabaseCustomConfig {
  url: string;
  anonKey: string;
}

const chunkAwareAuthStorage = {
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
  setItem: async (key: string, value: string): Promise<void> => {
    const safeKey = (SUPABASE_AUTH_PREFIX + key).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(safeKey, value);
      return;
    }
    if (value.length <= 1800) {
      await SecureStore.setItemAsync(safeKey, value);
      await SecureStore.deleteItemAsync(`${safeKey}_chunks`);
    } else {
      const chunks = Math.ceil(value.length / 1800);
      await SecureStore.setItemAsync(`${safeKey}_chunks`, String(chunks));
      for (let i = 0; i < chunks; i++) {
        await SecureStore.setItemAsync(
          `${safeKey}_${i}`,
          value.slice(i * 1800, (i + 1) * 1800)
        );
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

/**
 * Sinh Mã Đồng Bộ (Sync Key) ngẫu nhiên an toàn (16 ký tự nhóm 4: KAG-XXXX-XXXX-XXXX-XXXX).
 */
export function generateSyncKey(): string {
  const bytes = getSecureRandomBytes(16);
  let chars = '';
  for (let i = 0; i < 16; i++) {
    chars += SYNC_KEY_ALPHABET[bytes[i] % SYNC_KEY_ALPHABET.length];
  }
  return `KAG-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

export function normalizeSyncKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function maskSyncKey(key: string): string {
  const clean = normalizeSyncKey(key);
  if (clean.length <= 10) return clean;
  return `${clean.slice(0, 8)}••••${clean.slice(-4)}`;
}

function deriveSyncRoomHash(syncKey: string): string {
  const clean = normalizeSyncKey(syncKey);
  return bytesToHex(sha256(utf8ToBytes(`khoaccgame_sync_room_v1:${clean}`)));
}

export async function getStoredSyncKey(): Promise<string | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? globalThis.localStorage?.getItem(SYNC_KEY_STORAGE_ID) ?? null
        : await SecureStore.getItemAsync(SYNC_KEY_STORAGE_ID);
    return raw ? normalizeSyncKey(raw) : null;
  } catch {
    return null;
  }
}

async function saveStoredSyncKey(syncKey: string): Promise<void> {
  const clean = normalizeSyncKey(syncKey);
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(SYNC_KEY_STORAGE_ID, clean);
  } else {
    await SecureStore.setItemAsync(SYNC_KEY_STORAGE_ID, clean, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
}

async function clearStoredSyncKey(): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(SYNC_KEY_STORAGE_ID);
  } else {
    await SecureStore.deleteItemAsync(SYNC_KEY_STORAGE_ID);
  }
}

function buildSyncKeyProfile(syncKey: string): CloudUserProfile {
  const masked = maskSyncKey(syncKey);
  return {
    id: `sync_${deriveSyncRoomHash(syncKey).slice(0, 16)}`,
    provider: 'sync_key',
    label: `Mã đồng bộ: ${masked}`,
    syncKeyPreview: masked,
  };
}

/**
 * Kết nối đồng bộ 2 thiết bị bằng Mã Đồng Bộ (Sync Key) — không cần đăng nhập Google hay Email.
 */
export async function connectWithSyncKey(rawKey: string): Promise<CloudUserProfile> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình cổng Supabase Cloud. Vui lòng dán Supabase Project URL & Anon Key bên dưới.'
    );
  }

  const clean = normalizeSyncKey(rawKey);
  if (clean.length < 10) {
    throw new Error('Mã đồng bộ phải có ít nhất 10 ký tự (VD: KAG-XXXX-XXXX-XXXX-XXXX)');
  }

  // Kiểm tra nhanh bảng sync_rooms có truy cập được không
  const roomHash = deriveSyncRoomHash(clean);
  const { error } = await supabase
    .from('sync_rooms')
    .select('room_hash')
    .eq('room_hash', roomHash)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Không kết nối được bảng sync_rooms trên Supabase (${error.message}). Hãy chạy lại file supabase-setup.sql trong SQL Editor.`
    );
  }

  await saveStoredSyncKey(clean);
  return buildSyncKeyProfile(clean);
}

/**
 * Đăng nhập bằng Email & Mật khẩu (không cần Google).
 */
export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<CloudUserProfile> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình cổng Supabase Cloud. Vui lòng dán Supabase Project URL & Anon Key bên dưới.'
    );
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Vui lòng nhập địa chỉ Email hợp lệ');
  }
  if (password.length < 6) {
    throw new Error('Mật khẩu cần ít nhất 6 ký tự');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data.user) {
    throw new Error(error?.message || 'Email hoặc mật khẩu không chính xác');
  }

  await clearStoredSyncKey();
  return {
    id: data.user.id,
    provider: 'email',
    label: data.user.email || cleanEmail,
    email: data.user.email || cleanEmail,
    name: data.user.user_metadata?.full_name || data.user.user_metadata?.name,
  };
}

/**
 * Đăng ký tài khoản đồng bộ mới bằng Email & Mật khẩu (không cần Google).
 */
export async function signUpWithEmailPassword(
  email: string,
  password: string
): Promise<CloudUserProfile> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình cổng Supabase Cloud. Vui lòng dán Supabase Project URL & Anon Key bên dưới.'
    );
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Vui lòng nhập địa chỉ Email hợp lệ');
  }
  if (password.length < 6) {
    throw new Error('Mật khẩu cần ít nhất 6 ký tự');
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
  });

  if (error) {
    throw new Error(error.message);
  }
  if (!data.session || !data.user) {
    throw new Error(
      'Đã tạo tài khoản! Hãy mở hộp thư Email để xác nhận (hoặc tắt Confirm Email trong Supabase Auth) rồi bấm Đăng nhập.'
    );
  }

  await clearStoredSyncKey();
  return {
    id: data.user.id,
    provider: 'email',
    label: data.user.email || cleanEmail,
    email: data.user.email || cleanEmail,
  };
}

/**
 * Lấy thông tin phiên đồng bộ hiện tại (ưu tiên Mã Đồng Bộ Sync Key -> phiên Email/Google).
 */
export async function getCurrentCloudUser(): Promise<CloudUserProfile | null> {
  const supabase = await getSupabaseClient();
  if (!supabase) return null;

  const syncKey = await getStoredSyncKey();
  if (syncKey) {
    return buildSyncKeyProfile(syncKey);
  }

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;

  const isGoogle = user.app_metadata?.provider === 'google';
  return {
    id: user.id,
    provider: isGoogle ? 'google' : 'email',
    label: user.email || 'Tài khoản Cloud',
    email: user.email || undefined,
    name: user.user_metadata?.full_name || user.user_metadata?.name,
    avatarUrl: user.user_metadata?.avatar_url,
  };
}

/** Alias tương thích ngược */
export const getCurrentGoogleUser = getCurrentCloudUser;

/**
 * Đăng nhập Google OAuth (tùy chọn phụ, giữ tương thích cho ai đã dùng trước đó).
 */
export async function signInWithGoogle(): Promise<CloudUserProfile> {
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

  await clearStoredSyncKey();
  const profile = await getCurrentCloudUser();
  if (!profile) {
    throw new Error('Đăng nhập thành công nhưng không đọc được thông tin tài khoản');
  }
  return profile;
}

export async function signOutCloud(): Promise<void> {
  await clearStoredSyncKey();
  const supabase = await getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
}

export const signOutGoogle = signOutCloud;

function deriveCloudKeySecret(userId: string): string {
  return `khoaccgame_e2ee_v1_${userId}`;
}

/**
 * Tự động sao lưu ngầm toàn bộ danh sách tài khoản + SĐT đã mã hóa AES-256 lên Supabase Cloud.
 * Hoạt động với cả Mã Đồng Bộ (Sync Key) và tài khoản Email/Mật khẩu.
 */
export async function syncVaultToCloud(
  accounts: GameAccount[],
  appVersion: string = '1.6.0',
  phones?: PhoneNumberRecord[]
): Promise<boolean> {
  const supabase = await getSupabaseClient();
  if (!supabase) return false;

  const payload: VaultPayload = {
    version: 2,
    accounts,
    phones: phones || [],
    updatedAt: Date.now(),
  };

  const syncKey = await getStoredSyncKey();
  if (syncKey) {
    const roomHash = deriveSyncRoomHash(syncKey);
    const encryptedPayload = await encryptBackupWithPassword(
      JSON.stringify(payload),
      syncKey
    );
    const { error } = await supabase.from('sync_rooms').upsert(
      {
        room_hash: roomHash,
        encrypted_payload: encryptedPayload,
        account_count: accounts.length,
        phone_count: phones?.length || 0,
        app_version: appVersion,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'room_hash' }
    );
    if (error) {
      console.warn('Sync room auto-backup warning:', error.message);
      return false;
    }
    return true;
  }

  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return false;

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

export const syncVaultToGoogleCloud = syncVaultToCloud;

/**
 * Tải và giải mã bản sao lưu gần nhất (gồm cả Tài khoản + SĐT) từ Cloud.
 */
export async function pullVaultFromCloud(): Promise<{
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  updatedAt: string;
} | null> {
  const supabase = await getSupabaseClient();
  if (!supabase) return null;

  const syncKey = await getStoredSyncKey();
  if (syncKey) {
    const roomHash = deriveSyncRoomHash(syncKey);
    const { data, error } = await supabase
      .from('sync_rooms')
      .select('encrypted_payload, updated_at')
      .eq('room_hash', roomHash)
      .maybeSingle();

    if (error) {
      throw new Error(`Không thể tải bản đồng bộ Sync Key: ${error.message}`);
    }
    if (!data || !data.encrypted_payload) {
      return null;
    }

    const decryptedJson = await decryptBackupWithPassword(
      data.encrypted_payload,
      syncKey
    );
    const parsed = JSON.parse(decryptedJson) as VaultPayload;
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      phones: Array.isArray(parsed.phones) ? parsed.phones : [],
      updatedAt: data.updated_at,
    };
  }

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

export const pullVaultFromGoogleCloud = pullVaultFromCloud;
