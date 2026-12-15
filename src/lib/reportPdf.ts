import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';

export type PdfMetric = { label: string; value: string; tone?: 'purple' | 'green' | 'red' | 'slate' };

export interface ReportPdfOptions {
  title: string;
  subtitle?: string;
  periodLabel: string;
  generatedAt: string;
  columns: string[];
  rows: Record<string, unknown>[];
  metrics?: PdfMetric[];
  orientation?: 'p' | 'l';
}

const PURPLE: [number, number, number] = [124, 58, 237];
const SLATE: [number, number, number] = [71, 85, 105];
const SLATE_LIGHT: [number, number, number] = [148, 163, 184];
const BORDER: [number, number, number] = [226, 232, 240];

const TONE_BG: Record<string, [number, number, number]> = {
  purple: [245, 243, 255],
  green: [236, 253, 245],
  red: [254, 242, 242],
  slate: [248, 250, 252],
};
const TONE_VALUE: Record<string, [number, number, number]> = {
  purple: [109, 40, 217],
  green: [5, 150, 105],
  red: [220, 38, 38],
  slate: [15, 23, 42],
};
const TONE_BORDER: Record<string, [number, number, number]> = {
  purple: [221, 214, 254],
  green: [167, 243, 208],
  red: [254, 202, 202],
  slate: [226, 232, 240],
};

let logoDataUrlPromise: Promise<string | null> | null = null;

function loadLogoDataUrl(): Promise<string | null> {
  if (logoDataUrlPromise) return logoDataUrlPromise;
  logoDataUrlPromise = new Promise((resolve) => {
    if (typeof window === 'undefined') { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(null); return; }
        ctx.clearRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/branding/zuno-icon-512.png';
  });
  return logoDataUrlPromise;
}

function formatPage(n: number): string {
  return String(n).padStart(2, '0');
}

function drawHeader(doc: jsPDF, opts: ReportPdfOptions, logo: string | null, margin: number, pageWidth: number) {
  doc.setFillColor(...PURPLE);
  doc.rect(0, 0, pageWidth, 4, 'F');

  const top = 14;
  if (logo) {
    try { doc.addImage(logo, 'PNG', margin, top - 2, 14, 14); } catch { /* ignore */ }
  }

  const textX = logo ? margin + 18 : margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...PURPLE);
  doc.text('ZUNO DESEMPENHO', textX, top + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(30, 41, 59);
  doc.text(opts.title, textX, top + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...SLATE);
  const meta = `Período: ${opts.periodLabel}   |   Gerado em: ${opts.generatedAt}   |   Registros: ${opts.rows.length}`;
  doc.text(meta, textX, top + 16);

  let y = top + 20;
  if (opts.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_LIGHT);
    const sub = doc.splitTextToSize(opts.subtitle, pageWidth - textX - margin);
    doc.text(sub, textX, top + 21);
    y = top + 20 + sub.length * 3.8;
  }

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  return y + 6;
}

function drawMetrics(doc: jsPDF, metrics: PdfMetric[], margin: number, y: number, usableWidth: number) {
  if (!metrics.length) return y;
  const cols = Math.min(metrics.length, 4);
  const gap = 4;
  const cardW = (usableWidth - gap * (cols - 1)) / cols;
  const cardH = 18;
  const rows = Math.ceil(metrics.length / cols);

  for (let i = 0; i < metrics.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = margin + col * (cardW + gap);
    const yy = y + row * (cardH + gap);
    const m = metrics[i];
    const tone = m.tone || 'slate';
    doc.setFillColor(...(TONE_BG[tone] || TONE_BG.slate));
    doc.setDrawColor(...(TONE_BORDER[tone] || TONE_BORDER.slate));
    doc.setLineWidth(0.3);
    doc.roundedRect(x, yy, cardW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    doc.text(m.label.toUpperCase(), x + 3, yy + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...(TONE_VALUE[tone] || TONE_VALUE.slate));
    const value = String(m.value);
    const maxW = cardW - 6;
    const fitted = doc.splitTextToSize(value, maxW)[0] || value;
    doc.text(fitted, x + 3, yy + 13);
  }
  return y + rows * (cardH + gap) + 2;
}

function getColumnStyles(columns: string[]) {
  const styles: Record<number, { halign?: 'left' | 'right' | 'center'; cellWidth?: number | 'auto' | 'wrap' }> = {};
  columns.forEach((col, idx) => {
    const lower = col.toLowerCase();
    const numeric = ['pontos', 'créditos', 'creditos', 'descontos', 'saldo', 'ocorrências', 'ocorrencias', 'qtd', 'quantidade', 'total'].some((k) => lower.includes(k));
    const daté = ['data', 'criado', 'registrada', 'período', 'período'].some((k) => lower.includes(k));
    const code = ['código', 'código', 'cod'].some((k) => lower.includes(k));
    const long = ['descrição', 'descrição', 'atividades', 'serviço', 'serviço', 'equipes envolvidas', 'cliente/categoria', 'justificativa'].some((k) => lower.includes(k));
    if (numeric) styles[idx] = { halign: 'right' };
    else if (daté || code) styles[idx] = { halign: 'center' };
    if (long) styles[idx] = { ...(styles[idx] || {}), cellWidth: 'wrap' as const };
  });
  return styles;
}

export async function exportBrandedReportPdf(opts: ReportPdfOptions): Promise<void> {
  const logo = await loadLogoDataUrl();
  const orientation = opts.orientation || (opts.columns.length > 6 ? 'l' : 'p');
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const usableWidth = pageWidth - margin * 2;

  let y = drawHeader(doc, opts, logo, margin, pageWidth);
  y = drawMetrics(doc, opts.metrics || [], margin, y, usableWidth);

  const head: RowInput[] = [opts.columns];
  const body: RowInput[] = opts.rows.map((r) => opts.columns.map((c) => {
    const v = (r as Record<string, unknown>)[c];
    if (v === null || v === undefined) return '';
    return String(v);
  }));

  autoTable(doc, {
    startY: y,
    head,
    body,
    margin: { left: margin, right: margin, top: 18, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: BORDER,
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: PURPLE,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.2,
      halign: 'left',
      cellPadding: 3,
    },
    alternateRowStyles: { fillColor: [250, 248, 255] },
    columnStyles: getColumnStyles(opts.columns),
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        doc.setFillColor(...PURPLE);
        doc.rect(0, 0, pageWidth, 3, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...PURPLE);
        doc.text('ZUNO DESEMPENHO', margin, 10);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...SLATE_LIGHT);
        doc.text(opts.title, margin + 36, 10);
      }

      const footerY = pageHeight - 8;
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.3);
      doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...SLATE_LIGHT);
      doc.text('Zuno Desempenho', margin, footerY);
      doc.text(`Gerado em ${opts.generatedAt}`, pageWidth / 2, footerY, { align: 'center' });
      const pageLabel = `Página ${formatPage(data.pageNumber)} de ${formatPage(doc.getNumberOfPages())}`;
      doc.text(pageLabel, pageWidth - margin, footerY, { align: 'right' });
    },
  });

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    const footerY = pageHeight - 8;
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth - margin - 35, footerY - 3.5, 35, 5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_LIGHT);
    doc.text(`Página ${formatPage(i)} de ${formatPage(total)}`, pageWidth - margin, footerY, { align: 'right' });
  }

  const safeName = opts.title
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`${safeName || 'relatório'}.pdf`);
}
