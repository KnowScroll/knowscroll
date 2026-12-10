-- #912 (D-473): one cutroom-v2 request at a time, enforced by the database. `order` checks first and gives `engine_busy`, but two
-- operators can both pass a read; this index makes the second one's move to `dispatched` fail instead of sending a second paid job.
-- At most one sent attempt is ever in flight: dispatched (may have been sent), unknown (no answer came), or accepted with no end
-- recorded (the job is running). The index is on the constant `true`, so every such row collides with every other. Moves between
-- those three states keep the count at one, and closing a job (job_status set) frees the world. Adopted test cuts are never in flight.
-- Additive. The table is small (one row for each request), so the index is built in the migration's transaction.

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- squawk-ignore require-concurrent-index-creation
create unique index cutroom_v2_attempts_one_in_flight
  on content.cutroom_v2_attempts ((true))
  where origin = 'sent' and (state in ('dispatched', 'unknown') or (state = 'accepted' and job_status is null));
