/**
 * Lightweight Web Bluetooth ESC/POS thermal printer helper for 58mm/80mm van-sales printers.
 * Falls back cleanly to standard browser print when Web Bluetooth is unavailable (e.g. iOS Safari).
 */

export type PrinterPaperWidth = 58 | 80;

export interface ThermalPrinterSettings {
  name: string;
  paperWidth: PrinterPaperWidth;
  headerTitle: string;
  headerSub: string;
  autoPrint: boolean;
}

const PRINTER_STORAGE_KEY = 'dorar_thermal_printer_v1';

const DEFAULT_SETTINGS: ThermalPrinterSettings = {
  name: '',
  paperWidth: 58,
  headerTitle: 'DORAR DAMMAM TRADING EST',
  headerSub: 'Van Sales Receipt',
  autoPrint: false,
};

export function loadPrinterSettings(): ThermalPrinterSettings {
  try {
    const raw = localStorage.getItem(PRINTER_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      paperWidth: parsed.paperWidth === 80 ? 80 : 58,
      headerTitle:
        typeof parsed.headerTitle === 'string' && parsed.headerTitle.trim()
          ? parsed.headerTitle.trim()
          : DEFAULT_SETTINGS.headerTitle,
      headerSub:
        typeof parsed.headerSub === 'string'
          ? parsed.headerSub.trim()
          : DEFAULT_SETTINGS.headerSub,
      autoPrint: Boolean(parsed.autoPrint),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePrinterSettings(settings: ThermalPrinterSettings): void {
  try {
    localStorage.setItem(PRINTER_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

// Common BLE GATT service/characteristic UUIDs used by portable ESC/POS thermal printers
const KNOWN_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

const KNOWN_CHAR_UUIDS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
];

let activeDevice: any = null;
let activeCharacteristic: any = null;

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function getConnectedPrinterName(): string {
  if (activeDevice?.gatt?.connected && activeCharacteristic) {
    return activeDevice.name || 'Bluetooth Printer';
  }
  return '';
}

export async function connectBluetoothPrinter(): Promise<string> {
  if (!isWebBluetoothSupported()) {
    throw new Error('Web Bluetooth is not supported on this browser. Use Android Chrome or Browser Print.');
  }
  const nav = navigator as any;
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: KNOWN_SERVICE_UUIDS,
  });
  const server = await device.gatt.connect();

  let foundChar: any = null;
  for (const serviceUuid of KNOWN_SERVICE_UUIDS) {
    try {
      const service = await server.getPrimaryService(serviceUuid);
      for (const charUuid of KNOWN_CHAR_UUIDS) {
        try {
          const ch = await service.getCharacteristic(charUuid);
          if (ch.properties?.write || ch.properties?.writeWithoutResponse) {
            foundChar = ch;
            break;
          }
        } catch {
          // Try next char
        }
      }
      if (!foundChar) {
        const chars = await service.getCharacteristics();
        foundChar = chars.find(
          (ch: any) => ch.properties?.write || ch.properties?.writeWithoutResponse
        );
      }
      if (foundChar) break;
    } catch {
      // Try next service
    }
  }

  if (!foundChar) {
    try {
      device.gatt.disconnect();
    } catch {
      // Ignore
    }
    throw new Error('Printer connected, but no writable ESC/POS print channel was found.');
  }

  activeDevice = device;
  activeCharacteristic = foundChar;
  const name = device.name || 'Thermal Printer';
  const prev = loadPrinterSettings();
  savePrinterSettings({ ...prev, name });
  return name;
}

export function disconnectBluetoothPrinter(): void {
  try {
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  } catch {
    // Ignore
  }
  activeDevice = null;
  activeCharacteristic = null;
}

export async function sendEscPosText(text: string): Promise<void> {
  if (!activeCharacteristic || !activeDevice?.gatt?.connected) {
    throw new Error('Printer not connected. Pair your Bluetooth printer in Utilities → Printer.');
  }

  const encoder = new TextEncoder();
  const initCmd = new Uint8Array([0x1b, 0x40]); // ESC @ reset
  const cutFeed = new Uint8Array([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x00]); // feed + partial cut
  const body = encoder.encode(`${text}\n`);

  const payload = new Uint8Array(initCmd.length + body.length + cutFeed.length);
  payload.set(initCmd, 0);
  payload.set(body, initCmd.length);
  payload.set(cutFeed, initCmd.length + body.length);

  // BLE MTU safe chunk size (20 bytes works reliably across cheap thermal printers)
  const chunkSize = 20;
  for (let i = 0; i < payload.length; i += chunkSize) {
    const chunk = payload.slice(i, i + chunkSize);
    if (activeCharacteristic.properties?.writeWithoutResponse) {
      await activeCharacteristic.writeValueWithoutResponse(chunk);
    } else {
      await activeCharacteristic.writeValue(chunk);
    }
    await new Promise((r) => setTimeout(r, 12));
  }
}

export function padLine(left: string, right: string, width: number): string {
  const maxLeft = Math.max(4, width - right.length - 1);
  const trimmedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - trimmedLeft.length - right.length);
  return `${trimmedLeft}${' '.repeat(spaces)}${right}`;
}

export function formatEscPosReceipt(params: {
  title?: string;
  subtitle?: string;
  paperWidth?: PrinterPaperWidth;
  lines: Array<{ left: string; right?: string }>;
  footer?: string;
}): string {
  const settings = loadPrinterSettings();
  const width = (params.paperWidth || settings.paperWidth) === 80 ? 48 : 32;
  const sep = '-'.repeat(width);
  const out: string[] = [
    (params.title || settings.headerTitle).slice(0, width),
    (params.subtitle || settings.headerSub).slice(0, width),
    sep,
  ];
  for (const row of params.lines) {
    if (row.right !== undefined) {
      out.push(padLine(row.left, row.right, width));
    } else if (row.left === '---') {
      out.push(sep);
    } else {
      out.push(row.left.slice(0, width));
    }
  }
  out.push(sep);
  out.push(params.footer || 'Thank you!');
  return out.join('\n');
}

export function openPrintableReceiptWindow(title: string, receiptText: string): void {
  const escaped = receiptText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
    body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin:0;padding:12px;background:#fff;color:#000;}
    pre{margin:0;font-size:12px;line-height:1.4;white-space:pre-wrap;}
    @media print{body{padding:0;}}
  </style></head><body><pre>${escaped}</pre></body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    }
  }, 150);
}
