import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Globe } from 'lucide-react';

export type Lang = 'en' | 'ml' | 'ar';

const LANG_KEY = 'dorar_lang';

export const LANG_OPTIONS: { id: Lang; label: string; short: string; dir: 'ltr' | 'rtl' }[] = [
  { id: 'en', label: 'English', short: 'EN', dir: 'ltr' },
  { id: 'ml', label: 'മലയാളം', short: 'മല', dir: 'ltr' },
  { id: 'ar', label: 'العربية', short: 'ع', dir: 'rtl' },
];

const EN = {
  // Navigation & Roles
  my_sales: 'My Sales',
  new_sale: 'New Sale',
  edit_sale: 'Edit Sale',
  new_return: 'New Return',
  new_entry: 'New Entry',
  add_entry: 'Add Entry',
  stock: 'Stock',
  account: 'Account',
  tools_staff: 'Tools & Staff',
  dashboard: 'Dashboard',
  warehouse: 'Warehouse',
  shop: 'Shop',
  all: 'All',
  today: 'Today',
  wh: 'WH',
  sign_out: 'Sign Out',
  switch_dark: 'Switch to Dark',
  switch_light: 'Switch to Light',
  language: 'Language',
  appearance: 'Appearance',
  auto: 'Auto',
  light: 'Light',
  dark: 'Dark',
  account_settings: 'Account & Settings',
  tools_permissions: 'Tools, Permissions & Backup',
  salesman_mode: 'Salesman Mode',
  main_admin: 'Main Admin',
  shop_staff: 'Shop Staff',
  wh_staff: 'Warehouse Staff',

  // Common Actions
  add: 'Add',
  edit: 'Edit',
  save: 'Save',
  save_sale: 'Save Sale',
  update_sale: 'Update Sale',
  update_entry: 'Update Entry',
  save_expense: 'Save Expense',
  saving: 'Saving...',
  share: 'Share',
  close: 'Close',
  cancel: 'Cancel',
  delete: 'Delete',
  clear: 'Clear',

  // Salesman Dashboard (My Sales)
  daily_sales_route: 'Daily Sales & Route',
  wh_and_shop: 'Warehouse & Shop',
  shop_only: 'Shop only',
  wh_only: 'Warehouse only',
  total_qty_sold_today: 'Total Qty Sold Today',
  returns_brought_back: 'Returns Brought Back',
  cash_paid: 'Cash Paid',
  transfer: 'Transfer',
  pending: 'Pending',
  paid: 'Paid',
  expenses: 'Expenses',
  sales: 'Sales',
  returns: 'Returns',
  add_expense: 'Add Expense',
  expense: 'Expense',
  search_client: 'Search client name...',
  no_sales_today: 'No sales recorded for',
  no_returns_today: 'No returns logged for',
  no_expenses_today: 'No expenses logged for',
  no_matching_bills: 'No matching bills found.',
  show_all_bills: 'Show All Bills',
  amount_sar: 'Amount (SAR)',
  note_optional: 'Note (optional, e.g. petrol station)',
  admin_only: 'Admin only',
  admin_only_after_save: 'Admin only after save',
  qty: 'qty',
  tray: 'Tray',
  carton: 'Carton',
  items: 'items',
  item: 'item',
  duplicate_q: 'Duplicate?',

  // New Sale / Add Entry
  entry_date: 'Date',
  sales_rep: 'Sales Rep',
  sales_person: 'Sales Person',
  client_name: 'Client Name',
  brand: 'Brand',
  size: 'Size',
  payment_status: 'Payment Status',
  bill_price_total: 'Bill Price / Total (SAR)',
  custom_total: 'Custom Total (SAR)',
  return_unit: 'Return Unit',
  quick_add_return: 'Quick Add Return',
  edit_return: 'Edit Return',
  save_return: 'Save Return',
  update_return: 'Update Return',
  sale_short: 'Sale',
  ret_short: 'Ret',
  loose_short: 'Loose',
  broken_short: 'Broken',

  // Stock View
  total_available_stock: 'Total Available Stock',
  shop_available_stock: 'Shop Available Stock',
  wh_available_stock: 'Warehouse Available Stock',
  live_qty: 'Live Qty',
  brands: 'brands',
  low_stock: 'Low Stock',
  short: 'short',
  today_price: 'Price',
  search_brand_size: 'Search brand or size...',
  cards: 'Cards',
  table: 'Table',
  all_brands: 'All Brands',
  no_stock_match: 'No matching items found.',
  reset_filters: 'Reset Filters',
  total_both: 'Total (Both)',

  // Login & Access Pending
  field_app_subtitle: 'Field App · Dammam Operations',
  login_hero_title: 'Every carton, every sale, tracked live.',
  login_hero_desc: 'A fast mobile register connecting your warehouse, retail shop, and accounts so stock balances stay accurate offline or online.',
  role_scoped_access: 'Role-scoped access',
  works_offline: 'Works offline',
  live_ledgers_5: '5 live ledgers',
  dorar_wh_shop: 'Dorar Warehouse & Shop',
  sign_in_workspace: 'Sign in to workspace',
  choose_google_account: 'Choose your Google account',
  admin_short: 'Admin',
  full_access: 'Full access',
  shop_tab: 'Shop tab',
  wh_tab: 'WH tab',
  signing_in: 'Signing in...',
  continue_google: 'Continue with Google',
  open_new_tab_signin: 'Open in New Tab to Sign In',
  access_not_granted: 'Access not granted yet',
  signed_in_as: 'Signed in as',
  access_pending_desc: 'Ask the Main Admin to add your email under Staff Permissions (Shop Only or Warehouse Only), then tap Refresh Access.',
  checking: 'Checking...',
  refresh_access: 'Refresh Access',
  switch_account: 'Switch Account',

  // Admin & Staff Navigation
  home: 'Home',
  ledgers: 'Ledgers',
  profile: 'Profile',
  more: 'More',
  inventory: 'Inventory',
  accounts_ops: 'Accounts & Ops',
  system: 'System',
  stock_and_total: 'Stock & Total',
  accounts_hub: 'Accounts Hub',
  salesmen_daily: 'Salesmen Daily',
  collection: 'Collection',
  pending_reports: 'Pending & Reports',
  client_balance: 'Client Balance',
  emp_advances: 'Emp Advances',
  ghadheer_ledger: 'Ghadheer Ledger',
  ghadheer: 'Ghadheer',
  packing_loading: 'Packing & Loading',
  shop_stock: 'Shop Stock',
  wh_stock: 'WH Stock',
  total_stock: 'Total Stock',
  shop_entry_mode: 'Shop Entry Mode',
  wh_entry_mode: 'Warehouse Entry Mode',
  wh_shop_ledgers: 'Warehouse, Shop & Ledgers',
  dismiss: 'Dismiss',
  init_cloud_title: 'Initialize Cloud Warehouse & Shop',
  init_cloud_desc: 'Load your initial 37 products and sheet ledger into Firebase so Shop Staff and all your devices stay synced.',
  sync_device_data: 'Sync Device Data to Cloud',
  load_original_sheet: 'Load Original Sheet',
  syncing: 'Syncing...',
  loading: 'Loading...',
  review_merge: 'Review & Merge',

  // Returns & Bill Cards
  return_type: 'Return Type',
  price_optional: 'Price (optional)',
  type_or_tap_client: 'Type or tap client name',
  no_items_loaded: 'No items loaded yet.',
  other: 'Other',
  bal: 'Bal',
  note: 'Note',
  client_label: 'Client',
  cash_label: 'Cash',

  // Accounts Hub
  admin_only_5_registers: 'Admin Only · 5 Live Registers',
  accounts_hub_desc: 'Every register runs in its own isolated view and cloud collection, completely separate from Shop & Warehouse Staff access.',
  daily_collection: 'Daily Collection',
  all_ledgers: 'All Ledgers',
  sheets_count: 'sheets',
  salesmen_daily_desc: 'Per-salesman sales, qty, paid cash, expenses & handover.',
  field_team: 'Field Team',
  pending_reports_desc: 'All unpaid bills, salesperson totals & monthly summary.',
  follow_ups: 'Follow-ups',
  client_balance_desc: 'Receivables aging, locations & Done/Pending status.',
  receivables: 'Receivables',
  emp_advances_title: 'Employee Advances',
  emp_advances_desc: 'Per-staff salary advances, repayments & transfer tags.',
  staff_payroll: 'Staff Payroll',
  total_expenses: 'Total Expenses',
  total_expenses_desc: 'Vehicle, Loading, Diesel, Packing & Other breakdown.',
  spend_log: 'Spend Log',
  ghadheer_payments: 'Ghadheer Payments',
  ghadheer_desc: 'Supplier invoices, returns, drivers & bank transfers.',
  supplier: 'Supplier',
  packing_desc: 'Daily packer matrix & Munna loading job counts.',
  operations: 'Operations',

  // Admin Tools & Staff Permissions (MoreView)
  admin_tools_subtitle: 'Manage Salesmen, Shop & Warehouse Staff permissions, Excel exports, cloud backup & reps',
  shop_staff_subtitle: 'Signed-in Shop Staff account, install app & theme',
  wh_staff_subtitle: 'Signed-in Warehouse Staff account, install app & theme',
  staff_permissions: 'Staff Permissions',
  staff_permissions_desc: 'Salesman gets their own login showing daily sales, qty, cash paid, expenses & handover. Shop/WH Staff view their sheet stock & add entries.',
  assign: 'Assign',
  grant: 'Grant',
  revoke: 'Revoke',
  photo: 'Photo',
  upload_photo: 'Upload Photo',
  change_photo: 'Change Photo',
  delete_photo: 'Delete Photo',
  fitting: 'Fitting...',
  auto_fits_circle: 'Auto-fits to circle',
  stock_page_access: 'Stock Page Access for this Salesman',
  can_view_live_qty: 'Can view live qty & price',
  stock_tab_hidden: 'Stock tab hidden',
  show_stock: 'Show Stock',
  hide_stock: 'Hide Stock',
  stock_on: 'Stock ON',
  stock_off: 'Stock OFF',
  default_sheet_label: 'Default Sheet (can switch WH / Shop)',
  linked_rep_label: 'Linked Sales Rep Name (must match bill Rep name) *',
  select_sales_rep: 'Select sales rep...',
  type_new_rep: '+ Type new rep name...',
  list_label: 'List',
  export_csv_title: 'Export to Excel (CSV)',
  export_csv_desc: 'Pick sheet or export Total Combined Stock.',
  entries: 'Entries',
  backup_restore: 'Backup & Restore',
  save_backup_json: 'Save Backup (.json)',
  restore_backup: 'Restore Backup',
  load_older_history: 'Load Older History (Date Range)',
  load_older_history_desc: 'Live sync keeps the latest 500 records per sheet. Use this to load any older month or date range for stock, reports, or CSV export.',
  from_date: 'From Date',
  to_date: 'To Date',
  load_history_range: 'Load History Range',
  clear_loaded: 'Clear loaded',
  sales_rep_names: 'Sales Rep Names',
  sales_rep_names_desc: 'Quick-select names for Warehouse or Shop.',
  reset_register_data: 'Reset Register Data',
  reset_register_desc: 'Restore original Warehouse sheet baseline and clear added Shop/collection entries.',
  reset_original_btn: 'Reset to Original Sheet Data',
  primary_owner: 'Primary Owner · Main Admin',
  role_salesman_opt: 'Salesman (Own Page)',
  role_shop_opt: 'Shop Only',
  role_wh_opt: 'Warehouse Only',
  role_admin_opt: 'Main Admin',

  // Admin Day & Ledger Views
  back: 'Back',
  day_register: 'Day Register',
  daily_activity: 'Daily Activity',
  all_ledgers_btn: 'All Ledgers',
  stock_in: 'Stock In',
  add_bill: 'Add Bill',
  search: 'Search',
  filter: 'Filter',
  total: 'Total',
  balance: 'Balance',
  status: 'Status',
  records: 'records',
  no_records: 'No records found.',
  packing_empty: 'Daily Packing sheet is empty',
  munna_empty: 'Munna Loading sheet is empty',
  staff_gmail_placeholder: 'Staff Gmail (e.g. staff@gmail.com)',
  display_name_placeholder: 'Display Name (optional)',
  entries_count: 'entries',
};

