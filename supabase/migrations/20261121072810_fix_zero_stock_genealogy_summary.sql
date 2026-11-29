create or replace function public.explain_inventory_genealogy(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_variant_id uuid
)
returns table (
    variant_id uuid,
    sku text,
    product_name text,
    current_on_hand bigint,
    current_reserved bigint,
    current_available bigint,
    total_received bigint,
    total_sold bigint,
    total_adjusted bigint,
    active_reservations_count bigint,
    active_reserved_qty bigint,
    ledger_entries_count bigint,
    timeline jsonb,
    root_cause_summary text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_on_hand bigint;
    v_reserved bigint;
    v_sku text;
    v_name text;
    v_total_received bigint := 0;
    v_total_sold bigint := 0;
    v_total_adjusted bigint := 0;
    v_active_res_count bigint := 0;
    v_active_res_qty bigint := 0;
    v_ledger_count bigint := 0;
    v_timeline jsonb;
    v_summary text;
begin
    if not (
        public.user_has_store_permission(p_store_id, 'inventory.read')
        or public.user_has_store_permission(p_store_id, 'reports.read')
    ) then
        raise exception 'User is not allowed to read inventory'
            using errcode = '42501';
    end if;

    select v.sku, p.name
      into v_sku, v_name
      from public.product_variants as v
      join public.products as p on p.id = v.product_id
     where v.id = p_variant_id;

    if not found then
        raise exception 'Product variant not found' using errcode = '23503';
    end if;

    select coalesce(max(b.on_hand), 0), coalesce(max(b.reserved), 0)
      into v_on_hand, v_reserved
      from public.inventory_balances as b
     where b.warehouse_id = p_warehouse_id
       and b.variant_id = p_variant_id;

    select
        coalesce(sum(case when l.event_type = 'receipt' then l.quantity_delta else 0 end), 0),
        coalesce(sum(case when l.event_type = 'sale' then abs(l.quantity_delta) else 0 end), 0),
        coalesce(sum(case when l.event_type = 'adjustment' then l.quantity_delta else 0 end), 0),
        count(*)
      into v_total_received, v_total_sold, v_total_adjusted, v_ledger_count
      from public.inventory_ledger as l
     where l.warehouse_id = p_warehouse_id
       and l.variant_id = p_variant_id;

    select count(*), coalesce(sum(r.quantity), 0)
      into v_active_res_count, v_active_res_qty
      from public.inventory_reservations as r
     where r.warehouse_id = p_warehouse_id
       and r.variant_id = p_variant_id
       and r.status = 'active';

    select coalesce(jsonb_agg(
        jsonb_build_object(
            'created_at', l.created_at,
            'event_type', l.event_type,
            'quantity_delta', l.quantity_delta,
            'reference_type', l.reference_type,
            'reference_id', l.reference_id,
            'note', l.metadata ->> 'note',
            'actor_id', l.metadata ->> 'actor_id'
        ) order by l.created_at desc
    ), '[]'::jsonb)
      into v_timeline
      from (
          select il.created_at, il.event_type, il.quantity_delta,
                 il.reference_type, il.reference_id, il.metadata
            from public.inventory_ledger as il
           where il.warehouse_id = p_warehouse_id
             and il.variant_id = p_variant_id
           order by il.created_at desc
           limit 30
      ) as l;

    v_summary := 'SKU ' || v_sku || ' (' || v_name || ') hiện có ' || v_on_hand || ' cái trong kho (khả dụng: ' || (v_on_hand - v_reserved)
        || '). Căn cứ phả hệ: Tổng nhập NCC +' || v_total_received
        || ', tổng đã xuất bán -' || v_total_sold
        || ', tổng điều chỉnh kiểm kê: ' || case when v_total_adjusted >= 0 then '+' else '' end || v_total_adjusted
        || ', đang giữ chỗ trong ' || v_active_res_count || ' đơn hàng (' || v_active_res_qty || ' cái).';

    return query select
        p_variant_id,
        v_sku,
        v_name,
        v_on_hand,
        v_reserved,
        (v_on_hand - v_reserved)::bigint,
        v_total_received,
        v_total_sold,
        v_total_adjusted,
        v_active_res_count,
        v_active_res_qty,
        v_ledger_count,
        v_timeline,
        v_summary;
end;
$$;

revoke all on function public.explain_inventory_genealogy(uuid, uuid, uuid) from public, anon;
grant execute on function public.explain_inventory_genealogy(uuid, uuid, uuid) to authenticated;
