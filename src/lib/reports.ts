export function parseDateRange(from?: string | null, to?: string | null) {
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = new Date(from);
  if (to) range.lte = new Date(to);
  return Object.keys(range).length > 0 ? range : undefined;
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(
      headers
        .map((header) => {
          const value = row[header];
          const raw = value === null || value === undefined ? '' : String(value);
          return `"${raw.replace(/"/g, '""')}"`;
        })
        .join(',')
    );
  }
  return lines.join('\n');
}
