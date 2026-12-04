/**
 * Rendo - Motor de Revaluación por Diferencia en Cambio (NIIF 21 / IAS 21)
 *
 * Calcula y genera los asientos de ajuste en moneda funcional (USD) por la variación
 * en la tasa oficial de cambio (BCV) sobre partidas monetarias denominadas en VES.
 */

import { getExchangeRate, convertUSDToLocal } from '@/lib/core/currencyEngine';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';
import Decimal from 'decimal.js';

export interface FXRevaluationResult {
  previousRate: number;
  currentRate: number;
  unrealizedGainLossUsd: number;
  unrealizedGainLossVes: number;
  adjustedLocalTotal: number;
  journalEntryId?: string;
}

export async function processFXRevaluation(
  tenantId: string,
  totalUSDReceivables: number,
  historicalBookedRate: number
): Promise<{ success: boolean; result?: FXRevaluationResult; error?: string }> {
  try {
    const currentFx = await getExchangeRate('VES', tenantId);
    const newRate = currentFx.rate;

    if (!newRate || newRate <= 0 || !historicalBookedRate || historicalBookedRate <= 0) {
      return { success: false, error: 'Tasas de cambio inválidas para ejecutar la revaluación NIC 21.' };
    }

    if (newRate === historicalBookedRate || totalUSDReceivables <= 0) {
      return {
        success: true,
        result: {
          previousRate: historicalBookedRate,
          currentRate: newRate,
          unrealizedGainLossUsd: 0,
          unrealizedGainLossVes: 0,
          adjustedLocalTotal: convertUSDToLocal(totalUSDReceivables, newRate),
        },
      };
    }

    const previousLocal = new Decimal(totalUSDReceivables).times(historicalBookedRate);
    const newLocal = new Decimal(totalUSDReceivables).times(newRate);
    const diffVesDecimal = newLocal.minus(previousLocal).toDecimalPlaces(2);
    // CRÍTICO NIC 21: Convertir la variación en VES a moneda funcional USD dividiendo entre la tasa vigente
    const diffUsdDecimal = diffVesDecimal.dividedBy(newRate).toDecimalPlaces(2);
    const diffUsd = diffUsdDecimal.toNumber();

    if (Math.abs(diffUsd) === 0) {
      return {
        success: true,
        result: {
          previousRate: historicalBookedRate,
          currentRate: newRate,
          unrealizedGainLossUsd: 0,
          unrealizedGainLossVes: diffVesDecimal.toNumber(),
          adjustedLocalTotal: newLocal.toNumber(),
        },
      };
    }

    let entryResult;
    if (diffUsd > 0) {
      entryResult = await createKernelJournalEntry({
        tenant_id: tenantId,
        description: `Ajuste NIC 21 Revaluación Cambiaria (Tasa ${historicalBookedRate} -> ${newRate} ${currentFx.currency})`,
        lines: [
          {
            account_code: '1.1.02.01',
            account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)',
            debit: diffUsd,
            credit: 0,
          },
          {
            account_code: '4.2.01',
            account_name: 'Ingresos por Diferencial Cambiario (NIC 21) / Otros Ingresos',
            debit: 0,
            credit: diffUsd,
          },
        ],
      });
    } else {
      const absLossUsd = Math.abs(diffUsd);
      entryResult = await createKernelJournalEntry({
        tenant_id: tenantId,
        description: `Ajuste NIC 21 Revaluación Cambiaria (Tasa ${historicalBookedRate} -> ${newRate} ${currentFx.currency})`,
        lines: [
          {
            account_code: '5.2.02',
            account_name: 'Pérdida por Diferencia en Cambio (NIC 21)',
            debit: absLossUsd,
            credit: 0,
          },
          {
            account_code: '1.1.02.01',
            account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)',
            debit: 0,
            credit: absLossUsd,
          },
        ],
      });
    }

    return {
      success: true,
      result: {
        previousRate: historicalBookedRate,
        currentRate: newRate,
        unrealizedGainLossUsd: diffUsd,
        unrealizedGainLossVes: diffVesDecimal.toNumber(),
        adjustedLocalTotal: newLocal.toNumber(),
        journalEntryId: entryResult?.entryId,
      },
    };
  } catch (err: unknown) {
    console.error('[FXRevaluationEngine Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}
