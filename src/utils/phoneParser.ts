export interface ParsedPhoneResult {
  phone: string;
  phoneChangeDate: string;
  phoneHolder?: string;
}

export interface PhoneChangeStatus {
  dateLabel: string;
  diffDays: number;
  statusText: string;
  tone: 'waiting' | 'today' | 'ready';
}

/**
 * Tách chuỗi SĐT + Ngày đổi số (VD: "0935099123 28/12", "0935099123 28-12", "093509912328/12")
 * Quy tắc: 10 số đầu là Số điện thoại, phần còn lại (DD/MM) là ngày tháng đến hạn đổi số.
 */
export function parsePhoneAndChangeDate(raw: string): ParsedPhoneResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { phone: '', phoneChangeDate: '' };
  }

  // Trường hợp 1: Có ngày tháng (DD/MM hoặc DD-MM, tùy chọn /YYYY) theo sau SĐT
  const datePattern = /(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*\d{2,4})?\s*$/;
  const dateMatch = trimmed.match(datePattern);

  if (dateMatch && dateMatch.index !== undefined) {
    const day = parseInt(dateMatch[1], 10);
    const month = parseInt(dateMatch[2], 10);
    const beforeDate = trimmed.slice(0, dateMatch.index).trim();
    const digitsBefore = beforeDate.replace(/[^\d+]/g, '');
    const normalizedDigits = digitsBefore.startsWith('+84')
      ? '0' + digitsBefore.slice(3)
      : digitsBefore.startsWith('84') && digitsBefore.length >= 11
        ? '0' + digitsBefore.slice(2)
        : digitsBefore;

    if (
      day >= 1 &&
      day <= 31 &&
      month >= 1 &&
      month <= 12 &&
      /^0\d{9}$/.test(normalizedDigits)
    ) {
      const dd = String(day).padStart(2, '0');
      const mm = String(month).padStart(2, '0');
      return {
        phone: normalizedDigits,
        phoneChangeDate: `${dd}/${mm}`,
      };
    }
  }

  // Trường hợp 2: Chuỗi thuần số hoặc có dấu cách/chấm nhưng 10 số đầu là SĐT, phần sau là ngày tháng viết rời (VD: "0935099123 28 12")
  const twoNumMatch = trimmed.match(/^(?:\+?84|0)[\d\s.-]{8,14}?\s+(\d{1,2})\s+(\d{1,2})$/);
  if (twoNumMatch) {
    const idx = trimmed.lastIndexOf(twoNumMatch[1]);
    const phonePart = trimmed.slice(0, idx).replace(/[^\d]/g, '');
    const normalizedPhone =
      phonePart.startsWith('84') && phonePart.length >= 11
        ? '0' + phonePart.slice(2, 11)
        : phonePart.slice(0, 10);
    const day = parseInt(twoNumMatch[1], 10);
    const month = parseInt(twoNumMatch[2], 10);
    if (/^0\d{9}$/.test(normalizedPhone) && day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return {
        phone: normalizedPhone,
        phoneChangeDate: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
      };
    }
  }

  // Trường hợp 3: Chỉ có 10 số SĐT bình thường (hoặc ghi chú text như "Trắng thông tin")
  const onlyDigits = trimmed.replace(/[\s.()-]/g, '');
  if (/^(?:\+?84|0)\d{8,10}$/.test(onlyDigits)) {
    const normalized = onlyDigits.startsWith('+84')
      ? '0' + onlyDigits.slice(3)
      : onlyDigits.startsWith('84') && onlyDigits.length === 11
        ? '0' + onlyDigits.slice(2)
        : onlyDigits;
    return { phone: normalized, phoneChangeDate: '' };
  }

  return { phone: trimmed, phoneChangeDate: '' };
}

/**
 * Chuẩn hóa chuỗi ngày tháng đổi số nhập trực tiếp (VD: "28/12", "28-12", "5/1").
 */
export function normalizeChangeDate(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*\d{2,4})?$/);
  if (!m) return raw.trim();
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  if (day < 1 || day > 31 || month < 1 || month > 12) {
    return raw.trim();
  }
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/**
 * Kiểm tra chuỗi có dạng "10 số SĐT + ngày/tháng" để nhận diện khi Smart Paste.
 */
