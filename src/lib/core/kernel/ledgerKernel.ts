/**
 * Rendo Kernel - Financial Ledger Engine (Partida Doble NIIF / IFRS)
 *
 * Capa inmutable para la generación de asientos contables de partida doble
 * con aritmética exacta Decimal.js, validación contra cuentas padre y soporte de fecha contable.
 */

import Decimal from 'decimal.js';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { findAccountNode, normalizeLegacyAccountCode } from '@/lib/core/accounting/chartOfAccounts';

export interface JournalEntryLine {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntryPayload {
  tenant_id: string;
  document_id?: string;
  entry_date?: string;
  description: string;
  lines: JournalEntryLine[];
}

export async function createKernelJournalEntry(
  payload: JournalEntryPayload
): Promise<{ success: boolean; entryId?: string; error?: string }> {
  try {
    if (!payload.lines || payload.lines.length < 2) {
      throw new Error('Un asiento contable requiere al menos 2 líneas (débito y crédito).');
    }

    const normalizedLines: JournalEntryLine[] = [];
    let totalDebitDec = new Decimal(0);
    let totalCreditDec = new Decimal(0);

    for (const rawLine of payload.lines) {
      const d = new Decimal(Number(rawLine.debit || 0)).toDecimalPlaces(2);
      const c = new Decimal(Number(rawLine.credit || 0)).toDecimalPlaces(2);

      if (d.isNegative() || c.isNegative()) {
        throw new Error(`Monto negativo no permitido en cuenta ${rawLine.account_code}.`);
      }
      if (d.isZero() && c.isZero()) {
        continue; // Omitir líneas en $0.00 sin contaminar el asiento
      }
      if (d.greaterThan(0) && c.greaterThan(0)) {
        throw new Error(`La línea de cuenta ${rawLine.account_code} no puede tener Débito y Crédito positivos simultáneamente.`);
      }

      const safeCode = normalizeLegacyAccountCode(rawLine.account_code.trim());
      const node = findAccountNode(safeCode);
      if (node?.isHeader) {
        throw new Error(`La cuenta ${safeCode} (${node.name}) es un rubro agrupador y no admite imputación directa.`);
      }

      totalDebitDec = totalDebitDec.plus(d);
      totalCreditDec = totalCreditDec.plus(c);
      normalizedLines.push({
        account_code: safeCode,
        account_name: rawLine.account_name || node?.name || `Cuenta ${safeCode}`,
        debit: d.toNumber(),
        credit: c.toNumber(),
        description: rawLine.description || payload.description,
      });
    }

    if (normalizedLines.length < 2) {
      throw new Error('El asiento debe conservar al menos 2 movimientos válidos distintos de cero.');
    }

    const totalDebit = totalDebitDec.toDecimalPlaces(2).toNumber();
    const totalCredit = totalCreditDec.toDecimalPlaces(2).toNumber();

    // Validación NIIF estricta con Decimal.js: Partida Doble Exacta
    if (totalDebitDec.minus(totalCreditDec).abs().greaterThan(0.001)) {
      throw new Error(
        `Asiento contable desbalanceado: Débitos ($${totalDebit.toFixed(2)}) !== Créditos ($${totalCredit.toFixed(2)}).`
      );
    }

    const effectiveEntryDate = payload.entry_date || new Date().toISOString();

    // Intento 1: Transacción Atómica ACID vía RPC en PostgreSQL
    try {
      const { data: rpcData, error: rpcErr } = await supabaseAdmin.rpc('insert_journal_transaction', {
        p_tenant_id: payload.tenant_id,
        p_document_id: payload.document_id || null,
        p_entry_date: effectiveEntryDate,
        p_description: payload.description,
        p_lines: normalizedLines,
      });

      if (!rpcErr && rpcData && (rpcData as any).success) {
        return { success: true, entryId: (rpcData as any).entry_id };
      }

      // Compatibilidad con firma RPC previa sin p_entry_date
      if (rpcErr && rpcErr.message?.includes('p_entry_date')) {
        const { data: rpcLegacy, error: rpcLegacyErr } = await supabaseAdmin.rpc('insert_journal_transaction', {
          p_tenant_id: payload.tenant_id,
          p_document_id: payload.document_id || null,
          p_description: payload.description,
          p_lines: normalizedLines,
        });
        if (!rpcLegacyErr && rpcLegacy && (rpcLegacy as any).success) {
          return { success: true, entryId: (rpcLegacy as any).entry_id };
        }
      }
    } catch {
      // Si la función RPC no existe en la base de datos, continuar con fallback
    }

    // Intento 2 (Fallback): Inserción en tablas journal_entries + journal_entry_lines
    const { data: header, error: headerErr } = await supabaseAdmin
      .from('journal_entries')
      .insert([
        {
          tenant_id: payload.tenant_id,
          document_id: payload.document_id || null,
          entry_date: effectiveEntryDate,
          description: payload.description,
          total_debit: totalDebit,
          total_credit: totalCredit,
        },
      ])
      .select('id')
      .single();

    if (headerErr) throw headerErr;

    const linesToInsert = normalizedLines.map((line) => ({
      journal_entry_id: header.id,
      account_code: line.account_code,
      account_name: line.account_name,
      debit: line.debit,
      credit: line.credit,
      description: line.description || payload.description,
    }));

    const { error: linesErr } = await supabaseAdmin
      .from('journal_entry_lines')
      .insert(linesToInsert);

    if (linesErr) {
      await supabaseAdmin.from('journal_entries').delete().eq('id', header.id);
      throw linesErr;
    }

    return { success: true, entryId: header.id };
  } catch (err: unknown) {
    console.error('[LedgerKernel Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}
