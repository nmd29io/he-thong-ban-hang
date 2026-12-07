import { Download, FileUp, LoaderCircle, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FormField } from "../FormField";
import type { CatalogItem, Product } from "../../lib/types";
import { formatMoney } from "../../lib/utils";
import type { UseFormReturn } from "react-hook-form";
import { downloadCsv } from "../../lib/csv";

type CreateProductFormData = {
  productName: string;
  productDescription: string;
  productSku: string;
  variantName: string;
  productPrice: string;
  productImage: FileList | undefined;
};

type AddVariantFormData = {
  variantProductId: string;
  newVariantSku: string;
  newVariantName: string;
  newVariantPrice: string;
};

type ProductsViewProps = {
  catalog: CatalogItem[];
  products: Product[];
  loading: boolean;
  canManageProducts: boolean;
  createProductForm: UseFormReturn<CreateProductFormData>;
  addVariantForm: UseFormReturn<AddVariantFormData>;
  editingVariantId: string;
  setEditingVariantId: (id: string) => void;
  editingPrice: string;
  setEditingPrice: (v: string) => void;
  imageBusyProductId: string;
  productImportBusy: boolean;
  handleCreateProduct: (data: CreateProductFormData) => void;
  handleImportProducts: (file: File) => void;
  handleAddVariant: (data: AddVariantFormData) => void;
  handleUpdatePrice: (event: React.FormEvent<HTMLFormElement>, variantId: string) => void;
  handleUploadProductImage: (productId: string, image: File) => void;
  toggleProduct: (item: CatalogItem) => void;
};

