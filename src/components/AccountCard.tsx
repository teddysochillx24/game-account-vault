import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { summarizeAccountSkins } from '../services/skinCatalogService';
import { GAME_LABELS, GameAccount, GameSkinItem } from '../types/account';
import { getPhoneChangeStatus, normalizePhoneDigits } from '../utils/phoneParser';
import { generateTotp } from '../utils/totp';
import { TotpBadge } from './TotpBadge';

interface AccountCardProps {
  account: GameAccount;
  skinCatalog: GameSkinItem[];
  phoneCountsMap?: Record<string, number>;
  nowMs: number;
  onPress: () => void;
  onCopyText: (label: string, value: string) => void;
  onToggleSold: () => void;
}

export const AccountCard: React.FC<AccountCardProps> = ({
  account,
  skinCatalog,
  phoneCountsMap,
  nowMs,
  onPress,
  onCopyText,
  onToggleSold,
}) => {
  const hasTotp = account.authenticatorSecret.trim().length > 0;
  const totp = hasTotp ? generateTotp(account.authenticatorSecret, nowMs) : null;
  const gameTheme = GAME_LABELS[account.game];
  const changeStatus = getPhoneChangeStatus(account.phoneChangeDate, nowMs);
  const normPhone = account.phone ? normalizePhoneDigits(account.phone) : '';
  const livePhoneCount =
    normPhone && phoneCountsMap && normPhone in phoneCountsMap
      ? phoneCountsMap[normPhone]
      : null;
  const skinSummary =
    account.game === 'lienquan' &&
    ((account.ownedSkinIds && account.ownedSkinIds.length > 0) ||
      (account.reportedTotalSkins && account.reportedTotalSkins > 0))
      ? summarizeAccountSkins(
          account.ownedSkinIds,
          skinCatalog,
          account.reportedTotalSkins
        )
      : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.topRow}>
        {/* Huy hiệu Số thứ tự (STT) nổi bật chống tìm nhầm */}
        <View
          style={[
            styles.sttBadge,
            {
              backgroundColor: gameTheme.bgTint,
              borderColor: gameTheme.accent,
            },
          ]}
        >
          <Text style={[styles.sttLabel, { color: gameTheme.accent }]}>
            {account.sttTag || 'STT'}
          </Text>
          <Text style={[styles.sttNumber, { color: '#F8FAFC' }]}>#{account.stt}</Text>
        </View>

        <View style={styles.titleBlock}>
          <View style={styles.usernameRow}>
            <Text style={styles.username} numberOfLines={1}>
              {account.username}
            </Text>
            <Pressable
              hitSlop={10}
              onPress={(e) => {
                e.stopPropagation();
                onCopyText('Tài khoản', account.username);
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="copy-outline" size={15} color="#94A3B8" />
            </Pressable>
          </View>

          {(account.phone.trim() !== '' ||
            (account.phoneHolder || '').trim() !== '' ||
            account.email.trim() !== '') ? (
            <View style={styles.metaRow}>
              {(account.phone.trim() !== '' || (account.phoneHolder || '').trim() !== '') && (
                <View style={styles.metaItem}>
                  <Ionicons name="call-outline" size={12} color="#64748B" />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {[account.phone, account.phoneHolder].filter(Boolean).join(' • ')}
                  </Text>
                  {livePhoneCount !== null && (
                    <View
                      style={[
                        styles.phoneSlotPill,
                        {
                          borderColor: livePhoneCount >= 3 ? '#EF4444' : '#10B981',
                          backgroundColor:
                            livePhoneCount >= 3
                              ? 'rgba(239, 68, 68, 0.16)'
                              : 'rgba(16, 185, 129, 0.16)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.phoneSlotText,
                          { color: livePhoneCount >= 3 ? '#EF4444' : '#10B981' },
                        ]}
                      >
                        {livePhoneCount}/3
                      </Text>
                    </View>
                  )}
                </View>
              )}
              {account.email.trim() !== '' && (
                <View style={[styles.metaItem, { flex: 1 }]}>
                  <Ionicons name="mail-outline" size={12} color="#64748B" />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {account.email}
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <Text style={styles.noContactText}>Chưa gắn SĐT / Email</Text>
          )}

          {account.installmentNote ? (
            <View style={styles.installmentPill}>
              <Ionicons name="wallet-outline" size={11} color="#C084FC" />
              <Text style={styles.installmentText} numberOfLines={1}>
                Đang góp: {account.installmentNote}
              </Text>
            </View>
          ) : null}

          {changeStatus && (
            <View
              style={[
                styles.changeDateBadge,
                changeStatus.tone === 'waiting'
                  ? styles.changeDateWaiting
                  : styles.changeDateReady,
              ]}
            >
              <Ionicons
                name={
                  changeStatus.tone === 'waiting'
                    ? 'time-outline'
                    : 'checkmark-circle-outline'
                }
                size={12}
                color={changeStatus.tone === 'waiting' ? '#FBBF24' : '#34D399'}
              />
              <Text
                style={[
                  styles.changeDateText,
                  {
                    color: changeStatus.tone === 'waiting' ? '#FDE68A' : '#6EE7B7',
                  },
                ]}
              >
                {changeStatus.statusText}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            onToggleSold();
          }}
          style={[
            styles.statusBadge,
            account.isSold ? styles.statusSold : styles.statusAvailable,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: account.isSold ? '#94A3B8' : '#10B981' },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: account.isSold ? '#CBD5E1' : '#34D399' },
            ]}
          >
            {account.isSold ? 'Đã bán' : 'Chưa bán'}
          </Text>
        </Pressable>
      </View>

      {skinSummary && (
        <View style={styles.skinSummaryStrip}>
          <Ionicons name="shirt-outline" size={13} color="#38BDF8" />
          <Text style={styles.skinSummaryText} numberOfLines={1}>
            Skin: <Text style={styles.skinTotalNum}>{skinSummary.displayTotal}</Text>
            {skinSummary.sssCount > 0 ? (
              <Text style={styles.skinSssNum}> • SSS: {skinSummary.sssCount}</Text>
            ) : null}
            {skinSummary.animeVipCount > 0 ? (
              <Text style={styles.skinAnimeNum}>
                {' '}
                • Anime: {skinSummary.animeVipCount}
              </Text>
            ) : null}
            {skinSummary.ssCount > 0 ? (
              <Text style={styles.skinSsNum}> • SS: {skinSummary.ssCount}</Text>
            ) : null}
          </Text>
        </View>
      )}

      <View style={styles.bottomRow}>
        {totp ? (
          <TotpBadge
            totp={totp}
            compact
            onCopy={(code) => onCopyText(`Mã 2FA (#${account.stt})`, code)}
          />
        ) : (
          <View style={styles.noTotpPill}>
            <Ionicons name="lock-closed-outline" size={13} color="#475569" />
            <Text style={styles.noTotpText}>Không gắn 2FA</Text>
          </View>
        )}

        <Pressable
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            onCopyText(`Mật khẩu (#${account.stt})`, account.password);
          }}
          style={({ pressed }) => [styles.copyPassBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="key-outline" size={14} color="#CBD5E1" />
          <Text style={styles.copyPassText}>Copy MK</Text>
        </Pressable>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#131C31',
    borderRadius: 16,
    padding: 14,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  cardPressed: {
    backgroundColor: '#18233C',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  sttBadge: {
    minWidth: 54,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sttLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  sttNumber: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  titleBlock: {
    flex: 1,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  username: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  iconBtn: {
    padding: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    color: '#94A3B8',
    fontSize: 12,
  },
  noContactText: {
    color: '#475569',
    fontSize: 12,
    marginTop: 3,
  },
  changeDateBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    marginTop: 5,
  },
  changeDateWaiting: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  changeDateReady: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  changeDateText: {
    fontSize: 11,
    fontWeight: '700',
  },
  skinSummaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginTop: 10,
  },
  skinSummaryText: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
  },
  skinTotalNum: {
    color: '#38BDF8',
    fontWeight: '800',
  },
  skinSssNum: {
    color: '#F59E0B',
    fontWeight: '800',
  },
  skinAnimeNum: {
    color: '#EC4899',
    fontWeight: '800',
  },
  skinSsNum: {
    color: '#C084FC',
    fontWeight: '800',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 5,
    borderWidth: 1,
  },
  statusAvailable: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  statusSold: {
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    borderColor: 'rgba(148, 163, 184, 0.28)',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    gap: 10,
  },
  noTotpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  noTotpText: {
    color: '#64748B',
    fontSize: 12,
  },
  copyPassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1E293B',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyPassText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  phoneSlotPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    borderWidth: 1,
  },
  phoneSlotText: {
    fontSize: 10,
    fontWeight: '900',
  },
  installmentPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(192, 132, 252, 0.12)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  installmentText: {
    color: '#E9D5FF',
    fontSize: 11,
    fontWeight: '600',
  },
});
