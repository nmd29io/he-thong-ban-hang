import { parseCsvRecords } from "./csv";

export type ParsedInventoryCsvRow = {
  sku: string;
  quantity: string;
  sourceLine: number;
  error?: string;
};

export function parseInventoryCsv(text: string): ParsedInventoryCsvRow[] {
  const records = parseCsvRecords(text.replace(/^\uFEFF/, ""));
  if (records.length === 0) throw new Error("Tệp CSV không có dữ liệu.");

  const headers = records[0].cells.map((header) => header.toLocaleLowerCase("vi"));
  const skuColumn = headers.indexOf("sku");
  const quantityColumn = headers.indexOf("quantity");
  if (skuColumn < 0 || quantityColumn < 0 || skuColumn === quantityColumn) {
    throw new Error("CSV cần có hai cột tiêu đề: sku,quantity.");
  }

  const rows = records.slice(1).map(({ cells, line }): ParsedInventoryCsvRow => {
    if (cells.length !== headers.length) {
      return {
        sku: cells[skuColumn] ?? "",
        quantity: cells[quantityColumn] ?? "",
        sourceLine: line,
        error: "Số cột không khớp với tiêu đề.",
      };
    }
    return {
      sku: cells[skuColumn] ?? "",
      quantity: cells[quantityColumn] ?? "",
      sourceLine: line,
    };
  });
  if (rows.length === 0) throw new Error("CSV chỉ có tiêu đề, chưa có dòng SKU nào.");
  if (rows.length > 200) throw new Error("Mỗi lần chỉ nhập tối đa 200 dòng CSV.");
  return rows;
}