export function ProductsView({
  catalog,
  products,
  loading,
  canManageProducts,
  createProductForm,
  addVariantForm,
  editingVariantId,
  setEditingVariantId,
  editingPrice,
  setEditingPrice,
  imageBusyProductId,
  productImportBusy,
  handleCreateProduct,
  handleImportProducts,
  handleAddVariant,
  handleUpdatePrice,
  handleUploadProductImage,
  toggleProduct,
}: ProductsViewProps) {
  const { register: registerCreate, handleSubmit: handleCreateSubmit } = createProductForm;
  const { register: registerVariant, handleSubmit: handleVariantSubmit } = addVariantForm;
  const [imagePreview, setImagePreview] = useState("");
  const importFileRef = useRef<HTMLInputElement>(null);

  function exportProducts() {
    downloadCsv(
      "san-pham.csv",
      ["name", "product_group", "sku", "variant_name", "unit_price", "description"],
      catalog.map((item) => [
        item.productName,
        item.productId,
        item.sku,
        item.variantName,
        item.unitPrice,
        item.description ?? "",
      ]),
    );
  }

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  async function submitProduct(data: CreateProductFormData) {
    await handleCreateProduct(data);
    if (!createProductForm.getValues("productImage")?.length) setImagePreview("");
  }

  return (
    <>
      {canManageProducts && <section className="panel data-panel">
        <div className="panel-heading">
          <div><h2>Thêm sản phẩm</h2><p>Tạo sản phẩm cùng SKU đầu tiên trong một giao dịch</p></div>
        </div>
        <form className="data-form form-grid" onSubmit={(e) => void handleCreateSubmit(submitProduct)(e)}>
          <FormField label="Tên sản phẩm">
            <input required maxLength={160} {...registerCreate("productName")} />
          </FormField>
          <FormField label="Mô tả">
            <input maxLength={500} {...registerCreate("productDescription")} />
          </FormField>
          <FormField label="SKU">
            <input required maxLength={80} {...registerCreate("productSku")} />
          </FormField>
          <FormField label="Tên biến thể">
            <input maxLength={120} placeholder="Để trống nếu là mặc định" {...registerCreate("variantName")} />
          </FormField>
          <FormField label="Giá bán (VND)">
            <input type="number" min="0" step="1" required {...registerCreate("productPrice")} />
          </FormField>
          <FormField label="Ảnh sản phẩm (JPEG, PNG, WebP · tối đa 5 MB)">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              {...registerCreate("productImage", {
                onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                  const image = event.target.files?.[0];
                  setImagePreview(image ? URL.createObjectURL(image) : "");
                },
              })}
            />
          </FormField>
          {imagePreview && <img className="product-image-preview" src={imagePreview} alt="Xem trước ảnh sản phẩm" />}
          <button className="button button-primary" type="submit"><Plus size={16} /> Thêm sản phẩm</button>
        </form>
      </section>}

      {canManageProducts && <section className="panel data-panel">
        <div className="panel-heading">
          <div><h2>Thêm SKU cho sản phẩm</h2><p>Một sản phẩm có thể có nhiều biến thể/SKU</p></div>
        </div>
        <form className="data-form form-grid" onSubmit={(e) => void handleVariantSubmit(handleAddVariant)(e)}>
          <FormField label="Sản phẩm">
            <select required {...registerVariant("variantProductId")}>
              <option value="">Chọn sản phẩm</option>
              {products.filter((p) => p.is_active).map((product) => (
                <option key={product.id} value={product.id}>{product.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label="SKU">
            <input required maxLength={80} {...registerVariant("newVariantSku")} />
          </FormField>
          <FormField label="Tên biến thể">
            <input maxLength={120} placeholder="Ví dụ: màu/size" {...registerVariant("newVariantName")} />
          </FormField>
          <FormField label="Giá bán (VND)">
            <input type="number" min="0" step="1" required {...registerVariant("newVariantPrice")} />
          </FormField>
          <button className="button button-primary" type="submit"><Plus size={16} /> Thêm SKU</button>
        </form>
      </section>}

      <section className="panel data-panel">
        <div className="panel-heading">
          <div>
            <h2>Danh mục sản phẩm</h2>
            <p>{canManageProducts
              ? "CSV dùng cột name, sku, unit_price; product_group giống nhau sẽ gom SKU thành biến thể. Chỉ tạo mới."
              : "Danh sách sản phẩm và SKU đang bán"}</p>
          </div>
          <div className="csv-actions">
            <span className="subtle-count">{catalog.length} SKU</span>
            <button className="button button-secondary" type="button" onClick={exportProducts}>
              <Download size={15} /> Xuất CSV
            </button>
            {canManageProducts && <>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => downloadCsv(
                  "mau-san-pham.csv",
                  ["name", "product_group", "sku", "variant_name", "unit_price", "description"],
                  [],
                )}
              >
                <Download size={15} /> Tải mẫu
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={productImportBusy}
                onClick={() => importFileRef.current?.click()}
              >
                {productImportBusy ? <LoaderCircle className="spin" size={15} /> : <FileUp size={15} />}
                {productImportBusy ? "Đang nhập..." : "Nhập CSV"}
              </button>
              <input
                ref={importFileRef}
                className="visually-hidden"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (file) handleImportProducts(file);
                }}
              />
            </>}
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Ảnh</th><th>Sản phẩm</th><th>SKU</th><th>Biến thể</th><th>Giá</th><th>Trạng thái</th>{canManageProducts && <th></th>}</tr>
            </thead>
            <tbody>
              {catalog.map((item) => (
                <tr key={item.variantId}>
                  <td>
                    {canManageProducts ? (
                      <label className="product-thumbnail-upload" title={item.imageUrl ? "Đổi ảnh sản phẩm" : "Thêm ảnh sản phẩm"}>
                        {item.imageUrl
                          ? <img src={item.imageUrl} alt={`Ảnh ${item.productName}`} />
                          : <span>+</span>}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          aria-label={`Tải ảnh cho ${item.productName}`}
                          disabled={imageBusyProductId === item.productId}
                          onChange={(event) => {
                            const image = event.target.files?.[0];
                            if (image) handleUploadProductImage(item.productId, image);
                            event.target.value = "";
                          }}
                        />
                      </label>
                    ) : item.imageUrl ? <img className="product-image-thumbnail" src={item.imageUrl} alt={`Ảnh ${item.productName}`} /> : "—"}
                  </td>
                  <td>
                    <strong>{item.productName}</strong>
                    {(item.category || item.brand) && (
                      <small className="catalog-product-meta">
                        {[item.category, item.brand].filter(Boolean).join(" · ")}
                      </small>
                    )}
                  </td>
                  <td>{item.sku}</td>
                  <td>{item.variantName}<small className="catalog-product-meta">{item.unit}</small></td>
                  <td>
                    {editingVariantId === item.variantId ? (
                      <form className="price-edit" onSubmit={(event) => void handleUpdatePrice(event, item.variantId)}>
                        <input
                          type="number" min="0" step="1" required
                          aria-label={`Giá mới cho ${item.sku}`}
                          value={editingPrice}
                          onChange={(event) => setEditingPrice(event.target.value)}
                        />
                        <button className="text-button" type="submit">Lưu</button>
                        <button className="text-button" type="button" onClick={() => setEditingVariantId("")}>Bỏ</button>
                      </form>
                    ) : formatMoney(item.unitPrice)}
                  </td>
                  <td><span className={`status ${item.isActive ? "status-paid" : "status-cancelled"}`}>{item.isActive ? "Đang bán" : "Đã ẩn"}</span></td>
                  {canManageProducts && <td className="table-actions">
                    <div className="table-action-buttons">
                      <button className="text-button" onClick={() => { setEditingVariantId(item.variantId); setEditingPrice(String(item.unitPrice)); }}>Sửa giá</button>
                      <button className="text-button" onClick={() => toggleProduct(item)}>{item.isActive ? "Ngừng bán" : "Kích hoạt"}</button>
                    </div>
                  </td>}
                </tr>
              ))}
              {!loading && catalog.length === 0 && (
                <tr><td colSpan={canManageProducts ? 7 : 6} className="table-empty">Chưa có sản phẩm.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
