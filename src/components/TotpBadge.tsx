import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TotpResult } from '../utils/totp';

interface TotpBadgeProps {
  totp: TotpResult;
  onCopy: (code: string) => void;
  compact?: boolean;
}

export const TotpBadge: React.FC<TotpBadgeProps> = ({ totp, onCopy, compact = false }) => {
  const isUrgent = totp.remainingSeconds <= 5;
  const accentColor = !totp.isValid ? '#EF4444' : isUrgent ? '#F59E0B' : '#38BDF8';

  if (compact) {
    return (
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          if (totp.isValid) onCopy(totp.code);
        }}
        style={({ pressed }) => [
          styles.compactContainer,
          { borderColor: isUrgent && totp.isValid ? 'rgba(245, 158, 11, 0.45)' : '#1E293B' },
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="shield-checkmark" size={14} color={accentColor} />
        <Text style={[styles.compactCode, { color: accentColor }]}>{totp.formattedCode}</Text>
        {totp.isValid && (
          <View style={[styles.compactTimerBadge, isUrgent && styles.compactTimerUrgent]}>
            <Text style={[styles.compactTimerText, { color: accentColor }]}>
              {totp.remainingSeconds}s
            </Text>
          </View>
        )}
        {totp.isValid && <Ionicons name="copy-outline" size={13} color="#94A3B8" />}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => {
        if (totp.isValid) onCopy(totp.code);
      }}
      style={({ pressed }) => [
        styles.fullCard,
        { borderColor: isUrgent && totp.isValid ? 'rgba(245, 158, 11, 0.5)' : '#1E3A5F' },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.fullHeader}>
        <View style={styles.fullTitleRow}>
          <Ionicons name="shield-checkmark" size={18} color={accentColor} />
          <Text style={styles.fullLabel}>MÃ AUTHENTICATOR (6 SỐ)</Text>
        </View>
        {totp.isValid && (
          <View style={styles.copyHintBadge}>
            <Ionicons name="copy-outline" size={13} color="#38BDF8" />
            <Text style={styles.copyHintText}>Chạm để copy</Text>
          </View>
        )}
      </View>

      <View style={styles.fullCodeRow}>
        <Text style={[styles.fullCode, { color: accentColor }]}>{totp.formattedCode}</Text>
        {totp.isValid && (
          <View style={styles.countdownCircle}>
            <Text style={[styles.countdownNumber, { color: accentColor }]}>
              {totp.remainingSeconds}s
            </Text>
          </View>
        )}
      </View>

      {totp.isValid ? (
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.max(4, Math.min(100, totp.progress * 100))}%`,
                backgroundColor: accentColor,
              },
            ]}
          />
        </View>
      ) : (
        <Text style={styles.errorText}>{totp.error || 'Secret Key không hợp lệ'}</Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 7,
  },
  compactCode: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1.2,
    fontVariant: ['tabular-nums'],
  },
  compactTimerBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  compactTimerUrgent: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
  },
  compactTimerText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  fullCard: {
    backgroundColor: '#0F1B33',
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  fullHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  fullTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fullLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  copyHintBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  copyHintText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
  },
  fullCodeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  fullCode: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  countdownCircle: {
    minWidth: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1.5,
    borderColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countdownNumber: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 5,
    backgroundColor: '#1E293B',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 12,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.78,
  },
});
