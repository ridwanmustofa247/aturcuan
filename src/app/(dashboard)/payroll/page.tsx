'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useSession } from 'next-auth/react';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Plus,
  Edit2,
  Trash2,
  X,
  Users,
  CalendarCheck,
  Wallet,
  Save,
  Download,
  CreditCard,
  CheckCircle,
  AlertTriangle,
  Settings,
  Upload,
  ImageIcon,
  PenLine,
} from 'lucide-react';
import { formatCurrency, formatPeriod, getCurrentPeriod } from '@/lib/utils';
import CurrencyInput from '@/components/CurrencyInput';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import ModalErrorAlert from '@/components/ModalErrorAlert';
import UpgradePrompt from '@/components/UpgradePrompt';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import {
  payRateTypeLabel,
  type AttendanceStatus,
  type PayRateType,
} from '@/lib/payroll-ui';
import { isSundayDate, isTodayDate } from '@/lib/payroll';

const MOBILE_ATT_MQ = '(max-width: 768px)';

const payslipCompanyName = (name: string) => name.replace(/^Keuangan\s+Pribadi\s+/i, '').trim();

const PAYSLIP_COLOR_PRESETS = [
  { name: 'AturCuan', primary: '#0f172a', accent: '#0d9488' },
  { name: 'Emerald', primary: '#064e3b', accent: '#10b981' },
  { name: 'Royal', primary: '#312e81', accent: '#8b5cf6' },
  { name: 'Terracotta', primary: '#7c2d12', accent: '#f97316' },
  { name: 'Minimal Putih', primary: '#ffffff', accent: '#0d9488' },
  { name: 'Ocean', primary: '#0f3d56', accent: '#38bdf8' },
  { name: 'Forest', primary: '#163b2a', accent: '#84cc16' },
  { name: 'Plum', primary: '#3b1d4a', accent: '#d946ef' },
  { name: 'Ruby', primary: '#4c0519', accent: '#fb7185' },
  { name: 'Slate', primary: '#1e293b', accent: '#64748b' },
] as const;

const isLightHex = (hex: string) => {
  const value = hex.replace('#', '');
  if (value.length !== 6) return false;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 175;
};

function subscribeMobileAtt(onChange: () => void) {
  const mq = window.matchMedia(MOBILE_ATT_MQ);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

function getMobileAttSnapshot() {
  return window.matchMedia(MOBILE_ATT_MQ).matches;
}

function getMobileAttServerSnapshot() {
  return false;
}
type PayrollTab = 'karyawan' | 'absensi' | 'gajian' | 'pengaturan';

interface PayslipSettings {
  name: string;
  address?: string | null;
  phone?: string | null;
  logo: string | null;
  payslipSignature: string | null;
  payslipSignerName: string | null;
  payslipPrimaryColor: string | null;
  payslipAccentColor: string | null;
}

interface Employee {
  id: string;
  name: string;
  phone: string | null;
  roleTitle: string | null;
  payRateType: PayRateType | string;
  rateAmount: number;
  defaultHoursPerDay: number;
  dailyTransportAllowance?: number;
  dailyMealAllowance?: number;
  bankAccount: string | null;
  status: 'ACTIVE' | 'INACTIVE' | string;
  joinDate: string | null;
  notes: string | null;
}

interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  status: AttendanceStatus | string;
  hoursWorked: number | null;
  note: string | null;
}

interface Account {
  id: string;
  name: string;
  type: string;
  balance?: number;
}

interface AllocationPocket {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
}

interface PayrollLine {
  id?: string;
  kind: 'ALLOWANCE' | 'DEDUCTION' | string;
  name: string;
  amount: number;
}

interface PayrollItem {
  id: string;
  employeeId: string;
  payRateType: string;
  rateAmount: number;
  attendanceDays: number;
  absentDays: number;
  hoursWorked: number;
  earnedAmount: number;
  grossAmount: number;
  deductionTotal: number;
  netAmount: number;
  transactionId?: string | null;
  employee: Employee;
  lines: PayrollLine[];
}

interface PayrollRunSummary {
  id: string;
  period: string;
  payDate: string;
  status: 'DRAFT' | 'PAID' | 'CANCELED' | string;
  itemCount: number;
  totalNet: number;
  totalGross: number;
  account?: { id: string; name: string } | null;
}

interface PayrollRunDetail extends PayrollRunSummary {
  items: PayrollItem[];
  allocationCategory?: { id: string; name: string; color: string | null } | null;
}

const emptyEmployeeForm = {
  id: '',
  name: '',
  phone: '',
  roleTitle: '',
  payRateType: 'MONTHLY' as PayRateType,
  rateAmount: '',
  defaultHoursPerDay: '8',
  dailyTransportAllowance: '',
  dailyMealAllowance: '',
  bankAccount: '',
  status: 'ACTIVE',
  joinDate: '',
  notes: '',
};

const ATTENDANCE_OPTIONS: { value: AttendanceStatus | ''; label: string; short: string }[] = [
  { value: '', label: 'Kosong', short: '·' },
  { value: 'PRESENT', label: 'Hadir', short: 'H' },
  { value: 'LATE', label: 'Telat', short: 'T' },
  { value: 'LEAVE', label: 'Izin', short: 'I' },
  { value: 'SICK', label: 'Sakit', short: 'S' },
  { value: 'ABSENT', label: 'Absen', short: 'A' },
];

function attendanceShort(status: string) {
  return ATTENDANCE_OPTIONS.find((o) => o.value === status)?.short ?? '·';
}

function parseTab(value: string | null): PayrollTab {
  if (value === 'absensi' || value === 'gajian' || value === 'karyawan' || value === 'pengaturan') {
    return value;
  }
  return 'karyawan';
}

function statusColor(status: string) {
  switch (status) {
    case 'PRESENT':
      return { bg: 'rgba(16,185,129,0.2)', color: 'var(--emerald)' };
    case 'LATE':
      return { bg: 'rgba(245,158,11,0.2)', color: '#d97706' };
    case 'LEAVE':
      return { bg: 'rgba(59,130,246,0.18)', color: 'var(--blue)' };
    case 'SICK':
      return { bg: 'rgba(139,92,246,0.18)', color: '#8b5cf6' };
    case 'ABSENT':
      return { bg: 'rgba(244,63,94,0.18)', color: 'var(--rose)' };
    default:
      return { bg: 'var(--bg-secondary)', color: 'var(--text-muted)' };
  }
}

type AttMenuPos = { top: number; left: number; placement: 'below' | 'above' };

