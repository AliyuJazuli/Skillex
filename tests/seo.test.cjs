const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const origin = "https://skillex-hydev.netlify.app";
const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url));

test("robots and sitemap expose public routes without listing noindex pages", () => {
  const robots = fs.readFileSync(path.join(root, "robots.txt"), "utf8");
  assert.match(robots, /^User-agent: \*\s+Allow: \//m);
  assert.match(robots, new RegExp(`Sitemap: ${origin.replaceAll(".", "\\.")}/sitemap\\.xml`));
  assert.ok(urls.length > 0);

  for (const url of urls) {
    assert.equal(url.origin, origin);
    const pageName = url.pathname === "/" ? "index.html" : path.basename(url.pathname);
    const html = fs.readFileSync(path.join(root, pageName), "utf8");
    assert.doesNotMatch(html, /<meta name="robots" content="noindex/i, pageName);
    assert.match(html, new RegExp(`<meta property="og:image" content="${origin.replaceAll(".", "\\.")}/assets/skillex-social\\.png"`), pageName);
    assert.match(html, /<meta property="og:image:width" content="1200"/, pageName);
    assert.match(html, /<meta property="og:image:height" content="630"/, pageName);
    assert.match(html, /<meta property="og:image:alt" content="Skillex[^"]+"/, pageName);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image"/, pageName);
    assert.match(html, /<meta name="twitter:image" content="https:\/\/skillex-hydev\.netlify\.app\/assets\/skillex-social\.png"/, pageName);
    assert.match(html, /<meta name="twitter:image:alt" content="Skillex[^"]+"/, pageName);
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    const openGraphDescription = html.match(/<meta property="og:description" content="([^"]+)"/)?.[1];
    assert.equal(openGraphDescription, description, `${pageName} should share its search description`);
  }

  for (const pageName of ["login.html", "signup.html", "complete-profile.html", "dashboard.html", "messages.html", "settings.html", "hydev.html"]) {
    assert.ok(!urls.some((url) => url.pathname.endsWith(`/${pageName}`)), `${pageName} must not appear in the sitemap`);
    assert.match(fs.readFileSync(path.join(root, pageName), "utf8"), /<meta name="robots" content="noindex, nofollow"/, pageName);
  }
});

