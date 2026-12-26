begin;

create table public.site_settings (
  key text primary key check (char_length(key) between 1 and 80),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create trigger site_settings_touch_updated_at
before update on public.site_settings
for each row execute function public.touch_updated_at();

alter table public.site_settings enable row level security;

revoke all on public.site_settings from public, anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant all on public.site_settings to service_role;

create policy "Anyone can read public site settings"
on public.site_settings for select
to anon, authenticated
using (key in ('featured_skill_id', 'explore_skills_label'));

insert into public.site_settings (key, value) values
  ('featured_skill_id', '"html-css"'::jsonb),
  ('explore_skills_label', '"Explore skills"'::jsonb)
on conflict (key) do nothing;

delete from public.skills where id = 'cybersecurity';
delete from public.skills where id = 'mathematics';

update public.skills
set id = 'social-media-clipping',
    title = 'Social Media Video Clipping',
    category = 'Creative',
    description = 'Turn long-form videos into focused, branded short clips for modern social platforms.',
    course_content = '{"level":"Beginner","time":"4 weeks","intro":"Learn to identify moments, edit for retention, add captions and brand, adapt formats, and publish responsibly.","outcome":"Publish a three-platform short clip package with captions and a retention review.","objectives":["Find high-retention moments","Edit for short-form retention","Adapt clips safely for platforms"]}'::jsonb
where id = 'mathematics';

insert into public.skills (id, title, category, description, course_content)
values (
  'social-media-clipping',
  'Social Media Video Clipping',
  'Creative',
  'Turn long-form videos into focused, branded short clips for modern social platforms.',
  '{"level":"Beginner","time":"4 weeks","intro":"Learn to identify moments, edit for retention, add captions and brand, adapt formats, and publish responsibly.","outcome":"Publish a three-platform short clip package with captions and a retention review.","objectives":["Find high-retention moments","Edit for short-form retention","Adapt clips safely for platforms"]}'::jsonb
)
on conflict (id) do update set
  title = excluded.title,
  category = excluded.category,
  description = excluded.description,
  course_content = excluded.course_content;

commit;
