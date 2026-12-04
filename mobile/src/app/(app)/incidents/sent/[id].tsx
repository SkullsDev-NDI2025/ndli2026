import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { api } from '@/api/client';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { Button, Card, ErrorText, Loading, T } from '@/components/ui';
import { INCIDENT_LABEL } from '@/lib/incidents';
import { useQuery } from '@/lib/use-query';
import { SKY_IMAGES } from '@/lib/weather';
import { colors } from '@/theme';

export default function IncidentSent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.incident(Number(id)), `incident-${id}`);
  if (!q.data) return <Screen>{q.error ? <><ErrorText error={q.error} /><Button label="Réessayer" onPress={q.reload} /></> : <Loading />}</Screen>;
  const incident = q.data;
  return <Screen contentStyle={{ gap: 24, paddingHorizontal: 0 }} footer={<Button label="Retour à la session" onPress={() => router.replace({ pathname: '/sessions/[id]', params: { id: incident.session_id } })} />}>
    <Image source={SKY_IMAGES.soleil} style={{ height: 260 }} contentFit="cover" />
    <Card style={{ marginHorizontal: 16, marginTop: -90, padding: 24, backgroundColor: colors.light }}>
      <View style={styles.check}><Icon name="check" size={24} color={colors.accentInk} strokeWidth={2.4} /></View>
      <T v="title" style={{ fontSize: 30 }}>Merci, c’est enregistré</T>
      <T style={{ color: colors.ink2 }}>Ton signalement est enregistré dans Laut pour le suivi de l’association. Il n’apparaît pas dans le feed.</T>
    </Card>
    <View style={{ paddingHorizontal: 20 }}>
      <Row label="Spot" value={incident.context.spot.name} />
      <Row label="Constaté" value={incident.categories.map((c) => INCIDENT_LABEL[c]).join(', ') || 'Souci de santé'} />
      <Row label="Symptômes joints" value={incident.has_health_report ? 'Oui, avec ton accord' : 'Non'} />
      <Row label="Contact par e-mail" value={incident.contact_allowed ? 'Autorisé' : 'Non autorisé'} />
    </View>
  </Screen>;
}
function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><T v="small" style={{ flex: 1 }}>{label}</T><T v="bodyMedium" style={{ flex: 1, textAlign: 'right' }}>{value}</T></View>;
}
const styles = StyleSheet.create({
  check: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.rule },
});
