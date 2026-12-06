'use server';

import Decimal from 'decimal.js';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import { getAccountingWorkspaceAction } from '@/app/actions/accounting';
import type { FiscalPeriodFilter } from '@/types/accounting';
import { getCashSessionStatusAction, CashSession } from '@/app/actions/cashRegister';
import { getAttendanceLogsAction } from '@/app/actions/attendance';
import { getExchangeRate } from '@/lib/core/currencyEngine';
import { ActionActor } from './entities';

export type AnalyticsPeriodType = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export interface AlertRow {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  category: string;
}

export interface PaymentMethodStat {
  method: string;
  amount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface SalesBucket {
  label: string;
  amount: number;
  count: number;
}

export interface TopProductStat {
  name: string;
  units: number;
  revenue: number;
  share: number;
}

export interface TopProfitableProductStat {
  name: string;
  units: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
}

export interface TopClientStat {
  id?: string;
  name: string;
  purchases: number;
  totalSpent: number;
}

export interface CategoryStat {
  name: string;
  count: number;
  totalCost: number;
  totalSale: number;
}

export interface DayOfWeekStat {
  dayIndex: number;
  dayName: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface PeakHourStat {
  hour: number;
  label: string;
  amount: number;
  count: number;
}

export interface AnalyticsDashboardMetrics {
  todayRevenue: number;
  todaySalesCount: number;
  todayAnnulledRevenue: number;
  todayAnnulledCount: number;
  todaySpent: number;
  todayPurchasesCount: number;
  periodSpent: number;
  periodPurchasesCount: number;
  periodInvoicesCount: number;
  validInvoicesCount: number;
  annulledRevenue: number;
  annulledCount: number;
  totalRevenue: number;
  pendingRevenue: number;
  pendingInvoicesCount: number;
  averageTicket: number;
  dailySalesAverage: number;
  activeDaysCount: number;
  peakDay: DayOfWeekStat | null;
  peakHour: PeakHourStat | null;
  dayOfWeekStats: DayOfWeekStat[];
  realCOGS: number;
  realGrossProfit: number;
  realGrossMarginPct: number;
  topProducts: TopProductStat[];
  topProfitableProducts: TopProfitableProductStat[];
  topClients: TopClientStat[];
  paymentMethods: PaymentMethodStat[];
  productsCount: number;
  totalInventoryCost: number;
  totalInventorySale: number;
  potentialGrossProfit: number;
  potentialGrossMarginPct: number;
  unassignedCostCount: number;
  lowStockAlerts: AlertRow[];
  categoryStats: CategoryStat[];
  clientsCount: number;
  activeClientsCount: number;
  totalCxC: number;
  totalCxP: number;
  cxcPercentage: number;
  cxpPercentage: number;
  openPOsCount: number;
  employeesCount: number;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  attendanceRate: number | null;
  periodAttendanceCount: number;
  buckets: SalesBucket[];
  recentInvoices: any[];
  // Métricas contables NIIF exactas para el período seleccionado
  niifRevenue: number;
  niifCogs: number;
  niifOperatingExpenses: number;
  netProfitAccounting: number;
  niifCxc: number;
  niifCxp: number;
  exchangeRate: number;
}

const CARACAS_TZ = 'America/Caracas';
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getCaracasDateParts(dateInput: Date | string): {
  ymd: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  dayIndex: number;
  shortLabel: string;
  monthLabel: string;
} | null {
  let normalizedInput: Date | string = dateInput;
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      // Fechas DATE puras ('YYYY-MM-DD') representan calendario local, no UTC 00:00:00Z (-1 día en -04:00)
      normalizedInput = `${trimmed}T12:00:00-04:00`;
    }
  }
  const d = typeof normalizedInput === 'string' ? new Date(normalizedInput) : normalizedInput;
  if (isNaN(d.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: CARACAS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const ymd = `${map.year}-${map.month}-${map.day}`;
  const dayIndex = WEEKDAY_TO_INDEX[map.weekday] ?? d.getDay();

  const shortMonth = new Intl.DateTimeFormat('es', { timeZone: CARACAS_TZ, month: 'short' }).format(d);
  const shortYear = String(year).slice(-2);

  return {
    ymd,
    year,
    month,
    day,
    hour,
    dayIndex,
    shortLabel: `${day} ${shortMonth}`,
    monthLabel: `${shortMonth} ${shortYear}`,
  };
}

function getPeriodDateBounds(
  period: AnalyticsPeriodType,
  customStart?: string,
  customEnd?: string
): { startYMD?: string; endYMD?: string; fiscalFilter: FiscalPeriodFilter } {
  const nowParts = getCaracasDateParts(new Date())!;
  if (period === 'today') {
    return {
      startYMD: nowParts.ymd,
      endYMD: nowParts.ymd,
      fiscalFilter: { preset: 'custom', startDate: nowParts.ymd, endDate: nowParts.ymd },
    };
  }
  if (period === 'week') {
    const weekAgo = new Date(Date.now() - 7 * 86400000);
    const startParts = getCaracasDateParts(weekAgo)!;
    return {
      startYMD: startParts.ymd,
      endYMD: nowParts.ymd,
      fiscalFilter: { preset: 'custom', startDate: startParts.ymd, endDate: nowParts.ymd },
    };
  }
  if (period === 'month') {
    const startYMD = `${nowParts.year}-${String(nowParts.month).padStart(2, '0')}-01`;
    return {
      startYMD,
      endYMD: nowParts.ymd,
      fiscalFilter: { preset: 'this_month', startDate: startYMD, endDate: nowParts.ymd },
    };
  }
  if (period === 'year') {
    const startYMD = `${nowParts.year}-01-01`;
    return {
      startYMD,
      endYMD: nowParts.ymd,
      fiscalFilter: { preset: 'this_year', startDate: startYMD, endDate: nowParts.ymd },
    };
  }
  if (period === 'custom') {
    return {
      startYMD: customStart || undefined,
      endYMD: customEnd || undefined,
      fiscalFilter: {
        preset: 'custom',
        startDate: customStart || undefined,
        endDate: customEnd || undefined,
      },
    };
  }
  return { fiscalFilter: { preset: 'all' } };
}

function resolveDocTimestamp(doc: any): string {
  const issue = doc?.issue_date ? String(doc.issue_date) : '';
  const created = doc?.created_at ? String(doc.created_at) : '';
  if (issue.length > 10) return issue;
  return created || issue;
}

function isDateInBounds(
  dateStr: string | null | undefined,
  startYMD?: string,
  endYMD?: string
): boolean {
  if (!dateStr) return false;
  const parts = getCaracasDateParts(dateStr);
  if (!parts) return false;
  if (startYMD && parts.ymd < startYMD) return false;
  if (endYMD && parts.ymd > endYMD) return false;
  return true;
}

function normalizeDocAmountUSD(doc: any, rawAmt: number, fallbackRate: number): number {
  const num = Number(rawAmt || 0);
  if (!Number.isFinite(num) || num === 0) return 0;
  const currency = String(doc?.currency || doc?.metadata?.currency || 'USD').toUpperCase();
  if (currency === 'VES' || currency === 'BS') {
    const docRate = Number(doc?.metadata?.exchange_rate || fallbackRate || 0);
    if (docRate > 0) {
      return new Decimal(num).div(docRate).toDecimalPlaces(2).toNumber();
    }
  }
  return new Decimal(num).toDecimalPlaces(2).toNumber();
}

async function fetchAllPaginated<T = any>(
  buildQuery: (from: number, to: number) => any,
  pageSize = 1000,
  maxPages = 15
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      console.error('[analytics fetchAllPaginated Error]:', error.message);
      break;
    }
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

export async function getAnalyticsDashboardAction(
  tenantId: string,
  period: AnalyticsPeriodType,
  actor: ActionActor,
  customStartDate?: string,
  customEndDate?: string
): Promise<{
  success: boolean;
  metrics?: AnalyticsDashboardMetrics;
  cashSession?: CashSession | null;
  error?: string;
}> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: tenantData } = await supabaseAdmin
      .from('tenants')
      .select('active_modules, metadata')
      .eq('id', tenantId)
      .maybeSingle();

