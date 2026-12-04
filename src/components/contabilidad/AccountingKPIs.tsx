'use client';

import React from 'react';
import { TrialBalanceRow, IncomeStatementReport, JournalEntry } from '@/types/accounting';
import { DollarSign, Wallet, Scale, TrendingUp, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';

interface AccountingKPIsProps {
  trialBalance?: TrialBalanceRow[];
  incomeStatement?: IncomeStatementReport;
  journalEntries?: JournalEntry[];
  balancesVisible?: boolean;
  isLoading?: boolean;
}

export function AccountingKPIs({
  trialBalance = [],
  incomeStatement,
  journalEntries = [],
  balancesVisible = true,
  isLoading = false,
}: AccountingKPIsProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="p-5 rounded-2xl bg-card border border-border shadow-sm animate-pulse space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="w-20 h-4 bg-muted rounded" />
              <div className="w-8 h-8 bg-muted rounded-xl" />
            </div>
            <div className="w-28 h-7 bg-muted rounded" />
          </div>
        ))}
      </div>
    );
  }

  const nonHeaderRows = trialBalance.filter((r) => !r.isHeader);

  const totalActivos = nonHeaderRows
    .filter((r) => r.account_type === 'asset')
    .reduce((sum, r) => sum + (r.final_debit - r.final_credit), 0);

  const totalPasivos = nonHeaderRows
    .filter((r) => r.account_type === 'liability')
    .reduce((sum, r) => sum + (r.final_credit - r.final_debit), 0);

  const capitalYReservas = nonHeaderRows
    .filter((r) => r.account_type === 'equity')
    .reduce((sum, r) => sum + (r.final_credit - r.final_debit), 0);

  const resultadoAcumuladoTotal = nonHeaderRows
    .filter((r) => r.account_type === 'revenue' || r.account_type === 'expense')
    .reduce((sum, r) => {
      if (r.account_type === 'revenue') return sum + (r.final_credit - r.final_debit);
      return sum - (r.final_debit - r.final_credit);
    }, 0);

  const totalPatrimonioConResultado = capitalYReservas + resultadoAcumuladoTotal;
  const utilidadNeta = incomeStatement?.netProfit ?? 0;

  const finalDebitTotal = nonHeaderRows.reduce((sum, r) => sum + r.final_debit, 0);
  const finalCreditTotal = nonHeaderRows.reduce((sum, r) => sum + r.final_credit, 0);
  const hasAnyUnbalancedEntry = journalEntries.some(
    (e) => e.status !== 'annulled' && Math.abs((e.total_debit || 0) - (e.total_credit || 0)) > 0.02
  );
  const isBalanced = Math.abs(finalDebitTotal - finalCreditTotal) <= 0.01 && !hasAnyUnbalancedEntry;

  const formatCurrency = (val: number) => {
    if (!balancesVisible) return '$ ••••••';
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(val);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm flex flex-col justify-between transition-all hover:border-emerald-500/30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Total Activos
          </span>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-3">
          <p className="text-2xl font-black text-foreground tracking-tight">
            {formatCurrency(totalActivos)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Caja, bancos, CxC e inventario</p>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm flex flex-col justify-between transition-all hover:border-amber-500/30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Total Pasivos
          </span>
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-3">
          <p className="text-2xl font-black text-foreground tracking-tight">
            {formatCurrency(totalPasivos)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Proveedores, tributos y nómina</p>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm flex flex-col justify-between transition-all hover:border-blue-500/30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Patrimonio Neto
          </span>
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Scale className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-3">
          <p className="text-2xl font-black text-foreground tracking-tight">
            {formatCurrency(totalPatrimonioConResultado)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Capital + resultado acumulado</p>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm flex flex-col justify-between transition-all hover:border-indigo-500/30">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Utilidad Período
          </span>
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              utilidadNeta >= 0
                ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
            }`}
          >
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-3">
          <p
            className={`text-2xl font-black tracking-tight ${
              utilidadNeta >= 0 ? 'text-foreground' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(utilidadNeta)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Resultado neto del rango</p>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-card border border-border shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Cuadre NIIF
          </span>
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              isBalanced
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-3">
          {isBalanced ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Partida Doble OK</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Desbalance Detectado</span>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground mt-2 font-mono">
            A = P + PN · Debe = Haber
          </p>
        </div>
      </div>
    </div>
  );
}
