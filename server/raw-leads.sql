-- Every raw lead row, no de-duplication. $1 = meta | google | supabase | momence.
-- dup_n: how many rows share this person (phone, else email); dup_i: this row's order among them.
with s as (
  select s.*, coalesce(nullif(regexp_replace(coalesce(phone_e164,''),'\s','','g'),''), lower(nullif(trim(email),'')), id::text) pk,
   case when lower(coalesce(utm_source,'')) in ('ig','fb','facebook-instagram','{{site_source_name}}','facebook','instagram') then 'Meta'
        when lower(coalesce(utm_source,''))='google' or coalesce(gclid,'')<>'' then 'Google'
        when coalesce(fbclid,'')<>'' then 'Meta' else 'Other' end platform
  from signup_submissions s),
sd as (select *, count(*) over (partition by pk) dup_n, row_number() over (partition by pk order by created_at) dup_i from s),
m as (
  select ml.*, ls.name stage, coalesce(nullif(ml.phone_norm,''), nullif(ml.email_norm,''), ml.lead_id::text) pk
  from momence_leads ml left join momence_lead_stages ls on ls.host_id=ml.host_id and ls.stage_id=ml.stage_id),
md as (select *, count(*) over (partition by pk) dup_n, row_number() over (partition by pk order by created_at) dup_i from m)
select case when $1='momence' then
  (select coalesce(json_agg(json_build_object(
     'created_at', created_at, 'host', case host_id when 13752 then 'Mumbai' when 33905 then 'Bengaluru' else host_id::text end,
     'lead_id', lead_id, 'first_name', first_name, 'last_name', last_name, 'email', email, 'phone', phone,
     'source_id', source_id, 'website_source', source_id in (8082,11615), 'stage', stage, 'stage_id', stage_id, 'member_id', member_id,
     'dup_n', dup_n, 'dup_i', dup_i, 'synced_at', synced_at) order by created_at desc), '[]'::json) from md)
 else
  (select coalesce(json_agg(json_build_object(
     'created_at', created_at, 'platform', platform, 'first_name', first_name, 'last_name', last_name, 'email', email, 'phone', phone_e164,
     'center', center, 'class_type', class_type, 'lead_source', lead_source, 'source_form', source_form,
     'utm_source', utm_source, 'utm_medium', utm_medium, 'utm_campaign', utm_campaign, 'utm_term', utm_term, 'utm_content', utm_content,
     'campaign_id', campaign_id, 'adset_id', adset_id, 'adgroup_id', adgroup_id, 'ad_id', ad_id, 'placement', placement, 'site_source', site_source,
     'gclid', gclid, 'gbraid', gbraid, 'wbraid', wbraid, 'fbclid', fbclid, 'member_id', member_id, 'repeat_count', repeat_count, 'last_repeat_at', last_repeat_at,
     'webhook_ok', lead_webhook_ok, 'webhook_error', lead_webhook_error, 'ab_variant', ab_variant, 'referrer', referrer, 'landing_page', landing_page,
     'dup_n', dup_n, 'dup_i', dup_i, 'id', id) order by created_at desc), '[]'::json)
   from sd where $1='supabase' or ($1='meta' and platform='Meta') or ($1='google' and platform='Google'))
 end j