export function isPhoneWithOptionalDate(raw: string): boolean {
  const parsed = parsePhoneAndChangeDate(raw);
  return /^0\d{9}$/.test(parsed.phone);
}

/**
 * Tính số ngày còn lại hoặc đã tới hạn đổi số (tự xử lý vắt qua năm mới 12 -> 01).
 */
export function getPhoneChangeStatus(
  phoneChangeDate?: string,
  nowMs: number = Date.now()
): PhoneChangeStatus | null {
  if (!phoneChangeDate || !phoneChangeDate.trim()) return null;
  const m = phoneChangeDate.trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) {
    return {
      dateLabel: phoneChangeDate.trim(),
      diffDays: 9999,
      statusText: `Đổi số: ${phoneChangeDate.trim()}`,
      tone: 'waiting',
    };
  }

  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);

  const now = new Date(nowMs);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  // Chọn năm gần nhất (năm trước / năm nay / năm sau) để xử lý chính xác giao thừa tháng 12 -> tháng 1
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  let bestDiff = Infinity;
  for (const y of years) {
    const candidateUtc = Date.UTC(y, month - 1, day);
    const diff = Math.round((candidateUtc - todayUtc) / 86_400_000);
    if (Math.abs(diff) < Math.abs(bestDiff)) {
      bestDiff = diff;
    }
  }

  const dateLabel = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;

  if (bestDiff === 0) {
    return {
      dateLabel,
      diffDays: 0,
      statusText: `Đổi số ${dateLabel} • Hôm nay!`,
      tone: 'today',
    };
  }

  if (bestDiff < 0) {
    return {
      dateLabel,
      diffDays: bestDiff,
      statusText: `Đổi số ${dateLabel} • Đã tới hạn`,
      tone: 'ready',
    };
  }

  return {
    dateLabel,
    diffDays: bestDiff,
    statusText: `Đổi số ${dateLabel} • Còn ${bestDiff} ngày`,
    tone: 'waiting',
  };
}

/**
 * Chuẩn hóa số điện thoại Việt Nam về 10 chữ số dạng 0xxxxxxxxx.
 */
export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+84') && digits.length >= 12) {
    return '0' + digits.slice(3, 12);
  }
  if (digits.startsWith('84') && digits.length === 11) {
    return '0' + digits.slice(2);
  }
  // Xử lý trường hợp Excel làm mất số 0 ở đầu (còn 9 số)
  if (/^[35789]\d{8}$/.test(digits)) {
    return '0' + digits;
  }
  if (/^0\d{9}$/.test(digits)) {
    return digits;
  }
  return raw.trim();
}

const CARRIER_PREFIXES: { carrier: string; prefixes: string[] }[] = [
  {
    carrier: 'Viettel',
    prefixes: ['086', '096', '097', '098', '032', '033', '034', '035', '036', '037', '038', '039'],
  },
  {
    carrier: 'Vina',
    prefixes: ['088', '091', '094', '081', '082', '083', '084', '085'],
  },
  {
    carrier: 'Mobi',
    prefixes: ['089', '090', '093', '070', '076', '077', '078', '079'],
  },
  {
    carrier: 'Vietnammobile',
    prefixes: ['092', '056', '058'],
  },
  {
    carrier: 'Itel',
    prefixes: ['087'],
  },
  {
    carrier: 'Wintel',
    prefixes: ['055'],
  },
  {
    carrier: 'Gmobile',
    prefixes: ['099', '059'],
  },
];

/**
 * Tự động nhận diện nhà mạng di động Việt Nam từ đầu số SĐT.
 */
export function detectVietnameseCarrier(phone: string): string {
  const norm = normalizePhoneDigits(phone);
  if (norm.length < 3) return '';
  const p3 = norm.slice(0, 3);
  for (const item of CARRIER_PREFIXES) {
    if (item.prefixes.includes(p3)) {
      return item.carrier;
    }
  }
  return '';
}

/**
 * Phân tích chuỗi ngày hết hạn SIM (VD: "28/12/2026" hoặc "28/12") về mốc UTC 00:00 và chuỗi chuẩn hóa.
 */