export type TranslationKey = keyof typeof EN;

const ML: Record<TranslationKey, string> = {
  // Navigation & Roles
  my_sales: 'എന്റെ സെയിൽസ്',
  new_sale: 'പുതിയ സെയിൽ',
  edit_sale: 'സെയിൽ എഡിറ്റ്',
  new_return: 'പുതിയ റിട്ടേൺ',
  new_entry: 'പുതിയ എൻട്രി',
  add_entry: 'എൻട്രി ചേർക്കുക',
  stock: 'സ്റ്റോക്ക്',
  account: 'അക്കൗണ്ട്',
  tools_staff: 'ടൂൾസ് & സ്റ്റാഫ്',
  dashboard: 'ഡാഷ്ബോർഡ്',
  warehouse: 'വെയർഹൗസ്',
  shop: 'ഷോപ്പ്',
  all: 'എല്ലാം',
  today: 'ഇന്ന്',
  wh: 'WH',
  sign_out: 'സൈൻ ഔട്ട്',
  switch_dark: 'ഡാർക്ക് മോഡ്',
  switch_light: 'ലൈറ്റ് മോഡ്',
  language: 'ഭാഷ',
  appearance: 'തീം',
  auto: 'ഓട്ടോ',
  light: 'ലൈറ്റ്',
  dark: 'ഡാർക്ക്',
  account_settings: 'അക്കൗണ്ട് & സെറ്റിംഗ്സ്',
  tools_permissions: 'ടൂൾസ്, പെർമിഷൻ & ബാക്കപ്പ്',
  salesman_mode: 'സെയിൽസ്മാൻ മോഡ്',
  main_admin: 'മെയിൻ അഡ്മിൻ',
  shop_staff: 'ഷോപ്പ് സ്റ്റാഫ്',
  wh_staff: 'വെയർഹൗസ് സ്റ്റാഫ്',

  // Common Actions
  add: 'ചേർക്കുക',
  edit: 'എഡിറ്റ്',
  save: 'സേവ്',
  save_sale: 'സെയിൽ സേവ്',
  update_sale: 'സെയിൽ അപ്ഡേറ്റ്',
  update_entry: 'അപ്ഡേറ്റ് ചെയ്യുക',
  save_expense: 'ചെലവ് സേവ്',
  saving: 'സേവ് ചെയ്യുന്നു...',
  share: 'ഷെയർ',
  close: 'അടയ്ക്കുക',
  cancel: 'റദ്ദാക്കുക',
  delete: 'ഡിലീറ്റ്',
  clear: 'മായ്ക്കുക',

  // Salesman Dashboard (My Sales)
  daily_sales_route: 'ഇന്നത്തെ സെയിൽസ് & റൂട്ട്',
  wh_and_shop: 'വെയർഹൗസ് & ഷോപ്പ്',
  shop_only: 'ഷോപ്പ് മാത്രം',
  wh_only: 'വെയർഹൗസ് മാത്രം',
  total_qty_sold_today: 'ഇന്നത്തെ ആകെ സെയിൽ',
  returns_brought_back: 'തിരിച്ചുകൊണ്ടുവന്നത്',
  cash_paid: 'ക്യാഷ്',
  transfer: 'ട്രാൻസ്ഫർ',
  pending: 'പെൻഡിംഗ്',
  paid: 'പെയ്ഡ്',
  expenses: 'ചെലവുകൾ',
  sales: 'സെയിൽസ്',
  returns: 'റിട്ടേൺസ്',
  add_expense: 'ചെലവ് ചേർക്കുക',
  expense: 'ചെലവ്',
  search_client: 'ക്ലയന്റ് പേര് തിരയുക...',
  no_sales_today: 'സെയിൽസ് ഇല്ല:',
  no_returns_today: 'റിട്ടേൺസ് ഇല്ല:',
  no_expenses_today: 'ചെലവുകൾ ഇല്ല:',
  no_matching_bills: 'ബില്ലുകൾ ഒന്നും കണ്ടെത്തിയില്ല.',
  show_all_bills: 'എല്ലാ ബില്ലുകളും',
  amount_sar: 'തുക (SAR)',
  note_optional: 'കുറിപ്പ് (ഉദാ: പെട്രോൾ)',
  admin_only: 'അഡ്മിൻ മാത്രം',
  admin_only_after_save: 'സേവ് ചെയ്താൽ അഡ്മിൻ മാത്രം',
  qty: 'എണ്ണം',
  tray: 'ട്രേ',
  carton: 'കാർട്ടൺ',
  items: 'ഇനങ്ങൾ',
  item: 'ഇനം',
  duplicate_q: 'ഡ്യൂപ്ലിക്കേറ്റ്?',

  // New Sale / Add Entry
  entry_date: 'തീയതി',
  sales_rep: 'സെയിൽസ്മാൻ',
  sales_person: 'സെയിൽസ് പേഴ്സൺ',
  client_name: 'ക്ലയന്റ് പേര്',
  brand: 'ബ്രാൻഡ്',
  size: 'സൈസ്',
  payment_status: 'പേയ്‌മെന്റ് സ്റ്റാറ്റസ്',
  bill_price_total: 'ബിൽ തുക / ആകെ (SAR)',
  custom_total: 'കസ്റ്റം തുക (SAR)',
  return_unit: 'റിട്ടേൺ യൂണിറ്റ്',
  quick_add_return: 'പെട്ടെന്ന് റിട്ടേൺ ചേർക്കുക',
  edit_return: 'റിട്ടേൺ എഡിറ്റ്',
  save_return: 'റിട്ടേൺ സേവ്',
  update_return: 'റിട്ടേൺ അപ്ഡേറ്റ്',
  sale_short: 'സെയിൽ',
  ret_short: 'റിട്ടേൺ',
  loose_short: 'ലൂസ്',
  broken_short: 'കേട്',

  // Stock View
  total_available_stock: 'ആകെ സ്റ്റോക്ക്',
  shop_available_stock: 'ഷോപ്പ് സ്റ്റോക്ക്',
  wh_available_stock: 'വെയർഹൗസ് സ്റ്റോക്ക്',
  live_qty: 'നിലവിലെ എണ്ണം',
  brands: 'ബ്രാൻഡുകൾ',
  low_stock: 'കുറഞ്ഞ സ്റ്റോക്ക്',
  short: 'കുറവ്',
  today_price: 'വില',
  search_brand_size: 'ബ്രാൻഡ് / സൈസ് തിരയുക...',
  cards: 'കാർഡ്',
  table: 'ടേബിൾ',
  all_brands: 'എല്ലാ ബ്രാൻഡും',
  no_stock_match: 'ഇനങ്ങൾ ഒന്നും കണ്ടെത്തിയില്ല.',
  reset_filters: 'ഫിൽറ്റർ മാറ്റുക',
  total_both: 'ആകെ (രണ്ടും)',

  // Login & Access Pending
  field_app_subtitle: 'ഫീൽഡ് ആപ്പ് · ദമ്മാം ഓപ്പറേഷൻസ്',
  login_hero_title: 'ഓരോ കാർട്ടണും, ഓരോ സെയിലും, ലൈവ് ട്രാക്ക്.',
  login_hero_desc: 'വെയർഹൗസ്, ഷോപ്പ്, അക്കൗണ്ടുകൾ എല്ലാം ഓഫ്‌ലൈനിലും ഓൺലൈനിലും ഒരുമിച്ച് നോക്കാനുള്ള വേഗതയുള്ള മൊബൈൽ രജിസ്റ്റർ.',
  role_scoped_access: 'റോൾ അടിസ്ഥാന ആക്സസ്',
  works_offline: 'ഓഫ്‌ലൈനിലും പ്രവർത്തിക്കും',
  live_ledgers_5: '5 ലൈവ് ലെഡ്ജറുകൾ',
  dorar_wh_shop: 'ഡൊറാർ വെയർഹൗസ് & ഷോപ്പ്',
  sign_in_workspace: 'വർക്ക്സ്പേസിലേക്ക് സൈൻ ഇൻ',
  choose_google_account: 'നിങ്ങളുടെ Google അക്കൗണ്ട് തിരഞ്ഞെടുക്കുക',
  admin_short: 'അഡ്മിൻ',
  full_access: 'പൂർണ്ണ ആക്സസ്',
  shop_tab: 'ഷോപ്പ് ടാബ്',
  wh_tab: 'WH ടാബ്',
  signing_in: 'സൈൻ ഇൻ ചെയ്യുന്നു...',
  continue_google: 'Google വഴി തുടരുക',
  open_new_tab_signin: 'സൈൻ ഇൻ ചെയ്യാൻ പുതിയ ടാബിൽ തുറക്കുക',
  access_not_granted: 'ആക്സസ് ഇതുവരെ ലഭിച്ചിട്ടില്ല',
  signed_in_as: 'സൈൻ ഇൻ ചെയ്തത്:',
  access_pending_desc: 'Staff Permissions-ൽ നിങ്ങളുടെ ഇമെയിൽ ചേർക്കാൻ മെയിൻ അഡ്മിനോട് പറയുക, എന്നിട്ട് Refresh Access അമർത്തുക.',
  checking: 'പരിശോധിക്കുന്നു...',
  refresh_access: 'ആക്സസ് പുതുക്കുക',
  switch_account: 'അക്കൗണ്ട് മാറ്റുക',

  // Admin & Staff Navigation
  home: 'ഹോം',
  ledgers: 'ലെഡ്ജർ',
  profile: 'പ്രൊഫൈൽ',
  more: 'കൂടുതൽ',
  inventory: 'ഇൻവെന്ററി',
  accounts_ops: 'അക്കൗണ്ട്സ് & ഓപ്സ്',
  system: 'സിസ്റ്റം',
  stock_and_total: 'സ്റ്റോക്ക് & ആകെ',
  accounts_hub: 'അക്കൗണ്ട്സ് ഹബ്',
  salesmen_daily: 'സെയിൽസ്മാൻ ഡെയിലി',
  collection: 'കളക്ഷൻ',
  pending_reports: 'പെൻഡിംഗ് & റിപ്പോർട്ട്',
  client_balance: 'ക്ലയന്റ് ബാലൻസ്',
  emp_advances: 'സ്റ്റാഫ് അഡ്വാൻസ്',
  ghadheer_ledger: 'ഗദീർ ലെഡ്ജർ',
  ghadheer: 'ഗദീർ',
  packing_loading: 'പാക്കിംഗ് & ലോഡിംഗ്',
  shop_stock: 'ഷോപ്പ് സ്റ്റോക്ക്',
  wh_stock: 'WH സ്റ്റോക്ക്',
  total_stock: 'ആകെ സ്റ്റോക്ക്',
  shop_entry_mode: 'ഷോപ്പ് എൻട്രി മോഡ്',
  wh_entry_mode: 'വെയർഹൗസ് എൻട്രി മോഡ്',
  wh_shop_ledgers: 'വെയർഹൗസ്, ഷോപ്പ് & ലെഡ്ജർ',
  dismiss: 'അടയ്ക്കുക',
  init_cloud_title: 'ക്ലൗഡ് വെയർഹൗസ് & ഷോപ്പ് തുടങ്ങുക',
  init_cloud_desc: 'നിങ്ങളുടെ 37 പ്രൊഡക്റ്റുകളും ലെഡ്ജറും Firebase-ലേക്ക് ലോഡ് ചെയ്ത് എല്ലാ ഡിവൈസുകളിലും സിങ്ക് ചെയ്യുക.',
  sync_device_data: 'ഡിവൈസ് ഡാറ്റ ക്ലൗഡിലേക്ക് സിങ്ക്',
  load_original_sheet: 'ഒറിജിനൽ ഷീറ്റ് ലോഡ് ചെയ്യുക',
  syncing: 'സിങ്ക് ചെയ്യുന്നു...',
  loading: 'ലോഡ് ചെയ്യുന്നു...',
  review_merge: 'പരിശോധിച്ച് മെർജ് ചെയ്യുക',

  // Returns & Bill Cards
  return_type: 'റിട്ടേൺ തരം',
  price_optional: 'വില (ഐച്ഛികം)',
  type_or_tap_client: 'ക്ലയന്റ് പേര് ടൈപ്പ് ചെയ്യുക / തിരഞ്ഞെടുക്കുക',
  no_items_loaded: 'ഇനങ്ങൾ ലോഡ് ചെയ്തിട്ടില്ല.',
  other: 'മറ്റുള്ളവ',
  bal: 'ബാക്കി',
  note: 'കുറിപ്പ്',
  client_label: 'ക്ലയന്റ്',
  cash_label: 'ക്യാഷ്',

  // Accounts Hub
  admin_only_5_registers: 'അഡ്മിൻ മാത്രം · 5 ലൈവ് രജിസ്റ്ററുകൾ',
  accounts_hub_desc: 'ഓരോ രജിസ്റ്ററും ഷോപ്പ്/വെയർഹൗസ് സ്റ്റാഫ് ആക്സസിൽ നിന്ന് വേറിട്ട് പ്രത്യേകം പ്രവർത്തിക്കുന്നു.',
  daily_collection: 'ദിവസ കളക്ഷൻ',
  all_ledgers: 'എല്ലാ ലെഡ്ജറുകളും',
  sheets_count: 'ഷീറ്റുകൾ',
  salesmen_daily_desc: 'സെയിൽസ്മാൻ വാരിയായി സെയിൽ, എണ്ണം, ക്യാഷ്, ചെലവ്, ഹാൻഡ്‌ഓവർ.',
  field_team: 'ഫീൽഡ് ടീം',
  pending_reports_desc: 'കിട്ടാനുള്ള ബില്ലുകൾ, സെയിൽസ്മാൻ ടോട്ടൽ & മാസ റിപ്പോർട്ട്.',
  follow_ups: 'ഫോളോ അപ്പ്',
  client_balance_desc: 'ക്ലയന്റ് കുടിശ്ശിക, സ്ഥലം & സ്റ്റാറ്റസ്.',
  receivables: 'കിട്ടാനുള്ളത്',
  emp_advances_title: 'സ്റ്റാഫ് അഡ്വാൻസുകൾ',
  emp_advances_desc: 'സ്റ്റാഫ് ശമ്പള അഡ്വാൻസ്, തിരിച്ചടവ് & ട്രാൻസ്ഫർ വിവരങ്ങൾ.',
  staff_payroll: 'സ്റ്റാഫ് പെയ്മെന്റ്',
  total_expenses: 'ആകെ ചെലവുകൾ',
  total_expenses_desc: 'വാഹനം, ലോഡിംഗ്, ഡീസൽ, പാക്കിംഗ് & മറ്റ് ചെലവുകൾ.',
  spend_log: 'ചെലവ് രജിസ്റ്റർ',
  ghadheer_payments: 'ഗദീർ പേയ്മെന്റുകൾ',
  ghadheer_desc: 'സപ്ലയർ ബില്ലുകൾ, റിട്ടേൺ, ഡ്രൈവർ & ബാങ്ക് ട്രാൻസ്ഫർ.',
  supplier: 'സപ്ലയർ',
  packing_desc: 'ദിവസ പാക്കിംഗ് ലിസ്റ്റും മുന്ന ലോഡിംഗ് എണ്ണവും.',
  operations: 'ഓപ്പറേഷൻസ്',

  // Admin Tools & Staff Permissions (MoreView)
  admin_tools_subtitle: 'സെയിൽസ്മാൻ, സ്റ്റാഫ് പെർമിഷൻ, എക്സൽ എക്സ്പോർട്ട്, ക്ലൗഡ് ബാക്കപ്പ് & റെപ്പ് നിയന്ത്രണം',
  shop_staff_subtitle: 'ഷോപ്പ് സ്റ്റാഫ് അക്കൗണ്ട്, ആപ്പ് ഇൻസ്റ്റാൾ & തീം',
  wh_staff_subtitle: 'വെയർഹൗസ് സ്റ്റാഫ് അക്കൗണ്ട്, ആപ്പ് ഇൻസ്റ്റാൾ & തീം',
  staff_permissions: 'സ്റ്റാഫ് പെർമിഷനുകൾ',
  staff_permissions_desc: 'സെയിൽസ്മാന് സ്വന്തം ലോഗിൻ ലഭിക്കും. ഷോപ്പ്/WH സ്റ്റാഫിന് അവരുടെ സ്റ്റോക്ക് കാണാനും എൻട്രി ചേർക്കാനും കഴിയും.',
  assign: 'നൽകുക',
  grant: 'അനുവദിക്കുക',
  revoke: 'നീക്കം',
  photo: 'ഫോട്ടോ',
  upload_photo: 'ഫോട്ടോ ചേർക്കുക',
  change_photo: 'ഫോട്ടോ മാറ്റുക',
  delete_photo: 'ഫോട്ടോ മാറ്റുക',
  fitting: 'സെറ്റ് ചെയ്യുന്നു...',
  auto_fits_circle: 'വൃത്തത്തിൽ ഓട്ടോ ഫിറ്റ്',
  stock_page_access: 'ഈ സെയിൽസ്മാന് സ്റ്റോക്ക് പേജ് ആക്സസ്',
  can_view_live_qty: 'ലൈവ് എണ്ണവും വിലയും കാണാം',
  stock_tab_hidden: 'സ്റ്റോക്ക് ടാബ് മറച്ചു',
  show_stock: 'സ്റ്റോക്ക് കാണിക്കുക',
  hide_stock: 'സ്റ്റോക്ക് മറയ്ക്കുക',
  stock_on: 'സ്റ്റോക്ക് ON',
  stock_off: 'സ്റ്റോക്ക് OFF',
  default_sheet_label: 'ഡിഫോൾട്ട് ഷീറ്റ് (WH / Shop മാറ്റാം)',
  linked_rep_label: 'ബന്ധിപ്പിച്ച സെയിൽസ്മാൻ പേര് *',
  select_sales_rep: 'സെയിൽസ്മാനെ തിരഞ്ഞെടുക്കുക...',
  type_new_rep: '+ പുതിയ പേര് ടൈപ്പ് ചെയ്യുക...',
  list_label: 'ലിസ്റ്റ്',
  export_csv_title: 'എക്സൽ എക്സ്പോർട്ട് (CSV)',
  export_csv_desc: 'ഷീറ്റ് തിരഞ്ഞെടുക്കുക അല്ലെങ്കിൽ ആകെ സ്റ്റോക്ക് ഡൗൺലോഡ് ചെയ്യുക.',
  entries: 'എൻട്രികൾ',
  backup_restore: 'ബാക്കപ്പ് & റീസ്റ്റോർ',
  save_backup_json: 'ബാക്കപ്പ് സേവ് (.json)',
  restore_backup: 'ബാക്കപ്പ് റീസ്റ്റോർ',
  load_older_history: 'പഴയ ഹിസ്റ്ററി ലോഡ് ചെയ്യുക',
  load_older_history_desc: 'ലൈവ് സിങ്ക് ഏറ്റവും പുതിയ 500 എൻട്രികൾ സൂക്ഷിക്കും. പഴയ മാസത്തെ കണക്കുകൾക്ക് ഇത് ഉപയോഗിക്കുക.',
  from_date: 'തുടക്ക തീയതി',
  to_date: 'അവസാന തീയതി',
  load_history_range: 'ഹിസ്റ്ററി ലോഡ് ചെയ്യുക',
  clear_loaded: 'ലോഡ് ചെയ്തത് മായ്ക്കുക',
  sales_rep_names: 'സെയിൽസ്മാൻ പേരുകൾ',
  sales_rep_names_desc: 'വെയർഹൗസ് / ഷോപ്പ് എളുപ്പത്തിൽ തിരഞ്ഞെടുക്കാൻ പേരുകൾ.',
  reset_register_data: 'രജിസ്റ്റർ ഡാറ്റ റീസെറ്റ്',
  reset_register_desc: 'ഒറിജിനൽ വെയർഹൗസ് ബേസ്‌ലൈനിലേക്ക് മാറ്റുകയും ചേർത്ത ഡാറ്റ നീക്കുകയും ചെയ്യുക.',
  reset_original_btn: 'ഒറിജിനൽ ഡാറ്റയിലേക്ക് റീസെറ്റ്',
  primary_owner: 'പ്രൈമറി ഓണർ · മെയിൻ അഡ്മിൻ',
  role_salesman_opt: 'സെയിൽസ്മാൻ (സ്വന്തം പേജ്)',
  role_shop_opt: 'ഷോപ്പ് മാത്രം',
  role_wh_opt: 'വെയർഹൗസ് മാത്രം',
  role_admin_opt: 'മെയിൻ അഡ്മിൻ',

  // Admin Day & Ledger Views
  back: 'തിരികെ',
  day_register: 'ഡേ രജിസ്റ്റർ',
  daily_activity: 'ഇന്നത്തെ പ്രവർത്തനം',
  all_ledgers_btn: 'എല്ലാ ലെഡ്ജറും',
  stock_in: 'സ്റ്റോക്ക് ഇൻ',
  add_bill: 'ബിൽ ചേർക്കുക',
  search: 'തിരയുക',
  filter: 'ഫിൽറ്റർ',
  total: 'ആകെ',
  balance: 'ബാലൻസ്',
  status: 'സ്റ്റാറ്റസ്',
  records: 'റെക്കോർഡുകൾ',
  no_records: 'വിവരങ്ങൾ ഒന്നും കണ്ടെത്തിയില്ല.',
  packing_empty: 'പാക്കിംഗ് ഷീറ്റ് ശൂന്യമാണ്',
  munna_empty: 'മുന്ന ലോഡിംഗ് ഷീറ്റ് ശൂന്യമാണ്',
  staff_gmail_placeholder: 'സ്റ്റാഫ് Gmail (ഉദാ: staff@gmail.com)',
  display_name_placeholder: 'പേര് (ഐച്ഛികം)',
  entries_count: 'എൻട്രികൾ',
};

