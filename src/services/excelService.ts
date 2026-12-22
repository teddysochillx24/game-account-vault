import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import * as XLSX from 'xlsx';
import {
  GAME_LABELS,
  GameAccount,
  GameType,
  PhoneNumberRecord,
} from '../types/account';
import {
  detectVietnameseCarrier,
  formatCombinedPhoneField,
  normalizeChangeDate,
  normalizePhoneDigits,
  parseRichPhoneField,
  resolvePhoneAccCount,
} from '../utils/phoneParser';
import { generateId } from './cryptoService';
import { normalizeVietnameseText } from './skinCatalogService';

export interface ExcelImportResult {
  sourceName: string;
  accounts: GameAccount[];
  phones: PhoneNumberRecord[];
  sheetsRead: string[];
}

function getEffectiveAccCountForPhone(
  phone: PhoneNumberRecord,
  accounts: GameAccount[]
): number {
  const norm = normalizePhoneDigits(phone.phone);
  const linked = accounts.filter((a) => normalizePhoneDigits(a.phone) === norm).length;
  return resolvePhoneAccCount(phone, linked);
}

function excelSerialToDateString(serial: number, includeYear: boolean = true): string {
  const parsed = XLSX.SSF.parse_date_code(serial);
  if (!parsed || !parsed.d || !parsed.m) return String(serial);
  const dd = String(parsed.d).padStart(2, '0');
  const mm = String(parsed.m).padStart(2, '0');
  if (!includeYear || !parsed.y) return `${dd}/${mm}`;
  return `${dd}/${mm}/${parsed.y}`;
}

function formatCellAsText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const yyyy = val.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return String(val).trim();
}

function formatCellAsDateText(val: unknown, includeYear: boolean = true): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    return excelSerialToDateString(val, includeYear);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    return includeYear ? `${dd}/${mm}/${val.getFullYear()}` : `${dd}/${mm}`;
  }
  return String(val).trim();
}

/**
 * Chuyển đổi link Google Sheets / Google Drive thành đường dẫn tải file Excel (.xlsx) trực tiếp.
 */
export function resolveGoogleExcelDownloadUrl(rawUrl: string): {
  downloadUrl: string;
  isGoogle: boolean;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập đường dẫn file Excel hoặc link Google');
  }

  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  // Google Sheets: https://docs.google.com/spreadsheets/d/<ID>/edit...
  const sheetsMatch = withProto.match(
    /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i
  );
  if (sheetsMatch) {
    return {
      downloadUrl: `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/export?format=xlsx`,
      isGoogle: true,
    };
  }

  // Google Drive: https://drive.google.com/file/d/<ID>/view... hoặc open?id=<ID> hoặc uc?id=<ID>
  const driveFileMatch = withProto.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch) {
    return {
      downloadUrl: `https://drive.google.com/uc?export=download&id=${driveFileMatch[1]}`,
      isGoogle: true,
    };
  }
  const driveIdParam = withProto.match(/drive\.google\.com\/.*[?&]id=([a-zA-Z0-9_-]+)/i);
  if (driveIdParam) {
    return {
      downloadUrl: `https://drive.google.com/uc?export=download&id=${driveIdParam[1]}`,
      isGoogle: true,
    };
  }

  return { downloadUrl: withProto, isGoogle: false };
}

function buildLienQuanSheetRows(
  list: GameAccount[]
): Record<string, string | number>[] {
  return [...list]
    .sort((a, b) => a.stt - b.stt)
    .map((acc) => ({
      'Mã Acc': acc.sttTag ? `${acc.stt} ${acc.sttTag}` : acc.stt,
      'Tài Khoản | MK': `${acc.username} | ${acc.password}`,
      'SĐT / Ngày Thay Số': formatCombinedPhoneField(
        acc.phone,
        acc.phoneChangeDate,
        acc.phoneHolder
      ),
      'AU Nếu Có': acc.authenticatorSecret || '',
      'Khách Đang Góp': acc.installmentNote || '',
      'Gmail Đang Cầm Đợi Xoá': acc.email || '',
    }));
}

/**
 * Xuất riêng Kho Liên Quân Mobile đúng 100% 6 cột mẫu Google Sheet người dùng.
 */
