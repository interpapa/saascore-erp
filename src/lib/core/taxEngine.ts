import Decimal from 'decimal.js';

export interface TaxSurchargeRule {
  id?: string;
  name: string;
  rate: number;
  appliesTo?: 'subtotal' | 'total_with_vat';
  paymentMethods?: string[];
  enabled?: boolean;
}

export interface TenantTaxConfig {
  defaultTaxName: string;
  defaultTaxRate: number;
  enableSurcharges?: boolean;
  surcharges?: TaxSurchargeRule[];
  localizationCode?: string;
}

export interface TaxCalculationResult {
  subtotal: number;
  taxAmount: number;
  total: number;
  details: {
    taxRate: number;
    taxName: string;
    surcharges: Array<{
      name: string;
      amount: number;
      rate: number;
    }>;
  };
}

export type LocalizationCode = 'VE' | 'INTL' | 'MX' | 'CO' | 'US' | string;

export const DEFAULT_TAX_CONFIG: TenantTaxConfig = {
  defaultTaxName: 'IVA',
  defaultTaxRate: 0.16,
  enableSurcharges: false,
  surcharges: [],
  localizationCode: 'INTL',
};

/**
 * Normalizes input configuration or legacy localization code into TenantTaxConfig.
 */
export function resolveTaxConfig(configInput?: TenantTaxConfig | LocalizationCode | null): TenantTaxConfig {
  if (!configInput) {
    return DEFAULT_TAX_CONFIG;
  }

  if (typeof configInput === 'string') {
    switch (configInput) {
      case 'MX':
        return { defaultTaxName: 'IVA (CFDI)', defaultTaxRate: 0.16, localizationCode: 'MX' };
      case 'CO':
        return { defaultTaxName: 'IVA', defaultTaxRate: 0.19, localizationCode: 'CO' };
      case 'US':
        return { defaultTaxName: 'Sales Tax', defaultTaxRate: 0.0, localizationCode: 'US' };
      case 'VE':
        return { defaultTaxName: 'IVA', defaultTaxRate: 0.16, localizationCode: 'VE' };
      case 'INTL':
      default:
        return { defaultTaxName: 'EXEMPT', defaultTaxRate: 0.0, localizationCode: 'INTL' };
    }
  }

  return {
    defaultTaxName: configInput.defaultTaxName || 'IVA',
    defaultTaxRate: typeof configInput.defaultTaxRate === 'number' ? configInput.defaultTaxRate : 0.16,
    enableSurcharges: Boolean(configInput.enableSurcharges),
    surcharges: Array.isArray(configInput.surcharges) ? configInput.surcharges : [],
    localizationCode: configInput.localizationCode || 'INTL',
  };
}

export function buildTenantTaxConfig(
  tenantMetadata?: Record<string, any> | null,
  localizationCode: LocalizationCode = 'VE'
): TenantTaxConfig | LocalizationCode {
  const tm = tenantMetadata || {};
  if (tm.tax_config) return tm.tax_config as TenantTaxConfig;
  if (tm.fiscal_settings) {
    const fs = tm.fiscal_settings;
    const rawRate = typeof fs.tax_rate === 'number'
      ? fs.tax_rate
      : (typeof tm.tax_rate === 'number' ? tm.tax_rate : 16);
    const igtfRate = typeof fs.igtf_rate === 'number' ? fs.igtf_rate : 3;
    return {
      defaultTaxName: 'IVA',
      defaultTaxRate: rawRate > 1 ? rawRate / 100 : rawRate,
      enableSurcharges: Boolean(fs.enable_igtf),
      surcharges: fs.enable_igtf
        ? [
            {
              name: `IGTF (${igtfRate}%)`,
              rate: igtfRate > 1 ? igtfRate / 100 : igtfRate,
              appliesTo: 'total_with_vat',
              paymentMethods: ['cash_usd', 'cash', 'zelle', 'binance', 'binance_pay', 'usdt', 'crypto'],
              enabled: true,
            },
          ]
        : [],
      localizationCode,
    };
  }
  return localizationCode;
}

/**
 * Centralized Neutral Tax Engine.
 * Calculates tax amounts and dynamic surcharges configured in tenant metadata (`tenant.metadata.tax_config`).
 * Supports proportional IGTF calculation on mixed-method foreign-currency payments.
 */
export function calculateTaxes(
  subtotalNum: number,
  configInput?: TenantTaxConfig | LocalizationCode | null,
  paymentMethod?: string,
  paymentBreakdown?: Array<{ method: string; amount: number }>
): TaxCalculationResult {
  const subtotal = new Decimal(subtotalNum || 0);
  const config = resolveTaxConfig(configInput);

  const taxRate = new Decimal(config.defaultTaxRate);
  const taxName = config.defaultTaxName;
  const taxAmount = subtotal.times(taxRate);

  const surchargesList: TaxCalculationResult['details']['surcharges'] = [];

  if (config.enableSurcharges && Array.isArray(config.surcharges)) {
    for (const surcharge of config.surcharges) {
      if (surcharge.enabled === false) continue;

      const baseAmount = surcharge.appliesTo === 'total_with_vat'
        ? subtotal.plus(taxAmount)
        : subtotal;

      let taxableSurchargeBase = baseAmount;

      if (surcharge.paymentMethods && surcharge.paymentMethods.length > 0) {
        if (paymentMethod === 'mixed' && Array.isArray(paymentBreakdown) && paymentBreakdown.length > 0) {
          // Calcular porción pagada en divisas/métodos gravables dentro de pago mixto
          const matchingAmt = paymentBreakdown.reduce((acc, p) => {
            const m = String(p.method || '').toLowerCase().trim();
            const isForeignMatch =
              surcharge.paymentMethods!.includes(m) || m === 'cash';
            return isForeignMatch ? acc.plus(new Decimal(Math.max(0, Number(p.amount || 0)))) : acc;
          }, new Decimal(0));

          if (matchingAmt.lessThanOrEqualTo(0)) {
            continue;
          }
          // Evitar aplicar IGTF sobre el propio IGTF ya incluido en matchingAmt cuando suma total con recargo
          const rateDec = new Decimal(surcharge.rate || 0);
          const inferredPreSurchargePortion = rateDec.greaterThan(0)
            ? matchingAmt.dividedBy(new Decimal(1).plus(rateDec))
            : matchingAmt;
          taxableSurchargeBase = Decimal.min(baseAmount, inferredPreSurchargePortion);
        } else if (!paymentMethod || !surcharge.paymentMethods.includes(paymentMethod)) {
          continue;
        }
      }

      const surchargeRate = new Decimal(surcharge.rate || 0);
      const surchargeAmount = taxableSurchargeBase.times(surchargeRate);

      surchargesList.push({
        name: surcharge.name || 'Recargo',
        amount: surchargeAmount.toDecimalPlaces(2).toNumber(),
        rate: surchargeRate.toNumber(),
      });
    }
  }

  // Redondear los componentes ANTES de sumarlos para garantizar cuadre contable exacto
  const finalSubtotal = subtotal.toDecimalPlaces(2);
  const finalTax = taxAmount.toDecimalPlaces(2);
  const finalSurcharges = surchargesList.reduce((sum, s) => sum.plus(new Decimal(s.amount)), new Decimal(0)).toDecimalPlaces(2);

  const total = finalSubtotal.plus(finalTax).plus(finalSurcharges);

  return {
    subtotal: finalSubtotal.toNumber(),
    taxAmount: finalTax.toNumber(),
    total: total.toNumber(),
    details: {
      taxRate: taxRate.toNumber(),
      taxName,
      surcharges: surchargesList,
    },
  };
}
