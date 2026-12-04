'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { AccountingKPIs } from '@/components/contabilidad/AccountingKPIs';
import { AccountingFilters, AccountingTab } from '@/components/contabilidad/AccountingFilters';
import { GeneralJournalTable } from '@/components/contabilidad/GeneralJournalTable';
import { TrialBalanceTable } from '@/components/contabilidad/TrialBalanceTable';
import { IncomeStatementCard } from '@/components/contabilidad/IncomeStatementCard';
import { BalanceSheetCard } from '@/components/contabilidad/BalanceSheetCard';
import { ChartOfAccountsView } from '@/components/contabilidad/ChartOfAccountsView';
import { AccountLedgerDrawer } from '@/components/contabilidad/AccountLedgerDrawer';
import { TenantAccountingControls } from '@/components/contabilidad/TenantAccountingControls';
import { CreateJournalEntryModal } from '@/components/contabilidad/CreateJournalEntryModal';
import { MobileBankingFeed } from '@/components/contabilidad/MobileBankingFeed';
import { useToast } from '@/components/core/ToastProvider';
import { useERPStore } from '@/store/useERPStore';
import { useTenantResolver } from '@/hooks/useTenantResolver';
import { useActionActor } from '@/hooks/useActionActor';
import { getAuditLogsAction } from '@/app/actions/audit';
import { AuditTrailSection } from '@/components/ui/AuditTrailSection';
import {
  getAccountingWorkspaceAction,
  saveTenantAccountingSettingsAction,
  createJournalEntryAction,
} from '@/app/actions/accounting';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_TENANT_ACCOUNTING_SETTINGS,
} from '@/lib/core/accounting/chartOfAccounts';
import {
  JournalEntry,
  TrialBalanceRow,
  IncomeStatementReport,
  BalanceSheetReport,
  FiscalPeriodFilter,
  TenantAccountingSettings,
} from '@/types/accounting';
import { exportToCSV } from '@/lib/core/exportToCSV';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default function ContabilidadPage() {
  const currentTenant = useTenantResolver();
  const setCurrentTenant = useERPStore((s) => s.setCurrentTenant);
  const { toast } = useToast();
  const router = useRouter();

  // Primary Data States
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[]>([]);
  const [initialTotals, setInitialTotals] = useState<{ debit: number; credit: number }>({ debit: 0, credit: 0 });
  const [trialTotals, setTrialTotals] = useState<{ debit: number; credit: number }>({ debit: 0, credit: 0 });
  const [finalTotals, setFinalTotals] = useState<{ debit: number; credit: number }>({ debit: 0, credit: 0 });
  const [incomeStatement, setIncomeStatement] = useState<IncomeStatementReport | undefined>(undefined);
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetReport | undefined>(undefined);
  const [exchangeRate, setExchangeRate] = useState<number>(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Per-tenant adaptable accounting settings
  const [accountingSettings, setAccountingSettings] = useState<TenantAccountingSettings>(() => ({
    ...DEFAULT_TENANT_ACCOUNTING_SETTINGS,
    ...((currentTenant?.metadata as any)?.accounting_settings || {}),
  }));
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<unknown[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Filters, Tabs & Ledger Drawer
  const [period, setPeriod] = useState<FiscalPeriodFilter>(() => {
    if (typeof window === 'undefined') return { preset: 'all' };
    const params = new URLSearchParams(window.location.search);
    const preset = params.get('preset') || 'all';
    const yearVal = params.get('year');
    const monthVal = params.get('month');
    const startDate = params.get('startDate') || undefined;
    const endDate = params.get('endDate') || undefined;
    return {
      preset: preset as any,
      year: yearVal ? parseInt(yearVal, 10) : undefined,
      month: monthVal ? parseInt(monthVal, 10) : undefined,
      startDate,
      endDate,
    };
  });
  const [activeTab, setActiveTab] = useState<AccountingTab>('journal');
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null);
  const [ledgerAccountCode, setLedgerAccountCode] = useState<string | null>(null);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmittingEntry, setIsSubmittingEntry] = useState(false);

  const actor = useActionActor();

  // Sync period filter to URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (period.preset) params.set('preset', period.preset);
    else params.delete('preset');
    if (period.year) params.set('year', String(period.year));
    else params.delete('year');
    if (period.month) params.set('month', String(period.month));
    else params.delete('month');
    if (period.startDate) params.set('startDate', period.startDate);
    else params.delete('startDate');
    if (period.endDate) params.set('endDate', period.endDate);
    else params.delete('endDate');
    router.replace(`?${params.toString()}`);
  }, [period, router]);

  // Si se desactiva la pestaña activa en configuración de empresa, volver a Libro Diario
  useEffect(() => {
    if (activeTab === 'trial_balance' && !accountingSettings.enable_trial_balance) setActiveTab('journal');
    if (activeTab === 'balance_sheet' && !accountingSettings.enable_balance_sheet) setActiveTab('journal');
    if (activeTab === 'income_statement' && !accountingSettings.enable_income_statement) setActiveTab('journal');
  }, [activeTab, accountingSettings]);

  const fetchAccountingData = useCallback(async () => {
    if (!currentTenant?.id || !actor) {
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await getAccountingWorkspaceAction(currentTenant.id, period, actor);

      if (!res.success) {
        const msg = res.error || 'Error cargando información contable.';
        setLoadError(msg);
        toast({ variant: 'error', title: 'Error contable', description: msg });
        return;
      }

      setJournalEntries(res.entries || []);
      setTrialBalance(res.trialBalance || []);
      setInitialTotals(res.initialTotals || { debit: 0, credit: 0 });
      setTrialTotals(res.periodTotals || { debit: 0, credit: 0 });
      setFinalTotals(res.finalTotals || { debit: 0, credit: 0 });
      setIncomeStatement(res.incomeStatement);
      setBalanceSheet(res.balanceSheet);
      setExchangeRate(res.exchangeRate || 0);
      if (res.settings) {
        setAccountingSettings(res.settings);
      }
    } catch (err: any) {
      const msg = err?.message || 'Fallo de conexión con el motor contable.';
      setLoadError(msg);
      toast({ variant: 'error', title: 'Error de conexión', description: msg });
    } finally {
      setIsLoading(false);
    }
  }, [currentTenant?.id, period, actor, toast]);

  const loadAuditLogs = useCallback(async () => {
    if (!currentTenant?.id || !actor) return;
    try {
      setIsLoadingAudit(true);
      const res = await getAuditLogsAction(currentTenant.id, 'document', 40, actor);
      if (res.success) {
        const accountingLogs = res.logs.filter(
          (l: any) => l.action.includes('journal_entry') || l.action.includes('invoice')
        );
        setAuditLogs(accountingLogs.length > 0 ? accountingLogs : res.logs);
      }
    } catch (err) {
      console.error('Error cargando auditoría contable:', err);
    } finally {
      setIsLoadingAudit(false);
    }
  }, [currentTenant?.id, actor]);

  useEffect(() => {
    fetchAccountingData();
  }, [fetchAccountingData]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadAuditLogs();
    }
  }, [activeTab, loadAuditLogs]);

  const handleUpdateAccountingSettings = async (partial: Partial<TenantAccountingSettings>) => {
    const optimistic = { ...accountingSettings, ...partial };
    setAccountingSettings(optimistic);

    if (!currentTenant?.id || !actor) return;
    try {
      setIsSavingSettings(true);
      const res = await saveTenantAccountingSettingsAction(currentTenant.id, partial, actor);
      if (res.success && res.settings) {
        setAccountingSettings(res.settings);
        setCurrentTenant({
          ...currentTenant,
          metadata: {
            ...(currentTenant.metadata || {}),
            accounting_settings: res.settings,
          },
        });
        toast({
          variant: 'success',
          title: 'Configuración Contable Guardada',
          description: `Balances adaptados para ${currentTenant.name}.`,
        });
      } else {
        toast({
          variant: 'error',
          title: 'No se pudo guardar',
          description: res.error || 'Error guardando ajustes contables.',
        });
      }
    } catch (err: any) {
      toast({ variant: 'error', title: 'Error de servidor', description: err?.message });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleCreateJournalEntry = async (payload: any) => {
    if (!currentTenant?.id || !actor) return;
    try {
      setIsSubmittingEntry(true);
      const res = await createJournalEntryAction(payload, currentTenant.id, actor);
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Asiento contable registrado',
          description: 'El asiento diario se ha ingresado con éxito.',
        });
        setIsCreateModalOpen(false);
        fetchAccountingData();
      } else {
        toast({ variant: 'error', title: 'Error al registrar asiento', description: res.error });
      }
    } catch (error: unknown) {
      toast({ variant: 'error', title: 'Error de servidor', description: (error as Error).message });
    } finally {
      setIsSubmittingEntry(false);
    }
  };

  const handleExportCSV = () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (activeTab === 'journal') {
        exportToCSV(
          `libro_diario_${today}`,
          [
            { header: 'ID Asiento', accessor: (r: any) => r.id },
            { header: 'Fecha', accessor: (r: any) => new Date(r.created_at || r.entry_date || r.date).toLocaleDateString() },
            { header: 'Número Asiento', accessor: (r: any) => r.entry_number || '' },
            { header: 'Referencia Doc', accessor: (r: any) => r.source_document_ref || r.reference || '' },
            { header: 'Método de Pago', accessor: (r: any) => r.payment_method_label || r.payment_method || '' },
            { header: 'Banco', accessor: (r: any) => r.bank_name || '' },
            { header: 'Concepto / Glosa', accessor: (r: any) => r.description || r.concept },
            { header: 'Débito Total ($)', accessor: (r: any) => r.total_debit },
            { header: 'Crédito Total ($)', accessor: (r: any) => r.total_credit },
          ],
          journalEntries
        );
      } else if (activeTab === 'trial_balance') {
        exportToCSV(
          `balance_comprobacion_niif_${today}`,
          [
            { header: 'Código Cuenta', accessor: (r: any) => r.account_code },
            { header: 'Nombre Cuenta', accessor: (r: any) => r.account_name },
            { header: 'Tipo', accessor: (r: any) => r.account_type },
            { header: 'Saldo Inicial Deudor ($)', accessor: (r: any) => r.initial_debit ?? 0 },
            { header: 'Saldo Inicial Acreedor ($)', accessor: (r: any) => r.initial_credit ?? 0 },
            { header: 'Mov. Débito ($)', accessor: (r: any) => r.period_debit },
            { header: 'Mov. Crédito ($)', accessor: (r: any) => r.period_credit },
            { header: 'Saldo Final Deudor ($)', accessor: (r: any) => r.final_debit },
            { header: 'Saldo Final Acreedor ($)', accessor: (r: any) => r.final_credit },
          ],
          trialBalance
        );
      } else if (activeTab === 'balance_sheet' && balanceSheet) {
        const rows = [
          ...balanceSheet.currentAssets.rows.map((r) => ({ seccion: 'Activo Corriente', ...r })),
          ...balanceSheet.nonCurrentAssets.rows.map((r) => ({ seccion: 'Activo No Corriente', ...r })),
          { seccion: 'TOTAL ACTIVO', code: '1', name: 'Total Activos', amount: balanceSheet.totalAssets },
          ...balanceSheet.currentLiabilities.rows.map((r) => ({ seccion: 'Pasivo Corriente', ...r })),
          ...balanceSheet.nonCurrentLiabilities.rows.map((r) => ({ seccion: 'Pasivo No Corriente', ...r })),
          ...balanceSheet.equity.rows.map((r) => ({ seccion: 'Patrimonio', ...r })),
          { seccion: 'Patrimonio', code: '3.2.02', name: 'Resultado del Ejercicio', amount: balanceSheet.currentPeriodNetIncome },
          { seccion: 'TOTAL PASIVO + PATRIMONIO', code: '2+3', name: 'Total Pasivo y Patrimonio', amount: balanceSheet.totalLiabilitiesAndEquity },
        ];
        exportToCSV(
          `balance_general_niif_${today}`,
          [
            { header: 'Sección', accessor: (r: any) => r.seccion },
            { header: 'Código', accessor: (r: any) => r.code },
            { header: 'Cuenta', accessor: (r: any) => r.name },
            { header: 'Monto ($)', accessor: (r: any) => r.amount },
          ],
          rows
        );
      } else if (activeTab === 'chart_of_accounts') {
        const balanceMap = new Map(trialBalance.map((row) => [row.account_code, row]));
        exportToCSV(
          `plan_de_cuentas_niif_${today}`,
          [
            { header: 'Código', accessor: (r: any) => r.code },
            { header: 'Nombre de Cuenta', accessor: (r: any) => r.name },
            { header: 'Tipo NIIF', accessor: (r: any) => r.type },
            { header: 'Naturaleza', accessor: (r: any) => (r.nature === 'debit' ? 'Deudora' : 'Acreedora') },
            { header: 'Nivel / Imputable', accessor: (r: any) => (r.isHeader ? 'Rubro / Padre' : 'Imputable') },
            { header: 'Código Padre', accessor: (r: any) => r.parentCode || '' },
            { header: 'Saldo Inicial Deudor ($)', accessor: (r: any) => balanceMap.get(r.code)?.initial_debit ?? 0 },
            { header: 'Saldo Inicial Acreedor ($)', accessor: (r: any) => balanceMap.get(r.code)?.initial_credit ?? 0 },
            { header: 'Mov. Débito ($)', accessor: (r: any) => balanceMap.get(r.code)?.period_debit ?? 0 },
            { header: 'Mov. Crédito ($)', accessor: (r: any) => balanceMap.get(r.code)?.period_credit ?? 0 },
            { header: 'Saldo Final Deudor ($)', accessor: (r: any) => balanceMap.get(r.code)?.final_debit ?? 0 },
            { header: 'Saldo Final Acreedor ($)', accessor: (r: any) => balanceMap.get(r.code)?.final_credit ?? 0 },
          ],
          DEFAULT_CHART_OF_ACCOUNTS
        );
      } else if (activeTab === 'income_statement' && incomeStatement) {
        const rows = [
          { concepto: 'Ingresos Operacionales', monto: incomeStatement.revenue.total },
          { concepto: 'Costo de Ventas', monto: incomeStatement.costOfSales.total },
          { concepto: 'Margen Bruto', monto: incomeStatement.grossProfit },
          { concepto: 'Gastos Operativos', monto: incomeStatement.operatingExpenses.total },
          { concepto: 'Utilidad Operativa (EBIT)', monto: incomeStatement.operatingProfit },
          { concepto: 'Otros Ingresos/Gastos y Financieros', monto: incomeStatement.otherIncomeExpenses.total },
          { concepto: 'Utilidad Neta', monto: incomeStatement.netProfit },
        ];
        exportToCSV(
          `estado_resultados_${today}`,
          [
            { header: 'Concepto', accessor: (r: any) => r.concepto },
            { header: 'Monto ($)', accessor: (r: any) => r.monto },
          ],
          rows
        );
      }

      const tabLabel =
        activeTab === 'journal'
          ? 'Libro Diario'
          : activeTab === 'trial_balance'
            ? 'Balance de Comprobación NIIF'
            : activeTab === 'balance_sheet'
              ? 'Balance General NIIF'
              : activeTab === 'chart_of_accounts'
                ? 'Plan de Cuentas NIIF'
                : 'Estado de Resultados';

      toast({
        variant: 'success',
        title: 'Exportación completada',
        description: `Se descargó el archivo CSV de ${tabLabel}.`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Error de exportación',
        description: 'No se pudo generar el archivo CSV.',
      });
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 relative z-10">
      {/* 1. VISTA MÓVIL */}
      <div className="block md:hidden">
        <MobileBankingFeed
          journalEntries={journalEntries}
          trialBalance={trialBalance}
          incomeStatement={incomeStatement}
          isLoading={isLoading}
          onRefresh={fetchAccountingData}
          tenantId={currentTenant?.id}
          actor={actor}
          balancesVisible={accountingSettings.balances_visible}
          enableBankFeed={accountingSettings.enable_bank_feed}
          onToggleBalancesVisible={() =>
            handleUpdateAccountingSettings({ balances_visible: !accountingSettings.balances_visible })
          }
        />
      </div>

      {/* 2. VISTA ESCRITORIO */}
      <div className="hidden md:block space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border/60 pb-5">
          <div>
            <h1 className="text-3xl font-black text-foreground tracking-tight">
              Contabilidad NIIF / IFRS
            </h1>
            <p className="text-muted-foreground font-medium text-sm">
              Libro Mayor, Balance de Comprobación (6 Col.), Balance General y Estado de Resultados
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TenantAccountingControls
              tenantName={currentTenant?.name}
              settings={accountingSettings}
              isSaving={isSavingSettings}
              onUpdateSettings={handleUpdateAccountingSettings}
            />
            <button
              onClick={() => fetchAccountingData()}
              disabled={isLoading}
              className="btn-base btn-secondary btn-sm flex items-center gap-2"
              title="Recargar datos contables"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        <AccountingKPIs
          trialBalance={trialBalance}
          incomeStatement={incomeStatement}
          journalEntries={journalEntries}
          balancesVisible={accountingSettings.balances_visible}
          isLoading={isLoading}
        />

        <AccountingFilters
          period={period}
          onPeriodChange={setPeriod}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onExport={handleExportCSV}
          onNewEntry={() => setIsCreateModalOpen(true)}
          settings={accountingSettings}
        />

        {activeTab === 'journal' && (
          <div className="space-y-4">
            {selectedAccount && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary rounded-xl text-xs font-semibold w-fit border border-primary/20">
                <span>Filtrado por cuenta: {selectedAccount}</span>
                <button
                  onClick={() => setSelectedAccount(null)}
                  className="hover:text-primary-focus ml-1 font-bold text-sm leading-none"
                >
                  ×
                </button>
              </div>
            )}
            <GeneralJournalTable
              entries={
                selectedAccount
                  ? journalEntries.filter((e) =>
                      e.lines?.some(
                        (l) => l.account_code === selectedAccount || l.account_code.startsWith(`${selectedAccount}.`)
                      )
                    )
                  : journalEntries
              }
              isLoading={isLoading}
              onNewEntry={() => setIsCreateModalOpen(true)}
              tenantId={currentTenant?.id}
              actor={actor}
              onRefresh={fetchAccountingData}
            />
          </div>
        )}

        {activeTab === 'trial_balance' && accountingSettings.enable_trial_balance && (
          <TrialBalanceTable
            rows={trialBalance}
            initialTotals={initialTotals}
            totals={trialTotals}
            finalTotals={finalTotals}
            isLoading={isLoading}
            balancesVisible={accountingSettings.balances_visible}
            columnsMode={accountingSettings.trial_balance_columns}
            hideZeroAccounts={accountingSettings.hide_zero_accounts}
            businessProfile={accountingSettings.business_profile}
            disabledCodes={accountingSettings.disabled_account_codes}
            showBs={accountingSettings.enable_bimoneda_bs}
            exchangeRate={exchangeRate}
            onToggleHideZero={(val) => handleUpdateAccountingSettings({ hide_zero_accounts: val })}
            onSelectAccount={(code) => setLedgerAccountCode(code)}
          />
        )}

        {activeTab === 'balance_sheet' && accountingSettings.enable_balance_sheet && (
          <BalanceSheetCard
            report={balanceSheet}
            isLoading={isLoading}
            balancesVisible={accountingSettings.balances_visible}
            showBs={accountingSettings.enable_bimoneda_bs}
            exchangeRate={exchangeRate}
            onSelectAccount={(code) => setLedgerAccountCode(code)}
          />
        )}

        {activeTab === 'income_statement' && accountingSettings.enable_income_statement && (
          <IncomeStatementCard
            report={incomeStatement}
            balancesVisible={accountingSettings.balances_visible}
            isLoading={isLoading}
          />
        )}

        {activeTab === 'chart_of_accounts' && (
          <ChartOfAccountsView
            trialBalance={trialBalance}
            businessProfile={accountingSettings.business_profile}
            disabledCodes={accountingSettings.disabled_account_codes}
            balancesVisible={accountingSettings.balances_visible}
            onSelectAccount={(code) => setLedgerAccountCode(code)}
          />
        )}

        {activeTab === 'audit' && (
          <div className="bg-card border border-border rounded-2xl p-6">
            <div className="mb-4">
              <h3 className="text-h3 font-bold text-foreground font-sans">Bitácora Contable NIIF</h3>
              <p className="text-xs text-muted-foreground font-sans mt-0.5">
                Historial cronológico de asientos diarios creados, facturación y operaciones de mayor.
              </p>
            </div>
            <AuditTrailSection logs={auditLogs as any} isLoading={isLoadingAudit} />
          </div>
        )}
      </div>

      {/* Libro Mayor Analítico Drawer */}
      <AccountLedgerDrawer
        accountCode={ledgerAccountCode}
        tenantId={currentTenant?.id}
        actor={actor}
        period={period}
        balancesVisible={accountingSettings.balances_visible}
        onClose={() => setLedgerAccountCode(null)}
        onFilterInJournal={(code) => {
          setSelectedAccount(code);
          setActiveTab('journal');
        }}
      />

      {/* Create Journal Entry Modal */}
      <CreateJournalEntryModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateJournalEntry}
        isSubmitting={isSubmittingEntry}
      />
    </div>
  );
}
