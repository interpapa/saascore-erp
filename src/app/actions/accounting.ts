'use server';

import Decimal from 'decimal.js';
import { validateKernelAccess, KernelActor } from '@/lib/core/kernel/tenantSecurityKernel';
import { calculateAgingReport } from '@/lib/core/accounting/agingEngine';
import { processFXRevaluation } from '@/lib/core/accounting/fxRevaluationEngine';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_TENANT_ACCOUNTING_SETTINGS,
  findAccountNode,
  normalizeLegacyAccountCode,
} from '@/lib/core/accounting/chartOfAccounts';
import { checkRateLimit } from '@/lib/core/rateLimiter';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';
import { measureTelemetry } from '@/lib/core/performanceTelemetry';
import { getExchangeRate } from '@/lib/core/currencyEngine';
import { ActionActor } from './entities';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import {
  FiscalPeriodFilter,
  JournalEntry,
  JournalLine,
  JournalEntriesResult,
  TrialBalanceRow,
  TrialBalanceResult,
  IncomeStatementReport,
  IncomeStatementResult,
  BalanceSheetReport,
  BalanceSheetResult,
  BalanceSheetLine,
  GeneralLedgerReport,
  LedgerAccountMovement,
  TenantAccountingSettings,
} from '@/types/accounting';

const NON_ACCOUNTING_TYPES = new Set([
  'quote',
  'quotation',
  'appointment',
  'work_order',
  'production_order',
  'subscription',
  'payroll_slip',
  'whatsapp_log',
  'reminder_log',
]);