test("Netlify edge metadata gives every course a crawler-visible share preview", async () => {
  const source = fs.readFileSync(path.join(root, "netlify", "edge-functions", "course-share-metadata.js"), "utf8");
  const context = {
    URL,
    Response,
    Headers
  };
  const executableSource = source
    .replace("export default async function", "async function")
    .replace(/export const config = \{ path: "\/skill\.html" \};/, "");
  vm.runInNewContext(`${executableSource}\nglobalThis.handler = courseShareMetadata;`, context);
  const html = fs.readFileSync(path.join(root, "skill.html"), "utf8");
  const courseUrls = urls.filter((url) => url.pathname.endsWith("/skill.html"));

  for (const courseUrl of courseUrls) {
    const response = await context.handler(new Request(courseUrl), {
      async next() {
        return new Response(html, { headers: { "content-type": "text/html; charset=UTF-8" } });
      }
    });
    const responseHtml = await response.text();
    const skillId = courseUrl.searchParams.get("skill");

    assert.equal(response.status, 200, skillId);
    assert.match(responseHtml, new RegExp(`<link rel="canonical" href="${origin.replaceAll(".", "\\.")}/skill\\.html\\?skill=${skillId}"`), skillId);
    assert.match(responseHtml, /<title>Skillex \| Learn .+<\/title>/, skillId);
    assert.match(responseHtml, new RegExp(`<meta property="og:url" content="${origin.replaceAll(".", "\\.")}/skill\\.html\\?skill=${skillId}"`), skillId);
    assert.match(responseHtml, /<meta property="og:description" content=".+Follow practical lessons and build a project on Skillex\."/ , skillId);
    assert.match(responseHtml, /<meta property="og:image" content="https:\/\/skillex-hydev\.netlify\.app\/assets\/skillex-social\.png"/, skillId);
    assert.match(responseHtml, /<meta name="twitter:card" content="summary_large_image"/, skillId);
  }

  const unknownResponse = await context.handler(new Request(`${origin}/skill.html?skill=unknown-course`), {
    async next() {
      return new Response(html, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }
  });
  assert.equal(await unknownResponse.text(), html);
});

test("sitemap lists every course using its canonical query URL", () => {
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");
  const courseIds = new Set([
    ...[...app.matchAll(/\bid:\s*"([a-z0-9-]+)"/g)].map(([, id]) => id),
    ...[...app.matchAll(/^\s*,?\["([a-z0-9-]+)",\s*"[^"]+"/gm)].map(([, id]) => id)
  ]);
  const sitemapCourseIds = urls
    .filter((url) => url.pathname.endsWith("/skill.html"))
    .map((url) => url.searchParams.get("skill"))
    .filter(Boolean);

  assert.deepEqual([...sitemapCourseIds].sort(), [...courseIds].sort());
  const metadataUpdater = app.match(/function updateSkillPageMetadata\(skill\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(metadataUpdater, "course pages should update their search metadata");
  assert.match(fs.readFileSync(path.join(root, "skill.html"), "utf8"), /rel="canonical" href="https:\/\/skillex-hydev\.netlify\.app\/skill\.html\?skill=html-css"/);

  const canonical = { href: "" };
  const meta = new Map();
  const document = {
    title: "",
    querySelector(selector) {
      if (selector === 'link[rel="canonical"]') return canonical;
      if (!meta.has(selector)) meta.set(selector, { content: "", setAttribute(name, value) { this[name] = value; } });
      return meta.get(selector);
    }
  };
  const skill = { id: "public-speaking", title: "Public Speaking", description: "Build confidence for presentations." };
  vm.runInNewContext(`${metadataUpdater}\nupdateSkillPageMetadata(skill);`, {
    URL,
    document,
    skill,
    window: { location: { origin } }
  });

  assert.equal(document.title, "Skillex | Learn Public Speaking");
  assert.equal(canonical.href, `${origin}/skill.html?skill=public-speaking`);
  assert.equal(meta.get('meta[property="og:url"]').content, canonical.href);
  assert.match(meta.get('meta[name="description"]').content, /Build confidence for presentations/);
});

test("Google Tag Manager is limited to public content pages and disclosed in privacy policy", () => {
  const pages = fs.readdirSync(root).filter((file) => file.endsWith(".html"));
  const trackedPages = pages.filter((page) => fs.readFileSync(path.join(root, page), "utf8").includes("js/google-tag-manager.js"));
  assert.deepEqual(trackedPages.sort(), ["about.html", "browse.html", "communities.html", "index.html", "privacy.html", "skill.html", "terms.html"].sort());

  for (const page of trackedPages) {
    assert.match(fs.readFileSync(path.join(root, page), "utf8"), /ns\.html\?id=GTM-WSQ8XHPK/);
  }

  const bootstrap = fs.readFileSync(path.join(root, "js", "google-tag-manager.js"), "utf8");
  const privacy = fs.readFileSync(path.join(root, "privacy.html"), "utf8");
  assert.match(bootstrap, /gtm\.start/);
  assert.match(bootstrap, /gtm\.js\?id=GTM-WSQ8XHPK/);
  assert.match(privacy, /Google Tag Manager container GTM-WSQ8XHPK/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "contact.html"), "utf8"), /google-tag-manager\.js/);
});

test("homepage share metadata uses the branded large social preview and skill-swap description", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const privacy = fs.readFileSync(path.join(root, "privacy.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "js", "script.js"), "utf8");

  assert.match(home, /property="og:image" content="https:\/\/skillex-hydev\.netlify\.app\/assets\/skillex-social\.png"/);
  assert.match(home, /property="og:image:width" content="1200"/);
  assert.match(home, /property="og:image:height" content="630"/);
  assert.match(home, /name="twitter:card" content="summary_large_image"/);
  assert.match(home, /name="description" content="Swap skills one-to-one with peers or take bite-sized courses on Skillex\. No money required, just share what you know\."/);
  assert.match(home, /property="og:description" content="Swap skills one-to-one with peers or take bite-sized courses on Skillex\. No money required, just share what you know\."/);
  assert.match(home, /name="twitter:description" content="Swap skills one-to-one with peers or take bite-sized courses on Skillex\. No money required, just share what you know\."/);
  assert.match(app, /function renderSkillDetailPage\(\) \{\s*const detailContainer = document\.getElementById\("skill-detail"\);\s*if \(!detailContainer\) return;/);
  assert.ok(readme.includes("`assets/skillex-social.png`"));
  assert.match(readme, /unsend their own messages within 15 minutes/);
  assert.match(privacy, /report may retain the reported message text/);
});
