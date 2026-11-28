-- ════════════════════════════════════════════════════════════════════════
-- Row-level security. Default deny on every table; explicit policies below.
-- service_role (server workers, webhooks) bypasses RLS by design.
-- ════════════════════════════════════════════════════════════════════════

do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('alter table public.%I force row level security', t.tablename);
  end loop;
end $$;

-- ── organizations / members ────────────────────────────────────────────
-- Creator of a brand-new org (no members yet) may claim ownership exactly once.
create or replace function private.can_bootstrap_owner(target_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.organizations o where o.id = target_org and o.created_by = auth.uid())
     and not exists (select 1 from public.org_members m where m.org_id = target_org);
$$;
grant execute on function private.can_bootstrap_owner(uuid) to authenticated;

-- Preferred path for apps: atomic RPC that creates a business org + owner membership.
create or replace function public.create_business_org(p_name text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.organizations (name, kind, created_by) values (p_name, 'business', auth.uid()) returning id into new_id;
  insert into public.org_members (org_id, user_id, role) values (new_id, auth.uid(), 'owner');
  perform public.log_audit(new_id, 'org.create', 'organizations', new_id::text, jsonb_build_object('name', p_name));
  return new_id;
end $$;
grant execute on function public.create_business_org(text) to authenticated;

create policy org_select on public.organizations for select to authenticated using (private.is_member(id));
create policy org_insert on public.organizations for insert to authenticated with check (created_by = auth.uid());
create policy org_update on public.organizations for update to authenticated using (private.has_role(id, array['owner']::public.app_role[])) with check (private.has_role(id, array['owner']::public.app_role[]));
create policy org_delete on public.organizations for delete to authenticated using (private.has_role(id, array['owner']::public.app_role[]) and kind = 'business');

-- Creator of a brand-new business org may add themselves as owner (bootstrap), admins manage others.
create policy members_select on public.org_members for select to authenticated using (private.is_member(org_id));
create policy members_insert on public.org_members for insert to authenticated with check (
  private.is_admin(org_id)
  or (user_id = auth.uid() and role = 'owner' and private.can_bootstrap_owner(org_id))
);
create policy members_update on public.org_members for update to authenticated
  using (private.is_admin(org_id) and role <> 'owner') with check (private.is_admin(org_id) and role <> 'owner');
create policy members_delete on public.org_members for delete to authenticated
  using ((private.is_admin(org_id) and role <> 'owner') or (user_id = auth.uid() and role <> 'owner'));

create policy invitations_all on public.org_invitations for all to authenticated using (private.is_admin(org_id)) with check (private.is_admin(org_id));
create policy role_perms_select on public.role_permissions for select to authenticated using (private.is_member(org_id));
create policy role_perms_write on public.role_permissions for all to authenticated using (private.has_role(org_id, array['owner']::public.app_role[])) with check (private.has_role(org_id, array['owner']::public.app_role[]));

-- Team directory without exposing colleagues' private profile/preferences rows.
create or replace function public.org_member_directory(p_org uuid)
returns table (user_id uuid, display_name text, email text, role public.app_role)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.user_id, p.display_name, u.email::text, m.role
  from public.org_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.org_id = p_org and private.is_member(p_org)
  order by m.created_at;
$$;
grant execute on function public.org_member_directory(uuid) to authenticated;

-- ── profiles / preferences (self only) ─────────────────────────────────
create policy profiles_self_select on public.profiles for select to authenticated using (id = auth.uid() or private.is_platform_admin());
create policy profiles_self_update on public.profiles for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and is_platform_admin = (select p.is_platform_admin from public.profiles p where p.id = auth.uid()));
create policy prefs_self on public.user_preferences for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_self on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── shared catalog (read: all signed-in; write: platform admins) ───────
create policy categories_read on public.product_categories for select to authenticated, anon using (enabled or private.is_platform_admin());
create policy categories_admin on public.product_categories for all to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());
create policy cat_attrs_read on public.category_attributes for select to authenticated, anon using (true);
create policy cat_attrs_admin on public.category_attributes for all to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());
create policy sources_read on public.marketplace_sources for select to authenticated, anon using (true);
create policy sources_admin on public.marketplace_sources for all to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());
create policy health_read on public.integration_health for select to authenticated using (true);
create policy plan_config_read on public.plan_config for select to authenticated, anon using (true);
create policy plan_config_admin on public.plan_config for all to authenticated using (private.is_platform_admin()) with check (private.is_platform_admin());

-- ── org-scoped business data: read = member, write = non-viewer, delete = manager+ ──
do $$ declare t text; begin
  foreach t in array array[
    'business_locations','industry_profiles','product_identifications','product_valuations',
    'deal_analyses','deal_scores','custom_scoring_models','saved_searches','watchlist_items',
    'suppliers','customers','customer_inquiries','inventory_items','custom_field_definitions',
    'expenses','transactions','purchase_requests']
  loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (private.is_member(org_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (private.can_write(org_id))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (private.can_write(org_id)) with check (private.can_write(org_id))', t);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (private.can_manage(org_id))', t);
  end loop;
end $$;

-- Per-user rows inside an org: users only see & edit their own saved searches, watchlist and industry profiles.
drop policy saved_searches_select on public.saved_searches;
create policy saved_searches_select on public.saved_searches for select to authenticated using (private.is_member(org_id) and (user_id = auth.uid() or private.can_manage(org_id)));
drop policy saved_searches_update on public.saved_searches;
create policy saved_searches_update on public.saved_searches for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and private.is_member(org_id));
drop policy saved_searches_insert on public.saved_searches;
create policy saved_searches_insert on public.saved_searches for insert to authenticated with check (user_id = auth.uid() and private.can_write(org_id));
drop policy saved_searches_delete on public.saved_searches;
create policy saved_searches_delete on public.saved_searches for delete to authenticated using (user_id = auth.uid() or private.can_manage(org_id));