export async function exportLienQuanToExcel(
  accounts: GameAccount[]
): Promise<{ fileName: string; totalAccounts: number }> {
  const wb = XLSX.utils.book_new();
  const lqAccounts = accounts.filter((a) => a.game === 'lienquan');
  const rows =
    lqAccounts.length > 0
      ? buildLienQuanSheetRows(lqAccounts)
      : [
          {
            'Mã Acc': 700,
            'Tài Khoản | MK': 'taikhoan | matkhau',
            'SĐT / Ngày Thay Số': '0877462171 - Quyền 7/12',
            'AU Nếu Có': '',
            'Khách Đang Góp': '',
            'Gmail Đang Cầm Đợi Xoá': '',
          },
        ];

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 11 },
    { wch: 28 },
    { wch: 28 },
    { wch: 22 },
    { wch: 20 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Trang tính1');

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `kho-lienquan-${dateTag}.xlsx`;
  const arrayBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const bytes = new Uint8Array(arrayBuffer);

  if (Platform.OS === 'web') {
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return { fileName, totalAccounts: lqAccounts.length };
  }

  const tempFile = new File(Paths.cache, fileName);
  await tempFile.write(bytes);
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp Excel');
  }
  await Sharing.shareAsync(tempFile.uri, {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    dialogTitle: 'Lưu hoặc gửi file Excel Kho Liên Quân lên Google Drive',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  });
  return { fileName, totalAccounts: lqAccounts.length };
}

function buildAccountSheetRows(
  list: GameAccount[]
): Record<string, string | number>[] {
  return [...list]
    .sort((a, b) => a.stt - b.stt)
    .map((acc) => ({
      'Mã Acc': acc.sttTag ? `${acc.stt} ${acc.sttTag}` : acc.stt,
      Game: GAME_LABELS[acc.game].name,
      'Tài Khoản | MK': `${acc.username} | ${acc.password}`,
      'SĐT / Ngày Thay Số': formatCombinedPhoneField(
        acc.phone,
        acc.phoneChangeDate,
        acc.phoneHolder
      ),
      'AU Nếu Có': acc.authenticatorSecret || '',
      'Khách Đang Góp': acc.installmentNote || '',
      'Gmail Đang Cầm Đợi Xoá': acc.email || '',
      'Tình trạng': acc.isSold ? 'Đã bán' : 'Chưa bán',
      'Tổng Skin': acc.reportedTotalSkins ?? (acc.ownedSkinIds?.length || 0),
      'Skin IDs': (acc.ownedSkinIds || []).join(','),
    }));
}

function buildPhoneSheetRows(
  phones: PhoneNumberRecord[],
  accounts: GameAccount[]
): Record<string, string | number>[] {
  return phones.map((p) => {
    const row: Record<string, string | number> = {
      'Số điện thoại': p.phone,
      'Tổng acc đang lưu': getEffectiveAccCountForPhone(p, accounts),
      'Ngày hết hạn': p.simExpiryDate || '',
      'Nhà mạng': p.carrier || detectVietnameseCarrier(p.phone),
    };
    if (p.note) {
      row['Ghi chú'] = p.note;
    }
    return row;
  });
}

/**
 * Xuất riêng file Excel Số điện thoại đúng 100% mẫu cột của Google Sheet người dùng
 * (Trang tính1: Số điện thoại | Tổng acc đang lưu | Ngày hết hạn | Nhà mạng).
 */
export async function exportPhonesOnlyToExcel(
  phones: PhoneNumberRecord[],
  accounts: GameAccount[]
): Promise<{ fileName: string; totalPhones: number }> {
  const wb = XLSX.utils.book_new();
  const rows =
    phones.length > 0
      ? buildPhoneSheetRows(phones, accounts)
      : [
          {
            'Số điện thoại': '0383730635',
            'Tổng acc đang lưu': 3,
            'Ngày hết hạn': '12/03/2027',
            'Nhà mạng': 'Viettel',
          },
        ];
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 15 }, { wch: 18 }, { wch: 15 }, { wch: 15 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Trang tính1');

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `so-dien-thoai-${dateTag}.xlsx`;
  const arrayBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const bytes = new Uint8Array(arrayBuffer);

  if (Platform.OS === 'web') {
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return { fileName, totalPhones: phones.length };
  }

  const tempFile = new File(Paths.cache, fileName);
  await tempFile.write(bytes);
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp Excel');
  }
  await Sharing.shareAsync(tempFile.uri, {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    dialogTitle: 'Lưu hoặc cập nhật lên Google Excel Số điện thoại',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  });
  return { fileName, totalPhones: phones.length };
}

