'use client';

import React, { useEffect, useState } from 'react';
import { X, BookOpen, ArrowRight, Loader2 } from 'lucide-react';
import { getAccountLedgerAction } from '@/app/actions/accounting';
import { FiscalPeriodFilter, GeneralLedgerReport } from '@/types/accounting';
import { ActionActor } from '@/app/actions/entities';

interface AccountLedgerDrawerProps {
  accountCode: string | null;
  tenantId?: string;
  actor: ActionActor | null;
  period: FiscalPeriodFilter;
  balancesVisible?: boolean;
  onClose: () => void;
  onFilterInJournal?: (code: string) => void;
}

export function AccountLedgerDrawer({
  accountCode,
  tenantId,
  actor,
  period,
  balancesVisible = true,
  onClose,
  onFilterInJournal,
}: AccountLedgerDrawerProps) {
  const [report, setReport] = useState<GeneralLedgerReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accountCode || !tenantId || !actor) return;
    let active = true;
    setIsLoading(true);
    setError(null);

    getAccountLedgerAction(tenantId, accountCode, period, actor)
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setReport(res.data);
        } else {
          setError(res.error || 'No se pudo cargar el Libro Mayor.');
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Error consultando Libro Mayor.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accountCode, tenantId, actor, period]);

  if (!accountCode) return null;

  const fmt = (v: number) =>
    !balancesVisible
      ? '••••'
      : new Intl.NumberFormat('es-ES', {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: 2,
        }).format(v);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-card border-l border-border h-full flex flex-col shadow-2xl">
        <div className="p-5 border-b border-border flex items-center justify-between bg-muted/20">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
              <BookOpen size={13} />
              Libro Mayor Analítico · Cuenta {accountCode}
            </p>
            <h3 className="text-base font-black text-foreground mt-0.5">
              {report?.accountName || 'Cargando cuenta...'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-muted text-muted-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              Calculando movimientos cronológicos y saldo corrido...
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          ) : report ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Saldo Inicial</p>
                  <p className="font-mono text-sm font-black text-foreground mt-0.5">{fmt(report.openingBalance)}</p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                  <p className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Debe Período</p>
                  <p className="font-mono text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{fmt(report.totalDebit)}</p>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20">
                  <p className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">Haber Período</p>
                  <p className="font-mono text-sm font-black text-amber-600 dark:text-amber-400 mt-0.5">{fmt(report.totalCredit)}</p>
                </div>
                <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
                  <p className="text-[10px] font-bold uppercase text-primary">Saldo Final</p>
                  <p className="font-mono text-sm font-black text-primary mt-0.5">{fmt(report.closingBalance)}</p>
                </div>
              </div>

              {report.movements.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-10">
                  Esta cuenta no registra movimientos dentro del período seleccionado.
                </p>
              ) : (
                <div className="overflow-x-auto border border-border rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/40 border-b border-border text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Asiento</th>
                        <th className="py-2.5 px-3">Concepto</th>
                        <th className="py-2.5 px-3 text-right">Debe</th>
                        <th className="py-2.5 px-3 text-right">Haber</th>
                        <th className="py-2.5 px-3 text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {report.movements.map((m, idx) => (
                        <tr key={`${m.entryId}-${idx}`} className="hover:bg-muted/30">
                          <td className="py-2 px-3 whitespace-nowrap text-muted-foreground font-mono">
                            {new Date(m.date).toLocaleDateString('es-VE')}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-mono font-bold text-foreground">
                            {m.entryNumber}
                          </td>
                          <td className="py-2 px-3 text-foreground max-w-[210px] truncate" title={m.description}>
                            {m.description}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                            {m.debit > 0 ? fmt(m.debit) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                            {m.credit > 0 ? fmt(m.credit) : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-foreground">
                            {fmt(m.runningBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="p-4 border-t border-border flex items-center justify-between bg-muted/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-muted text-foreground hover:bg-muted/80"
          >
            Cerrar
          </button>
          {onFilterInJournal && (
            <button
              type="button"
              onClick={() => {
                onFilterInJournal(accountCode);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Ver Asientos en Libro Diario
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
