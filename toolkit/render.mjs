/** Turns document blocks from tools.mjs into a page preview, plain text, or a PDF. */

const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
};

function tableNode({ head, rows, foot }) {
  const table = node('table');
  const headRow = node('tr');
  for (const label of head) {
    const cell = node('th', label);
    cell.scope = 'col';
    headRow.append(cell);
  }
  const thead = node('thead');
  thead.append(headRow);
  const body = node('tbody');
  for (const row of rows) {
    const line = node('tr');
    line.append(...row.map(value => node('td', value)));
    body.append(line);
  }
  table.append(thead, body);
  if (foot) {
    const line = node('tr');
    line.append(...foot.map(value => node('td', value)));
    const tfoot = node('tfoot');
    tfoot.append(line);
    table.append(tfoot);
  }
  return table;
}

export function renderPreview(container, doc) {
  const nodes = doc.blocks.map(block => {
    switch (block.type) {
      case 'heading': return node('h3', block.text);
      case 'text': return node('p', block.text, block.strong ? 'doc-strong' : '');
      case 'lines': return node('p', block.lines.join('\n'), 'doc-lines');
      case 'table': return tableNode(block);
      default: {
        const items = node('ul', null, block.type === 'checks' ? 'doc-checks' : 'doc-list');
        items.append(...block.items.map(item => node('li', item)));
        return items;
      }
    }
  });
  if (doc.kind === 'worksheet') nodes.unshift(node('h2', doc.title));
  container.replaceChildren(...nodes);
}

export function toText(doc) {
  const parts = doc.blocks.map(block => {
    switch (block.type) {
      case 'heading': return block.text.toUpperCase();
      case 'text': return block.text;
      case 'lines': return block.lines.join('\n');
      case 'table': return [...block.rows, ...(block.foot ? [block.foot] : [])]
        .map(([label, ...rest]) => `${label}: ${rest.filter(Boolean).join(', ')}`.trimEnd()).join('\n');
      case 'checks': return block.items.map(item => `[ ] ${item}`).join('\n');
      default: return block.items.map(item => `- ${item}`).join('\n');
    }
  });
  if (doc.kind === 'worksheet') parts.unshift(doc.title.toUpperCase());
  return `${parts.join('\n\n')}\n`;
}

const PAGE = { width: 612, height: 792, margin: 60 };

/** Splits text to fit a width, breaking inside a word only when the word alone is too long. */
export function wrap(text, fits) {
  const output = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (fits(line ? `${line} ${word}` : word)) {
        line = line ? `${line} ${word}` : word;
        continue;
      }
      if (line) output.push(line);
      line = '';
      for (const character of word) {
        if (line && !fits(line + character)) {
          output.push(line);
          line = '';
        }
        line += character;
      }
    }
    output.push(line);
  }
  return output;
}

/** Draws the document with a Unicode font, so names keep their accents. */
export async function toPdf(doc, { PDFLib, fontkit, fontBytes }) {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(doc.title);
  pdf.setLanguage('en-US');
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const ink = PDFLib.rgb(0.1, 0.16, 0.2);
  const rule = PDFLib.rgb(0.72, 0.77, 0.8);
  const width = PAGE.width - PAGE.margin * 2;
  const bottom = PAGE.margin;
  let page;
  let y;
  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };
  const room = height => { if (y - height < bottom) newPage(); };
  const fitted = (text, size, limit) => wrap(text, value => font.widthOfTextAtSize(value, size) <= limit);
  const write = (text, { size = 10.5, x = 0, limit = width - x, heavy = false } = {}) => {
    const leading = size * 1.45;
    for (const line of fitted(text, size, limit)) {
      room(leading);
      y -= leading;
      const at = { x: PAGE.margin + x, y: y + size * 0.35, size, font, color: ink };
      if (line) page.drawText(line, at);
      // Only one font weight is bundled. A second pass a hair to the right reads as bold.
      if (line && heavy) page.drawText(line, { ...at, x: at.x + 0.35 });
    }
  };
  const drawRow = (cells, columns, heavy) => {
    const size = 9.5;
    const leading = size * 1.4;
    const wrapped = cells.map((cell, index) => fitted(cell ?? '', size, columns[index] - 8));
    const height = Math.max(...wrapped.map(cell => cell.length)) * leading + 6;
    room(height);
    let x = PAGE.margin;
    wrapped.forEach((cell, index) => {
      cell.forEach((line, row) => {
        if (!line) return;
        const at = { x, y: y - leading * (row + 1) + 1, size, font, color: ink };
        page.drawText(line, at);
        if (heavy) page.drawText(line, { ...at, x: x + 0.35 });
      });
      x += columns[index];
    });
    y -= height;
    page.drawLine({ start: { x: PAGE.margin, y }, end: { x: PAGE.margin + width, y }, thickness: 0.6, color: rule });
  };

  newPage();
  if (doc.kind === 'worksheet') {
    write(doc.title, { size: 18, heavy: true });
    y -= 8;
  }
  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      room(70);
      y -= 6;
      write(block.text, { size: 12.5, heavy: true });
      y -= 3;
    } else if (block.type === 'text') {
      write(block.text, { heavy: block.strong });
      y -= 9;
    } else if (block.type === 'lines') {
      // Keep addresses and signature lines together.
      room(Math.min(block.lines.length * 15.3, PAGE.height - PAGE.margin * 2));
      for (const line of block.lines) write(line);
      y -= 9;
    } else if (block.type === 'table') {
      const count = block.head.length;
      const columns = block.head.map((_, index) => (count === 2 ? width * (index ? 0.6 : 0.4) : width / count));
      drawRow(block.head, columns, true);
      for (const row of block.rows) drawRow(row, columns);
      if (block.foot) drawRow(block.foot, columns, true);
      y -= 9;
    } else {
      for (const item of block.items) {
        const height = fitted(item, 10.5, width - 20).length * 15.3;
        room(Math.min(height, 200));
        if (block.type === 'checks') {
          page.drawRectangle({ x: PAGE.margin, y: y - 12, width: 9, height: 9, borderColor: ink, borderWidth: 0.8 });
        } else {
          page.drawText('\u2022', { x: PAGE.margin + 4, y: y - 11.5, size: 10.5, font, color: ink });
        }
        write(item, { x: 20 });
        y -= 3;
      }
      y -= 6;
    }
  }
  const pages = pdf.getPages();
  if (pages.length > 1) {
    pages.forEach((sheet, index) => {
      const label = `Page ${index + 1} of ${pages.length}`;
      sheet.drawText(label, { x: PAGE.width - PAGE.margin - font.widthOfTextAtSize(label, 8.5), y: 34, size: 8.5, font, color: ink });
    });
  }
  return pdf.save();
}
