import { Icon } from '@/components/icon';
import { isoDate } from '@/lib/format';
import { colors, fonts } from '@/theme';

export function SessionDateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 999, background: colors.paper2 }}>
      <Icon name="calendar" size={16} color={colors.ink2} />
      <input
        aria-label="Date de la session"
        type="date"
        value={value}
        max={isoDate()}
        required
        onChange={(event) => {
          const date = event.currentTarget.value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= isoDate()) onChange(date);
        }}
        style={{ border: 0, background: 'transparent', color: colors.ink2, fontFamily: fonts.bodyMedium, fontSize: 14, colorScheme: 'light', cursor: 'pointer' }}
      />
    </label>
  );
}
