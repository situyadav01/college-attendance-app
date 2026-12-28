import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";

export interface ReportLetterhead {
  collegeName: string;
  collegeCode: string;
  city: string;
  logoUrl?: string;
  title: string;
  subtitle?: string;
  meta?: Record<string, string | number | undefined | null>;
}

const FONT_CANDIDATES = [
  path.resolve(process.cwd(), "assets/fonts/NotoSansDevanagari-Regular.ttf"),
  path.resolve(process.cwd(), "server/assets/fonts/NotoSansDevanagari-Regular.ttf"),
  "C:/Windows/Fonts/Nirmala.ttf",
  "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
];

function resolveDevanagariFont(): string | null {
  for (const p of FONT_CANDIDATES) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return null;
}

function resolveLocalLogoPath(logoUrl?: string): string | null {
  if (!logoUrl || !logoUrl.startsWith("/") || logoUrl.startsWith("//")) return null;
  const clean = logoUrl.replace(/^\/+/, "");
  const candidates = [
    path.resolve(process.cwd(), "client/public", clean),
    path.resolve(process.cwd(), "../client/public", clean),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

function collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

function drawLetterhead(doc: PDFKit.PDFDocument, lh: ReportLetterhead, fontName: string): void {
  const startX = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const logoPath = resolveLocalLogoPath(lh.logoUrl);

  let textX = startX;
  if (logoPath) {
    try {
      doc.image(logoPath, startX, doc.y, { width: 42, height: 42 });
      textX = startX + 52;
    } catch {
      // ignore unreadable logo
    }
  }

  const topY = doc.y;
  doc.font(fontName).fontSize(14).fillColor("#0f172a").text(lh.collegeName, textX, topY, {
    width: contentWidth - (textX - startX),
  });
  doc.fontSize(9).fillColor("#475569").text(`${lh.collegeCode} · ${lh.city}`, textX, doc.y + 1);

  doc.y = Math.max(doc.y, topY + 46);
  doc.moveTo(startX, doc.y).lineTo(startX + contentWidth, doc.y).strokeColor("#cbd5e1").lineWidth(1).stroke();
  doc.moveDown(0.5);

  doc.fontSize(12).fillColor("#0f172a").text(lh.title, startX, doc.y);
  if (lh.subtitle) {
    doc.fontSize(9).fillColor("#475569").text(lh.subtitle, startX, doc.y + 1);
  }

  if (lh.meta) {
    const entries = Object.entries(lh.meta).filter(([, v]) => v !== undefined && v !== null && String(v) !== "");
    if (entries.length > 0) {
      doc.moveDown(0.3);
      doc.fontSize(8.5).fillColor("#334155").text(
        entries.map(([k, v]) => `${k}: ${String(v)}`).join("   |   "),
        startX,
        doc.y
      );
    }
  }
  doc.moveDown(0.6);
}

function drawSignatureBoxes(doc: PDFKit.PDFDocument, fontName: string): void {
  const startX = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  if (doc.y > doc.page.height - 110) {
    doc.addPage();
  }
  const y = Math.min(doc.page.height - 76, Math.max(doc.y + 28, doc.page.height - 110));
  const labels = ["Class Teacher", "Head of Department (HOD)", "Principal / Admin"];
  const boxW = contentWidth / 3;

  doc.font(fontName).fontSize(8.5).fillColor("#334155");
  labels.forEach((label, idx) => {
    const x = startX + idx * boxW;
    doc.moveTo(x + 12, y).lineTo(x + boxW - 12, y).strokeColor("#64748b").lineWidth(0.7).stroke();
    doc.text(label, x + 12, y + 4, { width: boxW - 24, align: "center" });
  });
}

export async function buildTableReportPdf(opts: {
  letterhead: ReportLetterhead;
  columns: string[];
  rows: Array<Array<string | number>>;
  landscape?: boolean;
  includeSignatures?: boolean;
}): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: opts.landscape ? "landscape" : "portrait",
    margin: 36,
    info: { Title: opts.letterhead.title, Author: opts.letterhead.collegeName },
  });

  const devFontPath = resolveDevanagariFont();
  let safeFont = "Helvetica";
  if (devFontPath) {
    try {
      doc.registerFont("Devanagari", devFontPath);
      safeFont = "Devanagari";
    } catch {
      safeFont = "Helvetica";
    }
  }

  drawLetterhead(doc, opts.letterhead, safeFont);

  const startX = doc.page.margins.left;
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colCount = Math.max(1, opts.columns.length);
  const colW = contentWidth / colCount;
  const rowH = 18;

  const drawHeaderRow = () => {
    const y = doc.y;
    doc.rect(startX, y, contentWidth, rowH).fill("#e2e8f0");
    doc.fillColor("#0f172a").font(safeFont).fontSize(7.5);
    opts.columns.forEach((col, i) => {
      doc.text(String(col), startX + i * colW + 3, y + 5, { width: colW - 6, ellipsis: true, lineBreak: false });
    });
    doc.y = y + rowH;
  };

  drawHeaderRow();

  if (opts.rows.length === 0) {
    doc.moveDown(0.5);
    doc.font(safeFont).fontSize(9).fillColor("#64748b").text("No records found for this report.", startX, doc.y);
  } else {
    opts.rows.forEach((row, rIdx) => {
      if (doc.y + rowH > doc.page.height - 95) {
        doc.addPage();
        drawHeaderRow();
      }
      const y = doc.y;
      if (rIdx % 2 === 1) {
        doc.rect(startX, y, contentWidth, rowH).fill("#f8fafc");
      }
      doc.fillColor("#1e293b").font(safeFont).fontSize(7.5);
      row.forEach((cell, i) => {
        doc.text(String(cell ?? ""), startX + i * colW + 3, y + 5, { width: colW - 6, ellipsis: true, lineBreak: false });
      });
      doc.moveTo(startX, y + rowH).lineTo(startX + contentWidth, y + rowH).strokeColor("#e2e8f0").lineWidth(0.4).stroke();
      doc.y = y + rowH;
    });
  }

  if (opts.includeSignatures !== false) {
    drawSignatureBoxes(doc, safeFont);
  }

  return collectPdfBuffer(doc);
}
