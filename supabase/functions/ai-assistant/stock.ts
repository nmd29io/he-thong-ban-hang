// Answer an explicit, current, single-SKU balance question directly from inventory balances.
export function requestedBalanceSku(message: string) {
  if (!/tồn|khả dụng|đang giữ/iu.test(message) ||
      /hôm qua|trước|lịch sử|ngày|tháng|dự báo|mô phỏng|so sánh|doanh thu|giá bán|vì sao|tại sao|nhập thêm|nếu/iu.test(message)) return;
  const matches = [...message.matchAll(/\bsku\s*[:#]?\s+([a-z0-9][a-z0-9._-]*)/gi)];
  if (matches.length === 1) return matches[0][1].replace(/\.+$/, "");
}

export function balanceText(sku: string, row: { on_hand: number; reserved: number }) {
  return `Theo số dư kho đang chọn, SKU ${sku} có tồn vật lý ${row.on_hand}, đang giữ ${row.reserved}, khả dụng ${row.on_hand - row.reserved}.`;
}
