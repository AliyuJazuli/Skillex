const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const migration = fs.readFileSync(
  path.join(root, "supabase", "migrations", "20261114170000_force_row_level_security.sql"),
  "utf8"
);
const customSkillMigration = fs.readFileSync(
  path.join(root, "supabase", "migrations", "20261115120000_support_custom_swap_skills.sql"),
  "utf8"
);

test("forces row-level security on every application data table", () => {
  const tables = [
    "skills",
    "profiles",
    "profile_skills",
    "swap_requests",
    "saved_skills",
    "learning_progress",
    "saved_lessons",
    "access_requests",
    "community_posts",
    "site_pages",
    "site_announcements"
  ];

  for (const table of tables) {
    assert.match(migration, new RegExp(`alter table public\\.${table} force row level security;`, "i"));
  }
});

test("browser Supabase configuration contains no server-only key", () => {
  const config = fs.readFileSync(path.join(root, "js", "supabase-config.js"), "utf8");
  assert.match(config, /publishableKey/);
  assert.doesNotMatch(config, /service[_-]?role|sb_secret_/i);
});

test("custom exchange skills stay in the existing profile and request records", () => {
  assert.match(customSkillMigration, /alter table public\.profile_skills[\s\S]*add column custom_skill text/i);
  assert.match(customSkillMigration, /profile_skills_custom_skill_unique/i);
  assert.match(customSkillMigration, /add column learn_custom_skill text/i);
  assert.match(customSkillMigration, /add column teach_custom_skill text/i);
  assert.match(customSkillMigration, /char_length\(btrim\(custom_skill\)\) between 1 and 80/i);
  assert.doesNotMatch(customSkillMigration, /create table/i);
});
