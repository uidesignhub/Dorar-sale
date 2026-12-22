import { Entry, EntryType, Product, SheetData, SheetId, StockMetric, WarehouseState } from '../types/warehouse';

export const STORAGE_KEY = 'dw1';
export const THEME_KEY = 'dw1_theme';

export const OIL_GROUPS = new Set(['WAHA', 'SUNLIFE', 'ZAIN', 'DIYA']);

export const ENTRY_TYPES: { id: EntryType; label: string; shortLabel: string; direction: 'in' | 'out'; warehouseOnly?: boolean }[] = [
  { id: 'sale', label: 'Sale', shortLabel: 'Sale', direction: 'out' },
  { id: 'in', label: 'Stock In', shortLabel: 'In', direction: 'in' },
  { id: 'ret', label: 'Return', shortLabel: 'Return', direction: 'in' },
  { id: 'loose', label: 'Loose', shortLabel: 'Loose', direction: 'out' },
  { id: 'broken', label: 'Broken', shortLabel: 'Broken', direction: 'out' },
  { id: 'xfer', label: 'To Shop', shortLabel: 'To Shop', direction: 'out', warehouseOnly: true },
];

export const ENTRY_LABEL: Record<EntryType, string> = {
  sale: 'Sale',
  in: 'Stock in',
  ret: 'Return',
  loose: 'Loose',
  broken: 'Broken',
  xfer: 'To Shop',
};

