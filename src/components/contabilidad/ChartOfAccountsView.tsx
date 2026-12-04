'use client';

import React, { useMemo, useState } from 'react';
import { DEFAULT_CHART_OF_ACCOUNTS, AccountNode } from '@/lib/core/accounting/chartOfAccounts';
import { TrialBalanceRow } from '@/types/accounting';
import { Search, Layers, ArrowRight } from 'lucide-react';

interface ChartOfAccountsViewProps {
  trialBalance: TrialBalanceRow[];
  onSelectAccount?: (code: string) => void;
}

const CLASS_TABS = [
  { id: 'all', label: 'Todas (6 Clases)' },
  { id: '1', label: '1 · Activo' },
  { id: '2', label: '2 · Pasivo' },
  { id: '3', label: '3 · Patrimonio' },
  { id: '4', label: '4 · Ingresos' },
  { id: '5', label: '5 · Costos y Gastos' },
  { id: '6', label: '6 · Cierre' },
] as const;

export function ChartOfAccountsView({ trialBalance, onSelectAccount }: ChartOfAccountsViewProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');

  const balanceMap = useMemo(() => {
    const map = new Map<string, TrialBalanceRow>();
    trialBalance.forEach((row) => map.set(row.account_code, row));
    return map;
  }, [trialBalance]);

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DEFAULT_CHART_OF_ACCOUNTS.filter((node: AccountNode) => {
      const matchesClass = classFilter === 'all' || node.code === classFilter || node.code.startsWith(`${classFilter}.`);
      const matchesSearch =
        !q ||
        node.code.toLowerCase().includes(q) ||
        node.name.toLowerCase().includes(q) ||
        (node.description || '').toLowerCase().includes(q);
      return matchesClass && matchesSearch;
    });
  }, [search, classFilter]);

  const imputableCount = useMemo(
    () => DEFAULT_CHART_OF_ACCOUNTS.filter((a) => !a.isHeader).length,
    []
  );

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
      <div className="p-4 sm:p-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            Plan Único de Cuentas NIIF / IFRS (VE & LATAM)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {DEFAULT_CHART_OF_ACCOUNTS.length} nodos jerárquicos ({imputableCount} cuentas imputables compatibles con SENIAT, LOTTT y NIIF).
          </p>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar código o cuenta (ej. IGTF, 1.1.04, nómina)..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-900 border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      {/* Filtro rápido por clase contable */}
      <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/50 border-b border-border flex items-center gap-1.5 overflow-x-auto">
        {CLASS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setClassFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              classFilter === tab.id
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-slate-50/50 dark:bg-slate-900/30 text-[11px] font-black uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4">Código</th>
              <th className="py-3 px-4">Cuenta Contable</th>
              <th className="py-3 px-4">Naturaleza</th>
              <th className="py-3 px-4 text-right">Saldo Actual ($)</th>
              <th className="py-3 px-4 text-right">Diario</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-xs">
            {filteredNodes.map((node) => {
              const row = balanceMap.get(node.code);
              const netBalance = row
                ? (row.account_type === 'asset' || row.account_type === 'expense'
                    ? row.final_debit - row.final_credit
                    : row.final_credit - row.final_debit)
                : 0;
              const indentPx = Math.max(0, (node.level - 1) * 14);
              const isDebitNature = node.nature
                ? node.nature === 'debit'
                : (node.type === 'asset' || node.type === 'expense');

              return (
                <tr
                  key={node.code}
                  className={`${
                    node.isHeader
                      ? 'bg-slate-50/80 dark:bg-slate-900/50 font-black text-foreground'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <td className="py-2.5 px-4 font-mono font-bold whitespace-nowrap text-primary">
                    {node.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <div style={{ paddingLeft: `${indentPx}px` }} className="flex flex-col">
                      <span className={node.isHeader ? 'uppercase tracking-wide text-[11px]' : 'font-semibold'}>
                        {node.name}
                      </span>
                      {node.description && (
                        <span className="text-[10px] text-slate-400 font-normal">
                          {node.description}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {node.isHeader ? (
                      <span className="text-[10px] font-bold uppercase text-slate-400">Rubro</span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          isDebitNature
                            ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                        }`}
                      >
                        {isDebitNature ? 'Deudora' : 'Acreedora'}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap">
                    {netBalance === 0 ? (
                      <span className="text-slate-400">$0.00</span>
                    ) : (
                      <span className={netBalance < 0 ? 'text-rose-600' : 'text-foreground'}>
                        ${netBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    {!node.isHeader && onSelectAccount && (
                      <button
                        type="button"
                        onClick={() => onSelectAccount(node.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-primary hover:text-white transition-colors cursor-pointer"
                      >
                        <span>Movimientos</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
