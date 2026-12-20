import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from '../../navigation/ProjectStackNavigator';
import { useProjects, useSetCompanyMode } from '../../hooks/useProjects';
import { useProjectStore } from '../../store/projectStore';
import { useAuroraSkin } from '../../theme/useAuroraSkin';
import { useAppTheme } from '../../theme/useAppTheme';
import { GlassScreen } from '../../components/common/GlassScreen';
import { GlassCard } from '../../components/common/GlassCard';
import { LoadingIndicator } from '../../components/common/LoadingIndicator';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { captureError } from '../../monitoring/sentry';
import { firstApiErrorMessage } from '../../utils/apiErrors';

type Props = NativeStackScreenProps<ProjectStackParamList, 'ProjectSettings'>;

export const ProjectSettingsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { dark, ink, ink2 } = useAuroraSkin();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { projectId } = route.params;

  const { data: projects, isLoading } = useProjects();
  const setCompanyMode = useSetCompanyMode();
  const { selectedProject, setSelectedProject } = useProjectStore();

  const item = projects?.find((candidate) => candidate.project.id === projectId);
  const serverIsCompany = item?.project.isCompany === true;
  const [localIsCompany, setLocalIsCompany] = useState<boolean | null>(null);
  const isCompany = localIsCompany ?? serverIsCompany;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const isViewer = item?.role === 'Viewer';

  const handleToggle = async (next: boolean) => {
    if (!item || isViewer || savingRef.current || next === isCompany) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    setLocalIsCompany(next);

    try {
      const updated = await setCompanyMode.mutateAsync({ projectId, isCompany: next });
      setLocalIsCompany(updated.isCompany);
      if (selectedProject?.project.id === projectId) {
        setSelectedProject({
          ...selectedProject,
          project: { ...selectedProject.project, isCompany: updated.isCompany },
        });
      }
    } catch (err) {
      setLocalIsCompany(null);
      captureError(err, { screen: 'ProjectSettingsScreen', action: 'setCompanyMode' });
      setError(firstApiErrorMessage(err) ?? t('ErrorGeneric'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <GlassScreen dark={dark}>
      <View style={[styles.navBar, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity
          testID="project-settings-back"
          accessibilityRole="button"
          accessibilityLabel={t('AccessibilityBack')}
          style={[styles.navBtn, { borderColor: ink2 + '44' }]}
          onPress={() => navigation.goBack()}
          activeOpacity={0.75}
        >
          <MaterialCommunityIcons name="arrow-left" size={22} color={ink} />
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: ink }]} numberOfLines={1}>
          {t('ProjectSettings')}
        </Text>
        <View style={styles.navBtn} />
      </View>

      {isLoading && !item ? (
        <LoadingIndicator />
      ) : !item ? (
        <View style={styles.emptyWrap}>
          <Text testID="project-settings-not-found" style={[styles.emptyText, { color: ink2 }]}>
            {t('ErrorProjectNotFound')}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text testID="project-settings-project-name" style={[styles.projectName, { color: ink }]}>
            {item.project.name}
          </Text>

          <GlassCard dark={dark} radius={24} style={styles.card}>
            <View style={styles.row}>
              <View style={[styles.iconWrap, { backgroundColor: colors.primary + '22' }]}>
                <MaterialCommunityIcons name="office-building-outline" size={22} color={colors.primary} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: ink }]}>{t('LabelCompanyProject')}</Text>
                <Text style={[styles.rowHint, { color: ink2 }]}>
                  {t('CompanyProjectHint')}
                </Text>
              </View>
              <Switch
                testID="company-mode-switch"
                accessibilityLabel={t('LabelCompanyProject')}
                value={isCompany}
                onValueChange={handleToggle}
                disabled={isViewer || saving || !item}
                trackColor={{ false: ink2 + '55', true: colors.primary }}
                thumbColor={colors.surface}
              />
            </View>
            <Text style={[styles.description, { color: ink2 }]}>
              {t('CompanySettingsDescription')}
            </Text>
            {isViewer && (
              <Text
                testID="project-settings-viewer-readonly"
                style={[styles.description, { color: ink2 }]}
              >
                {t('CompanySettingsViewerReadOnly')}
              </Text>
            )}
          </GlassCard>

          <ErrorBanner
            visible={!!error}
            message={error ?? undefined}
            onDismiss={() => setError(null)}
          />
        </ScrollView>
      )}
    </GlassScreen>
  );
};

const styles = StyleSheet.create({
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexShrink: 0,
  },
  navBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: { fontSize: 16, fontWeight: '800', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  scroll: { paddingHorizontal: 22, paddingTop: 8 },
  projectName: { fontSize: 22, fontWeight: '800', marginBottom: 14 },
  card: { padding: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowHint: { fontSize: 12.5, lineHeight: 17 },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: { fontSize: 13, lineHeight: 19, marginTop: 12 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { fontSize: 15, textAlign: 'center' },
});
