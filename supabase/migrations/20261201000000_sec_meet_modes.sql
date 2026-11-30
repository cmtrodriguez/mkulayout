-- The former synchronous meeting type is now the template-link-only F2F type.
alter table public.sec_meets
  drop constraint if exists sec_meets_kind_check;

update public.sec_meets
set kind = 'f2f'
where kind = 'synchronous';

alter table public.sec_meets
  alter column kind set default 'f2f',
  add constraint sec_meets_kind_check check (kind in ('f2f', 'asynchronous'));

-- Each F2F meeting has its own member-readable template link. Leads can edit
-- this table without gaining write access to the rest of sec_meets.
create table if not exists public.sec_meet_f2f_templates (
  meeting_id uuid primary key references public.sec_meets(id) on delete cascade,
  template_url text not null,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

insert into public.sec_meet_f2f_templates (meeting_id, template_url)
select id, 'https://docs.google.com/document/d/1jIxbYSnxb_SHBpAf6zxohQIiklMaHESkhSttNMzlJgQ/edit?usp=sharing'
from public.sec_meets
where kind = 'f2f'
on conflict (meeting_id) do nothing;

alter table public.sec_meet_f2f_templates enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'sec_meet_f2f_templates'
      and policyname = 'Allow authenticated read sec_meet_f2f_templates'
  ) then
    create policy "Allow authenticated read sec_meet_f2f_templates"
      on public.sec_meet_f2f_templates for select to authenticated using (true);
  end if;
  if not exists (
    select 1 from pg_policies
    where tablename = 'sec_meet_f2f_templates'
      and policyname = 'Allow leads to manage sec_meet_f2f_templates'
  ) then
    create policy "Allow leads to manage sec_meet_f2f_templates"
      on public.sec_meet_f2f_templates for all to authenticated
      using (public.is_secmeet_lead())
      with check (public.is_secmeet_lead());
  end if;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.sec_meet_f2f_templates;
exception when others then null;
end $$;
