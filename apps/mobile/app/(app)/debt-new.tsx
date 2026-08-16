import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  Card,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  colors,
  radii,
} from '@/components/ui';
import { CurrencyInput } from '@/components/currency-input';
import { useApiData } from '@/hooks/use-api-data';
import { apiFetch } from '@/lib/api';
import { readDraft, removeDraft, writeDraft } from '@/lib/local-store';
import { useAuth } from '@/providers/AuthProvider';

type Form = {
  type: 'UTANG' | 'PIUTANG';
  title: string;
  amount: string;
  accountId: string;
  contactId: string;
  contactName: string;
  phone: string;
  dueDate: string;
  description: string;
};

type Account = {
  id: string;
  name: string;
  color?: string | null;
  lockedByPlanLimit?: boolean;
};

type Contact = {
  id: string;
  name: string;
};

const initial: Form = {
  type: 'PIUTANG',
  title: '',
  amount: '',
  accountId: '',
  contactId: '',
  contactName: '',
  phone: '',
  dueDate: '',
  description: '',
};

function ChoiceChips({
  items,
  selected,
  onSelect,
}: {
  items: { id: string; name: string; color?: string | null }[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.optionWrap}>
      {items.map((item) => {
        const active = item.id === selected;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item.id)}
            style={({ pressed }) => [
              styles.option,
              active && styles.optionActive,
              pressed && styles.pressed,
            ]}
          >
            {item.color ? (
              <View
                style={[
                  styles.optionDot,
                  { backgroundColor: item.color },
                ]}
              />
            ) : null}
            <Text
              style={[
                styles.optionText,
                active && styles.optionTextActive,
              ]}
            >
              {item.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function DebtNewScreen() {
  const { localScope } = useAuth();
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const {
    data: contactsData,
    loading: contactsLoading,
  } = useApiData<{ contacts: Contact[] }>(
    'debt-contacts',
    '/api/contacts'
  );
  const {
    data: accountsData,
    loading: accountsLoading,
  } = useApiData<Account[]>('debt-accounts', '/api/accounts');

  const contacts = contactsData?.contacts || [];
  const accounts = (accountsData || []).filter(
    (account) => !account.lockedByPlanLimit
  );
  const update = (next: Partial<Form>) =>
    setForm((current) => ({ ...current, ...next }));

  useEffect(() => {
    void (async () => {
      if (!localScope) return;
      const saved = await readDraft<Form>(localScope, 'debt-new');
      if (saved) setForm(saved);
    })();
  }, [localScope]);

  const saveDraft = async () => {
    if (!localScope) return;
    await writeDraft(localScope, 'debt-new', form);
    Alert.alert('Draf disimpan', 'Draf hanya tersimpan di perangkat ini.');
  };

  const submit = async () => {
    if (!form.title.trim() || !form.amount || !form.accountId) {
      Alert.alert(
        'Lengkapi data',
        'Judul, nominal, dan rekening wajib diisi.'
      );
      return;
    }
    if (!form.contactId && form.contactName.trim().length < 2) {
      Alert.alert(
        'Pilih kontak',
        'Pilih kontak yang ada atau isi nama kontak baru.'
      );
      return;
    }
    if (form.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.dueDate)) {
      Alert.alert(
        'Tanggal belum valid',
        'Gunakan YYYY-MM-DD, misalnya 2026-08-31.'
      );
      return;
    }

    setSaving(true);
    try {
      let contactId = form.contactId;
      if (!contactId) {
        const contact = await apiFetch<{ id: string }>('/api/contacts', {
          method: 'POST',
          body: JSON.stringify({
            name: form.contactName.trim(),
            phone: form.phone.trim(),
          }),
        });
        contactId = contact.id;
      }

      await apiFetch('/api/debts', {
        method: 'POST',
        body: JSON.stringify({
          type: form.type,
          title: form.title.trim(),
          amount: Number(form.amount),
          accountId: form.accountId,
          contactId,
          dueDate: form.dueDate || undefined,
          description: form.description.trim(),
        }),
      });
      if (localScope) await removeDraft(localScope, 'debt-new');
      Alert.alert(
        'Berhasil',
        `${form.type === 'UTANG' ? 'Utang' : 'Piutang'} telah dicatat.`
      );
      router.back();
    } catch (error) {
      Alert.alert(
        'Tidak dapat menyimpan',
        error instanceof Error ? error.message : 'Silakan coba lagi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const isReceivable = form.type === 'PIUTANG';

  return (
    <Screen contentContainerStyle={styles.content}>
      <PageTitle
        eyebrow="Kewajiban"
        title="Utang & piutang baru"
        subtitle="Catat nilai, rekening, kontak, dan jatuh temponya."
      />

      {(contactsLoading || accountsLoading) && !accountsData ? (
        <LoadingBlock />
      ) : null}

      <Card>
        <Text style={styles.label}>Jenis catatan</Text>
        <View style={styles.typeSegment}>
          {(['PIUTANG', 'UTANG'] as const).map((type) => {
            const active = form.type === type;
            const receivable = type === 'PIUTANG';
            return (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => update({ type })}
                style={[
                  styles.typeOption,
                  active && styles.typeOptionActive,
                ]}
              >
                <Ionicons
                  name={receivable ? 'arrow-down' : 'arrow-up'}
                  size={17}
                  color={
                    active
                      ? receivable
                        ? colors.positive
                        : colors.negative
                      : colors.muted
                  }
                />
                <Text
                  style={[
                    styles.typeText,
                    active && styles.typeTextActive,
                  ]}
                >
                  {receivable ? 'Piutang' : 'Utang'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.explanation}>
          <Ionicons
            name="information-circle-outline"
            size={17}
            color={isReceivable ? colors.positive : colors.negative}
          />
          <Text style={styles.explanationText}>
            {isReceivable
              ? 'Uang yang akan Anda terima dari pihak lain.'
              : 'Uang yang perlu Anda bayarkan kepada pihak lain.'}
          </Text>
        </View>

        <Text style={styles.label}>Judul</Text>
        <TextInput
          value={form.title}
          onChangeText={(title) => update({ title })}
          placeholder="Contoh: Pinjaman modal"
          placeholderTextColor={colors.mutedLight}
          style={styles.input}
        />

        <Text style={styles.label}>Nominal</Text>
        <CurrencyInput
          value={form.amount}
          onChangeValue={(amount) => update({ amount })}
          accessibilityLabel="Nominal utang atau piutang"
          containerStyle={styles.amountInput}
        />

        <Text style={styles.label}>Jatuh tempo</Text>
        <TextInput
          value={form.dueDate}
          onChangeText={(dueDate) => update({ dueDate })}
          placeholder="YYYY-MM-DD (opsional)"
          placeholderTextColor={colors.mutedLight}
          inputMode="numeric"
          style={styles.input}
        />

        <Text style={styles.label}>Catatan</Text>
        <TextInput
          value={form.description}
          onChangeText={(description) => update({ description })}
          placeholder="Catatan tambahan (opsional)"
          placeholderTextColor={colors.mutedLight}
          style={[styles.input, styles.lastInput]}
        />
      </Card>

      <Card>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Rekening</Text>
            <Text style={styles.sectionDescription}>
              Rekening yang terkait dengan catatan ini.
            </Text>
          </View>
          {form.accountId ? (
            <Pill label="Terpilih" tone="brand" icon="checkmark" />
          ) : null}
        </View>
        <ChoiceChips
          items={accounts}
          selected={form.accountId}
          onSelect={(accountId) => update({ accountId })}
        />
      </Card>

      <Card>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Kontak</Text>
            <Text style={styles.sectionDescription}>
              Pilih kontak atau buat kontak baru.
            </Text>
          </View>
          {form.contactId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => update({ contactId: '' })}
              hitSlop={8}
            >
              <Text style={styles.resetContact}>Ganti</Text>
            </Pressable>
          ) : null}
        </View>
        <ChoiceChips
          items={contacts}
          selected={form.contactId}
          onSelect={(contactId) =>
            update({ contactId, contactName: '', phone: '' })
          }
        />

        {!form.contactId ? (
          <View style={styles.newContact}>
            <Text style={styles.newContactLabel}>Atau kontak baru</Text>
            <TextInput
              value={form.contactName}
              onChangeText={(contactName) => update({ contactName })}
              placeholder="Nama kontak"
              placeholderTextColor={colors.mutedLight}
              style={styles.input}
            />
            <TextInput
              value={form.phone}
              onChangeText={(phone) => update({ phone })}
              placeholder="Nomor telepon (opsional)"
              placeholderTextColor={colors.mutedLight}
              keyboardType="phone-pad"
              style={[styles.input, styles.lastInput]}
            />
          </View>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <PrimaryButton
          title={saving ? 'Menyimpan…' : 'Simpan catatan'}
          disabled={saving}
          onPress={() => void submit()}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void saveDraft()}
          style={({ pressed }) => [
            styles.draft,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="bookmark-outline"
            size={16}
            color={colors.brand}
          />
          <Text style={styles.draftText}>Simpan sebagai draf</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  typeSegment: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 4,
    marginBottom: 12,
  },
  typeOption: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 6,
  },
  typeOptionActive: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  typeText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  typeTextActive: {
    color: colors.ink,
  },
  explanation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 10,
    marginBottom: 16,
  },
  explanationText: {
    minWidth: 0,
    flex: 1,
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.small,
    backgroundColor: colors.card,
    color: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 14,
  },
  lastInput: {
    marginBottom: 0,
  },
  amountInput: {
    marginBottom: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  optionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  optionText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  optionTextActive: {
    color: colors.brandDark,
  },
  resetContact: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: '800',
  },
  newContact: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    marginTop: 16,
    paddingTop: 14,
  },
  newContactLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  actions: {
    gap: 8,
  },
  draft: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  draftText: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.78,
  },
});
