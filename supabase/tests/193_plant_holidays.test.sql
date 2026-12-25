-- Owner 2026-11-05: closed on Christmas Day, New Year's Day and Thanksgiving Day only. Holidays are
-- plant data (plant_holidays) used by app.generate_shift_instances.
-- Matrix arrays: [owner, manager, lead, viewer, display, display-without-device, owner of B, anon].
begin;
\ir _fixtures.psql
select plan(14);

insert into public.plant_holidays (org_id, plant_id, name, month, day, weekday, nth) values
  (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Christmas Day', 12, 25, null, null),
  (pg_temp.id('orgA'), pg_temp.id('plantA'), 'New Year''s Day', 1, 1, null, null),
  (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Thanksgiving Day', 11, null, 4, 4);

select is(array[app.is_plant_closed(pg_temp.id('plantA'), '2026-12-25'), app.is_plant_closed(pg_temp.id('plantA'), '2027-01-01'),
                app.is_plant_closed(pg_temp.id('plantA'), '2026-11-26'), app.is_plant_closed(pg_temp.id('plantA'), '2030-11-28')],
  array[true, true, true, true], 'closed: Christmas, New Year''s Day, Thanksgiving 2026-11-26 and 2030-11-28 (4th Thursdays)');
select is(array[app.is_plant_closed(pg_temp.id('plantA'), '2026-11-19'), app.is_plant_closed(pg_temp.id('plantA'), '2026-11-27'),
                app.is_plant_closed(pg_temp.id('plantA'), '2026-12-24'), app.is_plant_closed(pg_temp.id('plantB'), '2026-12-25')],
  array[false, false, false, false], 'open: the 3rd Thursday, the day after Thanksgiving, Christmas Eve; plant B has no rules');
insert into public.plant_holidays (org_id, plant_id, name, month, weekday, nth) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Memorial Day (test)', 5, 1, -1);
select is(array[app.is_plant_closed(pg_temp.id('plantA'), '2027-05-31'), app.is_plant_closed(pg_temp.id('plantA'), '2027-05-24')],
  array[true, false], 'nth = -1 means the last weekday of the month');
update public.plant_holidays set active = false where name = 'Memorial Day (test)';
select is(app.is_plant_closed(pg_temp.id('plantA'), '2027-05-31'), false, 'an inactive rule does not close the plant');

-- ══ Generation skips holidays (dates about 4 years ahead of now, so "future instance" holds whenever the test runs) ══
-- pg_temp.tday(): Thanksgiving (4th Thursday of November) four years from now; pg_temp.jan_wed(): the
-- second Wednesday of the January after it (Jan 8–14, never New Year's Day, always a shift day).
create function pg_temp.tday() returns date language sql stable as $$
  select d + ((4 - extract(dow from d)::int + 7) % 7) + 21
    from (select make_date(extract(year from now() at time zone 'America/New_York')::int + 4, 11, 1) as d) x;
$$;
create function pg_temp.jan_wed() returns date language sql stable as $$
  select d + ((3 - extract(dow from d)::int + 7) % 7) + 7
    from (select make_date(extract(year from now() at time zone 'America/New_York')::int + 5, 1, 1) as d) x;
$$;
select ok(app.generate_shift_instances(pg_temp.id('plantA'), 7, pg_temp.tday() - 3) > 0, 'generate Mon … Sun of Thanksgiving week, 4 years ahead');
select is((select count(*)::int from public.shift_instances where plant_id = pg_temp.id('plantA') and business_date = pg_temp.tday()), 0,
  'no shift instance starts on Thanksgiving');
select ok((select count(*) from public.shift_instances where plant_id = pg_temp.id('plantA') and business_date = pg_temp.tday() - 1) > 0
          and (select count(*) from public.shift_instances where plant_id = pg_temp.id('plantA') and business_date = pg_temp.tday() + 1) > 0,
  'the days around it are generated');
-- An instance generated before a rule existed is marked skipped (never deleted) by the next run.
select ok(app.generate_shift_instances(pg_temp.id('plantA'), 2, pg_temp.jan_wed()) >= 0, 'generate a January Wednesday … Thursday');
insert into public.plant_holidays (org_id, plant_id, name, month, day) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Test closure', 1, extract(day from pg_temp.jan_wed())::smallint);
select ok(app.generate_shift_instances(pg_temp.id('plantA'), 2, pg_temp.jan_wed()) > 0, 'regenerate after adding a rule for that January day');
select is((select count(*) filter (where skipped_at is null)::int from public.shift_instances where plant_id = pg_temp.id('plantA') and business_date = pg_temp.jan_wed()), 0,
  'the existing instances on that day are now skipped');

-- ══ Access ═══════════════════════════════════════════════════════════════
select is(pg_temp.reads($$select 1 from public.plant_holidays where plant_id = pg_temp.id('plantA')$$), '{5,5,5,5,0,0,0,42501}',
  'reads: plant roles; display and other tenant none; anon no privilege');
select is(pg_temp.writes($$insert into public.plant_holidays (org_id, plant_id, name, month, day) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'H-' || substr(md5(random()::text), 1, 6), 7, 4)$$),
  '{1,42501,42501,42501,42501,42501,42501,42501}', 'add a holiday: owner only');
select is(array[
  pg_temp.as_service($$insert into public.plant_holidays (org_id, plant_id, name, month, day, weekday, nth) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Both', 7, 4, 4, 1)$$),
  pg_temp.as_service($$insert into public.plant_holidays (org_id, plant_id, name, month) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Neither', 7)$$),
  pg_temp.as_service($$insert into public.plant_holidays (org_id, plant_id, name, month, weekday, nth) values (pg_temp.id('orgA'), pg_temp.id('plantA'), 'Bad nth', 7, 4, 6)$$)],
  '{23514,23514,23514}', 'a rule is a fixed date OR an nth weekday (1..5 or -1)');

select is((select array_agg(h.name order by h.month desc, h.name) from public.plant_holidays h
             join public.plants p on p.id = h.plant_id and p.name = 'Miami' where h.active),
  array['Christmas Day', 'Thanksgiving Day', 'New Year''s Day'], 'ADB: closed on Christmas, Thanksgiving and New Year''s Day only');

select * from finish();
rollback;
