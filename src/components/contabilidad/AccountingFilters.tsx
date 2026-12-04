'use client';

import React from 'react';
import { FiscalPeriodFilter, TenantAccountingSettings } from '@/types/accounting';
import { BookOpen, Scale, FileText, Download, Plus, Calendar, Activity, Layers, Landmark } from 'lucide-react';

export type AccountingTab =
  | 'journal'
  | 'trial_balance'
  | 'balance_sheet'
  | 'income_statement'
  | 'chart_of_accounts'
  | 'audit';

interface AccountingFiltersProps {
  period: FiscalPeriodFilter;
  onPeriodChange: (newPeriod: FiscalPeriodFilter) => void;
  activeTab: AccountingTab;
  onTabChange: (tab: AccountingTab) => void;
  onExport: () => void;
  onNewEntry: () => void;
  settings?: TenantAccountingSettings;
}

export function AccountingFilters({
  period,
  onPeriodChange,
  activeTab,
  onTabChange,
  onExport,
  onNewEntry,
  settings,
}: AccountingFiltersProps) {
  const showTrial = settings?.enable_trial_balance ?? true;
  const showBalanceSheet = settings?.enable_balance_sheet ?? true;
  const showIncome = settings?.enable_income_statement ?? true;

  const getSelectedPreset = (): string => {
    if (period.startDate === '2026-01-01' && period.endDate === '2026-03-31') return '2026-Q1';
    if (period.startDate === '2026-04-01' && period.endDate === '2026-06-30') return '2026-Q2';
    if (period.startDate === '2026-07-01' && period.endDate === '2026-09-30') return '2026-Q3';
    if (period.startDate === '2026-10-01' && period.endDate === '2026-12-31') return '2026-Q4';
    if (period.startDate === '2026-01-01' && period.endDate === '2026-12-31') return '2026-FY';
    if (period.preset && period.preset !== 'custom') return period.preset;
    if (period.startDate || period.endDate) return 'custom';
    return 'all';
  };

  const handleSelectPreset = (value: string) => {
    switch (value) {
      case '2026-Q1':
        onPeriodChange({ startDate: '2026-01-01', endDate: '2026-03-31', preset: 'custom' });
        break;
      case '2026-Q2':
        onPeriodChange({ startDate: '2026-04-01', endDate: '2026-06-30', preset: 'custom' });
        break;
      case '2026-Q3':
        onPeriodChange({ startDate: '2026-07-01', endDate: '2026-09-30', preset: 'custom' });
        break;
      case '2026-Q4':
        onPeriodChange({ startDate: '2026-10-01', endDate: '2026-12-31', preset: 'custom' });
        break;
      case '2026-FY':
        onPeriodChange({ startDate: '2026-01-01', endDate: '2026-12-31', preset: 'custom' });
        break;
      case 'this_month':
      case 'last_month':
      case 'this_quarter':
      case 'this_year':
        onPeriodChange({ preset: value });
        break;
      case 'custom':
        onPeriodChange({
          preset: 'custom',
          startDate: period.startDate || new Date().toISOString().slice(0, 8) + '01',
          endDate: period.endDate || new Date().toISOString().slice(0, 10),
        });
        break;
      case 'all':
      default:
        onPeriodChange({ preset: 'all' });
        break;
    }
  };

  const TabBtn = ({
    id,
    label,
    icon: Icon,
  }: {
    id: AccountingTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => (
    <button
      onClick={() => onTabChange(id)}
      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
        activeTab === id
          ? 'bg-card text-primary shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-3 bg-card p-3 sm:p-4 rounded-2xl border border-border shadow-sm">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Tabs adaptables según balances activos de la empresa */}
        <div className="flex items-center gap-1 p-1 bg-muted/60 rounded-xl self-start xl:self-auto overflow-x-auto w-full xl:w-auto">
          <TabBtn id="journal" label="Libro Diario" icon={BookOpen} />
          {showTrial && <TabBtn id="trial_balance" label="Balance de Comprobación" icon={Scale} />}
          {showBalanceSheet && <TabBtn id="balance_sheet" label="Balance General" icon={Landmark} />}
          {showIncome && <TabBtn id="income_statement" label="Estado de Resultados" icon={FileText} />}
          <TabBtn id="chart_of_accounts" label="Plan de Cuentas" icon={Layers} />
          <TabBtn id="audit" label="Auditoría" icon={Activity} />
        </div>

        {/* Selector de Período y CTAs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Calendar className="w-4 h-4 text-muted-foreground absolute left-3 pointer-events-none" />
            <select
              value={getSelectedPreset()}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="pl-9 pr-8 py-2 bg-muted/40 border border-border rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
            >
              <option value="all">Período: Todos</option>
              <option value="this_month">Este Mes</option>
              <option value="last_month">Mes Anterior</option>
              <option value="this_quarter">Este Trimestre</option>
              <option value="this_year">Año en Curso</option>
              <option value="2026-FY">Ejercicio 2026 (Anual)</option>
              <option value="2026-Q1">2026 - Q1 (Ene - Mar)</option>
              <option value="2026-Q2">2026 - Q2 (Abr - Jun)</option>
              <option value="2026-Q3">2026 - Q3 (Jul - Sep)</option>
              <option value="2026-Q4">2026 - Q4 (Oct - Dic)</option>
              <option value="custom">Rango Personalizado</option>
            </select>
          </div>

          {getSelectedPreset() === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={period.startDate || ''}
                onChange={(e) =>
                  onPeriodChange({ ...period, preset: 'custom', startDate: e.target.value || undefined })
                }
                className="px-2.5 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground"
              />
              <span className="text-xs text-muted-foreground">a</span>
              <input
                type="date"
                value={period.endDate || ''}
                onChange={(e) =>
                  onPeriodChange({ ...period, preset: 'custom', endDate: e.target.value || undefined })
                }
                className="px-2.5 py-1.5 rounded-xl bg-muted/40 border border-border text-xs text-foreground"
              />
            </div>
          )}

          <button
            onClick={onExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-muted text-foreground hover:bg-muted/80 transition-all border border-border"
            title="Exportar informe actual en CSV"
          >
            <Download className="w-4 h-4 text-muted-foreground" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>

          <button
            onClick={onNewEntry}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 shadow-md shadow-primary/20 transition-all btn-haptic"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Asiento</span>
          </button>
        </div>
      </div>
    </div>
  );
}
