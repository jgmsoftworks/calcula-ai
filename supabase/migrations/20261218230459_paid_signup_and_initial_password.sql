-- No backfill. Keep existing subscriptions, trials, and admin access intact.
CREATE OR REPLACE FUNCTION private.initialize_trial_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.role() = 'authenticated' then
    new.is_admin := false;
    new.role := 'user';
    new.access_mode := 'trial';
  end if;
  if new.access_mode = 'trial' then
    new.access_mode := 'legacy';
    new.plan := 'free';
    new.plan_expires_at := null;
    new.subscription_status := 'canceled';
    new.access_blocked_at := now();
    new.grace_period_ends_at := null;
    new.trial_started_at := null;
    new.trial_ends_at := null;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.create_signup_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.profiles (user_id, full_name, business_name, phone, celular, whatsapp,
    plan, access_mode, subscription_status, access_blocked_at, trial_started_at, trial_ends_at)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'business_name',
    new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'phone',
    'free', 'legacy', 'canceled', now(), null, null)
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

-- Only Auth updates can end the initial password requirement.
create function private.complete_billing_password_setup() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.raw_app_meta_data := new.raw_app_meta_data - 'billing_signup_id';
  return new;
end;
$$;
revoke all on function private.complete_billing_password_setup() from public, anon, authenticated;
create trigger complete_billing_password_setup
before update of encrypted_password on auth.users
for each row when (
  old.raw_app_meta_data ? 'billing_signup_id'
  and new.encrypted_password is distinct from old.encrypted_password
  and coalesce(new.encrypted_password, '') <> ''
) execute function private.complete_billing_password_setup();

CREATE OR REPLACE FUNCTION private.account_access(account_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.profiles%rowtype; allowed boolean; reason text; admin_access boolean;
begin
  select * into p from public.profiles where user_id = account_id;
  admin_access := coalesce(public.has_role_or_higher('admin', account_id), false);
  if p.user_id is null then
    return jsonb_build_object('can_access', false, 'reason', 'profile_missing', 'server_now', now());
  end if;
  if admin_access then allowed := true; reason := 'admin';
  elsif exists (select 1 from auth.users u where u.id = account_id
      and u.raw_app_meta_data ? 'billing_signup_id') then
    allowed := false; reason := 'password_change_required';
  elsif p.access_mode = 'trial' then
    allowed := p.trial_ends_at is not null and p.trial_ends_at > now();
    reason := case when allowed then 'trial_active' else 'trial_expired' end;
  else
    allowed := p.access_blocked_at is null and (
      p.subscription_status = 'active' or
      (p.subscription_status = 'past_due' and p.grace_period_ends_at > now()));
    allowed := coalesce(allowed, false);
    reason := case when allowed then 'active' else 'payment_required' end;
  end if;
  return jsonb_build_object('can_access', allowed, 'reason', reason, 'server_now', now(),
    'access_mode', p.access_mode, 'plan', case when p.access_mode = 'trial' then 'lite' else p.plan end,
    'trial_ends_at', p.trial_ends_at, 'subscription_status', p.subscription_status,
    'grace_period_ends_at', p.grace_period_ends_at, 'access_blocked_at', p.access_blocked_at,
    'is_admin', admin_access,
    'has_subscription', p.access_mode = 'subscription' or
      (p.access_mode = 'legacy' and p.plan_expires_at is not null));
end;
$function$;
