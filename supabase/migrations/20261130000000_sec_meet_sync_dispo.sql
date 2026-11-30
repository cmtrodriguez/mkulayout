-- Keep per-agenda minutes attached to their agenda item when the Editor
-- changes the agenda order.
alter table public.sec_meet_minutes
  add column if not exists agenda_sections jsonb not null default '{}'::jsonb;

-- Synchronous Dispo Check is entered by the Layout Editor or Deputy rather
-- than submitted privately by each member as in asynchronous meetings.
create table if not exists public.sec_meet_sync_dispo (
  meeting_id uuid references public.sec_meets(id) on delete cascade not null,
  member_email text not null,
  dispo jsonb not null default '{}'::jsonb,
  updated_at timestamptz default timezone('utc'::text, now()) not null,
  primary key (meeting_id, member_email)
);

alter table public.sec_meet_sync_dispo enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'sec_meet_sync_dispo'
      and policyname = 'Allow leads to read sec_meet_sync_dispo'
  ) then
    create policy "Allow leads to read sec_meet_sync_dispo"
      on public.sec_meet_sync_dispo for select to authenticated
      using (public.is_secmeet_lead());
  end if;
  if not exists (
    select 1 from pg_policies
    where tablename = 'sec_meet_sync_dispo'
      and policyname = 'Allow leads to manage sec_meet_sync_dispo'
  ) then
    create policy "Allow leads to manage sec_meet_sync_dispo"
      on public.sec_meet_sync_dispo for all to authenticated
      using (public.is_secmeet_lead())
      with check (public.is_secmeet_lead());
  end if;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.sec_meet_sync_dispo;
exception when others then null;
end $$;
