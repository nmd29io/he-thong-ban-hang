export type CsvRecord = {
  cells: string[];
  line: number;
};

export function parseCsvRecords(text: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let quoteClosed = false;
  let line = 1;
  let recordLine = 1;

  const pushCell = () => {
    cells.push(cell.trim());
    cell = "";
    quoteClosed = false;
  };
  const pushRecord = () => {
    pushCell();
    if (cells.some((value) => value !== "")) records.push({ cells, line: recordLine });
    cells = [];
    recordLine = line + 1;
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
          quoteClosed = true;
        }
      } else {
        cell += character;
        if (character === "\n") line += 1;
      }
      continue;
    }

    if (character === "\r" || character === "\n") {
      pushRecord();
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      line += 1;
      recordLine = line;
      continue;
    }
    if (character === ",") {
      pushCell();
      continue;
    }
    if (character === '"') {
      if (cell.trim() !== "" || quoteClosed) {
        throw new Error(`Dấu ngoặc kép không hợp lệ ở dòng ${line}.`);
      }
      cell = "";
      quoted = true;
      continue;
    }
    if (quoteClosed && character.trim() !== "") {
      throw new Error(`Có dữ liệu sau dấu ngoặc kép ở dòng ${line}.`);
    }
    if (!quoteClosed) cell += character;
  }

  if (quoted) throw new Error(`Thiếu dấu ngoặc kép đóng ở dòng ${recordLine}.`);
  if (cells.length > 0 || cell !== "" || quoteClosed) pushRecord();
  return records;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const escapeCell = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const content = `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
