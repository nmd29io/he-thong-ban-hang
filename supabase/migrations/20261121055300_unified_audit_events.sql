begin;

create table if not exists public.audit_events (
    id uuid primary key default gen_random_uuid(),
    store_id uuid references public.stores(id) on delete cascade,
    entity_type text not null check (entity_type in (
        'order', 'inventory', 'membership', 'payment', 'product'
    )),
    entity_id uuid not null,
    action text not null,
    actor_id uuid references auth.users(id) on delete set null,
    source text not null default 'pos' check (source in (
        'pos', 'shop', 'inventory', 'members', 'system'
    )),
    state_before jsonb,
    state_after jsonb,
    reason text,
    reference_type text,
    reference_id uuid,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists audit_events_store_created_idx
    on public.audit_events (store_id, created_at desc);

create index if not exists audit_events_entity_idx
    on public.audit_events (entity_type, entity_id, created_at desc);

create index if not exists audit_events_actor_idx
    on public.audit_events (actor_id, created_at desc);

create index if not exists audit_events_action_idx
    on public.audit_events (action, created_at desc);

-- Append-only immutability trigger
create or replace function public.prevent_audit_events_mutation()
returns trigger
language plpgsql
as $$
begin
    raise exception 'audit_events is append-only and cannot be updated or deleted'
        using errcode = '42501';
end;
$$;

drop trigger if exists trg_prevent_audit_events_mutation on public.audit_events;
create trigger trg_prevent_audit_events_mutation
    before update or delete on public.audit_events
    for each row
    execute function public.prevent_audit_events_mutation();

-- RLS policies
alter table public.audit_events enable row level security;

create policy "members can read audit events"
    on public.audit_events for select to authenticated
    using (
        store_id is not null and (
            public.user_has_store_permission(store_id, 'reports.read')
            or (entity_type = 'order' and (
                public.user_has_store_permission(store_id, 'orders.read')
                or public.user_has_store_permission(store_id, 'orders.manage')
            ))
            or (entity_type = 'inventory' and (
                public.user_has_store_permission(store_id, 'inventory.read')
                or public.user_has_store_permission(store_id, 'inventory.manage')
            ))
            or (entity_type = 'payment' and (
                public.user_has_store_permission(store_id, 'payments.read')
                or public.user_has_store_permission(store_id, 'payments.manage')
            ))
            or (entity_type = 'membership' and public.user_has_store_permission(store_id, 'members.manage'))
        )
    );

grant select on public.audit_events to authenticated;
revoke insert, update, delete on public.audit_events from authenticated, anon, public;

-- Query helper RPC
create or replace function public.get_audit_events(
    p_store_id uuid,
    p_entity_type text default null,
    p_entity_id uuid default null,
    p_action text default null,
    p_actor_id uuid default null,
    p_from timestamptz default null,
    p_until timestamptz default null,
    p_limit integer default 50,
    p_offset integer default 0
)
returns table (
    id uuid,
    store_id uuid,
    entity_type text,
    entity_id uuid,
    action text,
    actor_id uuid,
    actor_email text,
    source text,
    state_before jsonb,
    state_after jsonb,
    reason text,
    reference_type text,
    reference_id uuid,
    metadata jsonb,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not (
        public.user_has_store_permission(p_store_id, 'reports.read')
        or public.user_has_store_permission(p_store_id, 'inventory.read')
        or public.user_has_store_permission(p_store_id, 'orders.read')
        or public.user_has_store_permission(p_store_id, 'members.manage')
    ) then
        raise exception 'User is not allowed to read audit events'
            using errcode = '42501';
    end if;

    return query
    select
        e.id,
        e.store_id,
        e.entity_type,
        e.entity_id,
        e.action,
        e.actor_id,
        u.email::text as actor_email,
        e.source,
        e.state_before,
        e.state_after,
        e.reason,
        e.reference_type,
        e.reference_id,
        e.metadata,
        e.created_at
      from public.audit_events e
      left join auth.users u on u.id = e.actor_id
     where e.store_id = p_store_id
       and (p_entity_type is null or e.entity_type = p_entity_type)
       and (p_entity_id is null or e.entity_id = p_entity_id)
       and (p_action is null or e.action = p_action)
       and (p_actor_id is null or e.actor_id = p_actor_id)
       and (p_from is null or e.created_at >= p_from)
       and (p_until is null or e.created_at <= p_until)
     order by e.created_at desc
     limit coalesce(p_limit, 50)
    offset coalesce(p_offset, 0);
end;
$$;

revoke all on function public.get_audit_events(
    uuid, text, uuid, text, uuid, timestamptz, timestamptz, integer, integer
) from public, anon;
grant execute on function public.get_audit_events(
    uuid, text, uuid, text, uuid, timestamptz, timestamptz, integer, integer
) to authenticated;

-- Update set_store_membership with audit logging
create or replace function public.set_store_membership(
    p_actor_id uuid,
    p_store_id uuid,
    p_user_id uuid,
    p_role text,
    p_permissions text[],
    p_is_active boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_permissions text[];
    v_existing_role text;
    v_existing_permissions text[];
    v_existing_active boolean;
begin
    if not public.user_has_store_permission(
        p_store_id, 'members.manage', p_actor_id
    ) then
        raise exception 'Only store owners can manage memberships'
            using errcode = '42501';
    end if;
    if p_role is null or p_role not in (
        'owner', 'manager', 'cashier', 'stock_clerk', 'accountant'
    ) then
        raise exception 'Unsupported store role'
            using errcode = '22023';
    end if;
    if p_user_id is null or not exists (
        select 1 from auth.users u where u.id = p_user_id
    ) then
        raise exception 'User account does not exist'
            using errcode = '23503';
    end if;

    v_permissions := coalesce(p_permissions, public.role_permission_preset(p_role));
    if exists (
        select 1
          from unnest(v_permissions) as granted(permission)
         where granted.permission is null or granted.permission not in (
             'sales.create', 'orders.read', 'orders.manage',
             'payments.read', 'payments.manage',
             'customers.read', 'customers.manage',
             'products.read', 'products.manage',
             'inventory.read', 'inventory.manage',
             'reports.read', 'members.manage'
         )
    ) then
        raise exception 'Unsupported member permission'
            using errcode = '22023';
    end if;
    select array_agg(distinct granted.permission order by granted.permission)
      into v_permissions
      from unnest(v_permissions) as granted(permission);
    v_permissions := coalesce(v_permissions, array[]::text[]);
    if p_role <> 'owner' and 'members.manage' = any(v_permissions) then
        raise exception 'Only store owners can manage memberships'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtext('store-owner:' || p_store_id::text));
    select m.role, m.permissions, m.is_active
      into v_existing_role, v_existing_permissions, v_existing_active
      from public.store_memberships m
     where m.store_id = p_store_id and m.user_id = p_user_id
       and m.is_active
     for update;

    if v_existing_role = 'owner'
       and (p_role <> 'owner' or not p_is_active)
       and (
           select count(*) from public.store_memberships m
            where m.store_id = p_store_id and m.role = 'owner' and m.is_active
       ) <= 1 then
        raise exception 'A store must have at least one active owner'
            using errcode = '23514';
    end if;

    insert into public.store_memberships (
        store_id, user_id, role, permissions, is_active
    )
    values (p_store_id, p_user_id, p_role, v_permissions, p_is_active)
    on conflict (store_id, user_id) do update
       set role = excluded.role,
           permissions = excluded.permissions,
           is_active = excluded.is_active;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'membership',
        p_user_id,
        case
            when v_existing_role is null then 'membership_created'
            when not p_is_active and coalesce(v_existing_active, true) then 'membership_deactivated'
            else 'membership_updated'
        end,
        p_actor_id,
        'members',
        case
            when v_existing_role is not null then jsonb_build_object(
                'role', v_existing_role,
                'permissions', v_existing_permissions,
                'is_active', v_existing_active
            )
            else null
        end,
        jsonb_build_object(
            'role', p_role,
            'permissions', v_permissions,
            'is_active', p_is_active
        ),
        case
            when v_existing_role is null then 'Thêm thành viên mới'
            when not p_is_active and coalesce(v_existing_active, true) then 'Vô hiệu hóa thành viên'
            else 'Cập nhật vai trò và quyền thành viên'
        end,
        'store_memberships',
        p_store_id,
        jsonb_build_object('target_user_id', p_user_id)
    );
end;
$$;

-- Update create_and_reserve_order with audit logging
create or replace function public.create_and_reserve_order(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_items jsonb,
    p_actor_id uuid,
    p_customer_id uuid default null,
    p_paid_amount numeric default 0,
    p_payment_method text default 'cash',
    p_idempotency_key uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order_id uuid;
    v_order_number text;
    v_payment_id uuid;
    v_existing_payload jsonb;
    v_payload jsonb;
    v_item record;
    v_subtotal numeric(18, 2);
    v_paid_amount numeric(18, 2) := coalesce(p_paid_amount, 0);
begin
    if p_items is null or jsonb_typeof(p_items) <> 'array'
       or jsonb_array_length(p_items) < 1
       or jsonb_array_length(p_items) > 100 then
        raise exception 'Order must contain between 1 and 100 items'
            using errcode = '22023';
    end if;

    if p_payment_method not in ('cash', 'bank_transfer') then
        raise exception 'Unsupported payment method'
            using errcode = '22023';
    end if;

    if v_paid_amount < 0 then
        raise exception 'Payment amount cannot be negative'
            using errcode = '22023';
    end if;

    if p_actor_id is not null and not exists (
        select 1
          from public.store_memberships m
         where m.store_id = p_store_id
           and m.user_id = p_actor_id
           and m.is_active
           and public.user_has_store_permission(p_store_id, 'sales.create', p_actor_id)
    ) then
        raise exception 'User is not allowed to create orders for this store'
            using errcode = '42501';
    end if;

    if not exists (
        select 1
          from public.warehouses w
         where w.id = p_warehouse_id
           and w.store_id = p_store_id
           and w.is_active
    ) then
        raise exception 'Warehouse is not available for this store'
            using errcode = '23503';
    end if;

    if p_customer_id is not null and not exists (
        select 1
          from public.customers c
         where c.id = p_customer_id
           and c.store_id = p_store_id
    ) then
        raise exception 'Customer does not belong to this store'
            using errcode = '23503';
    end if;

    if exists (
        select 1
          from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity bigint)
         where x.variant_id is null or x.quantity is null
            or x.quantity <= 0
    ) then
        raise exception 'Order items contain invalid SKU or quantity'
            using errcode = '22023';
    end if;

    if exists (
        select 1
          from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity bigint)
          left join public.product_variants v on v.id = x.variant_id
          left join public.products p on p.id = v.product_id
         where v.id is null or not v.is_active or p.id is null or not p.is_active
    ) then
        raise exception 'An order item is inactive or does not exist'
            using errcode = '23503';
    end if;

    select coalesce(sum(x.quantity * v.unit_price), 0)::numeric(18, 2)
      into v_subtotal
      from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity bigint)
      join public.product_variants v on v.id = x.variant_id;

    if v_paid_amount > v_subtotal then
        raise exception 'Payment cannot exceed the order total'
            using errcode = '23514';
    end if;

    select jsonb_build_object(
        'store_id', p_store_id,
        'warehouse_id', p_warehouse_id,
        'customer_id', p_customer_id,
        'items', (
            select jsonb_agg(
                jsonb_build_object('variant_id', x.variant_id, 'quantity', x.quantity)
                order by x.variant_id, x.quantity
            )
              from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity bigint)
        ),
        'paid_amount', v_paid_amount,
        'payment_method', p_payment_method
    ) into v_payload;

    if p_idempotency_key is not null then
        perform pg_advisory_xact_lock(hashtext(p_idempotency_key::text));

        select o.id, o.idempotency_payload
          into v_order_id, v_existing_payload
          from public.sales_orders o
         where o.idempotency_key = p_idempotency_key
         for update;

        if found then
            if v_existing_payload is distinct from v_payload then
                raise exception 'Idempotency key was reused with different order data'
                    using errcode = '23505';
            end if;
            return v_order_id;
        end if;
    end if;

    v_order_number := 'SO-' || to_char(now(), 'YYYYMMDD') || '-'
        || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

    insert into public.sales_orders (
        order_number, store_id, warehouse_id, customer_id, created_by,
        status, currency, subtotal, total_amount, idempotency_key,
        idempotency_payload
    )
    values (
        v_order_number,
        p_store_id, p_warehouse_id, p_customer_id, p_actor_id,
        'draft', 'VND', v_subtotal, v_subtotal, p_idempotency_key, v_payload
    )
    returning id into v_order_id;

    for v_item in
        select x.variant_id, x.quantity, v.unit_price
          from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity bigint)
          join public.product_variants v on v.id = x.variant_id
    loop
        insert into public.sales_order_items (
            order_id, variant_id, quantity, unit_price
        )
        values (v_order_id, v_item.variant_id, v_item.quantity, v_item.unit_price);
    end loop;

    perform public.reserve_order_stock(v_order_id);

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'order',
        v_order_id,
        'order_created',
        p_actor_id,
        case when p_actor_id is null then 'shop' else 'pos' end,
        null,
        jsonb_build_object(
            'order_number', v_order_number,
            'status', 'confirmed',
            'subtotal', v_subtotal,
            'total_amount', v_subtotal,
            'items_count', jsonb_array_length(p_items),
            'customer_id', p_customer_id,
            'warehouse_id', p_warehouse_id
        ),
        case when p_actor_id is null then 'Tạo đơn đặt hàng trực tuyến' else 'Tạo đơn bán hàng tại quầy' end,
        'sales_orders',
        v_order_id,
        jsonb_build_object('idempotency_key', p_idempotency_key, 'items', p_items)
    );

    if v_paid_amount > 0 then
        insert into public.payments (
            order_id, provider, amount, currency, status, payment_method,
            received_by, idempotency_key
        )
        values (
            v_order_id, 'manual', v_paid_amount, 'VND', 'succeeded',
            p_payment_method, p_actor_id,
            case when p_idempotency_key is null then null
                 else p_idempotency_key end
        )
        returning id into v_payment_id;

        insert into public.audit_events (
            store_id, entity_type, entity_id, action, actor_id, source,
            state_before, state_after, reason, reference_type, reference_id, metadata
        )
        values (
            p_store_id,
            'payment',
            v_payment_id,
            'payment_recorded',
            p_actor_id,
            'pos',
            null,
            jsonb_build_object(
                'amount', v_paid_amount,
                'payment_method', p_payment_method,
                'order_id', v_order_id,
                'status', 'succeeded'
            ),
            'Thanh toán ban đầu khi tạo đơn hàng',
            'sales_orders',
            v_order_id,
            jsonb_build_object('idempotency_key', p_idempotency_key)
        );
    end if;

    return v_order_id;
