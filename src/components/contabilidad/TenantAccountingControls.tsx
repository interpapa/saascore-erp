'use client';

import React, { useState, useRef, useEffect } from 'react';
import { TenantAccountingSettings, AccountingBusinessProfile } from '@/types/accounting';
import { ACCOUNTING_PROFILE_LABELS } from '@/lib/core/accounting/chartOfAccounts';
import { Eye, EyeOff, SlidersHorizontal, Check, Building2, Loader2 } from 'lucide-react';

interface TenantAccountingControlsProps {
  tenantName?: string;
  settings: TenantAccountingSettings;
  isSaving?: boolean;
  onUpdateSettings: (partial: Partial<TenantAccountingSettings>) => Promise<void> | void;
}

export function TenantAccountingControls({
  tenantName,
  settings,
  isSaving = false,
  onUpdateSettings,
}: TenantAccountingControlsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const ToggleRow = ({
    label,
    desc,
    checked,
    onChange,
  }: {
    label: string;
    desc: string;
    checked: boolean;
    onChange: (val: boolean) => void;
  }) => (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-muted/60 transition-colors text-left"
    >
      <div className="min-w-0">
        <p className="text-xs font-bold text-foreground">{label}</p>
        <p className="text-[11px] text-muted-foreground truncate">{desc}</p>
      </div>
      <span
        className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
          checked ? 'bg-primary justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
        }`}
      >
        <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
      </span>
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-2 relative" ref={panelRef}>
      {/* Botón rápido: Quitar / Poner Balances en pantalla */}
      <button
        type="button"
        onClick={() => onUpdateSettings({ balances_visible: !settings.balances_visible })}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all btn-haptic ${
          settings.balances_visible
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-border hover:bg-muted'
        }`}
        title="Mostrar u ocultar rápidamente todos los saldos y balances en pantalla"
      >
        {settings.balances_visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        <span>{settings.balances_visible ? 'Balances: Visibles' : 'Balances: Ocultos'}</span>
      </button>

      {/* Botón Adaptar y Quitar/Poner Reportes por Empresa */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-card text-foreground border border-border hover:bg-muted transition-all btn-haptic"
      >
        {isSaving ? (
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
        ) : (
          <SlidersHorizontal className="w-4 h-4 text-primary" />
        )}
        <span>Adaptar Balances</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 top-12 w-80 sm:w-96 bg-card border border-border rounded-2xl shadow-2xl p-4 z-50 space-y-4 animate-in zoom-in-95 duration-150">
          <div className="border-b border-border pb-2.5 flex items-center justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                <Building2 size={13} />
                Balances de {tenantName || 'esta empresa'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Activa, desactiva y adapta el módulo contable al giro del negocio.
              </p>
            </div>
          </div>

          {/* Perfil Adaptable */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Perfil Contable Adaptado
            </label>
            <select
              value={settings.business_profile}
              onChange={(e) =>
                onUpdateSettings({ business_profile: e.target.value as AccountingBusinessProfile })
              }
              className="w-full px-3 py-2 rounded-xl bg-muted/50 border border-border text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              {(Object.keys(ACCOUNTING_PROFILE_LABELS) as AccountingBusinessProfile[]).map((key) => (
                <option key={key} value={key}>
                  {ACCOUNTING_PROFILE_LABELS[key].label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground">
              {ACCOUNTING_PROFILE_LABELS[settings.business_profile]?.description}
            </p>
          </div>

          {/* Interruptores por Reporte / Bloque */}
          <div className="space-y-1 border-t border-border pt-2">
            <ToggleRow
              label="Balance de Comprobación NIIF"
              desc="Muestra saldos iniciales, movimientos y saldos finales"
              checked={settings.enable_trial_balance}
              onChange={(v) => onUpdateSettings({ enable_trial_balance: v })}
            />
            <ToggleRow
              label="Balance General (Situación)"
              desc="Activo = Pasivo + Patrimonio + Utilidad"
              checked={settings.enable_balance_sheet}
              onChange={(v) => onUpdateSettings({ enable_balance_sheet: v })}
            />
            <ToggleRow
              label="Estado de Resultados (P&L)"
              desc="Ingresos, costos directos, EBIT y utilidad neta"
              checked={settings.enable_income_statement}
              onChange={(v) => onUpdateSettings({ enable_income_statement: v })}
            />
            <ToggleRow
              label="Saldos en Caja y Bancos"
              desc="Tarjetas de liquidez 1.1.01 en vista resumen"
              checked={settings.enable_bank_feed}
              onChange={(v) => onUpdateSettings({ enable_bank_feed: v })}
            />
            <ToggleRow
              label="Equivalencia Bimoneda (Bs BCV)"
              desc="Muestra contravalor en Bolívares junto al USD"
              checked={settings.enable_bimoneda_bs}
              onChange={(v) => onUpdateSettings({ enable_bimoneda_bs: v })}
            />
            <ToggleRow
              label="Ocultar Cuentas en $0.00"
              desc="Limpia el balance mostrando solo cuentas activas"
              checked={settings.hide_zero_accounts}
              onChange={(v) => onUpdateSettings({ hide_zero_accounts: v })}
            />
          </div>

          {/* Columnas del Balance de Comprobación */}
          <div className="border-t border-border pt-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">Columnas Balance:</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ trial_balance_columns: '6_niif' })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                  settings.trial_balance_columns === '6_niif'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {settings.trial_balance_columns === '6_niif' && <Check size={11} />}
                6 Col. (Inicial+Mov+Final)
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ trial_balance_columns: '4_compact' })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                  settings.trial_balance_columns === '4_compact'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {settings.trial_balance_columns === '4_compact' && <Check size={11} />}
                4 Col.
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
