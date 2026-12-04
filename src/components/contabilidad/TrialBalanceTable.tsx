'use client';

import React, { useMemo, useState } from 'react';
import { TrialBalanceRow, AccountingBusinessProfile } from '@/types/accounting';
import { findAccountNode, isAccountApplicableForProfile } from '@/lib/core/accounting/chartOfAccounts';
import { EmptyState } from '@/components/core/EmptyState';
import { Scale, Search, CheckCircle2, AlertCircle, EyeOff, Filter, Printer } from 'lucide-react';

interface TrialBalanceTableProps {
  rows: TrialBalanceRow[];
  initialTotals?: { debit: number; credit: number };
  totals?: { debit: number; credit: number };
  finalTotals?: { debit: number; credit: number };
  isLoading?: boolean;
  balancesVisible?: boolean;
  columnsMode?: '4_compact' | '6_niif';
  hideZeroAccounts?: boolean;
  businessProfile?: AccountingBusinessProfile;
  disabledCodes?: string[];
  showBs?: boolean;
  exchangeRate?: number;
  onToggleHideZero?: (val: boolean) => void;
  onSelectAccount?: (code: string) => void;
}

export function TrialBalanceTable({
  rows = [],
  initialTotals,
  totals,
  finalTotals,
  isLoading = false,
  balancesVisible = true,
  columnsMode = '6_niif',
  hideZeroAccounts = false,
  businessProfile = 'general',
  disabledCodes = [],
  showBs = false,
  exchangeRate = 0,
  onToggleHideZero,
  onSelectAccount,
}: TrialBalanceTableProps) {
  const [search, setSearch] = useState('');
  const [maxLevel, setMaxLevel] = useState<number>(4);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [localColsMode, setLocalColsMode] = useState<'4_compact' | '6_niif'>(columnsMode);

  const activeCols = localColsMode || columnsMode;

  const formatCurrency = (val: number) => {
    if (!balancesVisible) return val === 0 ? '-' : '••••';
    if (val === 0) return '-';
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(val);
  };

  const formatBs = (val: number) => {
    if (!balancesVisible || !showBs || !exchangeRate || exchangeRate <= 0 || val === 0) return null;
    return `Bs ${(val * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const level = row.level || 1;
      if (level > maxLevel) return false;
      if (classFilter !== 'all' && row.account_code !== classFilter && !row.account_code.startsWith(`${classFilter}.`)) {
        return false;
      }

      const hasActivity =
        row.initial_debit !== 0 ||
        row.initial_credit !== 0 ||
        row.period_debit !== 0 ||
        row.period_credit !== 0 ||
        row.final_debit !== 0 ||
        row.final_credit !== 0;

      // Adaptabilidad por giro: si la cuenta tiene movimientos reales SIEMPRE se muestra para no descuadrar partida doble
      if (!hasActivity) {
        if (hideZeroAccounts) return false;
        const node = findAccountNode(row.account_code);
        if (node && !isAccountApplicableForProfile(node, businessProfile, disabledCodes)) {
          return false;
        }
      }

      if (!q) return true;
      return (
        row.account_code.toLowerCase().includes(q) ||
        row.account_name.toLowerCase().includes(q)
      );
    });
  }, [rows, maxLevel, classFilter, hideZeroAccounts, businessProfile, disabledCodes, search]);

  const nonHeaderRows = useMemo(() => rows.filter((r) => !r.isHeader), [rows]);

  const sumInitDeb = initialTotals?.debit ?? nonHeaderRows.reduce((s, r) => s + (r.initial_debit || 0), 0);
  const sumInitCred = initialTotals?.credit ?? nonHeaderRows.reduce((s, r) => s + (r.initial_credit || 0), 0);
  const sumPeriodDeb = totals?.debit ?? nonHeaderRows.reduce((s, r) => s + r.period_debit, 0);
  const sumPeriodCred = totals?.credit ?? nonHeaderRows.reduce((s, r) => s + r.period_credit, 0);
  const sumFinalDeb = finalTotals?.debit ?? nonHeaderRows.reduce((s, r) => s + r.final_debit, 0);
  const sumFinalCred = finalTotals?.credit ?? nonHeaderRows.reduce((s, r) => s + r.final_credit, 0);

  const isInitBalanced = Math.abs(sumInitDeb - sumInitCred) <= 0.01;
  const isPeriodBalanced = Math.abs(sumPeriodDeb - sumPeriodCred) <= 0.01;
  const isFinalBalanced = Math.abs(sumFinalDeb - sumFinalCred) <= 0.01;
  const allBalanced = isInitBalanced && isPeriodBalanced && isFinalBalanced;

  // Resúmenes por las 5 clases principales para lectura ejecutiva del contador
  const classSummaries = useMemo(() => {
    const findNet = (code: string, invert = false) => {
      const r = rows.find((x) => x.account_code === code);
      if (!r) return 0;
      return invert ? r.final_credit - r.final_debit : r.final_debit - r.final_credit;
    };
    return [
      { code: '1', label: 'Activo (1)', value: findNet('1', false), color: 'text-emerald-600 dark:text-emerald-400' },
      { code: '2', label: 'Pasivo (2)', value: findNet('2', true), color: 'text-amber-600 dark:text-amber-400' },
      { code: '3', label: 'Patrimonio (3)', value: findNet('3', true), color: 'text-indigo-600 dark:text-indigo-400' },
      { code: '4', label: 'Ingresos (4)', value: findNet('4', true), color: 'text-blue-600 dark:text-blue-400' },
      { code: '5', label: 'Costos/Gastos (5)', value: findNet('5', false), color: 'text-rose-600 dark:text-rose-400' },
    ];
  }, [rows]);

  if (isLoading) {
    return (
      <div className="bg-card rounded-2xl border border-border p-6 space-y-4 shadow-sm">
        <div className="h-10 bg-muted rounded-xl animate-pulse w-full max-w-sm" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-12 bg-muted/60 rounded-xl animate-pulse w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden p-4 sm:p-6 space-y-4">
      {/* Resumen rápido por Clase Contable */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {classSummaries.map((c) => (
          <button
            key={c.code}
            type="button"
            onClick={() => setClassFilter(classFilter === c.code ? 'all' : c.code)}
            className={`p-3 rounded-xl border text-left transition-all ${
              classFilter === c.code
                ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                : 'border-border bg-muted/20 hover:bg-muted/50'
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{c.label}</p>
            <p className={`text-sm font-black font-mono mt-0.5 ${c.color}`}>
              {balancesVisible
                ? new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD' }).format(c.value)
                : '••••••'}
            </p>
          </button>
        ))}
      </div>

      {/* Header & Controles Contables */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2 border-b border-border/60">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por código o cuenta..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-muted/40 border border-border rounded-xl text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <select
            value={maxLevel}
            onChange={(e) => setMaxLevel(Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-muted/40 border border-border text-xs font-semibold text-foreground"
            title="Nivel de desagregación contable"
          >
            <option value={4}>Detalle Completo (4 Niveles)</option>
            <option value={3}>Hasta Rubros (Nivel 3)</option>
            <option value={2}>Hasta Grupos (Nivel 2)</option>
            <option value={1}>Solo Clases (Nivel 1)</option>
          </select>

          <button
            type="button"
            onClick={() => onToggleHideZero?.(!hideZeroAccounts)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
              hideZeroAccounts
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted/40 text-foreground border-border hover:bg-muted'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{hideZeroAccounts ? 'Solo con movimiento' : 'Mostrar todas'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLocalColsMode(activeCols === '6_niif' ? '4_compact' : '6_niif')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-muted/40 text-foreground border border-border hover:bg-muted"
          >
            <span>{activeCols === '6_niif' ? '6 Col. NIIF' : '4 Col. Compacto'}</span>
          </button>

          <button
            type="button"
            onClick={() => typeof window !== 'undefined' && window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-muted/40 text-foreground border border-border hover:bg-muted"
            title="Imprimir / Guardar PDF contable"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Imprimir</span>
          </button>
        </div>

        <div className="flex items-center gap-2 self-end lg:self-auto">
          {!balancesVisible && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted text-muted-foreground text-xs font-bold">
              <EyeOff className="w-3.5 h-3.5" />
              Oculto
            </span>
          )}
          {allBalanced ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Sumas Iguales NIIF OK
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 text-xs font-bold">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              Desbalance: {formatCurrency(Math.abs(sumFinalDeb - sumFinalCred))}
            </span>
          )}
        </div>
      </div>

      {/* Tabla */}
      {filteredRows.length === 0 ? (
        <EmptyState
          icon={<Scale size={36} />}
          title={search ? 'Sin resultados' : 'Balance de Comprobación Vacío'}
          description={
            search
              ? `No se encontraron cuentas que coincidan con "${search}".`
              : 'No existen registros de movimientos para los filtros actuales.'
          }
        />
      ) : (
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse text-xs min-w-[760px]">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-muted-foreground font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-3">Código</th>
                <th className="py-3 px-3">Cuenta Contable NIIF</th>
                {activeCols === '6_niif' && (
                  <>
                    <th className="py-3 px-3 text-right">Saldo Ini. Deudor</th>
                    <th className="py-3 px-3 text-right">Saldo Ini. Acreedor</th>
                  </>
                )}
                <th className="py-3 px-3 text-right">Mov. Debe</th>
                <th className="py-3 px-3 text-right">Mov. Haber</th>
                <th className="py-3 px-3 text-right">Saldo Final Deudor</th>
                <th className="py-3 px-3 text-right">Saldo Final Acreedor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 font-medium">
              {filteredRows.map((row) => {
                const level = row.level || 1;
                const isHeader = !!row.isHeader;
                const indentPx = (level - 1) * 14;
                const bsDeb = formatBs(row.final_debit);
                const bsCred = formatBs(row.final_credit);

                return (
                  <tr
                    key={row.account_code}
                    className={`transition-colors cursor-pointer ${
                      isHeader
                        ? 'bg-muted/40 hover:bg-muted/70 font-bold text-foreground'
                        : 'hover:bg-muted/40 text-foreground/90'
                    }`}
                    onClick={() => onSelectAccount?.(row.account_code)}
                    title="Clic para abrir Libro Mayor Analítico de esta cuenta"
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-foreground whitespace-nowrap">
                      {row.account_code}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2" style={{ paddingLeft: `${indentPx}px` }}>
                        {isHeader && <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block shrink-0" />}
                        <span className={isHeader ? 'uppercase tracking-wide text-[11px]' : ''}>
                          {row.account_name}
                        </span>
                      </div>
                    </td>
                    {activeCols === '6_niif' && (
                      <>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {formatCurrency(row.initial_debit || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {formatCurrency(row.initial_credit || 0)}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(row.period_debit)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(row.period_credit)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-foreground">
                      <span>{formatCurrency(row.final_debit)}</span>
                      {bsDeb && <p className="text-[10px] font-normal text-muted-foreground">{bsDeb}</p>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-foreground">
                      <span>{formatCurrency(row.final_credit)}</span>
                      {bsCred && <p className="text-[10px] font-normal text-muted-foreground">{bsCred}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/70 text-foreground font-bold text-xs">
                <td colSpan={2} className="py-3.5 px-3 uppercase tracking-wider font-extrabold text-right">
                  SUMAS IGUALES DE COMPROBACIÓN NIIF:
                </td>
                {activeCols === '6_niif' && (
                  <>
                    <td className="py-3.5 px-3 text-right font-mono font-black text-slate-700 dark:text-slate-200">
                      {formatCurrency(sumInitDeb)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-black text-slate-700 dark:text-slate-200">
                      {formatCurrency(sumInitCred)}
                    </td>
                  </>
                )}
                <td className="py-3.5 px-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(sumPeriodDeb)}
                </td>
                <td className="py-3.5 px-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(sumPeriodCred)}
                </td>
                <td className="py-3.5 px-3 text-right font-mono font-black text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(sumFinalDeb)}
                </td>
                <td className="py-3.5 px-3 text-right font-mono font-black text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(sumFinalCred)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
