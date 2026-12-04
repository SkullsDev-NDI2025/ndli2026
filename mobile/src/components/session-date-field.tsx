import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Pill, T } from '@/components/ui';
import { isoDate } from '@/lib/format';
import { colors } from '@/theme';

export function SessionDateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(() => new Date(`${value}T12:00:00`));
  const label = value === isoDate() ? 'Aujourd’hui' : new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  const close = () => setOpen(false);
  const confirm = (date: Date) => {
    const selected = isoDate(date);
    if (selected <= isoDate()) onChange(selected);
    close();
  };

  const picker = open && (
    <DateTimePicker
      value={selection}
      mode="date"
      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
      presentation="dialog"
      maximumDate={new Date()}
      locale="fr-FR"
      themeVariant="light"
      accentColor={colors.accent}
      positiveButton={{ label: 'Valider' }}
      negativeButton={{ label: 'Annuler' }}
      onDismiss={close}
      onValueChange={(_, date) => Platform.OS === 'android' ? confirm(date) : setSelection(date)}
      style={{ width: '100%' }}
    />
  );

  return (
    <>
      <Pill icon="calendar" label={label} onPress={() => {
        setSelection(new Date(`${value}T12:00:00`));
        setOpen(true);
      }} />
      {Platform.OS === 'android' ? picker : (
        <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
          <View style={styles.overlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Annuler le choix de date" />
            <View style={styles.card} accessibilityViewIsModal onAccessibilityEscape={close}>
              <T v="h2">Date de la session</T>
              {picker}
              <View style={styles.actions}>
                <Button kind="secondary" label="Annuler" onPress={close} style={{ flex: 1 }} />
                <Button label="Valider" onPress={() => confirm(selection)} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(14,31,44,0.42)' },
  card: { width: '100%', maxWidth: 380, borderRadius: 24, padding: 20, gap: 16, backgroundColor: colors.paper },
  actions: { flexDirection: 'row', gap: 12 },
});