/**
 * Tạo Workbook Excel (.xlsx) chứa đầy đủ Tài khoản (Liên Quân & Free Fire) + Số điện thoại (SIM)
 * và chia sẻ/tải về máy (để người dùng tải thẳng lên Google Drive / Tệp / iCloud).
 */
export async function exportVaultToExcel(
  accounts: GameAccount[],
  phones: PhoneNumberRecord[]
): Promise<{ fileName: string; totalAccounts: number; totalPhones: number }> {
  const wb = XLSX.utils.book_new();

  const lqAccounts = accounts.filter((a) => a.game === 'lienquan');
  const ffAccounts = accounts.filter((a) => a.game === 'freefire');

  const lqSheet = XLSX.utils.json_to_sheet(
    lqAccounts.length > 0
      ? buildAccountSheetRows(lqAccounts)
      : [
          {
            STT: 1,
            Game: 'Liên Quân Mobile',
            'Tài khoản': '',
            'Mật khẩu': '',
            'Số điện thoại': '',
            'Ngày đổi số': '',
            Email: '',
            '2FA / Authenticator': '',
            'Tình trạng': 'Chưa bán',
            'Tổng Skin': 0,
            'Skin IDs': '',
          },
        ]
  );
  lqSheet['!cols'] = [
    { wch: 7 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 15 },
    { wch: 12 },
    { wch: 24 },
    { wch: 26 },
    { wch: 12 },
    { wch: 11 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, lqSheet, 'LienQuan');

  const ffSheet = XLSX.utils.json_to_sheet(
    ffAccounts.length > 0
      ? buildAccountSheetRows(ffAccounts)
      : [
          {
            STT: 1,
            Game: 'Free Fire',
            'Tài khoản': '',
            'Mật khẩu': '',
            'Số điện thoại': '',
            'Ngày đổi số': '',
            Email: '',
            '2FA / Authenticator': '',
            'Tình trạng': 'Chưa bán',
            'Tổng Skin': 0,
            'Skin IDs': '',
          },
        ]
  );
  ffSheet['!cols'] = lqSheet['!cols'];
  XLSX.utils.book_append_sheet(wb, ffSheet, 'FreeFire');

  const phoneSheet = XLSX.utils.json_to_sheet(
    phones.length > 0
      ? buildPhoneSheetRows(phones, accounts)
      : [
          {
            'Số điện thoại': '0383730635',
            'Tổng acc đang lưu': 3,
            'Ngày hết hạn': '12/03/2027',
            'Nhà mạng': 'Viettel',
          },
        ]
  );
  phoneSheet['!cols'] = [
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 15 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, phoneSheet, 'SoDienThoai');

  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `kho-acc-game-${dateTag}.xlsx`;

  const arrayBuffer = XLSX.write(wb, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;
  const bytes = new Uint8Array(arrayBuffer);

  if (Platform.OS === 'web') {
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return {
      fileName,
      totalAccounts: accounts.length,
      totalPhones: phones.length,
    };
  }

  const tempFile = new File(Paths.cache, fileName);
  await tempFile.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp Excel');
  }

  await Sharing.shareAsync(tempFile.uri, {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    dialogTitle: 'Lưu hoặc gửi file Excel Kho Acc Game lên Google Drive',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
  });

  return {
    fileName,
    totalAccounts: accounts.length,
    totalPhones: phones.length,
  };
}

function findColumnKey(
  headers: string[],
  candidates: string[],
  excludeSubstrings: string[] = []
): string | null {
  const normHeaders = headers.map((h) => ({
    raw: h,
    norm: normalizeVietnameseText(h),
  }));

  const isAllowed = (norm: string) =>
    !excludeSubstrings.some((ex) => norm.includes(ex));

  for (const cand of candidates) {
    const exact = normHeaders.find((h) => h.norm === cand && isAllowed(h.norm));
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordRegex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
    const partial = normHeaders.find(
      (h) =>
        isAllowed(h.norm) &&
        (wordRegex.test(h.norm) || (cand.length >= 5 && h.norm.includes(cand)))
    );
    if (partial) return partial.raw;
  }
  return null;
}

function inferSheetGame(sheetName: string, fallback: GameType): GameType {
  const norm = normalizeVietnameseText(sheetName);
  if (norm.includes('free') || norm === 'ff' || norm.includes('freefire')) {
    return 'freefire';
  }
  if (norm.includes('lien') || norm === 'lq' || norm.includes('lienquan')) {
    return 'lienquan';
  }
  return fallback;
}

function parseAccountRowGame(rawVal: string, sheetDefault: GameType): GameType {
  const norm = normalizeVietnameseText(rawVal);
  if (!norm) return sheetDefault;
  if (norm.includes('free') || norm === 'ff') return 'freefire';
  if (norm.includes('lien') || norm === 'lq') return 'lienquan';
  return sheetDefault;
}

/**
 * Đọc toàn bộ các sheet trong workbook Excel (.xlsx / .xls / .csv) thành danh sách Tài khoản + SĐT (SIM).
 */
export function parseExcelWorkbookBytes(
  bytes: Uint8Array,
  sourceName: string,
  defaultGame: GameType = 'lienquan'
): ExcelImportResult {
  // Kiểm tra nhanh nếu server trả về HTML (VD: Google Drive/Sheets đang để chế độ Riêng tư)
  const headText = new TextDecoder().decode(bytes.slice(0, 300)).trim().toLowerCase();
  if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
    throw new Error(
      'Link Google đang ở chế độ riêng tư hoặc yêu cầu đăng nhập. Vui lòng bật quyền "Bất kỳ ai có đường liên kết (Người xem)" trên Google Sheets/Drive.'
    );
  }

  const wb = XLSX.read(bytes, { type: 'array', cellDates: false });
  const accounts: GameAccount[] = [];
  const phoneMap = new Map<string, PhoneNumberRecord>();
  const sheetsRead: string[] = [];
  const sttCounters: Record<GameType, number> = { lienquan: 1, freefire: 1 };
  const now = Date.now();

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: '',
      raw: true,
    });
    if (rows.length === 0) continue;

    const headers = Object.keys(rows[0]);
    const sheetNorm = normalizeVietnameseText(sheetName);

    const userKey = findColumnKey(
      headers,
      ['tai khoan', 'username', 'user', 'tk', 'ten dang nhap'],
      ['tong acc', 'so acc', 'dang luu', '|']
    );
    const passKey = findColumnKey(headers, ['mat khau', 'password', 'pass', 'mk'], ['|']);
    const tkMkKey = findColumnKey(headers, [
      'tai khoan | mk',
      'tai khoan mk',
      'tk | mk',
      'tk|mk',
      'tk/mk',
      'tk mk',
      'tai khoan mat khau',
    ]);
    const phoneKey = findColumnKey(headers, [
      'sdt / ngay thay so',
      'sdt ngay thay so',
      'so dien thoai',
      'sdt',
      'dien thoai',
      'phone',
      'so sim',
      'sim',
    ]);
    const simExpiryKey = findColumnKey(headers, [
      'ngay het han sim',
      'het han sim',
      'han sim',
      'ngay het han',
      'het han',
      'expiry',
    ]);
    const carrierKey = findColumnKey(headers, ['nha mang', 'mang', 'carrier']);
    const accCountKey = findColumnKey(headers, [
      'tong acc dang luu',
      'tong acc',
      'so acc dang luu',
      'so acc',
      'so luong acc',
      'acc dang luu',
      'da luu',
    ]);

    const looksLikePhoneSheet =
      Boolean(phoneKey) &&
      !passKey &&
      !tkMkKey &&
      (!userKey ||
        Boolean(simExpiryKey) ||
        Boolean(carrierKey) ||
        Boolean(accCountKey) ||
        sheetNorm.includes('sdt') ||
        sheetNorm.includes('so dien thoai') ||
        sheetNorm.includes('phone') ||
        sheetNorm.includes('sim'));

    if (looksLikePhoneSheet && phoneKey) {
      sheetsRead.push(`${sheetName} (SĐT)`);
      const noteKey = findColumnKey(headers, ['ghi chu', 'note', 'mo ta']);
      for (const row of rows) {
        const rawPhone = formatCellAsText(row[phoneKey]);
        const cleanPhone = normalizePhoneDigits(rawPhone);
        if (!cleanPhone || cleanPhone.length < 8) continue;

        const rawCount = accCountKey ? Number(row[accCountKey]) : NaN;
        const importedAccCount =
          Number.isFinite(rawCount) && accCountKey && String(row[accCountKey]).trim() !== ''
            ? Math.max(0, Math.round(rawCount))
            : undefined;
        const simExpiryDate = simExpiryKey ? formatCellAsDateText(row[simExpiryKey], true) : '';
        const carrier =
          (carrierKey ? formatCellAsText(row[carrierKey]) : '') ||
          detectVietnameseCarrier(cleanPhone);
        const note = noteKey ? formatCellAsText(row[noteKey]) : '';

        phoneMap.set(cleanPhone, {
          id: `phone_${cleanPhone}`,
          phone: cleanPhone,
          importedAccCount,
          simExpiryDate,
          carrier,
          note: note || undefined,
          updatedAt: now,
        });
      }
      continue;
    }

    // Sheet Tài khoản (Liên Quân / Free Fire)
    const sttKey = findColumnKey(headers, ['ma acc', 'stt', 'so thu tu', 'ma so', 'id']);
    const gameKey = findColumnKey(headers, ['game', 'tua game']);
    const changeDateKey = findColumnKey(headers, [
      'ngay doi so',
      'han doi so',
      'doi so',
      'change date',
    ]);
    const mailKey = findColumnKey(headers, [
      'gmail dang cam doi xoa',
      'gmail doi xoa',
      'email',
      'mail',
      'gmail',
    ]);
    const authKey = findColumnKey(headers, [
      'au neu co',
      '2fa',
      'authenticator',
      'authen',
      'auth',
      'secret',
      'ma 2fa',
    ]);
    const installmentKey = findColumnKey(headers, [
      'khach dang gop',
      'dang gop',
      'tra gop',
    ]);
    const statusKey = findColumnKey(headers, ['tinh trang', 'trang thai', 'status', 'da ban']);
    const totalSkinKey = findColumnKey(headers, ['tong skin', 'so skin', 'skin']);
    const skinIdsKey = findColumnKey(headers, ['skin ids', 'skin id']);

    if (!userKey && !tkMkKey) continue;
    sheetsRead.push(`${sheetName} (Acc)`);
    const sheetGame = inferSheetGame(sheetName, defaultGame);

    for (const row of rows) {
      let username = userKey ? formatCellAsText(row[userKey]) : '';
      let password = passKey ? formatCellAsText(row[passKey]) : '';

      if ((!username || !password) && tkMkKey) {
        const combined = formatCellAsText(row[tkMkKey]);
        const sep = combined.includes('|')
          ? '|'
          : combined.includes('/')
            ? '/'
            : '-';
        const idx = combined.indexOf(sep);
        if (idx > 0) {
          username = username || combined.slice(0, idx).trim();
          password = password || combined.slice(idx + 1).trim();
        } else if (combined && !username) {
          username = combined;
        }
      }

      if (!username) continue;

      const game = gameKey
        ? parseAccountRowGame(formatCellAsText(row[gameKey]), sheetGame)
        : sheetGame;

      const rawSttCell = sttKey ? formatCellAsText(row[sttKey]) : '';
      const sttMatch = rawSttCell.match(/^(\d+)(?:\s+(.+))?$/);
      const rawStt = sttMatch ? parseInt(sttMatch[1], 10) : NaN;
      const sttTag = sttMatch?.[2]?.trim() || undefined;
      const stt = Number.isFinite(rawStt) && rawStt > 0 ? rawStt : sttCounters[game]++;
      if (stt >= sttCounters[game]) sttCounters[game] = stt + 1;

      const rawPhoneCell = phoneKey ? formatCellAsText(row[phoneKey]) : '';
      const parsedPhone = parseRichPhoneField(rawPhoneCell);
      const cleanPhone = parsedPhone.phone ? normalizePhoneDigits(parsedPhone.phone) : '';

      const explicitChangeDate = changeDateKey
        ? formatCellAsDateText(row[changeDateKey], false)
        : '';
      const finalChangeDate = explicitChangeDate
        ? normalizeChangeDate(explicitChangeDate)
        : parsedPhone.phoneChangeDate;

      const rawStatus = statusKey ? normalizeVietnameseText(formatCellAsText(row[statusKey])) : '';
      const isSold =
        rawStatus.includes('da ban') || rawStatus === 'sold' || rawStatus === 'true' || rawStatus === '1';

      const rawTotalSkin = totalSkinKey
        ? parseInt(formatCellAsText(row[totalSkinKey]).replace(/[^\d]/g, ''), 10)
        : NaN;
      const rawSkinIds = skinIdsKey ? formatCellAsText(row[skinIdsKey]) : '';
      const ownedSkinIds = rawSkinIds
        ? rawSkinIds
            .split(/[,;\s]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      accounts.push({
        id: generateId(),
        game,
        stt,
        sttTag,
        username,
        password: password || '',
        phone: cleanPhone,
        phoneChangeDate: finalChangeDate || '',
        phoneHolder: parsedPhone.phoneHolder || undefined,
        installmentNote: installmentKey ? formatCellAsText(row[installmentKey]) || undefined : undefined,
        email: mailKey ? formatCellAsText(row[mailKey]) : '',
        authenticatorSecret: authKey ? formatCellAsText(row[authKey]).replace(/\s+/g, '') : '',
        ownedSkinIds: game === 'lienquan' ? ownedSkinIds : [],
        reportedTotalSkins:
          game === 'lienquan' && Number.isFinite(rawTotalSkin) && rawTotalSkin > 0
            ? rawTotalSkin
            : undefined,
        isSold,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (accounts.length === 0 && phoneMap.size === 0) {
    throw new Error(
      'Không tìm thấy cột dữ liệu Tài khoản hoặc Số điện thoại hợp lệ trong file Excel này.'
    );
  }

  return {
    sourceName,
    accounts,
    phones: Array.from(phoneMap.values()),
    sheetsRead,
  };
}

/**
 * Chọn file Excel (.xlsx, .xls, .csv) từ máy/Tệp/iCloud Drive.
 */
export async function pickAndParseExcelFile(
  defaultGame: GameType = 'lienquan'
): Promise<ExcelImportResult | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      '*/*',
    ],
    copyToCacheDirectory: true,
  });

  if (res.canceled || !res.assets || res.assets.length === 0) {
    return null;
  }

  const asset = res.assets[0];
  let bytes: Uint8Array;

  if (Platform.OS === 'web' && asset.file) {
    const buf = await asset.file.arrayBuffer();
    bytes = new Uint8Array(buf);
  } else {
    const pickedFile = new File(asset.uri);
    bytes = await pickedFile.bytes();
  }

  return parseExcelWorkbookBytes(bytes, asset.name || 'file.xlsx', defaultGame);
}

/**
 * Tải & đọc trực tiếp file Excel từ Link Google Sheets / Google Drive.
 */
export async function fetchAndParseExcelFromGoogleLink(
  rawUrl: string,
  defaultGame: GameType = 'lienquan'
): Promise<ExcelImportResult> {
  const { downloadUrl } = resolveGoogleExcelDownloadUrl(rawUrl);

  const resp = await fetch(downloadUrl, {
    headers: {
      'Cache-Control': 'no-cache',
    },
  });

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error(
        'Không có quyền truy cập file Google (HTTP 403). Hãy đặt quyền chia sẻ link thành "Bất kỳ ai có đường liên kết".'
      );
    }
    throw new Error(`Không thể tải file từ link Google (HTTP ${resp.status})`);
  }

  const buf = await resp.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length === 0) {
    throw new Error('File tải về từ link Google bị trống');
  }

  return parseExcelWorkbookBytes(bytes, 'Google Excel', defaultGame);
}
