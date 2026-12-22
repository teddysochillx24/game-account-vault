import { AccountDraft, GameAccount, GameType } from '../types/account';
import { normalizePhoneDigits, parseRichPhoneField } from './phoneParser';

export interface ParsedBatchItem {
  index: number;
  draft: AccountDraft;
  originalStt: number;
  resolvedStt: number;
  hasSttConflict: boolean;
  hasUsernameConflict: boolean;
  warning?: string;
}

const EMPTY_VALUE_TOKENS = new Set([
  '-',
  '--',
  'none',
  'null',
  'khong',
  'không',
  'trống',
  'trong',
  'ko',
  'k',
  'x',
  'trang thong tin',
  'trắng thông tin',
  'trang',
]);

function normalizePlaceholder(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  const low = trimmed.toLowerCase();
  if (EMPTY_VALUE_TOKENS.has(low)) return '';
  return trimmed;
}

function splitTkMkLine(line: string): { username: string; password: string } {
  const trimmed = line.trim();
  if (!trimmed) return { username: '', password: '' };

  for (const sep of ['/', '|', '\t', ' - ', ':', '-']) {
    const idx = trimmed.indexOf(sep);
    if (idx > 0) {
      const user = trimmed.slice(0, idx).trim();
      const pass = trimmed.slice(idx + sep.length).trim();
      if (user && pass) {
        return { username: user, password: pass };
      }
    }
  }

  const wsParts = trimmed.split(/\s+/);
  if (wsParts.length >= 2) {
    return {
      username: wsParts[0].trim(),
      password: wsParts.slice(1).join(' ').trim(),
    };
  }

  return { username: trimmed, password: '' };
}

function parseSingle5LineBlock(
  lines: string[],
  game: GameType,
  fallbackStt: number
): { stt: number; draft: AccountDraft; warning?: string } | null {
  if (lines.length === 0) return null;

  let cursor = 0;
  let stt = fallbackStt;
  let sttTag: string | undefined;
  const firstSttMatch = lines[0].match(/^(?:#|stt\s*[:=#]?\s*)?(\d{1,6})(?:\s+([A-Za-z0-9._-]+))?\.?$/i);
  if (firstSttMatch) {
    stt = parseInt(firstSttMatch[1], 10);
    sttTag = firstSttMatch[2]?.trim() || undefined;
    cursor = 1;
  }

  const payloadLines = lines.slice(cursor);
  if (payloadLines.length === 0) return null;

  const tkMk = splitTkMkLine(payloadLines[0] || '');
  const rawPhone = normalizePlaceholder(payloadLines[1] || '');
  const rawMail = normalizePlaceholder(payloadLines[2] || '');
  const rawAuthen = normalizePlaceholder(payloadLines.slice(3).join('') || '');

  const parsedPhone = parseRichPhoneField(rawPhone);
  const finalPhone = parsedPhone.phone ? normalizePhoneDigits(parsedPhone.phone) : '';

  if (!tkMk.username) return null;

  let warning: string | undefined;
  if (!tkMk.password) {
    warning = 'Thiếu mật khẩu sau dấu "/"';
  }

  return {
    stt,
    warning,
    draft: {
      game,
      stt,
      sttTag,
      username: tkMk.username,
      password: tkMk.password || '(Chưa nhập MK)',
      phone: finalPhone,
      phoneChangeDate: parsedPhone.phoneChangeDate || '',
      phoneHolder: parsedPhone.phoneHolder || undefined,
      email: rawMail,
      authenticatorSecret: rawAuthen.replace(/\s+/g, ''),
      ownedSkinIds: [],
      isSold: false,
    },
  };
}

/**
 * Bóc tách hàng loạt nhiều tài khoản theo đúng mẫu 5 dòng lặp lại:
 * 1
 * tk/mk
 * sdt
 * mail
 * authen
 * 2
 * tk/mk
 * ...
 * Hỗ trợ tự động đánh lại STT nếu trùng để không xung đột khi lưu nhiều tài khoản một lúc.
 */
export function parseBatchAccountsText(
  rawText: string,
  game: GameType,
  existingAccounts: GameAccount[]
): ParsedBatchItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  // Chia các block theo dòng chỉ chứa số STT (VD: "1", "2", "#3", "STT: 4")
  const blocks: string[][] = [];
  let currentBlock: string[] = [];

  for (const line of lines) {
    const isSttHeader = /^(?:#|stt\s*[:=#]?\s*)?\d{1,6}\.?$/i.test(line);
    // Chỉ tách block mới nếu block hiện tại đã có ít nhất dòng tk/mk (tránh hiểu nhầm STT ở dòng đầu)
    if (isSttHeader && currentBlock.length >= 2) {
      blocks.push(currentBlock);
      currentBlock = [line];
    } else if (isSttHeader && currentBlock.length === 0) {
      currentBlock = [line];
    } else {
      currentBlock.push(line);
      // Nếu không có dòng STT đầu mà đủ 4 dòng dữ liệu chuẩn, tự đóng block để hỗ trợ dán nhanh không cần STT
      const hasHeader =
        currentBlock.length > 0 && /^(?:#|stt\s*[:=#]?\s*)?\d{1,6}\.?$/i.test(currentBlock[0]);
      if (!hasHeader && currentBlock.length === 4) {
        blocks.push(currentBlock);
        currentBlock = [];
      }
    }
  }
  if (currentBlock.length > 0) {
    blocks.push(currentBlock);
  }

  const sameGame = existingAccounts.filter((a) => a.game === game);
  const usedStts = new Set<number>(sameGame.map((a) => a.stt));
  const usedUsernames = new Set<string>(sameGame.map((a) => a.username.trim().toLowerCase()));
  let nextAvailableStt =
    sameGame.reduce((max, item) => (item.stt > max ? item.stt : max), 0) + 1;

  const getNextFreeStt = (): number => {
    while (usedStts.has(nextAvailableStt)) {
      nextAvailableStt++;
    }
    const chosen = nextAvailableStt;
    usedStts.add(chosen);
    nextAvailableStt++;
    return chosen;
  };

  const results: ParsedBatchItem[] = [];
  let fallbackCounter = nextAvailableStt;

  blocks.forEach((block, index) => {
    const parsed = parseSingle5LineBlock(block, game, fallbackCounter++);
    if (!parsed) return;

    const originalStt = parsed.stt;
    const hasSttConflict = usedStts.has(originalStt);
    const resolvedStt = hasSttConflict ? getNextFreeStt() : originalStt;
    if (!hasSttConflict) {
      usedStts.add(resolvedStt);
    }

    const lowUser = parsed.draft.username.trim().toLowerCase();
    const hasUsernameConflict = usedUsernames.has(lowUser);
    usedUsernames.add(lowUser);

    results.push({
      index: index + 1,
      draft: parsed.draft,
      originalStt,
      resolvedStt,
      hasSttConflict,
      hasUsernameConflict,
      warning: parsed.warning,
    });
  });

  return results;
}