end;
$$;

-- Update create_storefront_order_for_user with audit logging
create or replace function public.create_storefront_order_for_user(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_items jsonb,
    p_customer_name text,
    p_customer_phone text,
    p_shipping_address text,
    p_idempotency_key uuid,
    p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order_id uuid;
    v_existing_user_id uuid;
    v_role text := coalesce(
        nullif(current_setting('request.jwt.claim.role', true), ''),
        nullif(current_setting('role', true), '')
    );
begin
    if v_role <> 'service_role' then
        raise exception 'Storefront order creation is restricted to the server'
            using errcode = '42501';
    end if;
    if p_user_id is null then
        raise exception 'An authenticated account is required'
            using errcode = '22023';
    end if;

    select created_by
      into v_existing_user_id
      from public.sales_orders
     where idempotency_key = p_idempotency_key;

    if found and v_existing_user_id is distinct from p_user_id then
        raise exception 'Order is already linked to another account'
            using errcode = '42501';
    end if;

    v_order_id := public.create_storefront_order(
        p_store_id,
        p_warehouse_id,
        p_items,
        p_customer_name,
        p_customer_phone,
        p_shipping_address,
        p_idempotency_key
    );

    update public.sales_orders
       set created_by = p_user_id,
           sales_channel = 'shop',
           status = case
               when created_by is null and status = 'confirmed'
                   then 'pending_confirmation'
               else status
           end
     where id = v_order_id
       and (created_by is null or created_by = p_user_id);

    if not found then
        raise exception 'Order is already linked to another account'
            using errcode = '42501';
    end if;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'order',
        v_order_id,
        'order_created',
        p_user_id,
        'shop',
        null,
        jsonb_build_object(
            'status', 'pending_confirmation',
            'sales_channel', 'shop',
            'customer_name', p_customer_name,
            'customer_phone', p_customer_phone,
            'shipping_address', p_shipping_address
        ),
        'Khách hàng đặt hàng trực tuyến',
        'sales_orders',
        v_order_id,
        jsonb_build_object('idempotency_key', p_idempotency_key)
    );

    return v_order_id;
