import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
import * as ExpoCrypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { EncryptedEnvelope } from '../types/account';

const MASTER_KEY_STORAGE_ID = 'game_vault_master_key_v1';
const WEB_FALLBACK_KEY_ID = '__game_vault_web_key_v1';
const BACKUP_PBKDF2_ITERATIONS = 100_000;
const PIN_PBKDF2_ITERATIONS = 50_000;

export function getSecureRandomBytes(length: number): Uint8Array {
  try {
    return ExpoCrypto.getRandomBytes(length);
  } catch {
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
      const arr = new Uint8Array(length);
      globalThis.crypto.getRandomValues(arr);
      return arr;
    }
    throw new Error('Thiết bị không hỗ trợ bộ sinh số ngẫu nhiên an toàn');
  }
}

export function generateId(): string {
  const bytes = getSecureRandomBytes(12);
  return bytesToHex(bytes);
}

/**
 * Lấy hoặc khởi tạo khóa chủ 256-bit lưu trong iOS Keychain (SecureStore).
 */
export async function getOrCreateMasterKey(): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    let existing = globalThis.localStorage?.getItem(WEB_FALLBACK_KEY_ID);
    if (!existing || existing.length !== 64) {
      existing = bytesToHex(getSecureRandomBytes(32));
      globalThis.localStorage?.setItem(WEB_FALLBACK_KEY_ID, existing);
    }
    return hexToBytes(existing);
  }

  let hexKey = await SecureStore.getItemAsync(MASTER_KEY_STORAGE_ID, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });

  if (!hexKey || hexKey.length !== 64) {
    hexKey = bytesToHex(getSecureRandomBytes(32));
    await SecureStore.setItemAsync(MASTER_KEY_STORAGE_ID, hexKey, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }

  return hexToBytes(hexKey);
}

/**
 * Mã hóa chuỗi JSON bằng khóa chủ 256-bit (AES-256-GCM).
 */
export async function encryptLocalVault(plaintextJson: string): Promise<string> {
  const key = await getOrCreateMasterKey();
  const nonce = getSecureRandomBytes(12);
  const cipher = gcm(key, nonce);
  const ciphertext = cipher.encrypt(utf8ToBytes(plaintextJson));

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    nonce: bytesToHex(nonce),
    ct: bytesToHex(ciphertext),
  };

  return JSON.stringify(envelope);
}

/**
 * Giải mã chuỗi JSON từ bộ nhớ thiết bị bằng khóa chủ trong iOS Keychain.
 */
export async function decryptLocalVault(serializedEnvelope: string): Promise<string> {
  const envelope = JSON.parse(serializedEnvelope) as EncryptedEnvelope;
  if (envelope.v !== 1 || envelope.alg !== 'AES-256-GCM') {
    throw new Error('Định dạng kho dữ liệu không được hỗ trợ');
  }

  const key = await getOrCreateMasterKey();
  const nonce = hexToBytes(envelope.nonce);
  const ciphertext = hexToBytes(envelope.ct);
  const cipher = gcm(key, nonce);
  const plainBytes = cipher.decrypt(ciphertext);
  return bytesToUtf8(plainBytes);
}

/**
 * Mã hóa file Sao lưu (Backup) bằng mật khẩu cá nhân do người dùng đặt (PBKDF2-SHA256 + AES-256-GCM).
 */
export async function encryptBackupWithPassword(
  plaintextJson: string,
  password: string
): Promise<string> {
  const salt = getSecureRandomBytes(16);
  const nonce = getSecureRandomBytes(12);
  const derivedKey = await pbkdf2Async(sha256, password, salt, {
    c: BACKUP_PBKDF2_ITERATIONS,
    dkLen: 32,
  });

  const cipher = gcm(derivedKey, nonce);
  const ciphertext = cipher.encrypt(utf8ToBytes(plaintextJson));

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: BACKUP_PBKDF2_ITERATIONS,
    salt: bytesToHex(salt),
    nonce: bytesToHex(nonce),
    ct: bytesToHex(ciphertext),
    exportedAt: new Date().toISOString(),
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Giải mã file Sao lưu (Backup) bằng mật khẩu cá nhân.
 */
export async function decryptBackupWithPassword(
  serializedEnvelope: string,
  password: string
): Promise<string> {
  const envelope = JSON.parse(serializedEnvelope) as EncryptedEnvelope;
  if (
    envelope.v !== 1 ||
    envelope.alg !== 'AES-256-GCM' ||
    envelope.kdf !== 'PBKDF2-SHA256' ||
    !envelope.salt
  ) {
    throw new Error('File sao lưu không đúng định dạng');
  }

  const salt = hexToBytes(envelope.salt);
  const nonce = hexToBytes(envelope.nonce);
  const ciphertext = hexToBytes(envelope.ct);
  const iterations = envelope.iterations || BACKUP_PBKDF2_ITERATIONS;

  const derivedKey = await pbkdf2Async(sha256, password, salt, {
    c: iterations,
    dkLen: 32,
  });

  try {
    const cipher = gcm(derivedKey, nonce);
    const plainBytes = cipher.decrypt(ciphertext);
    return bytesToUtf8(plainBytes);
  } catch {
    throw new Error('Mật khẩu giải mã file sao lưu không chính xác');
  }
}

/**
 * Băm mã PIN khóa ứng dụng.
 */
export async function hashPin(pin: string, existingSaltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = existingSaltHex ? hexToBytes(existingSaltHex) : getSecureRandomBytes(16);
  const derived = await pbkdf2Async(sha256, pin, salt, {
    c: PIN_PBKDF2_ITERATIONS,
    dkLen: 32,
  });
  return {
    hash: bytesToHex(derived),
    salt: bytesToHex(salt),
  };
}
