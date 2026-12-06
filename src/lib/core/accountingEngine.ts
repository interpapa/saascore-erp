import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { Document } from '@/lib/api/documents';
import Decimal from 'decimal.js';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';

export interface JournalEntryLine {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
}

const SERVICE_SOURCES = new Set([
  'odontologia',
  'dental_consultation',
  'clinica',
  'ginecologia',
  'cardiologia',
  'pediatria',
  'dermatologia',
  'traumatologia',
  'oftalmologia',
  'barberia',
  'grooming',
  'calendario',
  'reserva',
  'spa',
  'estetica',
]);

/**
 * Genera el Asiento Contable (Doble Partida NIIF) basado en un documento emitido.
 * Incluye clasificación Productos vs Servicios, IGTF 3% separado en 2.1.02.03 y Costo de Ventas NIC 2.
 */
export function buildInvoiceJournalLines(invoice: Document): JournalEntryLine[] {
  const meta = (invoice.metadata as any) || {};
  const paymentMethod = String(meta.payment_method || (invoice as any).payment_method || '')
    .toLowerCase()
    .trim();
  const bankName = meta.bank_name ? String(meta.bank_name).trim() : '';
  let payments = Array.isArray(meta.payments) ? meta.payments : null;
  if (!payments && meta.payment_breakdown && typeof meta.payment_breakdown === 'object') {
    const bd = meta.payment_breakdown as Record<string, number>;
    payments = Object.entries(bd)
      .filter(([_, amt]) => typeof amt === 'number' && amt > 0)
      .map(([method, amount]) => ({ method, amount }));
  }

  const getFundAccount = (method: string) => {
    const m = (method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    if (m === 'credit' || m === 'credito') {
      return { account_code: '1.1.02.01', account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)' };
    }
    if (['binance', 'binance_pay', 'usdt', 'crypto', 'cripto'].includes(m)) {
      return { account_code: '1.1.01.04', account_name: 'Billeteras Digitales y Cripto (Binance / USDT)' };
    }
    if (['zelle'].includes(m)) {
      return { account_code: '1.1.01.03', account_name: 'Cuentas Bancarias y Digitales en Divisas (Zelle / USD)' };
    }
    if (['pago_movil', 'pagomovil', 'card', 'tarjeta', 'pos', 'punto', 'transfer', 'transferencia', 'bank'].includes(m)) {
      const bankSuffix = bankName ? ` (${bankName})` : '';
      return { account_code: '1.1.01.02', account_name: `Bancos Nacionales (${m}${bankSuffix})` };
    }
    if (m === 'cash_ves') {
      return { account_code: '1.1.01.06', account_name: 'Caja Efectivo Moneda Local (Bs)' };
    }
    return { account_code: '1.1.01.01', account_name: 'Caja Principal (Efectivo USD)' };
  };

  const debitLines: JournalEntryLine[] = [];

  if (paymentMethod === 'mixed' && payments && payments.length > 0) {
    let allocatedTotal = new Decimal(0);
    for (const p of payments) {
      if (p.is_installment) continue;
      const pAmount = new Decimal(Number(p.amount || 0));
      if (pAmount.greaterThan(0)) {
        const acc = getFundAccount(p.method);
        allocatedTotal = allocatedTotal.plus(pAmount);
        debitLines.push({
          account_code: acc.account_code,
          account_name: acc.account_name,
          debit: pAmount.toDecimalPlaces(2).toNumber(),
          credit: 0,
        });
      }
    }
    const diff = new Decimal(invoice.total_amount).minus(allocatedTotal);
    if (!diff.isZero()) {
      if (debitLines.length > 0) {
        debitLines[0].debit = new Decimal(debitLines[0].debit).plus(diff).toDecimalPlaces(2).toNumber();
      } else {
        const acc = getFundAccount(paymentMethod);
        debitLines.push({
          account_code: acc.account_code,
          account_name: acc.account_name,
          debit: new Decimal(invoice.total_amount).toDecimalPlaces(2).toNumber(),
          credit: 0,
        });
      }
    }
  } else {
    const acc = getFundAccount(paymentMethod);
    debitLines.push({
      account_code: acc.account_code,
      account_name: acc.account_name,
      debit: new Decimal(invoice.total_amount).toDecimalPlaces(2).toNumber(),
      credit: 0,
    });
  }

  const cartLines = Array.isArray(meta.cart_lines) ? meta.cart_lines : [];
  const isDebtPayment = Boolean(meta.is_debt_payment || Number(meta.debt_payment_amount || 0) > 0);
  const hasExplicitSourceService = SERVICE_SOURCES.has(String(meta.source || '').toLowerCase());
  const allCartAreServices =
    cartLines.length > 0 && cartLines.every((cl: any) => cl.type === 'service');
  const isServiceSale = hasExplicitSourceService || allCartAreServices;

  const revenueAccountCode = isDebtPayment
    ? '1.1.02.01'
    : (isServiceSale ? '4.1.02' : '4.1.01');
  const revenueAccountName = isDebtPayment
    ? 'Clientes Nacionales / Comerciales por Cobrar (AR)'
    : isServiceSale
      ? 'Ingresos por Servicios Profesionales, Clínicos y Estéticos'
      : 'Ventas de Productos y Mercancías';

  const lines: JournalEntryLine[] = [
    ...debitLines,
    {
      account_code: revenueAccountCode,
      account_name: revenueAccountName,
      debit: 0,
      credit: new Decimal(invoice.subtotal_amount).toDecimalPlaces(2).toNumber(),
    },
  ];

  // Costo de Ventas NIC 2 automático para artículos físicos vendidos con costo > 0
  if (cartLines.length > 0) {
    let cogsTotal = new Decimal(0);
    for (const cl of cartLines) {
      if (cl.type === 'service') continue;
      const qty = new Decimal(Number(cl.quantity || 1));
      const unitCost = new Decimal(Number(cl.unit_cost ?? cl.cost ?? 0));
      if (qty.greaterThan(0) && unitCost.greaterThan(0)) {
        cogsTotal = cogsTotal.plus(qty.times(unitCost));
      }
    }
    const cogsRounded = cogsTotal.toDecimalPlaces(2);
    if (cogsRounded.greaterThan(0)) {
      lines.push(
        {
          account_code: '5.1.01',
          account_name: 'Costo de Ventas de Mercancías (Kardex AVCO)',
          debit: cogsRounded.toNumber(),
          credit: 0,
        },
        {
          account_code: '1.1.03.01',
          account_name: 'Inventario de Mercancías para la Venta',
          debit: 0,
          credit: cogsRounded.toNumber(),
        }
      );
    }
  }

  // Provisión de honorarios médicos/especialistas por pagar
  const commissionPercent = Number(meta.doctor_commission_percent || meta.doctor?.commissionPercent || 0);
  if (commissionPercent > 0 && invoice.subtotal_amount > 0) {
    const honorarium = new Decimal(invoice.subtotal_amount)
      .times(commissionPercent)
      .dividedBy(100)
      .toDecimalPlaces(2)
      .toNumber();
    if (honorarium > 0) {
      const doctorLabel = meta.doctor_name || meta.doctor?.name ? ` (${meta.doctor_name || meta.doctor?.name})` : '';
      lines.push(
        {
          account_code: '5.2.03',
          account_name: `Honorarios Médicos, Odontológicos y Profesionales${doctorLabel}`,
          debit: honorarium,
          credit: 0,
        },
        {
          account_code: '2.1.01.02',
          account_name: `Honorarios Médicos, Odontológicos y Profesionales por Pagar${doctorLabel}`,
          debit: 0,
          credit: honorarium,
        }
      );
    }
  }

  if (invoice.tax_amount > 0) {
    lines.push({
      account_code: '2.1.02.01',
      account_name: 'Débito Fiscal IVA por Pagar',
      debit: 0,
      credit: new Decimal(invoice.tax_amount).toDecimalPlaces(2).toNumber(),
    });
  }

  // Recargos adicionales discriminando IGTF 3% en 2.1.02.03
  let igtfTotal = new Decimal(0);
  let otherSurchargeTotal = new Decimal(0);
  if (meta.tax_details && Array.isArray(meta.tax_details.surcharges)) {
    meta.tax_details.surcharges.forEach((s: any) => {
      const amt = new Decimal(s.amount || 0);
      if (amt.greaterThan(0)) {
        if (String(s.name || '').toLowerCase().includes('igtf')) {
          igtfTotal = igtfTotal.plus(amt);
        } else {
          otherSurchargeTotal = otherSurchargeTotal.plus(amt);
        }
      }
    });
  }
  if (igtfTotal.isZero() && Number(meta.igtf_amount || 0) > 0) {
    igtfTotal = new Decimal(Number(meta.igtf_amount || 0));
  }

  if (igtfTotal.greaterThan(0)) {
    lines.push({
      account_code: '2.1.02.03',
      account_name: 'IGTF por Pagar (3% SENIAT)',
      debit: 0,
      credit: igtfTotal.toDecimalPlaces(2).toNumber(),
    });
  }
  if (otherSurchargeTotal.greaterThan(0)) {
    lines.push({
      account_code: '2.1.02.02',
      account_name: 'Impuestos, Tasas y Recargos Adicionales por Enterar',
      debit: 0,
      credit: otherSurchargeTotal.toDecimalPlaces(2).toNumber(),
    });
  }

  // Verificar balance exacto del asiento y absorber micro-descuadre en línea de ingresos (4.1.01 / 4.1.02 / 4.1.03)
  const totalDebit = lines.reduce((acc, line) => acc.plus(new Decimal(line.debit)), new Decimal(0));
  const totalCredit = lines.reduce((acc, line) => acc.plus(new Decimal(line.credit)), new Decimal(0));

  const diff = totalDebit.minus(totalCredit);
  if (!diff.isZero()) {
    if (diff.abs().lessThanOrEqualTo(0.02)) {
      const salesLine = lines.find(
        (l) => l.account_code === '4.1.01' || l.account_code === '4.1.02' || l.account_code === '4.1.03' || (l.account_code === '1.1.02.01' && l.credit > 0)
      );
      if (salesLine) {
        salesLine.credit = new Decimal(salesLine.credit).plus(diff).toDecimalPlaces(2).toNumber();
      }
    } else {
      throw new Error(
        `[CRÍTICO] Asiento contable descuadrado: Débito ${totalDebit.toFixed(2)} vs Crédito ${totalCredit.toFixed(2)}`
      );
    }
  }

  return lines;
}

export async function generateJournalEntryForInvoice(invoice: Document, tenantId: string) {
  const lines = buildInvoiceJournalLines(invoice);
  const totalDebit = lines.reduce((acc, line) => acc.plus(new Decimal(line.debit)), new Decimal(0));
  const meta = (invoice.metadata as any) || {};
  const paymentMethod = meta.payment_method || (invoice as any).payment_method || 'cash_usd';
  const bankName = meta.bank_name ? String(meta.bank_name).trim() : '';

  const getMethodReadable = (m: string) => {
    const raw = (m || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    if (raw === 'binance' || raw === 'binance_pay' || raw === 'usdt' || raw === 'crypto') return 'Binance Pay (USDT)';
    if (raw.includes('zelle')) return 'Zelle';
    if (raw.includes('pago_movil') || raw.includes('pagomovil')) return 'Pago Móvil';
    if (raw.includes('card') || raw.includes('tarjeta') || raw.includes('pos') || raw.includes('punto')) return 'Punto POS / Tarjeta';
    if (raw.includes('transfer') || raw.includes('bank')) return 'Transferencia Bancaria';
    if (raw.includes('ves')) return 'Efectivo (Bs)';
    if (raw.includes('credit') || raw.includes('credito')) return 'Crédito (CxC)';
    if (raw.includes('mixed') || raw.includes('mixto')) return 'Pago Dividido';
    return 'Efectivo ($ USD)';
  };

  const methodText = getMethodReadable(paymentMethod);
  const paymentChannel = bankName ? `${methodText} · ${bankName}` : methodText;
  const description = `Venta ${invoice.document_number} · ${paymentChannel}`;

  // Idempotencia anti-duplicación: evitar generar dos asientos por la misma factura
  try {
    const { data: existingDoc } = await supabaseAdmin
      .from('documents')
      .select('id')
      .eq('tenant_id', tenantId)
      .contains('metadata', { actual_type: 'journal_entry', source_document_id: invoice.id })
      .limit(1);
    if (existingDoc && existingDoc.length > 0) {
      return existingDoc[0];
    }
  } catch {
    // non-fatal check
  }

  // Registro Primario en Ledger Kernel
  let kernelCreated = false;
  let kernelResult: { success: boolean; entryId?: string } | null = null;
  try {
    const res = await createKernelJournalEntry({
      tenant_id: tenantId,
      document_id: invoice.id,
      entry_date: invoice.issue_date || new Date().toISOString(),
      description,
      lines,
    });
    if (res?.success) {
      kernelCreated = true;
      kernelResult = res;
    }
  } catch {
    // fallback a documents
  }

  if (kernelCreated && kernelResult) {
    return {
      id: kernelResult.entryId,
      tenant_id: tenantId,
      entity_id: invoice.entity_id,
      type: 'journal_entry',
      status: 'invoiced',
      document_number: `JE-INV-${invoice.document_number}`,
      subtotal_amount: totalDebit.toNumber(),
      tax_amount: 0,
      total_amount: totalDebit.toNumber(),
      lines,
    };
  }

  // Respaldo seguro compatible con CHECK constraint ('invoice', 'purchase_order', 'quotation')
  const { data, error } = await supabaseAdmin
    .from('documents')
    .insert([
      {
        tenant_id: tenantId,
        entity_id: invoice.entity_id,
        type: 'invoice',
        status: 'invoiced',
        document_number: `JE-INV-${invoice.document_number}`,
        subtotal_amount: totalDebit.toNumber(),
        tax_amount: 0,
        total_amount: totalDebit.toNumber(),
        metadata: {
          actual_type: 'journal_entry',
          notes: description,
          source_document_id: invoice.id,
          source_document_ref: invoice.document_number,
          payment_method: paymentMethod,
          payment_method_label: paymentChannel,
          bank_name: bankName || null,
          bank_account_id: meta.bank_account_id || null,
          customer_name: meta.customer_snapshot?.name || null,
          cart_lines: meta.cart_lines || [],
          journal_lines: lines,
          timestamp: new Date().toISOString(),
        },
      },
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creando asiento contable en documents:', error);
    throw new Error('Fallo al generar el asiento contable');
  }

  return data;
}

export async function generateJournalEntryForPayroll(
  payrollDoc: Document,
  tenantId: string,
  options?: { deductionsTotal?: number; grossAmount?: number; fundAccountCode?: string }
) {
  const gross = new Decimal(Number(options?.grossAmount ?? payrollDoc.subtotal_amount ?? payrollDoc.total_amount ?? 0)).toDecimalPlaces(2);
  const retentions = new Decimal(Number(options?.deductionsTotal || 0)).toDecimalPlaces(2);
  const netPay = Decimal.max(0, gross.minus(retentions)).toDecimalPlaces(2);
  const fundCode = options?.fundAccountCode || '1.1.01.01';
  const fundName =
    fundCode === '1.1.01.02'
      ? 'Bancos Nacionales (Transferencias)'
      : fundCode === '1.1.01.03'
        ? 'Cuenta Digital Divisas (Zelle / USD)'
        : 'Caja Principal (Efectivo USD)';

  const lines: JournalEntryLine[] = [
    {
      account_code: '5.2.01',
      account_name: 'Sueldos, Salarios y Nómina Base',
      debit: gross.toNumber(),
      credit: 0,
    },
    ...(retentions.greaterThan(0)
      ? [
          {
            account_code: '2.1.03.02',
            account_name: 'Aportes y Retenciones Parafiscales por Pagar (IVSS / FAOV / INCES / RPE)',
            debit: 0,
            credit: retentions.toNumber(),
          },
        ]
      : []),
    {
      account_code: fundCode,
      account_name: fundName,
      debit: 0,
      credit: netPay.toNumber(),
    },
  ];

  let kernelPayrollCreated = false;
  let kernelPayrollResult: { success: boolean; entryId?: string } | null = null;
  try {
    const res = await createKernelJournalEntry({
      tenant_id: tenantId,
      document_id: payrollDoc.id,
      entry_date: payrollDoc.issue_date || new Date().toISOString(),
      description: `Pago de Nómina ${payrollDoc.document_number}`,
      lines,
    });
    if (res?.success) {
      kernelPayrollCreated = true;
      kernelPayrollResult = res;
    }
  } catch {
    // Fallback
  }

  if (kernelPayrollCreated && kernelPayrollResult) {
    return {
      id: kernelPayrollResult.entryId,
      tenant_id: tenantId,
      entity_id: payrollDoc.entity_id,
      type: 'journal_entry',
      status: 'invoiced',
      document_number: `JE-PR-${payrollDoc.document_number}`,
      subtotal_amount: gross.toNumber(),
      tax_amount: 0,
      total_amount: gross.toNumber(),
      lines,
    };
  }

  const { data, error } = await supabaseAdmin
    .from('documents')
    .insert([
      {
        tenant_id: tenantId,
        entity_id: payrollDoc.entity_id,
        type: 'invoice',
        status: 'invoiced',
        document_number: `JE-PR-${payrollDoc.document_number}`,
        subtotal_amount: gross.toNumber(),
        tax_amount: 0,
        total_amount: gross.toNumber(),
        metadata: {
          actual_type: 'journal_entry',
          notes: `Pago de Nómina ${payrollDoc.document_number}`,
          source_document_id: payrollDoc.id,
          journal_lines: lines,
          timestamp: new Date().toISOString(),
        },
      },
    ])
    .select()
    .single();

  if (error) throw error;
  return data;
}
