-- SPEC §5 Calendar, Dragging (2026-12-31): a repeating event with guests moves from one day on. The moved days keep the
-- event, so its invitations, answers and guest links stay with them; the earlier days become an event of their own
-- (`earlier`, an id made on the device) with a copy of the guest list. No one is messaged here.
create function public.split_series(event uuid, earlier uuid, last_day date, new_start_date date, new_start_time time,
                                    new_end_date date, new_end_time time, new_repeat_until date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  ev public.events;
  inv public.event_invites;
  copied uuid;
begin
  select * into ev from public.events e where e.id = event and e.user_id = me and e.deleted_at is null for update;
  if ev.id is null then raise exception 'Not your event' using errcode = '42501'; end if;
  -- Asked twice (the first answer was lost on the way): it's done already.
  if exists (select 1 from public.events e where e.id = earlier and e.user_id = me) then return; end if;
  if ev.cancelled_at is not null or ev.repeat = 'never' or last_day is null or last_day < ev.start_date then
    raise exception 'This event can''t be split there' using errcode = '22023';
  end if;
  insert into public.events (id, user_id, title, notes, start_date, start_time, end_date, end_time, repeat, repeat_until,
                             reminder_minutes, show_guests, show_as, created_at)
  values (earlier, me, ev.title, ev.notes, ev.start_date, ev.start_time, ev.end_date, ev.end_time, ev.repeat, last_day,
          ev.reminder_minutes, ev.show_guests, ev.show_as, ev.created_at);
  -- The copies have no guest link: the one each guest holds goes on working for the days to come.
  for inv in select i.* from public.event_invites i where i.event_id = event and i.deleted_at is null loop
    insert into public.event_invites (user_id, event_id, host_name, name, email, phone, response, responded_at, visible, optional, created_at)
    values (me, earlier, inv.host_name, inv.name, inv.email, inv.phone, inv.response, inv.responded_at, inv.visible, inv.optional, inv.created_at)
    returning id into copied;
    insert into public.invite_recipients (invite_id, user_id)
    select copied, r.user_id from public.invite_recipients r where r.invite_id = inv.id;
  end loop;
  update public.events set start_date = new_start_date, start_time = new_start_time, end_date = new_end_date,
                           end_time = new_end_time, repeat_until = new_repeat_until
  where id = event;
end;
$$;
revoke all on function public.split_series(uuid, uuid, date, date, time, date, time, date) from public, anon;
grant execute on function public.split_series(uuid, uuid, date, date, time, date, time, date) to authenticated;

-- Its Undo: the event goes back to the days it had, and the earlier part goes, with its copy of the guest list.
create function public.join_series(event uuid, earlier uuid, old_start_date date, old_start_time time,
                                   old_end_date date, old_end_time time, old_repeat_until date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
begin
  update public.events set start_date = old_start_date, start_time = old_start_time, end_date = old_end_date,
                           end_time = old_end_time, repeat_until = old_repeat_until
  where id = event and user_id = me and deleted_at is null and event <> earlier;
  if not found then raise exception 'Not your event' using errcode = '42501'; end if;
  update public.event_invites set deleted_at = now() where event_id = earlier and user_id = me and deleted_at is null;
  update public.events set deleted_at = now() where id = earlier and user_id = me and deleted_at is null;
end;
$$;
revoke all on function public.join_series(uuid, uuid, date, time, date, time, date) from public, anon;
grant execute on function public.join_series(uuid, uuid, date, time, date, time, date) to authenticated;