end;
$$;

-- Update confirm_storefront_order with audit logging
create or replace function public.confirm_storefront_order(
    p_store_id uuid,
    p_order_id uuid,
    p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.sales_orders%rowtype;
begin
    if not exists (
        select 1
          from public.store_memberships m
         where m.store_id = p_store_id
           and m.user_id = p_actor_id
           and m.is_active
           and m.role in ('owner', 'manager', 'cashier')
    ) then
        raise exception 'User is not allowed to confirm orders'
            using errcode = '42501';
    end if;

    select *
      into v_order
      from public.sales_orders o
     where o.id = p_order_id
       and o.store_id = p_store_id
     for update;
    if not found then
        raise exception 'Order does not belong to this store'
            using errcode = 'P0002';
    end if;
    if v_order.sales_channel <> 'shop'
       or v_order.status <> 'pending_confirmation' then
        raise exception 'Only pending storefront orders can be confirmed'
            using errcode = '55000';
    end if;
    if not exists (
        select 1
          from public.sales_order_items i
         where i.order_id = p_order_id
    ) or exists (
        select 1
          from public.sales_order_items i
          left join public.inventory_reservations r
            on r.order_item_id = i.id
           and r.order_id = i.order_id
           and r.variant_id = i.variant_id
           and r.warehouse_id = v_order.warehouse_id
           and r.quantity = i.quantity
           and r.status = 'active'
         where i.order_id = p_order_id
           and r.id is null
    ) then
        raise exception 'Active inventory reservation is missing'
            using errcode = '23514';
    end if;

    update public.sales_orders
       set status = 'confirmed',
           updated_at = now()
     where id = p_order_id;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'order',
        p_order_id,
        'order_confirmed',
        p_actor_id,
        'pos',
        jsonb_build_object('status', 'pending_confirmation'),
        jsonb_build_object('status', 'confirmed'),
        'Cửa hàng duyệt và xác nhận đơn đặt hàng trực tuyến',
        'sales_orders',
        p_order_id,
        jsonb_build_object('order_number', v_order.order_number)
    );

    return p_order_id;
