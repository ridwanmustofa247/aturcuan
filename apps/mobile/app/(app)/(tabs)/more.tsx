import { router } from 'expo-router';
import { Text, TouchableOpacity, View } from 'react-native';
import { Card, PageTitle, Screen, ui } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';

const links = [
  ['Utang & Piutang', '/(app)/debts'],
  ['Laporan', '/(app)/reports'],
  ['Paket & Langganan', '/(app)/billing'],
  ['Pengaturan', '/(app)/settings'],
] as const;

export default function MoreScreen() {
  const { user } = useAuth();
  return <Screen><PageTitle title="Lainnya" subtitle={user?.companyName || 'Workspace'}/><Card>{links.map(([label, href]) => <TouchableOpacity key={label} style={ui.listItem} onPress={() => router.push(href)}><View style={ui.row}><Text style={ui.value}>{label}</Text><Text style={{ color: '#0f766e' }}>›</Text></View></TouchableOpacity>)}</Card></Screen>;
}
