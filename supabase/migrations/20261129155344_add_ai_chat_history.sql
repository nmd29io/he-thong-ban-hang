-- ============================================================
-- AI Chat History; aligned to the equivalent migration already applied in Cloud.
-- ai_conversations: one row per chat session per user per store
-- ai_messages: individual turns (user / assistant / tool_result)
-- ============================================================

create table public.ai_conversations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  store_id      uuid not null references public.stores(id) on delete cascade,
  title         text,                        -- auto-set from first user message (first 80 chars)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant', 'tool_result')),
  content         text not null,
  tool_calls_used text[],                     -- which RPCs the assistant invoked for this turn
  created_at      timestamptz not null default now()
);

-- indexes
create index ai_conversations_user_store on public.ai_conversations(user_id, store_id);
create index ai_messages_conversation    on public.ai_messages(conversation_id, created_at);

-- auto-update updated_at on ai_conversations when a message is inserted
create or replace function public.touch_conversation_updated_at()
returns trigger language plpgsql as $$
begin
  update public.ai_conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger ai_messages_touch_conversation
after insert on public.ai_messages
for each row execute function public.touch_conversation_updated_at();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.ai_conversations enable row level security;
alter table public.ai_messages       enable row level security;

-- Users see only their own conversations for stores they are members of
create policy "ai_conversations: owner select"
  on public.ai_conversations for select
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.store_memberships sm
      where sm.store_id = ai_conversations.store_id
        and sm.user_id  = auth.uid()
        and sm.is_active = true
    )
  );

create policy "ai_conversations: owner insert"
  on public.ai_conversations for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.store_memberships sm
      where sm.store_id = ai_conversations.store_id
        and sm.user_id  = auth.uid()
        and sm.is_active = true
    )
  );

create policy "ai_conversations: owner delete"
  on public.ai_conversations for delete
  using (auth.uid() = user_id);

-- Messages: accessible if the user owns the parent conversation
create policy "ai_messages: owner select"
  on public.ai_messages for select
  using (
    exists (
      select 1 from public.ai_conversations c
      where c.id = ai_messages.conversation_id
        and c.user_id = auth.uid()
    )
  );

create policy "ai_messages: owner insert"
  on public.ai_messages for insert
  with check (
    exists (
      select 1 from public.ai_conversations c
      where c.id = ai_messages.conversation_id
        and c.user_id = auth.uid()
    )
  );
