type Cell = string | number | boolean | null | undefined;

/** One CSV cell: quoted, inner quotes doubled, and text that a spreadsheet would run as a formula neutralised. */
function cell(value: Cell): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Downloads rows (first row = headers) as a CSV file that opens cleanly in Excel and Google Sheets. */
export function downloadCsv(filename: string, rows: Cell[][]) {
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
