revoke update on table public.ai_conversations from public, anon, authenticated;
revoke update (title) on table public.ai_conversations from authenticated;
grant update (title) on table public.ai_conversations to authenticated;

create policy "ai_conversations: owner update title"
  on public.ai_conversations for update
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.store_memberships sm
      where sm.store_id = ai_conversations.store_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.store_memberships sm
      where sm.store_id = ai_conversations.store_id
        and sm.user_id = auth.uid()
        and sm.is_active = true
    )
  );
