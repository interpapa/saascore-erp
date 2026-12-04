'use client';

import React, { useMemo, useState } from 'react';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  AccountNode,
  isAccountApplicableForProfile,
} from '@/lib/core/accounting/chartOfAccounts';
import { TrialBalanceRow, AccountingBusinessProfile } from '@/types/accounting';
import { Search, Layers, ArrowRight, EyeOff } from 'lucide-react';

interface ChartOfAccountsViewProps {
  trialBalance: TrialBalanceRow[];
  businessProfile?: AccountingBusinessProfile;
  disabledCodes?: string[];
  balancesVisible?: boolean;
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

export function ChartOfAccountsView({
  trialBalance,
  businessProfile = 'general',
  disabledCodes = [],
  balancesVisible = true,
  onSelectAccount,
}: ChartOfAccountsViewProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [showAllCatalog, setShowAllCatalog] = useState(businessProfile === 'general');

  const balanceMap = useMemo(() => {
    const map = new Map<string, TrialBalanceRow>();
    trialBalance.forEach((row) => map.set(row.account_code, row));
    return map;
  }, [trialBalance]);

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DEFAULT_CHART_OF_ACCOUNTS.filter((node: AccountNode) => {
      const matchesClass =
        classFilter === 'all' || node.code === classFilter || node.code.startsWith(`${classFilter}.`);

      const row = balanceMap.get(node.code);
      const hasBalance = row && (row.final_debit !== 0 || row.final_credit !== 0 || row.period_debit !== 0 || row.period_credit !== 0);

      if (!showAllCatalog && !hasBalance && !isAccountApplicableForProfile(node, businessProfile, disabledCodes)) {
        return false;
      }

      const matchesSearch =
        !q ||
        node.code.toLowerCase().includes(q) ||
        node.name.toLowerCase().includes(q) ||
        (node.description || '').toLowerCase().includes(q);
      return matchesClass && matchesSearch;
    });
  }, [search, classFilter, showAllCatalog, businessProfile, disabledCodes, balanceMap]);

  const imputableCount = useMemo(
    () => filteredNodes.filter((a) => !a.isHeader).length,
    [filteredNodes]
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
            {filteredNodes.length} nodos visibles ({imputableCount} cuentas imputables compatibles con SENIAT, LOTTT y NIIF).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {businessProfile !== 'general' && (
            <button
              type="button"
              onClick={() => setShowAllCatalog(!showAllCatalog)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                showAllCatalog
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted text-foreground border-border'
              }`}
            >
              {showAllCatalog ? 'Mostrando 100% PUC' : 'Adaptado al Giro'}
            </button>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar código o cuenta (ej. IGTF, 1.1.04)..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-muted/40 border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>
      </div>

      {/* Filtro rápido por clase contable */}
      <div className="px-4 py-2.5 bg-muted/30 border-b border-border flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {CLASS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setClassFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                classFilter === tab.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {!balancesVisible && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground shrink-0">
            <EyeOff className="w-3.5 h-3.5" /> Saldos ocultos
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border bg-muted/20 text-[11px] font-black uppercase tracking-wider text-muted-foreground">
              <th className="py-3 px-4">Código</th>
              <th className="py-3 px-4">Cuenta Contable</th>
              <th className="py-3 px-4">Naturaleza</th>
              <th className="py-3 px-4 text-right">Saldo Actual ($)</th>
              <th className="py-3 px-4 text-right">Mayor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-xs">
            {filteredNodes.map((node) => {
              const row = balanceMap.get(node.code);
              const isDebitNature = node.nature
                ? node.nature === 'debit'
                : node.type === 'asset' || node.type === 'expense';
              const netBalance = row
                ? isDebitNature
                  ? row.final_debit - row.final_credit
                  : row.final_credit - row.final_debit
                : 0;
              const indentPx = Math.max(0, (node.level - 1) * 14);

              return (
                <tr
                  key={node.code}
                  onClick={() => onSelectAccount?.(node.code)}
                  className={`cursor-pointer transition-colors ${
                    node.isHeader
                      ? 'bg-muted/40 hover:bg-muted/70 font-black text-foreground'
                      : 'hover:bg-muted/30 text-foreground/90'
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
                        <span className="text-[10px] text-muted-foreground font-normal">
                          {node.description}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {node.isHeader ? (
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Rubro</span>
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
                    {!balancesVisible ? (
                      <span className="text-muted-foreground">••••</span>
                    ) : netBalance === 0 ? (
                      <span className="text-muted-foreground">$0.00</span>
                    ) : (
                      <span className={netBalance < 0 ? 'text-rose-600' : 'text-foreground'}>
                        ${netBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    {onSelectAccount && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAccount(node.code);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-muted hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                      >
                        <span>Libro Mayor</span>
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