    const tenantModules =
      Array.isArray(tenantData?.active_modules) && tenantData.active_modules.length > 0
        ? tenantData.active_modules
        : Array.isArray((tenantData?.metadata as any)?.active_modules) && (tenantData?.metadata as any).active_modules.length > 0
          ? (tenantData?.metadata as any).active_modules
          : null;

    const hasCaja = isModuleActive(tenantModules, 'caja');
    const hasInventario = isModuleActive(tenantModules, 'inventario');
    const hasCalendario = isModuleActive(tenantModules, 'calendario');
    const hasEquipo = isModuleActive(tenantModules, 'equipo');
    const hasCompras = isModuleActive(tenantModules, 'compras');
    const hasCRM = isModuleActive(tenantModules, 'clientes');

    const { startYMD, endYMD, fiscalFilter } = getPeriodDateBounds(period, customStartDate, customEndDate);
    const todayYMD = getCaracasDateParts(new Date())!.ymd;

    const [
      rawItems,
      rawClients,
      rawEmployees,
      rawInvoices,
      rawPOs,
      rawAppointments,
      cashRes,
      attendanceRes,
      accountingRes,
      fxRes,
    ] = await Promise.all([
      hasInventario
        ? fetchAllPaginated((from, to) =>
            supabaseAdmin
              .from('items')
              .select('*')
              .eq('tenant_id', tenantId)
              .range(from, to)
          )
        : Promise.resolve([]),
      hasCRM
        ? fetchAllPaginated((from, to) =>
            supabaseAdmin
              .from('entities')
              .select('id, name, status, metadata')
              .eq('tenant_id', tenantId)
              .eq('type', 'customer')
              .range(from, to)
          )
        : Promise.resolve([]),
      hasEquipo
        ? fetchAllPaginated((from, to) =>
            supabaseAdmin
              .from('entities')
              .select('id, name, status')
              .eq('tenant_id', tenantId)
              .eq('type', 'employee')
              .range(from, to)
          )
        : Promise.resolve([]),
      fetchAllPaginated((from, to) =>
        supabaseAdmin
          .from('documents')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('type', 'invoice')
          .order('created_at', { ascending: false })
          .range(from, to)
      ),
      hasCompras
        ? fetchAllPaginated((from, to) =>
            supabaseAdmin
              .from('documents')
              .select('*')
              .eq('tenant_id', tenantId)
              .eq('type', 'purchase_order')
              .order('created_at', { ascending: false })
              .range(from, to)
          )
        : Promise.resolve([]),
      hasCalendario
        ? fetchAllPaginated((from, to) =>
            supabaseAdmin
              .from('appointments')
              .select('id, status, start_time, created_at')
              .eq('tenant_id', tenantId)
              .range(from, to)
          )
        : Promise.resolve([]),
      hasCaja ? getCashSessionStatusAction(tenantId, actor) : Promise.resolve({ success: true, session: null }),
      hasEquipo ? getAttendanceLogsAction(tenantId, actor) : Promise.resolve({ success: true, logs: [] }),
      getAccountingWorkspaceAction(tenantId, fiscalFilter, actor),
      getExchangeRate('VES', tenantId).catch(() => ({ rate: 0 })),
    ]);