end;
$$;

-- Update complete_sales_order with audit logging
create or replace function public.complete_sales_order(
    p_store_id uuid,
    p_order_id uuid,
    p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.sales_orders%rowtype;
    v_item record;
    v_reserved bigint;
    v_on_hand bigint;
begin
    if not exists (
        select 1 from public.store_memberships m
         where m.store_id = p_store_id and m.user_id = p_actor_id
           and m.is_active and public.user_has_store_permission(p_store_id, 'orders.manage', p_actor_id)
    ) then
        raise exception 'User is not allowed to complete orders'
            using errcode = '42501';
    end if;

    select * into v_order
      from public.sales_orders o
     where o.id = p_order_id and o.store_id = p_store_id
     for update;
    if not found then
        raise exception 'Order does not exist' using errcode = 'P0002';
    end if;
    if v_order.status = 'fulfilled' then
        return p_order_id;
    end if;
    if v_order.status <> 'confirmed' then
        raise exception 'Only confirmed orders can be completed'
            using errcode = '55000';
    end if;

    for v_item in
        select r.variant_id, r.warehouse_id, sum(r.quantity)::bigint as quantity
          from public.inventory_reservations r
         where r.order_id = p_order_id and r.status = 'active'
         group by r.variant_id, r.warehouse_id
         order by r.warehouse_id, r.variant_id
    loop
        select b.reserved, b.on_hand into v_reserved, v_on_hand
          from public.inventory_balances b
         where b.warehouse_id = v_item.warehouse_id
           and b.variant_id = v_item.variant_id
         for update;
        if not found or v_reserved < v_item.quantity then
            raise exception 'Active inventory reservation is missing'
                using errcode = '23514';
        end if;
    end loop;

    for v_item in
        select r.variant_id, r.warehouse_id, sum(r.quantity)::bigint as quantity
          from public.inventory_reservations r
         where r.order_id = p_order_id and r.status = 'active'
         group by r.variant_id, r.warehouse_id
         order by r.warehouse_id, r.variant_id
    loop
        select b.reserved, b.on_hand into v_reserved, v_on_hand
          from public.inventory_balances b
         where b.warehouse_id = v_item.warehouse_id
           and b.variant_id = v_item.variant_id;

        update public.inventory_balances
           set on_hand = on_hand - v_item.quantity,
               reserved = reserved - v_item.quantity,
               updated_at = now()
         where warehouse_id = v_item.warehouse_id
           and variant_id = v_item.variant_id;

        insert into public.inventory_ledger (
            warehouse_id, variant_id, event_type, quantity_delta,
            reference_type, reference_id, idempotency_key
        )
        values (
            v_item.warehouse_id, v_item.variant_id, 'sale', -v_item.quantity,
            'sales_order', p_order_id,
            'order:' || p_order_id::text || ':variant:' || v_item.variant_id::text
        )
        on conflict (idempotency_key) do nothing;

        insert into public.audit_events (
            store_id, entity_type, entity_id, action, actor_id, source,
            state_before, state_after, reason, reference_type, reference_id, metadata
        )
        values (
            p_store_id,
            'inventory',
            v_item.variant_id,
            'inventory_sale',
            p_actor_id,
            'pos',
            jsonb_build_object(
                'warehouse_id', v_item.warehouse_id,
                'variant_id', v_item.variant_id,
                'on_hand', v_on_hand,
                'reserved', v_reserved,
                'available', v_on_hand - v_reserved
            ),
            jsonb_build_object(
                'warehouse_id', v_item.warehouse_id,
                'variant_id', v_item.variant_id,
                'on_hand', v_on_hand - v_item.quantity,
                'reserved', v_reserved - v_item.quantity,
                'available', v_on_hand - v_reserved
            ),
            'Xuất kho cho đơn hàng ' || v_order.order_number,
            'sales_orders',
            p_order_id,
            jsonb_build_object('quantity', v_item.quantity, 'warehouse_id', v_item.warehouse_id)
        );
    end loop;

    update public.inventory_reservations
       set status = 'consumed', updated_at = now()
     where order_id = p_order_id and status = 'active';

    update public.sales_orders
       set status = 'fulfilled', updated_at = now()
     where id = p_order_id;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'order',
        p_order_id,
        'order_fulfilled',
        p_actor_id,
        'pos',
        jsonb_build_object('status', 'confirmed'),
        jsonb_build_object('status', 'fulfilled'),
        'Hoàn tất đơn hàng và xuất kho thành công',
        'sales_orders',
        p_order_id,
        jsonb_build_object('order_number', v_order.order_number)
    );

    return p_order_id;
