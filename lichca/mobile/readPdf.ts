import * as FileSystem from 'expo-file-system/legacy';
import { parseRosterPdfItems, periodStartFromFilename, type PositionedTextItem } from './pdfRoster';

function decodeBase64(value: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes: number[] = [];
  for (let index = 0; index < clean.length; index += 4) {
    const a = alphabet.indexOf(clean[index]);
    const b = alphabet.indexOf(clean[index + 1]);
    const c = alphabet.indexOf(clean[index + 2]);
    const d = alphabet.indexOf(clean[index + 3]);
    const chunk = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    bytes.push((chunk >> 16) & 255);
    if (clean[index + 2] !== '=') bytes.push((chunk >> 8) & 255);
    if (clean[index + 3] !== '=') bytes.push(chunk & 255);
  }
  return new Uint8Array(bytes);
}

export async function readRosterPdfFile(uri: string, filename: string, fallbackPeriodStart: string) {
  const info = await FileSystem.getInfoAsync(uri);
  if (info.exists && 'size' in info && typeof info.size === 'number' && info.size > 20 * 1024 * 1024) {
    throw new Error('PDF vượt quá 20 MB. Hãy chọn bản xuất trực tiếp từ Excel có dung lượng nhỏ hơn.');
  }
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.js'),
    import('pdfjs-dist/legacy/build/pdf.worker.js'),
  ]);
  (globalThis as any).pdfjsWorker = (workerModule as any).default ?? workerModule;
  pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.js';
  const task = (pdfjs.getDocument as any)({ data: decodeBase64(base64), enableXfa: false, useSystemFonts: true });
  try {
    const document = await task.promise;
    if (document.numPages !== 1) throw new Error(`Mẫu PDF lịch hiện hỗ trợ 1 trang; tệp này có ${document.numPages} trang.`);
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: PositionedTextItem[] = content.items.flatMap((entry: any) => {
      if (!('str' in entry)) return [];
      return [{ text: entry.str, x: entry.transform[4], y: viewport.height - entry.transform[5], width: entry.width }];
    });
    const parsed = parseRosterPdfItems(items);
    return { ...parsed, periodStart: periodStartFromFilename(filename, fallbackPeriodStart), pageCount: document.numPages, textItemCount: items.filter(item => item.text.trim()).length };
  } finally {
    await task.destroy();
  }
}
