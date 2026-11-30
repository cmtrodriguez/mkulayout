alter table public.sec_meets
  drop constraint if exists sec_meets_kind_check;

alter table public.sec_meets
  add constraint sec_meets_kind_check
  check (kind in ('f2f', 'asynchronous', 'hybrid', 'online'));

drop policy if exists "Allow leads to update sec_meets" on public.sec_meets;

create policy "Allow leads to update sec_meets"
  on public.sec_meets for update to authenticated
  using (public.is_secmeet_lead())
  with check (public.is_secmeet_lead());
