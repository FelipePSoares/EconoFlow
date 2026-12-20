import React from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuroraPrimaryButton } from '../auth/AuroraPrimaryButton';
import { ErrorBanner } from '../common/ErrorBanner';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { openNotificationSettings } from '../../hooks/usePushNotifications';
import { useNotificationActivationGate } from '../../hooks/useNotificationActivationGate';
import type { NotificationIssue } from '../../store/notificationStore';

type Copy = {
  title: string;
  message: string;
};

const copyForIssue = (issue: NotificationIssue | null): Copy => {
  switch (issue) {
    case 'channel-off':
      return {
        title: 'NotificationsActivationChannelTitle',
        message: 'NotificationsActivationChannelGuidance',
      };
    case 'alerts-off':
      return {
        title: 'NotificationsActivationAlertsTitle',
        message: 'NotificationsActivationAlertsGuidance',
      };
    case 'query-failed':
      return {
        title: 'NotificationsActivationCheckFailedTitle',
        message: 'NotificationsActivationCheckFailedGuidance',
      };
    case 'registration-failed':
      return {
        title: 'NotificationsActivationRegistrationFailedTitle',
        message: 'NotificationsEnableFailedMessage',
      };
    case 'device':
      return {
        title: 'NotificationsActivationUnavailableTitle',
        message: 'NotificationsRequirePhysicalDeviceMessage',
      };
    case 'unavailable':
      return {
        title: 'NotificationsActivationUnavailableTitle',
        message: 'NotificationsUnavailableExpoGoMessage',
      };
    case 'permission-blocked':
      return {
        title: 'NotificationsPermissionBlockedTitle',
        message: 'NotificationsPermissionBlockedGuidance',
      };
    case 'permission-askable':
    default:
      return {
        title: 'NotificationsPermissionRationaleTitle',
        message: 'NotificationsPermissionRationaleMessage',
      };
  }
};

const isError = (issue: NotificationIssue | null): boolean =>
  issue === 'query-failed' || issue === 'registration-failed';

const canOpenSettings = (issue: NotificationIssue | null): boolean =>
  issue === 'permission-blocked' || issue === 'channel-off' || issue === 'alerts-off';

/**
 * The customer's last post-login gate.
 *
 * It is deliberately an overlay of `Main` rather than a session route: every login path and
 * onboarding end at `Main`, so this is the last step after the security gates. It starts in
 * the checking state and covers the navigator from its first frame, so the app underneath
 * cannot be used until the phone state is known.
 *
 * Mounting never opens an OS permission dialog. The customer chooses **Allow notifications**
 * when the OS can still ask; a phone setting that is off gets the exact cause and a settings
 * action instead.
 */
export const NotificationActivationGate: React.FC = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors } = useAppTheme();
  const {
    visible,
    checking,
    working,
    issue,
    activate,
    retry,
    skip,
  } = useNotificationActivationGate();

  if (!visible) return null;

  const copy = copyForIssue(issue);

  return (
    <View
      style={[
        styles.overlay,
        { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, 20) },
      ]}
      testID="notification-activation-gate"
      accessibilityViewIsModal
    >
      <View style={styles.content}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: colors.primary + (dark ? '2E' : '1A') },
          ]}
        >
          <MaterialCommunityIcons name="bell-ring-outline" size={30} color={colors.primary} />
        </View>

        {checking ? (
          <>
            <ActivityIndicator
              size="large"
              color={colors.primary}
              testID="notification-activation-checking"
            />
            <Text style={[styles.title, { color: ink }]}>
              {t('NotificationsActivationChecking')}
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: ink }]}>{t(copy.title)}</Text>

            {isError(issue) ? (
              <ErrorBanner
                visible
                message={t(copy.message)}
                onDismiss={skip}
                onRetry={() => { void retry(); }}
              />
            ) : (
              <Text style={[styles.message, { color: ink2 }]} testID="notification-activation-reason">
                {t(copy.message)}
              </Text>
            )}

            {isError(issue) ? null : (
              <View style={styles.actions}>
                {issue === 'permission-askable' && (
                  <AuroraPrimaryButton
                    testID="NotificationsActivationAllow"
                    label={t('NotificationsPermissionAllow')}
                    onPress={() => { void activate(); }}
                    loading={working}
                    disabled={working}
                    icon="bell-check-outline"
                  />
                )}
                {canOpenSettings(issue) && (
                  <AuroraPrimaryButton
                    testID="NotificationsActivationOpenSettings"
                    label={t('NotificationsPermissionOpenSettings')}
                    onPress={openNotificationSettings}
                    icon="cog-outline"
                  />
                )}
              </View>
            )}

            <TouchableOpacity
              testID="NotificationsActivationSkip"
              onPress={skip}
              disabled={working}
              style={styles.skip}
            >
              <Text style={[styles.skipText, { color: ink2 }]}>
                {t('NotificationsActivationSkip')}
              </Text>
            </TouchableOpacity>

            {working && (
              <View style={styles.working} pointerEvents="none">
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
    paddingHorizontal: 24,
    paddingTop: 64,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'stretch',
    gap: 16,
  },
  iconWrap: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  actions: {
    gap: 12,
  },
  skip: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
  },
  working: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
