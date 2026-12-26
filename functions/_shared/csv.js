/** Turns rows of cells into a CSV download. */
function csvCell(value) {
  let text = String(value ?? '');
  // Keep spreadsheet programs from running a value as a formula.
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvResponse(rows, filename) {
  return new Response(`${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