export async function getAgingReportAction(
  tenantId: string,
  actor: KernelActor,
  type: 'customer' | 'supplier' = 'customer'
) {
  try {
    const rateCheck = checkRateLimit(actor.email, 'read');
    if (!rateCheck.allowed) {
      return { success: false, error: 'Demasiadas consultas contables. Reintenta en breve.' };
    }

    const security = await validateKernelAccess(actor, tenantId, 'contabilidad');
    if (!security.authorized) {
      return { success: false, error: security.error || 'Acceso denegado a reportes contables.' };
    }

    return await calculateAgingReport(tenantId, type);
  } catch (err: any) {
    console.error('[getAgingReportAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message, data: [], summary: { total: 0, overdue: 0 } };
  }
}

export async function getChartOfAccountsAction(tenantId: string, actor: KernelActor) {
  try {
    const security = await validateKernelAccess(actor, tenantId, 'contabilidad');
    if (!security.authorized) {
      return { success: false, error: security.error || 'Acceso denegado al Plan Contable.' };
    }

    return { success: true, accounts: DEFAULT_CHART_OF_ACCOUNTS };
  } catch (err: any) {
    return { success: false, error: (err as Error).message, accounts: [] };
  }
}

export async function runFXRevaluationAction(
  tenantId: string,
  actor: KernelActor,
  totalUSDReceivables: number,
  historicalRate: number
) {
  try {
    const security = await validateKernelAccess(actor, tenantId, 'contabilidad');
    if (!security.authorized) {
      return { success: false, error: security.error || 'Permisos insuficientes para revaluación cambiaria.' };
    }

    return await processFXRevaluation(tenantId, totalUSDReceivables, historicalRate);
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}

export async function getTenantAccountingSettingsAction(
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; settings?: TenantAccountingSettings; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data, error } = await supabaseAdmin
      .from('tenants')
      .select('metadata')
      .eq('id', tenantId)
      .maybeSingle();

    if (error) {
      return { success: false, error: error.message };
    }

    const raw = ((data?.metadata as any)?.accounting_settings || {}) as Partial<TenantAccountingSettings>;
    return {
      success: true,
      settings: {
        ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
        ...raw,
        disabled_account_codes: Array.isArray(raw.disabled_account_codes) ? raw.disabled_account_codes : [],
      },
    };
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}

export async function saveTenantAccountingSettingsAction(
  tenantId: string,
  settings: Partial<TenantAccountingSettings>,
  actor: ActionActor
): Promise<{ success: boolean; settings?: TenantAccountingSettings; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: tenantRow, error: fetchErr } = await supabaseAdmin
      .from('tenants')
      .select('metadata')
      .eq('id', tenantId)
      .single();

    if (fetchErr) {
      return { success: false, error: fetchErr.message };
    }

    const currentMeta = (tenantRow?.metadata as Record<string, any>) || {};
    const prevSettings = (currentMeta.accounting_settings || {}) as Partial<TenantAccountingSettings>;
    const mergedSettings: TenantAccountingSettings = {
      ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
      ...prevSettings,
      ...settings,
      disabled_account_codes: Array.isArray(settings.disabled_account_codes)
        ? settings.disabled_account_codes
        : Array.isArray(prevSettings.disabled_account_codes)
          ? prevSettings.disabled_account_codes
          : [],
    };

    const { error: updateErr } = await supabaseAdmin
      .from('tenants')
      .update({
        metadata: {
          ...currentMeta,
          accounting_settings: mergedSettings,
        },
      })
      .eq('id', tenantId);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    return { success: true, settings: mergedSettings };
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function getFormattedPaymentMethod(method?: string, bankName?: string): { code: string; label: string; bank?: string } {
  const m = String(method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  let label = 'Efectivo ($ USD)';
  let code = 'cash_usd';

  if (m === 'binance' || m === 'binance_pay' || m === 'usdt' || m === 'crypto' || m === 'cripto') {
    code = 'binance';
    label = 'Binance Pay (USDT)';
  } else if (m === 'zelle') {
    code = 'zelle';
    label = 'Zelle';
  } else if (m === 'pago_movil' || m === 'pagomovil') {
    code = 'pago_movil';
    label = 'Pago Móvil';
  } else if (m === 'card' || m === 'tarjeta' || m === 'pos' || m === 'punto') {
    code = 'card';
    label = 'Punto POS / Tarjeta';
  } else if (m === 'transfer' || m === 'transferencia' || m === 'bank') {
    code = 'transfer';
    label = 'Transferencia Bancaria';
  } else if (m === 'cash_ves') {
    code = 'cash_ves';
    label = 'Efectivo (Bs)';
  } else if (m === 'credit' || m === 'credito') {
    code = 'credit';
    label = 'Crédito (CxC)';
  } else if (m === 'mixed' || m === 'mixto') {
    code = 'mixed';
    label = 'Pago Dividido';
  } else if (m === 'cash' || m === 'cash_usd' || m === 'efectivo') {
    code = 'cash_usd';
    label = 'Efectivo ($ USD)';
  } else if (method) {
    code = m;
    label = method;
  }

  const cleanBank = bankName ? String(bankName).trim() : undefined;
  const fullLabel =
    cleanBank && !label.toLowerCase().includes(cleanBank.toLowerCase()) ? `${label} · ${cleanBank}` : label;

  return { code, label: fullLabel, bank: cleanBank };
}

async function fetchAllDocumentsPaginated(tenantId: string, endDate?: string): Promise<any[]> {
  const PAGE_SIZE = 1000;
  const all: any[] = [];
  let from = 0;

  while (true) {
    let docQuery = supabaseAdmin
      .from('documents')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1);

    if (endDate) {
      docQuery = docQuery.lte('created_at', `${endDate}T23:59:59.999Z`);
    }

    const { data, error } = await docQuery;
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (from >= 10000) break; // safety guard
  }

  return all;
}

/**
 * Carga unificada anti Split-Brain: lee 'journal_entries' (si existe) y complementa con
 * documentos/asientos en 'documents' que no hayan sido migrados a 'journal_entries', sin duplicar.
 */
async function loadNormalizedJournalEntries(
  tenantId: string,
  upperEndDate?: string
): Promise<JournalEntry[]> {
  const unified: JournalEntry[] = [];
  const formalDocumentIds = new Set<string>();

  // 1. Intentar leer tabla formal 'journal_entries' + 'journal_entry_lines'
  let formalQuery = supabaseAdmin
    .from('journal_entries')
    .select('*, lines:journal_entry_lines(*)')
    .eq('tenant_id', tenantId)
    .order('entry_date', { ascending: false })
    .range(0, 9999);

  if (upperEndDate) {
    formalQuery = formalQuery.lte('entry_date', `${upperEndDate}T23:59:59.999Z`);
  }

  const { data: dbEntries, error: formalErr } = await formalQuery;

  if (!formalErr && Array.isArray(dbEntries) && dbEntries.length > 0) {
    dbEntries.forEach((e: any) => {
      if (e.document_id) formalDocumentIds.add(e.document_id);
      const methodInfo = getFormattedPaymentMethod(
        e.metadata?.payment_method || e.payment_method,
        e.metadata?.bank_name || e.bank_name
      );
      const normLines: JournalLine[] = (e.lines || []).map((l: any) => {
        const code = normalizeLegacyAccountCode(String(l.account_code || ''));
        return {
          id: l.id,
          journal_entry_id: l.journal_entry_id,
          account_code: code,
          account_name: l.account_name || getAccountName(code),
          debit: new Decimal(Number(l.debit || 0)).toDecimalPlaces(2).toNumber(),
          credit: new Decimal(Number(l.credit || 0)).toDecimalPlaces(2).toNumber(),
          description: l.description,
        };
      });

      unified.push({
        id: e.id,
        tenant_id: e.tenant_id,
        document_id: e.document_id,
        entry_number: e.entry_number || `AS-${String(e.id).slice(0, 6)}`,
        entry_date: e.entry_date || e.created_at,
        description: e.description || 'Asiento Contable NIIF',
        total_debit: new Decimal(Number(e.total_debit || 0)).toDecimalPlaces(2).toNumber(),
        total_credit: new Decimal(Number(e.total_credit || 0)).toDecimalPlaces(2).toNumber(),
        status: e.status || 'posted',
        lines: normLines,
        created_at: e.created_at,
        products: Array.isArray(e.metadata?.products)
          ? e.metadata.products
          : normLines.map((l) => l.description).filter(Boolean) as string[],
        payment_method: methodInfo.code,
        bank_name: methodInfo.bank,
        payment_method_label: methodInfo.label,
      });
    });
  } else if (formalErr && !isMissingTableError(formalErr)) {
    throw new Error(formalErr.message);
  }

  // 2. Complementar con documentos operacionales y asientos guardados en 'documents' (Arqueos, Extornos, Historial)
  const docs = await fetchAllDocumentsPaginated(tenantId, upperEndDate);
  if (docs.length === 0) return unified;

  const invoiceDocMap = new Map<string, any>();
  const invoiceNumMap = new Map<string, any>();
  docs.forEach((d: any) => {
    const actualType = d.metadata?.actual_type || d.type;
    if ((d.type === 'invoice' || d.type === 'sale') && actualType !== 'journal_entry' && !NON_ACCOUNTING_TYPES.has(actualType)) {
      invoiceDocMap.set(d.id, d);
      if (d.document_number) invoiceNumMap.set(d.document_number, d);
    }
  });

  // Rastrear facturas cubiertas por asientos de EMISIÓN (nunca por extornos JE-EXT, para no volver negativa la caja)
  const coveredInvoiceIds = new Set<string>(formalDocumentIds);
  const invoicesWithFormalReversal = new Set<string>();

  docs.forEach((d: any) => {
    if (d.deleted_at) return;
    const isJe = d.type === 'journal_entry' || d.metadata?.actual_type === 'journal_entry';
    if (!isJe) return;

    const docNum = String(d.document_number || '');
    const isReversal = Boolean(d.metadata?.is_reversal) || docNum.startsWith('JE-EXT');
    const srcId = d.metadata?.source_document_id;
    const srcRef = d.metadata?.source_document_ref;
    const resolvedId = srcId || (srcRef && invoiceNumMap.get(srcRef)?.id);

    if (resolvedId) {
      if (isReversal) {
        invoicesWithFormalReversal.add(resolvedId);
      } else {
        coveredInvoiceIds.add(resolvedId);
      }
    }
  });

  let entryIdx = 1;
  docs.forEach((doc: any) => {
    if (doc.deleted_at) return;
    if (formalDocumentIds.has(doc.id)) return;

    const actualType = String(doc.metadata?.actual_type || doc.type || '').toLowerCase();
    if (NON_ACCOUNTING_TYPES.has(doc.type) || NON_ACCOUNTING_TYPES.has(actualType)) return;
    if (doc.status === 'draft' && (doc.type === 'quotation' || doc.type === 'quote' || doc.type === 'purchase_order')) return;
    // Órdenes de compra en tránsito no recibidas aún no generan asiento contable ni CxP formal
    if ((doc.type === 'purchase_order' || doc.type === 'purchase') && doc.status === 'in_progress' && doc.metadata?.delivery_status !== 'received') return;

    const docRate = Number(doc.metadata?.exchange_rate || 0);
    const isDocInVES =
      doc.metadata?.currency === 'VES' || doc.currency === 'VES' || doc.metadata?.is_in_ves === true;

    const toFunctionalUsd = (val: number, legCurrency?: string) => {
      const dec = new Decimal(Number(val || 0));
      if (dec.isZero()) return 0;
      const inVes = legCurrency ? legCurrency === 'VES' : isDocInVES;
      if (inVes && docRate > 0) {
        return dec.dividedBy(docRate).toDecimalPlaces(2).toNumber();
      }
      return dec.toDecimalPlaces(2).toNumber();
    };

    const rawSubtotal = doc.subtotal_amount !== undefined && doc.subtotal_amount !== null
      ? Number(doc.subtotal_amount)
      : Number(doc.total_amount || 0);
    const rawTax = Number(doc.tax_amount || 0);
    const rawTotal = doc.total_amount !== undefined && doc.total_amount !== null
      ? Number(doc.total_amount)
      : rawSubtotal + rawTax;

    const hasExplicitLines = Array.isArray(doc.metadata?.journal_lines) && doc.metadata.journal_lines.length > 0;
    if (rawTotal === 0 && !hasExplicitLines) return;

    const subtotal = toFunctionalUsd(rawSubtotal);
    const tax = toFunctionalUsd(rawTax);
    const total = toFunctionalUsd(rawTotal);

    const dateStr = doc.issue_date || doc.created_at || new Date().toISOString();
    const lines: JournalLine[] = [];

    let docPaymentMethod = '';
    let docBankName = '';
    let docMethodLabel = '';
    let linkedInvoice: any = null;

    if ((doc.type === 'journal_entry' || actualType === 'journal_entry') && hasExplicitLines) {
      linkedInvoice =
        invoiceDocMap.get(doc.metadata?.source_document_id) ||
        invoiceNumMap.get(doc.metadata?.source_document_ref);
      const rawMethod = doc.metadata?.payment_method || linkedInvoice?.metadata?.payment_method || '';
      const rawBank = doc.metadata?.bank_name || linkedInvoice?.metadata?.bank_name || '';
      const methodInfo = getFormattedPaymentMethod(rawMethod, rawBank);
      docPaymentMethod = methodInfo.code;
      docBankName = methodInfo.bank || '';
      docMethodLabel = methodInfo.label;

      doc.metadata.journal_lines.forEach((jl: any) => {
        const code = normalizeLegacyAccountCode(String(jl.account_code || ''));
        const lineCurr = jl.currency || doc.metadata?.lines_currency;
        const dVal = lineCurr === 'VES' && docRate > 0
          ? new Decimal(Number(jl.debit || 0)).dividedBy(docRate).toDecimalPlaces(2).toNumber()
          : new Decimal(Number(jl.debit || 0)).toDecimalPlaces(2).toNumber();
        const cVal = lineCurr === 'VES' && docRate > 0
          ? new Decimal(Number(jl.credit || 0)).dividedBy(docRate).toDecimalPlaces(2).toNumber()
          : new Decimal(Number(jl.credit || 0)).toDecimalPlaces(2).toNumber();

        lines.push({
          account_code: code,
          account_name: jl.account_name || getAccountName(code),
          debit: dVal,
          credit: cVal,
          description: jl.description || doc.notes || doc.metadata?.notes || `Asiento ${doc.document_number}`,
        });
      });
    } else if (doc.type === 'invoice' || doc.type === 'sale') {
      if (coveredInvoiceIds.has(doc.id)) return;

      const rawMethod = doc.metadata?.payment_method || '';
      const rawBank = doc.metadata?.bank_name || '';
      const methodInfo = getFormattedPaymentMethod(rawMethod, rawBank);
      docPaymentMethod = methodInfo.code;
      docBankName = methodInfo.bank || '';
      docMethodLabel = methodInfo.label;

      const isCredit = methodInfo.code === 'credit';
      const isBinance = methodInfo.code === 'binance';
      const isZelle = methodInfo.code === 'zelle';
      const isBank = ['card', 'transfer', 'pago_movil'].includes(methodInfo.code);
      const isCashVes = methodInfo.code === 'cash_ves';
      const payments = Array.isArray(doc.metadata?.payments) ? doc.metadata.payments : null;

      if (methodInfo.code === 'mixed' && payments && payments.length > 0) {
        let allocated = new Decimal(0);
        for (const p of payments) {
          if (p.is_installment) continue;
          const pAmount = toFunctionalUsd(Number(p.amount || 0), p.currency);
          if (pAmount <= 0) continue;
          allocated = allocated.plus(pAmount);
          const pMethod = String(p.method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
          const pIsCredit = pMethod === 'credit' || pMethod === 'credito';
          const pIsBinance = ['binance', 'binance_pay', 'usdt', 'crypto', 'cripto'].includes(pMethod);
          const pIsZelle = pMethod === 'zelle';
          const pIsVes = pMethod === 'cash_ves';
          const pIsBank = ['card', 'tarjeta', 'transfer', 'transferencia', 'pago_movil', 'pagomovil', 'pos', 'bank', 'punto'].includes(pMethod);

          let accCode = '1.1.01.01';
          if (pIsCredit) accCode = '1.1.02.01';
          else if (pIsBinance) accCode = '1.1.01.04';
          else if (pIsZelle) accCode = '1.1.01.03';
          else if (pIsVes) accCode = '1.1.01.06';
          else if (pIsBank) accCode = '1.1.01.02';

          lines.push({
            account_code: accCode,
            account_name: getAccountName(accCode),
            debit: pAmount,
            credit: 0,
            description: `Cobro parcial en ${p.method || 'Caja'} ${doc.document_number}`,
          });
        }
        const rem = new Decimal(total).minus(allocated);
        if (lines.length === 0) {
          lines.push({
            account_code: '1.1.01.01',
            account_name: getAccountName('1.1.01.01'),
            debit: total,
            credit: 0,
            description: `Cobro ${doc.document_number}`,
          });
        } else if (rem.abs().greaterThan(0) && rem.abs().lessThanOrEqualTo(0.05)) {
          lines[0].debit = new Decimal(lines[0].debit).plus(rem).toDecimalPlaces(2).toNumber();
        }
      } else if (isCredit) {
        lines.push({
          account_code: '1.1.02.01',
          account_name: getAccountName('1.1.02.01'),
          debit: total,
          credit: 0,
          description: `Venta a Crédito ${doc.document_number}`,
        });
      } else if (isBinance) {
        lines.push({
          account_code: '1.1.01.04',
          account_name: `Billeteras Digitales y Cripto (${docMethodLabel})`,
          debit: total,
          credit: 0,
          description: `Cobro en ${docMethodLabel} ${doc.document_number}`,
        });
      } else if (isZelle) {
        lines.push({
          account_code: '1.1.01.03',
          account_name: `Cuentas Divisas (${docMethodLabel})`,
          debit: total,
          credit: 0,
          description: `Cobro en ${docMethodLabel} ${doc.document_number}`,
        });
      } else if (isCashVes) {
        lines.push({
          account_code: '1.1.01.06',
          account_name: getAccountName('1.1.01.06'),
          debit: total,
          credit: 0,
          description: `Cobro Efectivo Bs ${doc.document_number}`,
        });
      } else {
        const code = isBank ? '1.1.01.02' : '1.1.01.01';
        lines.push({
          account_code: code,
          account_name: getAccountName(code),
          debit: total,
          credit: 0,
          description: `Cobro en ${docMethodLabel} ${doc.document_number}`,
        });
      }

      const isServiceDoc =
        ['odontologia', 'clinica', 'ginecologia', 'barberia', 'grooming', 'calendario', 'reserva', 'spa', 'estetica'].includes(
          String(doc.metadata?.source || '').toLowerCase()
        ) ||
        (Array.isArray(doc.metadata?.cart_lines) &&
          doc.metadata.cart_lines.length > 0 &&
          doc.metadata.cart_lines.every((cl: any) => cl.type === 'service'));
      const revCode = isServiceDoc ? '4.1.02' : '4.1.01';

      lines.push({
        account_code: revCode,
        account_name: getAccountName(revCode),
        debit: 0,
        credit: subtotal,
        description: `Ingresos ${doc.document_number}`,
      });

      if (tax > 0) {
        lines.push({
          account_code: '2.1.02.01',
          account_name: getAccountName('2.1.02.01'),
          debit: 0,
          credit: tax,
          description: `IVA Débito Fiscal ${doc.document_number}`,
        });
      }

      // Recargos IGTF 3% / adicionales
      if (doc.metadata?.tax_details && Array.isArray(doc.metadata.tax_details.surcharges)) {
        let igtfAmt = new Decimal(0);
        let otherAmt = new Decimal(0);
        for (const s of doc.metadata.tax_details.surcharges) {
          const sAmt = toFunctionalUsd(Number(s.amount || 0));
          if (sAmt > 0) {
            if (String(s.name || '').toLowerCase().includes('igtf')) {
              igtfAmt = igtfAmt.plus(sAmt);
            } else {
              otherAmt = otherAmt.plus(sAmt);
            }
          }
        }
        if (igtfAmt.greaterThan(0)) {
          lines.push({
            account_code: '2.1.02.03',
            account_name: getAccountName('2.1.02.03'),
            debit: 0,
            credit: igtfAmt.toDecimalPlaces(2).toNumber(),
            description: `IGTF 3% ${doc.document_number}`,
          });
        }
        if (otherAmt.greaterThan(0)) {
          lines.push({
            account_code: '2.1.02.02',
            account_name: getAccountName('2.1.02.02'),
            debit: 0,
            credit: otherAmt.toDecimalPlaces(2).toNumber(),
            description: `Recargos fiscales ${doc.document_number}`,
          });
        }
      }
    } else if (doc.type === 'purchase' || doc.type === 'purchase_order') {
      if (doc.status === 'annulled' || coveredInvoiceIds.has(doc.id)) return;
      docPaymentMethod = doc.metadata?.payment_source === 'cash' ? 'cash_usd' : 'purchase';
      docMethodLabel = doc.metadata?.payment_source === 'cash' ? 'Caja Chica / Contado' : 'Compra Proveedor';

      const isPettyCashExpense = actualType === 'petty_cash_expense' || doc.metadata?.category === 'caja_chica' || doc.document_number?.startsWith('GAS-');
      const isInventoryPurchase =
        !isPettyCashExpense &&
        (actualType === 'inventory_receipt' ||
          actualType === 'inventory_restock' ||
          (Array.isArray(doc.metadata?.lines) && doc.metadata.lines.length > 0) ||
          (Array.isArray(doc.metadata?.cart_lines) && doc.metadata.cart_lines.length > 0) ||
          (Array.isArray(doc.metadata?.items) && doc.metadata.items.length > 0));
      const debitCode = isPettyCashExpense ? '5.2.09' : (isInventoryPurchase ? '1.1.03.01' : '5.1.01');
      const creditCode =
        doc.status === 'paid' && doc.metadata?.payment_source === 'cash' ? '1.1.01.01' : '2.1.01.01';

      lines.push({
        account_code: debitCode,
        account_name: getAccountName(debitCode),
        debit: subtotal,
        credit: 0,
        description: `Compra/Gasto ${doc.document_number}`,
      });
      if (tax > 0) {
        lines.push({
          account_code: '1.1.04.01',
          account_name: getAccountName('1.1.04.01'),
          debit: tax,
          credit: 0,
          description: `IVA Crédito Fiscal ${doc.document_number}`,
        });
      }
      lines.push({
        account_code: creditCode,
        account_name: getAccountName(creditCode),
        debit: 0,
        credit: total,
        description:
          creditCode === '1.1.01.01'
            ? `Pago contado ${doc.document_number}`
            : `Pasivo Proveedor ${doc.document_number}`,
      });
    } else {
      return; // Cualquier otro tipo no contable queda excluido de ingresos falsos
    }

    const totalDebit = lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0)).toDecimalPlaces(2).toNumber();
    const totalCredit = lines.reduce((sum, l) => sum.plus(l.credit), new Decimal(0)).toDecimalPlaces(2).toNumber();

    const docProducts: string[] = [];
    const rawLines =
      doc.metadata?.cart_lines || linkedInvoice?.metadata?.cart_lines || doc.lines || doc.metadata?.items || [];
    if (Array.isArray(rawLines)) {
      rawLines.forEach((l: any) => {
        const pName = l.description || l.name || l.title || l.item_name;
        if (pName) {
          const qtyStr = l.quantity && Number(l.quantity) > 1 ? ` (${l.quantity}x)` : '';
          docProducts.push(`${pName}${qtyStr}`);
        }
      });
    }

    const sourceRef = linkedInvoice?.document_number || doc.metadata?.source_document_ref || doc.document_number;
    const entryDescription =
      doc.metadata?.notes ||
      doc.notes ||
      (doc.type === 'purchase' || doc.type === 'purchase_order'
        ? `Compra / Gasto ${sourceRef}`
        : `Venta ${sourceRef} · ${docMethodLabel || 'Contado'}`);

    // Si una factura anulada tiene extorno formal JE-EXT, ambos quedan 'posted' para netear exacto a $0.00 sin volver negativa la caja
    const computedStatus: 'posted' | 'annulled' =
      doc.status === 'annulled' && !invoicesWithFormalReversal.has(doc.id) ? 'annulled' : 'posted';

    unified.push({
      id: doc.id,
      tenant_id: tenantId,
      document_id: doc.id,
      entry_number: doc.document_number?.startsWith('JE-')
        ? doc.document_number
        : `NIIF-${String(entryIdx++).padStart(4, '0')}`,
      entry_date: dateStr,
      description: entryDescription,
      total_debit: totalDebit,
      total_credit: totalCredit,
      status: computedStatus,
      lines,
      created_at: doc.created_at,
      source_document_ref: sourceRef,
      products: docProducts,
      payment_method: docPaymentMethod || undefined,
      bank_name: docBankName || undefined,
      payment_method_label: docMethodLabel || undefined,
    });
  });

  unified.sort((a, b) => new Date(b.entry_date).getTime() - new Date(a.entry_date).getTime());
  return unified;
}

