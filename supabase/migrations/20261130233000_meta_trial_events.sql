-- Only future, genuinely provisioned trials are eligible. No historical backfill.
create table public.meta_trial_events (
  user_id uuid primary key references auth.users(id) on delete cascade,
  event_id uuid not null default gen_random_uuid(),
  signup_proof text,
  started_at timestamptz not null,
  lease_until timestamptz,
  delivered_at timestamptz
);
alter table public.meta_trial_events enable row level security;
revoke all on public.meta_trial_events from public, anon, authenticated;

create function public.queue_meta_trial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.meta_trial_events(user_id, signup_proof, started_at)
  select u.id, left(u.raw_user_meta_data->>'meta_trial_proof', 36), new.trial_started_at
    from auth.users u
    where u.id = new.user_id and u.created_at = new.trial_started_at
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.queue_meta_trial() from public, anon, authenticated;
create trigger queue_new_meta_trial after insert on public.profiles for each row
when (new.access_mode = 'trial' and new.trial_started_at is not null)
execute function public.queue_meta_trial();

-- Email confirmation can leave signup without a session. Its random one-use proof
-- authorizes only this measurement, never access to the account or its data.
create function public.meta_trial_delivery(p_user uuid, p_proof uuid default null, p_received uuid default null)
returns uuid language sql security definer set search_path = '' as $$
  update public.meta_trial_events e
     set lease_until = case when p_received is null then now() + interval '60 seconds' end,
         delivered_at = case when p_received is not null then now() end,
         signup_proof = case when p_received is null then e.signup_proof end
   where e.user_id = p_user and e.delivered_at is null
     and (auth.uid() = e.user_id or (p_proof is not null and e.signup_proof = p_proof::text))
     and e.started_at >= now() - interval '24 hours'
     and ((p_received is null and (e.lease_until is null or e.lease_until <= now()))
       or (p_received = e.event_id and e.lease_until is not null))
  returning e.event_id;
$$;
revoke all on function public.meta_trial_delivery(uuid,uuid,uuid) from public;
grant execute on function public.meta_trial_delivery(uuid,uuid,uuid) to anon, authenticated;
