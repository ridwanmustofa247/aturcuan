import { useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark, colors, radii, type IconName } from '@/components/ui';

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  icon,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  icon: IconName;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <View pointerEvents="none" style={styles.orbitLarge} />
      <View pointerEvents="none" style={styles.orbitSmall} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + 17,
              paddingBottom: Math.max(insets.bottom, 18) + 18,
            },
          ]}
        >
          <View style={styles.brandRow}>
            <BrandMark size={36} />
            <Text style={styles.brand}>AturCuan</Text>
          </View>

          <View style={styles.intro}>
            <View style={styles.heroIcon}>
              <Ionicons name={icon} size={25} color={colors.brandDark} />
            </View>
            <Text style={styles.eyebrow}>{eyebrow}</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.formCard}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function AuthField({
  label,
  icon,
  secure,
  code,
  ...inputProps
}: TextInputProps & {
  label: string;
  icon: IconName;
  secure?: boolean;
  code?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.field, code && styles.codeField]}>
        <Ionicons
          name={icon}
          size={18}
          color={inputProps.editable === false ? colors.mutedLight : colors.brand}
        />
        <TextInput
          {...inputProps}
          accessibilityLabel={inputProps.accessibilityLabel || label}
          secureTextEntry={secure && !revealed}
          placeholderTextColor={colors.mutedLight}
          style={[styles.input, code && styles.codeInput, inputProps.style]}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            hitSlop={8}
            onPress={() => setRevealed((current) => !current)}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={19}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function SocialButton({
  label,
  icon,
  onPress,
  disabled,
  loading,
}: {
  label: string;
  icon: IconName;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.socialButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <View style={styles.socialIcon}>
        <Ionicons name={icon} size={19} color={colors.ink} />
      </View>
      <Text style={styles.socialText}>{loading ? 'Menghubungkan…' : label}</Text>
      <Ionicons name="arrow-forward" size={16} color={colors.mutedLight} />
    </Pressable>
  );
}

export function AuthDivider({ label = 'atau lanjutkan dengan' }: { label?: string }) {
  return (
    <View style={styles.dividerRow}>
      <View style={styles.divider} />
      <Text style={styles.dividerText}>{label}</Text>
      <View style={styles.divider} />
    </View>
  );
}

export function AuthNotice({
  title,
  message,
  tone = 'brand',
  icon = 'information-circle-outline',
}: {
  title: string;
  message: string;
  tone?: 'brand' | 'warning';
  icon?: IconName;
}) {
  const warning = tone === 'warning';
  return (
    <View style={[styles.notice, warning && styles.noticeWarning]}>
      <View style={[styles.noticeIcon, warning && styles.noticeIconWarning]}>
        <Ionicons
          name={icon}
          size={18}
          color={warning ? colors.amber : colors.brand}
        />
      </View>
      <View style={styles.noticeCopy}>
        <Text style={styles.noticeTitle}>{title}</Text>
        <Text style={styles.noticeMessage}>{message}</Text>
      </View>
    </View>
  );
}

export function ChoiceCard({
  title,
  description,
  icon,
  selected,
  onPress,
}: {
  title: string;
  description: string;
  icon: IconName;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected && styles.choiceSelected,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.choiceIcon, selected && styles.choiceIconSelected]}>
        <Ionicons
          name={icon}
          size={20}
          color={selected ? colors.brandDark : colors.muted}
        />
      </View>
      <View style={styles.choiceCopy}>
        <Text style={[styles.choiceTitle, selected && styles.choiceTitleSelected]}>
          {title}
        </Text>
        <Text style={styles.choiceDescription}>{description}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  root: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: colors.canvas,
  },
  orbitLarge: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 46,
    borderColor: 'rgba(8,122,98,0.055)',
    right: -137,
    top: -123,
  },
  orbitSmall: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 1,
    borderColor: 'rgba(8,122,98,0.12)',
    right: 18,
    top: 16,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 30,
  },
  brandMark: {
    width: 25,
    height: 25,
    borderRadius: 8,
    backgroundColor: colors.brandDeep,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '9deg' }],
  },
  brandMarkInner: {
    width: 8,
    height: 8,
    borderRadius: 3,
    backgroundColor: colors.lime,
  },
  brand: {
    color: colors.brandDeep,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  intro: {
    marginBottom: 22,
  },
  heroIcon: {
    width: 49,
    height: 49,
    borderRadius: 17,
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: colors.brandLine,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
  },
  eyebrow: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  title: {
    color: colors.ink,
    fontSize: 31,
    lineHeight: 37,
    fontWeight: '900',
    letterSpacing: -1.15,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 7,
    maxWidth: 330,
  },
  formCard: {
    gap: 14,
    borderRadius: radii.large,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 18,
    shadowColor: colors.brandInk,
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.055,
    shadowRadius: 20,
    elevation: 2,
  },
  footer: {
    alignItems: 'center',
    marginTop: 20,
  },
  fieldWrap: {
    gap: 7,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 2,
  },
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.cardMuted,
    paddingHorizontal: 13,
  },
  input: {
    flex: 1,
    minHeight: 50,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 0,
  },
  codeField: {
    minHeight: 62,
  },
  codeInput: {
    minHeight: 60,
    textAlign: 'center',
    fontSize: 23,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: 8,
  },
  socialButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
  },
  socialIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: colors.cardMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialText: {
    flex: 1,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginVertical: 2,
  },
  divider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  dividerText: {
    color: colors.mutedLight,
    fontSize: 9,
    fontWeight: '700',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.brandLine,
    backgroundColor: colors.mintSoft,
    padding: 12,
  },
  noticeWarning: {
    borderColor: colors.warningLine,
    backgroundColor: colors.amberSoft,
  },
  noticeIcon: {
    width: 31,
    height: 31,
    borderRadius: 11,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeIconWarning: {
    backgroundColor: colors.card,
  },
  noticeCopy: {
    flex: 1,
  },
  noticeTitle: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '900',
  },
  noticeMessage: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },
  choice: {
    minHeight: 73,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: radii.small,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.cardMuted,
    padding: 11,
  },
  choiceSelected: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  choiceIcon: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceIconSelected: {
    backgroundColor: colors.mint,
  },
  choiceCopy: {
    flex: 1,
  },
  choiceTitle: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '900',
  },
  choiceTitleSelected: {
    color: colors.brandDark,
  },
  choiceDescription: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },
  radio: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: colors.brand,
  },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.brand,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
});
