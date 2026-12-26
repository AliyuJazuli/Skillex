# Skillex

**Where people exchange skills, share knowledge, and grow together.**

Skillex is a peer-learning platform for discovering skills, following guided lessons, tracking progress, and arranging skill exchanges. It is a HYDEV product.

**Live app:** [skillex-hydev.netlify.app](https://skillex-hydev.netlify.app)

## Features

- Browse skill courses and structured learning paths.
- Learn through focused lesson steps and track course progress, completion, notes, quiz scores, and time.
- Save skills and lessons to revisit later.
- Create a profile, set learning and teaching goals, and find peers.
- Send and manage skill-exchange requests.
- Message a partner after an exchange is accepted, with read receipts and notifications.
- Hide conversations or individual messages, unsend a recent message, block new contact, and submit a private report for moderator review.
- Request access, finish an invited account, and recover or change a password.
- Use responsive public pages, route-specific loading skeletons, and installable app assets.
- Navigate between pages with animated transitions; legal pages provide a back link.

## Technology

- Static, multi-page HTML and CSS with vanilla JavaScript modules
- Client-side page navigation that retains direct HTML routes for sharing and indexing
- Supabase Auth and Postgres, protected by Row Level Security
- Private Supabase Storage for profile avatars
- Supabase JavaScript client loaded from jsDelivr
- Netlify static hosting and serverless functions
- Node's built-in test runner for dependency-free regression tests

## Backend architecture

Skillex separates public presentation, authenticated data access, and privileged server operations.

- **Client:** HTML pages, CSS, and vanilla JavaScript provide the interface, page navigation, learning flows, and account settings. The browser Supabase client uses only the project URL and publishable key from `js/supabase-config.js`.
- **Authentication and data:** Supabase Auth manages sessions and invitations. Postgres stores profiles, courses, progress, exchange requests, access requests, announcements, and mapped page content. Row Level Security protects user-owned records. Profile images live in a private Supabase Storage bucket and are delivered with expiring signed URLs.
- **Server API:** Netlify Functions under `netlify/functions/` handle privileged work. `access-requests.js` manages private invitation requests; `admin.js` authorizes owner operations and sends Supabase invitations; `contact.js` delivers messages through Gmail; and `public-content.js` reads published announcements and mapped text. Service-role and Gmail credentials stay in server-side environment variables and are never sent to the browser.
- **Content and moderation:** Owner edits are restricted to text mapped with `data-cms-key`; the server publishes those values without letting the editor alter page markup or styles. Owner APIs verify the signed-in user and configured owner email before acting.
- **Learning data:** Signed-in clients read and write account data through Supabase policies. The browser keeps a request-status token for lookup and a cache for responsive startup; Supabase remains authoritative.

The invitation lifecycle is `pending` → `approved` → `invited` → `completed`. Public visitors can browse courses and request access, but public account creation is disabled. See [APP_README.md](APP_README.md) for user behavior, data handling, and release checks.

## Search visibility and analytics

`robots.txt` permits crawler access and points to `sitemap.xml`. The sitemap lists the public home, discovery, community, contact, legal, and individual course URLs; login, invitation, account, messaging, settings, and owner pages are excluded and retain page-level `noindex` directives. Keep canonical links on the deployed `https://skillex-hydev.netlify.app` origin when adding or renaming pages. Public pages use page-specific Open Graph and large Twitter card metadata with the branded `assets/skillex-social.png` image (1200 × 630). The Netlify Edge Function in `netlify/edge-functions/course-share-metadata.js` serves course-specific title, description, and canonical metadata in the initial HTML response, including for crawlers that do not run JavaScript. Social apps may cache old previews; after deployment, refresh the affected URLs with the platform's preview debugger where available.

Google Tag Manager container `GTM-WSQ8XHPK` is bootstrapped on public learning and information pages only. Contact/request forms and account or owner pages are excluded. GTM needs a published tag in the Google Tag Manager workspace before it sends analytics; do not configure tags to capture form values, account details, messages, or learning records. If enabling analytics, review consent and retention settings for the audiences and regions served. After deployment, check `robots.txt` and `sitemap.xml`, then submit the sitemap in Google Search Console. Crawling and indexing decisions remain with search engines.

## Application behavior

Public visitors can browse course information and submit an access request; the request form does not create an account. The owner reviews requests and sends Supabase Auth invitations from a private, unlinked dashboard. That dashboard also manages members, community moderation, announcements, and mapped text fields on public pages. Page navigation uses `js/navigation.js`; `js/page-skeleton.js` displays a page-shaped skeleton until the app is ready, and `js/script.js` initializes the current page. Page content animates in after loading. The app supports system, light, and dark appearance preferences.

The in-app lesson experience presents one step at a time-Learn, Explore, Practice, Check, and Finish-with course and lesson progress, notes, and completion tracking. Some courses use a generic fallback lesson path when authored course material is not available. See [APP_README.md](APP_README.md) for account behavior, data handling, and release checks.

Accepted exchanges open a participant-only message thread. Members receive notifications and read receipts; they can hide chats or messages for themselves, unsend their own messages within 15 minutes, block new messages and exchange requests, and send private reports to moderators. Message reports may retain a copy of the reported message for review. The message-safety migration `20261225220000_message_safety_controls.sql` has been applied to the connected Skillex Supabase project; verify migration status before applying migrations to another project.

## App installation and updates

Install Skillex from **Settings → App & updates** when the browser offers an install prompt. Browsers without a prompt provide their browser-menu or home-screen instructions. The same section checks for a newer app worker and asks before applying it; choosing to keep the current version leaves the update pending. When releasing a new version, update `SKILLEX_APP_VERSION` in `js/app-version.js`; the service worker imports that file to detect deployments. The worker keeps requests online and does not provide offline access.

## Supabase setup

The SQL migrations in `supabase/migrations/` must be run, in filename order, against the dedicated Skillex project:

1. `20261110201250_initial_schema.sql`
2. `20261110220000_rich_skill_content.sql`
3. `20261110230000_curated_course_content.sql`
4. `20261113170000_access_requests.sql`
5. `20261113221400_admin_dashboard.sql`
6. `20261114170000_force_row_level_security.sql`
7. `20261115120000_support_custom_swap_skills.sql`
8. `20261225202800_in_site_messages.sql`
9. `20261225220000_message_safety_controls.sql`
10. `20261226190000_query_indexes_and_batch_operations.sql`

The first migration creates the schema, storage bucket, and row-level security policies. The second adds learning fields and all 17 catalog entries. The third adds authored lesson material. The fourth creates the private invitation-request table. The fifth adds shared community posts and owner-managed site pages and announcements. The sixth forces row-level security on application data tables. The seventh adds custom skill fields to existing profile-skill and exchange-request records. The eighth adds participant-only exchange messages, read receipts, and acceptance notifications, and enables Realtime when the project has the standard Supabase publication. The ninth adds per-user chat and message hiding, timed unsending, blocking, and private reports. The tenth adds query indexes and the batched learning and message-inbox database functions. The Messages page also refreshes periodically as a fallback. Apply migrations in filename order; do not run them against another Supabase project.

In Supabase Auth settings, keep the email provider enabled, **disable public sign-ups**, set the Site URL to the deployed site, and allow the site origin plus `/complete-profile.html` and `/reset-password.html` as redirect URLs. Keep email confirmation enabled. The owner account must exist in Supabase Auth and its email must match the server-side `ADMIN_EMAIL`.

Supabase's default email sender only delivers to pre-authorized team addresses and is heavily rate-limited. In the dedicated Skillex Supabase project, open **Authentication → Emails → SMTP Settings**, enter the host, port, username, and password supplied by your SMTP provider, and set a sender name/address that the provider has verified. Add the provider's required DNS records before testing delivery. Use `hydeveco@gmail.com` as the sender only if the provider authorizes it. Save the settings and test an invitation and password reset. Brand the messages under Supabase Auth email templates. Never put SMTP credentials in the browser or repository.

Access requests and their statuses are stored in the private Supabase `access_requests` table through `netlify/functions/access-requests.js`. Supabase is authoritative for request state. If saving fails, the function emails the applicant's name and email to `aliyujaxuli@gmail.com` for manual review; this fallback does not create a status link or account. Configure `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER_EMAIL` as private Netlify Function variables for the fallback. Also set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, and `PUBLIC_SITE_URL`. The service-role key must never be added to client configuration. The owner dashboard API verifies the signed-in Supabase user and owner email server-side, and lists Supabase Auth accounts including invitees who have not created a profile yet.

Contact messages go through `netlify/functions/contact.js` to the configured Gmail recipient and are not saved to the dashboard. Configure `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL`, and `CONTACT_RECIPIENT_EMAIL` as private Function variables. Never commit secrets.

The invitation flow is `pending` (“Verifying”) → `approved` → `invited` when Supabase accepts the invite → `completed` after password setup. The owner dashboard is intentionally absent from public navigation, and every private API action requires server-side owner authorization. Published page text is limited to elements mapped with `data-cms-key` in the HTML; the editor cannot alter layout or markup. Published announcements and mapped text are read by `netlify/functions/public-content.js`. New discussion posts are shared with signed-in members and can be moderated in the dashboard. Existing browser-only posts are not migrated.

## Tests

Run the dependency-free checks with:

```powershell
node --test tests/*.test.cjs
node --check js/script.js
node --check js/backend.js
node --check js/app-lifecycle.js
node --check js/settings-navigation.js
node --check js/admin.js
node --check netlify/functions/admin.js
node --check netlify/functions/public-content.js
```

See [APP_README.md](APP_README.md) for user-facing behavior, setup details, and release checks. Signed-in members can configure appearance, exchange alerts, and reduced motion; install or update Skillex; manage backups, profile, password, and session; or delete their account from `settings.html`. New visitors can request access at `signup.html`; that request is not an account creation.

## Project structure

```text
Skillex/
├── assets/                 # App, favicon, social, and HYDEV footer assets
├── css/                    # Responsive application styles
├── js/                     # App behavior, Supabase integration, course data
├── supabase/migrations/    # Ordered schema and course migrations
├── tests/                  # Node built-in smoke tests
├── *.html                  # Static application pages
├── site.webmanifest        # PWA identity and icons
├── robots.txt
└── sitemap.xml
```

## License

MIT License. See [LICENSE](LICENSE).
