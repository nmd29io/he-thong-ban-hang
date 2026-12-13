// Node >=22.15. No live accounts, secrets, network calls or production writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { once } from "node:events";
import { activeSelection } from "../web/src/lib/storeSelection.ts";
import { matchesAudit } from "../web/src/lib/auditSearch.ts";
import { notifyStore } from "../web/src/lib/storeSync.ts";
import { validDeliveryPhone } from "../supabase/functions/_shared/phone.ts";
import { requestedBalanceSku } from "../supabase/functions/ai-assistant/stock.ts";

const stores = [{ id: "A" }, { id: "B" }];
test("refresh preserves a valid store or warehouse", () => {
  assert.equal(activeSelection(stores, "B"), "B");
});
test("revocation falls back only to available locations", () => {
  assert.equal(activeSelection(stores, "C"), "A");
  assert.equal(activeSelection([], "C"), "");
});
const event = { state_after: { order_number: "SO-20261213-ABC" }, reason: "Phiếu nhập" };
test("audit finds full and partial order numbers ignoring spaces and case", () => {
  assert.ok(matchesAudit(event, " SO-20261213-abc "));
  assert.ok(matchesAudit(event, "1213-a"));
});
test("audit covers before state and metadata, ignores unrelated fields", () => {
  for (const key of ["state_before", "metadata"]) assert.ok(matchesAudit({[key]: event.state_after}, "abc"));
  assert.ok(matchesAudit(event, "nhập"));
  assert.equal(matchesAudit({state_after: {other: "abc"}}, "abc"), false);
});
test("notify the same store without sending order contents", { timeout: 2000 }, async () => {
  const ch = new BroadcastChannel("sales-store:B");
  try {
    const next = once(ch, "message");
    notifyStore("A");
    notifyStore("B");
    const [msg] = await next;
    assert.equal(msg.data, "refresh");
  } finally { ch.close(); }
});
test("delivery phone formats", () => {
  for (const phone of ["0912 345 678", "+84 912345678", "02412345678"]) assert.ok(validDeliveryPhone(phone));
  for (const phone of ["0000000000","abc","123","0912three45678",null]) assert.equal(validDeliveryPhone(phone), false);
});

// Run real request handlers, replacing only the Deno server adapter and external dependencies.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "@supabase/server") return {
      shortCircuit: true, url: "data:text/javascript,export const withSupabase = (_, handler) => handler"
    };
    return next(name, context);
  },
});
const {default: shop} = await import("../supabase/functions/storefront/index.ts");
const {default: ai} = await import("../supabase/functions/ai-assistant/index.ts");
hooks.deregister();
const id = "11111111-1111-4111-8111-111111111111";
const post = body => new Request("https://example.invalid/", { method: "POST", body: JSON.stringify(body) });
const location = { store_id: id, warehouse_id: id };
const checkout = { ...location, action:"checkout", items:[{ variant_id:id, quantity:1 }],
  customer_name:"QA", shipping_address:"test", idempotency_key:id };
test("Shop rejects invalid numbers before any order write", async () => {
  for (const phone of ["0000000000", "abc"]) {
    assert.equal((await shop.fetch(post({...checkout,customer_phone:phone}), {})).status, 400);
  }
});
test("valid Shop request still needs authentication", async () => {
  assert.equal((await shop.fetch(post({...checkout,customer_phone:"0912345678"}), {})).status, 401);
});
const question = "Riêng SKU QA-UET-1312-49 có tồn vật lý, đang giữ và khả dụng là bao nhiêu? Chỉ trả lời cho mã này.";
test("only a current single-SKU question uses the direct lookup", () => {
  assert.equal(requestedBalanceSku(question),"QA-UET-1312-49");
  for (const q of ["Tồn SKU A hôm qua", "Tồn SKU A và SKU B", "Doanh thu tuần này?"]) {
    assert.equal(requestedBalanceSku(q), undefined);
  }
});
function context(balance, role = "owner") {
  const data = {
    store_memberships:{role,permissions:[]}, stores:{name:"Demo"}, warehouses:{id},
    ai_conversations:{id}, ai_messages:[], product_variants:{id,sku:"QA-UET-1312-49"},
    inventory_balances:balance
  };
  const db = { from(table) {
    const q = {
      select:()=>q, eq:()=>q, insert:()=>q, order:()=>q,
      limit:()=>({data:[]}), maybeSingle:()=>({data:data[table]}), single:()=>({data:data[table]})
    };
    return q;
  }};
  return {userClaims:{id},supabaseAdmin:db,supabase:db};
}
const ask = (ctx, message=question) => ai.fetch(post({...location,message}),ctx);
test("assistant returns a scoped balance and completes the stream", async () => {
  const response = await ask(context({on_hand:1,reserved:1}));
  const output = await response.text();
  assert.match(output,/tồn vật lý 1, đang giữ 1, khả dụng 0/);
  assert.match(output,/event: done/);
});
test("missing stock is never presented as zero", async () => {
  assert.match(await (await ask(context(null))).text(),/Chưa có số dư/);
});
test("assistant denies a cashier without reporting access",async () => {
  assert.equal((await ask(context(null,"cashier"))).status,403);
});
test("empty model output retries once without tools and reads a final unterminated SSE line", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.Deno = { env: { get: () => "mock" } };
  globalThis.fetch = async (_, options) => {
    calls.push(JSON.parse(options.body));
    return new Response(calls.length === 1 ? "data: {}\n" :
      'data:{"candidates":[{"content":{"parts":[{"text":"Kết quả thử"}]}}]}');
  };
  try {
    const text = await (await ask(context(null), "Báo cáo hôm nay")).text();
    assert.match(text,/Kết quả thử/);
    assert.match(text,/event: done/);
    assert.equal(calls.length,2);
    assert.equal(calls[1].tools,undefined);
  } finally {
    globalThis.fetch = original;
    delete globalThis.Deno;
  }
});
