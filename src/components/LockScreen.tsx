import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import React, { useEffect, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { hashPin } from '../services/cryptoService';
import { VaultSettings } from '../types/account';
import { getAppIconOption } from '../utils/appIcons';

interface LockScreenProps {
  settings: VaultSettings;
  onUnlocked: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ settings, onUnlocked }) => {
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [checkingBio, setCheckingBio] = useState(false);

  const triggerBiometric = async () => {
    if (!settings.biometricEnabled || Platform.OS === 'web') return;
    try {
      setCheckingBio(true);
      setErrorMsg('');
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Mở khóa Kho Acc Liên Quân',
        cancelLabel: settings.pinEnabled ? 'Nhập mã PIN' : 'Hủy',
        disableDeviceFallback: false,
      });

      if (result.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onUnlocked();
      }
    } catch {
      setErrorMsg('Không thể xác thực Face ID. Vui lòng thử lại.');
    } finally {
      setCheckingBio(false);
    }
  };

  useEffect(() => {
    if (settings.biometricEnabled) {
      triggerBiometric();
    }
  }, []);

  const handleVerifyPin = async () => {
    if (!pinInput.trim() || !settings.pinHash || !settings.pinSalt) return;
    const computed = await hashPin(pinInput.trim(), settings.pinSalt);
    if (computed.hash === settings.pinHash) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setPinInput('');
      setErrorMsg('');
      onUnlocked();
    } else {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      setErrorMsg('Mã PIN không chính xác');
      setPinInput('');
    }
  };

  const selectedIconOpt = getAppIconOption(settings.preferredIcon);

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Image source={selectedIconOpt.source} style={styles.iconCircle} />

        <Text style={styles.title}>Kho Acc Liên Quân</Text>
        <Text style={styles.subtitle}>Dữ liệu nội bộ đã được mã hóa AES-256</Text>

        {settings.pinEnabled && (
          <View style={styles.pinSection}>
            <TextInput
              style={styles.pinInput}
              placeholder="Nhập mã PIN mở khóa"
              placeholderTextColor="#475569"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={8}
              value={pinInput}
              onChangeText={(t) => {
                setPinInput(t);
                if (errorMsg) setErrorMsg('');
              }}
              onSubmitEditing={handleVerifyPin}
            />

            <Pressable
              onPress={handleVerifyPin}
              style={({ pressed }) => [
                styles.unlockBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="lock-open-outline" size={18} color="#0B1120" />
              <Text style={styles.unlockBtnText}>Mở khóa bằng PIN</Text>
            </Pressable>
          </View>
        )}

        {errorMsg !== '' && <Text style={styles.errorText}>{errorMsg}</Text>}

        {settings.biometricEnabled && Platform.OS !== 'web' && (
          <Pressable
            disabled={checkingBio}
            onPress={triggerBiometric}
            style={({ pressed }) => [
              styles.faceIdBtn,
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="scan-outline" size={22} color="#38BDF8" />
            <Text style={styles.faceIdText}>
              {checkingBio ? 'Đang quét Face ID...' : 'Mở khóa bằng Face ID'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#131C31',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 23,
    fontWeight: '800',
    marginBottom: 6,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 24,
  },
  pinSection: {
    width: '100%',
    gap: 12,
    marginBottom: 12,
  },
  pinInput: {
    backgroundColor: '#0B1120',
    color: '#F8FAFC',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 18,
    textAlign: 'center',
    letterSpacing: 4,
  },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#38BDF8',
    paddingVertical: 14,
    borderRadius: 13,
  },
  unlockBtnText: {
    color: '#0B1120',
    fontSize: 15,
    fontWeight: '800',
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: 8,
  },
  faceIdBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 13,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    width: '100%',
  },
  faceIdText: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
});
