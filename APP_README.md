# Skillex application guide

Skillex helps people teach what they know, learn from others, and make progress through guided, practical lessons.

**Live app:** [skillex-hydev.netlify.app](https://skillex-hydev.netlify.app)

## Using the application

- **Browse** to explore courses and select a skill.
- **Learn** one lesson at a time through focused Learn, Explore, Practice, Check, and Finish steps. Course and lesson progress are visible, and you can return to the course outline at any time.
- **Save** skills and individual lessons to return to them later.
- **Request account access**; account creation is currently managed by the Skillex team.
- The team reviews access requests. After submitting, the app opens a selectable request-status page beside Home in the navigation. It shows pending, approved, invited, and completed states; applicants can update their email or start another request. If the request database is unavailable, the server emails the applicant's name and email to `aliyujaxuli@gmail.com` for manual review; the email fallback does not create an account or status link. If approved, applicants should expect an invitation email from Supabase. They accept it, create a password, and set their profile name before entering the app.
- **Forgot password?** on Login sends a secure reset link. Signed-in users can change a password after confirming the current password or request a reset email from Settings.
- **Create a profile** with your learning and teaching goals to discover peers after access is granted.
- **Request an exchange** with a member and manage the request from the exchange area.
- **Accept an exchange request** to open its Messages conversation. The person who sent it receives an in-app notification the next time they use Skillex. Messages are available only for accepted exchanges; completed or cancelled conversations remain viewable but read-only.
- **Settings** groups appearance, app installation and updates, exchange alerts, accessibility, learning-data backups, security, and account controls for signed-in members. Appearance offers System, Light, and Dark choices that save automatically; mobile users can jump between sections from a compact picker.

An account is required for profiles, saved items, cross-device progress, and peer exchanges. Public course information remains available to visitors.

The lesson screen deliberately shows one learning step at a time instead of a long article. Use the step controls to move between the explanation, examples, practice, knowledge check, and wrap-up; the course outline shows completed lessons and the current lesson. Notes save to the course progress record. Completing the last step marks the lesson complete and advances to the next lesson.

Page-to-page navigation keeps the browser address at the Skillex homepage while loading the selected page in place. A page-specific skeleton covers the brief page fetch; the page shell then appears while its interactive features initialize. Initial loads show static page content immediately instead of hiding it behind an app-startup loader. Direct page links remain available for sharing and indexing. Privacy and Terms pages include a back link that returns to the previous page when possible.

## Data and account behavior

- Supabase Auth manages account sessions and confirmation links.
- Profiles, goals, saved skills, lesson progress, and exchange requests are stored in Postgres.
- Exchange conversations and read receipts are stored in `swap_messages`; row-level security limits access to the two request participants. Sending is allowed while the exchange is accepted. Members can hide chats or individual messages for themselves, unsend their own messages within 15 minutes, block new messages and exchange requests, and submit private reports for owner review. No automatic message purging is configured.
- A report may retain a copy of the reported message body for moderation, including after the original message is unsent. Hiding a conversation or message only changes the current member's view; blocking does not remove existing exchange history.
- Avatar files are stored in a private bucket, resized to at most 512 pixels, encoded as WebP when supported, and served with expiring signed URLs.
- Lesson curriculum is loaded from the `skills.course_content` records. The migration set includes both the full skill seed and curated authored lessons.
- The browser keeps an application cache for responsive startup. Authenticated startup replaces private learning data with the signed-in account's server copy.
- Public sign-up is disabled in the dedicated Skillex Supabase project. The access-request page stores its request in the private Supabase table and never creates an account. The owner reviews and invites approved users from the unlinked owner dashboard; invitees complete setup at `complete-profile.html`.
- Password reset and invitation links return to `reset-password.html` and `complete-profile.html`; both redirect URLs must be allowed in Supabase Auth.
- Access-request records and statuses are stored in the private Supabase `access_requests` table by `netlify/functions/access-requests.js`. A browser token can remember the applicant's status view, but Supabase is authoritative. If database submission fails, the server-side email fallback sends only the applicant's name and email to `aliyujaxuli@gmail.com`; it does not create an account or status link. Configure `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER_EMAIL` alongside `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, and `PUBLIC_SITE_URL`. Never expose the service-role key.
- The request lifecycle is `pending` (“Verifying”) → `approved` → `invited` after Supabase accepts an invite → `completed` after the user sets a password.
- Contact messages are sent to the configured recipient through Gmail API and are not stored in the owner dashboard. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL`, and `CONTACT_RECIPIENT_EMAIL` privately for the Contact Function. Access-request email fallback uses the same OAuth sender variables and sends only the applicant name and email to `aliyujaxuli@gmail.com`.
- The Skillex team can create announcements and edit mapped page text. Only text elements marked with `data-cms-key` are editable; HTML, styles, and layout stay in code. Published text and announcements are served by `netlify/functions/public-content.js`.
- Supabase's default SMTP is restricted to team-authorized recipients and has low rate limits. In the dedicated Skillex project, configure a provider-issued host, port, username, and password under **Authentication → Emails → SMTP Settings**. Verify the sender identity and required DNS records with the provider first, save, then test invitation and reset messages. Use `hydeveco@gmail.com` as the sender only if authorized by the provider; never store SMTP credentials in client code or the repository.
- New community discussion posts are shared with signed-in members and may be moderated by the Skillex team. Existing browser-only posts are not uploaded or deleted.
- Email address changes may require confirmation, depending on the project Auth settings.

## Release checklist

1. Confirm that all SQL migrations are applied in filename order to the dedicated Skillex project only, including `20261114170000_force_row_level_security.sql`, `20261115120000_support_custom_swap_skills.sql`, `20261225202800_in_site_messages.sql`, and `20261225220000_message_safety_controls.sql`. The message-safety migration has been applied to the connected Skillex project; check migration status before applying it elsewhere.
2. Verify the app's public Supabase URL and publishable key match that project.
3. Set the Supabase Auth Site URL to `https://skillex-hydev.netlify.app` and allow that origin plus `/complete-profile.html` and `/reset-password.html` as redirect URLs.
4. Keep public sign-up disabled and email confirmation enabled. Configure custom SMTP and branded invite/reset templates. Verify an owner-issued invitation, account completion, sign-in, password recovery, password change, and sign-out.
5. Set the server-side Supabase and owner environment variables. Configure Gmail OAuth variables for Contact and access-request fallback. Deploy and verify the `access-requests`, `admin`, `contact`, and `public-content` Functions without exposing secrets.
6. With two controlled accounts, test request acceptance, automatic chat opening, participant-only message access, message sending/read receipts, received-message toasts, private chat/message hiding, the 15-minute unsend window, block enforcement, private reports, and the requester's acceptance notification. Also test profile edits, skill goals, compressed avatar upload, settings, data backup import/export, saved content, and learning progress.
7. Run `node --test tests/*.test.cjs` and the syntax checks in the root [README](README.md). Check skeletons, route transitions, legal-page back links, and responsive layouts at mobile and desktop widths.
8. Deploy only after the backend checks pass, then verify the hosted origin, page metadata, icons, and responsive layouts.
9. Verify `robots.txt`, the public-only `sitemap.xml`, course-specific canonical metadata, and Google Tag Manager on the deployed site. Submit `https://skillex-hydev.netlify.app/sitemap.xml` in Google Search Console; private and form pages should remain excluded from indexing and GTM.

Search engines and social platforms decide how and when indexed pages appear; a correct favicon and structured metadata improve readiness but cannot guarantee a particular search-result treatment.
