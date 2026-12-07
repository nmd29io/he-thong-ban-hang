import { supabase } from "../lib/supabase";
import type { Notice } from "../lib/types";
import { errorText } from "../lib/utils";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { parseCustomersCsv } from "../lib/catalog-csv";

type CustomerFormData = {
  customerName: string;
  customerPhone: string;
};

export function useCustomer(
  selectedStoreId: string,
  onSuccess: () => void,
  setNotice: (notice: Notice | null) => void,
  setError: (error: string) => void,
) {
  const [customerImportBusy, setCustomerImportBusy] = useState(false);
  const form = useForm<CustomerFormData>({
    defaultValues: { customerName: "", customerPhone: "" },
  });

  async function handleCreateCustomer(data: CustomerFormData) {
    if (!selectedStoreId) return;
    setError("");
    setNotice(null);
    try {
      const { error: customerError } = await supabase.from("customers").insert({
        store_id: selectedStoreId,
        name: data.customerName.trim(),
        phone: data.customerPhone.trim() || null,
      });
      if (customerError) throw customerError;
      form.reset();
      setNotice({ kind: "success", text: "Đã thêm khách hàng." });
      onSuccess();
    } catch (customerError) {
      setError(errorText(customerError, "Không thêm được khách hàng."));
    }
  }

  async function importCustomersFromCsv(file: File) {
    if (!selectedStoreId) return;
    setError("");
    setNotice(null);
    setCustomerImportBusy(true);
    try {
      const rows = parseCustomersCsv(await file.text());
      let imported = 0;
      const failures: string[] = [];

      for (const row of rows) {
        if (row.error) {
          failures.push(`dòng ${row.sourceLine}: ${row.error}`);
          continue;
        }
        try {
          const { error: importError } = await supabase.from("customers").insert({
            store_id: selectedStoreId,
            name: row.name,
            phone: row.phone || null,
            email: row.email || null,
            shipping_address: row.shippingAddress || null,
            notes: row.notes || null,
          });
          if (importError) throw importError;
          imported += 1;
        } catch (importError) {
          failures.push(`dòng ${row.sourceLine}: ${errorText(importError, "Không tạo được khách hàng.")}`);
        }
      }

      if (imported > 0) onSuccess();
      if (failures.length > 0) {
        const shownFailures = failures.slice(0, 5).join(" ");
        const remainder = failures.length > 5 ? ` Còn ${failures.length - 5} dòng lỗi khác.` : "";
        setError(`Đã tạo ${imported}/${rows.length} khách hàng. ${shownFailures}${remainder}`);
      } else {
        setNotice({ kind: "success", text: `Đã nhập ${imported} khách hàng từ CSV.` });
      }
    } catch (importError) {
      setError(errorText(importError, "Không đọc được tệp CSV khách hàng."));
    } finally {
      setCustomerImportBusy(false);
    }
  }

  return { form, handleCreateCustomer, customerImportBusy, importCustomersFromCsv };
}