const AR: Record<TranslationKey, string> = {
  // Navigation & Roles
  my_sales: 'مبيعاتي',
  new_sale: 'بيع جديد',
  edit_sale: 'تعديل البيع',
  new_return: 'مرتجع جديد',
  new_entry: 'إدخال جديد',
  add_entry: 'إضافة إدخال',
  stock: 'المخزون',
  account: 'الحساب',
  tools_staff: 'الأدوات والموظفين',
  dashboard: 'لوحة التحكم',
  warehouse: 'المستودع',
  shop: 'المحل',
  all: 'الكل',
  today: 'اليوم',
  wh: 'مستودع',
  sign_out: 'تسجيل الخروج',
  switch_dark: 'الوضع الداكن',
  switch_light: 'الوضع الفاتح',
  language: 'اللغة',
  appearance: 'المظهر',
  auto: 'تلقائي',
  light: 'فاتح',
  dark: 'داكن',
  account_settings: 'الحساب والإعدادات',
  tools_permissions: 'الأدوات والصلاحيات والنسخ الاحتياطي',
  salesman_mode: 'وضع المندوب',
  main_admin: 'المدير العام',
  shop_staff: 'موظف المحل',
  wh_staff: 'موظف المستودع',

  // Common Actions
  add: 'إضافة',
  edit: 'تعديل',
  save: 'حفظ',
  save_sale: 'حفظ البيع',
  update_sale: 'تحديث البيع',
  update_entry: 'تحديث الإدخال',
  save_expense: 'حفظ المصروف',
  saving: 'جاري الحفظ...',
  share: 'مشاركة',
  close: 'إغلاق',
  cancel: 'إلغاء',
  delete: 'حذف',
  clear: 'مسح',

  // Salesman Dashboard (My Sales)
  daily_sales_route: 'المبيعات اليومية والمسار',
  wh_and_shop: 'المستودع والمحل',
  shop_only: 'المحل فقط',
  wh_only: 'المستودع فقط',
  total_qty_sold_today: 'إجمالي الكمية المباعة اليوم',
  returns_brought_back: 'المرتجعات',
  cash_paid: 'نقداً',
  transfer: 'تحويل',
  pending: 'معلق',
  paid: 'مدفوع',
  expenses: 'المصاريف',
  sales: 'المبيعات',
  returns: 'المرتجعات',
  add_expense: 'إضافة مصروف',
  expense: 'مصروف',
  search_client: 'ابحث باسم العميل...',
  no_sales_today: 'لا توجد مبيعات في',
  no_returns_today: 'لا توجد مرتجعات في',
  no_expenses_today: 'لا توجد مصاريف في',
  no_matching_bills: 'لا توجد فواتير مطابقة.',
  show_all_bills: 'عرض جميع الفواتير',
  amount_sar: 'المبلغ (ريال)',
  note_optional: 'ملاحظة (اختياري، مثل بنزين)',
  admin_only: 'للمدير فقط',
  admin_only_after_save: 'للمدير فقط بعد الحفظ',
  qty: 'كمية',
  tray: 'صينية',
  carton: 'كرتون',
  items: 'أصناف',
  item: 'صنف',
  duplicate_q: 'مكرر؟',

  // New Sale / Add Entry
  entry_date: 'التاريخ',
  sales_rep: 'مندوب المبيعات',
  sales_person: 'البائع',
  client_name: 'اسم العميل',
  brand: 'العلامة التجارية',
  size: 'المقاس',
  payment_status: 'حالة الدفع',
  bill_price_total: 'إجمالي الفاتورة (ريال)',
  custom_total: 'إجمالي مخصص (ريال)',
  return_unit: 'وحدة الإرجاع',
  quick_add_return: 'إضافة مرتجع سريع',
  edit_return: 'تعديل المرتجع',
  save_return: 'حفظ المرتجع',
  update_return: 'تحديث المرتجع',
  sale_short: 'بيع',
  ret_short: 'مرتجع',
  loose_short: 'مفرط',
  broken_short: 'تالف',

  // Stock View
  total_available_stock: 'إجمالي المخزون المتاح',
  shop_available_stock: 'مخزون المحل المتاح',
  wh_available_stock: 'مخزون المستودع المتاح',
  live_qty: 'الكمية الحالية',
  brands: 'علامات',
  low_stock: 'مخزون منخفض',
  short: 'ناقص',
  today_price: 'السعر',
  search_brand_size: 'ابحث بالعلامة أو المقاس...',
  cards: 'بطاقات',
  table: 'جدول',
  all_brands: 'كل العلامات',
  no_stock_match: 'لا توجد أصناف مطابقة.',
  reset_filters: 'إعادة تعيين',
  total_both: 'الإجمالي (الاثنين)',

  // Login & Access Pending
  field_app_subtitle: 'تطبيق الميدان · عمليات الدمام',
  login_hero_title: 'كل كرتون، كل بيع، متابعة مباشرة.',
  login_hero_desc: 'سجل جوال سريع يربط المستودع والمحل والحسابات لتبقى أرصدة المخزون دقيقة أونلاين أو أوفلاين.',
  role_scoped_access: 'صلاحيات حسب الدور',
  works_offline: 'يعمل بدون إنترنت',
  live_ledgers_5: '5 دفاتر مباشرة',
  dorar_wh_shop: 'مستودع ومحل درر',
  sign_in_workspace: 'تسجيل الدخول إلى النظام',
  choose_google_account: 'اختر حساب Google الخاص بك',
  admin_short: 'المدير',
  full_access: 'صلاحية كاملة',
  shop_tab: 'تبويب المحل',
  wh_tab: 'تبويب المستودع',
  signing_in: 'جاري تسجيل الدخول...',
  continue_google: 'المتابعة باستخدام Google',
  open_new_tab_signin: 'فتح في علامة تبويب جديدة للدخول',
  access_not_granted: 'لم يتم منح الصلاحية بعد',
  signed_in_as: 'تم الدخول باسم',
  access_pending_desc: 'اطلب من المدير العام إضافة بريدك الإلكتروني في صلاحيات الموظفين (المحل فقط أو المستودع فقط)، ثم اضغط تحديث الصلاحية.',
  checking: 'جاري التحقق...',
  refresh_access: 'تحديث الصلاحية',
  switch_account: 'تبديل الحساب',

  // Admin & Staff Navigation
  home: 'الرئيسية',
  ledgers: 'الدفاتر',
  profile: 'الحساب',
  more: 'المزيد',
  inventory: 'المخزون',
  accounts_ops: 'الحسابات والعمليات',
  system: 'النظام',
  stock_and_total: 'المخزون والإجمالي',
  accounts_hub: 'مركز الحسابات',
  salesmen_daily: 'يومية المناديب',
  collection: 'التحصيل',
  pending_reports: 'المعلقات والتقارير',
  client_balance: 'أرصدة العملاء',
  emp_advances: 'سلف الموظفين',
  ghadheer_ledger: 'دفتر الغدير',
  ghadheer: 'الغدير',
  packing_loading: 'التعبئة والتحميل',
  shop_stock: 'مخزون المحل',
  wh_stock: 'مخزون المستودع',
  total_stock: 'إجمالي المخزون',
  shop_entry_mode: 'وضع إدخال المحل',
  wh_entry_mode: 'وضع إدخال المستودع',
  wh_shop_ledgers: 'المستودع والمحل والدفاتر',
  dismiss: 'إغلاق',
  init_cloud_title: 'تهيئة المستودع والمحل السحابي',
  init_cloud_desc: 'قم بتحميل المنتجات والدفتر الأولي إلى Firebase لمزامنة الموظفين وجميع أجهزتك.',
  sync_device_data: 'مزامنة بيانات الجهاز للسحابة',
  load_original_sheet: 'تحميل الكشف الأصلي',
  syncing: 'جاري المزامنة...',
  loading: 'جاري التحميل...',
  review_merge: 'مراجعة ودمج',

  // Returns & Bill Cards
  return_type: 'نوع الإرجاع',
  price_optional: 'السعر (اختياري)',
  type_or_tap_client: 'اكتب أو اختر اسم العميل',
  no_items_loaded: 'لا توجد أصناف محملة بعد.',
  other: 'أخرى',
  bal: 'الباقي',
  note: 'ملاحظة',
  client_label: 'العميل',
  cash_label: 'نقداً',

  // Accounts Hub
  admin_only_5_registers: 'للمدير فقط · 5 دفاتر مباشرة',
  accounts_hub_desc: 'كل دفتر يعمل في شاشة ومجموعة سحابية مستقلة تماماً عن صلاحيات موظفي المحل والمستودع.',
  daily_collection: 'التحصيل اليومي',
  all_ledgers: 'جميع الدفاتر',
  sheets_count: 'دفاتر',
  salesmen_daily_desc: 'مبيعات وكميات ونقد ومصاريف وتسليم كل مندوب.',
  field_team: 'الفريق الميداني',
  pending_reports_desc: 'الفواتير غير المدفوعة وإجمالي المناديب والملخص الشهري.',
  follow_ups: 'المتابعات',
  client_balance_desc: 'أعمار الذمم والمواقع وحالة الدفع.',
  receivables: 'الذمم المدينة',
  emp_advances_title: 'سلف الموظفين',
  emp_advances_desc: 'سلف الرواتب والسداد والتحويلات لكل موظف.',
  staff_payroll: 'الرواتب والسلف',
  total_expenses: 'إجمالي المصاريف',
  total_expenses_desc: 'تفصيل السيارات والتحميل والديزل والتعبئة وغيرها.',
  spend_log: 'سجل الصرف',
  ghadheer_payments: 'مدفوعات الغدير',
  ghadheer_desc: 'فواتير المورد والمرتجعات والسائقين والتحويلات.',
  supplier: 'المورد',
  packing_desc: 'جدول التعبئة اليومي وعدادات تحميل منّا.',
  operations: 'العمليات',

  // Admin Tools & Staff Permissions (MoreView)
  admin_tools_subtitle: 'إدارة صلاحيات المناديب وموظفي المحل والمستودع وتصدير Excel والنسخ الاحتياطي',
  shop_staff_subtitle: 'حساب موظف المحل، تثبيت التطبيق والمظهر',
  wh_staff_subtitle: 'حساب موظف المستودع، تثبيت التطبيق والمظهر',
  staff_permissions: 'صلاحيات الموظفين',
  staff_permissions_desc: 'يحصل المندوب على حساب خاص لمتابعة مبيعاته ومصاريفه. يرى موظفو المحل والمستودع المخزون ويضيفون الإدخالات.',
  assign: 'تعيين',
  grant: 'منح',
  revoke: 'إلغاء',
  photo: 'صورة',
  upload_photo: 'رفع صورة',
  change_photo: 'تغيير الصورة',
  delete_photo: 'حذف الصورة',
  fitting: 'جاري الضبط...',
  auto_fits_circle: 'ضبط تلقائي للدائرة',
  stock_page_access: 'صلاحية صفحة المخزون لهذا المندوب',
  can_view_live_qty: 'يمكنه رؤية الكمية والسعر',
  stock_tab_hidden: 'تبويب المخزون مخفي',
  show_stock: 'إظهار المخزون',
  hide_stock: 'إخفاء المخزون',
  stock_on: 'المخزون مفعّل',
  stock_off: 'المخزون مخفي',
  default_sheet_label: 'الكشف الافتراضي (يمكن التبديل)',
  linked_rep_label: 'اسم المندوب المرتبط (يطابق اسم الفاتورة) *',
  select_sales_rep: 'اختر المندوب...',
  type_new_rep: '+ اكتب اسم مندوب جديد...',
  list_label: 'القائمة',
  export_csv_title: 'تصدير إلى Excel (CSV)',
  export_csv_desc: 'اختر الكشف أو صدّر إجمالي المخزون.',
  entries: 'الإدخالات',
  backup_restore: 'النسخ الاحتياطي والاستعادة',
  save_backup_json: 'حفظ نسخة (.json)',
  restore_backup: 'استعادة نسخة',
  load_older_history: 'تحميل سجل أقدم (نطاق تاريخ)',
  load_older_history_desc: 'المزامنة المباشرة تحتفظ بآخر 500 سجل لكل كشف. استخدم هذا لتحميل أشهر أقدم.',
  from_date: 'من تاريخ',
  to_date: 'إلى تاريخ',
  load_history_range: 'تحميل السجل',
  clear_loaded: 'مسح المحمّل',
  sales_rep_names: 'أسماء المناديب',
  sales_rep_names_desc: 'أسماء سريعة الاختيار للمستودع أو المحل.',
  reset_register_data: 'إعادة تعيين بيانات السجل',
  reset_register_desc: 'استعادة بيانات المستودع الأصلية ومسح الإدخالات المضافة.',
  reset_original_btn: 'إعادة التعيين للبيانات الأصلية',
  primary_owner: 'المالك الأساسي · المدير العام',
  role_salesman_opt: 'مندوب (صفحة خاصة)',
  role_shop_opt: 'المحل فقط',
  role_wh_opt: 'المستودع فقط',
  role_admin_opt: 'المدير العام',

  // Admin Day & Ledger Views
  back: 'رجوع',
  day_register: 'السجل اليومي',
  daily_activity: 'النشاط اليومي',
  all_ledgers_btn: 'جميع الدفاتر',
  stock_in: 'وارد مخزون',
  add_bill: 'إضافة فاتورة',
  search: 'بحث',
  filter: 'تصفية',
  total: 'الإجمالي',
  balance: 'الرصيد',
  status: 'الحالة',
  records: 'سجلات',
  no_records: 'لا توجد سجلات.',
  packing_empty: 'كشف التعبئة اليومي فارغ',
  munna_empty: 'كشف تحميل منّا فارغ',
  staff_gmail_placeholder: 'بريد الموظف (مثل staff@gmail.com)',
  display_name_placeholder: 'الاسم الظاهر (اختياري)',
  entries_count: 'إدخالات',
};