const RAW_SEED: {
  P: [string, string, number][];
  E: Entry[];
  R: string[];
} = {
  P: [
    ['QARYAH', 'XXL', 0],
    ['QARYAH', 'XL', 0],
    ['QARYAH', 'L1', 157.0],
    ['QARYAH', 'L2', 0],
    ['QARYAH', 'M', 0],
    ['QARYAH', 'S', 0],
    ['QARYAH', 'ST', 0],
    ['GHADHEER', 'XXL', 34.0],
    ['GHADHEER', 'XL', 32.0],
    ['GHADHEER', 'L1', 19.0],
    ['GHADHEER', 'L2', 121.0],
    ['GHADHEER', 'M', 78.0],
    ['GHADHEER', 'S', 58.0],
    ['FAILAQ', 'XXL', 96.0],
    ['FAILAQ', 'XL', 143.0],
    ['FAILAQ', 'L1', 40.0],
    ['FAILAQ', 'L2', 0],
    ['FAILAQ', 'M', 56.0],
    ['FAILAQ', 'S', 0],
    ['KEDMAN', 'XXL', 102.0],
    ['KEDMAN', 'XL', 71.0],
    ['KEDMAN', 'L1', 510.0],
    ['KEDMAN', 'M', 0],
    ['KEDMAN', 'S', 0],
    ['AREEN', 'XXL', 0],
    ['AREEN', 'XL', 76.0],
    ['AREEN', 'L1', 67.0],
    ['AREEN', 'L1*', 0],
    ['AREEN', 'M', 99.0],
    ['AREEN', 'S', 2.0],
    ['WAHA', '1.5 Ltr', 61.0],
    ['WAHA', '5 Ltr', 23.0],
    ['SUNLIFE', '1.5 Ltr', 104.0],
    ['SUNLIFE', '750Ml', 23.0],
    ['SUNLIFE', '5 Ltr', 0],
    ['ZAIN', '17 Ltr', 0],
    ['DIYA', '20 Ltr', 176.0],
  ],
  E: [
    { t: 'in', d: '2026-12-14', rep: '', cl: 'Opening new stock', q: { '7': 10.0, '8': 60.0, '9': 220.0, '10': 400.0, '12': 10.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Aneesh', cl: 'Shop', q: { '9': 25.0, '10': 32.0, '19': 35.0, '20': 15.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Subair', cl: 'Nahla Jubail', q: { '21': 150.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Subair', cl: 'Mohdab Alhasa', q: { '9': 70.0, '10': 120.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Bismi/12/12', q: { '21': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Nahla DMM/100', q: { '14': 100.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Semeka 3', q: { '15': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Nakhla', q: { '15': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Mujeeb', q: { '8': 1.0, '10': 10.0, '13': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Cavo', q: { '2': 15.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Sharak Madeena', q: { '21': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Middleast', q: { '21': 20.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Mujeeb', q: { '9': 15.0, '10': 15.0, '11': 1.0, '28': 3.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Tajshop', q: { '13': 5.0, '20': 10.0, '21': 10.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Arzak Thabna', q: { '10': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Irshad', cl: 'Bakkala', q: { '9': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Suhail', cl: 'Nahla DMM/200', q: { '14': 87.0, '25': 13.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Suhail', cl: 'Arzak Badar', q: { '11': 8.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Suhail', cl: 'Arzak Sanayya', q: { '11': 15.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Suhail', cl: 'Sharak Madeena', q: { '26': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Suhail', cl: 'Western', q: { '10': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ayyub', cl: 'Ahmad Zahir', q: { '33': 25.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ayyub', cl: 'Khalidh', q: { '21': 10.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ayyub', cl: 'Qathani', q: { '2': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ayyub', cl: 'Danny', q: { '25': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ayyub', cl: 'Jowharath', q: { '11': 30.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ware house', cl: 'Naba', q: { '9': 2.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ware house', cl: 'Faiha', q: { '9': 1.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ware house', cl: 'Basheer Alhasa', q: { '9': 60.0, '10': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ware house', cl: 'Daraj Market', q: { '21': 15.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Ware house', cl: 'Nasser Hajri Jafora', q: { '28': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Cityflower', q: { '21': 20.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Kamal Thoufeer', q: { '17': 50.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Nawadher', q: { '9': 3.0, '10': 3.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Ghidha', q: { '21': 5.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Sukhoon', q: { '10': 12.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Choice', q: { '9': 22.0, '20': 4.0, '21': 11.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Saidh', cl: 'Razil', q: { '8': 8.0, '20': 17.0 } },
    { t: 'sale', d: '2026-12-14', rep: 'Manoj', cl: 'Manoj', q: { '2': 2.0, '9': 23.0, '15': 5.0, '19': 3.0, '20': 12.0, '30': 3.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Saidh', cl: 'Nimar', q: { '21': 2.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Saidh', cl: 'Cityflower', q: { '10': 25.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Saidh', cl: 'Choice', q: { '9': 11.0, '10': 10.0, '21': 11.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Saidh', cl: 'Taiba', q: { '21': 10.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Saidh', cl: 'Sukhoon', q: { '10': 4.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Irshad', cl: 'Western / WH', q: { '10': 75.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Irshad', cl: 'Tajshop', q: { '13': 10.0, '20': 5.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Irshad', cl: 'Riyadh', q: { '2': 2.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Irshad', cl: 'Central', q: { '21': 10.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Irshad', cl: 'Green 71', q: { '10': 10.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Nakheel/12', q: { '19': 12.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Ramadhan', q: { '2': 20.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Shamil', q: { '2': 20.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Danny', q: { '7': 20.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Quick Zone', q: { '10': 25.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ayyub', cl: 'Nasser Hajri', q: { '8': 30.0, '10': 20.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Subair', cl: 'Green', q: { '13': 50.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Subair', cl: 'Qathani Abbas', q: { '21': 50.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Subair', cl: 'Semeka Masha', q: { '2': 5.0, '8': 10.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Hajri Fakariya', q: { '13': 11.0, '26': 39.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Raj', q: { '26': 1.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Layan', q: { '9': 8.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Arzak Sanayya', q: { '12': 15.0, '25': 12.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'RBG', q: { '8': 3.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Faiha Mart', q: { '15': 2.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Suhail', cl: 'Eastern', q: { '8': 10.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ware house', cl: 'Tajvansale', q: { '8': 2.0, '10': 12.0, '19': 1.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ware house', cl: 'Hussain', q: { '10': 1.0, '21': 16.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ware house', cl: 'Suhail', q: { '21': 1.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Ware house', cl: 'Usman', q: { '10': 2.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Aneesh', cl: 'Shop', q: { '7': 17.0, '10': 7.0 } },
    { t: 'sale', d: '2026-12-15', rep: 'Manoj', cl: 'Manoj', q: { '15': 21.0, '19': 2.0, '20': 14.0, '30': 3.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Choice', q: { '14': 4.0, '15': 30.0, '16': 5.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Taiba', q: { '15': 10.0, '16': 3.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Hotel', q: { '15': 2.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Razil', q: { '14': 13.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Cityflower', q: { '16': 50.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Saidh', cl: 'Western/Shop', q: { '10': 1.0, '16': 49.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Western/ WH', q: { '16': 50.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Bakkala', q: { '10': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'kawakeb', q: { '15': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Kawakeb', q: { '15': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Boofia', q: { '17': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Sharak Madeena', q: { '16': 30.0, '26': 70.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Semeka Makka', q: { '16': 5.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Semeka 1', q: { '14': 8.0, '25': 12.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Joule Azisiya', q: { '12': 20.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Mujeeb', q: { '16': 10.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Kufa', q: { '19': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Irshad', cl: 'Bakkala', q: { '26': 1.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ayyub', cl: 'Green', q: { '15': 50.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ayyub', cl: 'Nasser Hajri', q: { '11': 22.0, '17': 28.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ayyub', cl: 'Qathani', q: { '26': 50.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ayyub', cl: 'Danny', q: { '25': 25.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ayyub', cl: 'Afiya Bengali', q: { '26': 20.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Middleast', q: { '15': 20.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Noushad / Saidh', q: { '13': 6.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Bismi Jalawiya', q: { '15': 2.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Tajshop', q: { '14': 10.0, '19': 5.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Suncity', q: { '2': 1.0, '8': 3.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Alnoor', q: { '16': 10.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Semeka DMM', q: { '16': 5.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Green', q: { '14': 50.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Nawalcold / Saidh', q: { '14': 10.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Bandhariya', q: { '17': 17.0, '28': 3.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Arzak Sanayya', q: { '28': 10.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Suhail', cl: 'Jowharath/s', q: { '28': 15.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Subair', cl: 'Al Anud', q: { '15': 190.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Subair', cl: 'Nahla DMM', q: { '15': 100.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Subair', cl: 'Nasser Hajri + Oil', q: { '16': 4.0, '17': 46.0, '35': 240.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Aneesh', cl: 'Shop', q: { '14': 50.0, '16': 48.0 } },
    { t: 'sale', d: '2026-12-16', rep: 'Ware house', cl: 'Tajvansale', q: { '9': 2.0, '10': 7.0, '19': 1.0, '28': 8.0 } },
    { t: 'loose', d: '2026-12-16', rep: '', cl: 'From sheet', q: { '3': 2.0, '11': 1.0, '12': 1.0, '13': 1.0, '16': 1.0, '22': 1.0, '25': 1.0, '28': 1.0 } },
  ],
  R: ['Aneesh', 'Ayyub', 'Irshad', 'Manoj', 'Saidh', 'Subair', 'Suhail', 'Ware house'],
};

const DEFAULT_SHOP_REPS = ['Shop', 'Aneesh'];

export function createShopSheet(baseProducts: Product[]): SheetData {
  return {
    P: baseProducts.map(({ g, s, p, hidden }) => {
      const item: Product = {
        g,
        s,
        o: 0,
        p: Number.isFinite(Number(p)) && Number(p) >= 0 ? Number(p) : 0,
      };
      if (hidden === true) item.hidden = true;
      return item;
    }),
    E: [],
    R: [...DEFAULT_SHOP_REPS],
    C: [],
    X: [],
    sb: 0,
  };
}

export function alignProducts(primary: Product[], secondary?: Product[]): Product[] {
  const secList = Array.isArray(secondary) ? secondary : [];
  return primary.map((p, idx) => {
    const sec = secList[idx];
    const hasSecPrice = sec && sec.p !== undefined && Number.isFinite(Number(sec.p));
    const secPrice = hasSecPrice ? Math.max(0, Number(sec!.p)) : 0;
    const basePrice =
      p.p !== undefined && Number.isFinite(Number(p.p)) ? Math.max(0, Number(p.p)) : 0;
    const item: Product = {
      g: p.g,
      s: p.s,
      o: Number(sec?.o) || 0,
      p: hasSecPrice ? secPrice : basePrice,
    };
    if (p.hidden === true || sec?.hidden === true) item.hidden = true;
    return item;
  });
}

export function normalizeState(parsed: Partial<WarehouseState> | null | undefined): WarehouseState {
  if (!parsed || !Array.isArray(parsed.P) || !Array.isArray(parsed.E)) {
    return freshState();
  }
  const baseP: Product[] = parsed.P.map((p) => {
    const item: Product = {
      g: String(p.g),
      s: String(p.s),
      o: Number(p.o) || 0,
      p: Number.isFinite(Number(p.p)) && Number(p.p) >= 0 ? Number(p.p) : 0,
    };
    if (p.hidden === true) item.hidden = true;
    return item;
  });
  const rawShop = parsed.shop;
  const shop: SheetData = rawShop
    ? {
        P: alignProducts(baseP, rawShop.P),
        E: Array.isArray(rawShop.E) ? rawShop.E : [],
        R: Array.isArray(rawShop.R) ? rawShop.R : [...DEFAULT_SHOP_REPS],
        C: Array.isArray(rawShop.C) ? rawShop.C : [],
        X: Array.isArray(rawShop.X) ? rawShop.X : [],
        sb: Number(rawShop.sb) || 0,
      }
    : createShopSheet(baseP);

  return {
    P: baseP,
    E: parsed.E,
    R: Array.isArray(parsed.R) ? parsed.R : [...RAW_SEED.R],
    C: Array.isArray(parsed.C) ? parsed.C : [],
    X: Array.isArray(parsed.X) ? parsed.X : [],
    sb: Number(parsed.sb) || 0,
    shop,
  };
}

export function freshState(): WarehouseState {
  const P = RAW_SEED.P.map(([g, s, o]) => ({ g, s, o }));
  return {
    P,
    E: RAW_SEED.E.map((e) => ({ ...e, q: { ...e.q } })),
    R: [...RAW_SEED.R],
    C: [],
    X: [],
    sb: 0,
    shop: createShopSheet(P),
  };
}

export function getSheet(state: WarehouseState, sheet: SheetId): SheetData {
  return sheet === 'shop' ? state.shop : state;
}

export function loadState(): WarehouseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return freshState();
  }
}

export function saveState(state: WarehouseState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function todayISO(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function shiftDateISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function formatShortDate(iso: string): { dow: string; day: string; month: string } {
  const d = new Date(`${iso}T00:00:00`);
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short' }),
    day: String(d.getDate()),
    month: d.toLocaleDateString('en-US', { month: 'short' }),
  };
}

export function formatFullDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function productName(products: Product[], idx: number | string): string {
  const p = products[Number(idx)];
  return p ? `${p.g} ${p.s}` : `Item #${idx}`;
}

export function sumQty(q: Record<string, number>): number {
  let total = 0;
  for (const k in q) {
    total += Number(q[k]) || 0;
  }
  return total;
}

export function computeStock(sheet: SheetData): StockMetric[] {
  const res = sheet.P.map(() => ({ i: 0, o: 0, r: 0 }));
  for (const e of sheet.E) {
    for (const k in e.q) {
      const idx = Number(k);
      const val = Number(e.q[k]) || 0;
      const item = res[idx];
      if (!item) continue;
      if (e.t === 'in') item.i += val;
      else if (e.t === 'ret') item.r += val;
      else item.o += val;
    }
  }
  return res.map((x, k) => ({
    ...x,
    c: (Number(sheet.P[k].o) || 0) + x.i + x.r - x.o,
  }));
}

export interface DailyStockMetric extends StockMetric {
  open: number;
}

/**
 * Computes day-wise rolling stock:
 * - open = base opening + all in/return before targetDate - all out before targetDate
 * - i / r / o = movements on targetDate
 * - c = open + i + r - o (closing stock as of targetDate)
 */
export function computeStockForDate(sheet: SheetData, targetDate: string): DailyStockMetric[] {
  const res = sheet.P.map((p) => ({
    open: Number(p.o) || 0,
    i: 0,
    r: 0,
    o: 0,
  }));
  for (const e of sheet.E) {
    if (!e.d || e.d > targetDate) continue;
    const isBefore = e.d < targetDate;
    for (const k in e.q) {
      const idx = Number(k);
      const val = Number(e.q[k]) || 0;
      const item = res[idx];
      if (!item) continue;
      if (isBefore) {
        if (e.t === 'in' || e.t === 'ret') item.open += val;
        else item.open -= val;
      } else {
        if (e.t === 'in') item.i += val;
        else if (e.t === 'ret') item.r += val;
        else item.o += val;
      }
    }
  }
  return res.map((x) => ({
    open: x.open,
    i: x.i,
    r: x.r,
    o: x.o,
    c: x.open + x.i + x.r - x.o,
  }));
}

export function getAllReps(sheet: SheetData): string[] {
  const set = new Set<string>();
  sheet.R.forEach((r) => r && set.add(r.trim()));
  sheet.E.forEach((e) => e.rep && set.add(e.rep.trim()));
  sheet.C.forEach((c) => c.rep && set.add(c.rep.trim()));
  return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
}

export function getAllClients(sheet: SheetData): string[] {
  const counts = new Map<string, number>();
  for (const e of sheet.E) {
    const cl = e.cl?.trim();
    if (cl) counts.set(cl, (counts.get(cl) || 0) + 1);
  }
  for (const c of sheet.C) {
    const cl = c.cl?.trim();
    if (cl) counts.set(cl, (counts.get(cl) || 0) + 1);
  }
  return Array.from(counts.keys()).sort((a, b) => a.localeCompare(b));
}

export function getProductGroups(products: Product[]): string[] {
  const seen = new Set<string>();
  const groups: string[] = [];
  for (const p of products) {
    if (!seen.has(p.g)) {
      seen.add(p.g);
      groups.push(p.g);
    }
  }
  return groups;
}

export function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });
}

export function fmtSAR(n: number): string {
  const safe = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  return `SAR ${safe.toLocaleString('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calcEntryTotal(products: Product[], q: Record<string, number>): number {
  let total = 0;
  for (const k in q) {
    const qty = Number(q[k]) || 0;
    const price = Number(products[Number(k)]?.p) || 0;
    if (qty > 0 && price > 0) {
      total += qty * price;
    }
  }
  return Math.round(total * 100) / 100;
}

export function toCSV(rows: (string | number)[][]): string {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            const v = String(cell ?? '');
            return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
          })
          .join(',')
      )
      .join('\r\n')
  );
}

export function downloadFile(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