end;
$$;

-- Update cancel_sales_order with audit logging
create or replace function public.cancel_sales_order(
    p_store_id uuid,
    p_order_id uuid,
    p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.sales_orders%rowtype;
    v_status_before text;
begin
    if not exists (
        select 1 from public.store_memberships m
         where m.store_id = p_store_id and m.user_id = p_actor_id
           and m.is_active and public.user_has_store_permission(p_store_id, 'orders.manage', p_actor_id)
    ) then
        raise exception 'User is not allowed to cancel orders'
            using errcode = '42501';
    end if;

    select * into v_order from public.sales_orders o
     where o.id = p_order_id and o.store_id = p_store_id;

    if not found then
        raise exception 'Order does not belong to this store'
            using errcode = 'P0002';
    end if;

    v_status_before := v_order.status;

    perform public.cancel_order_release_stock(p_order_id);

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'order',
        p_order_id,
        'order_cancelled',
        p_actor_id,
        'pos',
        jsonb_build_object('status', v_status_before),
        jsonb_build_object('status', 'cancelled'),
        'Hủy đơn hàng và giải phóng tồn kho đang giữ',
        'sales_orders',
        p_order_id,
        jsonb_build_object('order_number', v_order.order_number)
    );

    return p_order_id;
end;
$$;

