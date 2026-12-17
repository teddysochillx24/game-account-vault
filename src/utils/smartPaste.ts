import type { AccountDraft } from '../types/account';
import { isPhoneWithOptionalDate, parsePhoneAndChangeDate } from './phoneParser';
import { decodeBase32 } from './totp';

const EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

function isLikelyBase32Secret(token: string): boolean {
  const trimmed = token.trim();
  if (/^otpauth:\/\//i.test(trimmed)) return true;
  const cleaned = trimmed.replace(/[\s\-=]+/g, '');
  if (cleaned.length < 16 || cleaned.length > 80) return false;
  if (!/^[A-Z2-7]+$/i.test(cleaned)) return false;
  try {
    decodeBase32(cleaned);
    return true;
  } catch {
    return false;
  }
}

/**
 * Tự động bóc tách đoạn tin nhắn khách gửi sang các trường của tài khoản.
 * Hỗ trợ:
 * - `0935099123 28/12` -> Tách tự động 10 số đầu thành SĐT (`0935099123`) & ngày đổi số (`28/12`)
 * - STT, TK - MK, SĐT + ngày đổi số, Email, Authenticator
 */
export function parseSmartAccountText(raw: string): Partial<AccountDraft> {
  const result: Partial<AccountDraft> = {};
  const text = raw.trim();
  if (!text) return result;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 1 && (lines[0].includes('|') || lines[0].includes('\t'))) {
    const parts = lines[0]
      .split(/[|\t]/)
      .map((p) => p.trim())
      .filter(Boolean);

    const unclassified: string[] = [];
    for (const part of parts) {
      if (!result.email && EMAIL_REGEX.test(part)) {
        result.email = part;
      } else if (!result.phone && isPhoneWithOptionalDate(part)) {
        const parsedPhone = parsePhoneAndChangeDate(part);
        result.phone = parsedPhone.phone;
        if (parsedPhone.phoneChangeDate) {
          result.phoneChangeDate = parsedPhone.phoneChangeDate;
        }
      } else if (!result.authenticatorSecret && isLikelyBase32Secret(part)) {
        result.authenticatorSecret = part.replace(/\s+/g, '');
      } else if (result.stt === undefined && /^#?\d{1,6}$/.test(part)) {
        result.stt = Number(part.replace('#', ''));
      } else {
        unclassified.push(part);
      }
    }

    if (unclassified.length >= 2) {
      result.username = unclassified[0];
      result.password = unclassified[1];
    } else if (unclassified.length === 1 && unclassified[0].includes('-')) {
      const [u, ...rest] = unclassified[0].split('-');
      result.username = u.trim();
      result.password = rest.join('-').trim();
    } else if (unclassified.length === 1) {
      result.username = unclassified[0];
    }

    return result;
  }

  const remainingLines: string[] = [];

  for (const line of lines) {
    const sttOnlyMatch = line.match(/^(?:#|stt\s*[:=#]?\s*)(\d{1,6})$/i);
    if (sttOnlyMatch && result.stt === undefined) {
      result.stt = Number(sttOnlyMatch[1]);
      continue;
    }

    const labelMatch = line.match(
      /^(stt|số thứ tự|mã số|tk|tài khoản|user|username|acc|mk|mật khẩu|pass|password|sđt|sdt|số điện thoại|phone|ngày đổi số|đổi số|hạn đổi số|mail|email|2fa|auth|authenticator|secret|mã 2fa)\s*[:=]\s*(.+)$/i
    );

    if (labelMatch) {
      const key = labelMatch[1].toLowerCase();
      const val = labelMatch[2].trim();

      if (['stt', 'số thứ tự', 'mã số'].includes(key)) {
        const num = Number(val.replace(/[^\d]/g, ''));
        if (Number.isFinite(num) && num > 0) result.stt = num;
      } else if (['tk', 'tài khoản', 'user', 'username', 'acc'].includes(key)) {
        if (!result.password && /\s+-\s+/.test(val)) {
          const [u, ...p] = val.split(/\s+-\s+/);
          result.username = u.trim();
          result.password = p.join(' - ').trim();
        } else {
          result.username = val;
        }
      } else if (['mk', 'mật khẩu', 'pass', 'password'].includes(key)) {
        result.password = val;
      } else if (['sđt', 'sdt', 'số điện thoại', 'phone'].includes(key)) {
        const parsedPhone = parsePhoneAndChangeDate(val);
        result.phone = parsedPhone.phone;
        if (parsedPhone.phoneChangeDate && !result.phoneChangeDate) {
          result.phoneChangeDate = parsedPhone.phoneChangeDate;
        }
      } else if (['ngày đổi số', 'đổi số', 'hạn đổi số'].includes(key)) {
        result.phoneChangeDate = val;
      } else if (['mail', 'email'].includes(key)) {
        result.email = val;
      } else if (['2fa', 'auth', 'authenticator', 'secret', 'mã 2fa'].includes(key)) {
        result.authenticatorSecret = val.replace(/\s+/g, '');
      }
      continue;
    }

    remainingLines.push(line);
  }

  for (const line of remainingLines) {
    if (!result.email && EMAIL_REGEX.test(line)) {
      result.email = line;
      continue;
    }

    if (!result.phone && isPhoneWithOptionalDate(line)) {
      const parsedPhone = parsePhoneAndChangeDate(line);
      result.phone = parsedPhone.phone;
      if (parsedPhone.phoneChangeDate && !result.phoneChangeDate) {
        result.phoneChangeDate = parsedPhone.phoneChangeDate;
      }
      continue;
    }

    if (!result.authenticatorSecret && isLikelyBase32Secret(line)) {
      result.authenticatorSecret = line.replace(/\s+/g, '');
      continue;
    }

    if (!result.username && (line.includes(' - ') || line.includes('|') || line.includes('-'))) {
      const separator = line.includes('|') ? '|' : line.includes(' - ') ? ' - ' : '-';
      const parts = line.split(separator);
      if (parts.length >= 2) {
        result.username = parts[0].trim();
        result.password = parts.slice(1).join(separator).trim();
        continue;
      }
    }

    if (!result.username) {
      result.username = line;
    } else if (!result.password) {
      result.password = line;
    } else if (!result.authenticatorSecret) {
      result.authenticatorSecret = line.replace(/\s+/g, '');
    }
  }

  return result;
}
