import { existsSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { Block, cvBlocks, entryTail } from './cv.layout';
import { Cv } from './cv.schema';

/**
 * Carlito is a free font with the same letter widths as Calibri, so the PDF
 * looks like a CV written in Word. The homelab image installs it
 * (fonts-crosextra-carlito); anywhere else the PDF falls back to Helvetica.
 */
const FONT_DIR = process.env.CV_FONT_DIR ?? '/usr/share/fonts/truetype/crosextra';
function fonts(doc: PDFKit.PDFDocument): { regular: string; bold: string } {
  const regular = `${FONT_DIR}/Carlito-Regular.ttf`;
  const bold = `${FONT_DIR}/Carlito-Bold.ttf`;
  if (existsSync(regular) && existsSync(bold)) {
    doc.registerFont('cv-regular', regular);
    doc.registerFont('cv-bold', bold);
    return { regular: 'cv-regular', bold: 'cv-bold' };
  }
  return { regular: 'Helvetica', bold: 'Helvetica-Bold' };
}

export const CV_BLUE = '#2E5A88';

/**
 * One-column, real-text PDF built from `cvBlocks`, so its reading order is the
 * order on screen. No tables, columns, images, text boxes, headers or footers,
 * and no letter-spacing (spaced-out headings can come out as "S U M M A R Y").
 * Look: blue name and section headings with a thin line under each heading,
 * "Title, details | dates" on one line, two-level bullets indented.
 */
export function renderCvPdf(cv: Cv, opts: { keywords?: string[] } = {}): Promise<Buffer> {
  return new Promise((resolvePromise, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 48, left: 54, right: 54 },
      info: {
        Title: `${cv.name} CV`,
        Author: cv.name,
        Subject: cv.title,
        Keywords: (opts.keywords ?? []).join(', '),
      },
      lang: 'en',
      displayTitle: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolvePromise(Buffer.concat(chunks)));
    doc.on('error', reject);

    const f = fonts(doc);
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom;
    const black = '#000000';
    const body = 10;
    const bulletX = left + 6;
    const bulletIndent = 15;
    const bulletOpts = { width: width - bulletIndent, lineGap: 0.6 };

    const heading = (text: string) => {
      // Keep a heading with at least two lines of what follows it.
      if (doc.y + 50 > bottom()) doc.addPage();
      doc.moveDown(0.55);
      doc.font(f.bold).fontSize(11.5).fillColor(CV_BLUE).text(text, left, doc.y, { width });
      const y = doc.y + 0.5;
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.7).strokeColor(CV_BLUE).stroke();
      doc.y = y + 4;
    };

    const bullets = (items: string[]) => {
      doc.font(f.regular).fontSize(body).fillColor(black);
      for (const x of items) {
        const y = doc.y;
        // The bullet and its text are one line of text to a parser: "• Built ...".
        doc.text('•', bulletX, y, { lineBreak: false });
        doc.text(x, left + bulletIndent, y, bulletOpts);
        doc.y += 0.6;
      }
      doc.x = left;
    };

    const entryHeight = (b: Extract<Block, { kind: 'entry' }>) => {
      doc.font(f.regular).fontSize(body);
      return 16 + b.bullets.reduce((sum, x) => sum + doc.heightOfString(x, bulletOpts) + 1, 0);
    };

    const entry = (b: Extract<Block, { kind: 'entry' }>, first: boolean) => {
      // Start a new page rather than split a short entry across two.
      const h = entryHeight(b);
      if (doc.y + h > bottom() && h < bottom() - doc.page.margins.top) doc.addPage();
      if (!first) doc.moveDown(0.4);
      const tail = entryTail(b);
      doc.font(f.bold).fontSize(body).fillColor(black).text(b.title, left, doc.y, { width, continued: Boolean(tail) });
      if (tail) doc.font(f.regular).text(tail, { width });
      bullets(b.bullets);
    };

    let prev: Block['kind'] | undefined;
    for (const b of cvBlocks(cv)) {
      switch (b.kind) {
        case 'name':
          doc.font(f.bold).fontSize(19).fillColor(CV_BLUE).text(b.text, left, doc.y, { width });
          break;
        case 'headline':
          doc.font(f.bold).fontSize(body).fillColor(CV_BLUE).text(b.text, { width });
          break;
        case 'contact':
          doc.font(f.regular).fontSize(body);
          b.parts.forEach((p, i) => {
            const last = i === b.parts.length - 1;
            doc.fillColor(p.link ? CV_BLUE : black).text(p.text, { link: p.link ?? null, underline: false, continued: !last });
            if (!last) doc.fillColor(black).text(' | ', { link: null, continued: true });
          });
          doc.x = left;
          break;
        case 'heading':
          heading(b.text);
          break;
        case 'paragraph':
          doc.font(f.regular).fontSize(body).fillColor(black).text(b.text, left, doc.y, { width, lineGap: 0.8 });
          break;
        case 'labelled':
          doc.font(f.bold).fontSize(body).fillColor(black).text(`${b.label}: `, left, doc.y, { continued: true });
          doc.font(f.regular).text(b.text, { width, lineGap: 0.6 });
          break;
        case 'entry':
          entry(b, prev !== 'entry');
          break;
        case 'list':
          bullets(b.items);
          break;
      }
      prev = b.kind;
    }

    doc.end();
  });
}