    const currentExchangeRate = Number(accountingRes?.exchangeRate || fxRes?.rate || 0);

    // Fetch document_lines ONLY for period valid invoices to avoid missing historical unit_cost
    const isRealSalesDoc = (inv: any) => {
      if (!inv) return false;
      const docNum = String(inv.document_number || '');
      const actualType = String(inv.metadata?.actual_type || '');
      if (docNum.startsWith('JE-') || docNum.startsWith('WA-') || docNum.startsWith('PAY-')) return false;
      if (['journal_entry', 'whatsapp_log', 'payroll_slip', 'petty_cash_expense'].includes(actualType)) return false;
      if (inv.type === 'journal_entry') return false;
      if (inv.metadata?.is_debt_payment === true) return false;
      return true;
    };

    const allSalesDocs = rawInvoices.filter(isRealSalesDoc);

    const periodInvoices = allSalesDocs.filter((inv) =>
      isDateInBounds(resolveDocTimestamp(inv), startYMD, endYMD)
    );
    const validStatuses = new Set(['invoiced', 'paid', 'partial']);
    const validInvoices = periodInvoices.filter((inv) => validStatuses.has(inv.status));
    const annulledInvoices = periodInvoices.filter(
      (inv) => inv.status === 'annulled' || inv.status === 'voided'
    );
    const pendingInvoices = periodInvoices.filter(
      (inv) => inv.status === 'in_progress' || inv.status === 'draft' || inv.status === 'partial'
    );

    // Hydrate document_lines for validInvoices missing cart_lines
    const invoiceIdsNeedingLines = validInvoices
      .filter((inv) => !Array.isArray(inv.metadata?.cart_lines) || inv.metadata.cart_lines.length === 0)
      .map((inv) => inv.id);

    const docLinesMap = new Map<string, any[]>();
    if (invoiceIdsNeedingLines.length > 0) {
      for (let i = 0; i < invoiceIdsNeedingLines.length; i += 200) {
        const chunk = invoiceIdsNeedingLines.slice(i, i + 200);
        const { data: dLines } = await supabaseAdmin
          .from('document_lines')
          .select('document_id, item_id, description, quantity, unit_price, unit_cost, subtotal')
          .in('document_id', chunk);
        for (const l of dLines || []) {
          const list = docLinesMap.get(l.document_id) || [];
          list.push(l);
          docLinesMap.set(l.document_id, list);
        }
      }
    }

    // Today stats (America/Caracas)
    const todayInvoices = allSalesDocs.filter((inv) =>
      isDateInBounds(resolveDocTimestamp(inv), todayYMD, todayYMD)
    );
    const validTodayInvoices = todayInvoices.filter((inv) => validStatuses.has(inv.status));
    const annulledTodayInvoices = todayInvoices.filter(
      (inv) => inv.status === 'annulled' || inv.status === 'voided'
    );

