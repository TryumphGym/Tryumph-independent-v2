BEGIN;

-- Draft policy is deliberately disconnected from every payable ledger.
create table public.live_sponsor_draft_policy (
  singleton boolean primary key default true check (singleton),
  trainer_share_bps integer not null default 5000 check (trainer_share_bps between 0 and 10000)
);
alter table public.live_sponsor_draft_policy enable row level security;
revoke all on public.live_sponsor_draft_policy from public, anon, authenticated;
grant select, insert, update on public.live_sponsor_draft_policy to service_role;
insert into public.live_sponsor_draft_policy (singleton) values (true);

create index live_sponsor_delivery_report_period on public.live_sponsor_delivery_slots (issued_at);

create function public.live_sponsor_delivery_summary(p_trainer uuid, p_since timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'issued', count(*),
    'impressions', count(s.impression_at),
    'completions', count(s.completed_at),
    'campaigns', coalesce((
      select jsonb_agg(to_jsonb(campaign) order by campaign.title, campaign.id)
      from (
        select c.id, c.title, count(*) as issued, count(d.impression_at) as impressions,
          count(d.completed_at) as completions
        from public.live_sponsor_delivery_slots d
        join public.water_break_campaigns c on c.id = d.campaign_id
        where d.issued_at >= p_since
          and (p_trainer is null or d.trainer_id = p_trainer)
        group by c.id, c.title
        order by count(*) desc, c.id
        limit 100
      ) campaign
    ), '[]'::jsonb)
  )
  from public.live_sponsor_delivery_slots s
  where s.issued_at >= p_since
    and (p_trainer is null or s.trainer_id = p_trainer);
$$;
revoke execute on function public.live_sponsor_delivery_summary(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.live_sponsor_delivery_summary(uuid, timestamptz)
  to service_role;

COMMIT;