export async function getJournalEntriesAction(
  tenantId: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<JournalEntriesResult> {
  return measureTelemetry('accounting.getJournalEntries', tenantId, async () => {
    try {
      const securityCheck = await validateUserTenantAccess(actor, tenantId);
      if (!securityCheck.authorized) {
        throw new Error(securityCheck.error || 'Acceso denegado.');
      }
      if (!tenantId) return { success: true, data: [] };

      const resolvedFilter = resolveFiscalPeriodBounds(filter);
      const allEntries = await loadNormalizedJournalEntries(tenantId, resolvedFilter?.endDate);
      const filtered = filterEntries(allEntries, resolvedFilter);

      return {
        success: true,
        data: filtered,
        totalCount: filtered.length,
      };
    } catch (err: any) {
      console.error('[getJournalEntriesAction Error]:', (err as Error).message);
      return { success: false, error: (err as Error).message, data: [] };
    }
  }, { actorEmail: actor?.email });
}

function computeTrialBalanceFromEntries(
  allEntriesUpToEndDate: JournalEntry[],
  resolvedFilter: FiscalPeriodFilter | undefined | null
): {
  rows: TrialBalanceRow[];
  initialTotals: { debit: number; credit: number };
  periodTotals: { debit: number; credit: number };
  finalTotals: { debit: number; credit: number };
} {
  const startCutoffMs = resolvedFilter?.startDate
    ? new Date(`${resolvedFilter.startDate}T00:00:00.000Z`).getTime()
    : null;
  const endCutoffMs = resolvedFilter?.endDate
    ? new Date(`${resolvedFilter.endDate}T23:59:59.999Z`).getTime()
    : null;

  const initialTotalsMap = new Map<string, { debit: Decimal; credit: Decimal }>();
  const periodTotalsMap = new Map<string, { debit: Decimal; credit: Decimal }>();

  for (const entry of allEntriesUpToEndDate) {
    if (entry.status === 'annulled') continue;
    const entryMs = new Date(entry.entry_date || entry.created_at || 0).getTime();
    if (endCutoffMs !== null && entryMs > endCutoffMs) continue;

    const isOpening = startCutoffMs !== null && entryMs < startCutoffMs;
    const targetMap = isOpening ? initialTotalsMap : periodTotalsMap;

    for (const line of entry.lines) {
      const code = normalizeLegacyAccountCode(line.account_code);
      const cur = targetMap.get(code) || { debit: new Decimal(0), credit: new Decimal(0) };
      cur.debit = cur.debit.plus(line.debit || 0);
      cur.credit = cur.credit.plus(line.credit || 0);
      targetMap.set(code, cur);
    }
  }

  const seenLeafCodes = new Set([
    ...Array.from(initialTotalsMap.keys()),
    ...Array.from(periodTotalsMap.keys()),
  ]);
  const chartCodes = new Set(DEFAULT_CHART_OF_ACCOUNTS.map((n) => n.code));
  const extraNodes = Array.from(seenLeafCodes)
    .filter((code) => !chartCodes.has(code))
    .map((code) => ({
      code,
      name: `Cuenta Auxiliar ${code}`,
      type: (code.startsWith('1')
        ? 'asset'
        : code.startsWith('2')
          ? 'liability'
          : code.startsWith('4')
            ? 'revenue'
            : code.startsWith('5')
              ? 'expense'
              : 'equity') as 'asset' | 'liability' | 'equity' | 'revenue' | 'expense',
      level: code.split('.').length,
      parentCode: code.includes('.') ? code.split('.').slice(0, -1).join('.') : undefined,
      isHeader: false,
      nature: (code.startsWith('1') || code.startsWith('5') ? 'debit' : 'credit') as 'debit' | 'credit',
    }));

  const allNodes = [...DEFAULT_CHART_OF_ACCOUNTS, ...extraNodes];

  const rows: TrialBalanceRow[] = allNodes.map((node) => {
    let initDeb = new Decimal(0);
    let initCred = new Decimal(0);
    let perDeb = new Decimal(0);
    let perCred = new Decimal(0);

    if (node.isHeader) {
      const prefix = `${node.code}.`;
      initialTotalsMap.forEach((vals, code) => {
        if (code === node.code || code.startsWith(prefix)) {
          initDeb = initDeb.plus(vals.debit);
          initCred = initCred.plus(vals.credit);
        }
      });
      periodTotalsMap.forEach((vals, code) => {
        if (code === node.code || code.startsWith(prefix)) {
          perDeb = perDeb.plus(vals.debit);
          perCred = perCred.plus(vals.credit);
        }
      });
    } else {
      const iVals = initialTotalsMap.get(node.code);
      if (iVals) {
        initDeb = iVals.debit;
        initCred = iVals.credit;
      }
      const pVals = periodTotalsMap.get(node.code);
      if (pVals) {
        perDeb = pVals.debit;
        perCred = pVals.credit;
      }
    }

    const totalDebitAcc = initDeb.plus(perDeb);
    const totalCreditAcc = initCred.plus(perCred);

    let initialDebitNet = 0;
    let initialCreditNet = 0;
    if (initDeb.greaterThanOrEqualTo(initCred)) {
      initialDebitNet = initDeb.minus(initCred).toDecimalPlaces(2).toNumber();
    } else {
      initialCreditNet = initCred.minus(initDeb).toDecimalPlaces(2).toNumber();
    }

    let finalDebit = 0;
    let finalCredit = 0;
    if (totalDebitAcc.greaterThanOrEqualTo(totalCreditAcc)) {
      finalDebit = totalDebitAcc.minus(totalCreditAcc).toDecimalPlaces(2).toNumber();
    } else {
      finalCredit = totalCreditAcc.minus(totalDebitAcc).toDecimalPlaces(2).toNumber();
    }

    return {
      account_code: node.code,
      account_name: node.name,
      account_type: node.type,
      nature: node.nature || (node.type === 'asset' || node.type === 'expense' ? 'debit' : 'credit'),
      parentCode: node.parentCode,
      initial_debit: initialDebitNet,
      initial_credit: initialCreditNet,
      period_debit: perDeb.toDecimalPlaces(2).toNumber(),
      period_credit: perCred.toDecimalPlaces(2).toNumber(),
      final_debit: finalDebit,
      final_credit: finalCredit,
      isHeader: node.isHeader,
      level: node.level,
    };
  });

  const nonHeaders = rows.filter((r) => !r.isHeader);
  const sum = (fn: (r: TrialBalanceRow) => number) =>
    nonHeaders.reduce((acc, r) => acc.plus(fn(r)), new Decimal(0)).toDecimalPlaces(2).toNumber();

  return {
    rows,
    initialTotals: { debit: sum((r) => r.initial_debit), credit: sum((r) => r.initial_credit) },
    periodTotals: { debit: sum((r) => r.period_debit), credit: sum((r) => r.period_credit) },
    finalTotals: { debit: sum((r) => r.final_debit), credit: sum((r) => r.final_credit) },
  };
}

function buildIncomeStatementFromRows(
  rows: TrialBalanceRow[],
  filter: FiscalPeriodFilter | undefined | null
): IncomeStatementReport {
  const revenueRows: Array<{ code: string; name: string; amount: number }> = [];
  const costRows: Array<{ code: string; name: string; amount: number }> = [];
  const expenseRows: Array<{ code: string; name: string; amount: number }> = [];
  const otherRows: Array<{ code: string; name: string; amount: number }> = [];

  let totalRevenue = new Decimal(0);
  let totalCostOfSales = new Decimal(0);
  let totalOperatingExpenses = new Decimal(0);
  let totalOtherIncomeExpenses = new Decimal(0);

  rows.forEach((row) => {
    if (row.isHeader) return;

    // Estado de Resultados mide el flujo del período seleccionado (period_debit vs period_credit)
    if (row.account_code.startsWith('4.1')) {
      const amt = new Decimal(row.period_credit).minus(row.period_debit).toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        revenueRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalRevenue = totalRevenue.plus(amt);
      }
    } else if (row.account_code.startsWith('4.2')) {
      const amt = new Decimal(row.period_credit).minus(row.period_debit).toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        otherRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalOtherIncomeExpenses = totalOtherIncomeExpenses.plus(amt);
      }
    } else if (row.account_code === '5.1' || row.account_code.startsWith('5.1.')) {
      const amt = new Decimal(row.period_debit).minus(row.period_credit).toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        costRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalCostOfSales = totalCostOfSales.plus(amt);
      }
    } else if (row.account_code === '5.2.02' || row.account_code.startsWith('5.3')) {
      // NIIF NIC 1: Pérdida Cambiaria NIC 21 (5.2.02) y Gastos Financieros (5.3.*) van fuera de Utilidad Operativa (EBIT)
      const amt = new Decimal(row.period_credit).minus(row.period_debit).toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        otherRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalOtherIncomeExpenses = totalOtherIncomeExpenses.plus(amt);
      }
    } else if (row.account_code.startsWith('5.2')) {
      const amt = new Decimal(row.period_debit).minus(row.period_credit).toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        expenseRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalOperatingExpenses = totalOperatingExpenses.plus(amt);
      }
    }
  });

  const grossProfit = totalRevenue.minus(totalCostOfSales);
  const operatingProfit = grossProfit.minus(totalOperatingExpenses);
  const netProfit = operatingProfit.plus(totalOtherIncomeExpenses);

  return {
    period: filter || { preset: 'all' },
    revenue: { rows: revenueRows, total: totalRevenue.toDecimalPlaces(2).toNumber() },
    costOfSales: { rows: costRows, total: totalCostOfSales.toDecimalPlaces(2).toNumber() },
    grossProfit: grossProfit.toDecimalPlaces(2).toNumber(),
    operatingExpenses: { rows: expenseRows, total: totalOperatingExpenses.toDecimalPlaces(2).toNumber() },
    operatingProfit: operatingProfit.toDecimalPlaces(2).toNumber(),
    otherIncomeExpenses: { rows: otherRows, total: totalOtherIncomeExpenses.toDecimalPlaces(2).toNumber() },
    netProfit: netProfit.toDecimalPlaces(2).toNumber(),
  };
}