-- Update record_inventory_movement with audit logging
create or replace function public.record_inventory_movement(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_variant_id uuid,
    p_quantity_delta bigint,
    p_event_type text,
    p_note text,
    p_actor_id uuid,
    p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_ledger_id uuid;
    v_balance public.inventory_balances%rowtype;
    v_existing public.inventory_ledger%rowtype;
begin
    if p_quantity_delta is null or p_quantity_delta = 0
       or p_event_type is null
       or p_event_type not in ('receipt', 'adjustment') then
        raise exception 'Invalid inventory movement'
            using errcode = '22023';
    end if;
    if p_note is null or length(trim(p_note)) = 0 or length(trim(p_note)) > 500 then
        raise exception 'Inventory movement reason must contain 1 to 500 characters'
            using errcode = '22023';
    end if;
    if p_idempotency_key is null then
        raise exception 'Inventory movement requires an idempotency key'
            using errcode = '22023';
    end if;
    if p_event_type = 'receipt' and p_quantity_delta < 0 then
        raise exception 'Stock receipts must increase inventory'
            using errcode = '22023';
    end if;

    if not exists (
        select 1 from public.store_memberships m
         where m.store_id = p_store_id and m.user_id = p_actor_id
           and m.is_active and public.user_has_store_permission(p_store_id, 'inventory.manage', p_actor_id)
    ) then
        raise exception 'User is not allowed to manage inventory'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_idempotency_key::text));
    select * into v_existing
      from public.inventory_ledger l
     where l.idempotency_key = p_idempotency_key::text;
    if found then
        if v_existing.warehouse_id <> p_warehouse_id
           or v_existing.variant_id <> p_variant_id
           or v_existing.quantity_delta <> p_quantity_delta
           or v_existing.event_type <> p_event_type
           or v_existing.metadata ->> 'note' is distinct from trim(p_note) then
            raise exception 'Idempotency key was reused with different inventory data'
                using errcode = '23505';
        end if;
        return v_existing.id;
    end if;

    if not exists (
        select 1 from public.warehouses w
         where w.id = p_warehouse_id and w.store_id = p_store_id and w.is_active
    ) then
        raise exception 'Warehouse is not available for this store'
            using errcode = '23503';
    end if;

    insert into public.inventory_balances (warehouse_id, variant_id, on_hand, reserved)
    values (p_warehouse_id, p_variant_id, 0, 0)
    on conflict (warehouse_id, variant_id) do nothing;

    select * into v_balance
      from public.inventory_balances b
     where b.warehouse_id = p_warehouse_id
       and b.variant_id = p_variant_id
     for update;
    if not found then
        raise exception 'Product variant does not exist'
            using errcode = '23503';
    end if;
    if v_balance.on_hand + p_quantity_delta < v_balance.reserved then
        raise exception 'Inventory cannot be reduced below reserved stock'
            using errcode = '23514';
    end if;

    update public.inventory_balances
       set on_hand = on_hand + p_quantity_delta,
           updated_at = now()
     where warehouse_id = p_warehouse_id
       and variant_id = p_variant_id;

    insert into public.inventory_ledger (
        warehouse_id, variant_id, event_type, quantity_delta,
        reference_type, reference_id, idempotency_key, metadata
    )
    values (
        p_warehouse_id, p_variant_id, p_event_type, p_quantity_delta,
        'manual', p_actor_id, p_idempotency_key::text,
        jsonb_build_object(
            'store_id', p_store_id,
            'actor_id', p_actor_id,
            'note', trim(p_note)
        )
    )
    returning id into v_ledger_id;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'inventory',
        p_variant_id,
        case when p_event_type = 'receipt' then 'inventory_receipt' else 'inventory_adjustment' end,
        p_actor_id,
        'inventory',
        jsonb_build_object(
            'warehouse_id', p_warehouse_id,
            'variant_id', p_variant_id,
            'on_hand', v_balance.on_hand,
            'reserved', v_balance.reserved,
            'available', v_balance.on_hand - v_balance.reserved
        ),
        jsonb_build_object(
            'warehouse_id', p_warehouse_id,
            'variant_id', p_variant_id,
            'on_hand', v_balance.on_hand + p_quantity_delta,
            'reserved', v_balance.reserved,
            'available', v_balance.on_hand + p_quantity_delta - v_balance.reserved
        ),
        trim(p_note),
        'inventory_ledger',
        v_ledger_id,
        jsonb_build_object(
            'quantity_delta', p_quantity_delta,
            'event_type', p_event_type,
            'idempotency_key', p_idempotency_key
        )
    );

    return v_ledger_id;
