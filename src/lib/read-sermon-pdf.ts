export async function readSermonPdf(file: File) {
  if (file.size > 10 * 1024 * 1024 || await file.slice(0, 5).text() !== "%PDF-") throw new Error("pdfFile");
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWorkerFetch: false, verbosity: 0 });
  try {
    const document = await task.promise;
    if (document.numPages > 60) throw new Error("pdfFile");
    const pages: string[] = [];
    let length = 0;
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      const { items } = await page.getTextContent();
      const text = items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "").join("").trim();
      length += text.length;
      if (length > 60000 || !/[가-힣a-zA-Z]/.test(text)) throw new Error("pdfText");
      pages.push(text);
      page.cleanup();
    }
    return pages.join("\n\n");
  } finally {
    await task.destroy();
  }
}