function buildBalanceSheetFromRows(rows: TrialBalanceRow[], asOfDate: string): BalanceSheetReport {
  const currentAssetRows: BalanceSheetLine[] = [];
  const nonCurrentAssetRows: BalanceSheetLine[] = [];
  const currentLiabilityRows: BalanceSheetLine[] = [];
  const nonCurrentLiabilityRows: BalanceSheetLine[] = [];
  const equityRows: BalanceSheetLine[] = [];

  let totalCurrentAssets = new Decimal(0);
  let totalNonCurrentAssets = new Decimal(0);
  let totalCurrentLiabilities = new Decimal(0);
  let totalNonCurrentLiabilities = new Decimal(0);
  let totalEquityAccounts = new Decimal(0);
  let cumulativeNetIncome = new Decimal(0);

  for (const row of rows) {
    if (row.isHeader) continue;

    // Saldo neto final con signo natural del rubro
    const debitMinusCredit = new Decimal(row.final_debit).minus(row.final_credit);
    const creditMinusDebit = new Decimal(row.final_credit).minus(row.final_debit);

    if (row.account_code.startsWith('1.1')) {
      const amt = debitMinusCredit.toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        currentAssetRows.push({
          code: row.account_code,
          name: row.account_name,
          amount: amt,
          isContra: row.nature === 'credit',
        });
        totalCurrentAssets = totalCurrentAssets.plus(amt);
      }
    } else if (row.account_code.startsWith('1.2')) {
      const amt = debitMinusCredit.toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        nonCurrentAssetRows.push({
          code: row.account_code,
          name: row.account_name,
          amount: amt,
          isContra: row.nature === 'credit',
        });
        totalNonCurrentAssets = totalNonCurrentAssets.plus(amt);
      }
    } else if (row.account_code.startsWith('2.1')) {
      const amt = creditMinusDebit.toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        currentLiabilityRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalCurrentLiabilities = totalCurrentLiabilities.plus(amt);
      }
    } else if (row.account_code.startsWith('2.2')) {
      const amt = creditMinusDebit.toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        nonCurrentLiabilityRows.push({ code: row.account_code, name: row.account_name, amount: amt });
        totalNonCurrentLiabilities = totalNonCurrentLiabilities.plus(amt);
      }
    } else if (row.account_code.startsWith('3.') || row.account_code.startsWith('6.')) {
      const amt = creditMinusDebit.toDecimalPlaces(2).toNumber();
      if (amt !== 0) {
        equityRows.push({
          code: row.account_code,
          name: row.account_name,
          amount: amt,
          isContra: row.nature === 'debit',
        });
        totalEquityAccounts = totalEquityAccounts.plus(amt);
      }
    } else if (row.account_code.startsWith('4.')) {
      cumulativeNetIncome = cumulativeNetIncome.plus(creditMinusDebit);
    } else if (row.account_code.startsWith('5.')) {
      cumulativeNetIncome = cumulativeNetIncome.minus(debitMinusCredit);
    }
  }

  const totalAssets = totalCurrentAssets.plus(totalNonCurrentAssets).toDecimalPlaces(2);
  const totalLiabilities = totalCurrentLiabilities.plus(totalNonCurrentLiabilities).toDecimalPlaces(2);
  const netIncomeRounded = cumulativeNetIncome.toDecimalPlaces(2);
  const totalEquity = totalEquityAccounts.plus(netIncomeRounded).toDecimalPlaces(2);
  const totalLiabilitiesAndEquity = totalLiabilities.plus(totalEquity).toDecimalPlaces(2);
  const difference = totalAssets.minus(totalLiabilitiesAndEquity).toDecimalPlaces(2).toNumber();

  return {
    asOfDate,
    currentAssets: { rows: currentAssetRows, total: totalCurrentAssets.toDecimalPlaces(2).toNumber() },
    nonCurrentAssets: { rows: nonCurrentAssetRows, total: totalNonCurrentAssets.toDecimalPlaces(2).toNumber() },
    totalAssets: totalAssets.toNumber(),
    currentLiabilities: { rows: currentLiabilityRows, total: totalCurrentLiabilities.toDecimalPlaces(2).toNumber() },
    nonCurrentLiabilities: { rows: nonCurrentLiabilityRows, total: totalNonCurrentLiabilities.toDecimalPlaces(2).toNumber() },
    totalLiabilities: totalLiabilities.toNumber(),
    equity: { rows: equityRows, total: totalEquityAccounts.toDecimalPlaces(2).toNumber() },
    currentPeriodNetIncome: netIncomeRounded.toNumber(),
    totalEquity: totalEquity.toNumber(),
    totalLiabilitiesAndEquity: totalLiabilitiesAndEquity.toNumber(),
    isBalanced: Math.abs(difference) <= 0.01,
    difference,
  };
}

