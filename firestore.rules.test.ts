/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Verifies against @firebase/rules-unit-testing when emulator is running.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read on shop_entries', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified admin email spoof on warehouse_meta/config', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shop staff reading warehouse_meta/config', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shop staff listing warehouse_entries', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shop staff creating Stock In (t=in) in shop_entries', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Shop staff creating Transfer (t=xfer) in shop_entries', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shop staff updating opening stock in shop_meta/config', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Shop staff editing or deleting existing shop_entries', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Shop staff escalating role to admin in staff_access', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Shop staff listing staff_access emails', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Ghost/shadow field injection on shop_entries create', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'ID poisoning (>128 chars) or oversized client string (>160 chars)', expect: 'PERMISSION_DENIED' },
] as const;