end;
$$;

-- Update record_order_payment with audit logging
create or replace function public.record_order_payment(
    p_store_id uuid,
    p_order_id uuid,
    p_amount numeric,
    p_payment_method text,
    p_actor_id uuid,
    p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.sales_orders%rowtype;
    v_paid numeric(18, 2);
    v_payment_id uuid;
    v_existing public.payments%rowtype;
begin
    if p_amount is null or p_amount <= 0
       or p_payment_method not in ('cash', 'bank_transfer') then
        raise exception 'Invalid payment amount or method'
            using errcode = '22023';
    end if;
    if p_idempotency_key is null then
        raise exception 'Payment requires an idempotency key'
            using errcode = '22023';
    end if;

    if not exists (
        select 1 from public.store_memberships m
         where m.store_id = p_store_id and m.user_id = p_actor_id
           and m.is_active and public.user_has_store_permission(p_store_id, 'payments.manage', p_actor_id)
    ) then
        raise exception 'User is not allowed to record payments'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_idempotency_key::text));
    select * into v_existing
      from public.payments p
     where p.idempotency_key = p_idempotency_key;
    if found then
        if v_existing.order_id <> p_order_id
           or v_existing.amount <> p_amount
           or v_existing.payment_method <> p_payment_method
           or not exists (
               select 1 from public.sales_orders o
                where o.id = v_existing.order_id and o.store_id = p_store_id
           ) then
            raise exception 'Idempotency key was reused with different payment data'
                using errcode = '23505';
        end if;
        return v_existing.id;
    end if;

    select * into v_order
      from public.sales_orders o
     where o.id = p_order_id and o.store_id = p_store_id
     for update;
    if not found or v_order.status not in ('confirmed', 'fulfilled') then
        raise exception 'Order is not available for payment'
            using errcode = '55000';
    end if;

    select coalesce(sum(p.amount), 0) into v_paid
      from public.payments p
     where p.order_id = p_order_id and p.status = 'succeeded';

    if v_paid + p_amount > v_order.total_amount then
        raise exception 'Payment exceeds the remaining order balance'
            using errcode = '23514';
    end if;

    insert into public.payments (
        order_id, provider, amount, currency, status, payment_method,
        received_by, idempotency_key
    )
    values (
        p_order_id, 'manual', p_amount, v_order.currency, 'succeeded',
        p_payment_method, p_actor_id, p_idempotency_key
    )
    returning id into v_payment_id;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after, reason, reference_type, reference_id, metadata
    )
    values (
        p_store_id,
        'payment',
        v_payment_id,
        'payment_recorded',
        p_actor_id,
        'pos',
        jsonb_build_object(
            'paid_so_far', v_paid,
            'order_total', v_order.total_amount,
            'remaining_balance', v_order.total_amount - v_paid
        ),
        jsonb_build_object(
            'amount', p_amount,
            'total_paid', v_paid + p_amount,
            'order_total', v_order.total_amount,
            'remaining_balance', v_order.total_amount - (v_paid + p_amount),
            'payment_method', p_payment_method
        ),
        'Ghi nhận thanh toán bổ sung cho đơn hàng ' || v_order.order_number,
        'sales_orders',
        p_order_id,
        jsonb_build_object('idempotency_key', p_idempotency_key)
    );

    return v_payment_id;
end;
$$;

commit;
