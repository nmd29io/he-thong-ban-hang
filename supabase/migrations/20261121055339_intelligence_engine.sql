begin;

-- ============================================================================
-- 1. TIME MACHINE: Reconstruct inventory at any point in time
-- ============================================================================
create or replace function public.get_inventory_as_of(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_as_of timestamptz
)
returns table (
    variant_id uuid,
    sku text,
    product_name text,
    variant_name text,
    current_on_hand bigint,
    historical_on_hand bigint,
    difference bigint,
    unit_price numeric,
    historical_value numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not (
        public.user_has_store_permission(p_store_id, 'inventory.read')
        or public.user_has_store_permission(p_store_id, 'reports.read')
    ) then
        raise exception 'User is not allowed to read inventory'
            using errcode = '42501';
    end if;

    if not exists (
        select 1 from public.warehouses w
         where w.id = p_warehouse_id and w.store_id = p_store_id and w.is_active
    ) then
        raise exception 'Warehouse not found or inactive'
            using errcode = '23503';
    end if;

    return query
    with movements_after as (
        select
            l.variant_id,
            coalesce(sum(l.quantity_delta), 0)::bigint as delta_after
          from public.inventory_ledger l
         where l.warehouse_id = p_warehouse_id
           and l.created_at > p_as_of
         group by l.variant_id
    )
    select
        b.variant_id,
        v.sku,
        p.name as product_name,
        coalesce(v.variant_name, '') as variant_name,
        b.on_hand as current_on_hand,
        (b.on_hand - coalesce(m.delta_after, 0))::bigint as historical_on_hand,
        (coalesce(m.delta_after, 0))::bigint as difference,
        v.unit_price,
        ((b.on_hand - coalesce(m.delta_after, 0)) * v.unit_price)::numeric as historical_value
      from public.inventory_balances b
      join public.product_variants v on v.id = b.variant_id
      join public.products p on p.id = v.product_id
      left join movements_after m on m.variant_id = b.variant_id
     where b.warehouse_id = p_warehouse_id
     order by p.name, v.sku;
end;
$$;

revoke all on function public.get_inventory_as_of(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.get_inventory_as_of(uuid, uuid, timestamptz) to authenticated;

-- ============================================================================
-- 2. DATA GENEALOGY: Trace the causal chain behind any SKU balance
-- ============================================================================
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
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = p_variant_id;

    if not found then
        raise exception 'Product variant not found' using errcode = '23503';
    end if;

    select coalesce(b.on_hand, 0), coalesce(b.reserved, 0)
      into v_on_hand, v_reserved
      from public.inventory_balances b
     where b.warehouse_id = p_warehouse_id and b.variant_id = p_variant_id;

    select
        coalesce(sum(case when event_type = 'receipt' then quantity_delta else 0 end), 0),
        coalesce(sum(case when event_type = 'sale' then abs(quantity_delta) else 0 end), 0),
        coalesce(sum(case when event_type = 'adjustment' then quantity_delta else 0 end), 0),
        count(*)
      into v_total_received, v_total_sold, v_total_adjusted, v_ledger_count
      from public.inventory_ledger
     where warehouse_id = p_warehouse_id and variant_id = p_variant_id;

    select count(*), coalesce(sum(quantity), 0)
      into v_active_res_count, v_active_res_qty
      from public.inventory_reservations
     where warehouse_id = p_warehouse_id and variant_id = p_variant_id and status = 'active';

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
          select * from public.inventory_ledger
           where warehouse_id = p_warehouse_id and variant_id = p_variant_id
           order by created_at desc
           limit 30
      ) l;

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

-- ============================================================================
-- 3. INVENTORY DETECTIVE: Scan risks and anomalies
-- ============================================================================
create or replace function public.detect_inventory_anomalies(
    p_store_id uuid,
    p_warehouse_id uuid
)
returns table (
    anomaly_id text,
    anomaly_type text,
    severity text,
    title text,
    description text,
    entity_id uuid,
    metadata jsonb,
    suggested_action text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_rec record;
begin
    if not (
        public.user_has_store_permission(p_store_id, 'inventory.read')
        or public.user_has_store_permission(p_store_id, 'reports.read')
    ) then
        raise exception 'User is not allowed to read inventory'
            using errcode = '42501';
    end if;

    -- 1. Zombie Reservations
    for v_rec in
        select
            r.id as res_id,
            o.id as order_id,
            o.order_number,
            o.sales_channel,
            o.status as order_status,
            o.created_at as order_created_at,
            r.quantity,
            v.sku,
            p.name as product_name,
            extract(day from (now() - o.created_at))::int as days_held
          from public.inventory_reservations r
          join public.sales_orders o on o.id = r.order_id
          join public.product_variants v on v.id = r.variant_id
          join public.products p on p.id = v.product_id
         where r.warehouse_id = p_warehouse_id
           and r.status = 'active'
           and (
               (o.status = 'pending_confirmation' and o.created_at < now() - interval '2 days')
               or
               (o.status = 'confirmed' and o.created_at < now() - interval '7 days')
           )
    loop
        return query select
            'zombie-' || v_rec.res_id::text,
            'zombie_reservation'::text,
            case when v_rec.days_held > 5 then 'critical'::text else 'warning'::text end,
            'Tồn kho bị giam giữ bởi đơn chưa giao (' || v_rec.order_number || ')'::text,
            ('SKU ' || v_rec.sku || ' (' || v_rec.product_name || ') đang bị giữ ' || v_rec.quantity
                || ' cái suốt ' || v_rec.days_held || ' ngày bởi đơn ' || v_rec.order_number
                || ' (Kênh: ' || v_rec.sales_channel || ', Trạng thái: ' || v_rec.order_status || ').')::text,
            v_rec.order_id,
            jsonb_build_object(
                'reservation_id', v_rec.res_id,
                'order_id', v_rec.order_id,
                'order_number', v_rec.order_number,
                'sku', v_rec.sku,
                'quantity', v_rec.quantity,
                'days_held', v_rec.days_held
            ),
            'Xác nhận giao hàng ngay hoặc bấm Hủy đơn để giải phóng tồn khả dụng cho khách khác.'::text;
    end loop;

    -- 2. Negative Adjustments / Shrinkage Risk
    for v_rec in
        select
            l.variant_id,
            v.sku,
            p.name as product_name,
            count(*) as adjust_count,
            sum(abs(l.quantity_delta)) as total_lost,
            jsonb_agg(jsonb_build_object('delta', l.quantity_delta, 'note', l.metadata ->> 'note', 'time', l.created_at)) as logs
          from public.inventory_ledger l
          join public.product_variants v on v.id = l.variant_id
          join public.products p on p.id = v.product_id
         where l.warehouse_id = p_warehouse_id
           and l.event_type = 'adjustment'
           and l.quantity_delta < 0
           and l.created_at >= now() - interval '30 days'
         group by l.variant_id, v.sku, p.name
        having count(*) >= 2 or sum(abs(l.quantity_delta)) >= 5
    loop
        return query select
            'shrinkage-' || v_rec.variant_id::text,
            'shrinkage_risk'::text,
            'warning'::text,
            'Cảnh báo hao hụt / thất thoát kiểm kê: ' || v_rec.sku::text,
            ('Sản phẩm ' || v_rec.product_name || ' (' || v_rec.sku || ') đã bị điều chỉnh giảm '
                || v_rec.adjust_count || ' lần trong 30 ngày qua (tổng hao hụt: -' || v_rec.total_lost
                || ' cái). Cần rà soát quy trình kho.')::text,
            v_rec.variant_id,
            jsonb_build_object(
                'sku', v_rec.sku,
                'adjust_count', v_rec.adjust_count,
                'total_lost', v_rec.total_lost,
                'logs', v_rec.logs
            ),
            'Thực hiện kiểm kê đối chiếu đột xuất và xác minh lại biên bản điều chỉnh.'::text;
    end loop;

    -- 3. Imminent Stockout Risk
    for v_rec in
        with sales_velocity as (
            select
                i.variant_id,
                coalesce(sum(i.quantity), 0)::numeric / 30.0 as daily_velocity
              from public.sales_order_items i
              join public.sales_orders o on o.id = i.order_id
             where o.store_id = p_store_id
               and o.status in ('confirmed', 'fulfilled')
               and o.created_at >= now() - interval '30 days'
             group by i.variant_id
        )
        select
            b.variant_id,
            v.sku,
            p.name as product_name,
            b.on_hand - b.reserved as available_stock,
            round(sv.daily_velocity, 2) as daily_rate,
            round((b.on_hand - b.reserved) / nullif(sv.daily_velocity, 0), 1) as days_remaining
          from public.inventory_balances b
          join public.product_variants v on v.id = b.variant_id
          join public.products p on p.id = v.product_id
          join sales_velocity sv on sv.variant_id = b.variant_id
         where b.warehouse_id = p_warehouse_id
           and sv.daily_velocity > 0
           and (b.on_hand - b.reserved) / sv.daily_velocity <= 3.0
    loop
        return query select
            'stockout-' || v_rec.variant_id::text,
            'stockout_risk'::text,
            case when v_rec.days_remaining <= 1.0 then 'critical'::text else 'warning'::text end,
            'Nguy cơ đứt hàng khẩn cấp: ' || v_rec.sku::text,
            ('Sản phẩm ' || v_rec.product_name || ' (' || v_rec.sku || ') hiện chỉ còn '
                || v_rec.available_stock || ' cái khả dụng. Tốc độ bán: ' || v_rec.daily_rate
                || ' cái/ngày. Dự kiến sẽ hết sạch hàng trong ' || coalesce(v_rec.days_remaining::text, '0')
                || ' ngày tới.')::text,
            v_rec.variant_id,
            jsonb_build_object(
                'sku', v_rec.sku,
                'available_stock', v_rec.available_stock,
                'daily_rate', v_rec.daily_rate,
                'days_remaining', v_rec.days_remaining
            ),
            'Tạo ngay phiếu đặt hàng / nhập kho bổ sung từ nhà cung cấp.'::text;
    end loop;
end;
$$;

revoke all on function public.detect_inventory_anomalies(uuid, uuid) from public, anon;
grant execute on function public.detect_inventory_anomalies(uuid, uuid) to authenticated;

-- ============================================================================
-- 4. SCENARIO SIMULATOR: What-If simulation engine
-- ============================================================================
create or replace function public.simulate_inventory_scenario(
    p_store_id uuid,
    p_warehouse_id uuid,
    p_scenario_type text,
    p_params jsonb default '{}'::jsonb
)
returns table (
    variant_id uuid,
    sku text,
    product_name text,
    current_available bigint,
    projected_daily_demand numeric,
    days_until_stockout numeric,
    is_stockout_risk boolean,
    potential_lost_revenue numeric,
    suggested_buffer_qty bigint,
    insights text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_surge_pct numeric := coalesce((p_params ->> 'surge_pct')::numeric, 50.0);
    v_delay_days numeric := coalesce((p_params ->> 'delay_days')::numeric, 7.0);
    v_horizon_days numeric := coalesce((p_params ->> 'horizon_days')::numeric, 14.0);
begin
    if not (
        public.user_has_store_permission(p_store_id, 'inventory.read')
        or public.user_has_store_permission(p_store_id, 'reports.read')
    ) then
        raise exception 'User is not allowed to simulate scenarios'
            using errcode = '42501';
    end if;

    return query
    with sales_history as (
        select
            i.variant_id,
            coalesce(sum(i.quantity), 0)::numeric / 30.0 as base_daily_velocity
          from public.sales_order_items i
          join public.sales_orders o on o.id = i.order_id
         where o.store_id = p_store_id
           and o.status in ('confirmed', 'fulfilled')
           and o.created_at >= now() - interval '30 days'
         group by i.variant_id
    ),
    simulated as (
        select
            b.variant_id,
            v.sku,
            p.name as product_name,
            v.unit_price,
            (b.on_hand - b.reserved)::bigint as avail_stock,
            case
                when p_scenario_type = 'demand_surge' then
                    coalesce(sh.base_daily_velocity, 0.2) * (1.0 + (v_surge_pct / 100.0))
                when p_scenario_type = 'supplier_delay' then
                    coalesce(sh.base_daily_velocity, 0.2)
                else
                    coalesce(sh.base_daily_velocity, 0.2) * 1.2
            end as sim_demand
          from public.inventory_balances b
          join public.product_variants v on v.id = b.variant_id
          join public.products p on p.id = v.product_id
          left join sales_history sh on sh.variant_id = b.variant_id
         where b.warehouse_id = p_warehouse_id
    )
    select
        s.variant_id,
        s.sku,
        s.product_name,
        s.avail_stock,
        round(s.sim_demand, 2) as projected_daily_demand,
        case
            when s.sim_demand <= 0 then 999.0
            else round(s.avail_stock / s.sim_demand, 1)
        end as days_until_stockout,
        case
            when p_scenario_type = 'supplier_delay' then
                (s.avail_stock / nullif(s.sim_demand, 0)) <= v_delay_days
            else
                (s.avail_stock / nullif(s.sim_demand, 0)) <= v_horizon_days
        end as is_stockout_risk,
        case
            when (s.avail_stock / nullif(s.sim_demand, 0)) < v_horizon_days then
                greatest(0, ((v_horizon_days * s.sim_demand) - s.avail_stock) * s.unit_price)
            else 0
        end::numeric as potential_lost_revenue,
        case
            when (s.avail_stock / nullif(s.sim_demand, 0)) < v_horizon_days then
                ceil(greatest(0, (v_horizon_days * s.sim_demand) - s.avail_stock))::bigint
            else 0::bigint
        end as suggested_buffer_qty,
        case
            when p_scenario_type = 'demand_surge' then
                'Nếu nhu cầu tăng ' || v_surge_pct || '%, sản phẩm sẽ hết hàng sau '
                || round(s.avail_stock / nullif(s.sim_demand, 0), 1) || ' ngày. Cần dự phòng thêm '
                || ceil(greatest(0, (v_horizon_days * s.sim_demand) - s.avail_stock)) || ' cái.'
            when p_scenario_type = 'supplier_delay' then
                'Nếu NCC giao trễ ' || v_delay_days || ' ngày, kho '
                || case when (s.avail_stock / nullif(s.sim_demand, 0)) <= v_delay_days then 'SẼ BỊ ĐỨT HÀNG' else 'vẫn an toàn' end
                || ' (Tồn duy trì được ' || round(s.avail_stock / nullif(s.sim_demand, 0), 1) || ' ngày).'
            else
                'Mô phỏng chu kỳ tồn kho an toàn.'
        end as insights
      from simulated s
     order by (s.avail_stock / nullif(s.sim_demand, 0)) asc, s.sku;
end;
$$;

revoke all on function public.simulate_inventory_scenario(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.simulate_inventory_scenario(uuid, uuid, text, jsonb) to authenticated;

-- ============================================================================
-- 5. BUSINESS COPILOT: Grounded recommendations
-- ============================================================================
create or replace function public.get_business_copilot_insights(
    p_store_id uuid,
    p_warehouse_id uuid
)
returns table (
    category text,
    priority text,
    title text,
    metrics text,
    recommended_action text,
    entity_id uuid,
    payload jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_rec record;
begin
    if not (
        public.user_has_store_permission(p_store_id, 'reports.read')
        or public.user_has_store_permission(p_store_id, 'sales.create')
    ) then
        raise exception 'User is not allowed to view copilot insights'
            using errcode = '42501';
    end if;

    -- 1. Reorder Suggestions
    for v_rec in
        with velocity as (
            select
                i.variant_id,
                sum(i.quantity)::numeric / 30.0 as daily_rate,
                sum(i.quantity) as sold_30d
              from public.sales_order_items i
              join public.sales_orders o on o.id = i.order_id
             where o.store_id = p_store_id
               and o.status in ('confirmed', 'fulfilled')
               and o.created_at >= now() - interval '30 days'
             group by i.variant_id
        )
        select
            b.variant_id,
            v.sku,
            p.name as product_name,
            v.unit_price,
            b.on_hand - b.reserved as available_stock,
            round(vel.daily_rate, 2) as daily_rate,
            round((b.on_hand - b.reserved) / nullif(vel.daily_rate, 0), 1) as days_remaining,
            ceil(vel.daily_rate * 21)::bigint as suggested_reorder_qty
          from public.inventory_balances b
          join public.product_variants v on v.id = b.variant_id
          join public.products p on p.id = v.product_id
          join velocity vel on vel.variant_id = b.variant_id
         where b.warehouse_id = p_warehouse_id
           and vel.daily_rate > 0
           and (b.on_hand - b.reserved) / vel.daily_rate <= 7.0
         order by (b.on_hand - b.reserved) / vel.daily_rate asc
         limit 5
    loop
        return query select
            'reorder'::text,
            'high'::text,
            'Đề xuất nhập hàng bổ sung: ' || v_rec.sku::text,
            ('Còn đủ ' || v_rec.days_remaining || ' ngày bán (Tồn: ' || v_rec.available_stock || ' cái, Bán: ' || v_rec.daily_rate || ' cái/ngày)')::text,
            ('Đề xuất đặt hàng ' || v_rec.suggested_reorder_qty || ' cái từ nhà cung cấp để duy trì 3 tuần bán hàng an toàn.')::text,
            v_rec.variant_id,
            jsonb_build_object(
                'sku', v_rec.sku,
                'suggested_qty', v_rec.suggested_reorder_qty,
                'days_remaining', v_rec.days_remaining,
                'estimated_capital', v_rec.suggested_reorder_qty * v_rec.unit_price
            );
    end loop;

    -- 2. Dead Stock Scanner (> 60 days no sales)
    for v_rec in
        with active_sales as (
            select distinct i.variant_id
              from public.sales_order_items i
              join public.sales_orders o on o.id = i.order_id
             where o.store_id = p_store_id
               and o.created_at >= now() - interval '60 days'
        )
        select
            b.variant_id,
            v.sku,
            p.name as product_name,
            b.on_hand,
            v.unit_price,
            (b.on_hand * v.unit_price)::numeric as trapped_capital
          from public.inventory_balances b
          join public.product_variants v on v.id = b.variant_id
          join public.products p on p.id = v.product_id
          left join active_sales s on s.variant_id = b.variant_id
         where b.warehouse_id = p_warehouse_id
           and b.on_hand > 5
           and s.variant_id is null
         order by (b.on_hand * v.unit_price) desc
         limit 5
    loop
        return query select
            'dead_stock'::text,
            'medium'::text,
            'Hàng đọng vốn không phát sinh đơn 60 ngày: ' || v_rec.sku::text,
            ('Tồn đọng: ' || v_rec.on_hand || ' cái, Vốn đang kẹt: ' || v_rec.trapped_capital || ' đ')::text,
            'Đề xuất tạo chương trình xả kho giảm giá 15-20% hoặc combo khuyến mãi để thu hồi vốn lưu động.'::text,
            v_rec.variant_id,
            jsonb_build_object(
                'sku', v_rec.sku,
                'on_hand', v_rec.on_hand,
                'trapped_capital', v_rec.trapped_capital
            );
    end loop;

    -- 3. Uncollected Revenue
    for v_rec in
        with paid_sum as (
            select
                p.order_id,
                coalesce(sum(p.amount), 0)::numeric as total_paid
              from public.payments p
             where p.status = 'succeeded'
             group by p.order_id
        )
        select
            o.id as order_id,
            o.order_number,
            o.total_amount,
            coalesce(ps.total_paid, 0)::numeric as paid_amount,
            (o.total_amount - coalesce(ps.total_paid, 0))::numeric as unpaid_balance,
            extract(day from (now() - o.created_at))::int as days_outstanding
          from public.sales_orders o
          left join paid_sum ps on ps.order_id = o.id
         where o.store_id = p_store_id
           and o.status in ('confirmed', 'fulfilled')
           and (o.total_amount - coalesce(ps.total_paid, 0)) > 0
         order by (o.total_amount - coalesce(ps.total_paid, 0)) desc
         limit 5
    loop
        return query select
            'uncollected_revenue'::text,
            'high'::text,
            'Công nợ đơn hàng chưa thu: ' || v_rec.order_number::text,
            ('Chưa thu: ' || v_rec.unpaid_balance || ' đ / ' || v_rec.total_amount || ' đ (' || v_rec.days_outstanding || ' ngày)')::text,
            'Ghi nhận thanh toán bổ sung hoặc liên hệ khách hàng để đối soát.'::text,
            v_rec.order_id,
            jsonb_build_object(
                'order_number', v_rec.order_number,
                'unpaid_balance', v_rec.unpaid_balance,
                'days_outstanding', v_rec.days_outstanding
            );
    end loop;
end;
$$;

revoke all on function public.get_business_copilot_insights(uuid, uuid) from public, anon;
grant execute on function public.get_business_copilot_insights(uuid, uuid) to authenticated;

-- ============================================================================
-- 6. INVENTORY FIREWALL: Enforce policies & auto-quarantine
-- ============================================================================
create or replace function public.firewall_release_zombie_reservations(
    p_store_id uuid,
    p_order_id uuid,
    p_actor_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.sales_orders%rowtype;
begin
    if not exists (
        select 1 from public.store_memberships m
         where m.store_id = p_store_id and m.user_id = p_actor_id
           and m.is_active and public.user_has_store_permission(p_store_id, 'orders.manage', p_actor_id)
    ) then
        raise exception 'User is not allowed to manage reservations'
            using errcode = '42501';
    end if;

    select * into v_order from public.sales_orders o
     where o.id = p_order_id and o.store_id = p_store_id;

    if not found then
        raise exception 'Order does not belong to this store'
            using errcode = 'P0002';
    end if;

    perform public.cancel_sales_order(p_store_id, p_order_id, p_actor_id);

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
        'system',
        jsonb_build_object('status', v_order.status),
        jsonb_build_object('status', 'cancelled'),
        'Inventory Firewall: Tự động giải phóng tồn kho bị giam giữ bởi đơn zombie',
        'sales_orders',
        p_order_id,
        jsonb_build_object('firewall_action', 'release_zombie', 'order_number', v_order.order_number)
    );

    return 'Đã giải phóng thành công tồn kho giam giữ bởi đơn ' || v_order.order_number;
end;
$$;

revoke all on function public.firewall_release_zombie_reservations(uuid, uuid, uuid) from public, anon;
grant execute on function public.firewall_release_zombie_reservations(uuid, uuid, uuid) to authenticated;

commit;
