'use client';

import React from 'react';
import { BalanceSheetReport, BalanceSheetLine } from '@/types/accounting';
import { Scale, CheckCircle2, AlertTriangle, EyeOff } from 'lucide-react';
import { EmptyState } from '@/components/core/EmptyState';

interface BalanceSheetCardProps {
  report?: BalanceSheetReport;
  isLoading?: boolean;
  balancesVisible?: boolean;
  showBs?: boolean;
  exchangeRate?: number;
  onSelectAccount?: (code: string) => void;
}

export function BalanceSheetCard({
  report,
  isLoading = false,
  balancesVisible = true,
  showBs = false,
  exchangeRate = 0,
  onSelectAccount,
}: BalanceSheetCardProps) {
  const formatMoney = (val: number) => {
    if (!balancesVisible) return '••••••';
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(val);
  };

  const formatBs = (val: number) => {
    if (!balancesVisible || !showBs || !exchangeRate || exchangeRate <= 0) return null;
    return `Bs ${(val * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  if (isLoading) {
    return (
      <div className="bg-card rounded-2xl border border-border p-6 space-y-4 animate-pulse">
        <div className="h-8 bg-muted rounded-xl w-72" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-muted rounded-xl" />
          <div className="h-64 bg-muted rounded-xl" />
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="bg-card rounded-2xl border border-border p-6">
        <EmptyState
          icon={<Scale size={36} />}
          title="Balance General sin datos"
          description="No hay asientos contables suficientes para emitir el Estado de Situación Financiera."
        />
      </div>
    );
  }

  const renderLines = (rows: BalanceSheetLine[], emptyText: string) => {
    if (rows.length === 0) {
      return <p className="text-xs text-muted-foreground italic py-2">{emptyText}</p>;
    }
    return (
      <div className="space-y-1.5">
        {rows.map((r) => {
          const bs = formatBs(r.amount);
          return (
            <button
              key={r.code}
              type="button"
              onClick={() => onSelectAccount?.(r.code)}
              className="w-full flex items-center justify-between text-xs py-1.5 px-2 rounded-lg hover:bg-muted/70 transition-colors text-left"
            >
              <div className="flex items-center gap-2 min-w-0 pr-3">
                <span className="font-mono font-bold text-primary shrink-0">{r.code}</span>
                <span className="text-foreground truncate">{r.name}</span>
              </div>
              <div className="text-right shrink-0 font-mono">
                <span className={`font-semibold ${r.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-foreground'}`}>
                  {formatMoney(r.amount)}
                </span>
                {bs && <p className="text-[10px] text-muted-foreground">{bs}</p>}
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-muted/20">
        <div>
          <h3 className="text-base sm:text-lg font-black text-foreground flex items-center gap-2">
            <Scale className="w-5 h-5 text-primary" />
            Estado de Situación Financiera (Balance General NIIF)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Corte acumulado al <span className="font-mono font-semibold">{report.asOfDate}</span> · Ecuación Patrimonial (Activo = Pasivo + Patrimonio)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!balancesVisible && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold">
              <EyeOff className="w-3.5 h-3.5" />
              Balances Ocultos
            </span>
          )}
          {report.isBalanced ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              Ecuación Cuadrada
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 text-xs font-bold">
              <AlertTriangle className="w-4 h-4" />
              Diferencia: {formatMoney(report.difference)}
            </span>
          )}
        </div>
      </div>

      {/* Two-Column Accounting Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
        {/* LEFT: ASSETS */}
        <div className="p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  1.1 Activo Corriente
                </h4>
                <span className="font-mono text-xs font-bold text-foreground">
                  {formatMoney(report.currentAssets.total)}
                </span>
              </div>
              {renderLines(report.currentAssets.rows, 'Sin cuentas de activo corriente con saldo.')}
            </div>

            <div>
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  1.2 Activo No Corriente
                </h4>
                <span className="font-mono text-xs font-bold text-foreground">
                  {formatMoney(report.nonCurrentAssets.total)}
                </span>
              </div>
              {renderLines(report.nonCurrentAssets.rows, 'Sin propiedad, planta, equipo ni intangibles.')}
            </div>
          </div>

          <div className="pt-4 border-t-2 border-emerald-500/30 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-foreground">TOTAL ACTIVO</span>
            <div className="text-right font-mono">
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                {formatMoney(report.totalAssets)}
              </span>
              {formatBs(report.totalAssets) && (
                <p className="text-[11px] text-muted-foreground">{formatBs(report.totalAssets)}</p>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: LIABILITIES + EQUITY */}
        <div className="p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  2.1 Pasivo Corriente
                </h4>
                <span className="font-mono text-xs font-bold text-foreground">
                  {formatMoney(report.currentLiabilities.total)}
                </span>
              </div>
              {renderLines(report.currentLiabilities.rows, 'Sin obligaciones a corto plazo.')}
            </div>

            <div>
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  2.2 Pasivo No Corriente
                </h4>
                <span className="font-mono text-xs font-bold text-foreground">
                  {formatMoney(report.nonCurrentLiabilities.total)}
                </span>
              </div>
              {renderLines(report.nonCurrentLiabilities.rows, 'Sin pasivos a largo plazo.')}
            </div>

            <div>
              <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  3. Patrimonio y Resultado del Ejercicio
                </h4>
                <span className="font-mono text-xs font-bold text-foreground">
                  {formatMoney(report.totalEquity)}
                </span>
              </div>
              {renderLines(report.equity.rows, 'Sin aportes de capital registrados aún.')}
              <div className="flex items-center justify-between text-xs py-1.5 px-2 mt-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20">
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  Resultado Acumulado del Ejercicio (4 - 5)
                </span>
                <span className="font-mono font-black text-indigo-700 dark:text-indigo-300">
                  {formatMoney(report.currentPeriodNetIncome)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t-2 border-indigo-500/30 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Total Pasivo</span>
              <span className="font-mono font-semibold">{formatMoney(report.totalLiabilities)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-foreground">
                TOTAL PASIVO + PATRIMONIO
              </span>
              <div className="text-right font-mono">
                <span className="text-base font-black text-indigo-600 dark:text-indigo-400">
                  {formatMoney(report.totalLiabilitiesAndEquity)}
                </span>
                {formatBs(report.totalLiabilitiesAndEquity) && (
                  <p className="text-[11px] text-muted-foreground">{formatBs(report.totalLiabilitiesAndEquity)}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
