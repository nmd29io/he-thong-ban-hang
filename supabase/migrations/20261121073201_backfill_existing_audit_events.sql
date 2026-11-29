insert into public.audit_events (
    store_id,
    entity_type,
    entity_id,
    action,
    actor_id,
    source,
    state_after,
    reason,
    reference_type,
    reference_id,
    metadata,
    created_at
)
select
    o.store_id,
    'order',
    o.id,
    'order_created',
    o.created_by,
    case when o.sales_channel = 'shop' then 'shop' else 'pos' end,
    jsonb_build_object(
        'order_number', o.order_number,
        'total_amount', o.total_amount,
        'items_count', (
            select count(*)
              from public.sales_order_items as oi
             where oi.order_id = o.id
        )
    ),
    'Đơn lịch sử được bổ sung từ sales_orders; nhật ký trạng thái trước khi bật audit không được lưu.',
    'sales_orders',
    o.id,
    jsonb_build_object(
        'backfilled', true,
        'source_record', 'sales_orders',
        'current_status', o.status
    ),
    o.created_at
  from public.sales_orders as o
 where not exists (
    select 1
      from public.audit_events as a
     where a.store_id = o.store_id
       and a.entity_type = 'order'
       and a.entity_id = o.id
       and a.action = 'order_created'
       and a.reference_type = 'sales_orders'
       and a.reference_id = o.id
);

insert into public.audit_events (
    store_id,
    entity_type,
    entity_id,
    action,
    actor_id,
    source,
    state_after,
    reason,
    reference_type,
    reference_id,
    metadata,
    created_at
)
select
    w.store_id,
    'inventory',
    l.variant_id,
    case l.event_type
        when 'receipt' then 'inventory_receipt'
        when 'sale' then 'inventory_sale'
        else 'inventory_adjustment'
    end,
    actor.id,
    'inventory',
    jsonb_build_object(
        'warehouse_id', l.warehouse_id,
        'variant_id', l.variant_id,
        'event_type', l.event_type,
        'quantity_delta', l.quantity_delta
    ),
    coalesce(
        nullif(l.metadata ->> 'note', ''),
        'Bản ghi sổ kho lịch sử (' || l.event_type || ', ' || l.quantity_delta || ')'
    ),
    'inventory_ledger',
    l.id,
    jsonb_build_object(
        'backfilled', true,
        'source_record', 'inventory_ledger',
        'legacy_reference_type', l.reference_type,
        'legacy_reference_id', l.reference_id,
        'ledger_metadata', l.metadata
    ),
    l.created_at
  from public.inventory_ledger as l
  join public.warehouses as w on w.id = l.warehouse_id
  left join auth.users as actor
    on actor.id::text = nullif(l.metadata ->> 'actor_id', '')
 where not exists (
    select 1
      from public.audit_events as a
     where a.store_id = w.store_id
       and a.entity_type = 'inventory'
       and a.entity_id = l.variant_id
       and a.action = case l.event_type
           when 'receipt' then 'inventory_receipt'
           when 'sale' then 'inventory_sale'
           else 'inventory_adjustment'
       end
       and (
           (a.reference_type = 'inventory_ledger' and a.reference_id = l.id)
           or (
               l.event_type = 'sale'
               and a.reference_type = 'sales_orders'
               and a.reference_id = l.reference_id
           )
       )
);

insert into public.audit_events (
    store_id,
    entity_type,
    entity_id,
    action,
    actor_id,
    source,
    state_after,
    reason,
    reference_type,
    reference_id,
    metadata,
    created_at
)
select
    o.store_id,
    'payment',
    p.id,
    'payment_recorded',
    p.received_by,
    case when o.sales_channel = 'shop' then 'shop' else 'pos' end,
    jsonb_build_object(
        'amount', p.amount,
        'payment_method', p.payment_method,
        'status', p.status,
        'order_id', o.id
    ),
    'Thanh toán lịch sử được bổ sung từ payments.',
    'sales_orders',
    o.id,
    jsonb_build_object(
        'backfilled', true,
        'source_record', 'payments',
        'payment_id', p.id
    ),
    p.created_at
  from public.payments as p
  join public.sales_orders as o on o.id = p.order_id
 where not exists (
    select 1
      from public.audit_events as a
     where a.store_id = o.store_id
       and a.entity_type = 'payment'
       and a.entity_id = p.id
       and a.action = 'payment_recorded'
);
