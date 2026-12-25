import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { PhoneNumberRecord } from '../types/account';
import { parseSimExpiryDateUtc } from '../utils/phoneParser';

const MAX_SCHEDULED_SIM_ALERTS = 48;
const NOTIFY_HOUR_LOCAL = 9;
const NOTIFY_MINUTE_LOCAL = 0;

/**
 * Xin quyền gửi thông báo cục bộ trên iOS/Android (không cần APNs/server).
 */
export async function ensureLocalNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (current.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      return requested.granted;
    }
    return false;
  } catch {
    return false;
  }
}

interface PendingSimAlert {
  fireAt: Date;
  phone: string;
  carrier: string;
  daysLeft: number;
  expiryFormatted: string;
}

/**
 * Tự động lập lịch thông báo cục bộ cho 3 ngày cuối cùng trước khi SIM hết hạn
 * (còn 3 ngày, 2 ngày, 1 ngày và ngày hết hạn — lúc 09:00 sáng theo giờ máy).
 * Khi người dùng bấm "Đã nạp tiền (+30 ngày)", hàm này được gọi lại để hủy thông báo cũ và đặt lịch mới.
 */
export async function syncSimExpiryNotifications(
  phones: PhoneNumberRecord[]
): Promise<number> {
  if (Platform.OS === 'web') return 0;

  try {
    const phonesWithExpiry = phones.filter((p) => Boolean(p.simExpiryDate?.trim()));
    if (phonesWithExpiry.length === 0) {
      await cancelAllSimExpiryNotifications();
      return 0;
    }

    const granted = await ensureLocalNotificationPermission();
    if (!granted) return 0;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('sim-expiry', {
        name: 'Cảnh báo hết hạn SIM',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
      });
    }

    await cancelAllSimExpiryNotifications();

    const nowMs = Date.now();
    const candidates: PendingSimAlert[] = [];

    for (const p of phonesWithExpiry) {
      const parsed = parseSimExpiryDateUtc(p.simExpiryDate, nowMs);
      if (!parsed) continue;

      const expDate = new Date(parsed.targetUtc);
      const expYear = expDate.getUTCFullYear();
      const expMonth = expDate.getUTCMonth();
      const expDay = expDate.getUTCDate();

      // Lập lịch cho 3 ngày cuối cùng: 3 ngày, 2 ngày, 1 ngày, và đúng ngày hết hạn (0 ngày)
      for (const daysLeft of [3, 2, 1, 0]) {
        const fireDate = new Date(
          expYear,
          expMonth,
          expDay - daysLeft,
          NOTIFY_HOUR_LOCAL,
          NOTIFY_MINUTE_LOCAL,
          0,
          0
        );
        if (fireDate.getTime() > nowMs + 15_000) {
          candidates.push({
            fireAt: fireDate,
            phone: p.phone,
            carrier: p.carrier,
            daysLeft,
            expiryFormatted: parsed.formatted,
          });
        }
      }
    }

    candidates.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
    const toSchedule = candidates.slice(0, MAX_SCHEDULED_SIM_ALERTS);

    for (const item of toSchedule) {
      const title =
        item.daysLeft === 0
          ? `🚨 SIM ${item.phone} hết hạn HÔM NAY!`
          : `⚠️ SIM ${item.phone} còn ${item.daysLeft} ngày hết hạn`;
      const carrierLabel = item.carrier ? ` (${item.carrier})` : '';
      const body = `Hạn SIM${carrierLabel}: ${item.expiryFormatted}. Hãy nạp tiền để gia hạn +30 ngày tránh bị thu hồi số.`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          data: {
            kind: 'sim_expiry',
            phone: item.phone,
            daysLeft: item.daysLeft,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.fireAt,
          ...(Platform.OS === 'android' ? { channelId: 'sim-expiry' } : {}),
        },
      });
    }

    return toSchedule.length;
  } catch (err) {
    console.warn('syncSimExpiryNotifications warning:', err);
    return 0;
  }
}

async function cancelAllSimExpiryNotifications(): Promise<void> {
  try {
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of existing) {
      const data = req.content.data as { kind?: string } | undefined;
      if (!data || data.kind === 'sim_expiry') {
        await Notifications.cancelScheduledNotificationAsync(req.identifier);
      }
    }
  } catch {
    // Bỏ qua nếu chưa có thông báo nào
  }
}