const TRANSLATIONS: Record<Lang, Record<TranslationKey, string>> = {
  en: EN,
  ml: ML,
  ar: AR,
};

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey) => string;
  isRTL: boolean;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key) => EN[key],
  isRTL: false,
});

function readStoredLang(): Lang {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    if (raw === 'en' || raw === 'ml' || raw === 'ar') return raw;
  } catch {
    // Ignore storage errors in private frames
  }
  return 'en';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(readStoredLang);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang: setLangState,
      t: (key) => TRANSLATIONS[lang]?.[key] ?? EN[key],
      isRTL: lang === 'ar',
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n() {
  return useContext(I18nContext);
}

interface LanguageSwitcherProps {
  variant?: 'card' | 'sidebar' | 'compact';
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'card' }) => {
  const { lang, setLang, t } = useI18n();

  if (variant === 'compact') {
    const nextIdx = (LANG_OPTIONS.findIndex((o) => o.id === lang) + 1) % LANG_OPTIONS.length;
    const current = LANG_OPTIONS.find((o) => o.id === lang) || LANG_OPTIONS[0];
    const next = LANG_OPTIONS[nextIdx];
    return (
      <button
        type="button"
        onClick={() => setLang(next.id)}
        aria-label={`${t('language')}: ${current.label}. Switch to ${next.label}`}
        title={`${t('language')}: ${current.label}`}
        className="min-h-[40px] px-2.5 rounded-xl bg-[#eef4f1] dark:bg-[#1c2420] border border-[#cfddd6] dark:border-[#314139] text-[11px] font-bold text-[#0e7562] dark:text-[#c8ff4d] flex items-center gap-1 hover:bg-[#e2ece7] dark:hover:bg-[#26322c] transition-colors shrink-0"
      >
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span>{current.short}</span>
      </button>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div className="space-y-1">
        <div className="px-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
          <Globe className="w-3 h-3" />
          <span>{t('language')}</span>
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#e2ece7] dark:bg-[#1c2420]">
          {LANG_OPTIONS.map((opt) => {
            const active = lang === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`min-h-[32px] px-1 rounded-lg text-[11px] font-bold transition-all ${
                  active
                    ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-white'
                }`}
              >
                {opt.short}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section className="bg-white dark:bg-[#141A17] border border-[#cfddd6] dark:border-[#26322c] rounded-2xl p-4 space-y-3">
      <h2 className="text-sm font-semibold text-[#141A17] dark:text-white flex items-center gap-2">
        <Globe className="w-4 h-4 text-[#0e7562] dark:text-[#c8ff4d]" />
        <span>{t('language')}</span>
      </h2>
      <div className="grid grid-cols-3 gap-1.5 bg-[#e2ece7] dark:bg-[#1c2420] p-1 rounded-xl">
        {LANG_OPTIONS.map((opt) => {
          const active = lang === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLang(opt.id)}
              className={`min-h-[42px] px-2 py-2 rounded-lg text-xs font-bold transition-all ${
                active
                  ? 'bg-white dark:bg-[#0a0c0a] text-[#0e7562] dark:text-[#c8ff4d] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#141A17] dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
