import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, radii } from '@/components/ui';

export function sanitizeRupiahInput(value: string) {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+(?=\d)/, '');
}

export function formatRupiahInput(value: string) {
  const digits = sanitizeRupiahInput(value);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

type CurrencyInputProps = Omit<
  TextInputProps,
  'keyboardType' | 'onChangeText' | 'value'
> & {
  value: string;
  onChangeValue: (rawValue: string) => void;
  containerStyle?: StyleProp<ViewStyle>;
};

export function CurrencyInput({
  value,
  onChangeValue,
  containerStyle,
  placeholder = '0',
  ...props
}: CurrencyInputProps) {
  return (
    <View style={[styles.field, containerStyle]}>
      <Text style={styles.prefix}>Rp</Text>
      <TextInput
        {...props}
        accessibilityLabel={props.accessibilityLabel || 'Nominal rupiah'}
        value={formatRupiahInput(value)}
        onChangeText={(text) => onChangeValue(sanitizeRupiahInput(text))}
        keyboardType="number-pad"
        inputMode="numeric"
        placeholder={placeholder}
        placeholderTextColor={colors.mutedLight}
        selectionColor={colors.brand}
        style={[styles.input, props.style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.small,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
  },
  prefix: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: '700',
  },
  input: {
    minWidth: 0,
    flex: 1,
    paddingVertical: 13,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