drop policy watchlist_items_select on public.watchlist_items;
create policy watchlist_items_select on public.watchlist_items for select to authenticated using (user_id = auth.uid() and private.is_member(org_id));
drop policy watchlist_items_insert on public.watchlist_items;
create policy watchlist_items_insert on public.watchlist_items for insert to authenticated with check (user_id = auth.uid() and private.is_member(org_id));
drop policy watchlist_items_delete on public.watchlist_items;
create policy watchlist_items_delete on public.watchlist_items for delete to authenticated using (user_id = auth.uid());

-- Purchase approvals: only approver roles may set a decision.
drop policy purchase_requests_update on public.purchase_requests;
create policy purchase_requests_update on public.purchase_requests for update to authenticated
  using (private.can_manage(org_id) or (requested_by = auth.uid() and status = 'pending'))
  with check (private.can_manage(org_id) or (requested_by = auth.uid() and status in ('pending','cancelled')));

-- ── listings & comps: shared (org_id null) readable; private per org ──
create policy listings_select on public.listings for select to authenticated using (org_id is null or private.is_member(org_id));
create policy listings_insert on public.listings for insert to authenticated with check (org_id is not null and private.can_write(org_id));
create policy listings_update on public.listings for update to authenticated using (org_id is not null and private.can_write(org_id)) with check (org_id is not null and private.can_write(org_id));
create policy listings_delete on public.listings for delete to authenticated using (org_id is not null and private.can_manage(org_id));
create policy price_history_select on public.listing_price_history for select to authenticated using (exists (select 1 from public.listings l where l.id = listing_id));

create policy comps_select on public.comparable_sales for select to authenticated using (org_id is null or private.is_member(org_id));
create policy comps_insert on public.comparable_sales for insert to authenticated with check (org_id is not null and private.can_write(org_id) and evidence <> 'verified_sale');  -- users cannot self-certify "verified"
create policy comps_delete on public.comparable_sales for delete to authenticated using (org_id is not null and private.can_manage(org_id));

create policy inventory_events_select on public.inventory_events for select to authenticated using (private.is_member(org_id));

-- ── notifications & AI: strictly per user ──────────────────────────────
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy ai_conv_self on public.ai_conversations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and private.is_member(org_id));
create policy ai_msg_self on public.ai_messages for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()));
create policy ai_memory_select on public.ai_memory for select to authenticated using (user_id = auth.uid());
create policy ai_memory_write on public.ai_memory for insert to authenticated with check (
  user_id = auth.uid() and private.is_member(org_id)
  and coalesce((select p.memory_enabled from public.profiles p where p.id = auth.uid()), false));
create policy ai_memory_update on public.ai_memory for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ai_memory_delete on public.ai_memory for delete to authenticated using (user_id = auth.uid());

-- ── billing (read: org admins; writes: service role via Stripe webhook) ──
create policy subscriptions_select on public.subscriptions for select to authenticated using (private.is_member(org_id));
create policy usage_select on public.usage_counters for select to authenticated using (private.is_member(org_id));

-- ── audit logs: read by owner/admin; inserts only via log_audit(); no update/delete ──
create policy audit_select on public.audit_logs for select to authenticated using (org_id is not null and private.is_admin(org_id));

-- background_jobs: no policies → service role only.

-- ── grants (RLS still applies) ─────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select on public.product_categories, public.category_attributes, public.marketplace_sources, public.plan_config to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.audit_logs, public.subscriptions, public.usage_counters, public.background_jobs, public.integration_health, public.inventory_events, public.listing_price_history from authenticated;
revoke select on public.background_jobs from authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.log_audit(uuid, text, text, text, jsonb), public.increment_usage(uuid, text) to authenticated;

-- ── storage bucket for uploads (screenshots/photos), private per org folder ──
-- Supabase Storage: objects are stored as <org_id>/<file>. Only org members can read/write their folder.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') and exists (select 1 from pg_tables where schemaname='storage' and tablename='buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('uploads', 'uploads', false, 10485760, array['image/png','image/jpeg','image/webp','image/heic','text/csv','application/pdf'])
    on conflict (id) do nothing;
    begin
      execute $p$create policy uploads_rw on storage.objects for all to authenticated
        using (bucket_id = 'uploads' and private.is_member(((storage.foldername(name))[1])::uuid))
        with check (bucket_id = 'uploads' and private.can_write(((storage.foldername(name))[1])::uuid))$p$;
    exception when insufficient_privilege or duplicate_object then
      raise notice 'Storage policy not created here; add it in Storage > Policies if you use uploads.';
    end;
  end if;
end $$;
