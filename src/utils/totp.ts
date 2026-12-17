import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface ParsedOtpInput {
  secret: string;
  digits: number;
  period: number;
  algorithm: 'SHA1' | 'SHA256' | 'SHA512';
  issuer?: string;
  label?: string;
}

export interface TotpResult {
  isValid: boolean;
  code: string;
  formattedCode: string;
  remainingSeconds: number;
  period: number;
  progress: number;
  error?: string;
}

/**
 * Chuẩn hóa chuỗi đầu vào: hỗ trợ cả mã Secret Base32 thô (có khoảng trắng / gạch ngang)
 * lẫn đường dẫn QR `otpauth://totp/...?secret=XXXX`.
 */
export function parseAuthenticatorInput(raw: string): ParsedOtpInput {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { secret: '', digits: 6, period: 30, algorithm: 'SHA1' };
  }

  if (/^otpauth:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const params = url.searchParams;
      const secretParam = (params.get('secret') || '').toUpperCase().replace(/[\s\-=]+/g, '');
      const digitsParam = Number(params.get('digits') || '6');
      const periodParam = Number(params.get('period') || '30');
      const algParam = (params.get('algorithm') || 'SHA1').toUpperCase();
      const algorithm: 'SHA1' | 'SHA256' | 'SHA512' =
        algParam === 'SHA256' ? 'SHA256' : algParam === 'SHA512' ? 'SHA512' : 'SHA1';

      return {
        secret: secretParam,
        digits: Number.isFinite(digitsParam) && digitsParam >= 6 && digitsParam <= 8 ? digitsParam : 6,
        period: Number.isFinite(periodParam) && periodParam > 0 ? periodParam : 30,
        algorithm,
        issuer: params.get('issuer') || undefined,
        label: decodeURIComponent(url.pathname.replace(/^\/\/totp\//i, '').replace(/^\//, '')) || undefined,
      };
    } catch {
      // Fallback sang xử lý chuỗi thô nếu URL không hợp lệ
    }
  }

  const cleaned = trimmed.toUpperCase().replace(/[\s\-=]+/g, '');
  return {
    secret: cleaned,
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  };
}

/**
 * Giải mã chuỗi Base32 (RFC 4648) sang Uint8Array.
 */
export function decodeBase32(base32: string): Uint8Array {
  const cleaned = base32.toUpperCase().replace(/[\s\-=]+/g, '');
  if (!cleaned) {
    throw new Error('Chưa nhập mã Secret Key');
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error(`Ký tự không hợp lệ trong mã 2FA: "${char}"`);
    }
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  if (output.length === 0) {
    throw new Error('Mã Secret Key quá ngắn');
  }

  return new Uint8Array(output);
}

/**
 * Sinh mã TOTP 6 số theo chuẩn RFC 6238 (tương thích 100% Google Authenticator, Garena, Riot, Steam Web, Facebook...).
 */
export function generateTotp(rawSecret: string, nowMs: number = Date.now()): TotpResult {
  const parsed = parseAuthenticatorInput(rawSecret);
  const period = parsed.period || 30;
  const nowSec = Math.floor(nowMs / 1000);
  const remainingSeconds = period - (nowSec % period);
  const progress = remainingSeconds / period;

  if (!parsed.secret) {
    return {
      isValid: false,
      code: '',
      formattedCode: '--- ---',
      remainingSeconds,
      period,
      progress,
    };
  }

  try {
    const keyBytes = decodeBase32(parsed.secret);
    const counter = Math.floor(nowSec / period);

    // Chuyển counter sang 8-byte Big-Endian
    const counterBytes = new Uint8Array(8);
    let temp = counter;
    for (let i = 7; i >= 0; i--) {
      counterBytes[i] = temp & 0xff;
      temp = Math.floor(temp / 256);
    }

    const hashFn =
      parsed.algorithm === 'SHA256'
        ? sha256
        : parsed.algorithm === 'SHA512'
          ? sha512
          : sha1;

    const digest = hmac(hashFn, keyBytes, counterBytes);
    const offset = digest[digest.length - 1] & 0x0f;
    const binary =
      ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff);

    const mod = Math.pow(10, parsed.digits);
    const otp = (binary % mod).toString().padStart(parsed.digits, '0');
    const mid = Math.ceil(otp.length / 2);
    const formattedCode = `${otp.slice(0, mid)} ${otp.slice(mid)}`;

    return {
      isValid: true,
      code: otp,
      formattedCode,
      remainingSeconds,
      period,
      progress,
    };
  } catch (err) {
    return {
      isValid: false,
      code: '',
      formattedCode: 'Mã lỗi',
      remainingSeconds,
      period,
      progress,
      error: err instanceof Error ? err.message : 'Secret Key không hợp lệ',
    };
  }
}
