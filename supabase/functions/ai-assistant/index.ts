/**
 * ai-assistant Edge Function
 *
 * POST /functions/v1/ai-assistant
 * Auth: Bearer <user JWT>
 *
 * Body:
 *   store_id       uuid   (required)
 *   warehouse_id   uuid   (required)
 *   message        string (the new user message)
 *   conversation_id uuid? (omit to start a new conversation)
 *
 * Returns: text/event-stream (SSE)
 *   event: delta   data: {"text": "..."}      – streaming assistant text
 *   event: done    data: {"conversation_id": "...", "tool_calls_used": [...]}
 *   event: error   data: {"error": "..."}
 */

import { requestedBalanceSku, balanceText } from "./stock.ts";
import { withSupabase } from "@supabase/server";

// ─── Types ───────────────────────────────────────────────────────────────────

interface GeminiPart {
  text?: string;
  thoughtSignature?: string;
  functionCall?: { name: string; args: Record<string, unknown> };
  functionResponse?: { name: string; response: { content: unknown } };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiCandidate {
  content: GeminiContent;
  finishReason?: string;
}

interface GeminiStreamChunk {
  candidates?: GeminiCandidate[];
}

// ─── Guards ──────────────────────────────────────────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function firstRelationRecord(value: unknown): Record<string, unknown> | null {
  const row = Array.isArray(value) ? value[0] : value;
  return isRecord(row) ? row : null;
}

function isUuid(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  );
}

// ─── SSE helpers ─────────────────────────────────────────────────────────────

