export function activeSelection(rows: readonly { id: string }[], preferred: string) {
  return rows.some(row => row.id === preferred) ? preferred : rows[0]?.id ?? "";
}