/**
 * Acción consolidada para /contabilidad: 1 única ronda contra Supabase con los 4 estados + configuración.
 */
export async function getAccountingWorkspaceAction(
  tenantId: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<{
  success: boolean;
  entries?: JournalEntry[];
  trialBalance?: TrialBalanceRow[];
  initialTotals?: { debit: number; credit: number };
  periodTotals?: { debit: number; credit: number };
  finalTotals?: { debit: number; credit: number };
  incomeStatement?: IncomeStatementReport;
  balanceSheet?: BalanceSheetReport;
  settings?: TenantAccountingSettings;
  exchangeRate?: number;
  error?: string;
}> {
  return measureTelemetry('accounting.getWorkspace', tenantId, async () => {
    try {
      const securityCheck = await validateUserTenantAccess(actor, tenantId);
      if (!securityCheck.authorized) {
        return { success: false, error: securityCheck.error || 'Acceso denegado.' };
      }
      if (!tenantId) return { success: true, entries: [], trialBalance: [] };

      const resolvedFilter = resolveFiscalPeriodBounds(filter);
      const [allUpToEnd, settingsRes, fxRes] = await Promise.all([
        loadNormalizedJournalEntries(tenantId, resolvedFilter?.endDate),
        getTenantAccountingSettingsAction(tenantId, actor),
        getExchangeRate('VES', tenantId).catch(() => ({ rate: 0 })),
      ]);

      const periodEntries = filterEntries(allUpToEnd, resolvedFilter);
      const tb = computeTrialBalanceFromEntries(allUpToEnd, resolvedFilter);
      const incomeStatement = buildIncomeStatementFromRows(tb.rows, resolvedFilter);
      const asOfDate = resolvedFilter?.endDate || new Date().toISOString().slice(0, 10);
      const balanceSheet = buildBalanceSheetFromRows(tb.rows, asOfDate);

      return {
        success: true,
        entries: periodEntries,
        trialBalance: tb.rows,
        initialTotals: tb.initialTotals,
        periodTotals: tb.periodTotals,
        finalTotals: tb.finalTotals,
        incomeStatement,
        balanceSheet,
        settings: settingsRes.settings || DEFAULT_TENANT_ACCOUNTING_SETTINGS,
        exchangeRate: Number(fxRes?.rate || 0),
      };
    } catch (err: any) {
      console.error('[getAccountingWorkspaceAction Error]:', (err as Error).message);
      return { success: false, error: (err as Error).message };
    }
  }, { actorEmail: actor?.email });
}

export async function getTrialBalanceAction(
  tenantId: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<TrialBalanceResult> {
  return measureTelemetry('accounting.getTrialBalance', tenantId, async () => {
    try {
      const securityCheck = await validateUserTenantAccess(actor, tenantId);
      if (!securityCheck.authorized) {
        return {
          success: false,
          error: securityCheck.error || 'Acceso denegado.',
          data: [],
          initialTotals: { debit: 0, credit: 0 },
          totals: { debit: 0, credit: 0 },
          finalTotals: { debit: 0, credit: 0 },
        };
      }

      const resolvedFilter = resolveFiscalPeriodBounds(filter);
      const allUpToEnd = await loadNormalizedJournalEntries(tenantId, resolvedFilter?.endDate);
      const tb = computeTrialBalanceFromEntries(allUpToEnd, resolvedFilter);

      return {
        success: true,
        data: tb.rows,
        initialTotals: tb.initialTotals,
        totals: tb.periodTotals,
        finalTotals: tb.finalTotals,
      };
    } catch (err: any) {
      console.error('[getTrialBalanceAction Error]:', (err as Error).message);
      return { success: false, error: (err as Error).message };
    }
  }, { actorEmail: actor?.email });
}

export async function getIncomeStatementAction(
  tenantId: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<IncomeStatementResult> {
  return measureTelemetry('accounting.getIncomeStatement', tenantId, async () => {
    try {
      const securityCheck = await validateUserTenantAccess(actor, tenantId);
      if (!securityCheck.authorized) {
        return { success: false, error: securityCheck.error || 'Acceso denegado.' };
      }

      const trialRes = await getTrialBalanceAction(tenantId, filter, actor);
      if (!trialRes.success || !trialRes.data) {
        return { success: false, error: trialRes.error || 'Error al consultar balance.' };
      }

      return {
        success: true,
        data: buildIncomeStatementFromRows(trialRes.data, filter),
      };
    } catch (err: any) {
      console.error('[getIncomeStatementAction Error]:', (err as Error).message);
      return { success: false, error: (err as Error).message };
    }
  }, { actorEmail: actor?.email });
}

export async function getBalanceSheetAction(
  tenantId: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<BalanceSheetResult> {
  return measureTelemetry('accounting.getBalanceSheet', tenantId, async () => {
    try {
      const securityCheck = await validateUserTenantAccess(actor, tenantId);
      if (!securityCheck.authorized) {
        return { success: false, error: securityCheck.error || 'Acceso denegado.' };
      }

      const resolvedFilter = resolveFiscalPeriodBounds(filter);
      const trialRes = await getTrialBalanceAction(tenantId, resolvedFilter, actor);
      if (!trialRes.success || !trialRes.data) {
        return { success: false, error: trialRes.error || 'Error al consultar Balance General.' };
      }

      const asOfDate = resolvedFilter?.endDate || new Date().toISOString().slice(0, 10);
      return {
        success: true,
        data: buildBalanceSheetFromRows(trialRes.data, asOfDate),
      };
    } catch (err: any) {
      return { success: false, error: (err as Error).message };
    }
  }, { actorEmail: actor?.email });
}

export async function getAccountLedgerAction(
  tenantId: string,
  accountCode: string,
  filter: FiscalPeriodFilter | undefined | null,
  actor: ActionActor
): Promise<{ success: boolean; data?: GeneralLedgerReport; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const resolvedFilter = resolveFiscalPeriodBounds(filter);
    const allUpToEnd = await loadNormalizedJournalEntries(tenantId, resolvedFilter?.endDate);
    const node = findAccountNode(accountCode);
    const nature: 'debit' | 'credit' =
      node?.nature || (accountCode.startsWith('1') || accountCode.startsWith('5') ? 'debit' : 'credit');

    const startCutoffMs = resolvedFilter?.startDate
      ? new Date(`${resolvedFilter.startDate}T00:00:00.000Z`).getTime()
      : null;

    const matchesCode = (lineCode: string) => {
      const norm = normalizeLegacyAccountCode(lineCode);
      if (node?.isHeader) return norm === accountCode || norm.startsWith(`${accountCode}.`);
      return norm === accountCode;
    };

    // Orden cronológico ascendente para calcular saldo corrido acumulado
    const chronological = [...allUpToEnd]
      .filter((e) => e.status !== 'annulled')
      .sort((a, b) => new Date(a.entry_date).getTime() - new Date(b.entry_date).getTime());

    let openingDec = new Decimal(0);
    let runningDec = new Decimal(0);
    let totalDebDec = new Decimal(0);
    let totalCredDec = new Decimal(0);
    const movements: LedgerAccountMovement[] = [];

    for (const entry of chronological) {
      const entryMs = new Date(entry.entry_date || entry.created_at || 0).getTime();
      const isOpening = startCutoffMs !== null && entryMs < startCutoffMs;

      for (const line of entry.lines) {
        if (!matchesCode(line.account_code)) continue;
        const d = new Decimal(line.debit || 0);
        const c = new Decimal(line.credit || 0);
        const signed = nature === 'debit' ? d.minus(c) : c.minus(d);

        if (isOpening) {
          openingDec = openingDec.plus(signed);
          runningDec = openingDec;
        } else {
          if (movements.length === 0) {
            runningDec = openingDec;
          }
          runningDec = runningDec.plus(signed);
          totalDebDec = totalDebDec.plus(d);
          totalCredDec = totalCredDec.plus(c);
          movements.push({
            entryId: entry.id,
            entryNumber: entry.entry_number || entry.id.slice(0, 6),
            date: entry.entry_date,
            description: line.description || entry.description,
            sourceRef: entry.source_document_ref,
            accountCode: normalizeLegacyAccountCode(line.account_code),
            accountName: line.account_name,
            debit: d.toDecimalPlaces(2).toNumber(),
            credit: c.toDecimalPlaces(2).toNumber(),
            runningBalance: runningDec.toDecimalPlaces(2).toNumber(),
          });
        }
      }
    }

    const openingBalance = openingDec.toDecimalPlaces(2).toNumber();
    const closingBalance = (movements.length > 0 ? runningDec : openingDec).toDecimalPlaces(2).toNumber();

    return {
      success: true,
      data: {
        accountCode,
        accountName: node?.name || getAccountName(accountCode),
        nature,
        openingBalance,
        movements,
        totalDebit: totalDebDec.toDecimalPlaces(2).toNumber(),
        totalCredit: totalCredDec.toDecimalPlaces(2).toNumber(),
        closingBalance,
      },
    };
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Registra un asiento manual NIIF (incluyendo fallback seguro a documents si journal_entries no existe en BD).
 */
export async function createJournalEntryAction(
  payload: {
    entry_date?: string;
    description: string;
    lines: Array<{
      account_code: string;
      account_name?: string;
      debit: number;
      credit: number;
      description?: string;
    }>;
  },
  tenantId: string,
  actor: KernelActor
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  return measureTelemetry('accounting.createJournalEntry', tenantId, async () => {
    try {
      const rateCheck = checkRateLimit(actor.email, 'mutation');
      if (!rateCheck.allowed) {
        return { success: false, error: 'Demasiadas solicitudes. Reintenta en unos segundos.' };
      }

      const security = await validateKernelAccess(actor, tenantId, 'contabilidad');
      if (!security.authorized) {
        return { success: false, error: security.error || 'Acceso denegado para crear asientos contables.' };
      }

      if (!payload.description || !payload.description.trim()) {
        return { success: false, error: 'La descripción del asiento contable es requerida.' };
      }

      if (!payload.lines || payload.lines.length < 2) {
        return { success: false, error: 'Un asiento contable requiere al menos 2 movimientos (débito y crédito).' };
      }

      const formattedLines = payload.lines.map((line) => {
        const code = normalizeLegacyAccountCode(line.account_code);
        return {
          account_code: code,
          account_name: line.account_name || getAccountName(code),
          debit: Number(line.debit || 0),
          credit: Number(line.credit || 0),
          description: line.description || payload.description,
        };
      });

      const kernelRes = await createKernelJournalEntry({
        tenant_id: tenantId,
        entry_date: payload.entry_date,
        description: payload.description,
        lines: formattedLines,
      });

      if (kernelRes.success) return kernelRes;

      // Si las tablas journal_entries aún no existen en PostgreSQL, persistir en documents (CHECK-safe)
      if (kernelRes.error && /journal_entries|PGRST205|does not exist|schema cache/i.test(kernelRes.error)) {
        const totalDebit = formattedLines.reduce((s, l) => s + l.debit, 0);
        const { data: doc, error: docErr } = await supabaseAdmin
          .from('documents')
          .insert([
            {
              tenant_id: tenantId,
              type: 'invoice',
              status: 'invoiced',
              issue_date: payload.entry_date || new Date().toISOString(),
              document_number: `JE-MAN-${Date.now().toString().slice(-6)}`,
              subtotal_amount: totalDebit,
              tax_amount: 0,
              total_amount: totalDebit,
              metadata: {
                actual_type: 'journal_entry',
                notes: payload.description,
                journal_lines: formattedLines,
                created_by: actor.email,
                timestamp: new Date().toISOString(),
              },
            },
          ])
          .select('id')
          .single();
        if (docErr) return { success: false, error: docErr.message };
        return { success: true, entryId: doc.id };
      }

      return kernelRes;
    } catch (err: any) {
      console.error('[createJournalEntryAction Error]:', (err as Error).message);
      return { success: false, error: (err as Error).message };
    }
  }, { actorEmail: actor?.email });
}

/**
 * Extorno contable limpio para asientos manuales u operativos que no sean ventas de POS.
 */
export async function reverseManualJournalEntryAction(
  entryId: string,
  reason: string,
  tenantId: string,
  actor: KernelActor
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  try {
    const security = await validateKernelAccess(actor, tenantId, 'contabilidad');
    if (!security.authorized) {
      return { success: false, error: security.error || 'Acceso denegado.' };
    }
    const cleanReason = reason?.trim() || 'Extorno contable administrativo';
    const entries = await loadNormalizedJournalEntries(tenantId);
    const target = entries.find((e) => e.id === entryId);
    if (!target) {
      return { success: false, error: 'Asiento original no encontrado.' };
    }

    const reversedLines = target.lines.map((l) => ({
      account_code: l.account_code,
      account_name: l.account_name,
      debit: l.credit,
      credit: l.debit,
      description: `Reverso (${cleanReason}): ${l.description || target.description}`,
    }));

    return await createJournalEntryAction(
      {
        entry_date: new Date().toISOString(),
        description: `Extorno ${target.entry_number || ''} · ${cleanReason}`,
        lines: reversedLines,
      },
      tenantId,
      actor
    );
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}

function getAccountName(code: string): string {
  const match = DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === code);
  return match?.name || `Cuenta ${code}`;
}

function filterEntries(list: JournalEntry[], filter?: FiscalPeriodFilter | null): JournalEntry[] {
  if (!filter) return list;
  const startMs = filter.startDate ? new Date(`${filter.startDate}T00:00:00.000Z`).getTime() : null;
  const endMs = filter.endDate ? new Date(`${filter.endDate}T23:59:59.999Z`).getTime() : null;
  const q = filter.search?.trim().toLowerCase() || '';
  const acct = filter.accountCode?.trim() || '';

  return list.filter((e) => {
    if (filter.status && filter.status !== 'all' && e.status !== filter.status) return false;
    const ms = new Date(e.entry_date || e.created_at || 0).getTime();
    if (startMs !== null && ms < startMs) return false;
    if (endMs !== null && ms > endMs) return false;

    if (acct) {
      const hasAcc = e.lines.some(
        (l) => l.account_code === acct || l.account_code.startsWith(`${acct}.`)
      );
      if (!hasAcc) return false;
    }

    if (q) {
      const hay = `${e.description} ${e.entry_number || ''} ${e.source_document_ref || ''} ${(e.products || []).join(' ')} ${e.lines.map((l) => `${l.account_code} ${l.account_name}`).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function resolveFiscalPeriodBounds(filter?: FiscalPeriodFilter | null): FiscalPeriodFilter | undefined | null {
  if (!filter) return filter;
  if (filter.startDate || filter.endDate) return filter;

  // Soporte explícito para filtros de URL (?year=2026&month=11)
  if (filter.year) {
    const y = Number(filter.year);
    if (filter.month && filter.month >= 1 && filter.month <= 12) {
      const m = Number(filter.month) - 1;
      const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
      const lastDay = new Date(y, m + 1, 0).getDate();
      const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      return { ...filter, startDate: start, endDate: end };
    }
    return { ...filter, startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (filter.preset === 'this_month') {
    const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m + 1, 0).getDate();
    const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { ...filter, startDate: start, endDate: end };
  }
  if (filter.preset === 'last_month') {
    const prev = new Date(y, m - 1, 1);
    const py = prev.getFullYear();
    const pm = prev.getMonth();
    const start = `${py}-${String(pm + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(py, pm + 1, 0).getDate();
    const end = `${py}-${String(pm + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { ...filter, startDate: start, endDate: end };
  }
  if (filter.preset === 'this_quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    const start = `${y}-${String(qStartMonth + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(y, qStartMonth + 3, 0).getDate();
    const end = `${y}-${String(qStartMonth + 3).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { ...filter, startDate: start, endDate: end };
  }
  if (filter.preset === 'this_year') {
    return { ...filter, startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }

  return filter;
}
