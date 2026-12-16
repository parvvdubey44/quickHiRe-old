import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Text of a PDF or .txt file. Hidden (white/tiny) text is extracted too, which is what we want. */
export async function fileToText(file: File): Promise<string> {
  if (!file.name.toLowerCase().endsWith(".pdf")) return file.text();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    for (const item of content.items) if ("str" in item) out += item.str + (item.hasEOL ? "\n" : " ");
    out += "\n\n";
  }
  return out.replace(/[ \t]+\n/g, "\n").trim();
}

/** Remove email addresses and phone numbers before anything leaves the browser. */
export function redactContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\+?\d[\d\s-]{8,14}\d/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m));
}