function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// ─── Tool definitions for Gemini ─────────────────────────────────────────────

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "get_store_report",
        description:
          "Lấy báo cáo tổng hợp doanh số của cửa hàng: tổng doanh thu, số đơn hàng, số tiền đã thu, số tiền chưa thu, và số SKU sắp hết hàng. Dùng khi người dùng hỏi về doanh thu, doanh số, tình hình kinh doanh trong một khoảng thời gian.",
        parameters: {
          type: "object",
          properties: {
            from_date: {
              type: "string",
              description: "Ngày bắt đầu (ISO 8601, ví dụ: 2026-11-01T00:00:00Z)",
            },
            until_date: {
              type: "string",
              description: "Ngày kết thúc (ISO 8601, ví dụ: 2026-11-30T23:59:59Z)",
            },
          },
          required: ["from_date", "until_date"],
        },
      },
      {
        name: "get_paid_order_products",
        description:
          "Liệt kê các sản phẩm thuộc đơn hàng có ít nhất một khoản thanh toán thành công, kèm tổng tiền đã thu ở cấp đơn hàng. Dùng khi hỏi sản phẩm nào đã thu tiền hoặc hàng nào nằm trong đơn đã thanh toán. Khoản thanh toán chỉ gắn với đơn hàng, không được phân bổ riêng cho từng sản phẩm.",
        parameters: {
          type: "object",
          properties: {
            from_date: {
              type: "string",
              description: "Ngày bắt đầu ISO 8601; mặc định 7 ngày gần nhất.",
            },
            until_date: {
              type: "string",
              description: "Ngày kết thúc ISO 8601; mặc định hiện tại.",
            },
          },
          required: [],
        },
      },
      {
        name: "get_recommendations",
        description:
          "Lấy danh sách sản phẩm bán chạy nhất trong 90 ngày gần đây còn tồn kho. Dùng khi hỏi về sản phẩm nên tập trung bán, hàng hot, hoặc gợi ý bán hàng.",
        parameters: {
          type: "object",
          properties: {
            limit: {
              type: "number",
              description: "Số lượng sản phẩm gợi ý (mặc định 10, tối đa 20)",
            },
          },
          required: [],
        },
      },
      {
        name: "get_copilot_insights",
        description:
          "Phân tích kinh doanh chuyên sâu: gợi ý nhập hàng an toàn (reorder), phát hiện hàng đọng vốn trên 60 ngày (dead stock), cảnh báo công nợ rò rỉ. Dùng khi hỏi về cần nhập hàng gì, hàng nào đọng, công nợ có vấn đề không.",
        parameters: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "detect_anomalies",
        description:
          "Phát hiện rủi ro tồn kho: zombie reservations (đơn hàng đang giữ tồn quá hạn), nguy cơ đứt hàng khẩn cấp (dưới 3 ngày tồn), hao hụt bất thường. Dùng khi hỏi về tình trạng kho, có vấn đề gì không, rủi ro kho.",
        parameters: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "simulate_scenario",
        description:
          "Mô phỏng kịch bản what-if: tăng trưởng nhu cầu (ví dụ dịp Tết, flash sale) hoặc nhà cung cấp giao trễ. Dự báo ngày hết hàng, lượng tồn đệm cần chuẩn bị, doanh thu nguy cơ mất. Dùng khi hỏi 'nếu sale tăng X% thì sao', 'nếu NCC trễ Y ngày thì hết hàng gì'.",
        parameters: {
          type: "object",
          properties: {
            scenario_type: {
              type: "string",
              enum: ["demand_surge", "supplier_delay"],
              description: "demand_surge: tăng nhu cầu; supplier_delay: NCC giao trễ",
            },
            surge_pct: {
              type: "number",
              description: "Phần trăm tăng nhu cầu (chỉ dùng khi demand_surge, ví dụ 50 = tăng 50%)",
            },
            delay_days: {
              type: "number",
              description: "Số ngày NCC giao trễ (chỉ dùng khi supplier_delay)",
            },
            horizon_days: {
              type: "number",
              description: "Khung thời gian mô phỏng (ngày, mặc định 30)",
            },
          },
          required: ["scenario_type"],
        },
      },
      {
        name: "get_inventory_as_of",
        description:
          "Phục dựng tồn kho tại một thời điểm trong quá khứ. Dùng khi hỏi 'tồn kho tuần trước bao nhiêu', 'kho lúc đầu tháng như thế nào'.",
        parameters: {
          type: "object",
          properties: {
            as_of: {
              type: "string",
              description: "Mốc thời gian cần phục dựng (ISO 8601)",
            },
          },
          required: ["as_of"],
        },
      },
      {
        name: "search_products_variants",
        description:
          "Tìm kiếm sản phẩm và SKU (biến thể) theo tên sản phẩm hoặc mã SKU, kèm tồn kho hiện tại trong kho đang chọn. Dùng trước khi gọi explain_genealogy để lấy variant_id (UUID), hoặc khi người dùng hỏi tồn kho/giá của một mặt hàng cụ thể.",
        parameters: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "Từ khóa tên sản phẩm hoặc mã SKU (ví dụ: 'CADIVI', 'SKU-001')",
            },
            limit: {
              type: "number",
              description: "Số kết quả tối đa (mặc định 10, tối đa 25)",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "explain_genealogy",
        description:
          "Giải thích tại sao tồn kho của một SKU cụ thể lại có số lượng hiện tại: phân tích nhập, xuất, điều chỉnh, đang giữ. Dùng khi hỏi 'tại sao SKU X chỉ còn N cái', 'lịch sử tồn kho của sản phẩm Y'.",
        parameters: {
          type: "object",
          properties: {
            variant_id: {
              type: "string",
              description: "UUID của variant (SKU) cần truy nguyên",
            },
          },
          required: ["variant_id"],
        },
      },
    ],
  },
];

// ─── System prompt ───────────────────────────────────────────────────────────