export function parseSimExpiryDateUtc(
  expiryDate?: string,
  nowMs: number = Date.now()
): { targetUtc: number; formatted: string } | null {
  if (!expiryDate || !expiryDate.trim()) return null;
  const trimmed = expiryDate.trim();
  const fullMatch = trimmed.match(/^(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{2,4})$/);
  const shortMatch = trimmed.match(/^(\d{1,2})\s*[/-]\s*(\d{1,2})$/);

  if (fullMatch) {
    const d = parseInt(fullMatch[1], 10);
    const m = parseInt(fullMatch[2], 10);
    let y = parseInt(fullMatch[3], 10);
    if (y < 100) y += 2000;
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    return {
      targetUtc: Date.UTC(y, m - 1, d),
      formatted: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
    };
  }

  if (shortMatch) {
    const d = parseInt(shortMatch[1], 10);
    const m = parseInt(shortMatch[2], 10);
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    const now = new Date(nowMs);
    let targetUtc = Date.UTC(now.getFullYear(), m - 1, d);
    if (targetUtc < nowMs - 60 * 86_400_000) {
      targetUtc = Date.UTC(now.getFullYear() + 1, m - 1, d);
    }
    const targetDate = new Date(targetUtc);
    return {
      targetUtc,
      formatted: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${targetDate.getUTCFullYear()}`,
    };
  }

  return null;
}

/**
 * Gia hạn ngày hết hạn SIM thêm N ngày (mặc định +30 ngày khi đã nạp tiền).
 * - Nếu SIM còn hạn: cộng thêm 30 ngày vào ngày hết hạn hiện tại.
 * - Nếu SIM đã quá hạn hoặc chưa có ngày: cộng thêm 30 ngày tính từ hôm nay.
 */
export function addDaysToSimExpiryDate(
  expiryDate?: string,
  daysToAdd: number = 30,
  nowMs: number = Date.now()
): string {
  const now = new Date(nowMs);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const parsed = parseSimExpiryDateUtc(expiryDate, nowMs);
  const baseUtc = parsed && parsed.targetUtc > todayUtc ? parsed.targetUtc : todayUtc;
  const nextDate = new Date(baseUtc + daysToAdd * 86_400_000);
  const dd = String(nextDate.getUTCDate()).padStart(2, '0');
  const mm = String(nextDate.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = nextDate.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Tính trạng thái ngày hết hạn SIM (VD: "28/12/2026" hoặc "28/12").
 * Đánh dấu `isUrgent3Days = true` khi còn <= 3 ngày hoặc đã hết hạn để bật cảnh báo & thông báo.
 */
export function getSimExpiryStatus(
  expiryDate?: string,
  nowMs: number = Date.now()
): {
  text: string;
  tone: 'ok' | 'soon' | 'urgent' | 'expired';
  diffDays?: number;
  targetUtc?: number;
  isUrgent3Days?: boolean;
} | null {
  if (!expiryDate || !expiryDate.trim()) return null;
  const trimmed = expiryDate.trim();
  const parsed = parseSimExpiryDateUtc(trimmed, nowMs);

  if (!parsed) {
    return { text: `HSD: ${trimmed}`, tone: 'ok', isUrgent3Days: false };
  }

  const { targetUtc, formatted } = parsed;
  const now = new Date(nowMs);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);

  if (diffDays < 0) {
    return {
      text: `Quá hạn ${Math.abs(diffDays)} ngày (${formatted})`,
      tone: 'expired',
      diffDays,
      targetUtc,
      isUrgent3Days: true,
    };
  }
  if (diffDays <= 3) {
    return {
      text:
        diffDays === 0
          ? `Hết hạn HÔM NAY (${formatted})`
          : `Còn ${diffDays} ngày (${formatted})`,
      tone: 'urgent',
      diffDays,
      targetUtc,
      isUrgent3Days: true,
    };
  }
  if (diffDays <= 14) {
    return {
      text: `Còn ${diffDays} ngày (${formatted})`,
      tone: 'soon',
      diffDays,
      targetUtc,
      isUrgent3Days: false,
    };
  }
  return {
    text: `${formatted} (còn ${diffDays} ngày)`,
    tone: 'ok',
    diffDays,
    targetUtc,
    isUrgent3Days: false,
  };
}

/**
 * Bóc tách cột "SĐT / Ngày Thay Số" thực tế (VD:
 * - "0877462171 - Quyền 7/12" -> phone: "0877462171", phoneChangeDate: "07/12", phoneHolder: "Quyền"
 * - "0878609021 ( 14/12 ) Quyền" -> phone: "0878609021", phoneChangeDate: "14/12", phoneHolder: "Quyền"
 * - "877614017" -> phone: "0877614017", phoneChangeDate: "", phoneHolder: ""
 * - "0878 148016 Itel" -> phone: "0878148016", phoneChangeDate: "", phoneHolder: "Itel"
 * - "số Quyền 42" / "Trắng thông tin" -> phone: "", phoneChangeDate: "", phoneHolder: raw
 */
export function parseRichPhoneField(raw: string): ParsedPhoneResult {
  const cleaned = raw.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { phone: '', phoneChangeDate: '', phoneHolder: '' };
  }

  let working = cleaned;
  let phone = '';
  let phoneChangeDate = '';

  // 1) Tìm SĐT 10 số (cho phép khoảng trắng/dấu chấm ngăn cách như "0878 148016") hoặc 9 số thiếu số 0 đầu ("877614017")
  const tenDigitMatch = working.match(/(?:\+?84[\s.-]?|0)(?:[35789][\s.-]?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|\d{9})(?!\d)/);
  if (tenDigitMatch && tenDigitMatch.index !== undefined) {
    phone = normalizePhoneDigits(tenDigitMatch[0]);
    working = (
      working.slice(0, tenDigitMatch.index) +
      ' ' +
      working.slice(tenDigitMatch.index + tenDigitMatch[0].length)
    ).trim();
  } else {
    const nineDigitMatch = working.match(/(?:^|\s)([35789]\d{8})(?=\s|$|[^\d/])/);
    if (nineDigitMatch && nineDigitMatch.index !== undefined) {
      phone = normalizePhoneDigits(nineDigitMatch[1]);
      working = (
        working.slice(0, nineDigitMatch.index) +
        ' ' +
        working.slice(nineDigitMatch.index + nineDigitMatch[0].length)
      ).trim();
    }
  }

  // 2) Tìm ngày đổi số (DD/MM hoặc DD-MM, có thể trong ngoặc "( 14/12 )" hoặc ở giữa/cuối)
  const dateMatch = working.match(/(?:\(\s*)?(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*\))?/);
  if (dateMatch && dateMatch.index !== undefined) {
    const d = parseInt(dateMatch[1], 10);
    const m = parseInt(dateMatch[2], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      phoneChangeDate = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
      working = (
        working.slice(0, dateMatch.index) +
        ' ' +
        working.slice(dateMatch.index + dateMatch[0].length)
      ).trim();
    }
  }

  // 3) Phần còn lại làm Chủ SIM / Ghi chú SĐT ("Quyền", "A Huy", "Bảy", "Trắng thông tin"...)
  const holder = working
    .replace(/^[\s\-–—|,.:()]+|[\s\-–—|,.:()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!phone) {
    return {
      phone: '',
      phoneChangeDate,
      phoneHolder: holder || cleaned,
    };
  }

  return {
    phone,
    phoneChangeDate,
    phoneHolder: holder,
  };
}

/**
 * Ghép SĐT + Ngày đổi số + Chủ SIM thành chuỗi hiển thị chuẩn cột "SĐT / Ngày Thay Số".
 */
export function formatCombinedPhoneField(
  phone?: string,
  phoneChangeDate?: string,
  phoneHolder?: string
): string {
  const parts = [
    (phone || '').trim(),
    (phoneChangeDate || '').trim(),
    (phoneHolder || '').trim(),
  ].filter(Boolean);
  return parts.join(' ').trim();
}

/**
 * Lấy số lượng tài khoản đang lưu hiển thị cho 1 SIM (ưu tiên số đã xác nhận/cập nhật trên SIM,
 * nếu chưa có mới lấy số acc đang gắn trong Kho).
 */
export function resolvePhoneAccCount(
  record: { importedAccCount?: number } | undefined,
  linkedCount: number
): number {
  if (record && typeof record.importedAccCount === 'number') {
    return Math.max(0, record.importedAccCount);
  }
  return Math.max(0, linkedCount);
}
