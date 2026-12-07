import {
  parseRosterPdfItems,
  periodStartFromFilename,
  type PositionedTextItem,
} from "./roster-pdf";

export async function readRosterPdfFile(file: File, fallbackPeriodStart: string) {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("PDF vượt quá 20 MB. Hãy chọn bản xuất trực tiếp từ Excel có dung lượng nhỏ hơn.");
  }

  const [pdfjs, workerUrl] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;

  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    enableXfa: false,
    useSystemFonts: true,
  });

  try {
    const document = await task.promise;
    if (document.numPages !== 1) {
      throw new Error(`Mẫu PDF lịch hiện hỗ trợ 1 trang; tệp này có ${document.numPages} trang.`);
    }

    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: PositionedTextItem[] = content.items.flatMap((entry) => {
      if (!("str" in entry)) return [];
      return [{
        text: entry.str,
        x: entry.transform[4],
        y: viewport.height - entry.transform[5],
        width: entry.width,
      }];
    });

    const parsed = parseRosterPdfItems(items);
    return {
      ...parsed,
      periodStart: periodStartFromFilename(file.name, fallbackPeriodStart),
      pageCount: document.numPages,
      textItemCount: items.filter((item) => item.text.trim()).length,
    };
  } finally {
    await task.destroy();
  }
}
