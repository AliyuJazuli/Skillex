alter table public.profile_skills
  alter column skill_id drop not null,
  add column custom_skill text;

alter table public.profile_skills
  add constraint profile_skills_skill_reference_check
  check (
    (skill_id is not null and custom_skill is null)
    or (
      skill_id is null
      and custom_skill is not null
      and char_length(btrim(custom_skill)) between 1 and 80
    )
  );

create unique index profile_skills_custom_skill_unique
  on public.profile_skills (user_id, lower(btrim(custom_skill)), intent)
  where custom_skill is not null;

alter table public.swap_requests
  alter column learn_skill_id drop not null,
  alter column teach_skill_id drop not null,
  add column learn_custom_skill text,
  add column teach_custom_skill text;

alter table public.swap_requests
  add constraint swap_requests_learn_skill_reference_check
  check (
    (learn_skill_id is not null and learn_custom_skill is null)
    or (
      learn_skill_id is null
      and learn_custom_skill is not null
      and char_length(btrim(learn_custom_skill)) between 1 and 80
    )
  ),
  add constraint swap_requests_teach_skill_reference_check
  check (
    (teach_skill_id is not null and teach_custom_skill is null)
    or (
      teach_skill_id is null
      and teach_custom_skill is not null
      and char_length(btrim(teach_custom_skill)) between 1 and 80
    )
  );
