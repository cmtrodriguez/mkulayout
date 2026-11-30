alter table public.sec_meet_f2f_templates
  add column if not exists button_label text not null default 'Open F2F minutes template';
