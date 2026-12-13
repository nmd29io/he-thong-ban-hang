export function validDeliveryPhone(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 32) return false;
  const phone = value.replace(/[ .()-]/g, "");
  // Vietnamese domestic numbers or international numbers with a country code.
  return /^(?:0[1-9]\d{8,9}|\+[1-9]\d{7,14})$/.test(phone);
}
