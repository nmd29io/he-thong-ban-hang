begin;

alter table public.stores
    add column storefront_warehouse_id uuid;

with storefront_location as (
    select s.id as store_id, w.id as warehouse_id
      from public.stores s
      join public.warehouses w on w.store_id = s.id
     where s.is_active and w.is_active
     order by s.created_at, w.created_at
     limit 1
)
update public.stores s
   set storefront_warehouse_id = location.warehouse_id
  from storefront_location location
 where s.id = location.store_id;

alter table public.stores
    add constraint stores_storefront_warehouse_fk
    foreign key (storefront_warehouse_id, id)
    references public.warehouses (id, store_id);

create unique index stores_single_storefront_location_idx
    on public.stores ((true))
    where storefront_warehouse_id is not null;

alter table public.audit_events
    drop constraint if exists audit_events_entity_type_check;

alter table public.audit_events
    add constraint audit_events_entity_type_check
    check (entity_type in (
        'order', 'inventory', 'membership', 'payment', 'product', 'store'
    ));

drop policy if exists "members can read audit events" on public.audit_events;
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
            or (entity_type in ('membership', 'store')
                and public.user_has_store_permission(store_id, 'members.manage'))
        )
    );

create or replace function public.create_store_with_warehouse(
    p_store_code text,
    p_store_name text,
    p_warehouse_code text,
    p_warehouse_name text,
    p_make_storefront boolean default false
)
returns table (store_id uuid, warehouse_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor_id uuid := auth.uid();
    v_store_id uuid;
    v_warehouse_id uuid;
    v_current_store_id uuid;
begin
    if v_actor_id is null or not public.user_has_any_store_role(array['owner']) then
        raise exception 'Only store owners can create stores'
            using errcode = '42501';
    end if;

    if p_store_code is null
       or length(trim(p_store_code)) not between 2 and 40
       or trim(p_store_code) !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$'
       or p_store_name is null
       or length(trim(p_store_name)) not between 1 and 120
       or p_warehouse_code is null
       or length(trim(p_warehouse_code)) not between 2 and 40
       or trim(p_warehouse_code) !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$'
       or p_warehouse_name is null
       or length(trim(p_warehouse_name)) not between 1 and 120 then
        raise exception 'Store and warehouse details are invalid'
            using errcode = '22023';
    end if;

    insert into public.stores (code, name)
    values (upper(trim(p_store_code)), trim(p_store_name))
    returning id into v_store_id;

    insert into public.warehouses (store_id, code, name)
    values (v_store_id, upper(trim(p_warehouse_code)), trim(p_warehouse_name))
    returning id into v_warehouse_id;

    insert into public.store_memberships (
        store_id, user_id, role, permissions, is_active
    )
    values (
        v_store_id, v_actor_id, 'owner',
        public.role_permission_preset('owner'), true
    );

    if p_make_storefront then
        perform pg_advisory_xact_lock(hashtext('storefront-location'));

        select s.id
          into v_current_store_id
          from public.stores s
         where s.storefront_warehouse_id is not null
         for update;

        if v_current_store_id is not null
           and not public.user_has_store_role(v_current_store_id, array['owner']) then
            raise exception 'Only the current storefront owner can change its location'
                using errcode = '42501';
        end if;

        update public.stores
           set storefront_warehouse_id = null
         where storefront_warehouse_id is not null;

        update public.stores
           set storefront_warehouse_id = v_warehouse_id
         where id = v_store_id;
    end if;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source, state_after
    )
    values (
        v_store_id, 'store', v_store_id, 'store.created', v_actor_id, 'members',
        jsonb_build_object(
            'code', upper(trim(p_store_code)),
            'name', trim(p_store_name),
            'warehouse_id', v_warehouse_id,
            'warehouse_code', upper(trim(p_warehouse_code)),
            'warehouse_name', trim(p_warehouse_name),
            'storefront', p_make_storefront
        )
    );

    return query select v_store_id, v_warehouse_id;
end;
$$;

create or replace function public.set_storefront_location(
    p_store_id uuid,
    p_warehouse_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_actor_id uuid := auth.uid();
    v_previous_store_id uuid;
    v_previous_warehouse_id uuid;
begin
    if v_actor_id is null
       or not public.user_has_store_role(p_store_id, array['owner']) then
        raise exception 'Only store owners can configure the storefront'
            using errcode = '42501';
    end if;

    if not exists (
        select 1
          from public.stores s
          join public.warehouses w
            on w.id = p_warehouse_id
           and w.store_id = s.id
         where s.id = p_store_id
           and s.is_active
           and w.is_active
    ) then
        raise exception 'The selected store and active warehouse do not match'
            using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtext('storefront-location'));

    select s.id, s.storefront_warehouse_id
      into v_previous_store_id, v_previous_warehouse_id
      from public.stores s
     where s.storefront_warehouse_id is not null
     for update;

    if v_previous_store_id is not null
       and not public.user_has_store_role(v_previous_store_id, array['owner']) then
        raise exception 'Only the current storefront owner can change its location'
            using errcode = '42501';
    end if;

    update public.stores
       set storefront_warehouse_id = null
     where storefront_warehouse_id is not null;

    update public.stores
       set storefront_warehouse_id = p_warehouse_id
     where id = p_store_id;

    insert into public.audit_events (
        store_id, entity_type, entity_id, action, actor_id, source,
        state_before, state_after
    )
    values (
        p_store_id, 'store', p_store_id, 'storefront.location_set',
        v_actor_id, 'members',
        case
            when v_previous_store_id is null then null
            else jsonb_build_object(
                'store_id', v_previous_store_id,
                'warehouse_id', v_previous_warehouse_id
            )
        end,
        jsonb_build_object(
            'store_id', p_store_id,
            'warehouse_id', p_warehouse_id
        )
    );
end;
$$;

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

    perform 1
      from public.stores s
      join public.warehouses w
        on w.id = p_warehouse_id
       and w.store_id = s.id
     where s.id = p_store_id
       and s.storefront_warehouse_id = p_warehouse_id
       and s.is_active
       and w.is_active
     for share of s, w;

    if not found and not exists (
        select 1
          from public.sales_orders o
         where o.idempotency_key = p_idempotency_key
           and o.created_by = p_user_id
           and o.store_id = p_store_id
           and o.warehouse_id = p_warehouse_id
    ) then
        raise exception 'The configured online store location has changed'
            using errcode = '22023';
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

revoke all on function public.create_store_with_warehouse(text, text, text, text, boolean)
    from public, anon;
grant execute on function public.create_store_with_warehouse(text, text, text, text, boolean)
    to authenticated;

revoke all on function public.set_storefront_location(uuid, uuid)
    from public, anon;
grant execute on function public.set_storefront_location(uuid, uuid)
    to authenticated;

commit;
