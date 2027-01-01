import { BorderStyle, Document, ExternalHyperlink, LevelFormat, Packer, Paragraph, TextRun } from 'docx';
import { cvBlocks, entryTail } from './cv.layout';
import { Cv } from './cv.schema';

const FONT = 'Calibri';
/** docx sizes are half-points. */
const pt = (n: number) => n * 2;
const BLUE = '2E5A88';

/**
 * The same CV as a Word file. Some ATS (older Taleo, iCIMS, many company
 * portals) parse .docx more reliably than PDF. Everything is in the body:
 * no tables, text boxes, columns, headers or footers, which parsers often skip.
 * Bullets are real Word list items, and section headings use Word's Heading 1.
 */
export async function renderCvDocx(cv: Cv, opts: { keywords?: string[] } = {}): Promise<Buffer> {
  const children: Paragraph[] = [];
  const run = (text: string, o: { bold?: boolean; size?: number; color?: string } = {}) =>
    new TextRun({ text, font: FONT, bold: o.bold, size: pt(o.size ?? 10), color: o.color ?? '000000' });

  const bullet = (x: string) =>
    new Paragraph({ numbering: { reference: 'cv-bullets', level: 0 }, spacing: { after: 0 }, children: [run(x)] });

  let prevEntry = false;
  for (const b of cvBlocks(cv)) {
    switch (b.kind) {
      case 'name':
        children.push(new Paragraph({ spacing: { after: 0 }, children: [run(b.text, { bold: true, size: 19, color: BLUE })] }));
        break;
      case 'headline':
        children.push(new Paragraph({ spacing: { after: 0 }, children: [run(b.text, { bold: true, color: BLUE })] }));
        break;
      case 'contact':
        children.push(
          new Paragraph({
            spacing: { after: 0 },
            children: b.parts.flatMap((p, i) => {
              const text = run(p.text, { color: p.link ? BLUE : '000000' });
              const part = p.link ? new ExternalHyperlink({ link: p.link, children: [text] }) : text;
              return i ? [run(' | '), part] : [part];
            }),
          }),
        );
        break;
      case 'heading':
        children.push(
          new Paragraph({
            style: 'Heading1',
            spacing: { before: 180, after: 60 },
            keepNext: true,
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: BLUE, space: 1 } },
            children: [run(b.text, { bold: true, size: 11.5, color: BLUE })],
          }),
        );
        break;
      case 'paragraph':
        children.push(new Paragraph({ spacing: { after: 0 }, children: [run(b.text)] }));
        break;
      case 'labelled':
        children.push(new Paragraph({ spacing: { after: 0 }, children: [run(`${b.label}: `, { bold: true }), run(b.text)] }));
        break;
      case 'entry': {
        const tail = entryTail(b);
        children.push(
          new Paragraph({
            spacing: { before: prevEntry ? 100 : 0, after: 0 },
            keepNext: b.bullets.length > 0,
            children: [run(b.title, { bold: true }), ...(tail ? [run(tail)] : [])],
          }),
        );
        children.push(...b.bullets.map(bullet));
        break;
      }
      case 'list':
        children.push(...b.items.map(bullet));
        break;
    }
    prevEntry = b.kind === 'entry';
  }

  const doc = new Document({
    creator: cv.name,
    title: `${cv.name} CV`,
    subject: cv.title,
    keywords: (opts.keywords ?? []).join(', '),
    styles: {
      default: { document: { run: { font: FONT, size: pt(10) } } },
      paragraphStyles: [{ id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', run: { font: FONT, bold: true, color: BLUE } }],
    },
    numbering: {
      config: [
        {
          reference: 'cv-bullets',
          levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', style: { paragraph: { indent: { left: 300, hanging: 180 } } } }],
        },
      ],
    },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1080, bottom: 960, left: 1080, right: 1080 } } }, children }],
  });
  return Packer.toBuffer(doc);
}
