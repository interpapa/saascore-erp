export type AccountingBusinessProfile =
  | 'general'
  | 'clinica_salud'
  | 'estetica_belleza'
  | 'comercio_retail'
  | 'servicios_profesionales'
  | 'manufactura_industrial';

export interface TenantAccountingSettings {
  business_profile: AccountingBusinessProfile;
  balances_visible: boolean;
  enable_trial_balance: boolean;
  enable_balance_sheet: boolean;
  enable_income_statement: boolean;
  enable_bank_feed: boolean;
  enable_bimoneda_bs: boolean;
  hide_zero_accounts: boolean;
  trial_balance_columns: '4_compact' | '6_niif';
  disabled_account_codes?: string[];
}

export interface FiscalPeriodFilter {
  startDate?: string;
  endDate?: string;
  preset?: 'all' | 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'custom';
  status?: 'posted' | 'draft' | 'all';
  year?: number;
  month?: number;
  accountCode?: string;
  search?: string;
}

export interface Account {
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  level: number;
  parentCode?: string;
  isHeader: boolean;
  nature?: 'debit' | 'credit';
  balance?: number;
}

export interface JournalLine {
  id?: string;
  journal_entry_id?: string;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface JournalEntry {
  id: string;
  tenant_id: string;
  document_id?: string | null;
  entry_number?: string;
  entry_date: string;
  description: string;
  total_debit: number;
  total_credit: number;
  status: 'posted' | 'draft' | 'annulled';
  lines: JournalLine[];
  created_at?: string;
  source_document_ref?: string;
  products?: string[];
  payment_method?: string;
  bank_name?: string;
  payment_method_label?: string;
}

export interface TrialBalanceRow {
  account_code: string;
  account_name: string;
  account_type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  nature?: 'debit' | 'credit';
  parentCode?: string;
  initial_debit: number;
  initial_credit: number;
  period_debit: number;
  period_credit: number;
  final_debit: number;
  final_credit: number;
  isHeader?: boolean;
  level?: number;
}

export interface IncomeStatementReport {
  period: FiscalPeriodFilter;
  revenue: {
    rows: Array<{ code: string; name: string; amount: number }>;
    total: number;
  };
  costOfSales: {
    rows: Array<{ code: string; name: string; amount: number }>;
    total: number;
  };
  grossProfit: number;
  operatingExpenses: {
    rows: Array<{ code: string; name: string; amount: number }>;
    total: number;
  };
  operatingProfit: number;
  otherIncomeExpenses: {
    rows: Array<{ code: string; name: string; amount: number }>;
    total: number;
  };
  netProfit: number;
}

export interface BalanceSheetLine {
  code: string;
  name: string;
  amount: number;
  level?: number;
  isContra?: boolean;
}

export interface BalanceSheetReport {
  asOfDate: string;
  currentAssets: { rows: BalanceSheetLine[]; total: number };
  nonCurrentAssets: { rows: BalanceSheetLine[]; total: number };
  totalAssets: number;
  currentLiabilities: { rows: BalanceSheetLine[]; total: number };
  nonCurrentLiabilities: { rows: BalanceSheetLine[]; total: number };
  totalLiabilities: number;
  equity: { rows: BalanceSheetLine[]; total: number };
  currentPeriodNetIncome: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
  difference: number;
}

export interface LedgerAccountMovement {
  entryId: string;
  entryNumber: string;
  date: string;
  description: string;
  sourceRef?: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface GeneralLedgerReport {
  accountCode: string;
  accountName: string;
  nature: 'debit' | 'credit';
  openingBalance: number;
  movements: LedgerAccountMovement[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

export interface JournalEntriesResult {
  success: boolean;
  data?: JournalEntry[];
  error?: string;
  totalCount?: number;
}

export interface TrialBalanceResult {
  success: boolean;
  data?: TrialBalanceRow[];
  initialTotals?: { debit: number; credit: number };
  totals?: { debit: number; credit: number };
  finalTotals?: { debit: number; credit: number };
  error?: string;
}

export interface IncomeStatementResult {
  success: boolean;
  data?: IncomeStatementReport;
  error?: string;
}

export interface BalanceSheetResult {
  success: boolean;
  data?: BalanceSheetReport;
  error?: string;
}