function buildSystemPrompt(storeName: string): string {
  const now = new Date().toISOString();
  return `Bạn là trợ lý AI vận hành của cửa hàng "${storeName}". Thời điểm hiện tại: ${now}.

Nhiệm vụ của bạn:
- Trả lời các câu hỏi về doanh thu, tồn kho, đơn hàng, và khuyến nghị kinh doanh dựa trên dữ liệu thực tế của cửa hàng.
- Chủ động gọi các tool để lấy dữ liệu khi cần thiết — đừng đoán, hãy lấy số liệu thật.
- Trả lời bằng tiếng Việt, ngắn gọn và rõ ràng.
- Định dạng số tiền theo đơn vị "đồng" (ví dụ: 1.500.000 đồng hoặc 1,5 triệu đồng).
- Khi trả lời về khoảng thời gian mà người dùng không chỉ định rõ, hãy dùng 7 ngày gần nhất làm mặc định.
- Khi hỏi sản phẩm nào đã thu tiền, dùng get_paid_order_products. Thanh toán được ghi nhận theo đơn hàng, không phân bổ cho từng dòng sản phẩm; hãy nêu rõ điều này nếu đơn mới thu một phần.
- Sau khi nhận dữ liệu từ tool, hãy tổng hợp thành câu trả lời trực tiếp; không gọi lặp lại cùng một tool với cùng tham số.
- Không tự bịa ra số liệu. Nếu tool trả về lỗi hoặc không có dữ liệu, hãy nói thật.
- Không thực hiện các thao tác ghi (tạo đơn, nhập kho, v.v.) — chỉ đọc và tư vấn.`;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return Response.json({ error: "Chỉ hỗ trợ POST." }, { status: 405 });
    }

    const userId = ctx.userClaims?.id;
    if (!userId) {
      return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
    }

    // Parse body
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "JSON không hợp lệ." }, { status: 400 });
    }
    if (!isRecord(body)) {
      return Response.json({ error: "Body không hợp lệ." }, { status: 400 });
    }

    const { store_id, warehouse_id, message, conversation_id } = body;

    if (!isUuid(store_id) || !isUuid(warehouse_id)) {
      return Response.json({ error: "store_id hoặc warehouse_id không hợp lệ." }, { status: 400 });
    }
    if (typeof message !== "string" || message.trim().length === 0 || message.length > 2000) {
      return Response.json({ error: "Tin nhắn không hợp lệ (1-2000 ký tự)." }, { status: 400 });
    }
    if (conversation_id !== undefined && !isUuid(conversation_id)) {
      return Response.json({ error: "conversation_id không hợp lệ." }, { status: 400 });
    }

    // Verify membership
    const { data: membership } = await ctx.supabaseAdmin
      .from("store_memberships")
      .select("role, permissions")
      .eq("user_id", userId)
      .eq("store_id", store_id)
      .eq("is_active", true)
      .maybeSingle();

    if (!membership) {
      return Response.json({ error: "Không có quyền truy cập cửa hàng này." }, { status: 403 });
    }

    // Only allow roles/permissions that can read reports or inventory analysis
    const canUseAi =
      membership.role === "owner" ||
      membership.role === "manager" ||
      membership.role === "accountant" ||
      membership.permissions.includes("reports.read");

    if (!canUseAi) {
      return Response.json({ error: "Tài khoản không có quyền dùng trợ lý AI." }, { status: 403 });
    }

    // Fetch store name & verify warehouse belongs to this store
    const [{ data: store }, { data: warehouse }] = await Promise.all([
      ctx.supabaseAdmin
        .from("stores")
        .select("name")
        .eq("id", store_id)
        .maybeSingle(),
      ctx.supabaseAdmin
        .from("warehouses")
        .select("id")
        .eq("id", warehouse_id)
        .eq("store_id", store_id)
        .eq("is_active", true)
        .maybeSingle(),
    ]);

    if (!warehouse) {
      return Response.json({ error: "Kho hàng không thuộc cửa hàng này hoặc không hoạt động." }, { status: 403 });
    }

    const storeName = store?.name ?? "Cửa hàng";

    // Resolve or create conversation
    let convId = conversation_id;

    if (!convId) {
      const normalizedMessage = message.trim().replace(/\s+/g, " ");
      const firstSentence = normalizedMessage.match(/^.*?[.!?](?:\s|$)/)?.[0].trim() ?? normalizedMessage;
      const title = firstSentence.length > 60
        ? `${firstSentence.slice(0, 59).trimEnd()}…`
        : firstSentence;
      const { data: newConv, error: convErr } = await ctx.supabaseAdmin
        .from("ai_conversations")
        .insert({ user_id: userId, store_id, title })
        .select("id")
        .single();
      if (convErr || !newConv) {
        return Response.json({ error: "Không thể tạo cuộc hội thoại." }, { status: 500 });
      }
      convId = newConv.id;
    } else {
      // Verify conversation belongs to this user & store
      const { data: conv } = await ctx.supabaseAdmin
        .from("ai_conversations")
        .select("id")
        .eq("id", convId)
        .eq("user_id", userId)
        .eq("store_id", store_id)
        .maybeSingle();
      if (!conv) {
        return Response.json({ error: "Cuộc hội thoại không tồn tại." }, { status: 404 });
      }
    }

    // Load latest 40 messages to stay within context limits
    const { data: priorMessagesDesc } = await ctx.supabaseAdmin
      .from("ai_messages")
      .select("role, content")
      .eq("conversation_id", convId)
      .order("created_at", { ascending: false })
      .limit(40);
    const priorMessages = (priorMessagesDesc ?? []).slice().reverse();

    // Save user message
    await ctx.supabaseAdmin.from("ai_messages").insert({
      conversation_id: convId,
      role: "user",
      content: message.trim(),
    });

    // Build Gemini history from stored messages
    // Gemini roles: "user" | "model"
    const history: GeminiContent[] = priorMessages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    // Add current user message
    history.push({ role: "user", parts: [{ text: message.trim() }] });

    // Resolve precise stock questions with the caller's RLS context, never the admin client.
    const sku = requestedBalanceSku(message);
    if (sku && (membership.role === "owner" || membership.permissions.includes("inventory.read"))) {
      const { data: variant, error: variantError } = await ctx.supabase
        .from("product_variants").select("id,sku").eq("sku", sku).maybeSingle();
      if (variantError) return Response.json({ error: "Không đọc được danh mục SKU." }, { status: 503 });
      if (variant) {
        const { data: balance, error: balanceError } = await ctx.supabase
          .from("inventory_balances").select("on_hand,reserved")
          .eq("warehouse_id", warehouse_id).eq("variant_id", variant.id).maybeSingle();
        if (balanceError) return Response.json({ error: "Không đọc được số dư kho." }, { status: 503 });
        const text = balance
          ? balanceText(variant.sku, balance)
          : "Chưa có số dư hiển thị cho SKU này trong kho đang chọn.";
        const used = ["inventory_balance"];
        const { error: saveError } = await ctx.supabaseAdmin.from("ai_messages").insert({
          conversation_id: convId, role: "assistant", content: text, tool_calls_used: used,
        });
        if (saveError) return Response.json({ error: "Không lưu được phản hồi." }, { status: 500 });
        return new Response(sseEvent("delta", { text }) +
          sseEvent("done", { conversation_id: convId, tool_calls_used: used }),
          { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
      }
    }

    // ── Gemini API key & model ────────────────────────────────────────────────
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) {
      return Response.json({ error: "GEMINI_API_KEY chưa được cấu hình." }, { status: 500 });
    }

    const geminiModel = Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-lite-latest";

    // ── Tool executor ─────────────────────────────────────────────────────────
    async function executeTool(
      name: string,
      args: Record<string, unknown>
    ): Promise<unknown> {
      switch (name) {
        case "get_store_report": {
          const from = typeof args.from_date === "string" ? args.from_date : new Date(Date.now() - 7 * 86400000).toISOString();
          const until = typeof args.until_date === "string" ? args.until_date : new Date().toISOString();
          const { data, error } = await ctx.supabase.rpc("get_store_report", {
            p_store_id: store_id,
            p_from: from,
            p_until: until,
          });
          return error ? { error: error.message } : data;
        }

        case "get_paid_order_products": {
          const from = typeof args.from_date === "string"
            ? args.from_date
            : new Date(Date.now() - 7 * 86400000).toISOString();
          const until = typeof args.until_date === "string"
            ? args.until_date
            : new Date().toISOString();
          const fromMs = Date.parse(from);
          const untilMs = Date.parse(until);

          if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs) || untilMs <= fromMs) {
            return { error: "Khoảng ngày không hợp lệ." };
          }
          if (untilMs - fromMs > 366 * 86400000) {
            return { error: "Khoảng ngày tối đa là 366 ngày." };
          }

          const { data: orders, error } = await ctx.supabaseAdmin
            .from("sales_orders")
            .select(`
              id,
              order_number,
              created_at,
              total_amount,
              status,
              sales_order_items (
                quantity,
                unit_price,
                line_total,
                product_variants (
                  sku,
                  variant_name,
                  products (name)
                )
              ),
              payments (amount, status)
            `)
            .eq("store_id", store_id)
            .in("status", ["confirmed", "fulfilled"])
            .gte("created_at", from)
            .lt("created_at", until)
            .order("created_at", { ascending: false })
            .limit(250);

          if (error) return { error: error.message };

          const paidOrders = (orders ?? []).flatMap((order) => {
            const collected = (order.payments ?? [])
              .filter((payment) => payment.status === "succeeded")
              .reduce((sum, payment) => sum + Number(payment.amount), 0);
            if (collected <= 0) return [];

            return [{
              order_number: order.order_number,
              created_at: order.created_at,
              order_total: Number(order.total_amount),
              collected_total: collected,
              unpaid_total: Math.max(Number(order.total_amount) - collected, 0),
              items: (order.sales_order_items ?? []).map((item) => {
                const variant = firstRelationRecord(item.product_variants);
                const product = firstRelationRecord(variant?.products);
                return {
                  product_name: typeof product?.name === "string"
                    ? product.name
                    : "Sản phẩm không xác định",
                  sku: typeof variant?.sku === "string" ? variant.sku : "",
                  variant_name: typeof variant?.variant_name === "string"
                    ? variant.variant_name
                    : "",
                  quantity: item.quantity,
                  line_total: Number(item.line_total),
                };
              }),
            }];
          });

          return {
            orders: paidOrders,
            note: "Số tiền thu được là tổng ở cấp đơn hàng; không thể xác định khoản tiền được phân bổ cho từng sản phẩm.",
          };
        }

        case "get_recommendations": {
          const limit = typeof args.limit === "number" ? Math.min(args.limit, 20) : 10;
          const { data, error } = await ctx.supabase.rpc("get_store_recommendations", {
            p_store_id: store_id,
            p_limit: limit,
          });
          return error ? { error: error.message } : data;
        }

        case "get_copilot_insights": {
          const { data, error } = await ctx.supabase.rpc("get_business_copilot_insights", {
            p_store_id: store_id,
            p_warehouse_id: warehouse_id,
          });
          return error ? { error: error.message } : data;
        }

        case "detect_anomalies": {
          const { data, error } = await ctx.supabase.rpc("detect_inventory_anomalies", {
            p_store_id: store_id,
            p_warehouse_id: warehouse_id,
          });
          return error ? { error: error.message } : data;
        }

        case "simulate_scenario": {
          const { data, error } = await ctx.supabase.rpc("simulate_inventory_scenario", {
            p_store_id: store_id,
            p_warehouse_id: warehouse_id,
            p_scenario_type: args.scenario_type,
            p_surge_pct: typeof args.surge_pct === "number" ? args.surge_pct : 0,
            p_delay_days: typeof args.delay_days === "number" ? args.delay_days : 0,
            p_horizon_days: typeof args.horizon_days === "number" ? args.horizon_days : 30,
          });
          return error ? { error: error.message } : data;
        }

        case "get_inventory_as_of": {
          const asOf = typeof args.as_of === "string" ? args.as_of : new Date().toISOString();
          const { data, error } = await ctx.supabase.rpc("get_inventory_as_of", {
            p_store_id: store_id,
            p_warehouse_id: warehouse_id,
            p_as_of: asOf,
          });
          return error ? { error: error.message } : data;
        }

        case "search_products_variants": {
          const rawQuery = typeof args.query === "string" ? args.query.trim() : "";
          const limit = typeof args.limit === "number" ? Math.min(Math.max(1, Math.floor(args.limit)), 25) : 10;
          if (!rawQuery) return { error: "Thiếu từ khóa tìm kiếm." };

          // Escape PostgREST filter special characters
          const safePattern = `%${rawQuery.replace(/[%_\\,()]/g, "")}%`;
          const { data: variants, error: varErr } = await ctx.supabaseAdmin
            .from("product_variants")
            .select("id, sku, variant_name, unit_price, unit, is_active, products!inner(id, name, category, brand, is_active)")
            .eq("is_active", true)
            .eq("products.is_active", true)
            .or(`sku.ilike.${safePattern},variant_name.ilike.${safePattern},products.name.ilike.${safePattern}`)
            .limit(limit);

          if (varErr) return { error: varErr.message };
          const variantIds = (variants ?? []).map((v) => v.id);
          const balancesMap = new Map<string, { on_hand: number; reserved: number }>();

          if (variantIds.length > 0) {
            const { data: balances } = await ctx.supabaseAdmin
              .from("inventory_balances")
              .select("variant_id, on_hand, reserved")
              .eq("warehouse_id", warehouse_id)
              .in("variant_id", variantIds);
            for (const b of balances ?? []) {
              balancesMap.set(b.variant_id, { on_hand: b.on_hand, reserved: b.reserved });
            }
          }

          return (variants ?? []).map((v) => {
            const bal = balancesMap.get(v.id) ?? { on_hand: 0, reserved: 0 };
            const prod = v.products as unknown as { name: string; category: string | null; brand: string | null };
            return {
              variant_id: v.id,
              sku: v.sku,
              product_name: prod?.name ?? "",
              variant_name: v.variant_name,
              category: prod?.category ?? null,
              brand: prod?.brand ?? null,
              unit_price: v.unit_price,
              unit: v.unit,
              on_hand: bal.on_hand,
              reserved: bal.reserved,
              available: bal.on_hand - bal.reserved,
            };
          });
        }

        case "explain_genealogy": {
          if (!isUuid(args.variant_id)) return { error: "variant_id không hợp lệ." };
          const { data, error } = await ctx.supabase.rpc("explain_inventory_genealogy", {
            p_store_id: store_id,
            p_warehouse_id: warehouse_id,
            p_variant_id: args.variant_id,
          });
          return error ? { error: error.message } : data;
        }

        default:
          return { error: `Tool "${name}" không được hỗ trợ.` };
      }
    }

    // ── Streaming response setup ──────────────────────────────────────────────
    const enc = new TextEncoder();

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        function write(s: string) {
          controller.enqueue(enc.encode(s));
        }

        const toolCallsUsed: string[] = [];
        let fullAssistantText = "";

        try {
          // We allow up to 5 tool-call rounds before forcing a final answer
          for (let round = 0; round < 5; round++) {
            // On the last allowed round, disable tools to force a text answer
            const isLastRound = round === 4;
            const geminiBody = {
              system_instruction: { parts: [{ text: buildSystemPrompt(storeName) }] },
              contents: history,
              ...(!isLastRound && {
                tools: TOOLS,
                toolConfig: { functionCallingConfig: { mode: "AUTO" } },
              }),
              generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 2048,
              },
            };

            // Use streamGenerateContent for SSE from Gemini
            const geminiUrl =
              `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:streamGenerateContent?alt=sse`;

            let geminiRes: Response | undefined;
            for (let attempt = 0; attempt < 3; attempt++) {
              geminiRes = await fetch(geminiUrl, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-goog-api-key": geminiKey,
                },
                body: JSON.stringify(geminiBody),
              });

              if (geminiRes.ok || geminiRes.status !== 503 || attempt === 2) break;
              await geminiRes.body?.cancel();
              await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
            }

            if (!geminiRes) {
              write(sseEvent("error", { error: "Không thể kết nối tới dịch vụ AI. Vui lòng thử lại." }));
              return;
            }

            if (!geminiRes.ok) {
              const errText = await geminiRes.text();
              if (geminiRes.status === 503) {
                write(sseEvent("error", {
                  error: "Dịch vụ AI đang quá tải. Hệ thống đã thử kết nối lại nhưng chưa thành công. Vui lòng thử lại sau ít phút.",
                }));
                return;
              }
              write(sseEvent("error", { error: `Gemini API lỗi (${geminiRes.status}): ${errText.slice(0, 200)}` }));
              return;
            }

            // Parse the streaming response
            const reader = geminiRes.body!.getReader();
            const dec = new TextDecoder();
            let buf = "";

            // Collect all function calls and text from this round
            const roundFunctionCalls: Array<{
              name: string;
              args: Record<string, unknown>;
              thoughtSignature?: string;
            }> = [];
            let roundText = "";

            outer: while (true) {
              const { done, value } = await reader.read();
              buf += done ? dec.decode() + "\n" : dec.decode(value, { stream: true });

              // SSE lines
              const lines = buf.split("\n");
              buf = lines.pop() ?? "";

              for (const line of lines) {
                if (!line.startsWith("data:")) continue;
                const raw = line.slice(5).trim();
                if (raw === "[DONE]") break outer;

                let chunk: GeminiStreamChunk;
                try {
                  chunk = JSON.parse(raw) as GeminiStreamChunk;
                } catch {
                  continue;
                }

                const candidate = chunk.candidates?.[0];
                if (!candidate) continue;

                for (const part of candidate.content?.parts ?? []) {
                  if (typeof part.text === "string" && part.text.length > 0) {
                    roundText += part.text;
                    fullAssistantText += part.text;
                    // Stream text delta to client immediately
                    write(sseEvent("delta", { text: part.text }));
                  }
                  if (part.functionCall) {
                    roundFunctionCalls.push({
                      name: part.functionCall.name,
                      args: part.functionCall.args ?? {},
                      ...(typeof part.thoughtSignature === "string"
                        ? { thoughtSignature: part.thoughtSignature }
                        : {}),
                    });
                  }
                }
              }
              if (done) break;
            }

            if (!roundText.trim() && !roundFunctionCalls.length && !isLastRound) {
              // Retry once with tools disabled when the provider returns no usable content.
              round = 3;
              continue;
            }

            // If Gemini produced text without tool calls → done
            if (roundFunctionCalls.length === 0) {
              break;
            }

            if (isLastRound) break;

            // Execute tool calls, notify client and build function response parts
            const functionResponseParts: GeminiPart[] = [];
            for (const fc of roundFunctionCalls) {
              toolCallsUsed.push(fc.name);
              write(sseEvent("tool_start", { name: fc.name }));
              const result = await executeTool(fc.name, fc.args);
              functionResponseParts.push({
                functionResponse: {
                  name: fc.name,
                  response: { content: result },
                },
              });
            }

            // Append model turn (with function calls) + tool results to history
            history.push({
              role: "model",
              parts: [
                ...(roundText ? [{ text: roundText }] : []),
                ...roundFunctionCalls.map((fc) => ({
                  functionCall: { name: fc.name, args: fc.args },
                  ...(fc.thoughtSignature ? { thoughtSignature: fc.thoughtSignature } : {}),
                })),
              ],
            });
            history.push({ role: "user", parts: functionResponseParts });

            // Don't accumulate intermediate tool-round text in the final answer
            fullAssistantText = fullAssistantText.slice(0, fullAssistantText.length - roundText.length);
            roundText = "";
          }

          // Persist the assistant reply
          const finalText = fullAssistantText.trim();
          if (!finalText) {
            write(sseEvent("error", { error: "Chưa nhận được câu trả lời. Hãy thử lại hoặc mở Tồn kho và Báo cáo để xem dữ liệu gốc." }));
            return;
          }

          await ctx.supabaseAdmin.from("ai_messages").insert({
            conversation_id: convId,
            role: "assistant",
            content: finalText,
            tool_calls_used: toolCallsUsed.length > 0 ? toolCallsUsed : null,
          });

          write(sseEvent("done", { conversation_id: convId, tool_calls_used: toolCallsUsed }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          write(sseEvent("error", { error: msg }));
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
      },
    });
  }),
};