function AttendanceDayCell({
  emp,
  date,
  record,
  isOpen,
  menuPos,
  triggerRef,
  menuRef,
  onToggleOpen,
  onCloseMenu,
  onSelectStatus,
  onHoursChange,
  size = 'sm',
  showDayLabel = false,
}: {
  emp: Employee;
  date: string;
  record?: AttendanceRecord;
  isOpen: boolean;
  menuPos: AttMenuPos | null;
  triggerRef: RefObject<HTMLButtonElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  onToggleOpen: (rect: DOMRect) => void;
  onCloseMenu: () => void;
  onSelectStatus: (emp: Employee, date: string, status: AttendanceStatus | '') => void | Promise<void>;
  onHoursChange: (emp: Employee, date: string, hours: number) => void | Promise<void>;
  size?: 'sm' | 'md';
  showDayLabel?: boolean;
}) {
  const st = (record?.status as AttendanceStatus | '') || '';
  const colors = statusColor(st);
  const sunday = isSundayDate(date);
  const today = isTodayDate(date);
  const btnSize = size === 'md' ? 44 : 34;
  const cellClass = [
    'att-day-cell',
    sunday ? 'att-day-cell--sunday' : '',
    today ? 'att-day-cell--today' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const labelClass = [
    'att-day-cell__label',
    sunday ? 'att-day-cell__label--sunday' : '',
    today ? 'att-day-cell__label--today' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cellClass}>
      {showDayLabel ? (
        <span className={labelClass}>
          {date.slice(8)}
          {today ? <span className="att-day-cell__today">Hari ini</span> : null}
          {!today && sunday ? <span className="att-day-cell__sun">Mg</span> : null}
        </span>
      ) : null}
      <button
        type="button"
        ref={isOpen ? triggerRef : undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Absensi ${emp.name} ${date}${today ? ' (hari ini)' : ''}`}
        title={
          st
            ? ATTENDANCE_OPTIONS.find((o) => o.value === st)?.label
            : today
              ? 'Hari ini — pilih status'
              : 'Pilih status'
        }
        className={`att-day-cell__btn${today ? ' att-day-cell__btn--today' : ''}`}
        onClick={(e) => {
          if (isOpen) {
            onCloseMenu();
            return;
          }
          onToggleOpen(e.currentTarget.getBoundingClientRect());
        }}
        style={{
          width: btnSize,
          height: btnSize,
          background: st ? colors.bg : 'transparent',
          color: st ? colors.color : 'var(--text-muted)',
        }}
      >
        {attendanceShort(st)}
      </button>
      {isOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            className="att-status-menu"
            style={{
              top: menuPos.top,
              left: menuPos.left,
              transform:
                menuPos.placement === 'below' ? 'translateX(-50%)' : 'translate(-50%, -100%)',
            }}
          >
            {ATTENDANCE_OPTIONS.map((opt) => {
              const optColors = statusColor(opt.value);
              const selected = st === opt.value;
              return (
                <button
                  key={opt.value || 'empty'}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="att-status-menu__item"
                  onClick={async () => {
                    onCloseMenu();
                    await onSelectStatus(emp, date, opt.value);
                  }}
                  style={{
                    background: selected ? optColors.bg : 'transparent',
                    color: selected ? optColors.color : 'var(--text-primary)',
                    fontWeight: selected ? 700 : 500,
                  }}
                >
                  <span
                    className="att-status-menu__short"
                    style={{
                      background: optColors.bg,
                      color: optColors.color,
                      border: opt.value ? 'none' : '1px dashed var(--border)',
                    }}
                  >
                    {opt.short}
                  </span>
                  {opt.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
      {emp.payRateType === 'HOURLY' && (st === 'PRESENT' || st === 'LATE') ? (
        <input
          type="number"
          min={0}
          max={24}
          step={0.5}
          className="form-input att-day-cell__hours"
          value={record?.hoursWorked ?? emp.defaultHoursPerDay}
          onChange={(e) => onHoursChange(emp, date, Number(e.target.value) || 0)}
          title="Jam kerja"
        />
      ) : null}
    </div>
  );
}

function runStatusBadge(status: string) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    DRAFT: { label: 'Draft', bg: 'rgba(59,130,246,0.12)', color: 'var(--blue)' },
    PAID: { label: 'Dibayar', bg: 'rgba(16,185,129,0.15)', color: 'var(--emerald)' },
    CANCELED: { label: 'Dibatalkan', bg: 'rgba(107,114,128,0.15)', color: 'var(--text-muted)' },
  };
  const s = map[status] || map.DRAFT;
  return (
    <span className="badge" style={{ background: s.bg, color: s.color }}>
      {s.label}
    </span>
  );
}

function rateAmountLabel(type: PayRateType | string) {
  if (type === 'DAILY') return 'Upah harian (Rp)';
  if (type === 'HOURLY') return 'Upah per jam (Rp)';
  return 'Gaji bulanan (Rp)';
}

function PayrollPageInner() {
  const guardedFetch = useGuardedFetch();
  const { data: session, status: sessionStatus, update: updateSession } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { loading: capabilitiesLoading, features } = useSubscriptionCapabilities();
  const companyName =
    (session?.user as { companyName?: string } | undefined)?.companyName ?? null;
  const userRole = (session?.user as { role?: string } | undefined)?.role;
  const isOwnerOrAdmin = userRole === 'OWNER' || userRole === 'ADMIN';
  const canUsePayroll = features.payroll;

  const [activeTab, setActiveTab] = useState<PayrollTab>(() => parseTab(searchParams.get('tab')));
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pockets, setPockets] = useState<AllocationPocket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Employee modal
  const [empModal, setEmpModal] = useState(false);
  const [employeeModalError, setEmployeeModalError] = useState('');
  const [empForm, setEmpForm] = useState(emptyEmployeeForm);
  const [savingEmp, setSavingEmp] = useState(false);

  // Attendance
  const [attPeriod, setAttPeriod] = useState(getCurrentPeriod());
  const [calendarDays, setCalendarDays] = useState<string[]>([]);
  const [attEmployees, setAttEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [attLoading, setAttLoading] = useState(false);
  const [openAttCell, setOpenAttCell] = useState<string | null>(null);
  const [attMenuPos, setAttMenuPos] = useState<AttMenuPos | null>(null);
  const isMobileAtt = useSyncExternalStore(
    subscribeMobileAtt,
    getMobileAttSnapshot,
    getMobileAttServerSnapshot
  );
  const attTriggerRef = useRef<HTMLButtonElement | null>(null);
  const attMenuRef = useRef<HTMLDivElement | null>(null);

  // Payroll
  const [runs, setRuns] = useState<PayrollRunSummary[]>([]);
  const [selectedRun, setSelectedRun] = useState<PayrollRunDetail | null>(null);
  const [genPeriod, setGenPeriod] = useState(getCurrentPeriod());
  const [payModal, setPayModal] = useState(false);
  const [payModalError, setPayModalError] = useState('');
  const [payForm, setPayForm] = useState({
    accountId: '',
    allocationCategoryId: '',
    payDate: new Date().toISOString().slice(0, 10),
  });
  const [lineModal, setLineModal] = useState<PayrollItem | null>(null);
  const [lineModalError, setLineModalError] = useState('');
  const [lineDrafts, setLineDrafts] = useState<PayrollLine[]>([]);
  const [earnedDraft, setEarnedDraft] = useState('');
  const [savingRun, setSavingRun] = useState(false);

  // Payslip settings
  const [payslipSettings, setPayslipSettings] = useState<PayslipSettings | null>(null);
  const [companyNameDraft, setCompanyNameDraft] = useState('');
  const [companyPhoneDraft, setCompanyPhoneDraft] = useState('');
  const [companyAddressDraft, setCompanyAddressDraft] = useState('');
  const [signerNameDraft, setSignerNameDraft] = useState('');
  const [primaryColorDraft, setPrimaryColorDraft] = useState('#0f172a');
  const [accentColorDraft, setAccentColorDraft] = useState('#0d9488');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);
  const [removeSignature, setRemoveSignature] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const signatureInputRef = useRef<HTMLInputElement | null>(null);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const closeEmployeeModal = () => {
    setEmpModal(false);
    setEmployeeModalError('');
  };

  const closePayModal = () => {
    setPayModal(false);
    setPayModalError('');
  };

  const closeLineModal = () => {
    setLineModal(null);
    setLineModalError('');
  };

  useEffect(() => {
    setActiveTab(parseTab(searchParams.get('tab')));
  }, [searchParams]);

  const switchTab = (tab: PayrollTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'karyawan') params.delete('tab');
    else params.set('tab', tab);
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const pocketsForAccount = (accountId: string) =>
    pockets.filter((p) => p.accountId === accountId);

  const autoPocketId = (accountId: string) => {
    const linked = pocketsForAccount(accountId);
    return linked.length === 1 ? linked[0].id : '';
  };

  const fetchEmployees = useCallback(async () => {
    const res = await fetch('/api/employees');
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || 'Gagal memuat karyawan');
    setEmployees(data.employees || []);
  }, []);

  const fetchRuns = useCallback(async () => {
    const res = await fetch('/api/payroll');
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || 'Gagal memuat gajian');
    setRuns(data.runs || []);
  }, []);

  const fetchAttendance = useCallback(async (period: string) => {
    setAttLoading(true);
    try {
      const res = await fetch(`/api/attendance?period=${period}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat absensi');
      setCalendarDays(data.calendarDays || data.workingDays || []);
      setAttEmployees(data.employees || []);
      setRecords(data.records || []);
    } finally {
      setAttLoading(false);
    }
  }, []);

  const fetchMeta = useCallback(async () => {
    const [accRes, pocketRes] = await Promise.all([
      fetch('/api/accounts'),
      fetch('/api/allocation-categories'),
    ]);
    if (accRes.ok) {
      const accData = await accRes.json();
      setAccounts(Array.isArray(accData) ? accData : accData.accounts || []);
    }
    if (pocketRes.ok) {
      const p = await pocketRes.json();
      setPockets(Array.isArray(p) ? p : p.categories || p.allocationCategories || []);
    }
  }, []);

  const applyPayslipSettings = useCallback((data: PayslipSettings) => {
    setPayslipSettings(data);
    setCompanyNameDraft(data.name || '');
    setCompanyPhoneDraft(data.phone || '');
    setCompanyAddressDraft(data.address || '');
    setSignerNameDraft(data.payslipSignerName || '');
    setPrimaryColorDraft(data.payslipPrimaryColor || '#0f172a');
    setAccentColorDraft(data.payslipAccentColor || '#0d9488');
    setLogoFile(null);
    setSignatureFile(null);
    setRemoveLogo(false);
    setRemoveSignature(false);
    setLogoPreview(data.logo);
    setSignaturePreview(data.payslipSignature);
  }, []);

  const fetchPayslipSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await fetch('/api/payroll/settings');
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat pengaturan');
      applyPayslipSettings(data as PayslipSettings);
    } finally {
      setSettingsLoading(false);
    }
  }, [applyPayslipSettings]);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      await Promise.all([
        fetchEmployees(),
        fetchRuns(),
        fetchMeta(),
        fetchAttendance(attPeriod),
        fetchPayslipSettings().catch(() => undefined),
      ]);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Gagal memuat data');
    } finally {
      setIsLoading(false);
    }
  }, [fetchEmployees, fetchRuns, fetchMeta, fetchAttendance, fetchPayslipSettings, attPeriod]);

  useEffect(() => {
    setOpenAttCell(null);
  }, [isMobileAtt]);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    if (!canUsePayroll) {
      setIsLoading(false);
      return;
    }
    fetchAll();
  }, [sessionStatus, canUsePayroll, fetchAll]);

  useEffect(() => {
    if (!canUsePayroll || activeTab !== 'absensi') return;
    fetchAttendance(attPeriod).catch((err) =>
      showFeedback('error', err instanceof Error ? err.message : 'Gagal memuat absensi')
    );
  }, [attPeriod, activeTab, canUsePayroll, fetchAttendance]);

  useEffect(() => {
    if (!canUsePayroll || activeTab !== 'pengaturan') return;
    if (payslipSettings) return;
    fetchPayslipSettings().catch((err) =>
      showFeedback('error', err instanceof Error ? err.message : 'Gagal memuat pengaturan')
    );
  }, [activeTab, canUsePayroll, payslipSettings, fetchPayslipSettings]);

  const placeAttMenu = useCallback(() => {
    const el = attTriggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuHeight = 248;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement =
      spaceBelow < menuHeight && rect.top > menuHeight ? 'above' : 'below';
    setAttMenuPos({
      top: placement === 'below' ? rect.bottom + 4 : rect.top - 4,
      left: rect.left + rect.width / 2,
      placement,
    });
  }, []);

  const openAttMenuForCell = useCallback((cellKey: string, rect: DOMRect) => {
    const menuHeight = 290;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement =
      spaceBelow < menuHeight && rect.top > menuHeight ? 'above' : 'below';
    setAttMenuPos({
      top: placement === 'below' ? rect.bottom + 4 : rect.top - 4,
      left: rect.left + rect.width / 2,
      placement,
    });
    setOpenAttCell(cellKey);
  }, []);

  const closeAttMenu = useCallback(() => setOpenAttCell(null), []);

  useEffect(() => {
    if (!openAttCell) {
      setAttMenuPos(null);
      return;
    }
    placeAttMenu();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (attMenuRef.current?.contains(target) || attTriggerRef.current?.contains(target)) {
        return;
      }
      setOpenAttCell(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenAttCell(null);
    };
    const onDismiss = () => setOpenAttCell(null);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('scroll', onDismiss, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('scroll', onDismiss, true);
    };
  }, [openAttCell, placeAttMenu]);

  const recordMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      map.set(`${r.employeeId}:${r.date}`, r);
    }
    return map;
  }, [records]);

  const openEmpModal = (emp?: Employee) => {
    setFeedback(null);
    setEmployeeModalError('');
    if (emp) {
      setEmpForm({
        id: emp.id,
        name: emp.name,
        phone: emp.phone || '',
        roleTitle: emp.roleTitle || '',
        payRateType: (emp.payRateType as PayRateType) || 'MONTHLY',
        rateAmount: String(emp.rateAmount ?? 0),
        defaultHoursPerDay: String(emp.defaultHoursPerDay ?? 8),
        dailyTransportAllowance: String(emp.dailyTransportAllowance ?? 0),
        dailyMealAllowance: String(emp.dailyMealAllowance ?? 0),
        bankAccount: emp.bankAccount || '',
        status: emp.status || 'ACTIVE',
        joinDate: emp.joinDate ? emp.joinDate.slice(0, 10) : '',
        notes: emp.notes || '',
      });
    } else {
      setEmpForm(emptyEmployeeForm);
    }
    setEmpModal(true);
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmp(true);
    setEmployeeModalError('');
    try {
      const payload = {
        name: empForm.name,
        phone: empForm.phone,
        roleTitle: empForm.roleTitle,
        payRateType: empForm.payRateType,
        rateAmount: Number(empForm.rateAmount) || 0,
        defaultHoursPerDay: Number(empForm.defaultHoursPerDay) || 8,
        dailyTransportAllowance:
          empForm.payRateType === 'MONTHLY'
            ? Number(empForm.dailyTransportAllowance) || 0
            : 0,
        dailyMealAllowance:
          empForm.payRateType === 'MONTHLY' ? Number(empForm.dailyMealAllowance) || 0 : 0,
        bankAccount: empForm.bankAccount,
        status: empForm.status,
        joinDate: empForm.joinDate || null,
        notes: empForm.notes,
      };
      const isEdit = !!empForm.id;
      const res = await fetch(isEdit ? `/api/employees/${empForm.id}` : '/api/employees', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan');
      closeEmployeeModal();
      showFeedback('success', isEdit ? 'Karyawan diperbarui' : 'Karyawan ditambahkan');
      await fetchEmployees();
      if (activeTab === 'absensi') await fetchAttendance(attPeriod);
    } catch (err) {
      setEmployeeModalError(err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setSavingEmp(false);
    }
  };

  const deleteEmployee = async (id: string) => {
    if (!confirm('Hapus / nonaktifkan karyawan ini?')) return;
    const res = await guardedFetch(`/api/employees/${id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showFeedback('error', data?.error || 'Gagal menghapus');
      return;
    }
    showFeedback('success', data?.message || 'Karyawan dihapus');
    await fetchEmployees();
  };

  const upsertAttendance = async (
    employeeId: string,
    date: string,
    status: AttendanceStatus | '',
    hoursWorked?: number | null
  ) => {
    const res = await fetch('/api/attendance', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId,
        date,
        status: status || null,
        hoursWorked: status ? hoursWorked : null,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showFeedback('error', data?.error || 'Gagal menyimpan absensi');
      return;
    }
    setRecords((prev) => {
      const rest = prev.filter((r) => !(r.employeeId === employeeId && r.date === date));
      const updated = data.records?.[0] as AttendanceRecord | undefined;
      return updated ? [...rest, updated] : rest;
    });
  };

  const setAttendanceStatus = async (
    emp: Employee,
    date: string,
    status: AttendanceStatus | ''
  ) => {
    const current = recordMap.get(`${emp.id}:${date}`);
    const hours =
      status &&
      emp.payRateType === 'HOURLY' &&
      (status === 'PRESENT' || status === 'LATE')
        ? current?.hoursWorked ?? emp.defaultHoursPerDay
        : null;
    await upsertAttendance(emp.id, date, status, hours);
  };

  const markAllPresent = async (date: string) => {
    const items = attEmployees.map((emp) => ({
      employeeId: emp.id,
      date,
      status: 'PRESENT' as const,
      hoursWorked: emp.payRateType === 'HOURLY' ? emp.defaultHoursPerDay : null,
    }));
    const res = await fetch('/api/attendance', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showFeedback('error', data?.error || 'Gagal menandai hadir');
      return;
    }
    setRecords((prev) => {
      const rest = prev.filter((r) => r.date !== date);
      return [...rest, ...(data.records || [])];
    });
    showFeedback('success', `Semua karyawan ditandai hadir (${date.slice(8)})`);
  };

  const setHours = async (emp: Employee, date: string, hours: number) => {
    const current = recordMap.get(`${emp.id}:${date}`);
    const status = (current?.status as AttendanceStatus) || 'PRESENT';
    await upsertAttendance(emp.id, date, status, hours);
  };

  const generateRun = async () => {
    setSavingRun(true);
    try {
      const res = await fetch('/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period: genPeriod,
          payDate: `${genPeriod}-28`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 409 && data?.runId) {
          await openRun(data.runId);
          showFeedback('error', data.error);
          return;
        }
        throw new Error(data?.error || 'Gagal membuat gajian');
      }
      showFeedback('success', `Draft gajian ${formatPeriod(genPeriod)} dibuat`);
      await fetchRuns();
      setSelectedRun(data);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Gagal membuat gajian');
    } finally {
      setSavingRun(false);
    }
  };

  const openRun = async (id: string) => {
    const res = await fetch(`/api/payroll/${id}`);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showFeedback('error', data?.error || 'Gagal memuat detail');
      return;
    }
    setSelectedRun(data);
  };

  const deleteRun = async (id: string, status: string) => {
    const msg =
      status === 'PAID'
        ? 'Batalkan gajian yang sudah dibayar? Transaksi pengeluaran terkait akan dihapus.'
        : 'Hapus draft gajian ini?';
    if (!confirm(msg)) return;
    const res = await guardedFetch(`/api/payroll/${id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      showFeedback('error', data?.error || 'Gagal menghapus');
      return;
    }
    setSelectedRun(null);
    showFeedback('success', status === 'PAID' ? 'Gajian dibatalkan' : 'Draft dihapus');
    await fetchRuns();
  };

  const openLineEditor = (item: PayrollItem) => {
    setFeedback(null);
    setLineModalError('');
    setLineModal(item);
    setLineDrafts(item.lines.map((l) => ({ ...l })));
    setEarnedDraft(String(item.earnedAmount));
  };

  const saveLines = async () => {
    if (!selectedRun || !lineModal) return;
    setSavingRun(true);
    setLineModalError('');
    try {
      const res = await fetch(`/api/payroll/${selectedRun.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              id: lineModal.id,
              earnedAmount: Number(earnedDraft) || 0,
              lines: lineDrafts,
            },
          ],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan');
      setSelectedRun(data);
      closeLineModal();
      showFeedback('success', 'Item gaji diperbarui');
      await fetchRuns();
    } catch (err) {
      setLineModalError(err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setSavingRun(false);
    }
  };

  const payRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRun) return;
    setSavingRun(true);
    setPayModalError('');
    try {
      const res = await guardedFetch(`/api/payroll/${selectedRun.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal membayar gaji');
      setSelectedRun(data);
      closePayModal();
      showFeedback('success', 'Gaji berhasil dibayar dan dicatat sebagai pengeluaran');
      await fetchRuns();
    } catch (err) {
      setPayModalError(err instanceof Error ? err.message : 'Gagal membayar');
    } finally {
      setSavingRun(false);
    }
  };

  const downloadPayslip = async (item: PayrollItem) => {
    if (!selectedRun) return;
    let settings = payslipSettings;
    if (!settings) {
      try {
        const res = await fetch('/api/payroll/settings');
        const data = await res.json().catch(() => null);
        if (res.ok && data) {
          applyPayslipSettings(data as PayslipSettings);
          settings = data as PayslipSettings;
        }
      } catch {
        /* ignore — slip still downloads without contact info */
      }
    }
    const { exportPayslipPdf } = await import('@/lib/payroll-payslip');
    await exportPayslipPdf({
      companyName: settings?.name || companyName,
      companyAddress: settings?.address || null,
      companyPhone: settings?.phone || null,
      companyLogoUrl: settings?.logo || null,
      signatureUrl: settings?.payslipSignature || null,
      signerName: settings?.payslipSignerName || null,
      primaryColor: settings?.payslipPrimaryColor || '#0f172a',
      accentColor: settings?.payslipAccentColor || '#0d9488',
      employeeName: item.employee.name,
      roleTitle: item.employee.roleTitle,
      period: selectedRun.period,
      payDate: selectedRun.payDate,
      payRateType: item.payRateType,
      rateAmount: item.rateAmount,
      attendanceDays: item.attendanceDays,
      absentDays: item.absentDays,
      hoursWorked: item.hoursWorked,
      earnedAmount: item.earnedAmount,
      lines: item.lines,
      grossAmount: item.grossAmount,
      deductionTotal: item.deductionTotal,
      netAmount: item.netAmount,
      status: selectedRun.status,
    });
  };

  const onLogoPicked = (file: File | null) => {
    if (!file) return;
    setLogoFile(file);
    setRemoveLogo(false);
    const url = URL.createObjectURL(file);
    setLogoPreview(url);
  };

  const onSignaturePicked = (file: File | null) => {
    if (!file) return;
    setSignatureFile(file);
    setRemoveSignature(false);
    const url = URL.createObjectURL(file);
    setSignaturePreview(url);
  };

  const clearLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(true);
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const clearSignature = () => {
    setSignatureFile(null);
    setSignaturePreview(null);
    setRemoveSignature(true);
    if (signatureInputRef.current) signatureInputRef.current.value = '';
  };

  const savePayslipSettings = async () => {
    if (!isOwnerOrAdmin) {
      showFeedback('error', 'Hanya Admin/Owner yang dapat mengubah pengaturan');
      return;
    }
    setSavingSettings(true);
    try {
      const formData = new FormData();
      formData.set('name', companyNameDraft);
      formData.set('phone', companyPhoneDraft);
      formData.set('address', companyAddressDraft);
      formData.set('payslipSignerName', signerNameDraft);
      formData.set('payslipPrimaryColor', primaryColorDraft);
      formData.set('payslipAccentColor', accentColorDraft);
      if (logoFile) formData.set('logo', logoFile);
      if (removeLogo) formData.set('removeLogo', 'true');
      if (signatureFile) formData.set('signature', signatureFile);
      if (removeSignature) formData.set('removeSignature', 'true');

      const res = await guardedFetch('/api/payroll/settings', {
        method: 'PUT',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan pengaturan');
      applyPayslipSettings(data as PayslipSettings);
      await updateSession({});
      showFeedback('success', 'Pengaturan slip gaji disimpan');
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setSavingSettings(false);
    }
  };

  if (sessionStatus === 'loading' || isLoading) {
    return <div className="page-subtitle">Memuat…</div>;
  }

  if (!capabilitiesLoading && !canUsePayroll) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Gaji Karyawan</h1>
            <p className="page-subtitle">Kelola karyawan, absensi, dan slip gaji</p>
          </div>
        </div>
        <UpgradePrompt message="Fitur gaji karyawan belum aktif pada plan ini. Upgrade ke plan yang menyediakan akses untuk mengelola karyawan, absensi, penggajian, dan slip gaji PDF." />
        <div className="glass-card feature-locked-preview">
          <div className="feature-locked-preview-icon" aria-hidden="true">
            <Users size={28} />
          </div>
          <h2>Kelola gaji karyawan dari satu tempat</h2>
          <p>
            Catat data karyawan, absensi harian, hitung gaji bulanan secara otomatis, lalu
            unduh slip gaji PDF siap cetak untuk setiap karyawan.
          </p>
          <ul>
            <li>Data karyawan (bulanan, harian, atau per jam)</li>
            <li>Absensi & tunjangan harian (transport / makan)</li>
            <li>Generate gajian + unduh slip gaji PDF (A5)</li>
            <li>Logo & tanda tangan perusahaan di slip gaji</li>
          </ul>
        </div>
      </div>
    );
  }

  const dayHeaders = calendarDays;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Gaji Karyawan</h1>
          <p className="page-subtitle">Karyawan, absensi, gajian bulanan, dan slip gaji</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: 16 }}
        >
          {feedback.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: 24 }}>
        <button
          type="button"
          className={`tab ${activeTab === 'karyawan' ? 'active' : ''}`}
          onClick={() => switchTab('karyawan')}
        >
          <Users size={16} style={{ marginRight: 6 }} /> Karyawan
        </button>
        <button
          type="button"
          className={`tab ${activeTab === 'absensi' ? 'active' : ''}`}
          onClick={() => switchTab('absensi')}
        >
          <CalendarCheck size={16} style={{ marginRight: 6 }} /> Absensi
        </button>
        <button
          type="button"
          className={`tab ${activeTab === 'gajian' ? 'active' : ''}`}
          onClick={() => switchTab('gajian')}
        >
          <Wallet size={16} style={{ marginRight: 6 }} /> Gajian
        </button>
        <button
          type="button"
          className={`tab ${activeTab === 'pengaturan' ? 'active' : ''}`}
          onClick={() => switchTab('pengaturan')}
        >
          <Settings size={16} style={{ marginRight: 6 }} /> Pengaturan
        </button>
      </div>

      {activeTab === 'karyawan' && (
        <div>
          <DashboardHeaderActions>
            <button type="button" className="btn btn-primary" onClick={() => openEmpModal()}>
              <Plus size={18} />{' '}
              <span className="dashboard-header-action-label" data-mobile-label="Tambah">
                Tambah Karyawan
              </span>
            </button>
          </DashboardHeaderActions>
          <div className="glass-card" style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Jabatan</th>
                  <th>Rate</th>
                  <th>Nominal</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.name}</div>
                      {emp.phone && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {emp.phone}
                        </div>
                      )}
                    </td>
                    <td>{emp.roleTitle || '—'}</td>
                    <td>{payRateTypeLabel(emp.payRateType)}</td>
                    <td className="currency">
                      <div>{formatCurrency(emp.rateAmount)}</div>
                      {emp.payRateType === 'MONTHLY' &&
                        ((emp.dailyTransportAllowance ?? 0) > 0 ||
                          (emp.dailyMealAllowance ?? 0) > 0) && (
                          <div
                            style={{
                              fontSize: '0.7rem',
                              color: 'var(--text-secondary)',
                              marginTop: 2,
                              fontWeight: 400,
                            }}
                          >
                            {[
                              (emp.dailyTransportAllowance ?? 0) > 0
                                ? `Transport ${formatCurrency(emp.dailyTransportAllowance ?? 0)}/hr`
                                : null,
                              (emp.dailyMealAllowance ?? 0) > 0
                                ? `Makan ${formatCurrency(emp.dailyMealAllowance ?? 0)}/hr`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                    </td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          background:
                            emp.status === 'ACTIVE'
                              ? 'rgba(16,185,129,0.15)'
                              : 'rgba(107,114,128,0.15)',
                          color:
                            emp.status === 'ACTIVE' ? 'var(--emerald)' : 'var(--text-muted)',
                        }}
                      >
                        {emp.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn-ghost" onClick={() => openEmpModal(emp)}>
                        <Edit2 size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => deleteEmployee(emp.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
                {employees.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <div className="empty-state" style={{ padding: 32 }}>
                        Belum ada karyawan. Tambah karyawan untuk mulai absensi & gajian.
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'absensi' && (
        <div>
          <div className="att-toolbar">
            <input
              type="month"
              className="form-input"
              value={attPeriod}
              onChange={(e) => setAttPeriod(e.target.value)}
              style={{ maxWidth: 180 }}
            />
            <div className="att-legend att-legend--text">
              Klik kotak untuk pilih status · · Kosong · H Hadir · T Telat · I Izin · S Sakit · A
              Absen · kolom merah = Minggu · ring abu = hari ini
            </div>
            <div className="att-legend att-legend--chips" aria-label="Keterangan status">
              {ATTENDANCE_OPTIONS.map((opt) => {
                const c = statusColor(opt.value);
                return (
                  <span
                    key={opt.value || 'empty'}
                    className="att-legend-chip"
                    style={{ background: c.bg, color: c.color }}
                  >
                    <strong>{opt.short}</strong> {opt.label}
                  </span>
                );
              })}
              <span className="att-legend-chip att-legend-chip--sunday">Mg Minggu</span>
              <span className="att-legend-chip att-legend-chip--today">Hari ini</span>
            </div>
          </div>

          {attLoading ? (
            <div className="page-subtitle">Memuat absensi…</div>
          ) : attEmployees.length === 0 ? (
            <div className="empty-state glass-card" style={{ padding: 40 }}>
              Belum ada karyawan aktif.
            </div>
          ) : (
            <>
              {!isMobileAtt ? (
              <div className="att-desktop glass-card" style={{ overflowX: 'auto', overflowY: 'visible' }}>
                <table className="data-table" style={{ minWidth: 600 + dayHeaders.length * 48 }}>
                  <thead>
                    <tr>
                      <th
                        style={{
                          position: 'sticky',
                          left: 0,
                          background: 'var(--bg-secondary)',
                          zIndex: 1,
                        }}
                      >
                        Karyawan
                      </th>
                      {dayHeaders.map((d) => {
                        const sunday = isSundayDate(d);
                        const today = isTodayDate(d);
                        return (
                          <th
                            key={d}
                            className={today ? 'att-desktop-th--today' : undefined}
                            style={{
                              textAlign: 'center',
                              minWidth: 44,
                              padding: '8px 4px',
                              background: today
                                ? 'rgba(107,114,128,0.14)'
                                : sunday
                                  ? 'rgba(244,63,94,0.12)'
                                  : undefined,
                            }}
                          >
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{
                                fontSize: '0.75rem',
                                padding: 2,
                                color: today
                                  ? 'var(--text-secondary)'
                                  : sunday
                                    ? 'var(--rose)'
                                    : undefined,
                                fontWeight: today || sunday ? 700 : undefined,
                              }}
                              title={
                                today
                                  ? 'Hari ini — tandai semua hadir'
                                  : sunday
                                    ? 'Minggu — tandai semua hadir (lembur)'
                                    : 'Tandai semua hadir'
                              }
                              onClick={() => markAllPresent(d)}
                            >
                              {d.slice(8)}
                              {today ? (
                                <span
                                  style={{ display: 'block', fontSize: '0.55rem', opacity: 0.9 }}
                                >
                                  Hari ini
                                </span>
                              ) : sunday ? (
                                <span
                                  style={{ display: 'block', fontSize: '0.55rem', opacity: 0.85 }}
                                >
                                  Mg
                                </span>
                              ) : null}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {attEmployees.map((emp) => (
                      <tr key={emp.id}>
                        <td
                          style={{
                            position: 'sticky',
                            left: 0,
                            background: 'var(--bg-card, var(--bg-secondary))',
                            zIndex: 1,
                            minWidth: 140,
                          }}
                        >
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{emp.name}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            {payRateTypeLabel(emp.payRateType)}
                          </div>
                        </td>
                        {dayHeaders.map((d) => {
                          const cellKey = `${emp.id}:${d}`;
                          const sunday = isSundayDate(d);
                          const today = isTodayDate(d);
                          return (
                            <td
                              key={d}
                              style={{
                                textAlign: 'center',
                                padding: 4,
                                verticalAlign: 'top',
                                position: 'relative',
                                background: today
                                  ? 'rgba(107,114,128,0.08)'
                                  : sunday
                                    ? 'rgba(244,63,94,0.06)'
                                    : undefined,
                              }}
                            >
                              <AttendanceDayCell
                                emp={emp}
                                date={d}
                                record={recordMap.get(cellKey)}
                                isOpen={openAttCell === cellKey}
                                menuPos={attMenuPos}
                                triggerRef={attTriggerRef}
                                menuRef={attMenuRef}
                                onToggleOpen={(rect) => openAttMenuForCell(cellKey, rect)}
                                onCloseMenu={closeAttMenu}
                                onSelectStatus={setAttendanceStatus}
                                onHoursChange={setHours}
                                size="sm"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              ) : (
              <div className="att-mobile">
                <div className="att-mobile-markall">
                  <div className="att-mobile-markall__label">Tandai semua hadir</div>
                  <div className="att-mobile-markall__strip">
                    {dayHeaders.map((d) => {
                      const sunday = isSundayDate(d);
                      const today = isTodayDate(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          className={[
                            'att-mobile-markall__day',
                            sunday ? 'is-sunday' : '',
                            today ? 'is-today' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          title={
                            today
                              ? 'Hari ini — tandai semua hadir'
                              : sunday
                                ? 'Minggu — tandai semua hadir (lembur)'
                                : 'Tandai semua hadir'
                          }
                          onClick={() => markAllPresent(d)}
                        >
                          {d.slice(8)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="att-mobile-list">
                  {attEmployees.map((emp) => (
                    <div key={emp.id} className="att-mobile-card glass-card">
                      <div className="att-mobile-card__head">
                        <div className="att-mobile-card__name">{emp.name}</div>
                        <div className="att-mobile-card__meta">
                          {payRateTypeLabel(emp.payRateType)}
                        </div>
                      </div>
                      <div className="att-mobile-grid">
                        {dayHeaders.map((d) => {
                          const cellKey = `${emp.id}:${d}`;
                          return (
                            <AttendanceDayCell
                              key={d}
                              emp={emp}
                              date={d}
                              record={recordMap.get(cellKey)}
                              isOpen={openAttCell === cellKey}
                              menuPos={attMenuPos}
                              triggerRef={attTriggerRef}
                              menuRef={attMenuRef}
                              onToggleOpen={(rect) => openAttMenuForCell(cellKey, rect)}
                              onCloseMenu={closeAttMenu}
                              onSelectStatus={setAttendanceStatus}
                              onHoursChange={setHours}
                              size="md"
                              showDayLabel
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'gajian' && (
        <div>
          <div
            style={{
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginBottom: 16,
            }}
          >
            <input
              type="month"
              className="form-input"
              value={genPeriod}
              onChange={(e) => setGenPeriod(e.target.value)}
              style={{ maxWidth: 180 }}
            />
            <DashboardHeaderActions>
              <button
                type="button"
                className="btn btn-primary"
                onClick={generateRun}
                disabled={savingRun}
              >
                <Plus size={18} />{' '}
                <span className="dashboard-header-action-label" data-mobile-label="Buat Draft">
                  Buat Draft Gajian
                </span>
              </button>
            </DashboardHeaderActions>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 16,
            }}
          >
            <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '14px 16px',
                  borderBottom: '1px solid var(--border)',
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Periode
              </div>
              {runs.length === 0 && (
                <div className="empty-state" style={{ padding: 24 }}>
                  Belum ada gajian
                </div>
              )}
              {runs.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => openRun(run.id)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '14px 16px',
                    border: 'none',
                    borderBottom: '1px solid var(--border)',
                    background:
                      selectedRun?.id === run.id ? 'var(--surface-hover)' : 'transparent',
                    cursor: 'pointer',
                    color: 'inherit',
                    boxShadow:
                      selectedRun?.id === run.id
                        ? 'inset 3px 0 0 var(--emerald)'
                        : 'none',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontWeight: 600 }}>{formatPeriod(run.period)}</span>
                    {runStatusBadge(run.status)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {run.itemCount} karyawan · {formatCurrency(run.totalNet)}
                  </div>
                </button>
              ))}
            </div>

            <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
              {!selectedRun ? (
                <div className="empty-state" style={{ padding: 40 }}>
                  Pilih periode gajian atau buat draft baru
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                      alignItems: 'flex-start',
                      padding: '16px 20px',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <h3 style={{ margin: 0, fontSize: '1.125rem' }}>
                          {formatPeriod(selectedRun.period)}
                        </h3>
                        {runStatusBadge(selectedRun.status)}
                      </div>
                      <div style={{ marginTop: 8, fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                        Total netto{' '}
                        <strong
                          className="currency"
                          style={{ fontSize: '1rem', color: 'var(--text-primary)' }}
                        >
                          {formatCurrency(selectedRun.totalNet)}
                        </strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {selectedRun.status === 'DRAFT' && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setPayForm({
                              accountId: accounts[0]?.id || '',
                              allocationCategoryId: accounts[0]
                                ? autoPocketId(accounts[0].id)
                                : '',
                              payDate: selectedRun.payDate
                                ? selectedRun.payDate.slice(0, 10)
                                : new Date().toISOString().slice(0, 10),
                            });
                            setFeedback(null);
                            setPayModalError('');
                            setPayModal(true);
                          }}
                        >
                          <CreditCard size={16} /> Bayar
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => deleteRun(selectedRun.id, selectedRun.status)}
                      >
                        <Trash2 size={16} />{' '}
                        {selectedRun.status === 'PAID' ? 'Batalkan' : 'Hapus'}
                      </button>
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto', padding: '0 4px 8px' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Karyawan</th>
                          <th>Rate</th>
                          <th>Unit</th>
                          <th>Earned</th>
                          <th>Netto</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {selectedRun.items.map((item) => {
                          const allowanceTotal = item.lines
                            .filter((l) => l.kind === 'ALLOWANCE')
                            .reduce((s, l) => s + l.amount, 0);
                          const deductionTotal = item.lines
                            .filter((l) => l.kind === 'DEDUCTION')
                            .reduce((s, l) => s + l.amount, 0);
                          return (
                          <tr key={item.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{item.employee.name}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                {item.employee.roleTitle || '—'}
                              </div>
                            </td>
                            <td>
                              {payRateTypeLabel(item.payRateType)}
                              <div style={{ fontSize: '0.75rem' }} className="currency">
                                {formatCurrency(item.rateAmount)}
                              </div>
                            </td>
                            <td style={{ fontSize: '0.8rem' }}>
                              {item.payRateType === 'HOURLY'
                                ? `${item.hoursWorked} jam`
                                : `${item.attendanceDays} hari`}
                              {item.absentDays > 0 && (
                                <div style={{ color: 'var(--rose)' }}>
                                  Absen {item.absentDays}
                                </div>
                              )}
                            </td>
                            <td className="currency">
                              <div>{formatCurrency(item.earnedAmount)}</div>
                              {(allowanceTotal > 0 || deductionTotal > 0) && (
                                <div
                                  style={{
                                    fontSize: '0.7rem',
                                    color: 'var(--text-secondary)',
                                    marginTop: 2,
                                    fontWeight: 400,
                                  }}
                                >
                                  {[
                                    allowanceTotal > 0
                                      ? `+${formatCurrency(allowanceTotal)}`
                                      : null,
                                    deductionTotal > 0
                                      ? `−${formatCurrency(deductionTotal)}`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="currency" style={{ fontWeight: 700 }}>
                              {formatCurrency(item.netAmount)}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {selectedRun.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  className="btn-ghost"
                                  onClick={() => openLineEditor(item)}
                                  title="Edit tunjangan/potongan"
                                >
                                  <Edit2 size={16} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={() => downloadPayslip(item)}
                                title="Unduh slip gaji"
                              >
                                <Download size={16} />
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'pengaturan' && (
        <div style={{ maxWidth: 1280 }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 6 }}>
            Pengaturan slip gaji
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 24 }}>
            Logo dan tanda tangan akan ditampilkan saat mengunduh slip gaji (PDF A5).
          </p>

          {settingsLoading && !payslipSettings ? (
            <p className="page-subtitle">Memuat pengaturan…</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void savePayslipSettings();
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: 28,
                  alignItems: 'start',
                }}
              >
                <div className="glass-card-static" style={{ padding: 20, display: 'grid', gap: 14 }}>
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>Informasi & aset slip</h3>
                  <div className="form-group" style={{ marginTop: 0 }}>
                    <label className="form-label">Informasi perusahaan pada slip</label>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 12px' }}>
                      Atur identitas yang tampil di bagian atas slip gaji.
                    </p>
                    <div style={{ display: 'grid', gap: 12 }}>
                      <input
                        type="text"
                        className="form-input"
                        value={payslipCompanyName(companyNameDraft)}
                        disabled={!isOwnerOrAdmin}
                        placeholder="Nama perusahaan"
                        maxLength={160}
                        onChange={(e) => setCompanyNameDraft(e.target.value)}
                      />
                      <input
                        type="text"
                        className="form-input"
                        value={companyPhoneDraft}
                        disabled={!isOwnerOrAdmin}
                        placeholder="Nomor telepon"
                        maxLength={40}
                        onChange={(e) => setCompanyPhoneDraft(e.target.value)}
                      />
                      <textarea
                        className="form-input"
                        value={companyAddressDraft}
                        disabled={!isOwnerOrAdmin}
                        placeholder="Alamat perusahaan"
                        maxLength={500}
                        rows={3}
                        onChange={(e) => setCompanyAddressDraft(e.target.value)}
                      />
                    </div>
                  </div>

                  <div
                    className="form-group"
                    style={{
                      marginTop: 0,
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <label className="form-label">Logo perusahaan</label>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                      <div
                        style={{
                          width: 72,
                          height: 72,
                          borderRadius: 14,
                          background: 'var(--surface, var(--bg-secondary))',
                          border: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {logoPreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={logoPreview} alt="Preview logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <ImageIcon size={28} />
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 180 }}>
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={!isOwnerOrAdmin}
                          style={{ display: 'none' }}
                          onChange={(e) => onLogoPicked(e.target.files?.[0] || null)}
                        />
                        <button type="button" className="btn btn-secondary btn-sm" disabled={!isOwnerOrAdmin} onClick={() => logoInputRef.current?.click()}>
                          <Upload size={16} /> {logoPreview ? 'Ganti Logo' : 'Upload Logo'}
                        </button>
                        {logoPreview && isOwnerOrAdmin && (
                          <button type="button" className="btn-ghost" style={{ color: 'var(--rose)', justifyContent: 'flex-start' }} onClick={clearLogo}>
                            Hapus Logo
                          </button>
                        )}
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                          JPG, PNG, WEBP, atau GIF. Maksimal 2MB.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    className="form-group"
                    style={{
                      marginTop: 0,
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <label className="form-label">Tanda tangan</label>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                      <div
                        style={{
                          width: 140,
                          height: 72,
                          borderRadius: 14,
                          background: '#ffffff',
                          border: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          color: 'var(--text-secondary)',
                          padding: 8,
                        }}
                      >
                        {signaturePreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={signaturePreview} alt="Preview tanda tangan" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <PenLine size={28} color="#64748b" />
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 180 }}>
                        <input
                          ref={signatureInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={!isOwnerOrAdmin}
                          style={{ display: 'none' }}
                          onChange={(e) => onSignaturePicked(e.target.files?.[0] || null)}
                        />
                        <button type="button" className="btn btn-secondary btn-sm" disabled={!isOwnerOrAdmin} onClick={() => signatureInputRef.current?.click()}>
                          <Upload size={16} /> {signaturePreview ? 'Ganti Tanda Tangan' : 'Upload Tanda Tangan'}
                        </button>
                        {signaturePreview && isOwnerOrAdmin && (
                          <button type="button" className="btn-ghost" style={{ color: 'var(--rose)', justifyContent: 'flex-start' }} onClick={clearSignature}>
                            Hapus Tanda Tangan
                          </button>
                        )}
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                          Disarankan PNG transparan. Maksimal 2MB.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    className="form-group"
                    style={{
                      marginTop: 0,
                      padding: 12,
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    <label className="form-label">
                      Nama penandatangan <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={signerNameDraft}
                      disabled={!isOwnerOrAdmin}
                      placeholder="Contoh: Budi Santoso"
                      onChange={(e) => setSignerNameDraft(e.target.value)}
                    />
                  </div>
                </div>

                <div className="glass-card-static" style={{ padding: 20, display: 'grid', gap: 14 }}>
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>Tema & preview slip</h3>
                  <div className="form-group" style={{ marginTop: 0 }}>
                    <label className="form-label">Tema warna slip gaji</label>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 12px' }}>
                      Pilih preset atau sesuaikan warna brand perusahaan. Warna ini dipakai pada header, garis aksen, tabel, dan panel gaji bersih.
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                      {PAYSLIP_COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={!isOwnerOrAdmin}
                          onClick={() => {
                            setPrimaryColorDraft(preset.primary);
                            setAccentColorDraft(preset.accent);
                          }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
                        >
                          <span style={{ width: 14, height: 14, borderRadius: 999, background: preset.primary, border: `3px solid ${preset.accent}` }} />
                          {preset.name}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                        <input type="color" value={primaryColorDraft} disabled={!isOwnerOrAdmin} onChange={(e) => setPrimaryColorDraft(e.target.value)} />
                        Warna utama
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                        <input type="color" value={accentColorDraft} disabled={!isOwnerOrAdmin} onChange={(e) => setAccentColorDraft(e.target.value)} />
                        Warna aksen
                      </label>
                    </div>
                  </div>

                  <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', background: '#fff', color: '#0f172a', boxShadow: '0 12px 28px rgba(15,23,42,0.16)' }}>
                    <div style={{ background: primaryColorDraft, borderBottom: `5px solid ${accentColorDraft}`, padding: '22px 20px 18px', color: isLightHex(primaryColorDraft) ? '#0f172a' : '#fff' }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        {logoPreview ? <img src={logoPreview} alt="" style={{ width: 48, height: 48, objectFit: 'contain' }} /> : <div style={{ width: 48, height: 48, borderRadius: 10, background: 'rgba(128,128,128,0.16)' }} />}
                        <div>
                          <strong style={{ display: 'block', fontSize: '1rem' }}>{payslipCompanyName(companyNameDraft) || 'Nama Perusahaan'}</strong>
                          <small style={{ display: 'block', opacity: 0.8, marginTop: 3 }}>{companyAddressDraft || 'Alamat perusahaan'}{companyPhoneDraft ? ` | Telp. ${companyPhoneDraft}` : ''}</small>
                        </div>
                      </div>
                    </div>
                    <div style={{ padding: '18px 20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                        <div><strong style={{ fontSize: '1.1rem' }}>SLIP GAJI</strong><small style={{ display: 'block', color: '#64748b', marginTop: 4 }}>Agustus 2026 · Tanggal bayar</small></div>
                        <span style={{ background: '#e2e8f0', color: '#475569', borderRadius: 6, padding: '4px 8px', fontSize: 10, fontWeight: 700 }}>DRAFT</span>
                      </div>
                      <div style={{ background: '#f8fafc', borderRadius: 8, padding: '12px 14px', marginBottom: 14 }}><strong style={{ display: 'block', fontSize: '0.9rem' }}>Nama Karyawan</strong><small style={{ color: '#64748b' }}>Jabatan · Bulanan</small></div>
                      <div style={{ display: 'grid', gap: 7, fontSize: 11 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Kehadiran</span><span style={{ color: '#64748b' }}>22 hari hadir</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Upah pokok</span><strong>Rp 5.000.000</strong></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tunjangan</span><strong>Rp 500.000</strong></div>
                        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 3, display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}><span>Penghasilan kotor</span><span>Rp 5.500.000</span></div>
                      </div>
                      <div style={{ marginTop: 16, background: isLightHex(primaryColorDraft) ? '#0f172a' : primaryColorDraft, borderRadius: 9, padding: '13px 15px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, opacity: 0.78 }}>GAJI BERSIH</span><strong style={{ fontSize: '1.15rem' }}>Rp 5.130.000</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', textAlign: 'right', marginTop: 20, fontSize: 10, color: '#64748b' }}>
                        <div><div>Mengetahui,</div><div style={{ height: 32 }} /> <strong style={{ color: '#0f172a' }}>{signerNameDraft || 'Nama Penandatangan'}</strong></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <DashboardHeaderActions>
                <button type="submit" className="btn btn-primary" disabled={!isOwnerOrAdmin || savingSettings}>
                  <Save size={18} />{' '}
                  <span className="dashboard-header-action-label" data-mobile-label={savingSettings ? 'Menyimpan…' : 'Simpan'}>
                    {savingSettings ? 'Menyimpan…' : 'Simpan Pengaturan'}
                  </span>
                </button>
              </DashboardHeaderActions>
              {!isOwnerOrAdmin && (
                <p style={{ fontSize: '0.8125rem', color: 'var(--amber)', marginTop: 8 }}>
                  Hanya Admin/Owner yang dapat mengubah pengaturan.
                </p>
              )}
            </form>
          )}
        </div>
      )}
      {/* Employee modal */}
      {empModal && (
        <div className="modal-overlay" onClick={closeEmployeeModal}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 520 }}
          >
            <div className="modal-header">
              <h2>{empForm.id ? 'Edit Karyawan' : 'Tambah Karyawan'}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closeEmployeeModal}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={saveEmployee}>
              <div className="modal-body">
                <ModalErrorAlert error={employeeModalError} />
                <div className="form-group">
                  <label className="form-label">Nama</label>
                  <input
                    className="form-input"
                    required
                    value={empForm.name}
                    onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Jabatan</label>
                  <input
                    className="form-input"
                    value={empForm.roleTitle}
                    onChange={(e) => setEmpForm({ ...empForm, roleTitle: e.target.value })}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label">Tipe rate</label>
                    <select
                      className="form-input"
                      value={empForm.payRateType}
                      onChange={(e) =>
                        setEmpForm({
                          ...empForm,
                          payRateType: e.target.value as PayRateType,
                        })
                      }
                    >
                      <option value="MONTHLY">Bulanan</option>
                      <option value="DAILY">Harian</option>
                      <option value="HOURLY">Per jam</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">{rateAmountLabel(empForm.payRateType)}</label>
                    <CurrencyInput
                      value={empForm.rateAmount}
                      onValueChange={(v) => setEmpForm({ ...empForm, rateAmount: v })}
                    />
                  </div>
                </div>
                {empForm.payRateType === 'HOURLY' && (
                  <div className="form-group">
                    <label className="form-label">Jam default / hari</label>
                    <input
                      type="number"
                      className="form-input"
                      min={1}
                      max={24}
                      step={0.5}
                      value={empForm.defaultHoursPerDay}
                      onChange={(e) =>
                        setEmpForm({ ...empForm, defaultHoursPerDay: e.target.value })
                      }
                    />
                  </div>
                )}
                {empForm.payRateType === 'MONTHLY' && (
                  <>
                    <div
                      style={{
                        fontSize: '0.8125rem',
                        fontWeight: 500,
                        color: 'var(--text-secondary)',
                        paddingTop: 4,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      Tunjangan harian
                      <span className="form-label-optional">opsional · × hari hadir</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div className="form-group">
                        <label className="form-label">Transport / hari (Rp)</label>
                        <CurrencyInput
                          value={empForm.dailyTransportAllowance}
                          onValueChange={(v) =>
                            setEmpForm({ ...empForm, dailyTransportAllowance: v })
                          }
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Makan / hari (Rp)</label>
                        <CurrencyInput
                          value={empForm.dailyMealAllowance}
                          onValueChange={(v) =>
                            setEmpForm({ ...empForm, dailyMealAllowance: v })
                          }
                        />
                      </div>
                    </div>
                  </>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label">Telepon</label>
                    <input
                      className="form-input"
                      value={empForm.phone}
                      onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <select
                      className="form-input"
                      value={empForm.status}
                      onChange={(e) => setEmpForm({ ...empForm, status: e.target.value })}
                    >
                      <option value="ACTIVE">Aktif</option>
                      <option value="INACTIVE">Nonaktif</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    No. rekening<span className="form-label-optional">opsional</span>
                  </label>
                  <input
                    className="form-input"
                    value={empForm.bankAccount}
                    onChange={(e) => setEmpForm({ ...empForm, bankAccount: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Catatan</label>
                  <textarea
                    className="form-input"
                    rows={2}
                    value={empForm.notes}
                    onChange={(e) => setEmpForm({ ...empForm, notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeEmployeeModal}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEmp}>
                  <Save size={16} /> {savingEmp ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay modal */}
      {payModal && selectedRun && (
        <div className="modal-overlay" onClick={closePayModal}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 440 }}
          >
            <div className="modal-header">
              <h2>Bayar Gaji · {formatPeriod(selectedRun.period)}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closePayModal}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={payRun}>
              <div className="modal-body">
                <ModalErrorAlert error={payModalError} />
                <div className="form-group">
                  <label className="form-label">Total yang dibayar</label>
                  <div
                    className="currency"
                    style={{
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {formatCurrency(selectedRun.totalNet)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Tiap karyawan dicatat sebagai 1 pengeluaran kategori Gaji Karyawan
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Tanggal bayar</label>
                  <input
                    type="date"
                    className="form-input"
                    required
                    value={payForm.payDate}
                    onChange={(e) => setPayForm({ ...payForm, payDate: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Rekening sumber</label>
                  <select
                    className="form-input"
                    required
                    value={payForm.accountId}
                    onChange={(e) => {
                      const accountId = e.target.value;
                      setPayForm({
                        ...payForm,
                        accountId,
                        allocationCategoryId: autoPocketId(accountId),
                      });
                    }}
                  >
                    <option value="">Pilih rekening</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                {pocketsForAccount(payForm.accountId).length > 1 && (
                  <div className="form-group">
                    <label className="form-label">Kantong sumber</label>
                    <select
                      className="form-input"
                      required
                      value={payForm.allocationCategoryId}
                      onChange={(e) =>
                        setPayForm({ ...payForm, allocationCategoryId: e.target.value })
                      }
                    >
                      <option value="">Pilih kantong</option>
                      {pocketsForAccount(payForm.accountId).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closePayModal}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingRun}>
                  <CreditCard size={16} /> {savingRun ? 'Memproses…' : 'Bayar sekarang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Line editor modal */}
      {lineModal && (
        <div className="modal-overlay" onClick={closeLineModal}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 520 }}
          >
            <div className="modal-header">
              <h2>Edit gaji · {lineModal.employee.name}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closeLineModal}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <ModalErrorAlert error={lineModalError} />
              <div className="form-group">
                <label className="form-label">Upah pokok (earned)</label>
                <CurrencyInput value={earnedDraft} onValueChange={setEarnedDraft} />
              </div>
              <div className="form-group">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <label className="form-label" style={{ margin: 0 }}>
                    Tunjangan & potongan
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setLineDrafts([
                        ...lineDrafts,
                        { kind: 'ALLOWANCE', name: '', amount: 0 },
                      ])
                    }
                  >
                    <Plus size={14} /> Baris
                  </button>
                </div>
                {lineDrafts.map((line, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '100px 1fr 110px 36px',
                      gap: 8,
                      alignItems: 'center',
                    }}
                  >
                    <select
                      className="form-input"
                      value={line.kind}
                      onChange={(e) => {
                        const next = [...lineDrafts];
                        next[idx] = {
                          ...next[idx],
                          kind: e.target.value as 'ALLOWANCE' | 'DEDUCTION',
                        };
                        setLineDrafts(next);
                      }}
                    >
                      <option value="ALLOWANCE">Tunjangan</option>
                      <option value="DEDUCTION">Potongan</option>
                    </select>
                    <input
                      className="form-input"
                      placeholder="Nama (BPJS, Bonus…)"
                      value={line.name}
                      onChange={(e) => {
                        const next = [...lineDrafts];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setLineDrafts(next);
                      }}
                    />
                    <CurrencyInput
                      value={String(line.amount || '')}
                      onValueChange={(v) => {
                        const next = [...lineDrafts];
                        next[idx] = { ...next[idx], amount: Number(v) || 0 };
                        setLineDrafts(next);
                      }}
                    />
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ color: 'var(--rose)' }}
                      onClick={() => setLineDrafts(lineDrafts.filter((_, i) => i !== idx))}
                      aria-label="Hapus baris"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                {lineDrafts.length === 0 && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Belum ada baris tambahan
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={closeLineModal}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={saveLines}
                disabled={savingRun}
              >
                <Save size={16} /> {savingRun ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PayrollPage() {
  return (
    <Suspense fallback={<div className="page-subtitle">Memuat…</div>}>
      <PayrollPageInner />
    </Suspense>
  );
}
