create table if not exists public.tetris_high_scores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  member_name text not null,
  score integer not null check (score > 0),
  level integer not null check (level between 1 and 10),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.tetris_high_scores enable row level security;
grant select, insert, update on public.tetris_high_scores to authenticated;

drop policy if exists "Authenticated users can read Tetris high scores" on public.tetris_high_scores;
create policy "Authenticated users can read Tetris high scores"
  on public.tetris_high_scores for select to authenticated
  using (true);

drop policy if exists "Users can insert their own Tetris high score" on public.tetris_high_scores;
create policy "Users can insert their own Tetris high score"
  on public.tetris_high_scores for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own Tetris high score" on public.tetris_high_scores;
create policy "Users can update their own Tetris high score"
  on public.tetris_high_scores for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.submit_tetris_high_score(
  p_member_name text,
  p_score integer,
  p_level integer
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to save a Tetris high score.';
  end if;
  if nullif(trim(p_member_name), '') is null then
    raise exception 'A member name is required.';
  end if;
  if p_score is null or p_score <= 0 then
    raise exception 'Tetris score must be greater than zero.';
  end if;
  if p_level is null or p_level < 1 or p_level > 10 then
    raise exception 'Tetris level must be between 1 and 10.';
  end if;

  insert into public.tetris_high_scores as current_score (user_id, member_name, score, level)
  values (v_user_id, left(trim(p_member_name), 120), p_score, p_level)
  on conflict (user_id) do update
  set member_name = excluded.member_name,
      score = greatest(current_score.score, excluded.score),
      level = case
        when excluded.score > current_score.score then excluded.level
        when excluded.score = current_score.score then greatest(current_score.level, excluded.level)
        else current_score.level
      end,
      updated_at = timezone('utc'::text, now())
  where excluded.score > current_score.score
     or (excluded.score = current_score.score and excluded.level > current_score.level)
     or excluded.member_name is distinct from current_score.member_name;
end;
$$;

revoke all on function public.submit_tetris_high_score(text, integer, integer) from public, anon;
grant execute on function public.submit_tetris_high_score(text, integer, integer) to authenticated;
