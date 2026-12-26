-- =====================================================================
-- Open scoring: points can be positive or negative and have no upper or
-- lower limit. Score ranges are removed from every competition.
-- =====================================================================

alter table public.competitions drop constraint if exists competitions_score_range;
alter table public.competitions drop constraint if exists competitions_negative;
alter table public.competitions
  alter column min_score drop not null,
  alter column min_score set default null,
  alter column max_score drop not null,
  alter column max_score set default null,
  alter column allow_negative set default true;
update public.competitions set min_score = null, max_score = null, allow_negative = true;

-- Room for very large totals (up to ±999,999,999,999.99 per score).
alter table public.scores alter column value type numeric(14,2);
alter table public.finalist_selections alter column qualifying_total type numeric(16,2);

create or replace function public.ccl_guard_scores()
returns trigger language plpgsql as $$
declare
  v_cid uuid := coalesce(new.competition_id, old.competition_id);
  v_round smallint := coalesce(new.round_no, old.round_no);
  v_status text;
  v_comp public.competitions%rowtype;
begin
  if current_setting('ccl.bypass', true) = 'on' then
    return coalesce(new, old);
  end if;

  select * into v_comp from public.competitions where id = v_cid;
  if not found then
    return coalesce(new, old); -- parent being deleted (cascade)
  end if;

  select status into v_status from public.rounds where competition_id = v_cid and round_no = v_round;
  if v_status is distinct from 'open' then
    raise exception 'ROUND_NOT_OPEN: round % is not open for scoring', v_round using errcode = 'P0001';
  end if;

  if tg_op <> 'DELETE' then
    if (select competition_id from public.teams where id = new.team_id) is distinct from v_cid then
      raise exception 'TEAM_MISMATCH' using errcode = 'P0001';
    end if;
    -- Any positive or negative value is allowed; ranges only apply if a
    -- competition explicitly sets them (none do by default).
    if (v_comp.min_score is not null and new.value < v_comp.min_score)
       or (v_comp.max_score is not null and new.value > v_comp.max_score) then
      raise exception 'SCORE_OUT_OF_RANGE: %', new.value using errcode = 'P0001';
    end if;
    if v_round = 4 and not exists (
      select 1 from public.finalist_selections f where f.competition_id = v_cid and f.team_id = new.team_id
    ) then
      raise exception 'NOT_A_FINALIST' using errcode = 'P0001';
    end if;
    new.updated_at := now();
  end if;
  return coalesce(new, old);
end $$;