    const todayRevenue = validTodayInvoices
      .reduce(
        (sum, inv) => sum.plus(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate)),
        new Decimal(0)
      )
      .toDecimalPlaces(2)
      .toNumber();
    const todayAnnulledRevenue = annulledTodayInvoices
      .reduce(
        (sum, inv) => sum.plus(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate)),
        new Decimal(0)
      )
      .toDecimalPlaces(2)
      .toNumber();

    const isRealExternalPurchase = (po: any) => {
      if (!po) return false;
      const docNum = String(po.document_number || '');
      const actualType = String(po.metadata?.actual_type || '');
      if (docNum.startsWith('GAS-') || docNum.startsWith('COM-') || ['petty_cash_expense', 'inventory_replenishment'].includes(actualType)) {
        return false;
      }
      return true;
    };

    const todayPOs = rawPOs.filter(
      (po) =>
        po.status !== 'annulled' &&
        po.status !== 'voided' &&
        po.status !== 'draft' &&
        isDateInBounds(resolveDocTimestamp(po), todayYMD, todayYMD)
    );
    const todaySpent = todayPOs
      .reduce((sum, po) => sum.plus(normalizeDocAmountUSD(po, po.total_amount ?? po.subtotal_amount ?? 0, currentExchangeRate)), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    const periodPOs = rawPOs.filter(
      (po) =>
        po.status !== 'annulled' &&
        po.status !== 'voided' &&
        po.status !== 'draft' &&
        isDateInBounds(resolveDocTimestamp(po), startYMD, endYMD)
    );
    const periodSpent = periodPOs
      .reduce((sum, po) => sum.plus(normalizeDocAmountUSD(po, po.total_amount ?? po.subtotal_amount ?? 0, currentExchangeRate)), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    const totalRevenue = validInvoices
      .reduce(
        (sum, inv) => sum.plus(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate)),
        new Decimal(0)
      )
      .toDecimalPlaces(2)
      .toNumber();

    const annulledRevenue = annulledInvoices
      .reduce(
        (sum, inv) => sum.plus(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate)),
        new Decimal(0)
      )
      .toDecimalPlaces(2)
      .toNumber();

    const pendingRevenue = pendingInvoices
      .reduce((sum, inv) => {
        const totalUsd = normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate);
        const paidUsd = normalizeDocAmountUSD(inv, inv.paid_amount ?? inv.metadata?.paid_amount ?? 0, currentExchangeRate);
        const rem = Math.max(0, new Decimal(totalUsd).minus(paidUsd).toDecimalPlaces(2).toNumber());
        return sum.plus(rem);
      }, new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    const averageTicket =
      validInvoices.length > 0 ? new Decimal(totalRevenue).div(validInvoices.length).toDecimalPlaces(2).toNumber() : 0;

    // Day/Hour Breakdown in America/Caracas
    const uniqueDaysSet = new Set<string>();
    const dayMap: Record<number, { amount: Decimal; count: number }> = {
      0: { amount: new Decimal(0), count: 0 },
      1: { amount: new Decimal(0), count: 0 },
      2: { amount: new Decimal(0), count: 0 },
      3: { amount: new Decimal(0), count: 0 },
      4: { amount: new Decimal(0), count: 0 },
      5: { amount: new Decimal(0), count: 0 },
      6: { amount: new Decimal(0), count: 0 },
    };
    const hourMap: Record<number, { amount: Decimal; count: number }> = {};
    const dateSalesMap: Record<string, { label: string; amount: Decimal; count: number }> = {};

    for (const inv of validInvoices) {
      const parts = getCaracasDateParts(resolveDocTimestamp(inv));
      if (!parts) continue;
      uniqueDaysSet.add(parts.ymd);
      const amtDec = new Decimal(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate));

      dayMap[parts.dayIndex].amount = dayMap[parts.dayIndex].amount.plus(amtDec);
      dayMap[parts.dayIndex].count += 1;

      if (!hourMap[parts.hour]) hourMap[parts.hour] = { amount: new Decimal(0), count: 0 };
      hourMap[parts.hour].amount = hourMap[parts.hour].amount.plus(amtDec);
      hourMap[parts.hour].count += 1;

      let key = '';
      let label = '';
      if (period === 'today') {
        key = `${String(parts.hour).padStart(2, '0')}:00`;
        label = key;
      } else if (period === 'week' || period === 'month' || period === 'custom') {
        key = parts.ymd;
        label = parts.shortLabel;
      } else {
        key = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
        label = parts.monthLabel;
      }
      if (!dateSalesMap[key]) dateSalesMap[key] = { label, amount: new Decimal(0), count: 0 };
      dateSalesMap[key].amount = dateSalesMap[key].amount.plus(amtDec);
      dateSalesMap[key].count += 1;
    }

    const activeDaysCount = Math.max(1, uniqueDaysSet.size);
    const dailySalesAverage = new Decimal(totalRevenue).div(activeDaysCount).toDecimalPlaces(2).toNumber();

    const dayOfWeekStats: DayOfWeekStat[] = [1, 2, 3, 4, 5, 6, 0].map((idx) => {
      const d = dayMap[idx];
      const amount = d.amount.toDecimalPlaces(2).toNumber();
      return {
        dayIndex: idx,
        dayName: DAY_NAMES[idx],
        amount,
        count: d.count,
        percentage: totalRevenue > 0 ? Math.round((amount / totalRevenue) * 100) : 0,
      };
    });
    const peakDay = [...dayOfWeekStats].sort((a, b) => b.amount - a.amount)[0] || null;

    const hourlyStats: PeakHourStat[] = Object.entries(hourMap).map(([hrStr, data]) => {
      const hr = Number(hrStr);
      const periodStr = hr >= 12 ? 'PM' : 'AM';
      const displayHr = hr % 12 === 0 ? 12 : hr % 12;
      return {
        hour: hr,
        label: `${displayHr}:00 ${periodStr}`,
        amount: data.amount.toDecimalPlaces(2).toNumber(),
        count: data.count,
      };
    });
    const peakHour = [...hourlyStats].sort((a, b) => b.amount - a.amount)[0] || null;

    const buckets: SalesBucket[] = Object.keys(dateSalesMap)
      .sort()
      .map((k) => ({
        label: dateSalesMap[k].label,
        amount: dateSalesMap[k].amount.toDecimalPlaces(2).toNumber(),
        count: dateSalesMap[k].count,
      }));

    // Index items & clients for fast O(1) lookup
    const itemById = new Map<string, any>();
    const itemByName = new Map<string, any>();
    for (const it of rawItems) {
      if (it.id) itemById.set(it.id, it);
      if (it.name) itemByName.set(String(it.name).toLowerCase().trim(), it);
    }
    const clientNameMap = new Map<string, string>();
    for (const c of rawClients) {
      if (c.id && c.name) clientNameMap.set(c.id, c.name);
    }

    // COGS & Product Profitability (prefer frozen historical line.unit_cost!)
    let realCOGSDec = new Decimal(0);
    const productSalesMap: Record<string, { name: string; units: number; revenue: Decimal }> = {};
    const profitabilityMap: Record<string, { name: string; units: number; revenue: Decimal; cost: Decimal; profit: Decimal }> = {};
    const clientSalesMap: Record<string, { id?: string; name: string; purchases: number; totalSpent: Decimal }> = {};

    const methodColors: Record<string, string> = {
      cash: '#10b981',
      cash_usd: '#10b981',
      cash_ves: '#059669',
      efectivo: '#10b981',
      card: '#3b82f6',
      tarjeta: '#3b82f6',
      transfer: '#8b5cf6',
      transferencia: '#8b5cf6',
      pago_movil: '#06b6d4',
      zelle: '#6366f1',
      binance: '#eab308',
      binance_pay: '#eab308',
      mixed: '#f59e0b',
      credit: '#ef4444',
      no_especificado: '#94a3b8',
    };
    const paymentMap: Record<string, { amount: Decimal; count: number }> = {};

    for (const inv of validInvoices) {
      const docCurrency = String(inv.currency || inv.metadata?.currency || 'USD').toUpperCase();
      const docRate = docCurrency === 'VES' || docCurrency === 'BS'
        ? Number(inv.metadata?.exchange_rate || currentExchangeRate || 0)
        : 1;
      const toUSD = (val: number) =>
        docRate > 1 ? new Decimal(val).div(docRate) : new Decimal(val);

      const lines = (Array.isArray(inv.metadata?.cart_lines) && inv.metadata.cart_lines.length > 0)
        ? inv.metadata.cart_lines
        : (docLinesMap.get(inv.id) || inv.lines || []);

      if (Array.isArray(lines)) {
        for (const line of lines) {
          const name = String(line.description || line.name || 'Ítem Facturado').trim();
          const qty = Number(line.quantity || 1);
          const rawLineTotal = line.total !== undefined
            ? Number(line.total)
            : line.subtotal !== undefined
              ? Number(line.subtotal)
              : qty * Number(line.unit_price || 0);
          const revDec = toUSD(rawLineTotal);

          const matchedItem =
            itemById.get(line.item_id || line.itemId) ||
            itemByName.get(name.toLowerCase());
          const frozenCost = line.unit_cost !== undefined && line.unit_cost !== null
            ? Number(line.unit_cost)
            : Number(matchedItem?.cost ?? matchedItem?.acquisition_cost ?? 0);
          const lineCostDec = new Decimal(Math.max(0, frozenCost)).times(qty);
          realCOGSDec = realCOGSDec.plus(lineCostDec);

          if (!productSalesMap[name]) {
            productSalesMap[name] = { name, units: 0, revenue: new Decimal(0) };
          }
          productSalesMap[name].units += qty;
          productSalesMap[name].revenue = productSalesMap[name].revenue.plus(revDec);

          if (!profitabilityMap[name]) {
            profitabilityMap[name] = { name, units: 0, revenue: new Decimal(0), cost: new Decimal(0), profit: new Decimal(0) };
          }
          profitabilityMap[name].units += qty;
          profitabilityMap[name].revenue = profitabilityMap[name].revenue.plus(revDec);
          profitabilityMap[name].cost = profitabilityMap[name].cost.plus(lineCostDec);
          profitabilityMap[name].profit = profitabilityMap[name].revenue.minus(profitabilityMap[name].cost);
        }
      }

      const customerName = String(
        inv.metadata?.customer_snapshot?.name ||
        inv.customer_name ||
        (inv.entity_id ? clientNameMap.get(inv.entity_id) : undefined) ||
        'Cliente Mostrador'
      ).trim();
      const invUsdDec = new Decimal(normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate));
      if (!clientSalesMap[customerName]) {
        clientSalesMap[customerName] = { id: inv.entity_id, name: customerName, purchases: 0, totalSpent: new Decimal(0) };
      }
      clientSalesMap[customerName].purchases += 1;
      clientSalesMap[customerName].totalSpent = clientSalesMap[customerName].totalSpent.plus(invUsdDec);

      const payments = inv.metadata?.payments;
      if (Array.isArray(payments) && payments.length > 0) {
        for (const p of payments) {
          const m = String(p.method || 'no_especificado').toLowerCase().trim();
          const amtDec = new Decimal(normalizeDocAmountUSD(inv, p.amount || 0, currentExchangeRate));
          if (!paymentMap[m]) paymentMap[m] = { amount: new Decimal(0), count: 0 };
          paymentMap[m].amount = paymentMap[m].amount.plus(amtDec);
          paymentMap[m].count += 1;
        }
      } else {
        const m = String(inv.metadata?.payment_method || 'no_especificado').toLowerCase().trim();
        if (!paymentMap[m]) paymentMap[m] = { amount: new Decimal(0), count: 0 };
        paymentMap[m].amount = paymentMap[m].amount.plus(invUsdDec);
        paymentMap[m].count += 1;
      }
    }

    const realCOGS = realCOGSDec.toDecimalPlaces(2).toNumber();
    const realGrossProfit = new Decimal(totalRevenue).minus(realCOGS).toDecimalPlaces(2).toNumber();
    const realGrossMarginPct = totalRevenue > 0 ? (realGrossProfit / totalRevenue) * 100 : 0;

    const topProducts: TopProductStat[] = Object.values(productSalesMap)
      .map((p) => {
        const rev = p.revenue.toDecimalPlaces(2).toNumber();
        return {
          name: p.name,
          units: p.units,
          revenue: rev,
          share: totalRevenue > 0 ? Math.round((rev / totalRevenue) * 100) : 0,
        };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const topProfitableProducts: TopProfitableProductStat[] = Object.values(profitabilityMap)
      .map((p) => {
        const revenue = p.revenue.toDecimalPlaces(2).toNumber();
        const cost = p.cost.toDecimalPlaces(2).toNumber();
        const profit = p.profit.toDecimalPlaces(2).toNumber();
        return {
          name: p.name,
          units: p.units,
          revenue,
          cost,
          profit,
          marginPct: revenue > 0 ? Math.round((profit / revenue) * 100) : 0,
        };
      })
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 5);

    const topClients: TopClientStat[] = Object.values(clientSalesMap)
      .map((c) => ({
        id: c.id,
        name: c.name,
        purchases: c.purchases,
        totalSpent: c.totalSpent.toDecimalPlaces(2).toNumber(),
      }))
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 5);

    const methodLabels: Record<string, string> = {
      cash: 'Efectivo USD/VES',
      cash_usd: 'Efectivo USD ($)',
      cash_ves: 'Efectivo Bolívares (Bs)',
      efectivo: 'Efectivo USD/VES',
      pago_movil: 'Pago Móvil',
      card: 'Tarjeta Débito/Crédito',
      tarjeta: 'Tarjeta Débito/Crédito',
      transfer: 'Transferencia Bancaria',
      transferencia: 'Transferencia Bancaria',
      zelle: 'Zelle',
      binance: 'Binance Pay (USDT)',
      binance_pay: 'Binance Pay (USDT)',
      mixed: 'Cobro Mixto / Combinado',
      credit: 'Crédito / Por Cobrar',
      no_especificado: 'Sin Método Especificado',
    };
    const paymentMethods: PaymentMethodStat[] = Object.entries(paymentMap).map(([k, v]) => {
      const amt = v.amount.toDecimalPlaces(2).toNumber();
      return {
        method: methodLabels[k] || k,
        amount: amt,
        count: v.count,
        percentage: totalRevenue > 0 ? Math.round((amt / totalRevenue) * 100) : 0,
        color: methodColors[k] || '#64748b',
      };
    });

    // Inventory Valuation
    const products = rawItems.filter((i) => i.type !== 'service' && i.is_active !== false);
    let unassignedCostCount = 0;
    let totalCostDec = new Decimal(0);
    let totalSaleDec = new Decimal(0);
    const categoryMap: Record<string, { name: string; count: number; totalCost: Decimal; totalSale: Decimal }> = {};
    const lowStockAlerts: AlertRow[] = [];

    for (const p of products) {
      const stock = Math.max(0, Number(p.stock ?? p.stock_quantity ?? 0));
      const cost = Number(p.cost ?? p.acquisition_cost ?? p.cost_price ?? 0);
      const price = Number(p.base_price ?? 0);
      const minStock = Number(p.metadata?.min_stock ?? p.min_stock_alert ?? 5);

      if (!Number.isFinite(cost) || cost === 0) {
        unassignedCostCount++;
      } else {
        totalCostDec = totalCostDec.plus(new Decimal(cost).times(stock));
      }
      totalSaleDec = totalSaleDec.plus(new Decimal(price).times(stock));

      const cat = String(p.category || 'Sin Categoría').trim();
      if (!categoryMap[cat]) {
        categoryMap[cat] = { name: cat, count: 0, totalCost: new Decimal(0), totalSale: new Decimal(0) };
      }
      categoryMap[cat].count += 1;
      categoryMap[cat].totalCost = categoryMap[cat].totalCost.plus(new Decimal(Math.max(0, cost)).times(stock));
      categoryMap[cat].totalSale = categoryMap[cat].totalSale.plus(new Decimal(price).times(stock));

      if (stock <= minStock && lowStockAlerts.length < 15) {
        lowStockAlerts.push({
          id: p.id,
          name: p.name,
          stock,
          minStock,
          category: cat,
        });
      }
    }

    const totalInventoryCost = totalCostDec.toDecimalPlaces(2).toNumber();
    const totalInventorySale = totalSaleDec.toDecimalPlaces(2).toNumber();
    const potentialGrossProfit = new Decimal(totalInventorySale).minus(totalInventoryCost).toDecimalPlaces(2).toNumber();
    const potentialGrossMarginPct =
      totalInventorySale > 0 && totalInventoryCost > 0
        ? (potentialGrossProfit / totalInventorySale) * 100
        : 0;

    const categoryStats: CategoryStat[] = Object.values(categoryMap)
      .map((c) => ({
        name: c.name,
        count: c.count,
        totalCost: c.totalCost.toDecimalPlaces(2).toNumber(),
        totalSale: c.totalSale.toDecimalPlaces(2).toNumber(),
      }))
      .sort((a, b) => b.totalSale - a.totalSale);

    // CxC & CxP exact (anti-double-count, excluding completed/paid/draft/GAS-/COM-)
    const allOpenReceivableDocs = allSalesDocs.filter((inv) => {
      if (['annulled', 'voided', 'paid', 'completed'].includes(inv.status)) return false;
      if (inv.status === 'in_progress' || inv.status === 'partial') return true;
      if (inv.status === 'invoiced') {
        const pm = String(inv.metadata?.payment_method || '');
        if (pm === 'credit') return true;
        if (pm === 'mixed') {
          const payments = Array.isArray(inv.metadata?.payments) ? inv.metadata.payments : [];
          return payments.some((p: any) => p.method === 'credit' && Number(p.amount || 0) > 0);
        }
      }
      return false;
    });

    const docReceivableByEntity = new Map<string, Decimal>();
    let unlinkedReceivableDec = new Decimal(0);

    for (const inv of allOpenReceivableDocs) {
      const totalUsd = normalizeDocAmountUSD(inv, inv.total_amount ?? inv.subtotal_amount ?? 0, currentExchangeRate);
      let dueDec = new Decimal(0);
      if (inv.status === 'invoiced' && String(inv.metadata?.payment_method) === 'mixed') {
        const creditPart = (inv.metadata?.payments || [])
          .filter((p: any) => p.method === 'credit')
          .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        dueDec = new Decimal(creditPart).minus(normalizeDocAmountUSD(inv, inv.paid_amount ?? inv.metadata?.paid_amount ?? 0, currentExchangeRate));
      } else {
        dueDec = new Decimal(totalUsd).minus(normalizeDocAmountUSD(inv, inv.paid_amount ?? inv.metadata?.paid_amount ?? 0, currentExchangeRate));
      }
      if (dueDec.greaterThan(0)) {
        if (inv.entity_id) {
          docReceivableByEntity.set(inv.entity_id, (docReceivableByEntity.get(inv.entity_id) || new Decimal(0)).plus(dueDec));
        } else {
          unlinkedReceivableDec = unlinkedReceivableDec.plus(dueDec);
        }
      }
    }

    let entityDebtTotalDec = unlinkedReceivableDec;
    for (const c of rawClients) {
      const crmDebt = new Decimal(Math.max(0, Number(c.metadata?.total_debt || 0)));
      const docDebt = docReceivableByEntity.get(c.id) || new Decimal(0);
      entityDebtTotalDec = entityDebtTotalDec.plus(Decimal.max(crmDebt, docDebt));
    }
    for (const [eId, dDec] of Array.from(docReceivableByEntity.entries())) {
      if (!clientNameMap.has(eId)) entityDebtTotalDec = entityDebtTotalDec.plus(dDec);
    }

    const totalCxC = entityDebtTotalDec.toDecimalPlaces(2).toNumber();

    const openPOs = rawPOs.filter(
      (po) =>
        isRealExternalPurchase(po) &&
        !['paid', 'completed', 'annulled', 'voided', 'draft'].includes(po.status)
    );
    const totalCxP = openPOs
      .reduce((sum, po) => {
        const totalUsd = normalizeDocAmountUSD(po, po.total_amount ?? po.subtotal_amount ?? 0, currentExchangeRate);
        const paidUsd = normalizeDocAmountUSD(po, po.paid_amount ?? po.metadata?.paid_amount ?? 0, currentExchangeRate);
        return sum.plus(Math.max(0, new Decimal(totalUsd).minus(paidUsd).toNumber()));
      }, new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    const totalPortfolio = totalCxC + totalCxP;
    const cxcPercentage = totalPortfolio > 0 ? Math.round((totalCxC / totalPortfolio) * 100) : 0;
    const cxpPercentage = totalPortfolio > 0 ? Math.round((totalCxP / totalPortfolio) * 100) : 0;

    // Appointments by start_time (fallback date/created_at)
    const periodAppointments = rawAppointments.filter((a: any) =>
      isDateInBounds(a.start_time || a.date || a.created_at, startYMD, endYMD)
    );
    const totalAppointments = periodAppointments.length;
    const completedAppointments = periodAppointments.filter((a: any) => a.status === 'completed').length;
    const cancelledAppointments = periodAppointments.filter(
      (a: any) => a.status === 'cancelled' || a.status === 'no_show'
    ).length;
    const effectiveAppointments = totalAppointments - cancelledAppointments;
    const attendanceRate =
      totalAppointments === 0
        ? null
        : effectiveAppointments > 0
          ? Math.min(100, Math.round((completedAppointments / effectiveAppointments) * 100))
          : 0;

    const rawLogs = attendanceRes.success ? (attendanceRes.logs || []) : [];
    const periodAttendanceLogs = rawLogs.filter((log: any) =>
      isDateInBounds(log.timestamp || log.created_at, startYMD, endYMD)
    );

    const recentInvoices = [...periodInvoices]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 8)
      .map((inv) => ({
        ...inv,
        customer_name:
          inv.metadata?.customer_snapshot?.name ||
          inv.customer_name ||
          (inv.entity_id ? clientNameMap.get(inv.entity_id) : undefined) ||
          'Cliente Mostrador',
      }));

    const incomeStmt = accountingRes?.success ? accountingRes.incomeStatement : undefined;
    const bs = accountingRes?.success ? accountingRes.balanceSheet : undefined;
    const niifCxc = (bs?.currentAssets?.rows || [])
      .filter((r) => r.code.startsWith('1.1.02'))
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    const niifCxp = (bs?.currentLiabilities?.rows || [])
      .filter((r) => r.code.startsWith('2.1.01'))
      .reduce((s, r) => s + Number(r.amount || 0), 0);

    return {
      success: true,
      cashSession: cashRes.success ? (cashRes.session ?? null) : null,
      metrics: {
        todayRevenue,
        todaySalesCount: validTodayInvoices.length,
        todayAnnulledRevenue,
        todayAnnulledCount: annulledTodayInvoices.length,
        todaySpent,
        todayPurchasesCount: todayPOs.length,
        periodSpent,
        periodPurchasesCount: periodPOs.length,
        periodInvoicesCount: periodInvoices.length,
        validInvoicesCount: validInvoices.length,
        annulledRevenue,
        annulledCount: annulledInvoices.length,
        totalRevenue,
        pendingRevenue,
        pendingInvoicesCount: pendingInvoices.length,
        averageTicket,
        dailySalesAverage,
        activeDaysCount,
        peakDay,
        peakHour,
        dayOfWeekStats,
        realCOGS,
        realGrossProfit,
        realGrossMarginPct,
        topProducts,
        topProfitableProducts,
        topClients,
        paymentMethods,
        productsCount: products.length,
        totalInventoryCost,
        totalInventorySale,
        potentialGrossProfit,
        potentialGrossMarginPct,
        unassignedCostCount,
        lowStockAlerts,
        categoryStats,
        clientsCount: rawClients.length,
        activeClientsCount: rawClients.filter((c: any) => c.status === 'active').length,
        totalCxC,
        totalCxP,
        cxcPercentage,
        cxpPercentage,
        openPOsCount: openPOs.length,
        employeesCount: rawEmployees.length,
        totalAppointments,
        completedAppointments,
        cancelledAppointments,
        attendanceRate,
        periodAttendanceCount: periodAttendanceLogs.length,
        buckets,
        recentInvoices,
        niifRevenue: Number(incomeStmt?.revenue?.total ?? 0),
        niifCogs: Number(incomeStmt?.costOfSales?.total ?? 0),
        niifOperatingExpenses: Number(incomeStmt?.operatingExpenses?.total ?? 0),
        netProfitAccounting: Number(incomeStmt?.netProfit ?? 0),
        niifCxc: Number(niifCxc.toFixed(2)),
        niifCxp: Number(niifCxp.toFixed(2)),
        exchangeRate: currentExchangeRate,
      },
    };
  } catch (err: any) {
    console.error('[getAnalyticsDashboardAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}
