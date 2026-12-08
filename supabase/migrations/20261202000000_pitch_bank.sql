create table if not exists public.pitch_bank_entries (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null check (char_length(trim(author_name)) between 1 and 120),
  pitch text not null check (char_length(trim(pitch)) between 1 and 2000),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists pitch_bank_entries_created_at_idx
  on public.pitch_bank_entries (created_at desc);

alter table public.pitch_bank_entries enable row level security;

revoke all on public.pitch_bank_entries from public, anon, authenticated;
grant select, insert, delete on public.pitch_bank_entries to authenticated;

drop policy if exists "Layout leads can read pitch bank entries" on public.pitch_bank_entries;
create policy "Layout leads can read pitch bank entries"
  on public.pitch_bank_entries for select to authenticated
  using (public.is_secmeet_lead());

drop policy if exists "Layout members can submit pitch bank entries" on public.pitch_bank_entries;
create policy "Layout members can submit pitch bank entries"
  on public.pitch_bank_entries for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.secmeet_role() in (
      'Layout Editor',
      'Layout Deputy',
      'Layout Staffer',
      'Layout Probi',
      'Online Layout Head',
      'Layout Staff Member'
    )
  );

drop policy if exists "Layout leads can delete pitch bank entries" on public.pitch_bank_entries;
create policy "Layout leads can delete pitch bank entries"
  on public.pitch_bank_entries for delete to authenticated
  using (public.is_secmeet_lead());
