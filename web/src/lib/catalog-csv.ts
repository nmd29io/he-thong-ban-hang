import { parseCsvRecords } from "./csv";

type ParsedRow = {
  sourceLine: number;
  error?: string;
};

export type ParsedProductCsvRow = ParsedRow & {
  name: string;
  productGroup: string;
  sku: string;
  variantName: string;
  unitPrice: number;
  description: string;
};

export type ParsedCustomerCsvRow = ParsedRow & {
  name: string;
  phone: string;
  email: string;
  shippingAddress: string;
  notes: string;
};

function getCsvTable(text: string, requiredHeaders: string[]) {
  const records = parseCsvRecords(text.replace(/^\uFEFF/, ""));
  if (records.length === 0) throw new Error("Tệp CSV không có dữ liệu.");

  const headers = records[0].cells.map((header) => header.toLocaleLowerCase("vi"));
  const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
  if (missingHeaders.length > 0) {
    throw new Error(`CSV thiếu cột bắt buộc: ${missingHeaders.join(", ")}.`);
  }
  if (new Set(headers).size !== headers.length) {
    throw new Error("CSV có tiêu đề cột bị trùng.");
  }

  const rows = records.slice(1);
  if (rows.length === 0) throw new Error("CSV chỉ có tiêu đề, chưa có dòng dữ liệu.");
  if (rows.length > 200) throw new Error("Mỗi lần chỉ nhập tối đa 200 dòng CSV.");
  return { headers, rows };
}

function getCell(headers: string[], cells: string[], name: string) {
  const index = headers.indexOf(name);
  return index < 0 ? "" : cells[index] ?? "";
}

export function parseProductsCsv(text: string): ParsedProductCsvRow[] {
  const { headers, rows } = getCsvTable(text, ["name", "sku", "unit_price"]);
  return rows.map(({ cells, line }) => {
    const name = getCell(headers, cells, "name");
    const productGroup = getCell(headers, cells, "product_group");
    const sku = getCell(headers, cells, "sku");
    const variantName = getCell(headers, cells, "variant_name");
    const priceText = getCell(headers, cells, "unit_price");
    const description = getCell(headers, cells, "description");
    const unitPrice = Number(priceText);
    let error = "";
    if (cells.length !== headers.length) error = "Số cột không khớp với tiêu đề.";
    else if (!name || name.length > 160) error = "Tên sản phẩm bắt buộc, tối đa 160 ký tự.";
    else if (!sku || sku.length > 80) error = "SKU bắt buộc, tối đa 80 ký tự.";
    else if (variantName.length > 120) error = "Tên biến thể tối đa 120 ký tự.";
    else if (description.length > 500) error = "Mô tả tối đa 500 ký tự.";
    else if (!/^\d+$/.test(priceText) || !Number.isSafeInteger(unitPrice)) {
      error = "Giá bán phải là số nguyên không âm hợp lệ.";
    }

    return {
      sourceLine: line,
      name,
      productGroup,
      sku,
      variantName,
      unitPrice,
      description,
      ...(error ? { error } : {}),
    };
  });
}

export function parseCustomersCsv(text: string): ParsedCustomerCsvRow[] {
  const { headers, rows } = getCsvTable(text, ["name"]);
  return rows.map(({ cells, line }) => {
    const name = getCell(headers, cells, "name");
    const phone = getCell(headers, cells, "phone");
    const email = getCell(headers, cells, "email");
    const shippingAddress = getCell(headers, cells, "shipping_address");
    const notes = getCell(headers, cells, "notes");
    let error = "";
    if (cells.length !== headers.length) error = "Số cột không khớp với tiêu đề.";
    else if (!name || name.length > 160) error = "Tên khách hàng bắt buộc, tối đa 160 ký tự.";
    else if (phone.length > 32) error = "Số điện thoại tối đa 32 ký tự.";
    else if (email.length > 254) error = "Email tối đa 254 ký tự.";
    else if (shippingAddress.length > 500) error = "Địa chỉ tối đa 500 ký tự.";
    else if (notes.length > 2000) error = "Ghi chú tối đa 2.000 ký tự.";

    return {
      sourceLine: line,
      name,
      phone,
      email,
      shippingAddress,
      notes,
      ...(error ? { error } : {}),
    };
  });
}
