-- =====================================================================
-- New format: two qualifying rounds (Doodle Decode, Convince the
-- Captain), shortlist on the cumulative total after round 2, then the
-- final round "Order of Minds" (stored as round 4). Round 3 is unused.
-- =====================================================================

-- Rename the final round on existing competitions that still use the old default.
update public.rounds set name = 'Order of Minds'
 where round_no = 4 and name = 'Grand Finale';
update public.rounds set name = 'Not used'
 where round_no = 3 and status = 'locked' and name = 'Order of Minds';

-- Competitions that had just opened round 3 (no scores yet) go back to the
-- end of round 2 so the host can shortlist from there.
update public.rounds r set status = 'locked', completed_at = null
  from public.competitions c
 where c.id = r.competition_id and c.stage = 'round3' and r.round_no = 3
   and not exists (select 1 from public.scores s where s.competition_id = c.id and s.round_no = 3);

update public.competitions c set stage = 'round2', version = version + 1
 where c.stage = 'round3'
   and not exists (select 1 from public.scores s where s.competition_id = c.id and s.round_no = 3);

-- Shortlist tie-breakers can no longer refer to round 3.
update public.competitions
   set settings = jsonb_set(settings, '{shortlistTiebreakers}', '["r2","r1"]'::jsonb)
 where settings ? 'shortlistTiebreakers';
