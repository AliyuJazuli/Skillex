(function () {
const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");
const themeToggle = document.querySelector(".theme-toggle");
const body = document.body;
const backend = window.SkillexBackend;
let lessonViewStart = null;
let toastDismissTimer;
let toastRemovalTimer;
const STORAGE_KEYS = {
  theme: "skillswap-theme",
  reduceMotion: "skillex-reduce-motion",
  swapNotificationsEnabled: "skillex-swap-notifications-enabled",
  users: "skillswap-users",
  currentUser: "skillswap-current-user",
  savedSkills: "skillswap-saved-skills",
  progress: "skillswap-progress",
  recentSkills: "skillswap-recent-skills",
  savedLessons: "skillswap-saved-lessons",
  timeSpent: "skillswap-time-spent",
  swapRequests: "skillswap-swap-requests",
  swapNotifications: "skillex-swap-notifications",
  communities: "skillswap-communities",
  pendingLearningSync: "skillex-pending-learning-sync"
};
const ACCESS_REQUEST_STORAGE_KEY = "skillex-access-request";
const ACCESS_REQUEST_EMAIL_KEY = "skillex-access-request-email";
const catalogueCardTones = ["lime", "mint", "lilac"];
for (let index = catalogueCardTones.length - 1; index > 0; index -= 1) {
  const randomIndex = Math.floor(Math.random() * (index + 1));
  [catalogueCardTones[index], catalogueCardTones[randomIndex]] = [
    catalogueCardTones[randomIndex],
    catalogueCardTones[index]
  ];
}

function getCatalogueCardTone(index) {
  return catalogueCardTones[index % catalogueCardTones.length];
}

function navigateTo(url, historyMode = "push") {
  if (typeof window.SkillexNavigate === "function") {
    window.SkillexNavigate(url, historyMode);
  } else {
    window.location.href = url;
  }
}

function getCurrentRoutePath() {
  const route = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  return `${route.pathname}${route.search}${route.hash}`;
}

function getLoginRequiredPath(feature, returnTo = "") {
  const params = new URLSearchParams({ reason: "member-access", feature });
  if (returnTo) params.set("returnTo", returnTo);
  return `login.html?${params}`;
}

function requireMemberSignIn(feature, returnTo = getCurrentRoutePath(), historyMode = "push") {
  navigateTo(getLoginRequiredPath(feature, returnTo), historyMode);
}

function showBackendStatus(message) {
  let status = document.querySelector("[data-backend-status]");
  if (!status) {
    status = document.createElement("p");
    status.className = "backend-status";
    status.dataset.backendStatus = "true";
    status.setAttribute("role", "alert");
    status.setAttribute("aria-live", "polite");
    [...document.querySelectorAll("main")]
      .find((main) => !main.closest(".page-skeleton"))?.prepend(status);
  }
  status.textContent = message;
}

function getUserFacingError(error, fallback) {
  const message = String(error?.message || "").toLowerCase();
  const errorDetails = `${error?.message || ""} ${error?.details || ""} ${error?.hint || ""} ${error?.constraint || ""}`.toLowerCase();
  const code = String(error?.code || "");
  const status = Number(error?.status || error?.statusCode) || 0;
  const networkFailure = isNetworkFailure(error);
  const safeMessagePatterns = [
    /^choose a password/,
    /^the new passwords do not match/,
    /^open the latest .* link first/,
    /^open the latest password-reset email link first/,
    /^this invitation link is missing its access request/,
    /^log in again before/,
    /^enter your profile name/,
    /^enter your current password/,
    /^enter your name and a valid email/,
    /^the backup contains invalid/,
    /^this custom skill/,
    /^in-site messaging is not set up yet/,
    /^learning sync is not set up yet/,
    /^messaging is temporarily unavailable because safety controls are not fully set up/,
    /^write a message before sending it/,
    /^messages must be 2,000 characters or fewer/,
    /^this member does not accept new exchange requests/,
    /^choose a valid member to block/,
    /^choose a valid report reason/,
    /^this image could not be processed/
  ];

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You're offline. Reconnect and try again.";
  }
  if (/email link is invalid|invite.*expired|expired.*invite|otp_expired|token.*expired/i.test(message)) {
    return "This invitation link has expired or is no longer valid. Ask the Skillex team for a new invitation.";
  }
  if (/already.*(registered|used)|user already registered/i.test(message)) {
    return "This invitation has already been used. Log in to your Skillex account instead.";
  }
  if (/invalid login credentials|invalid email or password/i.test(message)) {
    return "The email or password is incorrect. Check your details and try again.";
  }
  if (networkFailure) return "Skillex couldn't connect to its service. Your change may not have been saved; try again shortly.";
  if (status === 401 || /session.*expired|invalid jwt/i.test(message)) {
    return "Your session has expired. Log in again and try once more.";
  }
  if (status === 403) return "You don't have permission to complete this action.";
  if (status === 429) return "There have been too many attempts. Wait a moment and try again.";
  if (status >= 500) return "Skillex is temporarily unavailable. Please try again in a moment.";
  if (code === "42703" || code === "PGRST204") {
    return "This feature is temporarily unavailable while Skillex updates its data setup. Please try again later.";
  }
  if (code === "23505" || /duplicate key|already exists/i.test(message)) {
    if (/user[_ ]?name/.test(errorDetails)) {
      return "That username is already in use. Choose a different username.";
    }
    if (/\bemail\b/.test(errorDetails)) {
      return "That email address is already in use. Use a different address or log in.";
    }
    return "That value is already in use. Choose a different one.";
  }
  if (safeMessagePatterns.some((pattern) => pattern.test(message))) return error.message;
  return fallback;
}

function showToast(message, type = "info", duration = 5200) {
  let toast = document.querySelector(".app-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "app-toast";
    toast.innerHTML = '<span class="app-toast__icon" aria-hidden="true">✓</span><span class="app-toast__message"></span><button class="app-toast__dismiss" type="button" data-toast-dismiss aria-label="Dismiss notification">×</button>';
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.addEventListener("click", (event) => {
      if (!event.target.closest("[data-toast-dismiss]")) return;
      window.clearTimeout(toastDismissTimer);
      toast.classList.remove("is-visible");
      toastRemovalTimer = window.setTimeout(() => toast.remove(), 320);
    });
    document.body.append(toast);
  }

  window.clearTimeout(toastDismissTimer);
  window.clearTimeout(toastRemovalTimer);
  toast.className = `app-toast app-toast--${type}`;
  toast.querySelector(".app-toast__message").textContent = message;
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  toastDismissTimer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
    toastRemovalTimer = window.setTimeout(() => toast.remove(), 320);
  }, duration);
}

window.SkillexShowToast = showToast;

function showPendingToast() {
  try {
    const pendingToast = sessionStorage.getItem("skillex-pending-toast");
    if (!pendingToast) return;
    sessionStorage.removeItem("skillex-pending-toast");
    const { message, type } = JSON.parse(pendingToast);
    if (message) showToast(message, type);
  } catch (error) {
    console.error("Could not restore Skillex notification:", error);
  }
}

function savePendingToast(message, type) {
  sessionStorage.setItem("skillex-pending-toast", JSON.stringify({ message, type }));
}

function reportBackendError(error, operation) {
  console.error(`Skillex ${operation} failed:`, error);
  showBackendStatus(getUserFacingError(error, `We couldn't ${operation}. Please try again.`));
}

function isNetworkFailure(error) {
  const message = String(error?.message || "");
  return error instanceof TypeError
    || /failed to fetch|networkerror|network request failed|load failed/i.test(message);
}

function getPendingLearningSync() {
  const pending = readStorage(STORAGE_KEYS.pendingLearningSync, {});
  return pending && typeof pending === "object" && !Array.isArray(pending) ? pending : {};
}

function savePendingLearningSync(pending) {
  try {
    writeStorage(STORAGE_KEYS.pendingLearningSync, pending);
  } catch (error) {
    console.error("Could not save offline learning changes:", error);
    showBackendStatus("This change is on screen but could not be saved for offline sync. Keep this page open and reconnect before leaving.");
  }
}

function queueLearningChange(userId, change) {
  const pending = getPendingLearningSync();
  const userChanges = pending[userId] || { savedSkills: {}, savedLessons: {}, progress: {} };
  if (change.type === "savedSkills") {
    Object.assign(userChanges.savedSkills, change.entries);
  } else if (change.type === "savedLessons") {
    Object.assign(userChanges.savedLessons, change.entries);
  } else if (change.type === "progress") {
    userChanges.progress[change.skillId] = change.progress;
  }
  pending[userId] = userChanges;
  savePendingLearningSync(pending);
}

function showOfflineLearningSaved() {
  showBackendStatus("You're offline. Your learning changes are saved on this device and will sync when you're back online.");
}

function persistForCurrentUser(task, operation, offlineChange) {
  const user = getCurrentUser();
  if (!user?.id) return Promise.resolve();
  if (!backend?.isConfigured || navigator.onLine === false) {
    if (offlineChange) {
      queueLearningChange(user.id, offlineChange);
      showOfflineLearningSaved();
    }
    return Promise.resolve();
  }
  return Promise.resolve().then(() => task(user)).catch((error) => {
    if (offlineChange && isNetworkFailure(error)) {
      queueLearningChange(user.id, offlineChange);
      showOfflineLearningSaved();
      return;
    }
    reportBackendError(error, operation);
  });
}

function renderOfflineIndicator() {
  let indicator = document.getElementById("skillex-offline-status");
  if (navigator.onLine !== false) {
    indicator?.remove();
    return;
  }
  if (!indicator) {
    indicator = document.createElement("div");
    indicator.id = "skillex-offline-status";
    indicator.className = "skillex-offline-status";
    indicator.setAttribute("role", "status");
    indicator.setAttribute("aria-live", "polite");
    document.body.prepend(indicator);
  }
  indicator.textContent = "You're offline. Saved courses and on-device learning are available; account actions need a connection.";
}

async function syncOfflineLearningChanges() {
  const user = getCurrentUser();
  if (!user?.id || !backend?.isConfigured || navigator.onLine === false) return;
  const pending = getPendingLearningSync();
  const rawChanges = pending[user.id];
  if (!rawChanges || typeof rawChanges !== "object") return;
  const changes = {
    savedSkills: rawChanges.savedSkills && typeof rawChanges.savedSkills === "object" ? rawChanges.savedSkills : {},
    savedLessons: rawChanges.savedLessons && typeof rawChanges.savedLessons === "object" ? rawChanges.savedLessons : {},
    progress: rawChanges.progress && typeof rawChanges.progress === "object" ? rawChanges.progress : {}
  };
  if (!Object.values(changes).some((group) => Object.keys(group).length)) return;

  delete pending[user.id];
  savePendingLearningSync(pending);
  const normalized = {
    savedSkills: Object.entries(changes.savedSkills).map(([skill_id, saved]) => ({ skill_id, saved })),
    savedLessons: Object.entries(changes.savedLessons).map(([key, saved]) => ({ key, saved })),
    progress: changes.progress
  };
  try {
    await backend.applyLearningChanges(normalized);
    showToast("Your offline learning changes are synced.", "success");
  } catch (error) {
    const currentPending = getPendingLearningSync();
    const current = currentPending[user.id] || { savedSkills: {}, savedLessons: {}, progress: {} };
    currentPending[user.id] = {
      savedSkills: { ...changes.savedSkills, ...current.savedSkills },
      savedLessons: { ...changes.savedLessons, ...current.savedLessons },
      progress: { ...changes.progress, ...current.progress }
    };
    savePendingLearningSync(currentPending);
    if (isNetworkFailure(error) || navigator.onLine === false) {
      showOfflineLearningSaved();
      return;
    }
    reportBackendError(error, "sync offline learning changes");
  }
}

window.addEventListener("offline", renderOfflineIndicator);
window.addEventListener("online", () => {
  renderOfflineIndicator();
  syncOfflineLearningChanges();
});
renderOfflineIndicator();

const skillCatalog = [
  {
    id: "html-css",
    title: "HTML & CSS",
    description: "Build reliable, modern web layouts and ship polished pages that work across devices.",
    category: "Development",
    level: "Beginner",
    time: "4 weeks",
    intro: "Learn the foundations of the web through a complete course that starts with semantic HTML, moves into CSS styling, and finishes with a responsive project you can publish.",
    roadmap: [
      "Week 1: Understand HTML structure, elements, and page semantics.",
      "Week 2: Style pages using CSS selectors, colors, typography, and spacing.",
      "Week 3: Build responsive layouts with flexbox, grid, and media queries.",
      "Week 4: Finish a polished landing page and refine it with accessibility and best practices."
    ],
    outcome: "Create a responsive portfolio landing page for a real client project.",
    objectives: ["Build semantic page layouts", "Create polished styling", "Make pages responsive"],
    modules: ["Introduction to HTML", "HTML Syntax", "Headings and Paragraphs", "Lists and Links", "Images and Media", "Introduction to CSS", "Colors and Backgrounds", "Typography", "The Box Model", "Flexbox", "CSS Grid", "Responsive Design", "Mini Project", "Final Project"],
    lessons: ["Introduction to HTML", "HTML Syntax", "Headings and Paragraphs", "Lists and Links", "Images and Media", "Introduction to CSS", "Colors and Backgrounds", "Typography", "The Box Model", "Flexbox", "CSS Grid", "Responsive Design", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Introduction to HTML", description: "Understand how semantic tags create structure, readability, and accessibility for the web." },
        { title: "HTML Syntax", description: "Practice tags, attributes, nesting, and document structure with clear examples." },
        { title: "Headings and Paragraphs", description: "Learn how to organize page content into a strong reading experience." },
        { title: "Lists and Links", description: "Create navigation and content lists that feel clear and user-friendly." },
        { title: "Images and Media", description: "Add visuals and media in a way that supports your message and layout." }
      ],
      intermediate: [
        { title: "Introduction to CSS", description: "Add style with selectors, declarations, and a consistent design system." },
        { title: "Colors and Backgrounds", description: "Use color and background choices to build mood, contrast, and polish." },
        { title: "Typography", description: "Improve readability with well-chosen fonts, spacing, and hierarchy." },
        { title: "The Box Model", description: "Control spacing, borders, and layout behavior with confidence." },
        { title: "Flexbox and Grid", description: "Arrange content into modern layouts that adapt across screen sizes." }
      ],
      advanced: [
        { title: "Responsive Design", description: "Ensure your page offers a smooth experience on mobile, tablet, and desktop." },
        { title: "Forms and Inputs", description: "Build accessible forms that look polished and work reliably." },
        { title: "Semantic HTML", description: "Use meaningful markup that helps browsers, search engines, and assistive tools." },
        { title: "Mini Project", description: "Create a landing page with a hero, benefits section, and clear calls to action." },
        { title: "Final Project", description: "Ship a complete portfolio-style webpage using the full course roadmap." }
      ]
    },
    lessonDetails: [
      {
        title: "Introduction to HTML",
        description: "Understand how semantic tags create structure, readability, and accessibility for the web.",
        introduction: "This lesson introduces what HTML is and how it forms the skeleton of every webpage.",
        why: "HTML is the language browsers use to display content. Learning it lets you create meaningful, accessible web pages.",
        simpleExplanation: "HTML uses tags like <html>, <head>, and <body> to organize content; tags wrap content to give it meaning.",
        analogy: "Think of HTML as the frame of a house - it gives the rooms and walls where furniture (content) will go.",
        visual: "A simple page structure: \n<!doctype html>\n<html>\n  <head>...</head>\n  <body>...</body>\n</html>",
        explanation: "HTML stands for HyperText Markup Language. Elements are written with angled brackets like <tag>content</tag>. Attributes add extra information to elements, e.g., <img src=\"image.jpg\" alt=\"...\">.",
        examples: "Example: <h1>Welcome</h1> creates a top-level heading. <p>This is a paragraph.</p> creates body text.",
        interactive: "Try creating a small HTML file with a heading, a paragraph, and an image. Use the live preview to see changes instantly.",
        commonMistakes: ["Forgetting to close tags", "Using <div> for everything instead of semantic elements", "Missing alt on images"],
        memoryAid: "Remember: Tags wrap content - start tag, content, end tag. Headings use h1..h6.",
        exercises: [
          "Create a new HTML file and add a title and one paragraph.",
          "Add an image with an appropriate alt attribute.",
          "Create a list of three favorite websites using <ul> and <li>.",
        ],
        quiz: {
          q: "What does HTML primarily define on a webpage?",
          options: ["Styling and colors", "Structure and content", "Server-side routes", "Database schema"],
          answer: 1
        },
        miniProject: "Build a single-file simple info page about yourself: a heading, a profile paragraph, and a small list of interests.",
        summary: "HTML provides the structure of a webpage through elements and attributes. Semantic tags improve accessibility.",
        revision: "Key tags: html, head, body, h1-h6, p, a, img, ul/ol/li. Always include alt for images.",
        nextLesson: "HTML Syntax"
      },
      {
        title: "HTML Syntax",
        description: "Practice tags, attributes, nesting, and document structure with clear examples.",
        introduction: "Learn the precise syntax rules that make HTML valid and reliable across browsers.",
        why: "Correct syntax ensures browsers render your content consistently and helps screen readers and search engines.",
        simpleExplanation: "Elements use a start tag (<tag>), content, and an end tag (</tag>); some elements are self-closing like <img>.",
        analogy: "Think of tags as containers - some hold content, others are single objects like images.",
        visual: "<div>\n  <p>Paragraph inside a div</p>\n</div>",
        explanation: "Nesting must be correct: open a tag, add content, and close in reverse order. Attributes are key-value pairs inside the start tag.",
        examples: "<a href=\"https://example.com\">Link</a> sets an href attribute. <img src=\"x.jpg\" alt=\"...\"> shows an image.",
        interactive: "Edit an example page to add links and images; test broken markup to see rendering differences and fix them.",
        commonMistakes: ["Incorrectly nested tags", "Unescaped characters in text (< & >)", "Missing quotes around attribute values in some situations"],
        memoryAid: "Keep nesting tidy: close what you open in reverse order (like stacking plates).",
        exercises: [
          "Fix a broken HTML snippet with mismatched tags.",
          "Add two links that open in a new tab using target='_blank'.",
          "Create an image gallery using three <img> tags inside a <div>."
        ],
        quiz: {
          q: "Which is a self-closing element?",
          options: ["<p>", "<img>", "<div>", "<section>"],
          answer: 1
        },
        miniProject: "Create a small profile card using proper nesting: an image, a heading, and a short bio.",
        summary: "HTML syntax relies on correct tag structure, attributes, and proper nesting to build reliable pages.",
        revision: "Always validate nesting and use semantic elements when possible.",
        nextLesson: "Headings and Paragraphs"
      },
      {
        title: "Headings and Paragraphs",
        description: "Learn how to organize page content into a strong reading experience.",
        introduction: "Headings create a visible structure and outline for readers and machines; paragraphs hold readable text.",
        why: "Proper headings improve accessibility, search engine understanding, and document flow.",
        simpleExplanation: "Use <h1> for the main title, then <h2>..<h6> for subheadings. Use <p> for paragraphs of text.",
        analogy: "Headings are chapter titles in a book; paragraphs are the sentences and paragraphs inside that chapter.",
        visual: "<h1>Main title</h1>\n<h2>Section title</h2>\n<p>Supporting text here.</p>",
        explanation: "Avoid skipping heading levels for visual reasons alone; keep semantic order. Paragraphs can contain inline elements like <strong> and <a>.",
        examples: "Good: <h1>Site</h1><h2>About</h2><p>Contact info.</p> - Bad: using <div> styled as headings.",
        interactive: "Refactor a messy HTML file by replacing styled divs with real heading tags and paragraphs; compare accessibility with a screen reader tool.",
        commonMistakes: ["Using headings purely for visual size", "Skipping h1 or using multiple h1s incorrectly", "Putting block elements inside <p> tags"],
        memoryAid: "One main title (<h1>), then descending levels like an outline.",
        exercises: [
          "Create a document outline with one h1, two h2s, and two paragraphs under each.",
          "Convert three divs used as headings into semantic heading tags.",
          "Wrap provided text into appropriate <p> tags and add emphasis where needed."
        ],
        quiz: {
          q: "Which tag should be used for the main page title?",
          options: ["<h2>", "<h1>", "<p>", "<div>"],
          answer: 1
        },
        miniProject: "Take a plain HTML article and mark it up with headings and paragraphs to create a clear structure.",
        summary: "Headings and paragraphs are the backbone of readable content; use semantic tags for structure and accessibility.",
        revision: "Remember the heading hierarchy and keep paragraphs for flow; avoid block elements inside <p>.",
        nextLesson: "Lists and Links"
      },
      {
        title: "Lists and Links",
        description: "Create navigation and content lists that feel clear and user-friendly.",
        introduction: "Lists organize related items and links connect pages together, forming the backbone of website navigation.",
        why: "Almost every navigation menu, article, and footer relies on lists and links, so getting them right affects usability everywhere.",
        simpleExplanation: "Use <ul> for unordered lists, <ol> for numbered lists, <li> for each item, and <a href=\"...\"> for links.",
        analogy: "A list is like a grocery list on paper; a link is like a signpost pointing somewhere else.",
        visual: "<nav>\n  <ul>\n    <li><a href=\"index.html\">Home</a></li>\n    <li><a href=\"browse.html\">Browse</a></li>\n  </ul>\n</nav>",
        explanation: "The href attribute sets the destination of a link (a page, a section with #id, or an external site). Nest <a> around text or elements to make them clickable. Use <ol> when order matters (steps, rankings) and <ul> when it doesn't.",
        examples: "<a href=\"https://developer.mozilla.org\" target=\"_blank\" rel=\"noopener\">MDN Docs</a> opens in a new tab safely with rel=\"noopener\".",
        interactive: "Build a simple nav bar with three links, then a numbered list of steps for a recipe or tutorial.",
        commonMistakes: ["Forgetting rel=\"noopener\" with target=\"_blank\"", "Using <li> outside a <ul>/<ol>", "Linking with # and forgetting to set a real href"],
        memoryAid: "Lists group, links connect - ul/ol wrap li, a wraps clickable content.",
        exercises: ["Build a 4-item navigation menu using ul/li/a.", "Create a numbered list of 5 steps for any process.", "Add an internal link that jumps to a section using an id and #anchor."],
        quiz: { q: "Which tag creates a numbered list?", options: ["<ul>", "<ol>", "<li>", "<nav>"], answer: 1 },
        miniProject: "Build a simple site footer with a link list to Home, Browse, and Contact pages.",
        summary: "Lists structure related content and links connect pages, forming the core of site navigation.",
        revision: "Practice building nav menus until ul/li/a nesting feels automatic.",
        nextLesson: "Images and Media"
      },
      {
        title: "Images and Media",
        description: "Add visuals and media in a way that supports your message and layout.",
        introduction: "Images, video, and audio bring pages to life, but they need to be added correctly to stay fast and accessible.",
        why: "Unoptimized or mislabeled media slows pages down and locks out users relying on screen readers.",
        simpleExplanation: "Use <img src=\"...\" alt=\"...\"> for images, <video> for video, and always describe what the media shows.",
        analogy: "Alt text is like a caption you'd read aloud to someone who can't see the picture.",
        visual: "<img src=\"team.jpg\" alt=\"Four students working on laptops in a study room\" width=\"600\" height=\"400\" loading=\"lazy\">",
        explanation: "Set width/height so the browser reserves space and the page doesn't jump while loading. Use loading=\"lazy\" for images below the fold. For purely decorative images, use alt=\"\" so screen readers skip them.",
        examples: "<video controls src=\"demo.mp4\"></video> adds a video with built-in play controls.",
        interactive: "Add three images to a page with meaningful alt text, then test how it reads with a screen reader or browser accessibility tool.",
        commonMistakes: ["Leaving alt attributes empty on meaningful images", "Using huge unoptimized image files", "Forgetting width/height causing layout shift"],
        memoryAid: "Every image tells someone what it shows - write the alt text like a caption.",
        exercises: ["Add an image with descriptive alt text.", "Embed a video with controls.", "Compress an oversized image before using it."],
        quiz: { q: "What does the alt attribute do?", options: ["Sets image width", "Describes the image for accessibility", "Changes the file format", "Adds a border"], answer: 1 },
        miniProject: "Build a small gallery section with three images, proper alt text, and captions using <figure> and <figcaption>.",
        summary: "Media should be optimized, sized, and described so pages stay fast and accessible.",
        revision: "Always ask: does this image need alt text, and is the file size reasonable?",
        nextLesson: "Introduction to CSS"
      },
      {
        title: "Introduction to CSS",
        description: "Add style with selectors, declarations, and a consistent design system.",
        introduction: "CSS gives your HTML structure a visual identity and controls how each page feels.",
        why: "Without CSS, pages are harder to read and less engaging for visitors.",
        simpleExplanation: "CSS uses selectors to target elements and declarations to change their appearance.",
        analogy: "Think of CSS as choosing the clothing, lighting, and decoration for a room.",
        visual: "h1 { color: purple; font-size: 24px; }",
        explanation: "Selectors target elements, and properties like color, font-size, background, and margin change the way they appear.",
        examples: "p { line-height: 1.6; color: #333; }",
        interactive: "Create a small style sheet that changes a heading color and paragraph spacing.",
        commonMistakes: ["Forgetting the semicolon", "Targeting the wrong element", "Writing conflicting styles"],
        memoryAid: "Remember selector { property: value; }.",
        exercises: ["Style a heading blue", "Change paragraph spacing", "Add a background color to a card"],
        quiz: { q: "What is the basic structure of a CSS rule?", options: ["selector { property: value; }", "selector = value", "property -> selector", "value: selector"], answer: 0 },
        miniProject: "Create a profile card with a heading, short paragraph, and background color.",
        summary: "CSS uses selectors and declarations to style HTML content clearly and consistently.",
        revision: "Practice writing small rules and inspect the result inside the browser.",
        nextLesson: "Colors and Backgrounds"
      },
      {
        title: "Colors and Backgrounds",
        description: "Use color and background choices to build mood, contrast, and polish.",
        introduction: "Color shapes the tone and readability of a page.",
        why: "Good color choices guide attention and make content easier to scan.",
        simpleExplanation: "Colors can be set by names, hex values, RGB, or HSL.",
        analogy: "Like selecting the right clothes and lighting for a presentation, color sets the mood.",
        visual: "body { background: #f8fafc; color: #111827; }",
        explanation: "Use contrast carefully so headings and text remain legible while background colors support the interface.",
        examples: "button { background: #6d28d9; color: white; }",
        interactive: "Create a hero section with a soft background and a bold call-to-action button.",
        commonMistakes: ["Using colors with poor contrast", "Over-complicating the palette", "Forgetting readability on mobile"],
        memoryAid: "Pair light backgrounds with dark text and keep accents purposeful.",
        exercises: ["Set a page background", "Create a dark button", "Choose a text color with strong contrast"],
        quiz: { q: "Which property changes the background color of an element?", options: ["text-color", "background-color", "border", "font-size"], answer: 1 },
        miniProject: "Design a landing page hero with a balanced color palette.",
        summary: "Color and background choices improve readability and create visual hierarchy.",
        revision: "Review contrast and the emotional effect of each color.",
        nextLesson: "Typography"
      },
      {
        title: "Typography",
        description: "Improve readability with well-chosen fonts, spacing, and hierarchy.",
        introduction: "Typography controls how text looks and reads - font choice, size, spacing, and weight all affect comprehension.",
        why: "Most of the web is text; strong typography makes the difference between a page people read and one they skim past.",
        simpleExplanation: "Set font-family, font-size, line-height, and font-weight to control how text looks and feels.",
        analogy: "Typography is like tone of voice in writing - the same words feel different depending on how they're presented.",
        visual: "body {\n  font-family: 'Poppins', sans-serif;\n  font-size: 16px;\n  line-height: 1.6;\n}\nh1 { font-weight: 700; font-size: 2.5rem; }",
        explanation: "Use rem units for scalable sizing, keep line-height around 1.5-1.7 for body text, and limit yourself to 1-2 font families per page for consistency.",
        examples: "@import url('https://fonts.googleapis.com/css2?family=Poppins&display=swap'); loads a web font before using it in font-family.",
        interactive: "Take a wall of plain text and improve it with better font-size, line-height, and heading hierarchy.",
        commonMistakes: ["Lines of text that are too long to read comfortably", "Too many font families on one page", "Line-height set too tight, making paragraphs feel cramped"],
        memoryAid: "Bigger for headings, comfortable spacing for body text, keep fonts to a minimum.",
        exercises: ["Set a readable font-size and line-height for a paragraph.", "Create a heading scale (h1 through h3) with clear size differences.", "Limit a page to two font families and justify the choice."],
        quiz: { q: "Which CSS property most affects how easy paragraphs are to read?", options: ["color", "line-height", "text-decoration", "cursor"], answer: 1 },
        miniProject: "Restyle a plain article with a proper type scale, comfortable line-height, and a Google Font.",
        summary: "Good typography - size, spacing, and font choice - is one of the highest-leverage design decisions you can make.",
        revision: "Review any page for line length, line-height, and heading hierarchy before shipping it.",
        nextLesson: "The Box Model"
      },
      {
        title: "The Box Model",
        description: "Control spacing, borders, and layout behavior with confidence.",
        introduction: "Every HTML element is a box made of content, padding, border, and margin - understanding this explains most layout bugs.",
        why: "Spacing issues (things too close together, too far apart, or overflowing) almost always trace back to box model confusion.",
        simpleExplanation: "Content sits inside padding, padding sits inside the border, and margin is the space outside the border to other elements.",
        analogy: "Think of a framed photo: the photo is content, the mat around it is padding, the frame is the border, and the space to the next frame on the wall is margin.",
        visual: ".card {\n  padding: 1rem;\n  border: 1px solid #ddd;\n  margin: 1rem 0;\n  box-sizing: border-box;\n}",
        explanation: "By default, width/height only apply to content, so padding and border add on top and can cause unexpected overflow. Setting box-sizing: border-box makes width/height include padding and border, which is far more predictable.",
        examples: "* { box-sizing: border-box; } at the top of a stylesheet applies predictable sizing to everything.",
        interactive: "Add padding and a border to a box with a fixed width and watch it overflow, then fix it with box-sizing: border-box.",
        commonMistakes: ["Forgetting box-sizing: border-box and getting unexpected overflow", "Confusing margin (outside) with padding (inside)", "Using margin when padding was needed, or vice versa"],
        memoryAid: "Content, padding, border, margin - inside out, like layers of an onion.",
        exercises: ["Build a card with padding and a border, then add box-sizing: border-box.", "Create two boxes side by side and control the gap using margin.", "Fix an overflowing box caused by ignoring box-sizing."],
        quiz: { q: "What does box-sizing: border-box include in the element's width?", options: ["Only content", "Content and padding and border", "Only margin", "Nothing, it's visual only"], answer: 1 },
        miniProject: "Build three stacked cards with consistent padding, border, and spacing using the box model correctly.",
        summary: "The box model - content, padding, border, margin - governs spacing for every element on the page.",
        revision: "Start every stylesheet with a border-box reset to avoid sizing surprises.",
        nextLesson: "Flexbox and Grid"
      },
      {
        title: "Flexbox and Grid",
        description: "Arrange content into modern layouts that adapt across screen sizes.",
        introduction: "Flexbox and CSS Grid are the two modern layout systems that replaced old float-based hacks.",
        why: "Nearly every real layout - nav bars, cards, page grids - is built with flexbox or grid today.",
        simpleExplanation: "Flexbox arranges items in a single row or column; Grid arranges items in rows and columns at the same time.",
        analogy: "Flexbox is like lining people up in a queue; Grid is like seating them in a table with rows and columns.",
        visual: ".row { display: flex; gap: 1rem; align-items: center; }\n.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5rem; }",
        explanation: "Use flexbox for one-dimensional layouts (a nav bar, a row of buttons) with justify-content and align-items to control positioning. Use grid for two-dimensional layouts (a photo gallery, a dashboard) with grid-template-columns to define the structure.",
        examples: "display: flex; justify-content: space-between; spreads items to the edges, common for header nav bars.",
        interactive: "Build the same three-card layout twice - once with flexbox, once with grid - and compare how each one behaves when the window resizes.",
        commonMistakes: ["Reaching for grid when flexbox (simpler) would do", "Forgetting gap and using margins on every child instead", "Not setting flex-wrap, causing items to overflow on small screens"],
        memoryAid: "One line, one direction → flexbox. Rows and columns together → grid.",
        exercises: ["Build a nav bar with flexbox using justify-content: space-between.", "Build a 3-column card grid using CSS Grid.", "Add flex-wrap so a flex row stacks on narrow screens."],
        quiz: { q: "Which layout system is best for a simple row of nav links?", options: ["Flexbox", "Grid", "Floats", "Tables"], answer: 0 },
        miniProject: "Recreate a pricing page with three plan cards laid out using CSS Grid, each card's contents arranged with flexbox.",
        summary: "Flexbox handles one-dimensional layout, Grid handles two-dimensional layout - most pages use both together.",
        revision: "Ask yourself: one direction or a full grid? That decides flexbox vs grid.",
        nextLesson: "Responsive Design"
      },
      {
        title: "Responsive Design",
        description: "Ensure your page offers a smooth experience on mobile, tablet, and desktop.",
        introduction: "Responsive design means a single page adapts cleanly to any screen size instead of breaking on mobile.",
        why: "Most visitors browse on a phone first, so a page that only works on desktop loses the majority of its audience.",
        simpleExplanation: "Use flexible units (%, rem, fr) and @media queries to change layout at different screen widths.",
        analogy: "Think of water taking the shape of whatever container it's poured into - a responsive layout reflows to fit the screen.",
        visual: "@media (max-width: 600px) {\n  .hero-grid { grid-template-columns: 1fr; }\n}",
        explanation: "Start by designing for mobile first, then add complexity for larger screens with min-width media queries. Always include <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\"> in the head, or mobile browsers will render the page zoomed out.",
        examples: "grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); creates a grid that automatically reflows without any media query.",
        interactive: "Resize the browser window on an existing layout and note exactly where it breaks, then add a media query to fix it.",
        commonMistakes: ["Forgetting the viewport meta tag", "Designing desktop-first and bolting mobile on as an afterthought", "Using fixed pixel widths that don't shrink"],
        memoryAid: "Design small screen first, then widen - not the other way around.",
        exercises: ["Add a media query that stacks a two-column layout on screens under 600px.", "Replace a fixed-width container with a responsive max-width and percentage width.", "Test a page at 375px, 768px, and 1440px widths."],
        quiz: { q: "What does the viewport meta tag control?", options: ["Page title", "How the page scales on mobile browsers", "Font size only", "Image compression"], answer: 1 },
        miniProject: "Take an existing desktop layout and add breakpoints so it looks polished at 375px, 768px, and 1200px.",
        summary: "Responsive design uses flexible units and media queries so one page works well at every screen size.",
        revision: "Always test your work on real breakpoints, not just by shrinking the browser a little.",
        nextLesson: "Forms and Inputs"
      },
      {
        title: "Forms and Inputs",
        description: "Build accessible forms that look polished and work reliably.",
        introduction: "Forms are how users send you information - signups, contact messages, search - so they need to be clear and accessible.",
        why: "A confusing or inaccessible form is the single biggest reason people abandon a page before converting.",
        simpleExplanation: "Wrap inputs in a <form>, label every field with <label>, and use the right input type for the data.",
        analogy: "A form is a conversation - each label is a clear question, and each input is where the answer goes.",
        visual: "<form>\n  <label for=\"email\">Email</label>\n  <input type=\"email\" id=\"email\" name=\"email\" required>\n  <button type=\"submit\">Send</button>\n</form>",
        explanation: "Always connect <label for=\"id\"> to an input's id - this lets clicking the label focus the input and helps screen readers. Use type=\"email\", type=\"tel\", etc. so mobile keyboards adapt, and use required for basic built-in validation.",
        examples: "<textarea name=\"message\" rows=\"5\" required></textarea> is the right element for a multi-line message field.",
        interactive: "Build a small contact form with name, email, and message fields, each properly labeled, and test tabbing through it with the keyboard only.",
        commonMistakes: ["Using placeholder text instead of a real <label>", "Missing the name attribute so the field doesn't submit", "Not marking required fields, so users don't know what's missing"],
        memoryAid: "Every input needs a label, and the right type attribute.",
        exercises: ["Build a login form with labeled email and password fields.", "Add a required checkbox for agreeing to terms.", "Style a submit button that shows an obvious hover state."],
        quiz: { q: "What connects a <label> to its input?", options: ["Matching name attribute", "for on the label matching id on the input", "Being inside the same div", "Nothing needed"], answer: 1 },
        miniProject: "Build a full contact form (name, email, subject, message) with labels, required fields, and a styled submit button.",
        summary: "Good forms pair every input with a real label and the correct input type, making them usable for everyone.",
        revision: "Before shipping a form, tab through it with only the keyboard to check it makes sense.",
        nextLesson: "Semantic HTML"
      },
      {
        title: "Semantic HTML",
        description: "Use meaningful markup that helps browsers, search engines, and assistive tools.",
        introduction: "Semantic HTML uses tags that describe what content actually is, not just how it looks.",
        why: "Search engines rank semantic pages better, and screen reader users rely on real landmarks like <nav> and <main> to navigate quickly.",
        simpleExplanation: "Use <header>, <nav>, <main>, <article>, <section>, and <footer> instead of generic <div> for everything.",
        analogy: "A semantic page is like a labeled filing cabinet instead of one big unlabeled box - everyone can find what they need faster.",
        visual: "<body>\n  <header>...</header>\n  <nav>...</nav>\n  <main>\n    <article>...</article>\n  </main>\n  <footer>...</footer>\n</body>",
        explanation: "Reach for a semantic tag first; only use <div> or <span> when no semantic element fits. <button> should be used for actions and <a> for navigation - never a styled <div> pretending to be clickable, since it breaks keyboard and screen reader support.",
        examples: "<button onclick=\"submitForm()\">Submit</button> is keyboard-accessible by default; a <div onclick=\"...\"> is not, unless you add extra work to fix it.",
        interactive: "Take a page built entirely from <div>s and refactor it into header, nav, main, and footer.",
        commonMistakes: ["Using <div> for buttons and links", "Wrapping the whole page in one giant <div> instead of landmarks", "Using <section> without a heading inside it"],
        memoryAid: "If there's already a tag for it, don't reach for <div>.",
        exercises: ["Refactor a div-only layout into semantic landmarks.", "Replace a clickable div with a real <button>.", "Add one <article> for a blog post with a heading inside it."],
        quiz: { q: "Which element should wrap the primary content of a page?", options: ["<div>", "<main>", "<span>", "<b>"], answer: 1 },
        miniProject: "Refactor an existing page (like your Mini Project from this course) to use fully semantic landmarks throughout.",
        summary: "Semantic HTML improves accessibility and search ranking by describing content meaningfully, not just visually.",
        revision: "Before using <div>, ask: is there already a tag that means this?",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Create a landing page with a hero, benefits section, and clear calls to action.",
        introduction: "This project pulls together everything from the course so far into one real landing page.",
        why: "Building a full page - not just isolated exercises - is what actually cements HTML and CSS skills.",
        simpleExplanation: "You'll build a hero section, a benefits/features section, and a call-to-action, all responsive and semantic.",
        analogy: "Think of this like a dress rehearsal before the final show - everything you've learned, performed together.",
        visual: "<header>...</header>\n<main>\n  <section class=\"hero\">...</section>\n  <section class=\"features\">...</section>\n  <section class=\"cta\">...</section>\n</main>\n<footer>...</footer>",
        explanation: "Set up your files first: index.html, and a css/style.css. Start with mobile layout, add flexbox/grid for the features section, and use real semantic tags throughout. Recommended tools: VS Code as your editor, and the free 'Live Server' VS Code extension so the page auto-refreshes as you save.",
        examples: "A hero needs a heading, a short supporting paragraph, and one clear button (e.g. \"Get Started\") - avoid competing calls to action.",
        interactive: "Sketch your layout on paper first (hero, 3 features, CTA), then build it section by section, checking mobile width as you go.",
        commonMistakes: ["Starting with desktop layout and retrofitting mobile", "Too many competing buttons instead of one clear action", "Skipping alt text and labels under time pressure"],
        memoryAid: "Structure first (semantic HTML), then style (CSS), then respond (media queries).",
        exercises: ["Build the hero section with a heading, subtext, and one CTA button.", "Build a 3-item features section using flexbox or grid.", "Make the whole page responsive down to 375px."],
        quiz: { q: "What should you build first when starting a new landing page?", options: ["The animations", "Mobile layout and semantic structure", "The favicon", "The footer"], answer: 1 },
        miniProject: "Complete a full one-page landing site: hero, features, and CTA, fully responsive and semantic.",
        summary: "This project combines structure, styling, and responsiveness into one complete, real page.",
        revision: "Review your finished page against the whole course: is it semantic, styled with intention, and responsive?",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Ship a complete portfolio-style webpage using the full course roadmap.",
        introduction: "This is your capstone: a complete, polished, portfolio-ready page you can actually publish and share.",
        why: "A finished, live project is the strongest proof of your skills - stronger than any certificate.",
        simpleExplanation: "Build a multi-section personal portfolio page and publish it for free so it has a real URL.",
        analogy: "This is the difference between practicing scales and playing a full song for an audience.",
        visual: "index.html + css/style.css + optional js/script.js, deployed to a free static host.",
        explanation: "Include an intro/hero, an about or skills section, a projects or work section, and a contact section with a real mailto: link or contact form. To publish for free: create a GitHub account, push your project to a repository, and enable GitHub Pages in the repo settings - or drag-and-drop the folder into Netlify Drop for an instant live link.",
        examples: "A strong portfolio hero includes your name, a one-line description of what you do, and a photo or simple illustration.",
        interactive: "Once built, share your live link and ask two people to try it on their phone - note anything that feels confusing or broken.",
        commonMistakes: ["Publishing without testing on a real phone", "Forgetting a working contact method", "No clear next step for a visitor (like a resume link or contact button)"],
        memoryAid: "Build it, test it on mobile, then ship it - a project isn't done until it's live.",
        exercises: ["Write your portfolio content (bio, 3 project blurbs) before touching CSS.", "Build and style all sections responsively.", "Deploy the finished page with GitHub Pages or Netlify."],
        quiz: { q: "What's a free way to publish a static HTML site?", options: ["It's impossible without a paid server", "GitHub Pages or Netlify", "Only through a domain registrar", "Email attachment"], answer: 1 },
        miniProject: "Publish your finished portfolio page to a live URL and share it in your Skillex profile.",
        summary: "A published, working portfolio page is the real-world outcome of this course - not just a local file.",
        revision: "Revisit this project every few months and update it as your skills grow.",
        nextLesson: ""
      },
    ],
    realLife: ["Build a one-page website for a freelance client", "Use the layout in a startup landing page", "Turn your notes into a portfolio site"],
    practice: ["Create a landing page with hero, features, and CTA", "Rebuild a wireframe from a screenshot", "Measure your layout on mobile and tablet"],
    projects: ["Launch a landing page for a product or event", "Create a personal portfolio page", "Build a reusable component library for your projects"]
  },
  {
    id: "javascript",
    title: "JavaScript",
    description: "Add real interactions to web apps so interfaces feel responsive and production-ready.",
    category: "Development",
    level: "Intermediate",
    time: "6 weeks",
    intro: "Move from static pages to interactive applications by learning how JavaScript manages data, events, and user flows in real time.",
    roadmap: [
      "Week 1: Learn variables, data types, operators, and conditional logic.",
      "Week 2: Practice functions, arrays, objects, and loops with small exercises.",
      "Week 3: Connect your code to the DOM and respond to real user events.",
      "Week 4: Use modern JavaScript features and fetch data from APIs.",
      "Week 5: Add persistence and build a polished mini project.",
      "Week 6: Finish a complete interactive app with a final project."
    ],
    outcome: "Create a working dashboard with filters, tabs, and progress updates.",
    objectives: ["Write clean functions", "Manipulate the DOM", "Handle events"],
    modules: ["Variables", "Data Types", "Operators", "Functions", "Arrays", "Objects", "Loops", "Conditions", "DOM Manipulation", "Events", "ES6 Features", "Fetch API", "Async JavaScript", "Local Storage", "Mini Projects", "Final Project"],
    lessons: ["Variables", "Data Types", "Operators", "Functions", "Arrays", "Objects", "Loops", "Conditions", "DOM Manipulation", "Events", "ES6 Features", "Fetch API", "Async JavaScript", "Local Storage", "Mini Projects", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Variables", description: "Store data with confidence and write maintainable code." },
        { title: "Data Types", description: "Understand strings, numbers, booleans, and null values in everyday apps." },
        { title: "Operators", description: "Use arithmetic, comparison, and logical operators to make decisions." },
        { title: "Functions", description: "Reuse behavior across buttons, forms, and UI states." },
        { title: "Arrays and Objects", description: "Organize related information for projects, users, and tasks." }
      ],
      intermediate: [
        { title: "Loops and Conditions", description: "Repeat work without writing duplicate code and respond to data changes." },
        { title: "DOM Manipulation", description: "Update content and styles dynamically based on user actions." },
        { title: "Events", description: "Connect clicks, submissions, and keyboard inputs to useful behavior." },
        { title: "ES6 Features", description: "Adopt modern syntax such as template literals, destructuring, and arrow functions." },
        { title: "Fetch API", description: "Bring dynamic data into your interface from real services." }
      ],
      advanced: [
        { title: "Async JavaScript", description: "Handle waiting states and asynchronous tasks with confidence." },
        { title: "Local Storage", description: "Persist user progress, settings, and saved content in the browser." },
        { title: "Mini Projects", description: "Build small apps such as a task list, quiz, or filterable catalog." },
        { title: "Final Project", description: "Create a polished interactive dashboard that ties the course together." }
      ]
    },
    lessonDetails: [
      {
        title: "Variables",
        description: "Store data with confidence and write maintainable code.",
        introduction: "Variables hold information that your program can use and update.",
        why: "Without variables, code cannot remember user input, counts, or values.",
        simpleExplanation: "A variable is a named box where you store information.",
        analogy: "Think of a variable as a labeled container in a toolbox.",
        visual: "let score = 10;\nscore = score + 1;",
        explanation: "Use let, const, or var to declare variables. Prefer let and const for clarity.",
        examples: "const name = 'Ada'; let age = 20;",
        interactive: "Create a variable for your favorite hobby and display it on the page.",
        commonMistakes: ["Reassigning const values", "Using unclear names", "Forgetting semicolons is not fatal but can reduce readability"],
        memoryAid: "Name variables clearly and keep them meaningful.",
        exercises: ["Create variables for your name and favorite color.", "Update a counter variable in a small script."],
        quiz: { q: "Which keyword should be used when the value should not change?", options: ["let", "const", "var", "if"], answer: 1 },
        miniProject: "Build a tiny profile card that displays a name and favorite language from variables.",
        summary: "Variables store data that your code can use and update.",
        revision: "Use clear names and choose let/const based on whether the value changes.",
        nextLesson: "Data Types"
      },
      {
        title: "Data Types",
        description: "Understand strings, numbers, booleans, and null values in everyday apps.",
        introduction: "Data comes in different forms, and JavaScript needs to recognize each one.",
        why: "You need the right data type to perform the right operations safely.",
        simpleExplanation: "A string is text, a number is numeric, and a boolean is true or false.",
        analogy: "Different boxes are used for different items - one for books, one for tools, one for fruit.",
        visual: "const title = 'Hello';\nconst age = 25;\nconst isReady = true;",
        explanation: "JavaScript has primitive types such as string, number, boolean, undefined, and null.",
        examples: "console.log(typeof 'Skillex');",
        interactive: "Write a short script that prints different values and their types.",
        commonMistakes: ["Confusing strings and numbers", "Forgetting that true/false are booleans"],
        memoryAid: "Use typeof to inspect data types while you learn.",
        exercises: ["Create one string, one number, and one boolean.", "Print each type to the console."],
        quiz: { q: "What type is true?", options: ["string", "number", "boolean", "object"], answer: 2 },
        miniProject: "Create a small script that reports the type of several values.",
        summary: "JavaScript uses different data types to represent information correctly.",
        revision: "Use typeof to understand values and avoid type errors.",
        nextLesson: "Operators"
      },
      {
        title: "Operators",
        description: "Use arithmetic, comparison, and logical operators to make decisions.",
        introduction: "Operators help your code make calculations and comparisons.",
        why: "They power logic for totals, checks, and conditions.",
        simpleExplanation: "Use +, -, *, / for math and ===, <, > to compare values.",
        analogy: "Operators are like the tools used to measure and compare things quickly.",
        visual: "let total = 3 + 2;\nlet ready = total > 4;",
        explanation: "JavaScript supports arithmetic, comparison, and logical operators such as && and ||.",
        examples: "const isAdult = age >= 18;",
        interactive: "Build a small script that evaluates whether two values satisfy a condition.",
        commonMistakes: ["Using = instead of == or ===", "Forgetting operator precedence"],
        memoryAid: "Read expressions slowly and test them in the console.",
        exercises: ["Calculate a total with arithmetic operators", "Compare two numbers"],
        quiz: { q: "Which operator checks whether two values are equal?", options: ["=", "==", "===", "+"], answer: 2 },
        miniProject: "Create a small score calculator for a game or quiz.",
        summary: "Operators let code calculate values and make comparisons.",
        revision: "Practice simple calculations and comparisons until they feel natural.",
        nextLesson: "Functions"
      },
      {
        title: "Functions",
        description: "Reuse behavior across buttons, forms, and UI states.",
        introduction: "Functions package a block of code so you can run it again anywhere, with different inputs, instead of copy-pasting.",
        why: "Real apps reuse the same logic dozens of times (validating a form, formatting a price) - functions are how you avoid repeating yourself.",
        simpleExplanation: "A function takes inputs (parameters), does something, and can return a result.",
        analogy: "A function is like a recipe: give it ingredients (parameters), follow the steps, and get a dish (return value) out.",
        visual: "function greet(name) {\n  return `Hello, ${name}!`;\n}\nconsole.log(greet('Ada'));",
        explanation: "Use function name() {} for named functions, or arrow functions like const add = (a, b) => a + b; for short ones. A function only runs when called - defining it does nothing by itself. Setup tip: open your browser DevTools (F12 or right-click → Inspect → Console) to test small functions instantly without a full page reload.",
        examples: "const double = (n) => n * 2; console.log(double(5)); // 10",
        interactive: "Write a function that takes a price and a discount percentage and returns the final price, then test it with three different inputs.",
        commonMistakes: ["Forgetting to call the function (missing parentheses)", "Forgetting return, so the function gives back undefined", "Confusing parameters with the arguments passed in"],
        memoryAid: "Define once, call many times - a function is a reusable recipe.",
        exercises: ["Write a function that adds two numbers.", "Write a function that returns whether a number is even.", "Write a function that greets a user by name using a template literal."],
        quiz: { q: "What keyword returns a value from a function?", options: ["give", "return", "output", "send"], answer: 1 },
        miniProject: "Build a small tip calculator: a function that takes a bill total and tip percentage and returns the total with tip.",
        summary: "Functions bundle reusable logic that takes inputs and can return outputs, keeping code organized and DRY.",
        revision: "Whenever you copy-paste a block of code, that's usually a sign it should become a function.",
        nextLesson: "Arrays and Objects"
      },
      {
        title: "Arrays and Objects",
        description: "Organize related information for projects, users, and tasks.",
        introduction: "Arrays hold ordered lists of values, and objects hold named properties - together they represent almost any real-world data.",
        why: "A list of skills, a user's profile, a swap request - all of this data is modeled with arrays and objects in every real app.",
        simpleExplanation: "An array is a list in square brackets [1, 2, 3]; an object is key-value pairs in curly braces { name: 'Ada' }.",
        analogy: "An array is like a numbered shelf of items; an object is like a labeled filing folder where each document has a name.",
        visual: "const skills = ['HTML', 'CSS', 'JS'];\nconst user = { name: 'Ada', level: 'Beginner' };\nconsole.log(skills[0], user.name);",
        explanation: "Access array items by index (array[0] is the first item) and object properties by dot notation (object.property) or brackets (object['property']). Arrays have built-in methods like .push(), .map(), and .filter() that objects don't.",
        examples: "const swaps = [{ skill: 'Python', status: 'pending' }, { skill: 'Design', status: 'done' }]; is an array of objects - a very common pattern.",
        interactive: "Build an array of 3 user objects (name, skill) and loop through it to print each one's name and skill.",
        commonMistakes: ["Confusing array index (0-based) with a count", "Trying to access a property that doesn't exist and getting undefined", "Mutating an array accidentally when you meant to copy it"],
        memoryAid: "Square brackets for lists, curly braces for labeled data - arrays index by number, objects index by name.",
        exercises: ["Create an array of 5 favorite movies and print the third one.", "Create an object representing yourself with name, age, and hobby.", "Create an array of objects representing 3 skills, each with a title and level."],
        quiz: { q: "How do you access the first item of an array called items?", options: ["items.first", "items[0]", "items(1)", "items.get(0)"], answer: 1 },
        miniProject: "Model a small skill catalog as an array of objects, and write code that prints each skill's title and level.",
        summary: "Arrays organize ordered lists; objects organize named data - most real data combines both.",
        revision: "Practice reading nested data like array-of-objects until it feels natural.",
        nextLesson: "Loops and Conditions"
      },
      {
        title: "Loops and Conditions",
        description: "Repeat work without writing duplicate code and respond to data changes.",
        introduction: "Loops repeat an action over a list, and conditions let your code branch based on data.",
        why: "Rendering a list of skill cards, checking if a form is valid - both rely on loops and conditions constantly.",
        simpleExplanation: "Use for or .forEach()/.map() to repeat over items, and if/else to branch on a condition.",
        analogy: "A loop is like going down a checklist item by item; a condition is a fork in the road based on what you find.",
        visual: "for (const skill of skills) {\n  console.log(skill);\n}\nif (skills.length === 0) {\n  console.log('No skills yet');\n}",
        explanation: "for...of is the cleanest way to loop over array values. Array methods like .map() (transform each item into a new array) and .filter() (keep only matching items) are used constantly when building UI from data.",
        examples: "const beginnerSkills = skills.filter(s => s.level === 'Beginner'); returns only beginner-level skills.",
        interactive: "Given an array of skill objects, use .filter() to find all 'Design' category skills, then loop over the result and print their titles.",
        commonMistakes: ["Off-by-one errors in manual for loops", "Using == instead of === in conditions", "Forgetting that .map() returns a new array instead of changing the original"],
        memoryAid: "Loop to repeat, condition to decide - .filter() keeps, .map() transforms.",
        exercises: ["Loop over an array and print only even numbers.", "Use .filter() to get all skills above a certain level.", "Use .map() to turn an array of names into an array of greeting strings."],
        quiz: { q: "Which array method returns a new array with only matching items?", options: [".map()", ".filter()", ".forEach()", ".push()"], answer: 1 },
        miniProject: "Given an array of skill objects, build a small script that filters by category and prints a formatted list.",
        summary: "Loops repeat work over collections, and conditions let your code make decisions based on data.",
        revision: "Reach for .filter()/.map() before a manual for loop when working with arrays - it's usually cleaner.",
        nextLesson: "DOM Manipulation"
      },
      {
        title: "DOM Manipulation",
        description: "Update content and styles dynamically based on user actions.",
        introduction: "The DOM (Document Object Model) is the live, in-memory version of your HTML that JavaScript can read and change.",
        why: "This is how JavaScript actually changes what's on screen - adding a card, showing an error, updating a counter.",
        simpleExplanation: "Use document.querySelector() to find an element, then change its .textContent, .innerHTML, or .style.",
        analogy: "The DOM is like a live stage set - JavaScript can walk on stage and rearrange the furniture while the show is running.",
        visual: "const title = document.querySelector('h1');\ntitle.textContent = 'Welcome back!';\ntitle.style.color = 'purple';",
        explanation: "querySelector('.class') or ('#id') finds one element; querySelectorAll() finds all matches. Use .textContent for plain text (safe) and .innerHTML only when you need to insert HTML (be careful, since it can introduce security issues with untrusted input).",
        examples: "document.querySelector('#skills-grid').innerHTML = skills.map(s => `<div>${s.title}</div>`).join(''); renders a list of cards from data.",
        interactive: "Select a heading on a test page and change its text and color from the console.",
        commonMistakes: ["Running the script before the DOM has loaded, so querySelector returns null", "Using innerHTML with unescaped user input", "Selecting the wrong element with an overly broad selector"],
        memoryAid: "Find it with querySelector, then change it - text, style, or attributes.",
        exercises: ["Select a paragraph and change its text.", "Select a button and change its background color on the fly.", "Build a small list of items into the page using innerHTML from an array."],
        quiz: { q: "Which method finds a single element by CSS selector?", options: ["document.find()", "document.querySelector()", "document.getAll()", "document.select()"], answer: 1 },
        miniProject: "Build a simple counter: a number on the page and two buttons (+/-) that update it via DOM manipulation.",
        summary: "The DOM lets JavaScript read and change what's actually shown on the page in real time.",
        revision: "Always check: does the element exist before you try to change it? Put scripts at the end of the body, or use defer.",
        nextLesson: "Events"
      },
      {
        title: "Events",
        description: "Connect clicks, submissions, and keyboard inputs to useful behavior.",
        introduction: "Events are how your code reacts to what a user does - clicking, typing, submitting a form.",
        why: "Every interactive feature (a button, a search box, a form) is built on event listeners.",
        simpleExplanation: "Use element.addEventListener('click', function) to run code when something happens.",
        analogy: "An event listener is like a doorbell - nothing happens until someone presses the button, then your response runs.",
        visual: "const button = document.querySelector('#save-btn');\nbutton.addEventListener('click', () => {\n  console.log('Saved!');\n});",
        explanation: "Common events: 'click' for buttons, 'submit' for forms (remember to call event.preventDefault() to stop the page reloading), and 'input' for live typing feedback. The event object passed to your handler often has useful info like event.target.",
        examples: "form.addEventListener('submit', (e) => { e.preventDefault(); console.log('Form data captured'); });",
        interactive: "Add a click listener to a button that toggles a 'dark-mode' class on the body.",
        commonMistakes: ["Forgetting preventDefault() on a form submit, causing an unwanted page reload", "Attaching the listener before the element exists in the DOM", "Confusing 'click' with 'change' for inputs"],
        memoryAid: "addEventListener(event, whatToDo) - nothing runs until the event fires.",
        exercises: ["Add a click listener that shows an alert.", "Add a submit listener to a form that prevents the default reload and logs the input value.", "Add an input listener that shows live character count as someone types."],
        quiz: { q: "What stops a form from reloading the page on submit?", options: ["event.stop()", "event.preventDefault()", "return false only", "Nothing can stop it"], answer: 1 },
        miniProject: "Build a small live search box: as the user types, filter and re-render a list of items below it.",
        summary: "Event listeners connect user actions (clicks, typing, submitting) to your JavaScript logic.",
        revision: "Remember event.preventDefault() for forms, and always check the element exists before attaching a listener.",
        nextLesson: "ES6 Features"
      },
      {
        title: "ES6 Features",
        description: "Adopt modern syntax such as template literals, destructuring, and arrow functions.",
        introduction: "ES6 (2015) introduced cleaner syntax that's now the standard way modern JavaScript is written.",
        why: "Almost every modern codebase and tutorial uses these features - knowing them is essential for reading real-world code.",
        simpleExplanation: "Template literals build strings with ${}, destructuring pulls values out of objects/arrays quickly, and arrow functions are a shorter function syntax.",
        analogy: "Think of ES6 features as shortcuts a fluent speaker uses instead of long, formal sentences - same meaning, faster to write and read.",
        visual: "const { name, level } = user;\nconst greeting = `Hi ${name}, you're at ${level} level!`;\nconst square = n => n * n;",
        explanation: "Template literals (backticks) let you embed variables directly in strings instead of concatenating with +. Destructuring const { a, b } = obj; pulls named properties into variables in one line. The spread operator (...array) copies or merges arrays and objects.",
        examples: "const updatedUser = { ...user, level: 'Advanced' }; creates a new object with one property changed, without mutating the original.",
        interactive: "Rewrite an old-style string concatenation as a template literal, and destructure two properties out of an object in one line.",
        commonMistakes: ["Mixing quotes and template literals inconsistently", "Forgetting the ... spread when copying objects, causing accidental mutation", "Destructuring a property name that doesn't exist and getting undefined"],
        memoryAid: "Backticks for strings with variables, curly braces to destructure, ... to spread/copy.",
        exercises: ["Convert a concatenated string to a template literal.", "Destructure name and email from a user object.", "Use spread to merge two small objects into one."],
        quiz: { q: "What symbol wraps a template literal string?", options: ["Double quotes", "Single quotes", "Backticks", "Parentheses"], answer: 2 },
        miniProject: "Refactor an earlier exercise (like the profile card) to use template literals and destructuring throughout.",
        summary: "ES6 features like template literals, destructuring, and spread make modern JavaScript shorter and easier to read.",
        revision: "Whenever you see string concatenation with +, consider converting it to a template literal.",
        nextLesson: "Fetch API"
      },
      {
        title: "Fetch API",
        description: "Bring dynamic data into your interface from real services.",
        introduction: "The fetch() function lets JavaScript request data from a server or API over the network.",
        why: "Real apps load live data - weather, prices, user records - from APIs instead of hardcoding it.",
        simpleExplanation: "fetch(url) sends a request and returns a promise that resolves to a response you can turn into JSON.",
        analogy: "fetch is like sending a letter to a server and waiting for a reply envelope with the answer inside.",
        visual: "fetch('https://api.example.com/skills')\n  .then(res => res.json())\n  .then(data => console.log(data))\n  .catch(err => console.error(err));",
        explanation: "fetch() is asynchronous - it doesn't block the rest of your code while waiting. Always handle errors with .catch() or try/catch, since networks fail. A free public API like https://jsonplaceholder.typicode.com is great for practicing without needing your own backend.",
        examples: "const res = await fetch('/api/users'); const users = await res.json(); is the modern async/await style of the same request.",
        interactive: "Fetch data from https://jsonplaceholder.typicode.com/users and render the first 5 names into a list on the page.",
        commonMistakes: ["Forgetting to call .json() to parse the response body", "Not handling errors when the network fails or the URL is wrong", "Trying to use the data before the fetch has resolved"],
        memoryAid: "fetch, then .json(), then use the data - and always catch errors.",
        exercises: ["Fetch a list of posts from a public API and log the titles.", "Handle a fetch error by showing a friendly message on the page.", "Render fetched data into HTML cards on the page."],
        quiz: { q: "What does fetch() return?", options: ["The data immediately", "A promise", "A string", "Nothing"], answer: 1 },
        miniProject: "Build a small 'random user' viewer that fetches from a public API and displays a new profile each time a button is clicked.",
        summary: "fetch() brings real, live data into your app from external services using promises.",
        revision: "Practice the fetch → .json() → use-data pattern until it's automatic, and always plan for errors.",
        nextLesson: "Async JavaScript"
      },
      {
        title: "Async JavaScript",
        description: "Handle waiting states and asynchronous tasks with confidence.",
        introduction: "Asynchronous code lets JavaScript keep running while it waits for something slow, like a network request or a timer.",
        why: "Without async handling, a slow request would freeze the entire page until it finished.",
        simpleExplanation: "async/await lets you write asynchronous code that reads top-to-bottom like normal code, instead of nested callbacks.",
        analogy: "It's like ordering food at a counter and getting a buzzer - you don't stand frozen at the counter, you go sit down and the buzzer tells you when it's ready.",
        visual: "async function loadSkills() {\n  const res = await fetch('/api/skills');\n  const data = await res.json();\n  return data;\n}",
        explanation: "Mark a function async to use await inside it. await pauses that function (not the whole page) until the promise resolves. Wrap awaited calls in try/catch to handle errors cleanly.",
        examples: "try {\n  const data = await loadSkills();\n} catch (err) {\n  console.error('Failed to load', err);\n}",
        interactive: "Convert a .then()-chain fetch call into an async/await function with a try/catch block.",
        commonMistakes: ["Forgetting the async keyword on a function that uses await", "Not handling rejected promises, causing silent failures", "Awaiting inside a regular (non-async) function, which throws an error"],
        memoryAid: "async marks the function, await pauses just that function until the promise settles.",
        exercises: ["Write an async function that fetches and returns JSON data.", "Add a try/catch around an await call and log a friendly error.", "Show a 'Loading...' message while an async fetch is in progress."],
        quiz: { q: "What keyword pauses execution until a promise resolves?", options: ["pause", "await", "stop", "hold"], answer: 1 },
        miniProject: "Build a loading state: show 'Loading...' text, fetch data asynchronously, then replace it with the real content (or an error message).",
        summary: "async/await makes asynchronous code readable and lets pages stay responsive while waiting on slow tasks.",
        revision: "Always pair await with try/catch so failures are handled gracefully, not silently.",
        nextLesson: "Local Storage"
      },
      {
        title: "Local Storage",
        description: "Persist user progress, settings, and saved content in the browser.",
        introduction: "localStorage lets your app save small pieces of data in the browser so it's still there after a page refresh.",
        why: "This is how features like saved theme preference, saved progress, or a shopping cart survive a page reload without a backend.",
        simpleExplanation: "Use localStorage.setItem(key, value) to save and localStorage.getItem(key) to read, storing everything as strings.",
        analogy: "localStorage is like a sticky note the browser keeps on your desk - it's still there next time you sit down, but only on that computer.",
        visual: "localStorage.setItem('theme', 'dark');\nconst theme = localStorage.getItem('theme');",
        explanation: "localStorage only stores strings, so use JSON.stringify() to save objects/arrays and JSON.parse() to read them back. Data persists until explicitly cleared - it is per-browser, not shared across devices or synced to a server.",
        examples: "localStorage.setItem('savedSkills', JSON.stringify(['html-css', 'python']));\nconst saved = JSON.parse(localStorage.getItem('savedSkills') || '[]');",
        interactive: "Save a small settings object (like theme + font size) to localStorage, then reload the page and read it back.",
        commonMistakes: ["Forgetting JSON.stringify/parse and getting '[object Object]'", "Assuming localStorage syncs across devices (it doesn't)", "Not handling the case where the key doesn't exist yet"],
        memoryAid: "Stringify to save, parse to read - localStorage only speaks strings.",
        exercises: ["Save your name to localStorage and greet yourself with it on page load.", "Save an array of favorite items as JSON.", "Add a 'clear data' button that calls localStorage.clear()."],
        quiz: { q: "What must you do before saving an object to localStorage?", options: ["Nothing, objects save directly", "JSON.stringify() it", "Convert it to a number", "Encrypt it"], answer: 1 },
        miniProject: "Build a small notes app that saves and loads a list of notes from localStorage, surviving page refresh.",
        summary: "localStorage persists small amounts of data in the browser across page reloads, using JSON to store complex data.",
        revision: "Remember: it's per-browser only, string-only, and needs JSON.stringify/parse for anything beyond plain text.",
        nextLesson: "Mini Projects"
      },
      {
        title: "Mini Projects",
        description: "Build small apps such as a task list, quiz, or filterable catalog.",
        introduction: "This lesson combines DOM manipulation, events, and storage into complete, small working apps.",
        why: "Small finished projects are what actually prove you can use JavaScript, more than isolated exercises.",
        simpleExplanation: "Pick one small app (to-do list, quiz, or filterable catalog) and build it end-to-end.",
        analogy: "This is like a chef finally cooking a full dish, not just practicing individual knife cuts.",
        visual: "State (array) -> render(state) to the DOM -> event listener updates state -> render() again",
        explanation: "A good pattern for small apps: keep your data in one array (the 'state'), write one render() function that redraws the UI from that array, and call render() again every time the state changes. This keeps the UI and data in sync without confusion.",
        examples: "function render() {\n  list.innerHTML = tasks.map(t => `<li>${t.text}</li>`).join('');\n}\nfunction addTask(text) {\n  tasks.push({ text });\n  render();\n}",
        interactive: "Build a to-do list: add a task via a form, render the list, and let users delete a task by clicking it.",
        commonMistakes: ["Updating the DOM directly instead of updating state and re-rendering", "Forgetting to persist state to localStorage between reloads", "Not clearing the input field after adding an item"],
        memoryAid: "Change the data, then re-render - don't hand-edit the DOM piece by piece.",
        exercises: ["Build a task list with add and delete.", "Build a 3-question quiz that shows a final score.", "Build a filterable list of items with a search input."],
        quiz: { q: "What's a reliable pattern for keeping UI and data in sync?", options: ["Edit the DOM directly for every change", "Keep data in one place and re-render from it", "Reload the page after every change", "Avoid using variables"], answer: 1 },
        miniProject: "Choose one: a to-do list, a quiz app, or a filterable product catalog - build it fully with add/edit/delete and localStorage persistence.",
        summary: "Small complete projects combine everything from this course - state, rendering, events, and storage.",
        revision: "Before the final project, make sure you're comfortable with the state → render → event loop pattern.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Create a polished interactive dashboard that ties the course together.",
        introduction: "This capstone project combines fetching data, rendering it, handling events, and persisting state into one polished dashboard.",
        why: "A working, deployed dashboard is strong, concrete proof of real JavaScript ability for a portfolio.",
        simpleExplanation: "Build a dashboard that loads data (from an API or a local array), lets users filter/sort it, and saves preferences with localStorage.",
        analogy: "This is the full concert after weeks of practicing individual pieces.",
        visual: "fetch data -> render cards -> filter/sort controls -> save preference to localStorage -> re-render on reload",
        explanation: "Structure the project with clear sections: a data layer (fetch or local array), a state object (current filters/sort), a render() function, and event listeners that update state and re-render. Deploy the finished project for free with GitHub Pages or Netlify Drop so it's a real, shareable link.",
        examples: "A skill-tracking dashboard: fetch a list of skills, let users filter by category, sort by progress, and remember the last filter used via localStorage.",
        interactive: "Plan your dashboard's data and 3 core features on paper before writing any code, then build one feature at a time.",
        commonMistakes: ["Trying to build every feature at once instead of one at a time", "Skipping error handling on the fetch calls", "Not testing on mobile before calling it done"],
        memoryAid: "Plan the data and features first, build one feature fully before starting the next.",
        exercises: ["Build the data-loading and rendering layer first.", "Add one interactive filter or sort control.", "Persist the user's last-used filter with localStorage."],
        quiz: { q: "What's a good first step before coding a final project?", options: ["Write all the CSS first", "Plan the data and core features", "Deploy immediately", "Skip planning and start coding"], answer: 1 },
        miniProject: "Ship a complete, deployed interactive dashboard with real data, filtering, and persisted preferences.",
        summary: "The final project proves end-to-end JavaScript skill: fetching, rendering, interactivity, and persistence, deployed live.",
        revision: "Revisit this project as a portfolio piece and keep improving it as you learn more.",
        nextLesson: ""
      },
    ],
    realLife: ["Power interactive dashboards and forms", "Add live filtering to product pages", "Create reusable UI components"],
    practice: ["Build a searchable course catalog", "Add a dark mode toggle", "Create a progress tracker for lessons"],
    projects: ["Build a dynamic to-do app", "Create a searchable product catalog", "Design an interactive dashboard for your own data"]
  },
  {
    id: "python",
    title: "Python",
    description: "Use Python to solve practical problems and automate repetitive work with confidence.",
    category: "Development",
    level: "Beginner",
    time: "5 weeks",
    intro: "Learn programming by solving real tasks with Python, from writing your first script to automating everyday workflows.",
    roadmap: [
      "Week 1: Set up Python and learn the syntax behind simple scripts.",
      "Week 2: Practice conditionals, loops, and functions to solve common problems.",
      "Week 3: Read and write files while building practical automation exercises.",
      "Week 4: Create reusable tools and improve your problem-solving process.",
      "Week 5: Complete a mini automation project and a final capstone."
    ],
    outcome: "Automate a simple workflow such as data cleanup or daily reporting.",
    objectives: ["Write beginner scripts", "Solve problems with logic", "Automate tasks"],
    modules: ["Getting Started", "Conditionals", "Loops", "Functions", "Files", "Projects"],
    lessons: ["Getting Started", "Conditionals", "Loops", "Functions", "Files", "Projects"],
    curriculum: {
      beginner: [
        { title: "Getting Started", description: "Set up your environment and write your first working script." },
        { title: "Conditionals", description: "Create logic that responds to different inputs and scenarios." },
        { title: "Loops", description: "Repeat work without rewriting code manually." }
      ],
      intermediate: [
        { title: "Functions", description: "Organize your work into reusable building blocks." },
        { title: "Files", description: "Read and write data for automation and reporting tasks." },
        { title: "Error Handling", description: "Make your scripts more reliable by handling problems gracefully." }
      ],
      advanced: [
        { title: "Mini Project", description: "Build a practical automation task such as renaming files or cleaning a CSV." },
        { title: "Final Project", description: "Create a small app or workflow that saves time in a realistic setting." }
      ]
    },
    lessonDetails: [
      {
        title: "Getting Started",
        description: "Set up your environment and write your first working script.",
        introduction: "Python is one of the easiest languages to learn because its syntax is readable and practical.",
        why: "Python helps you automate tasks, analyze data, and build tools without unnecessary complexity.",
        simpleExplanation: "Python uses indentation to define blocks of code, so readable structure matters.",
        analogy: "Think of Python as writing instructions in a clear, step-by-step notebook.",
        visual: "print('Hello')\nname = 'Mina'\nprint(name)",
        explanation: "A Python script runs line by line. Use print() to display output and variables to hold values.",
        examples: "name = 'Alice'\nprint('Hello', name)",
        interactive: "Create a small script that greets a user using a variable.",
        commonMistakes: ["Incorrect indentation", "Confusing assignment with equality", "Using unclear variable names"],
        memoryAid: "Keep indentation consistent and read code slowly.",
        exercises: ["Print your name", "Store a number and print it", "Create a greeting message"],
        quiz: { q: "What function prints output in Python?", options: ["echo()", "print()", "show()", "write()"], answer: 1 },
        miniProject: "Build a one-page Python script that welcomes a learner and shows their goals.",
        summary: "Python begins with simple scripts and clear syntax.",
        revision: "Practice printing, storing values, and writing short scripts every day.",
        nextLesson: "Conditionals"
      },
      {
        title: "Conditionals",
        description: "Create logic that responds to different inputs and scenarios.",
        introduction: "Conditionals let your program make choices.",
        why: "Real applications react differently depending on input, date, or user action.",
        simpleExplanation: "If a condition is true, do one thing; otherwise, do something else.",
        analogy: "Like a decision tree: if the weather is sunny, go outside; otherwise, stay in.",
        visual: "if age >= 18:\n    print('Adult')\nelse:\n    print('Minor')",
        explanation: "Use if, elif, and else to build decision logic.",
        examples: "if score >= 50: print('Pass')",
        interactive: "Write a script that checks whether a user is old enough to vote.",
        commonMistakes: ["Forgetting the colon", "Indenting incorrectly", "Using = instead of =="],
        memoryAid: "Remember: == checks equality, = assigns a value.",
        exercises: ["Check if a number is positive", "Create a pass/fail decision based on score"],
        quiz: { q: "Which operator checks equality in Python?", options: ["=", "==", "=>", "!="], answer: 1 },
        miniProject: "Build a simple quiz checker that evaluates answers and gives feedback.",
        summary: "Conditionals allow programs to make choices based on data.",
        revision: "Practice if/elif/else until the structure feels natural.",
        nextLesson: "Loops"
      },
      {
        title: "Loops",
        description: "Repeat work without rewriting code manually.",
        introduction: "Loops let Python repeat an action over a list of items or a set number of times.",
        why: "Automation is fundamentally about doing the same thing to many items - renaming 100 files, checking 500 rows - loops make that possible.",
        simpleExplanation: "Use for item in list: to repeat over each item, or while condition: to repeat until something changes.",
        analogy: "A for loop is like going through a stack of mail one envelope at a time until the stack is empty.",
        visual: "names = ['Ada', 'Grace', 'Alan']\nfor name in names:\n    print(f'Hello, {name}')",
        explanation: "for loops are best when you know what you're iterating over (a list, a range). while loops repeat until a condition becomes false - useful when you don't know the exact number of repetitions in advance.",
        examples: "for i in range(5):\n    print(i)  # prints 0 through 4",
        interactive: "Write a loop that prints the numbers 1 through 10, then modify it to print only even numbers.",
        commonMistakes: ["Creating an infinite while loop by forgetting to update the condition", "Off-by-one errors with range()", "Modifying a list while looping over it"],
        memoryAid: "for = 'for each item', while = 'while this is still true'.",
        exercises: ["Print numbers 1-10 with a for loop.", "Use a while loop to count down from 5 to 1.", "Loop over a list of names and print a greeting for each."],
        quiz: { q: "Which loop is best when you already know the list of items to go through?", options: ["while", "for", "if", "def"], answer: 1 },
        miniProject: "Write a script that loops through a list of filenames and prints which ones end in '.csv'.",
        summary: "Loops repeat actions over lists or until a condition changes, forming the core of most automation scripts.",
        revision: "Practice both for and while loops until you know instinctively which one fits a task.",
        nextLesson: "Functions"
      },
      {
        title: "Functions",
        description: "Organize your work into reusable building blocks.",
        introduction: "Functions let you name and reuse a block of logic instead of repeating it everywhere.",
        why: "As scripts grow, functions keep code organized, testable, and much easier to fix when something breaks.",
        simpleExplanation: "Use def name(parameters): to define a function, and return to send back a result.",
        analogy: "A function is a labeled recipe card - write it once, use it whenever you need that dish.",
        visual: "def greet(name):\n    return f'Hello, {name}!'\n\nprint(greet('Mina'))",
        explanation: "Parameters are the inputs a function expects; arguments are the actual values passed in when calling it. A function without return gives back None by default. Setup tip: install Python from python.org, and use VS Code with the official Python extension for autocomplete and easy running.",
        examples: "def total_price(price, tax_rate):\n    return price + (price * tax_rate)\nprint(total_price(20, 0.08))",
        interactive: "Write a function that takes a list of numbers and returns their average.",
        commonMistakes: ["Forgetting return, so the function silently gives back None", "Using the same name for a parameter and an outside variable, causing confusion", "Not giving functions a clear, descriptive name"],
        memoryAid: "def to define, return to give something back - a function isn't useful until it's called.",
        exercises: ["Write a function that checks if a number is even.", "Write a function that returns the largest of three numbers.", "Write a function that takes a name and returns a formatted greeting."],
        quiz: { q: "What keyword defines a function in Python?", options: ["function", "def", "func", "define"], answer: 1 },
        miniProject: "Build a small script with functions for calculating a rectangle's area and perimeter, and print both.",
        summary: "Functions organize logic into named, reusable, testable pieces - essential as scripts grow.",
        revision: "Whenever a block of code repeats, turn it into a function with a clear name.",
        nextLesson: "Files"
      },
      {
        title: "Files",
        description: "Read and write data for automation and reporting tasks.",
        introduction: "Reading and writing files lets your scripts work with real data - text files, CSVs, logs - not just data typed by hand.",
        why: "Almost every automation task starts by reading some existing file and ends by writing a new or updated one.",
        simpleExplanation: "Use open(filename, mode) with 'r' to read or 'w' to write, ideally inside a with block so the file closes automatically.",
        analogy: "Opening a file is like opening a notebook - read what's inside, or write new pages, then close it when you're done.",
        visual: "with open('notes.txt', 'r') as f:\n    content = f.read()\n    print(content)",
        explanation: "The with statement automatically closes the file even if an error happens partway through, which is safer than manually calling .close(). For structured data like spreadsheets, Python's built-in csv module reads and writes CSV files directly.",
        examples: "import csv\nwith open('data.csv') as f:\n    reader = csv.DictReader(f)\n    for row in reader:\n        print(row['name'])",
        interactive: "Create a small text file, write a few lines to it with Python, then read it back and print the contents.",
        commonMistakes: ["Opening a file without 'with', forgetting to close it", "Using mode 'w' on a file you meant to only read, which erases its contents", "Forgetting the file path is relative to where the script runs"],
        memoryAid: "with open(...) as f: - it opens, and closes itself automatically.",
        exercises: ["Write three lines to a new text file.", "Read a text file and count how many lines it has.", "Read a CSV file and print one column from every row."],
        quiz: { q: "Which file mode is used to write to a file (overwriting it)?", options: ["'r'", "'w'", "'x'", "'read'"], answer: 1 },
        miniProject: "Write a script that reads a list of names from a text file and writes a new file with a greeting for each name.",
        summary: "Python's open()/with pattern lets scripts safely read and write real files, including structured data like CSVs.",
        revision: "Always use with open(...) as f: - it's the safe default for file work.",
        nextLesson: "Error Handling"
      },
      {
        title: "Error Handling",
        description: "Make your scripts more reliable by handling problems gracefully.",
        introduction: "Error handling lets your script respond to problems (a missing file, bad input) instead of crashing.",
        why: "Real-world data is messy - a reliable automation script needs to survive unexpected input without stopping entirely.",
        simpleExplanation: "Wrap risky code in try: and handle problems in except: instead of letting the whole script crash.",
        analogy: "try/except is like a safety net under a tightrope walker - if something goes wrong, you catch it instead of falling all the way.",
        visual: "try:\n    value = int(input('Enter a number: '))\nexcept ValueError:\n    print('That was not a valid number.')",
        explanation: "Catch specific exceptions (like ValueError or FileNotFoundError) rather than a bare except, so you don't accidentally hide real bugs. You can also use finally: to run cleanup code whether or not an error occurred.",
        examples: "try:\n    with open('data.csv') as f:\n        pass\nexcept FileNotFoundError:\n    print('data.csv was not found - check the path.')",
        interactive: "Write a script that asks for a number and safely handles the case where the user types letters instead.",
        commonMistakes: ["Using a bare except: that silently hides all errors, including real bugs", "Not telling the user what actually went wrong", "Wrapping way too much code in one try block, making it hard to know what failed"],
        memoryAid: "try the risky part, except the specific problem, don't hide errors silently.",
        exercises: ["Handle a ValueError when converting user input to a number.", "Handle a FileNotFoundError when opening a missing file.", "Add a finally block that always prints 'Done' regardless of errors."],
        quiz: { q: "What's wrong with a bare `except:` with no error type?", options: ["Nothing, it's best practice", "It can hide real bugs by catching everything", "It's faster than specific exceptions", "It only works in Python 2"], answer: 1 },
        miniProject: "Add error handling to your file-reading script from the previous lesson so it doesn't crash on a missing file.",
        summary: "try/except lets scripts handle predictable problems gracefully instead of crashing entirely.",
        revision: "Catch specific exceptions, always tell the user what went wrong, and never silently swallow errors.",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Build a practical automation task such as renaming files or cleaning a CSV.",
        introduction: "This project combines loops, functions, file handling, and error handling into one real automation script.",
        why: "A working automation script - not just isolated exercises - is what proves you can apply Python to real problems.",
        simpleExplanation: "Pick a real repetitive task (renaming files, cleaning a messy CSV, summarizing data) and automate it fully.",
        analogy: "This is where the individual tools you've learned become an actual toolbox you can use on a real job.",
        visual: "read input file -> loop and clean/transform each row -> handle errors -> write output file",
        explanation: "Good structure: one function to read the data, one to clean/transform each item, and one to write the results, wrapped in error handling. Test on a small sample file first before running on real data.",
        examples: "A CSV cleaner might strip whitespace, fix inconsistent casing, and remove duplicate rows before writing a cleaned copy.",
        interactive: "Pick a messy CSV or folder of files you actually have, and write a script that cleans or organizes it.",
        commonMistakes: ["Running the script on real data before testing it on a small sample", "Overwriting the original file instead of writing to a new one", "Not handling rows with missing or malformed data"],
        memoryAid: "Test small, write to a new file, handle the messy rows - don't touch the original data directly.",
        exercises: ["Write a script that renames a batch of files by adding a prefix.", "Write a script that removes duplicate rows from a CSV.", "Write a script that summarizes a CSV column (total, average, count)."],
        quiz: { q: "Why should you test an automation script on a sample before running it on real data?", options: ["No reason, it's unnecessary", "To catch bugs before they affect real files", "Scripts run faster on samples", "Python requires it"], answer: 1 },
        miniProject: "Build and run a real automation script (file renamer, CSV cleaner, or data summarizer) on your own data.",
        summary: "This project turns individual Python skills into one practical, working automation tool.",
        revision: "Always test on a copy or sample of your data before running an automation script for real.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Create a small app or workflow that saves time in a realistic setting.",
        introduction: "This capstone project is a complete, polished Python tool solving a real problem from start to finish.",
        why: "A finished, working tool - even a small one - is much stronger proof of skill than any exercise list.",
        simpleExplanation: "Design, build, and document a small Python tool that automates a real task you or someone else actually has.",
        analogy: "This is the difference between practice drills and actually running the play in a real game.",
        visual: "Define the problem -> plan the steps -> write functions -> test with real data -> document how to run it",
        explanation: "Start by writing exactly what the tool should do in one sentence. Break that into 3-5 functions. Add a README.md explaining what it does and how to run it (python your_script.py) - this documentation habit matters as much as the code for anyone reusing your work.",
        examples: "Ideas: a daily task reminder that reads a to-do list and prints what's due, a file organizer that sorts downloads into folders by type, or a report generator that summarizes a week of data into one file.",
        interactive: "Write a one-sentence problem statement for your tool, then break it into the 3-5 functions you'll need before writing any code.",
        commonMistakes: ["Starting to code before clearly defining the problem", "Skipping the README, making the tool hard for anyone (including future you) to reuse", "Not testing edge cases like empty files or missing input"],
        memoryAid: "Define the problem in one sentence first - everything else follows from that.",
        exercises: ["Write your project's problem statement and function breakdown.", "Build and test each function individually.", "Write a short README explaining what the tool does and how to run it."],
        quiz: { q: "What should you write before coding a final project?", options: ["The tests only", "A clear one-sentence problem statement", "Nothing, just start coding", "The README last, if at all"], answer: 1 },
        miniProject: "Finish and document a complete Python automation tool solving a real problem, with a README explaining how to run it.",
        summary: "The final project proves practical Python skill: defining a real problem and shipping a working, documented tool.",
        revision: "Keep this project as a portfolio piece and improve it as you learn more Python.",
        nextLesson: ""
      },
    ],
    realLife: ["Automate spreadsheet cleanup", "Generate reports from raw files", "Create quick tools for daily tasks"],
    practice: ["Write a script to rename files", "Summarize data from a CSV", "Create a simple task reminder bot"],
    projects: ["Build a file organizer script", "Create a report generator", "Automate a daily checklist"]
  },
  {
    id: "ai-automation",
    title: "AI Automation",
    description: "Learn how to use AI tools to automate repetitive work, generate content, and improve business workflows.",
    category: "Development",
    level: "Intermediate",
    time: "4 weeks",
    intro: "Use AI as a practical co-pilot for tasks such as drafting, organizing, summarizing, and automating recurring processes.",
    roadmap: [
      "Week 1: Understand where AI automation fits into daily tasks and workflows.",
      "Week 2: Learn how to create effective prompts, templates, and repeatable processes.",
      "Week 3: Apply AI to reporting, content creation, and task automation.",
      "Week 4: Build a practical workflow using AI tools and evaluate the results."
    ],
    outcome: "Create a simple AI-powered workflow that saves time on repetitive tasks.",
    objectives: ["Identify automation opportunities", "Apply AI to everyday tasks", "Build repeatable workflows"],
    modules: ["What is AI Automation", "Prompt Design", "Workflow Mapping", "Content Generation", "Task Automation", "Mini Project", "Final Project"],
    lessons: ["What is AI Automation", "Prompt Design", "Workflow Mapping", "Content Generation", "Task Automation", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "What is AI Automation", description: "See how AI can support productivity in real-world routines." },
        { title: "Prompt Design", description: "Learn to give AI clear instructions to produce useful results." },
        { title: "Workflow Mapping", description: "Identify tasks that can be improved with automation." }
      ],
      intermediate: [
        { title: "Content Generation", description: "Use AI to draft emails, summaries, and useful text quickly." },
        { title: "Task Automation", description: "Automate repetitive steps with templates, rules, and AI workflows." },
        { title: "Evaluation", description: "Review outputs for accuracy, clarity, and usefulness." }
      ],
      advanced: [
        { title: "Mini Project", description: "Create an AI-assisted workflow for a common workplace task." },
        { title: "Final Project", description: "Build a practical automation system and present your process." }
      ]
    },
    lessonDetails: [
      {
        title: "What is AI Automation",
        description: "See how AI can support productivity in real-world routines.",
        introduction: "AI automation uses intelligent tools to reduce repetitive work and improve consistency.",
        why: "It saves time, reduces human error, and helps teams focus on higher-value work.",
        simpleExplanation: "An AI workflow can take an input, process it, and return a useful output.",
        analogy: "Think of it as a smart assistant that handles repeated tasks while you handle decisions.",
        visual: "Input -> AI Assistant -> Draft / Summary / Action",
        explanation: "AI automation is useful for summarizing, drafting, categorizing, translating, and creating repeatable workflows.",
        examples: "You can use AI to turn meeting notes into action items.",
        interactive: "Create a simple workflow for turning a rough note into a polished email.",
        commonMistakes: ["Giving vague prompts", "Trusting AI outputs without review", "Automating the wrong process"],
        memoryAid: "Start with one repetitive task and design a simple prompt around it.",
        exercises: ["List one repetitive task you do weekly", "Write a prompt that improves that task"],
        quiz: { q: "Which is a good use case for AI automation?", options: ["Generating a summary from notes", "Deleting files randomly", "Ignoring deadlines", "Breaking your code"], answer: 0 },
        miniProject: "Create a workflow for turning raw notes into an email and task list.",
        summary: "AI automation helps teams move faster by turning repeated work into guided systems.",
        revision: "Use AI where repetitive work is predictable and repetitive.",
        nextLesson: "Prompt Design"
      },
      {
        title: "Prompt Design",
        description: "Learn to give AI clear instructions to produce useful results.",
        introduction: "Prompt design for automation is about writing instructions that produce consistent, reusable results every time, not just a good one-off answer.",
        why: "An automation workflow only works if the prompt behaves reliably on many different inputs, not just the one you tested.",
        simpleExplanation: "State the task, the input format, and the exact output format you expect, every time.",
        analogy: "A good automation prompt is like a form with blanks to fill in - consistent structure, different data each time.",
        visual: "Task: Summarize this support ticket\nInput: raw customer message\nOutput: 1-sentence summary + urgency (Low/Medium/High)",
        explanation: "For automation, lock down the output format explicitly (e.g. 'Respond only in this format: Summary: ... Urgency: ...') so downstream steps can rely on it consistently, whether it's a human reading it or another script parsing it.",
        examples: "Summarize the following email in one sentence, then rate urgency as Low, Medium, or High. Respond only in that exact format.",
        interactive: "Write a prompt that takes any customer message and always outputs a summary and urgency rating in the same format.",
        commonMistakes: ["Not specifying the output format, so results vary each time", "Testing on only one example input", "Writing a prompt that's too open-ended for repeatable use"],
        memoryAid: "For automation: lock the format, test with several different inputs, not just one.",
        exercises: ["Write a repeatable prompt for summarizing any short text.", "Test your prompt on 3 very different inputs and check the output stays consistent.", "Add a strict output format requirement to a prompt you already wrote."],
        quiz: { q: "Why is a fixed output format important for automation prompts?", options: ["It looks nicer", "So downstream steps can reliably use the result", "It's required by law", "It makes AI faster"], answer: 1 },
        miniProject: "Design a prompt that classifies any short message into a category (Question, Complaint, Praise) with a consistent format, and test it on 5 different messages.",
        summary: "Automation-ready prompts specify task, input, and a locked output format so results stay consistent across many inputs.",
        revision: "Always test a prompt on several different real examples, not just the one that worked first.",
        nextLesson: "Workflow Mapping"
      },
      {
        title: "Workflow Mapping",
        description: "Identify tasks that can be improved with automation.",
        introduction: "Workflow mapping means writing out every step of a repetitive task so you can see exactly where AI can help.",
        why: "Automating the wrong step wastes effort - mapping first shows you where the real bottleneck is.",
        simpleExplanation: "List every step of a task in order, then mark which steps are repetitive, rule-based, or time-consuming.",
        analogy: "It's like drawing a map before a road trip - you need to see the whole route before deciding where a shortcut helps.",
        visual: "1. Receive email -> 2. Read and classify -> 3. Draft reply -> 4. Send\n(steps 2 and 3 are good automation candidates)",
        explanation: "Good automation candidates are repetitive, follow clear rules, and don't require deep judgment. Steps that need real relationship context or high-stakes decisions are usually better left to a human, possibly with an AI draft for review.",
        examples: "Weekly report writing: gathering the numbers is repetitive (automate), but deciding what the numbers mean strategically still needs a human.",
        interactive: "Map out a task you do weekly, step by step, and mark each step as 'automate', 'AI-assist', or 'keep manual'.",
        commonMistakes: ["Automating a step that actually needs human judgment", "Skipping the mapping step and automating the first thing that comes to mind", "Not accounting for exceptions and edge cases in the workflow"],
        memoryAid: "Map first, automate second - the map shows you where automation actually helps.",
        exercises: ["Map a 5-step process you repeat regularly.", "Label each step as automate, AI-assist, or manual.", "Pick the single best automation candidate from your map."],
        quiz: { q: "What kind of task step is usually the best automation candidate?", options: ["One requiring deep judgment", "A repetitive, rule-based step", "A one-time task", "A task nobody does"], answer: 1 },
        miniProject: "Map a real recurring task from your own life or work, and identify the single best step to automate first.",
        summary: "Mapping a workflow step by step reveals exactly where automation adds value, instead of guessing.",
        revision: "Before automating anything, write the full process out first - the best target is often not the obvious one.",
        nextLesson: "Content Generation"
      },
      {
        title: "Content Generation",
        description: "Use AI to draft emails, summaries, and useful text quickly.",
        introduction: "AI can draft first versions of emails, summaries, and reports quickly, leaving you to review and refine rather than start from a blank page.",
        why: "Starting from a draft is almost always faster than starting from nothing, even when you end up rewriting parts of it.",
        simpleExplanation: "Give the AI the key facts and desired tone, and let it produce a first draft you can edit.",
        analogy: "It's like having a junior assistant hand you a rough draft - useful as a starting point, but you still review and sign off on it.",
        visual: "Facts + tone + format -> AI draft -> human review and edit -> final version",
        explanation: "Always treat AI-generated content as a draft, not a final answer - check facts, tone, and accuracy before sending anything externally. Being specific about tone (formal, friendly, concise) dramatically improves the first draft's usefulness.",
        examples: "Draft a friendly, 3-sentence email to a customer confirming their order was shipped, including a tracking link placeholder.",
        interactive: "Draft an email using AI, then edit it as if you were sending it to a real client - note what you changed and why.",
        commonMistakes: ["Sending AI-generated content without review", "Not specifying tone, leading to generic-sounding drafts", "Trusting facts or figures the AI included without checking them"],
        memoryAid: "AI drafts, you decide - always review before it goes out the door.",
        exercises: ["Generate a draft email for a common work situation.", "Generate a one-paragraph summary of a long document.", "Edit an AI draft to match your own voice."],
        quiz: { q: "What should you always do with AI-generated content before using it externally?", options: ["Send it immediately", "Review it for accuracy and tone", "Delete it", "Nothing, it's always correct"], answer: 1 },
        miniProject: "Use AI to draft three different pieces of content (an email, a summary, a social post) on the same topic, then edit each into a finished version.",
        summary: "AI speeds up content creation by producing solid first drafts - human review still ensures accuracy and voice.",
        revision: "Never skip the review step, especially for anything sent externally or containing factual claims.",
        nextLesson: "Task Automation"
      },
      {
        title: "Task Automation",
        description: "Automate repetitive steps with templates, rules, and AI workflows.",
        introduction: "Task automation combines templates, simple rules, and AI so a repetitive process runs with minimal manual work.",
        why: "A single reusable template or workflow can save hours every week across a whole team, not just once.",
        simpleExplanation: "Build a reusable template or step-by-step process that plugs new information in each time without rebuilding it from scratch.",
        analogy: "It's like setting up a form letter - fill in the blanks once, and the structure works every time after that.",
        visual: "New input -> apply saved template/prompt -> review -> done (repeat weekly)",
        explanation: "Save your best-performing prompts as reusable templates with clear placeholders (e.g. [CUSTOMER NAME], [ISSUE]). Many AI chat tools let you save prompts or create custom instructions so you don't rewrite the same setup every time.",
        examples: "A weekly status report template: '[PROJECT NAME] this week: completed [X], blocked on [Y], next up [Z]. Turn this into 3 polished sentences.'",
        interactive: "Turn a task you repeat weekly into a fill-in-the-blank template you could reuse every time.",
        commonMistakes: ["Rebuilding the same prompt from scratch every time instead of saving a template", "Templates that are too rigid for real variation in the input", "Not updating the template after finding a better version"],
        memoryAid: "Build it once as a template, reuse it every time, improve it when it breaks.",
        exercises: ["Turn one of your earlier prompts into a reusable template with placeholders.", "Use the template on 3 different real inputs.", "Refine the template based on what didn't work well."],
        quiz: { q: "What makes a prompt reusable as an automation template?", options: ["Being extremely long", "Clear placeholders for the parts that change", "Using only one word", "Being written in all caps"], answer: 1 },
        miniProject: "Build one reusable automation template for a task you do often, and document how to use it.",
        summary: "Turning a working prompt into a template with placeholders makes automation genuinely reusable, not one-off.",
        revision: "Revisit your templates occasionally and improve them as you learn what works.",
        nextLesson: "Evaluation"
      },
      {
        title: "Evaluation",
        description: "Review outputs for accuracy, clarity, and usefulness.",
        introduction: "Evaluation is checking whether an AI-generated output is actually correct, clear, and useful before you rely on it.",
        why: "AI can produce confident-sounding answers that are wrong (a phenomenon called hallucination) - evaluation is what catches that before it causes a problem.",
        simpleExplanation: "Check outputs against three questions: is it accurate, is it clear, and is it actually usable as-is?",
        analogy: "Evaluating AI output is like proofreading a junior colleague's work before it goes out under your name.",
        visual: "Output -> check facts -> check clarity -> check usefulness -> approve or revise",
        explanation: "For factual claims, verify against a real source rather than trusting the AI's confidence. For workflows with real consequences (sending money, publishing publicly), always keep a human review step, no matter how reliable the automation has been so far.",
        examples: "If an AI-generated report claims a statistic, that statistic should be checked against the original data before publishing.",
        interactive: "Take an AI-generated summary and fact-check one claim in it against the original source.",
        commonMistakes: ["Trusting confident-sounding output without checking it", "Skipping evaluation once a workflow 'seems to work'", "No human review step for high-stakes automated actions"],
        memoryAid: "Confident doesn't mean correct - always verify facts against a real source.",
        exercises: ["Fact-check one claim in an AI-generated summary.", "Create a short checklist for evaluating outputs (accuracy, clarity, usefulness).", "Identify one automation step in your workflow that still needs a human review gate."],
        quiz: { q: "Why is evaluation important even for a workflow that 'usually works'?", options: ["It isn't important", "AI can still produce confidently wrong answers", "It slows things down for no reason", "Only for creative tasks"], answer: 1 },
        miniProject: "Write a short evaluation checklist for your automation workflow, and apply it to 3 outputs to see how it performs.",
        summary: "Evaluation catches errors that confident-sounding AI output can hide, keeping automation trustworthy.",
        revision: "Keep a human review gate on any automated step with real consequences.",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Create an AI-assisted workflow for a common workplace task.",
        introduction: "This project combines prompt design, workflow mapping, and evaluation into one real, working AI-assisted process.",
        why: "A working end-to-end workflow, not just a single good prompt, is what actually saves time in practice.",
        simpleExplanation: "Pick one real repetitive task, build a reusable prompt/template for it, and add an evaluation step.",
        analogy: "This is where the individual pieces - mapping, prompting, evaluating - come together into one working assembly line.",
        visual: "Map the task -> build the template -> run it on real inputs -> evaluate outputs -> refine",
        explanation: "Choose a task you genuinely repeat (weekly reports, email replies, meeting notes). Build the reusable prompt template, run it on 3-5 real examples, and note where it needs a human touch versus where it works reliably on its own.",
        examples: "A meeting-notes-to-action-items workflow: paste raw notes in, get a formatted list of owners and deadlines out, then quickly check it against what was actually discussed.",
        interactive: "Pick a real repetitive task from your own week and design the full workflow for it, start to finish.",
        commonMistakes: ["Picking a task that's too complex or judgment-heavy for a first project", "Skipping the evaluation step", "Not testing on enough varied real examples"],
        memoryAid: "Map it, template it, test it on real examples, evaluate it - in that order.",
        exercises: ["Choose and map a real repetitive task.", "Build the reusable prompt template for it.", "Run and evaluate it on at least 3 real examples."],
        quiz: { q: "What's a good first automation project to pick?", options: ["The most complex judgment-heavy task you have", "A genuinely repetitive task you already do often", "A task you've never done before", "A one-time task"], answer: 1 },
        miniProject: "Build and test a complete AI-assisted workflow for one real repetitive task, including an evaluation step.",
        summary: "This project proves the full loop: mapping a task, automating it with a template, and evaluating the results.",
        revision: "Keep refining the template based on real results, not just how it looked the first time.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Build a practical automation system and present your process.",
        introduction: "This capstone project is a complete, documented AI automation system you could actually hand to someone else to use.",
        why: "Being able to explain and document your automation is what makes it genuinely useful to a team, not just to you.",
        simpleExplanation: "Finish your workflow, document each step, and present it clearly enough that someone else could run it without you.",
        analogy: "This is the difference between a personal trick you use and a real system a whole team can rely on.",
        visual: "Workflow diagram -> templates used -> example run -> results and time saved -> how to use it",
        explanation: "Write a short one-page document: what the task was, the workflow you built, an example before/after, and instructions for someone else to use it. Estimating the time saved (even roughly) makes the case for the automation concrete.",
        examples: "'This workflow turns raw support tickets into categorized summaries in under a minute, saving roughly 20 minutes per day compared to manual triage.'",
        interactive: "Write the one-page summary of your workflow as if you were presenting it to a manager or teammate.",
        commonMistakes: ["No clear documentation, so only you can use the workflow", "Not showing a concrete before/after example", "Overstating results without a real comparison"],
        memoryAid: "If someone else can't follow your instructions and run it, it's not finished yet.",
        exercises: ["Write a one-page summary of your finished workflow.", "Include a real before/after example.", "Estimate the time saved by the automation."],
        quiz: { q: "What makes an automation project genuinely reusable by others?", options: ["Keeping it entirely in your head", "Clear documentation and instructions", "Making it as complex as possible", "Not sharing any examples"], answer: 1 },
        miniProject: "Finish and document a complete AI automation workflow with a before/after example and instructions for others to use it.",
        summary: "The final project proves the whole skill: designing, building, evaluating, and documenting a real automation system.",
        revision: "Keep this project as a real example you can show - a documented, working automation is a strong portfolio piece.",
        nextLesson: ""
      },
    ],
    realLife: ["Automate routine business communication", "Draft content faster", "Organize recurring tasks with fewer manual steps"],
    practice: ["Create a workflow for meeting notes", "Generate reusable email templates", "Summarize long documents with AI"],
    projects: ["Build a content review workflow", "Automate a study planner", "Create an AI assistant for small tasks"]
  },
  {
    id: "ai-prompt-engineering",
    title: "AI Prompt Engineering",
    description: "Master the art of crafting prompts that produce better answers, clearer outputs, and more reliable AI results.",
    category: "Development",
    level: "Beginner",
    time: "3 weeks",
    intro: "Learn how to structure prompts so AI gives you useful, precise, and high-quality responses for work, study, or creativity.",
    roadmap: [
      "Week 1: Learn the basic structure of good prompts.",
      "Week 2: Practice context, examples, and clarity in prompt writing.",
      "Week 3: Improve outputs with refinement, iteration, and role-based prompting."
    ],
    outcome: "Write prompts that consistently produce stronger and more useful AI responses.",
    objectives: ["Write clear prompts", "Refine AI output", "Use prompting patterns effectively"],
    modules: ["Prompt Basics", "Context and Constraints", "Examples and Roles", "Refinement", "Mini Project", "Final Project"],
    lessons: ["Prompt Basics", "Context and Constraints", "Examples and Roles", "Refinement", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Prompt Basics", description: "Understand the core parts of a useful prompt." },
        { title: "Context and Constraints", description: "Add details that guide the AI toward better results." },
        { title: "Examples and Roles", description: "Use examples and role instructions to shape output quality." }
      ],
      intermediate: [
        { title: "Refinement", description: "Improve weak answers by iterating and adjusting the prompt." },
        { title: "Prompt Templates", description: "Create repeatable prompt patterns for common tasks." }
      ],
      advanced: [
        { title: "Mini Project", description: "Design prompts for writing, brainstorming, and research tasks." },
        { title: "Final Project", description: "Create a complete prompt toolkit for work, learning, or creative projects." }
      ]
    },
    lessonDetails: [
      {
        title: "Prompt Basics",
        description: "Understand the core parts of a useful prompt.",
        introduction: "A strong prompt gives the AI a clear goal, context, and expected output.",
        why: "Good prompts save time and improve answer quality.",
        simpleExplanation: "A prompt is like a clear instruction you give to a helper.",
        analogy: "Think of prompting as giving directions to a new assistant.",
        visual: "Task: Summarize this article\nContext: audience is a beginner\nOutput: 3 bullet points",
        explanation: "Every strong prompt usually includes a task, context, and format request.",
        examples: "Write a short email to a new student explaining a class schedule.",
        interactive: "Try writing three prompts for the same task and compare the results.",
        commonMistakes: ["Being too vague", "Asking for too much at once", "Forgetting the audience"],
        memoryAid: "Use the formula: task + context + output format.",
        exercises: ["Write a prompt to summarize a lesson", "Write a prompt to explain a concept to a child"],
        quiz: { q: "Which is the best prompt structure?", options: ["A question only", "Task + context + output", "Random keywords", "A long paragraph with no goal"], answer: 1 },
        miniProject: "Create a prompt template for summarizing class notes.",
        summary: "Prompt engineering begins with clarity, context, and a clear output requirement.",
        revision: "Keep prompts focused and specific for better results.",
        nextLesson: "Context and Constraints"
      },
      {
        title: "Context and Constraints",
        description: "Add details that guide the AI toward better results.",
        introduction: "Context tells the AI who the audience is and what matters.",
        why: "Constraints help shape the quality and usefulness of the answer.",
        simpleExplanation: "You can ask for a certain tone, length, or audience level.",
        analogy: "Like giving a teacher the grade level and learning goal before teaching a lesson.",
        visual: "Audience: beginner\nLength: 150 words\nTone: friendly",
        explanation: "Adding constraints makes the output more focused and usable.",
        examples: "Write a 100-word summary for a high school student in simple English.",
        interactive: "Revise one weak prompt by adding audience and length constraints.",
        commonMistakes: ["Overloading the prompt", "Using conflicting constraints", "Ignoring the audience"],
        memoryAid: "Add context before asking for the final answer.",
        exercises: ["Write a prompt for a 5-year-old", "Write a prompt for a professional email"],
        quiz: { q: "What does context help the AI understand?", options: ["Only the punctuation", "The audience and goal", "The font size", "The browser version"], answer: 1 },
        miniProject: "Design three prompt versions for the same task aimed at beginner, intermediate, and advanced users.",
        summary: "Context and constraints make prompts practical and reliable.",
        revision: "Adjust tone, audience, and length to improve output quality.",
        nextLesson: "Examples and Roles"
      },
      {
        title: "Examples and Roles",
        description: "Use examples and role instructions to shape output quality.",
        introduction: "Giving AI a role to play and an example of the output you want dramatically improves the quality and consistency of its answers.",
        why: "Showing rather than just describing removes ambiguity - the AI can match your example instead of guessing at your intent.",
        simpleExplanation: "Tell the AI who to act as ('Act as a patient tutor') and show one example of the exact output you want.",
        analogy: "It's like showing a new hire one perfect sample of a report instead of just describing it in words.",
        visual: "Role: You are a patient tutor.\nExample:\nQ: What is gravity?\nA: Gravity is the force that pulls objects toward each other...\nNow answer: What is friction?",
        explanation: "Role prompting ('act as a...') sets tone and expertise level. Giving one or two examples (called 'few-shot' prompting) is one of the most reliable ways to lock in a specific format or style.",
        examples: "Act as a supportive coding mentor. Explain errors simply, like this example: [example]. Now explain this error: [new error]",
        interactive: "Write the same prompt twice - once with no example, once with one example - and compare how much more consistent the second result is.",
        commonMistakes: ["Giving a role but no example, leaving too much to interpretation", "Using an example that doesn't match the format you actually want", "Making the role description too vague ('be helpful')"],
        memoryAid: "Tell it who to be, then show it exactly what good looks like.",
        exercises: ["Write a role-based prompt for explaining a concept simply.", "Add one example to a prompt and compare the output to the version without it.", "Write a prompt using two examples to lock in a specific list format."],
        quiz: { q: "What is it called when you give the AI an example of the desired output?", options: ["Zero-shot prompting", "Few-shot prompting", "Role prompting only", "Chain prompting"], answer: 1 },
        miniProject: "Write a role + example prompt for a task you do often (explaining something, writing a message) and test it on 3 different inputs.",
        summary: "Combining a clear role with a concrete example is one of the most reliable ways to get consistent, high-quality AI output.",
        revision: "When output quality is inconsistent, the fix is often adding one good example, not writing more instructions.",
        nextLesson: "Refinement"
      },
      {
        title: "Refinement",
        description: "Improve weak answers by iterating and adjusting the prompt.",
        introduction: "The first answer is rarely the best one - refinement is the skill of iterating on a prompt until the output actually fits.",
        why: "Treating prompting as a conversation, not a single request, gets dramatically better results than trying to write the perfect prompt on the first try.",
        simpleExplanation: "Look at what's wrong with the answer, then tell the AI specifically what to change, rather than starting over.",
        analogy: "It's like giving feedback to a writer draft by draft, instead of expecting a perfect essay on the first attempt.",
        visual: "Prompt v1 -> weak answer -> 'make it more concise and add a real example' -> better answer",
        explanation: "Be specific about what's wrong ('too long', 'too generic', 'wrong tone') rather than just saying 'try again'. You can also ask the AI to critique its own answer first, then improve it based on that critique.",
        examples: "'This is too generic - make it specific to a small bakery business, and cut it to 3 sentences.'",
        interactive: "Take a weak AI answer and refine it through two rounds of specific feedback until it's genuinely useful.",
        commonMistakes: ["Saying only 'try again' without specifying what's wrong", "Giving up after one weak answer instead of refining", "Refining too many things at once instead of one clear change at a time"],
        memoryAid: "Name exactly what's wrong, then ask for exactly that fix.",
        exercises: ["Take a generic AI answer and refine it to be more specific.", "Ask the AI to critique its own answer, then improve it.", "Refine a prompt through 3 rounds toward a clearly better result."],
        quiz: { q: "What's the most effective way to refine a weak AI answer?", options: ["Say 'try again' with no detail", "Give specific feedback about what to change", "Start over with an unrelated prompt", "Accept the first answer"], answer: 1 },
        miniProject: "Take one of your earlier prompts, get a first answer, and refine it through at least two rounds of specific feedback.",
        summary: "Refinement - specific, iterative feedback - usually produces far better results than trying to perfect a prompt upfront.",
        revision: "Treat every first answer as a draft, not a final result.",
        nextLesson: "Prompt Templates"
      },
      {
        title: "Prompt Templates",
        description: "Create repeatable prompt patterns for common tasks.",
        introduction: "A prompt template is a reusable pattern with blanks you fill in, so you don't rebuild a good prompt from scratch every time.",
        why: "Once you find a prompt structure that works well, saving it as a template saves time and keeps quality consistent.",
        simpleExplanation: "Write your prompt with clear placeholders like [TOPIC] or [AUDIENCE] that you swap out each time you use it.",
        analogy: "It's like a fill-in-the-blank form letter - the structure stays the same, only the details change.",
        visual: "Explain [TOPIC] to a [AUDIENCE] in [NUMBER] sentences, using a real-world analogy.",
        explanation: "Good templates for recurring tasks (explaining a concept, drafting a message, summarizing a document) save real time. Keep a running list of your best templates - most AI chat tools also let you save reusable custom instructions.",
        examples: "Summarize the following [DOCUMENT TYPE] in [NUMBER] bullet points for a [AUDIENCE] audience: [PASTE TEXT]",
        interactive: "Turn one of your favorite prompts from this course into a template with placeholders, and use it on two different topics.",
        commonMistakes: ["Templates too rigid to handle any variation", "Not testing the template on more than one example", "Forgetting to update a template once you find a better version"],
        memoryAid: "Find a prompt that works, turn it into a fill-in-the-blank template, reuse it.",
        exercises: ["Turn a working prompt into a template with 2-3 placeholders.", "Use your template on two different topics and compare results.", "Save your 3 best templates somewhere you'll actually reuse them."],
        quiz: { q: "What makes a prompt into a reusable template?", options: ["Making it longer", "Adding clear placeholders for the parts that change", "Removing all context", "Using only questions"], answer: 1 },
        miniProject: "Build a small personal library of 3 prompt templates for tasks you do often, each tested on at least two real examples.",
        summary: "Templates turn a one-off good prompt into a reusable tool you can rely on repeatedly.",
        revision: "Revisit and improve your templates over time as you find better phrasing.",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Design prompts for writing, brainstorming, and research tasks.",
        introduction: "This project applies everything so far - structure, context, roles, examples, and refinement - across three different task types.",
        why: "Practicing across writing, brainstorming, and research shows you how the same core skills adapt to different goals.",
        simpleExplanation: "Design and refine one strong prompt each for a writing task, a brainstorming task, and a research/summary task.",
        analogy: "This is like practicing three different recipes with the same core cooking techniques.",
        visual: "Writing prompt -> Brainstorming prompt -> Research/summary prompt, each refined through at least one round of feedback",
        explanation: "For writing, focus on tone and format. For brainstorming, ask for a wide range of options and constraints to keep them useful (e.g. 'give me 10 ideas, each under 10 words'). For research/summary, ask for sourced or clearly labeled information and be skeptical of unverified claims.",
        examples: "Brainstorm prompt: 'Give me 10 blog post title ideas for a beginner cooking blog, each under 8 words, no clickbait.'",
        interactive: "Write and refine one prompt for each of the three task types, testing each on a real topic you care about.",
        commonMistakes: ["Using the same prompt structure for every task type without adapting it", "Not adding constraints to brainstorming prompts, getting generic ideas", "Trusting research/summary answers without checking key facts"],
        memoryAid: "Writing needs tone, brainstorming needs constraints, research needs verification.",
        exercises: ["Design and test a writing prompt.", "Design and test a brainstorming prompt with clear constraints.", "Design and test a research/summary prompt, then verify one claim from the output."],
        quiz: { q: "What helps keep brainstorming output useful instead of generic?", options: ["No constraints at all", "Clear constraints like count and length", "Asking for only one idea", "Avoiding examples"], answer: 1 },
        miniProject: "Produce three finished, refined prompts - one for writing, one for brainstorming, one for research - each tested and improved through at least one refinement round.",
        summary: "This project shows how the same core prompting skills adapt across different real task types.",
        revision: "Keep your best prompt from each category as a starting template for future work.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Create a complete prompt toolkit for work, learning, or creative projects.",
        introduction: "This capstone project is a personal library of your best, tested prompt templates for the tasks you actually do regularly.",
        why: "A ready-made toolkit means you'll actually use good prompting habits going forward, instead of starting from scratch every time.",
        simpleExplanation: "Collect 5-8 of your best prompt templates from this course into one organized document you'll actually reuse.",
        analogy: "This is like building your own personal cookbook of recipes that consistently turn out well.",
        visual: "Toolkit sections: Writing / Brainstorming / Research / Explaining concepts - each with a tested template and a real example",
        explanation: "For each template, include what it's for, the template text with placeholders, and one real example of it working well. Organize it however you'll actually find and use it later - by task type is usually clearest.",
        examples: "A toolkit entry: 'Explaining a concept simply - template: [see above] - example use: explaining photosynthesis to a 10-year-old - result: [paste the good output].'",
        interactive: "Assemble your toolkit document now, pulling in your best templates from earlier lessons in this course.",
        commonMistakes: ["Including untested templates instead of ones you've verified work well", "No organization, making the toolkit hard to actually use later", "Stopping at 1-2 templates instead of building a genuinely useful set"],
        memoryAid: "Only include templates you've actually tested and trust - quality over quantity.",
        exercises: ["Select your 5-8 best templates from the course.", "Document each with its purpose, template text, and a working example.", "Organize the toolkit by task type so it's easy to reuse."],
        quiz: { q: "What should each entry in your prompt toolkit include?", options: ["Just the template text", "Purpose, template, and a working example", "Nothing, just a title", "A random quote"], answer: 1 },
        miniProject: "Finish a documented, organized prompt toolkit with 5-8 tested templates you can genuinely reuse going forward.",
        summary: "The final project turns everything you learned into a real, reusable personal toolkit - not just course exercises.",
        revision: "Keep adding to this toolkit any time you find a prompt that works really well.",
        nextLesson: ""
      },
    ],
    realLife: ["Write better work prompts", "Generate more useful study summaries", "Create stronger content ideas with AI"],
    practice: ["Prompt for a newsletter", "Create a product description prompt", "Build prompts for lesson planning"],
    projects: ["Make a prompt library", "Create role-based prompts", "Design prompting templates for recurring tasks"]
  },
  {
    id: "uiux",
    title: "UI/UX Design",
    description: "Shape better digital experiences with research-backed decisions and elegant product flows.",
    category: "Design",
    level: "Intermediate",
    time: "4 weeks",
    intro: "Learn how to research users, structure product journeys, and turn ideas into clear, human-centered experiences.",
    roadmap: [
      "Week 1: Study user needs, behaviors, and the basics of good interface design.",
      "Week 2: Create wireframes and map the flow of a complete experience.",
      "Week 3: Improve clarity with layout, hierarchy, and accessibility choices.",
      "Week 4: Prototype a polished experience and present it with rationale."
    ],
    outcome: "Prototype a user journey for a mobile app or website feature.",
    objectives: ["Map user journeys", "Design interfaces", "Create prototypes"],
    modules: ["Design Principles", "User Research", "Wireframes", "Visual Hierarchy", "Prototyping", "Accessibility", "Mini Project", "Final Project"],
    lessons: ["Design Principles", "User Research", "Wireframes", "Visual Hierarchy", "Prototyping", "Accessibility", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Design Principles", description: "Learn clarity, consistency, and feedback in product interfaces." },
        { title: "User Research", description: "Gather insight from users and translate it into design choices." },
        { title: "Wireframes", description: "Map the structure of a product before adding visual polish." }
      ],
      intermediate: [
        { title: "Visual Hierarchy", description: "Guide attention to the most important actions and content." },
        { title: "Prototyping", description: "Turn ideas into clickable experiences for testing and feedback." },
        { title: "Accessibility", description: "Ensure your design works for varied users and devices." }
      ],
      advanced: [
        { title: "Mini Project", description: "Design a simple onboarding flow for a mobile app or website." },
        { title: "Final Project", description: "Present a complete redesign concept for a real product experience." }
      ]
    },
    lessonDetails: [
      {
        title: "Design Principles",
        description: "Learn clarity, consistency, and feedback in product interfaces.",
        introduction: "Great design begins with clear goals and a user-centered mindset.",
        why: "People trust and use products more when interfaces feel simple and predictable.",
        simpleExplanation: "Design principles help create interfaces that are easy to understand and use.",
        analogy: "Think of design as arranging a room so people can find what they need without confusion.",
        visual: "Clear layout -> clear hierarchy -> clear action",
        explanation: "Common principles include contrast, alignment, repetition, proximity, and accessibility.",
        examples: "A button should stand out and clearly signal what happens next.",
        interactive: "Redesign a messy form so the important actions are easier to find.",
        commonMistakes: ["Too much clutter", "Inconsistent spacing", "Weak visual hierarchy"],
        memoryAid: "Make it obvious what matters most.",
        exercises: ["Create a simple page hierarchy", "Improve a landing page layout"],
        quiz: { q: "What does visual hierarchy help users do?", options: ["Ignore the page", "Notice important elements first", "Make text smaller", "Add more colors"], answer: 1 },
        miniProject: "Redesign a sign-up form with clearer spacing and a stronger call to action.",
        summary: "Design principles create a foundation for clarity, trust, and usability.",
        revision: "Review contrast, alignment, and consistency in every design you make.",
        nextLesson: "User Research"
      },
      {
        title: "User Research",
        description: "Gather insight from users and translate it into design choices.",
        introduction: "User research helps you understand what people need before you design solutions.",
        why: "Design decisions are stronger when they are based on real user behavior and feedback.",
        simpleExplanation: "You can learn by observing users, interviewing them, and reviewing feedback.",
        analogy: "Like a doctor asking questions before prescribing treatment.",
        visual: "Research -> insight -> design decision",
        explanation: "Research can include interviews, observations, surveys, and usability notes.",
        examples: "Ask users what steps feel confusing in a checkout flow.",
        interactive: "Create a short interview guide for a product you want to improve.",
        commonMistakes: ["Assuming without evidence", "Asking leading questions", "Ignoring feedback"],
        memoryAid: "Observe the people you are designing for.",
        exercises: ["Write three interview questions", "Summarize one pain point from a mock interview"],
        quiz: { q: "Why do designers research users?", options: ["To avoid feedback", "To make better decisions", "To make things harder", "To skip testing"], answer: 1 },
        miniProject: "Create a research summary based on a fictional user interview.",
        summary: "User research turns assumptions into evidence-based design decisions.",
        revision: "Always look for patterns in user behavior and feedback.",
        nextLesson: "Wireframes"
      },
      {
        title: "Wireframes",
        description: "Map the structure of a product before adding visual polish.",
        introduction: "A wireframe is a simple, low-detail sketch of a screen's layout - no colors or final fonts, just structure.",
        why: "Wireframing lets you test and change layout decisions in minutes instead of hours, before investing in visual polish.",
        simpleExplanation: "Use boxes, lines, and placeholder text to represent where content and buttons will go.",
        analogy: "A wireframe is like an architect's floor plan - it shows the layout before anyone picks paint colors.",
        visual: "[Header]\n[Hero image] [Headline text] [CTA button]\n[Card] [Card] [Card]\n[Footer]",
        explanation: "Keep wireframes deliberately plain (grayscale boxes and Xs for images) so feedback stays focused on layout and flow, not colors or fonts. Recommended free tool: Figma (figma.com) has a large library of wireframe kits and runs in the browser.",
        examples: "A low-fidelity wireframe of a login screen: a box for the logo, two rectangles labeled 'email' and 'password', and a button labeled 'Log In'.",
        interactive: "Sketch a wireframe (on paper or in Figma) for a mobile app's home screen using only boxes and labels.",
        commonMistakes: ["Adding colors and fonts too early, distracting from layout feedback", "Skipping wireframes and jumping straight to high-fidelity design", "Making wireframes too detailed to change quickly"],
        memoryAid: "Boxes and labels first - save colors and fonts for later.",
        exercises: ["Wireframe a simple login screen.", "Wireframe a product listing page with 3 items.", "Get feedback on a wireframe from someone before adding any visual style."],
        quiz: { q: "What's the main purpose of a wireframe?", options: ["Show final colors", "Test structure and layout quickly", "Replace the final design", "Show off animations"], answer: 1 },
        miniProject: "Wireframe a 3-screen flow (e.g. browse, detail, checkout) using only boxes, labels, and placeholder text.",
        summary: "Wireframes let you test layout and flow cheaply before committing to visual design.",
        revision: "Resist the urge to add color and polish until the structure has been tested and approved.",
        nextLesson: "Visual Hierarchy"
      },
      {
        title: "Visual Hierarchy",
        description: "Guide attention to the most important actions and content.",
        introduction: "Visual hierarchy is the deliberate use of size, color, and spacing to control what a user notices first, second, and last.",
        why: "If everything on screen looks equally important, users don't know where to look or what to do next.",
        simpleExplanation: "Make the most important thing biggest, boldest, or highest-contrast, and let secondary items recede.",
        analogy: "Think of a newspaper front page - the headline is huge, the byline is small, and your eye knows exactly where to start.",
        visual: "Primary button: bold, high-contrast color\nSecondary link: smaller, muted color",
        explanation: "Size, weight, color contrast, and whitespace are your main tools. A page should generally have exactly one clear primary action - competing 'primary-looking' buttons confuse users about what to do.",
        examples: "On a signup form, 'Create Account' should visually stand out far more than a muted 'Already have an account? Log in' link.",
        interactive: "Take a screen with 3 buttons that all look equally important and redesign it so there's one clear primary action.",
        commonMistakes: ["Multiple competing 'primary' buttons on one screen", "Using color alone to signal importance (fails for colorblind users)", "Uniform text sizing that gives everything equal visual weight"],
        memoryAid: "One primary action per screen - everything else should visually take a step back.",
        exercises: ["Redesign a screen with 3 equal-weight buttons into one clear hierarchy.", "Use size and weight (not just color) to show importance.", "Identify the single primary action on 3 apps you use and note how they signal it."],
        quiz: { q: "Why shouldn't color be the only way you signal importance?", options: ["Color is always best", "It fails for colorblind users if it's the only signal", "Color slows down loading", "It's against design rules"], answer: 1 },
        miniProject: "Redesign a cluttered screen (real or hypothetical) so there's one unmistakable primary action, using size, weight, and contrast.",
        summary: "Visual hierarchy directs attention deliberately using size, contrast, and spacing - not by accident.",
        revision: "For every screen, ask: what's the one thing I want someone to do here, and does it look like it?",
        nextLesson: "Prototyping"
      },
      {
        title: "Prototyping",
        description: "Turn ideas into clickable experiences for testing and feedback.",
        introduction: "A prototype connects wireframes or screens together so people can click through and experience the flow, not just look at static images.",
        why: "Watching someone actually try to use a flow reveals confusing steps that static mockups never show you.",
        simpleExplanation: "Link screens together so tapping a button navigates to the next screen, simulating the real app.",
        analogy: "A prototype is like a movie set - it looks and feels real enough to walk through, even though it's not fully built.",
        visual: "Screen A [Login button] --click--> Screen B [Home screen]",
        explanation: "Figma's built-in prototyping mode lets you connect frames with click interactions for free, without writing any code. Start with your riskiest or most important flow (like checkout or onboarding) rather than prototyping the whole app.",
        examples: "A signup prototype: Screen 1 (email/password) -> click 'Next' -> Screen 2 (confirmation) -> click 'Done' -> Screen 3 (home).",
        interactive: "Connect 3 of your wireframed screens into a clickable prototype in Figma, then click through it yourself as if you were a new user.",
        commonMistakes: ["Prototyping the entire app before testing the core flow", "Forgetting to link a button, creating a dead end", "Not testing the prototype on someone else before calling it done"],
        memoryAid: "Prototype the riskiest flow first, and always test it on someone other than yourself.",
        exercises: ["Connect 3 screens into a clickable flow.", "Click through your own prototype and note anything confusing.", "Ask one other person to try it and record their feedback."],
        quiz: { q: "What should you prototype first?", options: ["Every screen in the whole app", "The riskiest or most important flow", "Only the settings page", "Nothing, sketches are enough"], answer: 1 },
        miniProject: "Build a clickable prototype of a 3-4 screen flow and get feedback from at least one real person trying it.",
        summary: "Prototyping turns static screens into a testable experience, surfacing confusing flows before real development starts.",
        revision: "Always test a prototype on someone who hasn't seen it before - you already know how it's 'supposed' to work.",
        nextLesson: "Accessibility"
      },
      {
        title: "Accessibility",
        description: "Ensure your design works for varied users and devices.",
        introduction: "Accessible design ensures a product works for people with visual, motor, hearing, or cognitive differences - not as an afterthought, but by default.",
        why: "Roughly 1 in 6 people have some form of disability, and many accessibility fixes (like good contrast) improve the experience for everyone.",
        simpleExplanation: "Use enough color contrast, readable text sizes, clear labels, and make sure everything works with a keyboard alone.",
        analogy: "Accessible design is like a building with both stairs and a ramp - more people can get where they need to go.",
        visual: "Text contrast ratio 4.5:1 minimum for body text (WCAG AA standard)",
        explanation: "Use a free tool like the WebAIM Contrast Checker to verify text/background color combos meet accessibility standards. Never rely on color alone to convey meaning (e.g. red/green only for errors) - pair it with an icon or text label too.",
        examples: "An error message should say 'Email is required' with a red border and an icon, not just turn the field's border red.",
        interactive: "Check the color contrast of a design you're working on using a free contrast checker tool, and fix any that fail.",
        commonMistakes: ["Low-contrast text that's technically readable but straining", "Relying on color alone to show errors or status", "Tiny tap targets that are hard to hit on mobile"],
        memoryAid: "Check contrast, don't rely on color alone, and keep tap targets big enough for a thumb.",
        exercises: ["Run a contrast check on an existing design and fix any failures.", "Redesign an error state to use an icon and text, not just red color.", "Check that all buttons are at least 44x44px for comfortable tapping."],
        quiz: { q: "Why shouldn't color alone convey important information?", options: ["Color is always fine alone", "Some users can't distinguish certain colors", "It's slower to render", "It's a legal requirement only in some countries"], answer: 1 },
        miniProject: "Audit one of your earlier project screens for contrast, tap target size, and color-only signals, then fix what fails.",
        summary: "Accessible design - good contrast, clear labels, keyboard support - makes products usable by far more people, and often improves the experience for everyone.",
        revision: "Make an accessibility check (contrast, labels, tap targets) part of your normal design review, not a separate extra step.",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Design a simple onboarding flow for a mobile app or website.",
        introduction: "This project combines wireframing, visual hierarchy, prototyping, and accessibility into one real onboarding flow.",
        why: "Onboarding is one of the highest-stakes flows in any product - if it confuses people, they leave before ever using the real product.",
        simpleExplanation: "Design a 3-4 screen onboarding flow that welcomes a new user and gets them to their first useful action.",
        analogy: "Onboarding is like a good host greeting guests at a party - quick, clear, and pointing them toward where the fun actually starts.",
        visual: "Welcome screen -> quick value explanation -> account setup -> first action (e.g. 'create your first task')",
        explanation: "Good onboarding is short - most users abandon a flow with too many steps. Each screen should have one clear primary action, and the whole flow should end with the user doing something meaningful, not just landing on an empty home screen.",
        examples: "A skill-sharing app's onboarding: Screen 1 welcomes them, Screen 2 asks what they want to learn, Screen 3 shows a matching mentor, done.",
        interactive: "Sketch your onboarding flow's screens and the one primary action on each, before building anything in Figma.",
        commonMistakes: ["Making onboarding too long (5+ screens)", "No clear single action on each screen", "Ending onboarding on an empty screen with nothing to do"],
        memoryAid: "Short, one clear action per screen, end somewhere useful - not empty.",
        exercises: ["Sketch a 3-4 screen onboarding flow.", "Build wireframes for each screen.", "Turn it into a clickable prototype and test it with one person."],
        quiz: { q: "What's a common mistake in onboarding design?", options: ["Keeping it short", "Making it too long with too many steps", "Having one clear action per screen", "Ending with a useful first action"], answer: 1 },
        miniProject: "Design, wireframe, and prototype a complete 3-4 screen onboarding flow, tested with at least one real person.",
        summary: "This project applies core UI/UX skills to one of the highest-impact flows in any real product.",
        revision: "Time yourself clicking through your own onboarding - if it feels slow to you, it'll feel slower to a new user.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Present a complete redesign concept for a real product experience.",
        introduction: "This capstone project is a full redesign of a real app or website flow, presented the way a designer would to a real team.",
        why: "Presenting your reasoning, not just your screens, is what separates a portfolio piece from a real design case study.",
        simpleExplanation: "Pick a real product with a flow you find confusing, research the problem, and redesign it with a clear before/after.",
        analogy: "This is like a renovation show - showing the 'before', explaining the problems, then revealing the improved 'after'.",
        visual: "Problem statement -> research notes -> wireframes -> hi-fi screens -> prototype -> before/after comparison",
        explanation: "Structure your presentation like a case study: what was the problem, what did you learn from research, what did you design, and why. Recommended tool: Figma for the full design, and its 'Present' mode to walk through it as a clickable case study.",
        examples: "'The checkout flow on [product] had 3 competing buttons and unclear error messages. I redesigned it with a single primary action and inline validation, reducing steps from 5 to 3.'",
        interactive: "Choose a real app flow you find confusing and write a one-paragraph problem statement before designing anything.",
        commonMistakes: ["Redesigning without explaining what problem it solves", "Skipping research and jumping straight to visuals", "No before/after comparison to show the improvement"],
        memoryAid: "Problem, research, design, before/after - that's the shape of a real case study.",
        exercises: ["Write a clear problem statement for a real flow you want to redesign.", "Wireframe and design the improved flow.", "Build a before/after comparison and a short case study writeup."],
        quiz: { q: "What makes a redesign feel like a real case study, not just pretty screens?", options: ["More colors", "Explaining the problem and reasoning, not just the visuals", "Skipping research to save time", "Longer animations"], answer: 1 },
        miniProject: "Finish a complete redesign case study for a real product flow, including problem statement, research notes, wireframes, final screens, and a before/after comparison.",
        summary: "The final project proves the full design process: identifying a real problem and solving it with reasoning, not just visuals.",
        revision: "Keep this as a portfolio case study, and practice presenting the reasoning out loud, not just showing the screens.",
        nextLesson: ""
      },
    ],
    realLife: ["Improve onboarding for an app", "Design better checkout flows", "Create product mockups for stakeholders"],
    practice: ["Sketch a task flow for a delivery app", "Redesign a sign-up experience", "Review one product and explain its friction points"],
    projects: ["Redesign a sign-up flow", "Prototype a learning dashboard", "Improve a checkout experience"]
  },
  {
    id: "graphic-design",
    title: "Graphic Design",
    description: "Learn how layout, color, and typography create memorable visual stories for brands and products.",
    category: "Design",
    level: "Beginner",
    time: "3 weeks",
    intro: "Build strong visual communication skills by learning composition, color theory, typography, and brand storytelling.",
    roadmap: [
      "Week 1: Explore color harmony, contrast, and visual balance.",
      "Week 2: Practice typography, layout, and composition for clear messaging.",
      "Week 3: Apply the concepts to a brand package or social post set."
    ],
    outcome: "Create a simple brand poster or social media campaign kit.",
    objectives: ["Use color thoughtfully", "Create strong layouts", "Tell stories visually"],
    modules: ["Color Theory", "Typography", "Composition", "Branding", "Mini Project", "Final Project"],
    lessons: ["Color Theory", "Typography", "Composition", "Branding", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Color Theory", description: "Choose palettes that support mood and brand perception." },
        { title: "Typography", description: "Pair typefaces that feel modern and readable." },
        { title: "Composition", description: "Arrange elements so the eye moves with purpose." }
      ],
      intermediate: [
        { title: "Branding", description: "Apply design choices to a consistent visual identity." },
        { title: "Layout Systems", description: "Create clean grids and balance visual hierarchy across a page." }
      ],
      advanced: [
        { title: "Mini Project", description: "Design a social media carousel or one-page flyer." },
        { title: "Final Project", description: "Create a complete brand kit or poster campaign." }
      ]
    },
    lessonDetails: [
      {
        title: "Color Theory",
        description: "Choose palettes that support mood and brand perception.",
        introduction: "Color theory helps designers create balance, contrast, and emotional impact.",
        why: "Colors influence mood and help communicate meaning quickly.",
        simpleExplanation: "Warm colors feel energetic while cool colors feel calm and trustworthy.",
        analogy: "Like choosing the right lighting for a mood or event.",
        visual: "Primary colors -> secondary colors -> harmony",
        explanation: "Use complementary, analogous, and monochromatic palettes carefully to create cohesion.",
        examples: "A health app might use blue and green to suggest calmness and trust.",
        interactive: "Build a small palette and explain how each color supports the message.",
        commonMistakes: ["Too many saturated colors", "Poor contrast", "Ignoring cultural meaning"],
        memoryAid: "Use a small palette and keep it intentional.",
        exercises: ["Create a warm palette", "Create a cool palette", "Explain which one matches a brand"],
        quiz: { q: "What do complementary colors do?", options: ["Make everything dull", "Create strong contrast", "Reduce readability", "Hide the message"], answer: 1 },
        miniProject: "Create a branded color palette for a student project or startup.",
        summary: "Color theory helps designers build clarity and emotional resonance.",
        revision: "Study palettes until you can explain the mood they create.",
        nextLesson: "Typography"
      },
      {
        title: "Typography",
        description: "Pair typefaces that feel modern and readable.",
        introduction: "Typography in graphic design is about choosing and pairing fonts that set the right tone and stay easy to read.",
        why: "Font choice alone can make a design feel playful, luxurious, corporate, or trustworthy before a viewer reads a single word.",
        simpleExplanation: "Pair one display font for headlines with one clean, readable font for body text.",
        analogy: "Typography is like choosing the voice actor for a character - the words matter, but the voice sets the tone.",
        visual: "Heading: bold serif or display font\nBody: simple, highly readable sans-serif",
        explanation: "A safe, reliable pairing is one expressive font for headlines and one neutral, readable font for body text - using more than 2-3 fonts on one design usually feels chaotic. Free resource: Google Fonts (fonts.google.com) has thousands of free, well-made font pairings and pairing suggestions built in.",
        examples: "A poster might pair 'Playfair Display' (elegant serif headline) with 'Inter' (clean sans-serif body text) for contrast without clashing.",
        interactive: "Pick two fonts from Google Fonts - one headline, one body - and mock up a simple poster title and paragraph with them.",
        commonMistakes: ["Using more than 2-3 fonts in one design", "Pairing two similar fonts that create visual tension instead of contrast", "Choosing a trendy display font for long body text, hurting readability"],
        memoryAid: "One expressive font for headlines, one quiet font for body text - contrast, not competition.",
        exercises: ["Find and pair a headline and body font from Google Fonts.", "Mock up a title and paragraph using your chosen pairing.", "Critique a design you admire - identify its font pairing."],
        quiz: { q: "What's a safe rule of thumb for font pairing?", options: ["Use as many fonts as possible", "One expressive headline font + one readable body font", "Only use one font ever", "Match fonts by price"], answer: 1 },
        miniProject: "Design a simple poster or title card using a deliberate 2-font pairing, explaining why you chose it.",
        summary: "Good typography pairs a distinctive headline font with a highly readable body font, using restraint.",
        revision: "When a design feels chaotic, check the font count first - it's often the culprit.",
        nextLesson: "Composition"
      },
      {
        title: "Composition",
        description: "Arrange elements so the eye moves with purpose.",
        introduction: "Composition is how elements are arranged on a page so the viewer's eye moves through it in a deliberate order.",
        why: "Good composition determines whether a design feels balanced and guides attention, or feels random and hard to follow.",
        simpleExplanation: "Use alignment, spacing, and grouping so related items feel connected and the most important item stands out.",
        analogy: "Composition is like arranging furniture in a room - everything has a place that makes the space feel intentional, not cluttered.",
        visual: "Aligned grid: logo top-left, headline center, CTA bottom-right, consistent margins throughout",
        explanation: "The rule of thirds (dividing a canvas into a 3x3 grid) is a strong starting point for placing focal points off-center. Consistent alignment and generous whitespace do more for a design's polish than most people expect.",
        examples: "A flyer with the headline placed at one of the rule-of-thirds intersections feels more dynamic than one dead-centered.",
        interactive: "Take a cluttered design (real or imagined) and redesign it using a simple grid and more whitespace.",
        commonMistakes: ["Centering everything by default, which can feel static", "Inconsistent spacing between elements", "Too many focal points competing for attention"],
        memoryAid: "Align things deliberately, give them room to breathe, and pick one clear focal point.",
        exercises: ["Redesign a cluttered layout using a 3x3 grid.", "Practice placing a focal point off-center using the rule of thirds.", "Add consistent margins to an existing design."],
        quiz: { q: "What does the rule of thirds help with?", options: ["Choosing colors", "Placing focal points for a dynamic composition", "Picking fonts", "File compression"], answer: 1 },
        miniProject: "Design a simple flyer or social post using the rule of thirds and consistent alignment.",
        summary: "Composition - alignment, spacing, and focal points - gives a design intentional structure instead of clutter.",
        revision: "Before finalizing a design, check for consistent alignment and one clear focal point.",
        nextLesson: "Branding"
      },
      {
        title: "Branding",
        description: "Apply design choices to a consistent visual identity.",
        introduction: "Branding is applying consistent colors, fonts, and style across everything a business puts out, so it's instantly recognizable.",
        why: "Consistency builds trust and recognition - a brand that looks different every time feels less credible.",
        simpleExplanation: "Define a small, fixed set of colors, fonts, and a logo, then apply them the same way everywhere.",
        analogy: "A brand identity is like a person's signature style - recognizable even without seeing their name.",
        visual: "Logo + 2-3 brand colors + 2 approved fonts + a consistent tone -> applied to social posts, flyers, and web",
        explanation: "Document your brand choices in a simple one-page style sheet: primary/secondary colors with hex codes, approved fonts, and logo usage rules (minimum size, clear space). This keeps every future design consistent, even for someone else using it.",
        examples: "A small bakery's brand kit: warm cream background (#FDF6EC), one accent color (#D9622B), a rounded logo mark, and 'Fraunces' + 'Inter' as its two fonts.",
        interactive: "Create a simple one-page brand style sheet for a fictional small business, with hex codes and font names.",
        commonMistakes: ["Changing colors or fonts inconsistently across different materials", "No documented style sheet, making it hard to stay consistent over time", "Too many colors in the palette (more than 3-4 core colors)"],
        memoryAid: "Pick a small, fixed set of choices once, then reuse them everywhere - consistency is the whole point.",
        exercises: ["Create a brand style sheet for a fictional business (colors, fonts, logo rules).", "Apply that style sheet to a social media post design.", "Apply the same style sheet to a flyer design and check for consistency."],
        quiz: { q: "Why does brand consistency matter?", options: ["It doesn't matter", "It builds recognition and trust over time", "It saves file storage", "It's only for large companies"], answer: 1 },
        miniProject: "Create a small brand kit (logo concept, 3 colors with hex codes, 2 fonts) and apply it consistently across a social post and a flyer.",
        summary: "Branding is the consistent, deliberate reuse of a small set of visual choices across everything a business produces.",
        revision: "Write your brand choices down in a simple style sheet - memory alone won't keep things consistent over time.",
        nextLesson: "Mini Project"
      },
      { title: "Layout Systems", description: "Create clean grids and balance visual hierarchy across a page." },
      {
        title: "Mini Project",
        description: "Design a social media carousel or one-page flyer.",
        introduction: "This project combines typography, composition, and branding into one real, publishable design piece.",
        why: "A finished, real design piece - not just isolated exercises - is what proves you can actually apply these skills together.",
        simpleExplanation: "Design either a multi-slide social media carousel or a one-page flyer using a consistent style throughout.",
        analogy: "This is where individual design lessons come together into one finished, presentable piece - like a chef plating a full dish.",
        visual: "Slide/section 1: hook headline -> Slide 2-3: supporting content -> Final slide: clear call to action, all sharing the same fonts/colors",
        explanation: "Recommended free tool: Canva (canva.com) has ready-made carousel and flyer templates you can customize with your own fonts and colors - a fast way to apply what you've learned without starting from a blank canvas. Keep every slide/section visually consistent using the same 2-3 colors and 2 fonts throughout.",
        examples: "A 5-slide carousel: hook slide, 3 content slides with one key point each, and a final 'follow for more' slide, all sharing a consistent color and font system.",
        interactive: "Sketch out your carousel's slide-by-slide content before opening any design tool.",
        commonMistakes: ["Inconsistent styling from slide to slide", "Too much text per slide, hurting readability", "No clear call to action on the final slide"],
        memoryAid: "Plan the content first, then design it consistently across every slide or section.",
        exercises: ["Plan the content for a 4-5 slide carousel or flyer.", "Design each slide/section with consistent fonts and colors.", "Add a clear final call to action."],
        quiz: { q: "What keeps a multi-slide carousel feeling cohesive?", options: ["A different font on every slide", "Consistent colors and fonts across all slides", "As much text as possible", "No plan before designing"], answer: 1 },
        miniProject: "Design and finish a complete social media carousel (4-5 slides) or one-page flyer with consistent styling throughout.",
        summary: "This project applies typography, composition, and branding together into one finished, real design piece.",
        revision: "Review your finished piece slide by slide (or section by section) and check every one shares the same visual system.",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Create a complete brand kit or poster campaign.",
        introduction: "This capstone project is a complete, cohesive design deliverable - a full brand kit or a multi-piece poster campaign.",
        why: "A polished, cohesive multi-piece body of work is what a real portfolio needs, not just single unrelated designs.",
        simpleExplanation: "Build either a complete brand kit (logo, colors, fonts, usage rules, applied to 3+ pieces) or a poster campaign (3+ posters sharing one visual system).",
        analogy: "This is the difference between one nice outfit and a whole coordinated wardrobe that all works together.",
        visual: "Brand kit: logo + palette + fonts + rules -> applied to business card, social post, and flyer, all clearly matching",
        explanation: "Pick a real or fictional business/event you care about so the project feels grounded. Document your choices (colors with hex codes, font names, logo rules) in a one-page style sheet, then apply that system consistently across at least 3 different pieces.",
        examples: "A poster campaign for a fictional music festival: 3 posters (headliner announcement, ticket sale, lineup reveal) sharing the same color palette, fonts, and layout grid.",
        interactive: "Choose your project's concept and write a one-paragraph brief describing who it's for and what feeling it should create.",
        commonMistakes: ["Designing pieces that don't visually match each other", "Skipping the documented style sheet", "Choosing too broad a scope to finish well"],
        memoryAid: "Same colors, same fonts, same rules across every piece - that consistency is what makes it a 'kit' or 'campaign', not just separate designs.",
        exercises: ["Write your project brief and choose brand kit vs poster campaign.", "Build and document your core style sheet.", "Apply the system consistently across 3+ finished pieces."],
        quiz: { q: "What separates a 'brand kit' from a few unrelated designs?", options: ["Nothing, they're the same", "A consistent, documented visual system applied across all pieces", "Using more colors in each piece", "Having only one design total"], answer: 1 },
        miniProject: "Finish a complete, cohesive brand kit or poster campaign (3+ pieces) built on one documented visual system.",
        summary: "The final project proves you can build and consistently apply a full visual system, not just single standalone designs.",
        revision: "Keep this as a portfolio piece, and practice explaining the reasoning behind your color and font choices.",
        nextLesson: ""
      },
    ],
    realLife: ["Design social media graphics", "Create slide decks for presentations", "Support a small business brand"],
    practice: ["Create a one-page flyer", "Design a social post set", "Rewrite a visual brand system"],
    projects: ["Create a social campaign", "Design a poster series", "Develop a simple brand identity"]
  },
  {
    id: "photography",
    title: "Photography",
    description: "Develop a professional eye for light, framing, and storytelling through real-world shooting exercises.",
    category: "Photography",
    level: "Beginner",
    time: "3 weeks",
    intro: "Explore the art and craft of photography through composition, lighting, editing, and storytelling exercises.",
    roadmap: [
      "Week 1: Practice framing, balance, and composition in everyday scenes.",
      "Week 2: Learn how light shapes mood, texture, and detail.",
      "Week 3: Edit your photos with intention and assemble a simple photo story."
    ],
    outcome: "Capture a mini photo story for a portfolio or social campaign.",
    objectives: ["Frame compelling shots", "Use light creatively", "Edit with intention"],
    modules: ["Composition", "Lighting", "Editing", "Storytelling", "Mini Project", "Final Project"],
    lessons: ["Composition", "Lighting", "Editing", "Storytelling", "Mini Project", "Final Project"],
    curriculum: {
      beginner: [
        { title: "Composition", description: "Learn how leading lines, balance, and framing shape attention." },
        { title: "Lighting", description: "Work with natural light to create mood and depth." },
        { title: "Editing", description: "Refine photos with color, crop, and contrast adjustments." }
      ],
      intermediate: [
        { title: "Storytelling", description: "Turn a set of photos into a clear narrative or theme." },
        { title: "Camera Settings", description: "Adjust settings to make your photos more intentional and sharp." }
      ],
      advanced: [
        { title: "Mini Project", description: "Shoot a short series around one theme, such as texture or motion." },
        { title: "Final Project", description: "Create a coherent photo story for a portfolio or social post." }
      ]
    },
    lessonDetails: [
      {
        title: "Composition",
        description: "Learn how leading lines, balance, and framing shape attention.",
        introduction: "Composition is how a photo is arranged so the eye knows where to go.",
        why: "A strong composition makes images feel intentional and memorable.",
        simpleExplanation: "Use balance, framing, and space to guide attention.",
        analogy: "Like arranging objects on a stage so the most important thing is seen first.",
        visual: "Subject in center -> subject off-center with space",
        explanation: "Good composition often uses rule-of-thirds, leading lines, or a clear focal point.",
        examples: "A portrait with the subject slightly off-center often feels more natural than a centered shot.",
        interactive: "Take two photos of the same object with different composition and compare them.",
        commonMistakes: ["Cluttered backgrounds", "Random framing", "Ignoring the subject"],
        memoryAid: "Keep the subject clear and the background supporting.",
        exercises: ["Shoot one photo using rule-of-thirds", "Shoot one photo using leading lines"],
        quiz: { q: "What is composition in photography?", options: ["How the image is arranged", "How the camera is cleaned", "The file format", "The battery level"], answer: 0 },
        miniProject: "Shoot a short series around one everyday object using different composition choices.",
        summary: "Composition helps viewers understand and enjoy an image.",
        revision: "Practice framing the same subject in multiple ways.",
        nextLesson: "Lighting"
      },
      {
        title: "Lighting",
        description: "Work with natural light to create mood and depth.",
        introduction: "Light shapes everything in a photo - its mood, texture, and depth - often more than the subject itself.",
        why: "The exact same subject can look flat and dull or dramatic and compelling purely based on the lighting.",
        simpleExplanation: "Soft, diffused light (like an overcast sky) is flattering and even; hard, direct light creates strong shadows and contrast.",
        analogy: "Light is like a spotlight in a theater - where it points and how harsh it is decides what the audience feels.",
        visual: "Golden hour (soft, warm, low-angle) vs. harsh midday sun (hard shadows, high contrast)",
        explanation: "Golden hour - the hour after sunrise and before sunset - gives soft, warm, flattering light and is a favorite for portraits. Backlighting (light behind the subject) creates silhouettes or a glowing rim-light effect, and can add real drama.",
        examples: "Shooting a portrait during golden hour with the sun slightly behind the subject creates a warm rim of light around their hair and shoulders.",
        interactive: "Photograph the same object in harsh midday light and again in softer light (shade or overcast) and compare the mood.",
        commonMistakes: ["Shooting portraits in harsh, direct overhead sun, creating unflattering shadows", "Ignoring where the light source is relative to the subject", "Not using shade or a diffuser to soften harsh light"],
        memoryAid: "Soft light flatters, hard light creates drama - golden hour is the easiest 'good light' to find.",
        exercises: ["Shoot the same subject in two different lighting conditions.", "Shoot a photo using backlighting for a silhouette or rim-light effect.", "Find and use shade to soften harsh midday light."],
        quiz: { q: "What does 'golden hour' refer to?", options: ["Midday sun", "The hour after sunrise/before sunset", "Any time it's cloudy", "Studio lighting only"], answer: 1 },
        miniProject: "Shoot a short series of the same subject at three different times of day, comparing how the light changes the mood.",
        summary: "Light - its softness, direction, and time of day - is one of the strongest tools for shaping a photo's mood.",
        revision: "Before shooting, notice where the light is coming from and how hard or soft it is.",
        nextLesson: "Editing"
      },
      {
        title: "Editing",
        description: "Refine photos with color, crop, and contrast adjustments.",
        introduction: "Editing refines a photo after the shot - adjusting crop, exposure, color, and contrast to bring out its best version.",
        why: "Even great shots usually benefit from small adjustments; editing is a normal, expected part of the photography process, not 'cheating'.",
        simpleExplanation: "Adjust exposure (brightness), contrast, and crop first - those changes have the biggest visual impact.",
        analogy: "Editing is like polishing a rough gem - the shot is the raw material, editing brings out its best form.",
        visual: "Raw shot -> crop for composition -> adjust exposure/contrast -> adjust color -> final export",
        explanation: "Free, capable editing tools: Snapseed (mobile, free) and Lightroom's free mobile app both offer real exposure, crop, and color controls. Make small, deliberate adjustments - over-editing (oversaturated colors, extreme contrast) usually looks worse than a light touch.",
        examples: "Cropping to remove a distracting background element and slightly boosting contrast can turn a flat photo into a striking one.",
        interactive: "Take one photo you already have and edit it in Snapseed or Lightroom mobile: crop, adjust exposure, adjust color.",
        commonMistakes: ["Over-editing with extreme saturation or contrast", "Not cropping to improve composition after the fact", "Editing on an uncalibrated screen and then viewing it looking very different elsewhere"],
        memoryAid: "Crop and exposure first - those two changes matter more than any filter.",
        exercises: ["Edit a photo's crop to improve its composition.", "Adjust exposure and contrast on a flat-looking photo.", "Edit the same photo two ways - subtle vs. heavy - and compare."],
        quiz: { q: "What two edits usually have the biggest impact on a photo?", options: ["Filters and stickers", "Crop and exposure", "File format and size", "Adding text"], answer: 1 },
        miniProject: "Edit a set of 5 photos consistently (same style of crop, exposure, and color adjustments) so they feel like a cohesive set.",
        summary: "Thoughtful editing - crop, exposure, contrast, color - refines a photo without needing to look 'overdone'.",
        revision: "When in doubt, edit less - a light, deliberate touch usually beats heavy filters.",
        nextLesson: "Storytelling"
      },
      {
        title: "Storytelling",
        description: "Turn a set of photos into a clear narrative or theme.",
        introduction: "Photo storytelling is arranging a set of images so together they tell a clearer story than any single photo alone.",
        why: "A cohesive photo series is far more memorable and shareable than a random collection of unrelated shots.",
        simpleExplanation: "Choose one theme or narrative arc, then select and order photos that build that story from start to finish.",
        analogy: "A photo series is like a short film made of stills - each frame is a beat in the same story.",
        visual: "Wide establishing shot -> medium detail shots -> one strong closing image",
        explanation: "A classic structure: start with a wide 'establishing' shot that sets the scene, follow with detail/medium shots that build interest, and end with a strong closing image. Editing out photos that don't serve the theme is just as important as the shots you keep.",
        examples: "A 'morning routine' series: wide shot of the kitchen, a detail shot of coffee being poured, a shot of hands writing in a journal, ending on a shot walking out the door.",
        interactive: "Pick 5-6 existing photos you have and arrange them into a sequence that tells one small story.",
        commonMistakes: ["Including photos that don't relate to the theme just because they're technically good", "No clear beginning or ending to the sequence", "Too many similar shots without variety in framing (all wide, or all close-up)"],
        memoryAid: "Wide to set the scene, detail to build interest, one strong shot to close it.",
        exercises: ["Choose a theme and shoot 5-6 photos around it.", "Arrange them in a sequence with a clear beginning and end.", "Cut any photo that doesn't serve the story, even if it's a good shot on its own."],
        quiz: { q: "What's a common mistake in building a photo story?", options: ["Having a clear theme", "Including unrelated photos just because they're good", "Varying the shot types", "Having a strong closing image"], answer: 1 },
        miniProject: "Shoot and sequence a 5-6 photo story around one theme, with a clear beginning, middle, and closing image.",
        summary: "Photo storytelling is about theme, sequence, and restraint - cutting shots that don't serve the narrative.",
        revision: "When arranging a series, ask whether each photo earns its place in the story, not just whether it's a good shot.",
        nextLesson: "Camera Settings"
      },
      {
        title: "Camera Settings",
        description: "Adjust settings to make your photos more intentional and sharp.",
        introduction: "Understanding aperture, shutter speed, and ISO - the exposure triangle - lets you shoot intentionally instead of relying on full auto.",
        why: "Manual control lets you decide exactly what's sharp, how much light comes in, and whether motion is frozen or blurred.",
        simpleExplanation: "Aperture controls background blur, shutter speed controls motion blur, and ISO controls brightness in low light.",
        analogy: "Aperture is like a pupil widening in the dark, shutter speed is how long the shutter 'blinks', and ISO is like turning up a room's light sensitivity.",
        visual: "Aperture f/1.8 (blurry background) vs f/11 (everything sharp)\nShutter 1/1000s (frozen motion) vs 1/10s (motion blur)",
        explanation: "A low f-number (like f/1.8) gives a shallow depth of field - great for portraits with a blurry background. Fast shutter speeds (1/500s+) freeze motion; slow ones (1/30s or slower) create intentional blur. Higher ISO brightens low-light shots but adds visible grain, so it's a tradeoff.",
        examples: "Shooting a portrait at f/2.0 blurs the background nicely; shooting a sports action shot needs a fast shutter like 1/1000s to freeze motion.",
        interactive: "If your camera or phone has manual/pro mode, try shooting the same subject at a wide aperture and a narrow one and compare the background blur.",
        commonMistakes: ["Using auto mode exclusively and never learning what the settings actually do", "Using a slow shutter speed handheld, causing accidental blur", "Cranking ISO too high in low light, adding excessive grain"],
        memoryAid: "Aperture = blur, shutter = motion, ISO = brightness (with a grain tradeoff).",
        exercises: ["Shoot a portrait with a wide aperture for background blur.", "Shoot a moving subject with a fast shutter speed to freeze it.", "Shoot the same low-light scene at two different ISO levels and compare grain."],
        quiz: { q: "What does a low f-number (like f/1.8) create?", options: ["Everything in sharp focus", "A shallow depth of field with background blur", "Faster shutter speed automatically", "No effect on the image"], answer: 1 },
        miniProject: "Shoot a small set of photos deliberately using different aperture and shutter combinations, and write one sentence on the effect each had.",
        summary: "Aperture, shutter speed, and ISO together give you intentional control over blur, motion, and brightness.",
        revision: "Practice switching to manual or pro mode occasionally, even briefly, to build intuition for these controls.",
        nextLesson: "Mini Project"
      },
      {
        title: "Mini Project",
        description: "Shoot a short series around one theme, such as texture or motion.",
        introduction: "This project combines lighting, editing, storytelling, and camera settings into one real, cohesive photo series.",
        why: "A finished, edited series proves you can apply these skills together, not just execute individual techniques in isolation.",
        simpleExplanation: "Pick one theme (texture, motion, morning light, a single color) and shoot and edit 5-8 photos exploring it.",
        analogy: "This is where individual technique practice becomes a real, presentable body of work - like a short film after learning individual camera moves.",
        visual: "Theme -> shoot 8-10 raw photos -> select the best 5-8 -> edit consistently -> sequence into a series",
        explanation: "Shoot more than you need (8-10+ shots) so you have real options when selecting. Edit the chosen photos with a consistent style (similar tone, contrast) so the set feels cohesive, and sequence them with intention using what you learned about storytelling.",
        examples: "A 'texture' series might include close-ups of tree bark, cracked pavement, and woven fabric, all edited with similar warm, high-contrast tones.",
        interactive: "Choose your theme now and go shoot at least 8-10 photos exploring it before selecting your final set.",
        commonMistakes: ["Not shooting enough raw material to have real options when selecting", "Inconsistent editing style across the final set", "No real theme, just a random assortment of decent photos"],
        memoryAid: "Shoot more than you need, edit consistently, choose a real theme, not just 'good photos'.",
        exercises: ["Choose a theme and shoot 8-10 raw photos.", "Select and edit your best 5-8 with a consistent style.", "Sequence the final set with a clear beginning and ending."],
        quiz: { q: "Why shoot more photos than you think you'll need?", options: ["To fill up storage", "To have real options when selecting the best set", "It's required by the camera", "It doesn't matter"], answer: 1 },
        miniProject: "Shoot, select, and edit a cohesive 5-8 photo series around one clear theme.",
        summary: "This project turns individual photography skills into one real, cohesive, edited series.",
        revision: "Review your final set together, side by side - do they feel like they belong to the same series?",
        nextLesson: "Final Project"
      },
      {
        title: "Final Project",
        description: "Create a coherent photo story for a portfolio or social post.",
        introduction: "This capstone project is a polished, complete photo story ready to share in a portfolio or as a social media post.",
        why: "A finished, shareable photo story is the strongest real proof of photography skill - stronger than any single great shot.",
        simpleExplanation: "Plan, shoot, edit, and sequence a complete photo story (6-10 images) around a theme you genuinely care about.",
        analogy: "This is the difference between practicing scales and performing a finished piece for an audience.",
        visual: "Concept -> shot list -> shoot -> select best shots -> edit consistently -> sequence -> publish",
        explanation: "Start with a short concept and a rough shot list (what shots you'll need: wide, detail, closing) before shooting. After editing and sequencing, publish it somewhere real - Instagram, a personal portfolio site, or even a simple PDF - so it exists as a finished, shareable piece.",
        examples: "A 'my neighborhood in the morning' story: wide street shot, a coffee shop detail, people commuting, ending on a quiet closing image - published as an Instagram carousel.",
        interactive: "Write your project's concept and a rough shot list of 6-8 shots before you start shooting.",
        commonMistakes: ["Shooting without any plan or shot list", "Never actually publishing the finished piece anywhere", "Including technically good shots that don't fit the story's theme"],
        memoryAid: "Plan the shot list, shoot with intention, edit consistently, and actually publish it somewhere.",
        exercises: ["Write your concept and shot list.", "Shoot, select, and edit your final 6-10 images.", "Publish the finished story somewhere real (social media or a portfolio page)."],
        quiz: { q: "What's a good first step before shooting a final photo story?", options: ["Start shooting immediately with no plan", "Write a concept and rough shot list", "Buy new equipment", "Skip editing entirely"], answer: 1 },
        miniProject: "Plan, shoot, edit, and publish a complete 6-10 photo story around one real theme.",
        summary: "The final project proves the full process: planning, shooting, editing, and publishing a real, finished photo story.",
        revision: "Keep this project as a portfolio piece, and revisit the shot-list habit for future series.",
        nextLesson: ""
      },
    ],
    realLife: ["Capture event photos", "Create a portfolio gallery", "Shoot social content for a brand"],
    practice: ["Photograph a morning commute", "Create a photo series about texture", "Edit one photo into three different moods"],
    projects: ["Build a photo essay", "Create a travel gallery", "Shoot a mini brand campaign"]
  },
];

const skillEngine = window.SkillSwapLearningData?.createSkillCatalogEngine(skillCatalog, STORAGE_KEYS);
const {
  buildSkillLearningPath: engineBuildSkillLearningPath,
  getSkillLessonEntries: engineGetSkillLessonEntries,
  groupLessonsIntoUnits: engineGroupLessonsIntoUnits,
  getSkillCurriculumSections: engineGetSkillCurriculumSections,
  normalizeSkill: engineNormalizeSkill,
  getSkillById: engineGetSkillById
} = skillEngine || {};

let lessonRenderer = null;
let lessonParamApplied = false;
let lessonViewActive = false;
let suppressAutoLesson = false;

// Every listed topic is a learnable course.  The richer hand-written courses above
// remain intact; these course blueprints complete the community catalogue.
function createCourse(id, title, category, level, description, outcome) {
  const topics = ["Foundations", "Core tools", "Practice workflow", "Feedback and improvement", "Portfolio project", "Final showcase"];
  const lessons = topics.map((topic, index) => ({
    title: `${topic}: ${title}`,
    description: `${index + 1}. Build practical ${title} confidence through a focused, guided lesson.`,
    introduction: `In this lesson you will learn the essential ${title} habits used in real projects.`,
    why: `A clear ${title} process helps you deliver useful work, communicate your choices, and improve quickly.`,
    simpleExplanation: `Learn one small concept, apply it immediately, review the result, and repeat with feedback.`,
    analogy: `${title} improves like a sport: short deliberate practice sessions build reliable skills.`,
    visual: `Learn → practise → get feedback → refine → share`,
    explanation: `Work through the examples, then make the exercise your own. Keep notes on what worked, what was difficult, and what you will improve next time.`,
    examples: `Start with a small ${title} task, document your choices, then compare the first draft with a refined version.`,
    interactive: `Complete the exercise below, save your evidence, and bring one question to a peer swap session.`,
    commonMistakes: ["Trying to learn everything at once", "Skipping practice", "Not asking for specific feedback"],
    memoryAid: "Small practice, honest feedback, steady improvement.",
    exercises: [`Complete a 20-minute ${title} drill`, "Write down one thing you improved", "Ask a peer for one actionable suggestion"],
    quiz: { q: `What is the best way to improve your ${title} skill?`, options: ["Practise, review, and iterate", "Only watch tutorials", "Wait for a perfect idea", "Avoid feedback"], answer: 0 },
    miniProject: `Create a small ${title} project that solves a real student problem and share it for feedback.`,
    summary: `You have a repeatable process for learning and applying ${title}.`,
    revision: "Review your work, explain one choice, and choose your next improvement.",
    nextLesson: index < topics.length - 1 ? `${topics[index + 1]}: ${title}` : ""
  }));
  return {
    id, title, category, level, time: "3 weeks", description, intro: `A complete, practice-led ${title} course for students who want skills they can use and share.`, outcome,
    objectives: ["Learn the core workflow", "Practise with feedback", "Finish a shareable project"],
    lessons: lessons.map((lesson) => lesson.title), modules: lessons.map((lesson) => lesson.title),
    curriculum: { beginner: lessons.slice(0, 2), intermediate: lessons.slice(2, 4), advanced: lessons.slice(4) },
    lessonDetails: lessons, roadmap: ["Week 1: Learn the foundations and core tools.", "Week 2: Practise with feedback and improve your workflow.", "Week 3: Build, present, and reflect on a final project."],
    practice: lessons.slice(0, 3).map((lesson) => lesson.miniProject), projects: [`Complete a ${title} mini project`, `Prepare a ${title} portfolio piece`, "Present your work in a peer feedback session"]
  };
}

[
  ["social-media-clipping", "Social Media Video Clipping", "Creative", "Beginner", "Turn long-form videos into focused, branded short clips for modern social platforms.", "Publish a three-platform short clip package with captions and a retention review."],
  ["public-speaking", "Public Speaking", "Communication", "Beginner", "Build confidence, structure, and presence for presentations.", "Deliver a clear five-minute presentation with peer feedback."],
  ["video-editing", "Video Editing", "Creative", "Beginner", "Plan, cut, refine, and publish compelling short videos.", "Edit a polished one-minute video story."],
  ["business-strategies", "Business Strategies", "Business", "Beginner", "Turn opportunities into practical plans by defining a customer, testing assumptions, and measuring results.", "Create and present a one-page business strategy and validation plan."],
  ["self-improvement", "Self Improvement", "Personal Growth", "Beginner", "Build habits, reflect with intention, and use measurable routines to improve study, work, and wellbeing.", "Complete a four-week personal improvement plan with weekly reviews."],
  ["kotlin", "Kotlin", "Development", "Beginner", "Learn Kotlin syntax, object-oriented thinking, and Android-ready foundations.", "Build a small Kotlin console application."],
  ["mobile-app-development", "Mobile App Development", "Development", "Intermediate", "Design and build mobile experiences that solve a real user need.", "Prototype and present a working mobile app concept."],
  ["entrepreneurship", "Entrepreneurship", "Business", "Beginner", "Validate ideas, understand customers, and plan a small sustainable venture.", "Create and pitch a one-page student startup plan."],
  ["communication-skills", "Communication Skills", "Communication", "Beginner", "Communicate clearly in conversations, writing, and collaborative work.", "Deliver a concise, confident professional message and presentation."]
].forEach((course) => skillCatalog.push(createCourse(...course)));

const standardToolMap = {
  "AI Automation": "Make.com, Zapier, n8n, or a ChatGPT / Claude / Gemini workflow",
  "AI Prompt Engineering": "ChatGPT, Claude, Gemini, or another free AI assistant",
  "Social Media Video Clipping": "CapCut, Adobe Express, Descript, or DaVinci Resolve",
  "Business Strategies": "Google Docs or Sheets, Canva, and a simple survey form",
  "Communication Skills": "Google Docs, a phone voice recorder, and a peer",
  "Entrepreneurship": "Google Docs, Forms, Sheets, and a no-payment prototype",
  "Graphic Design": "Figma or Canva",
  "HTML & CSS": "VS Code with Live Server or CodePen",
  "JavaScript": "VS Code or CodePen plus browser DevTools",
  "Kotlin": "Kotlin Playground or Android Studio",
  "Mobile App Development": "Figma or Penpot with phone preview",
  "Photography": "a phone camera and Snapseed or Lightroom Mobile",
  "Public Speaking": "a phone recorder, timer, and presentation tool",
  "Python": "Google Colab or VS Code with Python",
  "Self Improvement": "a notes app or paper journal",
  "UI/UX Design": "Figma or Penpot",
  "Video Editing": "Clipchamp, CapCut, or DaVinci Resolve"
};

const standardCurriculumBlueprints = {
  "AI Automation": {
    level: "Intermediate", time: "4 weeks",
    description: "Build safe, repeatable AI workflows for drafting, summarizing, routing, and reviewing repetitive work.",
    intro: "Learn to identify automation opportunities, design reliable prompts, connect repeatable steps, and keep useful human review in the loop.",
    outcome: "Ship a documented AI-assisted workflow that saves measurable time and preserves quality.",
    lessons: [
      { title: "Automation Foundations", focus: "Where AI automation helps, where it does not, and how to measure a useful result.", examples: ["Example 1: A weekly meeting-summary workflow turns notes into decisions and owners.", "Example 2: A support inbox workflow drafts labels and replies, while a human approves sensitive cases.", "Example 3: A broken spreadsheet workflow is corrected before automation instead of making bad data faster."] },
      { title: "Prompt Systems", focus: "Writing structured prompts with a role, context, task, constraints, and output contract.", examples: ["Example 1: A vague prompt becomes a three-part summary contract.", "Example 2: A support prompt always returns category, urgency, and draft action.", "Example 3: A JSON output is rejected when required fields are missing."] },
      { title: "Workflow Mapping", focus: "Turning a real process into inputs, decisions, actions, checks, and human approval gates.", examples: ["Example 1: A five-step invoice review is mapped before any tool is chosen.", "Example 2: Repeated classification is separated from high-stakes judgment.", "Example 3: A failure path returns work to a person instead of silently failing."] },
      { title: "AI Content Operations", focus: "Producing drafts, summaries, email, reports, and reusable content without losing factual accuracy.", examples: ["Example 1: Raw field notes become a stakeholder-ready report.", "Example 2: A 20-page brief becomes a cited executive summary.", "Example 3: A customer email is adapted for tone without changing policy facts."] },
      { title: "Automation Tools and Integrations", focus: "Choosing accessible tools and connecting triggers, actions, storage, and notifications safely.", examples: ["Example 1: A form submission triggers a generated brief.", "Example 2: A scheduled spreadsheet check produces a report.", "Example 3: An untrusted tool call is blocked and logged for review."] },
      { title: "Evaluation and Human Control", focus: "Testing outputs, measuring quality, managing drift, privacy, and approval.", examples: ["Example 1: A test set exposes incorrect urgency labels.", "Example 2: A high-risk action requires explicit approval.", "Example 3: Quality is measured before and after prompt revision."] },
      { title: "Capstone: Automate a Real Workflow", focus: "Documenting and presenting a complete workflow with evidence of time saved and quality preserved.", examples: ["Example 1: Meeting notes become a shared action tracker.", "Example 2: Customer requests become reviewed drafts.", "Example 3: A portfolio case study shows baseline, result, and limitations."] }
    ]
  },
  "AI Prompt Engineering": {
    level: "Beginner", time: "3 weeks",
    description: "Write precise prompts, test variants, and improve AI responses for study, work, research, and creative tasks.",
    intro: "Learn a repeatable prompting method that combines audience, context, constraints, examples, verification, and iteration.",
    outcome: "Create a reusable prompt toolkit with tested patterns and clear quality checks.",
    lessons: [
      { title: "Prompt Structure", focus: "Task, context, audience, format, and success criteria.", examples: ["Example: a vague request becomes a specified lesson-plan task.", "Example: a 100-word response is constrained for a beginner.", "Example: output format is defined as a table."] },
      { title: "Context and Constraints", focus: "Adding only useful context while avoiding ambiguity and sensitive data.", examples: ["Example: a summary is tailored to a new employee.", "Example: tone is set to direct and supportive.", "Example: unknown facts are marked rather than invented."] },
      { title: "Examples and Roles", focus: "Using examples and expert roles to shape consistent output.", examples: ["Example: two sample rewrites define voice.", "Example: a reviewer role checks a policy.", "Example: a tutor role teaches before answering."] },
      { title: "Evaluation and Iteration", focus: "Comparing outputs, identifying misses, and refining one constraint at a time.", examples: ["Example: version A and B are scored for completeness.", "Example: a missing risk is added to the follow-up.", "Example: the final prompt is saved as a template."] },
      { title: "Reasoning and Verification", focus: "Requesting assumptions, evidence, limitations, and independent checks.", examples: ["Example: a response includes confidence and source gaps.", "Example: two answers are checked for contradictions.", "Example: the user verifies facts in primary sources."] },
      { title: "Capstone Prompt Toolkit", focus: "Packaging tested prompts for recurring writing, study, and planning tasks.", examples: ["Example: a study prompt library.", "Example: a client-writing template.", "Example: a research-review checklist."] }
    ]
  },
  "Business Strategies": {
    level: "Intermediate", time: "4 weeks",
    description: "Turn customer problems into clear strategies, testable offers, measurable experiments, and practical decisions.",
    intro: "Learn market evidence, value propositions, competitive positioning, unit economics, and a disciplined validation loop.",
    outcome: "Present a one-page strategy and a small validation experiment with a measurable decision threshold.",
    lessons: [
      { title: "Customer and Problem Discovery", focus: "Finding a real problem and describing it in evidence-based language.", examples: ["Example: interviews reveal a scheduling symptom rather than the real problem.", "Example: a segment is narrowed from students to evening shift students.", "Example: a problem statement avoids presuming a solution."] },
      { title: "Value Proposition", focus: "Matching benefits to a clearly selected customer and need.", examples: ["Example: a feature list becomes a customer outcome.", "Example: a weak promise is replaced by an observable result.", "Example: willingness to help is distinguished from willingness to pay."] },
      { title: "Market and Positioning", focus: "Understanding alternatives, differentiation, and a focused message.", examples: ["Example: a competitor map compares outcomes rather than brand names.", "Example: a position uses an underserved niche.", "Example: the message is tested by a first-time reader."] },
      { title: "Business Model and Economics", focus: "Connecting value, channel, cost, revenue, and simple unit economics.", examples: ["Example: a subscription is tested against delivery cost.", "Example: a referral channel has a measurable acquisition cost.", "Example: a sensitive assumption is highlighted before scaling."] },
      { title: "Strategy and Experiments", focus: "Choosing priorities and designing the smallest useful test.", examples: ["Example: a landing-page test measures comprehension.", "Example: a concierge pilot measures retention.", "Example: a decision rule prevents misleading results."] },
      { title: "Measurement and Adaptation", focus: "Selecting metrics, reviewing evidence, and deciding to continue or stop.", examples: ["Example: vanity traffic is separated from activated users.", "Example: a cohort trend reveals a retention issue.", "Example: a post-test review updates the strategy."] },
      { title: "Capstone Strategy Brief", focus: "Presenting the problem, offer, model, experiment, evidence, and next decision.", examples: ["Example: a one-page plan for a campus service.", "Example: a five-minute investor-style explanation.", "Example: an explicit list of risks and unknowns."] }
    ]
  },
  "Communication Skills": {
    level: "Beginner", time: "3 weeks",
    description: "Communicate clearly in conversation, writing, presentations, conflict, and team collaboration.",
    intro: "Build audience awareness, message structure, listening, feedback, and respectful action-oriented communication.",
    outcome: "Deliver a clear professional message and receive or give specific feedback.",
    lessons: [
      {
        title: "Audience and Purpose", focus: "Choose the purpose, audience, context, and requested action before composing a message.",
        why: "Communication becomes efficient when the receiver can identify the meaning and next step quickly.",
        simpleExplanation: "Name: who must know, what they must understand, what they must do, and by when.",
        visual: "Audience -> Purpose -> Main point -> Evidence -> Requested action",
        examples: [
          "Before: \"Can you help with the project?\" After: \"Please review the three budget figures and reply with approval by Friday 2 p.m.\"",
          "A manager needs a 30-second status: result, risk, decision. A teammate needs exact next steps.",
          "Good: \"The lab changes the deadline by 24 hours.\" Poor: \"There may be a scheduling concern.\""
        ],
        practice: "Open Google Docs or a notes app. Paste or rewrite one real low-risk message. Label audience, purpose, evidence, and action. Then ask a peer to state the expected next step.",
        steps: ["Write the audience and desired action.", "Put the main point in the first sentence.", "Add only evidence needed to decide.", "Name a deadline or clear owner.", "Read it aloud and cut repeated wording."],
        exercises: ["Rewrite a vague request for a teammate.", "Create two versions for a manager and a peer.", "Remove every sentence that does not change understanding or action."],
        checks: [
          { q: "A message says, \"Please look at the report.\" What is missing?", options: ["A greeting", "A specific action and decision deadline", "A longer opening", "The sender's name"], answer: 1, explanation: "The receiver does not know what to inspect or when." },
          { q: "Which sentence is the strongest opening?", options: ["I wanted to discuss something", "The deadline is moving to Friday, so I need approval today", "I hope this finds you well", "This is a long story"], answer: 1, explanation: "It states the changed fact and required response immediately." },
          { q: "Which order usually serves a professional update?", options: ["Evidence, result, then purpose", "Result and purpose first, then evidence and action", "Stories first, action never", "Action first, nothing else"], answer: 1, explanation: "Busy readers understand the outcome and needed response first." }
        ],
        finish: ["Identify audience, purpose, and action before writing.", "Lead with the result or decision.", "Use only evidence that helps the receiver act.", "The next lesson turns the idea into structured writing."]
      },
      {
        title: "Structured Writing",
        focus: "Build concise messages with a clear opening, evidence, action, and close.",
        why: "A predictable structure lets readers scan, trust, and respond without hunting for meaning.",
        simpleExplanation: "Use: Context -> Main point -> Evidence -> Action -> Close.",
        visual: "Subject: [clear result]\nOpening: What changed\nEvidence: The facts\nAction: What is needed\nClose: Owner and deadline",
        examples: [
          "Weak: \"I am writing about the meeting.\" Strong: \"The meeting moved to Thursday at 10 a.m.; please confirm attendance by noon Tuesday.\"",
          "Status: \"Prototype testing found two blockers. The login issue affects 4 of 10 users. I recommend delaying release and assigning one fix to Maya.\"",
          "Request: \"Can we meet?\" becomes \"Can we meet 20 minutes Friday to choose the onboarding screen? I will share two options before the call.\""
        ],
        practice: "Open Google Docs. Rewrite one email or project update using the five-part structure. Limit it to 120 words. Paste an acceptance checklist and remove sentences that fail the checklist.",
        steps: ["Write a specific subject or opening.", "State the main point.", "Add two pieces of evidence maximum.", "Request one clear action.", "Name an owner or deadline and proofread aloud."],
        exercises: ["Rewrite a circular email as one direct paragraph plus one action list.", "Convert a status report into: result, risk, next step.", "Ask a peer to underline the action and deadline."],
        checks: [
          { q: "A message has three paragraphs of background and the request at the end. What should change?", options: ["Move the request or decision to the opening", "Remove the receiver", "Add more background", "Use more jargon"], answer: 0, explanation: "Readers decide and act faster when the key need comes first." },
          { q: "Which evidence is strongest for a delay?", options: ["Everyone is busy", "We found 4 login failures in 10 test sessions", "The team feels concerned", "We probably need time"], answer: 1, explanation: "Specific observations are more decision-ready than feelings or claims." },
          { q: "A strong close includes:", options: ["A vague hope", "Owner, response, and deadline", "Only a signature", "Another long explanation"], answer: 1, explanation: "A close converts understanding into a trackable action." }
        ],
        finish: ["Use Context, Main point, Evidence, Action, Close.", "Keep background subordinate to the decision.", "Make ownership and timing explicit.", "The next lesson applies this clarity to listening."]
      },
      {
        title: "Active Listening",
        focus: "Use clarification and paraphrasing to confirm meaning before responding.",
        why: "Listening prevents people from solving a different problem or reacting to assumptions.",
        simpleExplanation: "Receive -> reflect -> clarify -> confirm -> respond.",
        visual: "Speaker: idea\nListener: \"It sounds like... Did I understand...?\"\nSpeaker: \"Not exactly...\"\nListener: correct summary",
        examples: [
          "\"I am worried we are behind\" becomes \"Are you worried about the deadline, the quality, or both?\"",
          "Paraphrase: \"You need the first draft Friday, and the research is the current blocker.\"",
          "Clarify: \"When you say immediate, do you mean today or by the next working session?\""
        ],
        practice: "Record a two-minute role-play or practice with a peer. Listener: paraphrase, ask one neutral question, and confirm. Switch roles. Do not offer a solution until confirmation is complete.",
        steps: ["Pause before responding.", "Use the speaker's words to summarize.", "Separate facts from interpretations.", "Ask one open question.", "Confirm the summary before proposing a solution."],
        exercises: ["Paraphrase a colleague's concern in 20 words.", "Ask a neutral clarifying question.", "Identify a fact and an assumption in a difficult conversation."],
        checks: [
          { q: "A colleague says, \"The plan is bad.\" What is the best next response?", options: ["Defend the plan", "Ask what outcome or detail concerns them", "Agree publicly", "Ignore it"], answer: 1, explanation: "A neutral question reveals the specific issue behind a broad judgment." },
          { q: "A listener asks, \"Are you saying you need the draft today?\" This is:", options: ["A useful confirmation", "A personal accusation", "A new decision", "A completed solution"], answer: 0, explanation: "It tests understanding and invites correction." },
          { q: "What should happen before proposing a solution?", options: ["Confirm the problem being discussed", "Talk about yourself", "Assume intent", "End the conversation"], answer: 0, explanation: "Solution quality depends on confirming the real need." }
        ],
        finish: ["Receive before reacting.", "Reflect facts and meaning.", "Use neutral clarification.", "The next lesson uses clarity for feedback and disagreement."]
      },
      {
        title: "Feedback and Conflict",
        focus: "Give behavior-specific feedback and respond to disagreement around a shared goal.",
        why: "Respectful conflict produces change without damaging trust or hiding important issues.",
        simpleExplanation: "Situation -> observable behavior -> impact -> request -> check.",
        visual: "When [context] happened,\nI observed [behavior].\nThe impact was [effect].\nCould we [request]?\nWhat do you see?",
        examples: [
          "Behavior: \"In Tuesday's review, the data slide was missing the source.\"",
          "Impact: \"That made the recommendation difficult to verify.\"",
          "Request: \"Could you add the source and a note by Thursday? What capacity do you have?\""
        ],
        practice: "Use the situation-behavior-impact-request framework to prepare one piece of feedback. Avoid personality labels. Share it with a peer and revise for fairness and specificity.",
        steps: ["Describe the context without exaggeration.", "State what was observable.", "Explain impact on a task or relationship.", "Request a specific change.", "Invite the other person's view."],
        exercises: ["Rewrite character criticism as behavior feedback.", "Practice a calm disagreement that restates the shared goal.", "Identify one issue that should be discussed privately."],
        checks: [
          { q: "Which feedback is most useful?", options: ["You are careless", "You missed the source in two slides; it made the figures hard to verify; please add it by Friday", "This is terrible", "Try harder"], answer: 1, explanation: "It names behavior, impact, and a clear next action." },
          { q: "The person disagrees. What improves the conversation?", options: ["Raise your voice", "Restate their point and ask what evidence they see", "End the relationship", "Demand agreement"], answer: 1, explanation: "Restating and evidence-seeking keep disagreement constructive." },
          { q: "Which request is measurable?", options: ["Communicate better", "Send a 3-line update every Monday", "Be nicer", "Try"], answer: 1, explanation: "Format and frequency create a clear behavior." }
        ],
        finish: ["Describe behavior, not character.", "Explain impact and make a specific request.", "Invite perspective and preserve dignity.", "The next lesson turns communication into presentation."]
      },
      {
        title: "Presentations and Visual Talk",
        focus: "Create a short talk with one message, supporting evidence, useful visuals, and a clear close.",
        why: "Audience attention is limited; structure and visual hierarchy make a talk memorable.",
        simpleExplanation: "Hook -> Point -> Proof -> Implication -> Action.",
        visual: "Slide 1: Message\nSlide 2: Evidence\nSlide 3: Implication\nSlide 4: Action",
        examples: [
          "Hook: \"We reduced signup time from 8 minutes to 3.\"",
          "Visual: one graph of before and after rather than six overlapping charts.",
          "Close: \"Approve the prototype test today; we will report the result Friday.\""
        ],
        practice: "Build a four-slide deck or text outline. Present for five minutes. Record it. Remove one repeated sentence, add one clear visual, and ask the listener to repeat the main message.",
        steps: ["Write one sentence describing the audience takeaway.", "Choose three evidence points maximum.", "Make one visual for each point.", "Rehearse aloud at the time limit.", "Close with a specific action."],
        exercises: ["Turn a 300-word report into a four-slide talk.", "Describe one chart without using it as a text dump.", "Rehearse the opening and close first."],
        checks: [
          { q: "A slide repeats every sentence from the speaker's script. It is:", options: ["Useful", "A text-heavy visual that competes for attention", "Accessible", "More persuasive"], answer: 1, explanation: "A visual should clarify or emphasize, not duplicate the spoken text." },
          { q: "What makes a talk memorable?", options: ["More slides", "One main idea with clear evidence and action", "Faster speaking", "Technical detail alone"], answer: 1, explanation: "A central message gives the audience a stable point to remember." },
          { q: "If a listener cannot repeat the main message, what should change?", options: ["Add more information", "Clarify and repeat the central point", "Speak faster", "Use more jargon"], answer: 1, explanation: "Understanding is the core presentation outcome." }
        ],
        finish: ["Build the talk around one takeaway.", "Use visuals to reduce rather than repeat detail.", "Rehearse for pace and a clear close.", "The final package combines all five skills."]
      },
      {
        title: "Capstone Communication Package",
        focus: "Create a written message, live briefing, and feedback record for one real project.",
        why: "A complete communication package shows the audience, medium, evidence, and response loop work together.",
        simpleExplanation: "One project -> one audience plan -> one written message -> one briefing -> one verified action.",
        visual: "Written message + five-minute briefing + feedback note\nGoal: same understanding across every channel",
        examples: [
          "Project status: update email, 5-minute meeting talk, decision list.",
          "Difficult request: written context, private conversation, agreed action.",
          "Team proposal: evidence summary, risk, owner, and deadline."
        ],
        practice: "Choose a real low-risk project. Create: 1) a 100-word written update, 2) a 5-minute talk outline, 3) a two-question feedback sheet, and 4) an action list. Deliver the package to one peer.",
        steps: ["Define audience and success.", "Write the main message.", "Create a brief presentation.", "Deliver and collect specific feedback.", "Revise and record the next action."],
        exercises: ["Write and present the same project idea two ways.", "Ask a peer to identify the purpose and action.", "Revise one weak part and explain why."],
        checks: [
          { q: "What proves a communication package works?", options: ["It contains many slides", "The audience understands and can act", "It is grammatically perfect only", "It uses technical words"], answer: 1, explanation: "The real outcome is shared understanding and action." },
          { q: "What should feedback ask about?", options: ["Only whether it was nice", "Clarity, evidence, action, and tone", "Nothing", "The writer's personality"], answer: 1, explanation: "Those dimensions create actionable improvement." },
          { q: "If each channel says something different, what is missing?", options: ["More channels", "A consistent message hierarchy", "A longer signature", "Better decoration"], answer: 1, explanation: "Channels should reinforce one audience-centered message." }
        ],
        finish: ["Align message, evidence, and action across channels.", "Use listening and feedback to verify understanding.", "Document the next step and owner.", "Continue with Entrepreneurship for customer and venture communication."]
      }
    ]
  },
  "Entrepreneurship": {
    level: "Beginner", time: "4 weeks",
    description: "Validate problems, shape an offer, test it safely, and build a sustainable small venture experiment.",
    intro: "Learn evidence before assumptions: customer discovery, value, feasibility, simple economics, and disciplined testing.",
    outcome: "Create and pitch a one-page student venture experiment.",
    lessons: [
      {
        title: "Finding a Real Problem",
        focus: "Identify a meaningful customer problem and validate it with ethical, evidence-based discovery.",
        why: "Building a solution before confirming the problem creates a strong product for a weak need.",
        simpleExplanation: "Problem evidence: frequency + consequence + existing workaround + willingness to change.",
        visual: "Observe -> Ask neutral questions -> Find patterns -> Write problem statement",
        examples: [
          "Weak problem: \"Students need a better app.\" Evidence: six students repeatedly lost class notes, missing 3+ deadlines.",
          "Neutral question: \"How do you currently organize reading deadlines?\" Leading question: \"Wouldn't an app help?\"",
          "Problem statement: \"Commuting students miss submission windows because deadlines are scattered across chat and portals.\""
        ],
        practice: "Create an interview guide with consent, 5 neutral questions, and a way to record anonymized notes. Interview 3 adults or peers and look for repeated consequences, workarounds, and priorities.",
        steps: ["Choose a bounded problem area.", "Ask permission before recording or quoting.", "Ask for recent behavior before opinions.", "Record repeated frequency and consequence.", "Write an evidence-based problem statement."],
        exercises: ["Remove three leading questions from an interview guide.", "Group interview notes into one repeated pattern.", "Write a problem statement that does not name a solution."],
        checks: [
          { q: "What is strongest evidence of a problem?", options: ["A founder wants it", "Repeated behavior and consequence from several users", "A social media trend", "One hypothetical idea"], answer: 1, explanation: "Repeated observed behavior shows a more reliable need." },
          { q: "Which question is neutral?", options: ["Do not you hate this process?", "How did you handle the deadline last week?", "Would an app solve this?", "This is annoying, right?"], answer: 1, explanation: "It asks for recalled behavior instead of installing an answer." },
          { q: "A problem statement should:", options: ["Presume the solution", "Name the user, situation, need, and consequence", "List every idea", "Hide uncertainty"], answer: 1, explanation: "A good statement focuses the evidence and leaves solutions open." }
        ],
        finish: ["Validate behavior, consequence, and workaround.", "Use neutral interviews and consent.", "Turn evidence into a solution-neutral problem.", "Next: translate the problem into an offer."]
      },
      {
        title: "Value and Offer",
        focus: "Translate a validated need into a customer outcome and a believable offer.",
        why: "Features are easy to describe; customers buy or adopt the change they expect.",
        simpleExplanation: "Selected customer + desired outcome + key benefit + proof + constraint.",
        visual: "Feature -> Customer outcome -> Evidence -> Promise",
        examples: [
          "Feature: CSV upload. Outcome: \"Turn a messy expense sheet into a 10-minute report.\"",
          "Weak promise: \"Save time.\" Stronger: \"Reduce weekly report preparation from 90 minutes to 30.\"",
          "Offer: \"We'll organize one monthly expense report for free during a four-week trial, with no account required.\""
        ],
        practice: "Write three one-sentence offers for one problem. Include customer, current situation, outcome, and first step. Test them with three people using a single comprehension question.",
        steps: ["Choose one narrow customer segment.", "State the desired outcome.", "Remove feature-only language.", "Name a believable proof or test.", "Ask a reader what they understand."],
        exercises: ["Convert five features into customer outcomes.", "Write a 20-word value proposition.", "Create a no-payment pilot offer for one week."],
        checks: [
          { q: "Which statement is most customer-centered?", options: ["Our platform has 15 features", "We help part-time students reduce missed deadlines", "We used modern technology", "We want to grow fast"], answer: 1, explanation: "It names a customer, outcome, and relevant context." },
          { q: "What makes a promise more credible?", options: ["A larger claim", "A measurable outcome and test", "No proof", "More jargon"], answer: 1, explanation: "A measurable claim can be observed and questioned." },
          { q: "A feature becomes a benefit when:", options: ["It has a technical name", "It explains the change for the customer", "It has a nice icon", "It is on the homepage"], answer: 1, explanation: "Value is defined by the customer's changed situation." }
        ],
        finish: ["Define customer, outcome, and proof.", "Prefer observable benefits over feature lists.", "Test comprehension before building.", "Next: choose a reachable segment and channel."]
      },
      {
        title: "Customers and Channels",
        focus: "Choose a specific segment and a respectful, reachable distribution channel.",
        why: "Broad audiences create expensive guessing and weak messaging.",
        simpleExplanation: "Segment = people with a shared problem and context. Channel = a legitimate place and behavior to reach them.",
        visual: "Need overlap + access + urgency -> priority segment -> testable channel",
        examples: [
          "Segment: commuting students who submit weekly team reports.",
          "Channel: a campus study group with permission, not unsolicited mass messaging.",
          "Screening: 3 qualifying questions, not publicly profiling sensitive groups."
        ],
        practice: "Create a segment table with need, frequency, reach, urgency, and channel. Choose one segment and one channel. Draft a 40-word outreach message that explains consent and the purpose.",
        steps: ["Write segment characteristics.", "Estimate whether you can reach them.", "Check urgency and problem frequency.", "Choose one channel for a test.", "Avoid collecting sensitive or unnecessary data."],
        exercises: ["Narrow a broad audience to one segment.", "Compare two channels for cost and trust.", "Write a respectful opt-in research message."],
        checks: [
          { q: "Which segment is more testable?", options: ["Everyone", "First-year students with weekly group submissions", "People who like apps", "The internet"], answer: 1, explanation: "It is specific enough to reach and observe." },
          { q: "A good channel should be:", options: ["Reachable and legitimate for the audience", "The cheapest unknown method", "A mass list scraped elsewhere", "A sensitive data source"], answer: 0, explanation: "Consent and fit matter for trust and test quality." },
          { q: "Which outreach data is excessive?", options: ["Preferred research time", "Publicly shared work challenge", "Medical or financial records unrelated to the test", "Consent choice"], answer: 2, explanation: "Collect only data needed for the test." }
        ],
        finish: ["Choose a specific, reachable segment.", "Use legitimate channels and consent.", "Start with one channel to isolate evidence.", "Next: understand cost and sustainability."]
      },
      {
        title: "Economics and Sustainability",
        focus: "Estimate cost, price, capacity, and the simplest unit economics needed to decide.",
        why: "An attractive idea can fail if delivery cost, time, or capacity is not understood.",
        simpleExplanation: "Revenue per unit - variable cost per unit = contribution; contribution must support fixed effort and growth.",
        visual: "Price - direct cost = contribution\nAvailable capacity ÷ work per customer = delivery limit",
        examples: [
          "Class service: $20 price, $4 notes/tool cost, $16 contribution per customer.",
          "If 4 hours can serve 8 customers at $8, include 4 hours in fixed or labor cost before claiming profit.",
          "A $2,000 ad campaign may show only visits; track requested calls or paid orders too."
        ],
        practice: "Open Google Sheets. Create 5 rows: price, direct cost, contribution, capacity, and maximum monthly customers. Enter one scenario and one higher-demand scenario.",
        steps: ["List direct cost per customer.", "Include the founder's constrained time.", "Estimate capacity.", "Compare revenue and cost scenarios.", "Mark assumptions and uncertainty."],
        exercises: ["Calculate contribution for a fictional student service.", "Add labor time to cost.", "Find a demand level that exceeds capacity."],
        checks: [
          { q: "Which cost belongs in direct cost?", options: ["Materials used for each customer", "All imagination", "Any unknown", "A future dream"], answer: 0, explanation: "Direct cost changes with delivered units." },
          { q: "Capacity is:", options: ["A product feature", "The maximum useful delivery the process can handle", "Any interested person", "A marketing promise"], answer: 1, explanation: "Demand cannot help if the team cannot deliver reliably." },
          { q: "Which metric includes labor time?", options: ["Contribution after realistic delivery cost", "A follower count alone", "A page title", "An abstract slogan"], answer: 0, explanation: "Time is a real capacity and cost constraint." }
        ],
        finish: ["Separate direct cost, capacity, and revenue.", "Include your constrained time.", "Test optimistic and realistic scenarios.", "Next: design the smallest safe experiment."]
      },
      {
        title: "Safe Venture Experiments",
        focus: "Test demand and delivery with the smallest honest experiment before building fully.",
        why: "A small test gives evidence without risking a large build or making unsupported promises.",
        simpleExplanation: "Hypothesis -> action -> expected signal -> threshold -> decision.",
        visual: "Assumption: segment will act\nTest: invite 20 users to a no-cost preview\nSignal: 8 complete the action\nThreshold: 40% or next interview",
        examples: [
          "Concierge test: personally deliver the service for 5 users and observe effort.",
          "Pre-order test: collect explicit commitment only with clear scope and refund terms.",
          "No-payment page: measure comprehension and next action, not revenue as a primary demand signal."
        ],
        practice: "Write an experiment card in Google Docs: hypothesis, segment, setup, sample, expected behavior, threshold, ethical guardrails, and decision. Do not collect payment or sensitive data unless explicitly appropriate.",
        steps: ["State one assumption.", "Choose one observable behavior.", "Set sample size and time limit.", "Define success and stop thresholds.", "Run, document, and decide."],
        exercises: ["Convert a feature idea into a test.", "Create a 40% decision threshold.", "Define what a surprising or failed result means."],
        checks: [
          { q: "Why set a threshold before the test?", options: ["To prevent the evidence from being interpreted afterward", "To hide failure", "To collect more data", "To remove customers"], answer: 0, explanation: "A pre-set threshold reduces hindsight bias." },
          { q: "Which test is lowest risk?", options: ["A concierge test with consent", "Collecting sensitive payment data without need", "Promising a full product before delivery", "Buying inventory without demand evidence"], answer: 0, explanation: "It tests value and delivery with limited commitment." },
          { q: "A landing page with 500 visits and no meaningful action is:", options: ["Demand evidence", "Traffic evidence, not enough to prove adoption", "A guaranteed market", "A completed sale"], answer: 1, explanation: "Visits do not prove the customer will take the needed action." }
        ],
        finish: ["Set a hypothesis and threshold before testing.", "Use the smallest honest test.", "Choose continue, change, or stop.", "Next: present and defend the evidence."]
      },
      {
        title: "Pitch and Next Decision",
        focus: "Present problem evidence, offer, economics, test, risks, and a disciplined next decision.",
        why: "Stakeholders need to understand what is known, unknown, and worth doing next.",
        simpleExplanation: "Problem -> Customer -> Offer -> Evidence -> Economics -> Risk -> Decision.",
        visual: "One-page brief:\n1. Problem\n2. Customer\n3. Offer\n4. Experiment\n5. Evidence\n6. Next decision",
        examples: [
          "One-page student venture pitch for a campus scheduling problem.",
          "Decision slide: \"Continue for 2 weeks at 10 customers; stop if 3 do not complete setup.\"",
          "Risk slide: delivery capacity, privacy, and customer acquisition."
        ],
        practice: "Create a one-page pitch in Google Docs or Canva. Present it in 5 minutes. Ask listeners to identify the customer, evidence, and next decision. Revise one weak section.",
        steps: ["Summarize the problem with evidence.", "Define customer and offer.", "Show experiment and result.", "State economics and risks.", "Close with a specific next decision."],
        exercises: ["Cut a pitch to one page.", "Present only evidence that the audience can verify.", "Add a stop rule and one open assumption."],
        checks: [
          { q: "What belongs in a venture pitch?", options: ["Only the founder's excitement", "Evidence, offer, economics, risks, and next decision", "Every feature idea", "No limitations"], answer: 1, explanation: "Decision-makers need value and uncertainty together." },
          { q: "Which close is strongest?", options: ["I hope this works", "Run a 2-week pilot with 10 users; continue if 6 complete setup", "Please believe us", "This might be fine"], answer: 1, explanation: "It names a bounded test and decision threshold." },
          { q: "An unknown assumption should:", options: ["Be hidden", "Be named and tested", "Be presented as fact", "Be removed from the pitch"], answer: 1, explanation: "Transparent unknowns make the strategy more credible." }
        ],
        finish: ["Tell the evidence story concisely.", "Present one clear next decision.", "Name risks and unknowns.", "This completes the Entrepreneurship track."]
      }
    ]
  },
  "Graphic Design": {
    level: "Beginner", time: "3 weeks",
    description: "Build purposeful visual communication through composition, color, typography, layout, and brand consistency.",
    intro: "Learn to make visual choices that improve meaning, hierarchy, accessibility, and audience response.",
    outcome: "Create a small brand or campaign kit with consistent, export-ready assets.",
    lessons: [
      {
        title: "Visual Fundamentals",
        focus: "Use balance, contrast, proximity, repetition, alignment, and one clear focal point.",
        why: "The eye needs a predictable path; visual hierarchy decides what is understood first.",
        simpleExplanation: "Arrange fewer elements, emphasize one action or idea, group related parts, and leave useful empty space.",
        visual: "Focal point -> group -> alignment -> repetition -> contrast",
        examples: [
          "An event poster is reduced from 12 headlines to title, date, place, and action.",
          "A bold 48px title and 16px body create hierarchy faster than five similar sizes.",
          "Three related labels are aligned in one column; their proximity shows they belong together."
        ],
        practice: "Open Figma or Canva. Create one poster at 1080x1080. Make three variants while changing only hierarchy, alignment, and whitespace. Keep the copy identical.",
        steps: ["Write the one-line message.", "Choose one focal point.", "Set a three-level type scale.", "Align elements to a grid.", "Compare three compositions and keep the clearest."],
        exercises: ["Remove two nonessential elements.", "Align a cluster to an invisible grid.", "Change contrast so the primary action is first."],
        checks: [
          { q: "Which layout is clearest?", options: ["Every element is the largest", "One focal point leads to a clear supporting message", "No alignment or grouping", "Random spacing"], answer: 1, explanation: "Hierarchy gives the eye an ordered path." },
          { q: "Proximity communicates:", options: ["Nothing", "Which items belong together", "A random border", "Only file format"], answer: 1, explanation: "Related items placed together are perceived as a group." },
          { q: "Whitespace should:", options: ["Create readability and hierarchy", "Be filled with decoration", "Hide important content", "Increase clutter"], answer: 0, explanation: "Useful empty space reduces visual competition." }
        ],
        finish: ["One focal point is enough to begin.", "Align, group, and repeat for structure.", "Contrast signals priority.", "Next: build a purposeful palette."]
      },
      {
        title: "Color and Accessibility",
        focus: "Choose palettes by purpose, emotion, contrast, and color-vision accessibility.",
        why: "Color can guide attention, but it must never be the only way meaning is communicated.",
        simpleExplanation: "Purpose -> palette -> contrast -> meaning -> verification.",
        visual: "Primary: 1\nSecondary: 1\nNeutral: 2\nAccent: 1\nState: text + icon + color",
        examples: [
          "Warm orange and black create urgency for a limited campus event.",
          "Blue and neutral gray communicate trust and operational calm.",
          "A success state uses green plus a check icon and \"Saved\" text."
        ],
        practice: "Create a 5-color palette in Figma or Canva. Check text contrast with an accessible contrast tool. Export a small card and test it in grayscale.",
        steps: ["Choose one primary and one neutral role.", "Add at most two accents.", "Check normal and large text contrast.", "Add text or icons to states.", "Preview in grayscale."],
        exercises: ["Build warm and cool versions of one poster.", "Fix a low-contrast label.", "Replace a color-only status with text plus icon."],
        checks: [
          { q: "A red border is the only sign of an error. This:", options: ["Is fully accessible", "Fails for users who cannot distinguish the color", "Uses enough contrast", "Is a complete label"], answer: 1, explanation: "States need text or icons in addition to color." },
          { q: "Which palette is simplest?", options: ["20 random colors", "One primary, one neutral, and one purposeful accent", "No neutral", "Every state as a different hue"], answer: 1, explanation: "A small system is easier to balance and maintain." },
          { q: "Contrast mainly helps:", options: ["Text and interface readability", "More file names", "Animation only", "Hidden content"], answer: 0, explanation: "Contrast determines whether visual elements can be distinguished." }
        ],
        finish: ["Use color for role and emphasis.", "Never rely on color alone.", "Check contrast and grayscale.", "Next: typography creates voice and readability."]
      },
      {
        title: "Typography",
        focus: "Use type scale, font pairing, line height, line length, and spacing for readability.",
        why: "Typography controls how quickly a viewer understands the message and what personality it has.",
        simpleExplanation: "Pair for contrast, use one clear scale, and keep body text comfortable.",
        visual: "Display: 32–48px\nHeading: 20–24px\nBody: 16–18px\nLine height: 1.4–1.6",
        examples: [
          "A bold geometric heading plus a humanist sans body feels modern and readable.",
          "A 90-character line is shortened to 50–70 characters.",
          "An all-caps label has letter spacing, while body text stays sentence case."
        ],
        practice: "Open Figma or Canva. Create a mobile article card. Use 2 typefaces maximum, 3 type sizes, and one strong hierarchy. Test at 320px and 100% zoom.",
        steps: ["Choose display and body roles.", "Set 3 type sizes.", "Use line height for readability.", "Limit line length.", "Preview on a narrow frame."],
        exercises: ["Fix an unreadably long line.", "Replace all-caps body text with a label-style treatment.", "Pair a new heading font with the existing body font."],
        checks: [
          { q: "Which is generally clearer for body text?", options: ["Decorative script at 12px", "Readable sans or serif at 16–18px", "Random line lengths", "No line height"], answer: 1, explanation: "Comfortable size and spacing support sustained reading." },
          { q: "What should a heading and body pairing provide?", options: ["Two conflicting voices", "Contrast with clear roles", "The same exact weight", "No hierarchy"], answer: 1, explanation: "Contrast without conflict makes hierarchy readable." },
          { q: "At mobile size, text should:", options: ["Require sideways scrolling", "Wrap naturally and remain readable", "Shrink below usability", "Use 10px labels"], answer: 1, explanation: "Responsive text avoids horizontal overflow and maintains legibility." }
        ],
        finish: ["Limit fonts and sizes.", "Protect body line length and spacing.", "Treat labels differently from paragraphs.", "Next: arrange the system in a grid."]
      },
      {
        title: "Layout and Grids",
        focus: "Create flexible layouts using columns, gutters, margins, whitespace, and responsive hierarchy.",
        why: "Grids make alignment consistent and make a design easier to adapt across formats.",
        simpleExplanation: "Grid = invisible structure. Frame = real content boundaries. Breakpoints = deliberate layout changes.",
        visual: "12-column desktop grid\n4-column tablet grid\n4-column mobile grid with 16px gutters",
        examples: [
          "A poster uses a 3-column grid for title, image, and information.",
          "A mobile social card stacks 2 groups that were 6 columns apart.",
          "A 16px margin becomes a consistent outer frame."
        ],
        practice: "Use Figma or Canva. Design a square post and convert it to a 1080x1920 layout. Preserve the focal point and move no element by less than 8px without reason.",
        steps: ["Add a column and gutter system.", "Place each content block.", "Define the focal point.", "Resize to a narrower frame.", "Adjust hierarchy without moving the message."],
        exercises: ["Build a 12-column desktop frame.", "Convert it to a 4-column phone frame.", "Identify one item that should span columns."],
        checks: [
          { q: "A grid's primary purpose is:", options: ["Make art disappear", "Provide consistent structure and alignment", "Randomize the layout", "Remove all whitespace"], answer: 1, explanation: "Grids organize decisions across assets." },
          { q: "When a desktop layout becomes mobile:", options: ["Keep every column", "Reflow the content with hierarchy intact", "Hide the message", "Require horizontal scrolling"], answer: 1, explanation: "Responsive layouts preserve meaning through deliberate stacking." },
          { q: "Gutters should:", options: ["Be inconsistent", "Create predictable separation", "Remove alignment", "Be larger than the content"], answer: 1, explanation: "Consistent gutters establish rhythm." }
        ],
        finish: ["Use a grid before adding polish.", "Protect hierarchy during resizing.", "Keep gutters and margins consistent.", "Next: turn this system into a brand."]
      },
      {
        title: "Brand Consistency",
        focus: "Create a small visual system of logo, colors, type, imagery, and usage rules.",
        why: "Consistency makes a brand recognizable and reduces repeated design decisions.",
        simpleExplanation: "System = reusable roles. A style sheet prevents the same element from looking different everywhere.",
        visual: "Logo -> palette -> type -> image style -> layout -> tone",
        examples: [
          "A campaign uses one logo lockup, two colors, and a consistent image crop.",
          "A mini style sheet defines 16/24/32px spacing and h1/body roles.",
          "A social post set stays consistent even when the words change."
        ],
        practice: "Create a mini brand sheet for a fictional event or community. Include one logo wordmark, 3 colors, 2 fonts, 3 image rules, 2 sample assets, and 3 do/don't examples.",
        steps: ["Name the brand personality.", "Set visual roles.", "Create one primary asset.", "Apply the system to two formats.", "Write short usage rules."],
        exercises: ["Create an inconsistent and consistent asset pair.", "Write 3 do/don't rules.", "Apply the brand to a poster and a phone card."],
        checks: [
          { q: "A brand system should include:", options: ["No written rules", "Reusable visual roles and usage rules", "Only a logo", "Random assets"], answer: 1, explanation: "Rules keep repeated output consistent." },
          { q: "Which is the strongest consistency test?", options: ["Changing every element between assets", "Applying the system to three formats", "Using every available font", "Ignoring the style sheet"], answer: 1, explanation: "Consistency is proven across use cases." },
          { q: "A style sheet should define:", options: ["Pixel-perfect copies only", "Repeatable roles and constraints", "No context", "One random layout"], answer: 1, explanation: "Roles let designers adapt without losing identity." }
        ],
        finish: ["Define visual roles, not just preferences.", "Document what to repeat and what to avoid.", "Test the system across multiple formats.", "Next: deliver a complete capstone kit."]
      },
      {
        title: "Capstone Brand Kit",
        focus: "Plan and deliver a consistent campaign kit with a rationale and export-ready files.",
        why: "A complete kit proves that you can solve communication needs, not only create a single polished image.",
        simpleExplanation: "Brief -> concept -> system -> applications -> review -> export.",
        visual: "Brand brief\nMini identity\nPoster\nSocial post\nOne-page rationale",
        examples: [
          "Campus science fair: poster, social tile, and QR invitation.",
          "Local charity drive: story card, flyer, and 5-line message.",
          "Portfolio project: brand rationale with before-and-after revision."
        ],
        practice: "Use Figma or Canva to create a brand brief and 3 assets for one fictional real-world event. Include a 60-second rationale for layout, color, type, and accessibility.",
        steps: ["Write audience and goal.", "Choose one concept.", "Build the visual system.", "Create 3 consistent assets.", "Check contrast, crop, and export."],
        exercises: ["Reduce the concept to one sentence.", "Create a final mockup at phone and print/social sizes.", "Write the rationale behind one important visual choice."],
        checks: [
          { q: "What proves a capstone is complete?", options: ["Only one image", "A consistent set, exports, and rationale", "Every tool is used", "No review"], answer: 1, explanation: "Delivery and reasoning demonstrate applied skill." },
          { q: "Which review is most important?", options: ["Check readability and purpose at real size", "Inspect only the source file", "Ignore contrast", "Crop all text"], answer: 0, explanation: "Real-size usability reveals important problems." },
          { q: "The visual rationale should explain:", options: ["Every accidental choice", "How decisions support audience and goal", "No information", "Only software commands"], answer: 1, explanation: "Rationale connects execution to intent." }
        ],
        finish: ["Deliver a consistent campaign set.", "Include export-ready files and a brief rationale.", "Review real-size readability and accessibility.", "This completes the Graphic Design track."]
      }
    ]
  },
  "HTML & CSS": {
    level: "Beginner", time: "4 weeks",
    description: "Build semantic, accessible, responsive web pages with modern HTML and CSS.",
    intro: "Learn the structure and styling of the web, then combine them into a complete responsive portfolio.",
    outcome: "Ship a responsive portfolio page that is accessible and usable at mobile and desktop widths.",
    lessons: [
      {
        title: "Semantic HTML Foundations",
        focus: "Choose meaningful structure with landmarks, headings, links, lists, images, and labels.",
        why: "Semantic HTML gives content structure to browsers, search engines, keyboard navigation, and assistive technology.",
        simpleExplanation: "Use the element that describes the content meaning, not the element that happens to look similar.",
        visual: "header -> nav -> main -> section/article -> aside -> footer",
        examples: [
          "<main><h1>Portfolio</h1><section><h2>Projects</h2>...</section></main>",
          "<img src=\"portrait.webp\" alt=\"Ali demonstrating a small robotics project\">",
          "<nav aria-label=\"Primary\"><a href=\"/work\">Work</a><a href=\"/contact\">Contact</a></nav>"
        ],
        practice: "Open CodePen or create index.html. Build a page with header, nav, main, 2 sections, an article, and footer. Use one h1, logical h2/h3 headings, a real list, and a labeled link.",
        steps: ["Create a complete HTML document.", "Add landmarks in reading order.", "Use headings to form an outline.", "Add one meaningful image alt.", "Test keyboard tab order."],
        exercises: ["Replace a div-only navigation with nav and a real list.", "Add useful alt text to 3 images.", "Run the page outline in browser accessibility tools."],
        checks: [
          { q: "Which element is best for a page's primary content?", options: ["div", "main", "span", "b"], answer: 1, explanation: "main identifies the primary page content." },
          { q: "What should image alt text describe?", options: ["Only the file name", "The meaningful purpose of the image", "Every pixel", "Nothing"], answer: 1, explanation: "Useful alt text communicates purpose or important visual information." },
          { q: "Which heading structure is strongest?", options: ["Four h1 elements", "One h1 followed by ordered h2/h3 headings", "Only divs", "Skip heading levels"], answer: 1, explanation: "A logical hierarchy helps readers and assistive tools." }
        ],
        finish: ["Choose elements by meaning.", "Preserve a logical heading outline.", "Give images useful alternative text.", "Next: style the structure with CSS."]
      },
      {
        title: "CSS Foundations",
        focus: "Use selectors, cascade, inheritance, variables, units, and maintainable rules.",
        why: "CSS controls appearance, but predictable cascade and variables prevent layouts from becoming contradictory.",
        simpleExplanation: "Selectors choose elements, declarations change them, and the cascade resolves competing rules.",
        visual: ".card { --accent: #176b56; padding: 1rem; }\n@media (max-width: 400px) { .card { padding: .75rem; } }",
        examples: [
          ".button.primary { background: var(--accent); color: white; }",
          "CSS variables reduce repeated values: --space-1: .25rem; --space-2: .5rem.",
          "A later rule has lower specificity than #submit: class .primary can be overridden by #submit."
        ],
        practice: "Open CodePen or styles.css. Create a card component, use 3 CSS variables for color/spacing/radius, and style default/hover/focus states. Inspect the cascade in DevTools.",
        steps: ["Link or create the stylesheet.", "Add variables to :root.", "Style a card with a class.", "Add hover and focus-visible states.", "Trace one override in DevTools."],
        exercises: ["Change one variable and observe repeated elements.", "Add a focus state with 3px outline.", "Explain a cascade conflict using specificity."],
        checks: [
          { q: "Which is the CSS selector in '.card h2'?", options: [".card h2", "h2", "Both .card and h2", "card"], answer: 0, explanation: "The complete selector targets h2 elements inside .card." },
          { q: "A CSS custom property is declared with:", options: ["--accent", "$accent", "@accent", "#accent"], answer: 0, explanation: "Custom properties begin with two hyphens." },
          { q: "A focus-visible style should:", options: ["Remain clearly visible", "Match nothing else", "Disappear on keyboard use", "Only use animation"], answer: 0, explanation: "Keyboard users need a visible focus indication." }
        ],
        finish: ["Use variables for repeated design values.", "Understand cascade and specificity.", "Always retain a visible focus state.", "Next: control size and spacing."]
      },
      {
        title: "Box Model and Spacing",
        focus: "Understand content, padding, border, margin, box-sizing, and a consistent spacing scale.",
        why: "Most layout drift comes from incorrect box sizing or inconsistent spacing choices.",
        simpleExplanation: "Margin creates outside separation, border is a boundary, padding is inside separation, and content is the center.",
        visual: "margin -> border -> padding -> content\nbox-sizing: border-box makes declared width include padding and border.",
        examples: [
          ".card { width: 320px; padding: 24px; box-sizing: border-box; }",
          "A button with margin-right: 8px and 12px padding stays aligned within a group.",
          "Negative margin can visually overlap, so use it only intentionally."
        ],
        practice: "Create 3 cards in CodePen. Set box-sizing globally, use 4/8/16/24px spacing, and inspect width/height in browser DevTools.",
        steps: ["Add border-box globally.", "Create a spacing scale.", "Build a card at a fixed max-width.", "Inspect computed margin/padding/border.", "Remove accidental overlapping spacing."],
        exercises: ["Set a 320px card with 24px padding and confirm its total width.", "Space 3 buttons consistently.", "Find and remove one collapsed or conflicting margin."],
        checks: [
          { q: "With border-box, declared width includes:", options: ["Content only", "Content, padding, and border", "Margin only", "Only text"], answer: 1, explanation: "Border-box makes overall sizing more predictable." },
          { q: "Padding is:", options: ["Outside the border", "Inside the border", "A text font", "A layout breakpoint"], answer: 1, explanation: "Padding separates content from the element border." },
          { q: "Which is a consistent spacing approach?", options: ["Random 7/13/29px values", "A reusable 4/8/16/24px scale", "No spacing", "Margin on every element"], answer: 1, explanation: "A scale creates rhythm and reduces drift." }
        ],
        finish: ["Use border-box.", "Separate margin, border, padding, and content.", "Apply a consistent spacing scale.", "Next: arrange content with Flexbox and Grid."]
      },
      {
        title: "Flexbox and Grid",
        focus: "Choose one-dimensional Flexbox or two-dimensional Grid for each layout job.",
        why: "Layout tools work best when matched to the structure: rows/columns versus two-dimensional regions.",
        simpleExplanation: "Flexbox aligns items on a main axis. Grid arranges rows and columns.",
        visual: ".row { display:flex; align-items:center; justify-content:space-between; }\n.grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:1rem; }",
        examples: [
          "Navigation uses Flexbox for brand, links, and action.",
          "A 3-card section uses CSS Grid for equal tracks.",
          "A card footer uses Flexbox to place two actions."
        ],
        practice: "Build a 3-card section first with Flexbox and then Grid. Compare source and behavior, then rebuild the navigation with Flexbox and test at 320px.",
        steps: ["Sketch the layout.", "Choose Flexbox or Grid.", "Set container properties.", "Add gaps and min-width:0.", "Resize and remove overflow."],
        exercises: ["Center a card with Flexbox.", "Build 3 equal tracks with Grid.", "Add a one-column mobile breakpoint."],
        checks: [
          { q: "Which layout is primarily one-dimensional?", options: ["CSS Grid", "Flexbox", "A table with many dimensions", "A canvas"], answer: 1, explanation: "Flexbox controls a row or column main axis." },
          { q: "Grid is best for:", options: ["Two-dimensional page regions", "Only a single button", "Text letter spacing", "Image alt text"], answer: 0, explanation: "Grid manages rows and columns together." },
          { q: "Which prevents a grid child from forcing overflow?", options: ["min-width:0", "Removing all breakpoints", "Fixed 500px width", "Duplicate links"], answer: 0, explanation: "min-width:0 allows grid items to shrink instead of overflow." }
        ],
        finish: ["Match Flexbox to 1D, Grid to 2D.", "Use gap and min-width:0.", "Inspect at several widths.", "Next: make the layout accessible and responsive."]
      },
      {
        title: "Responsive and Accessible Design",
        focus: "Use fluid units, breakpoints, contrast, keyboard focus, forms, and mobile viewport behavior.",
        why: "The best layout works across devices and remains usable when motion, zoom, or input methods differ.",
        simpleExplanation: "Start readable and compact, then add breakpoints only when content needs a change.",
        visual: "@media (max-width: 400px) { .nav { gap:.25rem; } }\n.card { width:min(100%,32rem); }\n:focus-visible { outline:3px solid #ffd76a; }",
        examples: [
          "A 390px page uses 38px icon buttons and 6px gaps.",
          "A form input keeps a visible label and 48px minimum height.",
          "A 200% zoom view reflows instead of requiring horizontal scrolling."
        ],
        practice: "Open DevTools responsive mode. Test a card and navbar at 320, 360, 390, and 768px. Fix overflow, contrast, and keyboard focus. Capture screenshots.",
        steps: ["Set the viewport meta tag.", "Use fluid width and max-width.", "Choose needed breakpoints.", "Check contrast and focus.", "Test text zoom and narrow widths."],
        exercises: ["Find and fix one horizontal overflow.", "Raise a low-contrast label.", "Verify the tab order through every control."],
        checks: [
          { q: "A 320px layout has one 360px fixed card. This should:", options: ["Overflow on purpose", "Use 100% and max-width", "Hide the title", "Disable zoom"], answer: 1, explanation: "Fluid width plus max-width adapts safely." },
          { q: "A form input should have:", options: ["Only placeholder text", "A visible label and sufficient target size", "No focus style", "Random width"], answer: 1, explanation: "Labels explain purpose and support assistive technology." },
          { q: "Responsive design should preserve:", options: ["Meaning, readability, and actions", "One exact desktop pixel grid", "Hidden controls", "No keyboard support"], answer: 0, explanation: "The layout changes while the task remains usable." }
        ],
        finish: ["Prefer fluid sizing and explicit breakpoints.", "Preserve labels, contrast, and focus.", "Test real narrow widths.", "Next: ship the complete portfolio."]
      },
      {
        title: "Capstone Portfolio",
        focus: "Plan, build, test, and publish a complete responsive portfolio with semantic HTML and CSS.",
        why: "A complete project proves you can combine structure, style, responsiveness, and accessibility into a shareable result.",
        simpleExplanation: "Content -> wireframe -> semantic page -> CSS system -> responsive test -> publish.",
        visual: "Header\nHero\nProject grid\nAbout\nContact\nFooter",
        examples: [
          "A hero includes name, role, 2-sentence value, and clear action.",
          "Three projects use one reusable card class and real links.",
          "The final page is captured at 320px and desktop widths."
        ],
        practice: "Create a portfolio in CodePen or VS Code. Build the wireframe, add semantic HTML, build a CSS variable system, test at 320/768/1280px, run an accessibility check, and publish with Netlify or GitHub Pages.",
        steps: ["Write a one-page content outline.", "Build semantic landmarks.", "Create reusable CSS components.", "Test responsive and keyboard behavior.", "Publish and verify the live URL."],
        exercises: ["Build the full page without framework shortcuts.", "Fix one real accessibility issue.", "Ship and screenshot the live page."],
        checks: [
          { q: "Before coding, a portfolio should:", options: ["Have a content and layout plan", "Only choose a font", "Copy random code", "Hide every project"], answer: 0, explanation: "Planning keeps content and layout aligned." },
          { q: "Which test is essential?", options: ["One desktop screenshot only", "Keyboard, narrow width, and contrast tests", "A long animation", "No validation"], answer: 1, explanation: "The live portfolio must work across common real conditions." },
          { q: "The final project should:", options: ["Be inaccessible", "Have reusable components and a live URL", "Use inline everything", "Avoid semantic HTML"], answer: 1, explanation: "A maintainable, usable delivery is the capstone outcome." }
        ],
        finish: ["Ship semantic, reusable HTML/CSS.", "Test mobile and keyboard behavior.", "Publish a real, shareable URL.", "This completes HTML & CSS."]
      }
    ]
  },
  "JavaScript": {
    level: "Intermediate", time: "6 weeks",
    description: "Build interactive, maintainable web applications with state, events, DOM work, APIs, and persistence.",
    intro: "Move from language foundations to robust browser interactions and a complete deployed dashboard.",
    outcome: "Create a deployed interactive app with filtering, storage, and error handling.",
    lessons: [
      {
        title: "Values, Types, and Operators",
        focus: "Use variables, primitive values, strict comparisons, and predictable decisions.",
        why: "Correct data and comparisons prevent the wrong UI state or hidden behavior.",
        simpleExplanation: "Type describes the value, variable names store it, and operators compare or transform it.",
        visual: "const name='Mina'; let score=72; const passed=score>=70;",
        examples: [
          "const title='Study plan'; const count=3; const ready=true;",
          "score === 100 is strict equality; 100 === '100' is false.",
          "function label(score) { return score >= 70 ? 'Passed' : 'Review'; }"
        ],
        practice: "Open CodePen or browser console. Create variables for name, score, and submitted. Write a strict comparison and a ternary label. Log actual and expected values.",
        steps: ["Declare values with const/let.", "Choose a primitive type.", "Write one comparison.", "Use if/else or ternary.", "Log result and verify."],
        exercises: ["Create 5 typed values.", "Fix a string/number mismatch.", "Write a pass/review function."],
        checks: [
          { q: "Which keyword is appropriate for a value that will change?", options: ["const", "let", "same", "fixed"], answer: 1, explanation: "let allows reassignment." },
          { q: "What does 100 === '100' return?", options: ["true", "false", "100", "An error"], answer: 1, explanation: "Strict equality requires the same type and value." },
          { q: "A ternary has:", options: ["Condition, true value, false value", "No condition", "Only strings", "Only arrays"], answer: 0, explanation: "A ternary is a compact if/else expression." }
        ],
        finish: ["Choose const or let intentionally.", "Know primitive types.", "Use strict comparisons.", "Next: organize behavior with functions and data."]
      },
      {
        title: "Functions and Data",
        focus: "Build reusable functions and transform arrays and objects predictably.",
        why: "Functions isolate behavior and collections represent real application data.",
        simpleExplanation: "A function receives inputs, returns or performs work, and should keep a clear responsibility.",
        visual: "const double=(n)=>n*2;\nconst names=users.map(u=>u.name);\nconst active=users.filter(u=>u.active);",
        examples: [
          "function add(a,b) { return a+b; }",
          "const total=items.reduce((sum,item)=>sum+item.price,0);",
          "const updated={...user,active:true}; creates a new object without mutating user."
        ],
        practice: "Create a small array of 5 learning items. Write functions for filtering, mapping titles, and calculating progress. Test each function with an empty array.",
        steps: ["Write pure functions where possible.", "Use array methods instead of manual loops.", "Keep objects clear.", "Test normal and empty input.", "Log and compare outputs."],
        exercises: ["Write a map transformation.", "Write a filter function.", "Use spread to update one property."],
        checks: [
          { q: "A pure function:", options: ["Returns based only on inputs", "Always edits global state", "Never returns", "Uses random output"], answer: 0, explanation: "Purity makes behavior easier to test." },
          { q: "Which array method transforms each item?", options: ["map", "filter", "find", "length"], answer: 0, explanation: "map creates a new transformed array." },
          { q: "Spread {...item, completed:true} usually:", options: ["Creates a new object", "Deletes the item", "Mutates only on reload", "Creates an infinite loop"], answer: 0, explanation: "Spread copies existing properties into a new object." }
        ],
        finish: ["Keep functions focused.", "Use map/filter/reduce appropriately.", "Avoid hidden state mutation.", "Next: combine data and control flow."]
      },
      {
        title: "Control Flow and State",
        focus: "Make decisions with conditions and loops and maintain one understandable state model.",
        why: "State is the source of truth for what the interface should show.",
        simpleExplanation: "Change state deliberately, derive UI from state, and handle every edge condition.",
        visual: "let state={tasks:[],filter:'all'};\nfunction setFilter(next){ state={...state,filter:next}; render(); }",
        examples: [
          "if (tasks.length === 0) show an empty state.",
          "switch(status) maps requested, accepted, completed.",
          "for/of loops over a small array with a clear exit."
        ],
        practice: "Build a to-do state object in the browser. Add add, filter, and clear actions. First implement normal cases, then empty and invalid input cases.",
        steps: ["Create one state object.", "Define allowed transitions.", "Implement normal action.", "Handle empty input and list.", "Re-render from state."],
        exercises: ["Implement an all/active/completed filter.", "Prevent duplicate task entries.", "Render an empty state."],
        checks: [
          { q: "The UI should render from:", options: ["Random DOM edits", "One state source", "Several contradictory variables", "Browser refresh only"], answer: 1, explanation: "One state source keeps views consistent." },
          { q: "An invalid action should:", options: ["Be silently accepted", "Be prevented or clearly rejected", "Crash the page", "Change state randomly"], answer: 1, explanation: "Edge handling keeps state valid." },
          { q: "A loop that never exits is:", options: ["Useful", "An infinite-loop risk", "A filter", "A promise"], answer: 1, explanation: "Loops need a clear condition or bounded data." }
        ],
        finish: ["Keep state explicit.", "Derive UI from state.", "Handle empty and invalid states.", "Next: connect state to DOM events."]
      },
      {
        title: "DOM and Events",
        focus: "Select elements, render UI, handle form and click events, and safely prevent default behavior.",
        why: "Interactive interfaces respond to user actions and update a view without direct ad hoc mutations.",
        simpleExplanation: "Listen for an event -> validate/update state -> render -> keep the element's existing behavior.",
        visual: "form.addEventListener('submit',(event)=>{event.preventDefault();state=...;render();});",
        examples: [
          "button.addEventListener('click',()=>...);",
          "event.target.closest('[data-delete]') safely identifies delegated clicks.",
          "textContent is safer than innerHTML for untrusted user text."
        ],
        practice: "Build a to-do form and list. Prevent submit reload, validate text, add/delete items, and update an accessible status message.",
        steps: ["Find stable elements.", "Attach listeners once.", "Prevent only relevant default behavior.", "Update state.", "Render and focus feedback."],
        exercises: ["Delegate delete actions.", "Clear and refocus the input.", "Do not render raw user HTML."],
        checks: [
          { q: "On form submit, preventDefault is used to:", options: ["Stop the browser reload", "Delete the form", "Hide the input", "Skip validation"], answer: 0, explanation: "It preserves SPA behavior and allows JavaScript handling." },
          { q: "Untrusted text should be inserted with:", options: ["textContent", "innerHTML", "document.write", "eval"], answer: 0, explanation: "textContent treats the value as text instead of markup." },
          { q: "Event delegation is useful for:", options: ["Dynamic child elements", "Removing JavaScript", "Blocking events", "Hardcoding content"], answer: 0, explanation: "One parent listener can handle current and future children." }
        ],
        finish: ["Attach listeners intentionally.", "Update state before rendering.", "Prevent unsafe text insertion.", "Next: add APIs and persistence."]
      },
      {
        title: "Async APIs and Storage",
        focus: "Fetch JSON, handle promises, loading/error states, and persist small data safely.",
        why: "Network work is slow and can fail; persistence must be explicit and data must remain valid.",
        simpleExplanation: "Await a response, parse JSON, update state, and catch failures. JSON.stringify/parse is needed for complex localStorage values.",
        visual: "async function load(){ try{state.loading=true; render(); const r=await fetch(url);...} catch(e){state.error=...;} }",
        examples: [
          "const response=await fetch('/api/users'); if(!response.ok) throw new Error('Request failed');",
          "localStorage.setItem('tasks',JSON.stringify(tasks));",
          "JSON.parse(localStorage.getItem('tasks') || '[]')"
        ],
        practice: "Open CodePen or VS Code. Fetch a public JSONPlaceholder list, show loading, render one list, catch an invalid URL, and save a preference to localStorage.",
        steps: ["Start loading state.", "Fetch and check response.", "Parse JSON safely.", "Render and catch errors.", "Persist a valid preference."],
        exercises: ["Render a loading indicator.", "Handle HTTP and network errors.", "Reload a saved setting."],
        checks: [
          { q: "fetch() returns:", options: ["Immediately resolved data", "A promise", "An object with no response", "A stored list"], answer: 1, explanation: "The promise resolves after the network operation." },
          { q: "Before parsing JSON, you should:", options: ["Check response.ok", "Ignore errors", "Set a timer", "Delete the response"], answer: 0, explanation: "HTTP status 404/500 should be handled as failures." },
          { q: "LocalStorage objects require:", options: ["JSON.stringify/parse", "No handling", "A server password", "Direct object storage"], answer: 0, explanation: "LocalStorage stores strings." }
        ],
        finish: ["Represent loading and error states.", "Check HTTP and catch exceptions.", "Use JSON for complex persistence.", "Next: complete a deployed application."]
      },
      {
        title: "Capstone Interactive Application",
        focus: "Plan state, features, accessibility, APIs/storage, tests, and deployment into one application.",
        why: "The final project proves that you can integrate logic and UI into a usable, maintainable deliverable.",
        simpleExplanation: "Plan -> state -> render -> events -> async/data -> test -> deploy.",
        visual: "Data/state -> renderUI -> events -> updateState -> renderUI\nLoading/error/empty states are also state.",
        examples: [
          "A skill catalog with search, category, saved items, and persisted filter.",
          "A quiz with score state, answer feedback, and reset.",
          "A dashboard with one API, loading/error handling, and mobile layout."
        ],
        practice: "Build and deploy a searchable app. Define 3 core features, create a state model, implement add/remove/filter, persist preferences, test empty/error states, and publish on Netlify or GitHub Pages.",
        steps: ["Write feature and data plan.", "Build state and render.", "Add event handlers.", "Add API or storage.", "Test, document, and deploy."],
        exercises: ["Add one filter with URL or localStorage.", "Handle an empty and failed state.", "Deploy and verify with two viewport sizes."],
        checks: [
          { q: "Before coding, the best first step is:", options: ["Plan data and core features", "Write every CSS rule", "Deploy", "Skip testing"], answer: 0, explanation: "A small feature/data plan prevents scope churn." },
          { q: "A polished app must include:", options: ["Only a happy path", "Happy, empty, loading, and error states", "No persistence", "One huge function"], answer: 1, explanation: "Real UI behavior includes failure and absence." },
          { q: "A deploy should be followed by:", options: ["No verification", "A real browser test", "Only source review", "A deleted local copy"], answer: 1, explanation: "Hosting can reveal path and asset issues." }
        ],
        finish: ["Integrate state, events, and data safely.", "Test edge and error states.", "Deploy and verify in the browser.", "This completes JavaScript."]
      }
    ]
  },
  "Kotlin": {
    level: "Beginner", time: "5 weeks",
    description: "Learn Kotlin syntax, types, functions, collections, null safety, and object-oriented foundations.",
    intro: "Use Kotlin Playground or Android Studio to build clear, typed programs and understand safe modern application logic.",
    outcome: "Build and explain a Kotlin console or Android-ready application.",
    lessons: [
      {
        title: "Kotlin Environment and Syntax",
        focus: "Set up Kotlin and use variables, types, expressions, input, and output.",
        why: "Clear syntax and types make programs predictable and easier to reason about.",
        simpleExplanation: "val stores a read-only reference, var stores a mutable reference, and inferred types describe expressions.",
        visual: "val name = \"Mina\"\nvar remaining = 4\nprintln(\"$name has $remaining tasks\")",
        examples: [
          "val course: String = \"Kotlin\"",
          "val progress = 3 * 20",
          "println(\"You completed $progress percent\")"
        ],
        practice: "Open Kotlin Playground or Android Studio. Create variables for name, course, tasks, and score. Print a formatted summary and change var values once.",
        steps: ["Open a Kotlin runner.", "Declare val and var values.", "Use interpolation.", "Run and inspect output.", "Change one variable and compare."],
        exercises: ["Create a typed score variable.", "Print a sentence with two variables.", "Change a var once and rerun."],
        checks: [
          { q: "Which keyword defines a read-only reference?", options: ["var", "val", "mut", "fixed"], answer: 1, explanation: "val references should not be reassigned." },
          { q: "Which syntax interpolates a variable?", options: ["$name", "%name", "{name}", "@name"], answer: 0, explanation: "A dollar sign prefixes Kotlin string interpolation." },
          { q: "Which statement is typed explicitly?", options: ["val name = \"Mina\"", "val name: String = \"Mina\"", "var 2x", "println name"], answer: 1, explanation: "The : String syntax declares the type explicitly." }
        ],
        finish: ["Use val by default.", "Declare var only when reassignment is needed.", "Use interpolation for clear output.", "Next: functions and control flow."]
      },
      {
        title: "Functions and Control Flow",
        focus: "Write functions, conditions, ranges, and loops with readable decisions.",
        why: "Functions isolate reusable behavior and control flow expresses decisions.",
        simpleExplanation: "Define inputs and output, then use if/when for decisions and for/while for bounded repetition.",
        visual: "fun status(score:Int):String = when { score >= 70 -> \"Passed\" else -> \"Review\" }",
        examples: [
          "fun double(value: Int): Int = value * 2",
          "if (score >= 70) println(\"Passed\") else println(\"Review\")",
          "for (task in tasks) println(task)"
        ],
        practice: "Write a Kotlin script with a grade function, a loop over 3 tasks, and an invalid-input check. Run in Kotlin Playground with 2 inputs.",
        steps: ["Declare function parameters and return type.", "Write an if or when decision.", "Loop over a collection.", "Test normal and invalid values.", "Explain actual output."],
        exercises: ["Write a greeting function.", "Write a grade decision.", "Loop and number a task list."],
        checks: [
          { q: "Which loop iterates over a list?", options: ["for (item in items)", "repeat every", "if item", "val item"], answer: 0, explanation: "The for-in form visits each collection item." },
          { q: "when is useful for:", options: ["Multiple clear conditions", "Only text output", "CSS layout", "Deleting a file"], answer: 0, explanation: "when expresses a readable decision between branches." },
          { q: "A function should:", options: ["Have one clear responsibility", "Depend on hidden random state", "Always print", "Never return"], answer: 0, explanation: "Focused functions are easier to test and reuse." }
        ],
        finish: ["Use typed, focused functions.", "Use if/when for decisions.", "Use loops for bounded repetition.", "Next: organize collections."]
      },
      {
        title: "Collections and Data",
        focus: "Use lists, maps, filtering, mapping, aggregation, and safe empty collections.",
        why: "Real applications need to store and transform multiple values.",
        simpleExplanation: "Lists preserve an ordered sequence. Maps associate keys with values.",
        visual: "val tasks=listOf(\"Read\",\"Practice\",\"Review\")\nval remaining=tasks.filter { it != \"Review\" }",
        examples: [
          "val scores = mapOf(\"Mina\" to 82, \"Ali\" to 74)",
          "tasks.map { it.uppercase() }",
          "tasks.firstOrNull() safely handles an empty list"
        ],
        practice: "Create a list of 5 tasks and a map of task scores. Filter completed tasks, map names, and sum scores. Run empty and populated cases.",
        steps: ["Create list and map values.", "Filter with a predicate.", "Transform with map.", "Aggregate a result.", "Handle empty collections."],
        exercises: ["Filter tasks by completion.", "Map task titles to uppercase.", "Sum or find a maximum score."],
        checks: [
          { q: "A list is:", options: ["An ordered collection", "A key-only map", "A single primitive", "A CSS rule"], answer: 0, explanation: "List items have positions and can be iterated." },
          { q: "map is used to:", options: ["Transform each item", "Remove every item", "Create one map key", "Call network code"], answer: 0, explanation: "map returns a collection of transformed values." },
          { q: "firstOrNull is safer for an empty list because:", options: ["It returns null instead of throwing", "It sorts it", "It always adds an item", "It clears memory"], answer: 0, explanation: "It makes the missing result explicit." }
        ],
        finish: ["Use lists for sequences.", "Use maps for key/value data.", "Use filter/map safely.", "Next: handle null values explicitly."]
      },
      {
        title: "Null Safety",
        focus: "Distinguish nullable and non-null types and handle missing values safely.",
        why: "Unexpected null values are a major source of runtime crashes.",
        simpleExplanation: "String means it must not be null; String? means it may be null.",
        visual: "val name:String?=readLine()\nval safeName=name?.trim()?.ifBlank { \"Learner\" } ?: \"Learner\"",
        examples: [
          "name?.length returns null if name is null.",
          "name ?: \"Learner\" provides a default.",
          "checkNotNull(name) explicitly requires a value."
        ],
        practice: "Write a Kotlin script that accepts optional input. Test null and blank values, then use safe-call and Elvis operator to produce a fallback.",
        steps: ["Declare a nullable String.", "Use a safe call.", "Use Elvis for a default.", "Test null and blank input.", "Explain when !! should not be used."],
        exercises: ["Safely get the length of an optional name.", "Provide a fallback for missing task names.", "Avoid !! in normal input paths."],
        checks: [
          { q: "String? means:", options: ["String or null", "Always not null", "An integer", "A list"], answer: 0, explanation: "The question mark makes null allowed." },
          { q: "The Elvis operator uses:", options: ["A default value", "A CSS style", "A loop", "A list"], answer: 0, explanation: "x ?: default uses default when x is null." },
          { q: "Which is generally safest?", options: ["name!!", "name?.trim() ?: \"Learner\"", "No null check", "A forced cast"], answer: 1, explanation: "Safe calls and defaults avoid forced crashes." }
        ],
        finish: ["Model missing values explicitly.", "Prefer safe calls and defaults.", "Avoid !! unless a value is proven.", "Next: organize code with classes."]
      },
      {
        title: "Classes and Objects",
        focus: "Model concepts with classes, data classes, properties, constructors, and encapsulation.",
        why: "Objects group related state and behavior, making larger programs clearer.",
        simpleExplanation: "A class describes a type; an instance holds state and can execute behavior.",
        visual: "data class Task(val title:String, val completed:Boolean=false)\nclass StudyPlan(val tasks:MutableList<Task>)",
        examples: [
          "data class Course(val title:String, val level:String)",
          "class Counter { var value=0; fun increment(){ value++ } }",
          "copy(completed=true) creates a changed Task without mutating the original."
        ],
        practice: "Create Task and StudyPlan data classes. Add addTask, completeTask, and remainingTaskCount methods. Test an empty plan and a populated plan.",
        steps: ["Define immutable data first.", "Create a container class.", "Expose clear methods.", "Test state changes.", "Use copy for state updates."],
        exercises: ["Create a Course data class.", "Add a completion method.", "Count remaining tasks."],
        checks: [
          { q: "A data class is useful for:", options: ["Holding structured values", "Hiding all state", "CSS rendering", "Network only"], answer: 0, explanation: "Data classes provide concise value models." },
          { q: "copy(completed=true) usually:", options: ["Creates a changed copy", "Deletes the class", "Makes null unsafe", "Avoids testing"], answer: 0, explanation: "copy preserves unchanged properties." },
          { q: "Encapsulation means:", options: ["Expose every variable", "Keep state behind clear methods", "Never return values", "Avoid classes"], answer: 1, explanation: "Controlled behavior protects valid state." }
        ],
        finish: ["Model data with data classes.", "Group behavior in focused objects.", "Protect state transitions.", "Next: complete a Kotlin tool."]
      },
      {
        title: "Capstone Kotlin Tool",
        focus: "Combine functions, collections, null safety, classes, tests, and edge cases into a complete tool.",
        why: "A complete console or Android-ready tool proves syntax, state, and type safety work together.",
        simpleExplanation: "Plan state -> implement model -> add operations -> test normal/edge cases -> document.",
        visual: "Task data -> mutable list -> add/complete/filter -> formatted output",
        examples: [
          "A study planner adds tasks and prints remaining work.",
          "A CLI note tool handles missing input with defaults.",
          "An Android-ready model uses immutable task data."
        ],
        practice: "Build a Kotlin task or study planner. Add task, complete task, list remaining, handle empty input, and run two sample plans. Save source and sample output.",
        steps: ["Define Task and Plan types.", "Implement add and complete operations.", "Filter remaining tasks.", "Test empty/null/duplicate cases.", "Document run instructions."],
        exercises: ["Run with an empty plan.", "Run with 5 tasks.", "Fix one null or duplicate edge case."],
        checks: [
          { q: "Before coding, a capstone should have:", options: ["A state and feature plan", "No input cases", "Every possible feature", "One print statement"], answer: 0, explanation: "A small plan keeps scope and state clear." },
          { q: "Which is a good edge case?", options: ["Empty task list", "Only successful output", "Never testing", "Duplicate random values"], answer: 0, explanation: "Empty state is common and should behave safely." },
          { q: "The final tool should include:", options: ["Source and repeatable sample runs", "Only screenshots", "Forced nulls", "No documentation"], answer: 0, explanation: "Evidence makes the project runnable and understandable." }
        ],
        finish: ["Combine types, functions, collections, and null safety.", "Test normal and edge cases.", "Save runnable source and evidence.", "This completes Kotlin."]
      }
    ]
  },
  "Social Media Video Clipping": {
    level: "Beginner", time: "4 weeks",
    description: "Turn long-form videos into engaging, branded short clips for TikTok, Reels, Shorts, and LinkedIn.",
    intro: "Learn to identify moments, edit for retention, add captions and brand, adapt formats, and publish responsibly.",
    outcome: "Create and review a three-platform clip package from licensed or owned source footage.",
    lessons: [
      {
        title: "Security Foundations",
        focus: "Understand assets, threats, vulnerabilities, controls, and the confidentiality-integrity-availability model.",
        why: "Security decisions need a clear asset and threat model rather than a collection of unrelated tools.",
        simpleExplanation: "Protect the right asset from the most credible harm with a control that is practical and measurable.",
        visual: "Asset -> Threat -> Vulnerability -> Likelihood -> Impact -> Control",
        examples: ["A student portal stores grades and passwords. Loss of availability blocks access; loss of integrity changes marks.", "MFA reduces account takeover risk by requiring a second proof.", "A backup protects availability but does not stop the original account compromise."],
        practice: "Create an asset table in Google Sheets for a fictional student portal. List 3 assets, 3 threats, and 3 controls. Use only fictional or synthetic data.",
        steps: ["Name the system boundary.", "Identify sensitive assets.", "List likely threats.", "Map each threat to a control.", "Rank top risks."],
        exercises: ["Create a CIA triad example.", "Rank 5 risks with likelihood and impact.", "Select one control for the top risk."],
        checks: [
          { q: "A backup mainly strengthens:", options: ["Integrity only", "Availability", "Physical branding", "A username"], answer: 1, explanation: "Backups help restore service and data after loss." },
          { q: "A strong threat model starts with:", options: ["A firewall rule", "The assets and trust boundaries", "A random password", "A screenshot"], answer: 1, explanation: "Protection targets must be identified before controls." },
          { q: "MFA primarily reduces:", options: ["Account takeover risk", "Monitor size", "Network speed", "CSS bugs"], answer: 0, explanation: "MFA adds another proof of identity." }
        ],
        finish: ["Map assets, threats, vulnerabilities, and controls.", "Use CIA to frame impact.", "Prioritize risk before tooling.", "Next: model threats and trust boundaries."]
      },
      {
        title: "Threat Modeling",
        focus: "Map trust boundaries, attack paths, and mitigations with a repeatable framework.",
        why: "A simple architecture map reveals where data crosses trust boundaries and where controls must exist.",
        simpleExplanation: "Draw the system, mark trust boundaries, list attacker actions, and write a control for each meaningful path.",
        visual: "Browser -> API -> Database\nTrust boundaries: browser/device, network, server, admin tools",
        examples: ["A login form crosses from public internet to application server.", "A malicious CSV is untrusted data until validated.", "An admin API is separated from normal user routes."],
        practice: "Draw a 5-component fictional app in Figma or Draw.io. Mark trust boundaries, add 5 threat examples, and assign one mitigation to each.",
        steps: ["Draw components and data flows.", "Mark trust boundaries.", "Apply STRIDE or a simple threat list.", "Rank threats.", "Write mitigations."],
        exercises: ["Model a password reset flow.", "Identify a spoofing or tampering risk.", "Add a logging control."],
        checks: [
          { q: "Which data is initially untrusted?", options: ["Browser form input", "A signed server secret", "A system administrator's key", "A hardware backup"], answer: 0, explanation: "Client input can be forged or malformed." },
          { q: "A trust boundary is:", options: ["A place where privilege or control changes", "A text color", "A database row", "A password"], answer: 0, explanation: "Boundaries mark transitions between different trust levels." },
          { q: "Mitigation should:", options: ["Block or reduce a specific threat", "Delete all logs", "Disable security", "Exist only as an idea"], answer: 0, explanation: "Mitigations connect a specific risk to a measurable control." }
        ],
        finish: ["Diagram components and trust.", "List attacker actions.", "Pair risks with mitigations.", "Next: identity and access controls."]
      },
      {
        title: "Identity and Access",
        focus: "Apply authentication, MFA, authorization, least privilege, session safety, and account recovery.",
        why: "Identity is the front door: strong authentication and limited authorization reduce account and data damage.",
        simpleExplanation: "Authenticate the identity, authorize the action, restrict the scope, and record the event.",
        visual: "Login -> MFA -> session token -> role check -> allowed action",
        examples: ["A teacher can update grades but a student cannot.", "An owner can invite users; a member cannot.", "A recovery link expires after one use."],
        practice: "Design a role matrix for owner, member, and guest. Add MFA and session rules. Test 6 permitted and denied actions.",
        steps: ["Define roles.", "Define resources and actions.", "Require MFA for sensitive actions.", "Set session and recovery limits.", "Test denied access."],
        exercises: ["Create an access-control matrix.", "Test one vertical and one horizontal authorization bypass.", "Write a recovery policy."],
        checks: [
          { q: "Least privilege means:", options: ["Give only required permissions", "Give administrators to everyone", "Remove all logins", "Share passwords"], answer: 0, explanation: "Permissions should match role and task." },
          { q: "Horizontal authorization testing checks:", options: ["Whether one user can access another user's data", "Only page colors", "Only DNS", "Database speed"], answer: 0, explanation: "Object-level access must remain user-scoped." },
          { q: "A password reset link should:", options: ["Expire and become single-use", "Work forever", "Reveal the old password", "Be shared publicly"], answer: 0, explanation: "Short-lived, one-time recovery links reduce replay risk." }
        ],
        finish: ["Separate authentication and authorization.", "Apply least privilege.", "Secure sessions and recovery.", "Next: network and application defenses."]
      },
      {
        title: "Network and Application Security",
        focus: "Understand secure transport, network segmentation, input validation, output encoding, and common web attacks.",
        why: "Defensive layers protect systems when one layer or dependency fails.",
        simpleExplanation: "Encrypt in transit, validate and encode data, restrict access, patch dependencies, and log misuse.",
        visual: "HTTPS -> WAF/reverse proxy -> application -> database\nEvery input is untrusted; every secret is restricted.",
        examples: ["SQL parameters prevent one input from changing a query.", "Output encoding prevents stored text from becoming active HTML.", "HTTPS protects transport, not application authorization."],
        practice: "In a local OWASP practice lab, identify one input-validation or authorization issue. Do not target a public site. Record the safe evidence and proposed fix.",
        steps: ["Inspect only the approved lab.", "Confirm the input and output path.", "Write a minimal reproduction.", "Map the root cause.", "Document a fix and retest."],
        exercises: ["Explain SQL injection risk.", "Fix one XSS-safe output example.", "Enable a restrictive security header."],
        checks: [
          { q: "Which is safer for a database query?", options: ["A parameterized query", "Concatenating untrusted SQL", "A URL comment", "Disabling the database"], answer: 0, explanation: "Parameters keep data separate from query structure." },
          { q: "HTTPS alone does not prevent:", options: ["Broken authorization", "All network risks", "Every injection", "Transport encryption"], answer: 0, explanation: "Application access controls still matter." },
          { q: "Output encoding prevents:", options: ["Active HTML or script interpretation", "All network traffic", "Every password", "Database backups"], answer: 0, explanation: "Encoding keeps untrusted text as text." }
        ],
        finish: ["Use parameterized queries and encoding.", "Segment and restrict network access.", "Patch dependencies.", "Next: test safely."]
      },
      {
        title: "Safe Security Testing",
        focus: "Plan authorized testing, collect evidence, avoid harm, and report findings without exploiting beyond scope.",
        why: "Testing must be explicit, minimal, and repeatable or it creates legal and operational risk.",
        simpleExplanation: "Authorization -> scope -> method -> minimal evidence -> cleanup -> report.",
        visual: "Rules of engagement\nTarget, technique, time window, stop condition, owner, and cleanup",
        examples: ["Use TryHackMe or OWASP Juice Shop instead of a public target.", "Record a screenshot and exact request path, not sensitive data.", "Stop immediately after proving the control fails."],
        practice: "Write a rules-of-engagement document for a local lab. Perform one approved passive or low-risk test and submit a finding with evidence, impact, fix, and retest.",
        steps: ["Obtain written authorization.", "Define target and stop conditions.", "Run the minimal test.", "Capture redacted evidence.", "Clean up and retest."],
        exercises: ["Create a test plan.", "Redact a finding screenshot.", "Write a safe reproduction."],
        checks: [
          { q: "Security testing is appropriate only after:", options: ["Authorization and scope are clear", "Guessing a public target", "Opening every exploit", "Deleting logs"], answer: 0, explanation: "Authorization defines legal and safe boundaries." },
          { q: "A finding report should include:", options: ["Risk, evidence, fix, and retest", "Only a password", "A public exploit chain", "Sensitive personal data"], answer: 0, explanation: "Actionable reporting supports remediation." },
          { q: "A stop condition is:", options: ["A rule that ends testing before harm", "A website button", "A password", "A graph"], answer: 0, explanation: "Stop conditions protect systems and people." }
        ],
        finish: ["Test only authorized systems.", "Minimize evidence and impact.", "Report fixes and retest.", "Next: incident response."]
      },
      {
        title: "Incident Response and Resilience",
        focus: "Prepare, detect, contain, eradicate, recover, and learn from a security incident.",
        why: "A calm repeatable response limits damage and preserves evidence.",
        simpleExplanation: "Detect -> classify -> contain -> investigate -> recover -> communicate -> improve.",
        visual: "Timeline: 09:00 alert, 09:10 scope, 09:20 contain, 10:00 preserve evidence, 12:00 recovery",
        examples: ["A suspicious login is contained by revoking sessions.", "Logs preserve timestamps and user actions.", "Recovery verifies clean credentials and backups."],
        practice: "Create a fictional account-takeover tabletop exercise. Assign roles, make a 30-minute timeline, contain the account, preserve evidence, notify stakeholders, and run recovery.",
        steps: ["Define incident severity.", "Assign roles.", "Contain affected access.", "Preserve logs and evidence.", "Recover and perform a post-incident review."],
        exercises: ["Write a containment step.", "Create a 10-event timeline.", "Draft a stakeholder update."],
        checks: [
          { q: "Containment should happen:", options: ["Before cleanup, when safe", "After deleting evidence", "Only after public disclosure", "Never"], answer: 0, explanation: "Containment limits damage while preserving information." },
          { q: "Evidence should include:", options: ["Timestamps, scope, and actions", "Only guesses", "Public usernames", "No logs"], answer: 0, explanation: "Good evidence supports investigation and learning." },
          { q: "A post-incident review should:", options: ["Update controls and process", "Assign blame only", "Delete the report", "Ignore recurrence"], answer: 0, explanation: "Review converts incidents into resilience improvements." }
        ],
        finish: ["Use a repeatable incident process.", "Preserve evidence and contain safely.", "Recover and improve controls.", "Complete the capstone assessment."]
      },
      {
        title: "Cybersecurity Assessment Capstone",
        focus: "Combine asset mapping, threat modeling, control testing, findings, remediation, and a responsible report.",
        why: "A documented assessment demonstrates technical judgment and the ability to communicate risk safely.",
        simpleExplanation: "Scope -> asset map -> threats -> controls -> findings -> fixes -> validation.",
        visual: "Scope\nThreat model\nTest evidence\nRisk rank\nRemediation\nOwner and retest",
        examples: ["Assess a fictional student portal.", "Classify 5 findings by severity.", "Deliver a non-exploitative remediation checklist."],
        practice: "Create a security assessment for a fictional app. Include scope, assets, trust boundaries, 5 threats, 3 control checks, 2 findings, remediation owners, and retest criteria.",
        steps: ["Write scope and authorization.", "Map assets and trust boundaries.", "Test only defined controls.", "Rank findings.", "Write fixes and validation tests."],
        exercises: ["Create a threat model.", "Draft a finding report.", "Plan one remediation and retest."],
        checks: [
          { q: "A good capstone report starts with:", options: ["Scope and authorization", "An exploit screenshot", "Public usernames", "A random list"], answer: 0, explanation: "Scope proves the assessment was responsible." },
          { q: "A finding should include:", options: ["Risk, evidence, fix, and retest", "Only a severity label", "No system context", "Sensitive data"], answer: 0, explanation: "Actionable evidence helps owners remediate." },
          { q: "The final recommendation should:", options: ["Name an owner and validation method", "Stay vague", "Disable all controls", "Hide unknowns"], answer: 0, explanation: "A fix needs ownership and verification." }
        ],
        finish: ["Deliver scope, risk, evidence, and fixes.", "Retest the strongest weak control.", "Document residual risk.", "This completes Cybersecurity."]
      }
    ]
  },
  "Mobile App Development": {
    level: "Intermediate", time: "6 weeks",
    description: "Prototype and build accessible mobile experiences with clear flows, state, responsive UI, and real-device testing.",
    intro: "Connect user needs to screen architecture, interaction, testing, and a runnable app concept.",
    outcome: "Present a clickable, tested mobile app prototype and a documented implementation plan.",
    lessons: [
      {
        title: "Mobile Product and User Flows",
        focus: "Define a task, user state, success path, recovery path, and edge cases.",
        why: "A mobile product is useful only when the core task works under real phone constraints.",
        simpleExplanation: "Start with one user goal, map the shortest reliable flow, and include empty, loading, error, and offline states.",
        visual: "Opening -> task input -> processing -> success\n                            -> recovery",
        examples: ["A learner finds a course in 3 taps.", "A lost network connection preserves a draft.", "An empty search state suggests a useful action."],
        practice: "Open Figma or Penpot. Choose one student task and draw the happy path plus 3 recovery states. Accept if each step has one clear action.",
        steps: ["Write the core task.", "Define entry and success.", "Map 3 edge cases.", "Remove unnecessary steps.", "Mark touch targets."],
        exercises: ["Create a first-use flow.", "Add an offline state.", "Reduce a 7-screen flow to 4."],
        checks: [
          { q: "A mobile flow should optimize:", options: ["One clear task", "Every possible feature", "Desktop width", "Hidden actions"], answer: 0, explanation: "Task focus improves mobile success." },
          { q: "Recovery states should:", options: ["Give a clear next action", "Disappear", "Ask for another app", "Repeat the error"], answer: 0, explanation: "Users need a route after failure." },
          { q: "Edge-case planning happens:", options: ["Before implementation", "After a release only", "Never", "Randomly"], answer: 0, explanation: "Early edge planning prevents major redesign." }
        ],
        finish: ["Define one core task.", "Map happy and recovery paths.", "Keep steps minimal.", "Next: structure the screens."]
      },
      {
        title: "Screen Architecture",
        focus: "Design navigation, hierarchy, touch targets, platform conventions, and responsive phone layouts.",
        why: "A consistent structure helps users predict where actions and content live.",
        simpleExplanation: "Use clear page roles, one primary action, compact text, and familiar navigation.",
        visual: "Top context\nPrimary content\nSingle primary action\nSecondary navigation",
        examples: ["A 44px button remains easy to tap.", "A bottom tab bar exposes 3–5 destinations.", "A card stack uses consistent spacing."],
        practice: "Create 4 phone frames in Figma/Penpot. Include home, list, detail, and success. Keep one primary action visible on each screen.",
        steps: ["Choose navigation pattern.", "Set a 4/8/16 spacing scale.", "Use 44–48px targets.", "Create one visual hierarchy.", "Test at 320px."],
        exercises: ["Add a bottom navigation.", "Fix a text-heavy card.", "Resize one screen to a narrow phone."],
        checks: [
          { q: "A primary action should:", options: ["Be visually distinct and one per screen", "Use the smallest button", "Always appear twice", "Depend on color only"], answer: 0, explanation: "One clear action reduces choice conflict." },
          { q: "A typical touch target should:", options: ["Be at least 44px", "Be 8px", "Be unreachable", "Depend on a hover"], answer: 0, explanation: "Accessible targets support fingers and motion." },
          { q: "Screen hierarchy should:", options: ["Follow context, content, action", "Randomize order", "Hide important text", "Use tiny labels"], answer: 0, explanation: "The same mental sequence improves predictability." }
        ],
        finish: ["Use familiar navigation.", "Protect touch target size.", "Keep one primary action.", "Next: model data and state."]
      },
      {
        title: "Data and State",
        focus: "Represent screen state, persistence, loading, errors, optimistic updates, and synchronization.",
        why: "State determines what the phone displays and what it should do after a network or storage failure.",
        simpleExplanation: "Model data plus status: idle, loading, success, empty, offline, and error.",
        visual: "state={data, status, error, draft}\nstatus=loading|success|empty|offline|error",
        examples: ["A draft is saved locally.", "A loading skeleton does not shift the whole layout.", "An offline update queues for retry."],
        practice: "Design a state diagram and sample JSON for a saved task app. Include loading, empty, success, and offline transitions.",
        steps: ["List screen states.", "Define state fields.", "Define transition triggers.", "Plan persistence.", "Design recovery."],
        exercises: ["Draw a loading-to-error transition.", "Add an offline draft state.", "Define retry behavior."],
        checks: [
          { q: "A loading UI should:", options: ["Represent progress and avoid layout jumps", "Block every control", "Remove content", "Use only a blank page"], answer: 0, explanation: "Good loading preserves context." },
          { q: "A state model should include:", options: ["Status and data together", "Only visual color", "One permanent state", "Random values"], answer: 0, explanation: "Status tells the UI what to render." },
          { q: "An offline draft should:", options: ["Be preserved and retryable", "Disappear", "Pretend it sent", "Erase local progress"], answer: 0, explanation: "Preserving drafts prevents lost work." }
        ],
        finish: ["Model data and status.", "Preserve drafts.", "Plan recovery transitions.", "Next: interaction and accessibility."]
      },
      {
        title: "Interaction and Accessibility",
        focus: "Build clear feedback, labels, keyboard/switch support, contrast, focus, gestures, and reduced motion.",
        why: "Mobile users have varied vision, movement, input, and network contexts.",
        simpleExplanation: "Every action needs a label, visible state, reachable target, and a way to undo or recover.",
        visual: "Gesture + label\nTouch + feedback\nKeyboard + focus\nMotion + reduced alternative",
        examples: ["Swipe-to-delete includes an explicit Delete action.", "A toast has text and is not the only status signal.", "Reduced motion removes sliding animations."],
        practice: "Audit 3 prototype screens. Add labels, 44px targets, visible focus, text feedback, and a non-gesture alternative.",
        steps: ["Test labels.", "Check contrast.", "Add visible feedback.", "Provide non-gesture alternatives.", "Test reduced motion."],
        exercises: ["Replace a color-only status.", "Add keyboard focus order.", "Remove a required swipe."],
        checks: [
          { q: "Swipe delete should also offer:", options: ["An explicit accessible action", "Only gesture input", "No confirmation", "A hidden menu"], answer: 0, explanation: "Equivalent action access supports varied input." },
          { q: "A toast should not:", options: ["Be the only error signal", "Use text", "Disappear too fast", "Acknowledge success"], answer: 0, explanation: "Important errors need persistent or accessible feedback." },
          { q: "Reduced motion should:", options: ["Reduce animation while preserving meaning", "Break the interface", "Remove content", "Increase motion"], answer: 0, explanation: "Motion preferences should not remove functionality." }
        ],
        finish: ["Add labels and feedback.", "Keep non-gesture alternatives.", "Respect contrast and motion.", "Next: prototype and test."]
      },
      {
        title: "Prototype and Test",
        focus: "Build a clickable prototype, test real tasks, observe behavior, and prioritize fixes.",
        why: "People reveal confusing labels and unnecessary steps that a designer may miss.",
        simpleExplanation: "Create a task script, observe without coaching, record evidence, and revise the highest-impact issue.",
        visual: "Task -> first try -> observation -> issue -> fix -> retest",
        examples: ["A participant cannot find Saved, despite a clear icon.", "A back action loses a draft.", "One 3-step flow works for 4 of 5 users."],
        practice: "Create a 3-screen prototype. Ask 3 people to complete one task without instructions beyond the goal. Record success, time, and confusion.",
        steps: ["Write a task prompt.", "Prototype one flow.", "Observe 3 users.", "List severity and evidence.", "Fix and retest."],
        exercises: ["Test a 20-second task.", "Record a friction point.", "Reorder one confusing screen."],
        checks: [
          { q: "Usability testing should:", options: ["Observe without coaching", "Tell users every answer", "Test only the designer", "Hide failures"], answer: 0, explanation: "Minimal coaching reveals real usability." },
          { q: "A high-severity issue:", options: ["Blocks or confuses the core task", "Is only cosmetic", "Uses a different icon", "Has no evidence"], answer: 0, explanation: "Severity considers task impact." },
          { q: "After testing, the first fix should:", options: ["Target the highest-impact blocked task", "Change every color", "Add new features", "Ignore evidence"], answer: 0, explanation: "Prioritize evidence that blocks goals." }
        ],
        finish: ["Test real tasks.", "Record evidence.", "Fix high-impact friction.", "Next: finish the mobile concept."]
      },
      {
        title: "Capstone Mobile Concept",
        focus: "Deliver a scoped mobile concept, prototype, evidence, implementation plan, and release risks.",
        why: "A concept becomes credible when it shows user evidence, interaction, and practical delivery constraints.",
        simpleExplanation: "User -> problem -> flow -> prototype -> test -> backlog -> risks.",
        visual: "Problem\nPrototype\nTest evidence\nImplementation backlog\nRelease risks",
        examples: ["A student study buddy app.", "A 5-screen prototype with accessibility states.", "A backlog separates MVP from post-launch features."],
        practice: "Create a clickable 5-screen prototype, a 1-page user problem statement, 3 test findings, a prioritized backlog, and release risks.",
        steps: ["Name user and problem.", "Scope the MVP.", "Complete the prototype.", "Present test evidence.", "Document risks and next release."],
        exercises: ["Remove one untested feature.", "Add a recovery state.", "Present the result in 5 minutes."],
        checks: [
          { q: "A strong MVP scope:", options: ["Solves one core task reliably", "Includes every feature", "Ignores tests", "Uses no evidence"], answer: 0, explanation: "Scope should fit a validated goal." },
          { q: "Release risks should:", options: ["Name impact and mitigation", "Stay hidden", "Use only technical jargon", "Have no owner"], answer: 0, explanation: "Risk plans require ownership." },
          { q: "A final prototype should:", options: ["Include evidence and clear implementation priority", "Only look polished", "Ignore accessibility", "Have no next step"], answer: 0, explanation: "Evidence and backlog make a concept actionable." }
        ],
        finish: ["Present scope and evidence.", "Keep the MVP focused.", "Document risks and backlog.", "This completes Mobile App Development."]
      }
    ]
  },
  "Photography": {
    level: "Beginner", time: "4 weeks",
    description: "Capture stronger photographs through composition, light, camera settings, editing, and visual storytelling.",
    intro: "Use deliberate practice and accessible phone or camera tools to make and explain intentional images.",
    outcome: "Create a coherent five-image photo story with an editing and storytelling rationale.",
    lessons: [
      {
        title: "Seeing and Composition",
        focus: "Arrange frame, balance, leading lines, negative space, and subject clarity.",
        why: "Composition tells the viewer where to look and what the image means.",
        simpleExplanation: "Choose a subject, remove distraction, use a frame or line, and give the subject intentional space.",
        visual: "Subject -> focal line -> background -> negative space",
        examples: ["A subject sits on a third line instead of every frame center.", "Leading steps guide attention toward a doorway.", "Empty space on the subject's gaze side creates direction."],
        practice: "Take 12 frames of one everyday subject. Use centered, thirds, leading-line, and negative-space compositions. Choose 3 and explain one reason for each.",
        steps: ["Choose one subject.", "Clear distraction.", "Try 4 compositions.", "Check the frame edges.", "Select 3 evidence shots."],
        exercises: ["Photograph a leading line.", "Try a 1/3 and centered frame.", "Remove one background distraction."],
        checks: [
          { q: "Negative space should:", options: ["Support the subject or meaning", "Hide every detail", "Be random", "Reduce focus"], answer: 0, explanation: "Empty space can direct attention and emotion." },
          { q: "Leading lines guide:", options: ["The viewer's eye", "Only the camera battery", "File names", "The sensor color"], answer: 0, explanation: "Lines can lead toward or through the focal point." },
          { q: "A strong composition first asks:", options: ["What should the viewer see first?", "How many filters to add?", "Which social app?", "How to blur all"], answer: 0, explanation: "Priority defines composition." }
        ],
        finish: ["Plan the first glance.", "Remove visual conflict.", "Use line and space intentionally.", "Next: shape the image with light."]
      },
      {
        title: "Light and Exposure",
        focus: "Use direction, quality, highlights, shadows, ISO, aperture, and shutter intentionally.",
        why: "Light determines mood, separation, detail, and whether a camera setting is readable.",
        simpleExplanation: "Find the light, expose for the intended tone, and control motion and depth deliberately.",
        visual: "Front light: even\nSide light: texture\nBack light: outline or silhouette",
        examples: ["Window side light reveals facial shape.", "A fast shutter freezes a ball at midair.", "A dark shadow adds mood only if skin or detail remains visible."],
        practice: "Photograph one object in front, side, and back light. Then shoot one moving subject at a slower and faster shutter. Compare and label one successful choice.",
        steps: ["Choose a subject.", "Find three light directions.", "Set exposure.", "Freeze or blur motion.", "Protect important highlights."],
        exercises: ["Take one side-light portrait.", "Freeze one movement.", "Correct a blown highlight."],
        checks: [
          { q: "Side light is useful for:", options: ["Reveal texture and shape", "Removing every shadow", "Adding no detail", "Making blur"], answer: 0, explanation: "Oblique light creates form through shadows." },
          { q: "A faster shutter helps:", options: ["Freeze motion", "Darken by itself", "Remove exposure", "Create blur"], answer: 0, explanation: "Short exposure captures less subject movement." },
          { q: "An overexposed highlight:", options: ["May lose important detail", "Is always better", "Is invisible", "Improves exposure"], answer: 0, explanation: "Blown highlights cannot recover missing detail." }
        ],
        finish: ["Observe light before shooting.", "Choose motion and exposure deliberately.", "Protect meaningful detail.", "Next: control focus and camera tools."]
      },
      {
        title: "Focus and Camera Control",
        focus: "Control focus, depth of field, stability, focal length, ISO, and motion.",
        why: "Correct focus and stability make the image communicate clearly.",
        simpleExplanation: "Choose what must be sharp, use enough depth, and remove unintended blur.",
        visual: "Wide aperture -> shallow depth\nNarrow aperture -> more depth\nHigh shutter + stable support -> less motion blur",
        examples: ["A portrait focuses on the nearest eye.", "A landscape uses a narrower aperture for foreground and horizon.", "A sharp subject uses a fast shutter or support."],
        practice: "Take 6 frames: 3 portrait depth choices and 3 landscape/stability choices. Record aperture, shutter, or phone-mode settings and explain the sharpest result.",
        steps: ["Choose the focus point.", "Set depth or mode.", "Support or brace the camera.", "Capture 2–3 frames.", "Select one and justify."],
        exercises: ["Focus on a portrait eye.", "Increase depth of field.", "Remove camera shake."],
        checks: [
          { q: "For a portrait, focus usually begins at:", options: ["The closest eye", "The background", "The corner", "A random shadow"], answer: 0, explanation: "The eye is the primary portrait detail." },
          { q: "A narrow aperture often provides:", options: ["More depth of field", "Less depth of field", "No detail", "Only blur"], answer: 0, explanation: "Smaller aperture keeps more plane sharp." },
          { q: "Unwanted motion blur can be reduced by:", options: ["A faster shutter or support", "A dimmer view", "A random crop", "A lower image count"], answer: 0, explanation: "Shorter exposure or stable support limits blur." }
        ],
        finish: ["Choose the exact focus point.", "Control depth intentionally.", "Support the camera for sharpness.", "Next: edit with purpose."]
      },
      {
        title: "Editing with Intention",
        focus: "Crop, exposure, color, skin tone, contrast, consistency, and non-destructive edits.",
        why: "Editing is the controlled completion of a visual decision, not a repair for every mistake.",
        simpleExplanation: "Keep the original, make small global corrections, then apply local adjustments only where they support the story.",
        visual: "Original -> crop -> exposure -> contrast -> color -> local detail -> export",
        examples: ["A crop removes 10% distraction and strengthens the subject.", "White balance becomes neutral before creative grading.", "Three images use similar contrast and color."],
        practice: "Edit 5 frames in Snapseed or Lightroom Mobile. Keep originals. Apply crop, exposure, contrast, and consistent grade. Export 1 JPEG and write why each change helped.",
        steps: ["Keep originals.", "Correct exposure and white balance.", "Crop for purpose.", "Apply consistent color.", "Export a manageable JPEG."],
        exercises: ["Create a before/after pair.", "Fix a white-balance problem.", "Apply one consistent preset to a set."],
        checks: [
          { q: "A non-destructive edit:", options: ["Keeps the original and tracks changes", "Deletes the source", "Edits every pixel randomly", "Saves only one low-quality copy"], answer: 0, explanation: "The original remains available for recovery." },
          { q: "A crop should:", options: ["Strengthen subject and remove distraction", "Always rotate", "Change resolution", "Hide poor focus"], answer: 0, explanation: "Cropping changes frame emphasis." },
          { q: "Consistent color across a story:", options: ["Creates visual coherence", "Makes every subject identical", "Requires no white balance", "Removes detail"], answer: 0, explanation: "Consistent treatment supports a series." }
        ],
        finish: ["Preserve originals.", "Correct exposure before styling.", "Keep a coherent edit across a set.", "Next: turn frames into story."]
      },
      {
        title: "Visual Storytelling",
        focus: "Sequence establishing, detail, action, portrait, and closing images into a clear narrative.",
        why: "A set of related images communicates context and progression better than isolated shots.",
        simpleExplanation: "Choose a theme and 5 roles: context, subject, action, detail, conclusion.",
        visual: "Establish -> introduce -> act -> detail -> close",
        examples: ["A morning market story starts with location, subject, transaction, detail, and final light.", "A study story shows desk setup, action, struggle, detail, and result.", "A misleading crop is replaced with a wider establishing frame."],
        practice: "Plan a 5-photo story. Write each shot role, shoot it, sequence all frames, and ask a peer to narrate the story without captions.",
        steps: ["Define the story question.", "Assign 5 shot roles.", "Shoot variations.", "Sequence in a narrative.", "Ask for a caption-free interpretation."],
        exercises: ["Create an establishing shot.", "Make a close detail.", "Close with a changed situation."],
        checks: [
          { q: "An establishing shot:", options: ["Shows where or context", "Only closes the story", "Has no subject", "Replaces every detail"], answer: 0, explanation: "It orients the viewer." },
          { q: "A photo story should:", options: ["Sequence images with a clear progression", "Use random subjects", "Repeat one frame", "Hide the context"], answer: 0, explanation: "Sequence creates narrative." },
          { q: "A closing image should:", options: ["Show consequence or resolution", "Always be blank", "Remove the subject", "Only show metadata"], answer: 0, explanation: "It completes the visual progression." }
        ],
        finish: ["Assign roles before shooting.", "Sequence for narrative.", "Let a peer test interpretation.", "Next: ship the capstone."]
      },
      {
        title: "Capstone Photo Story",
        focus: "Plan, shoot, edit, sequence, present, and explain a coherent five-image story.",
        why: "A complete story proves technical skill, editorial judgment, and ownership of a clear idea.",
        simpleExplanation: "Theme -> shot plan -> 5 strong frames -> consistent edit -> caption -> review.",
        visual: "1 context\n2 subject\n3 action\n4 detail\n5 close",
        examples: ["A five-image campus club activity story.", "A day-in-the-life portrait series.", "A themed texture story with five coherent crops."],
        practice: "Shoot and edit a 5-image story. Use one topic, record rights/consent, keep a consistent style, sequence the frames, and present a 100-word rationale.",
        steps: ["Write a theme and shot plan.", "Get consent for identifiable people.", "Shoot 10–15 candidates.", "Edit 5 frames consistently.", "Present and explain choices."],
        exercises: ["Create a final sequence.", "Write short captions.", "Ask a peer to identify the story in 30 seconds."],
        checks: [
          { q: "A strong photo story uses:", options: ["A coherent theme and sequence", "Five unrelated random frames", "Only one crop", "No explanation"], answer: 0, explanation: "Theme and sequence create meaning." },
          { q: "Before photographing identifiable people:", options: ["Get appropriate consent", "Assume consent", "Hide the camera", "Post the private context"], answer: 0, explanation: "Consent and privacy matter." },
          { q: "The final rationale should explain:", options: ["Purpose, choices, and editing consistency", "Only camera gear", "No edit decisions", "The raw file count"], answer: 0, explanation: "Rationale turns output into intentional work." }
        ],
        finish: ["Plan and sequence the story.", "Use consistent edits.", "Respect consent and privacy.", "This completes Photography."]
      }
    ]
  },
  "Public Speaking": {
    level: "Beginner", time: "3 weeks",
    description: "Plan and deliver clear, confident presentations with strong structure, delivery, and audience connection.",
    intro: "Learn purpose, story, rehearsal, voice, body language, visuals, and practical feedback.",
    outcome: "Deliver a timed five-minute presentation and revise it from audience feedback.",
    lessons: [
      { title: "Purpose and Audience", focus: "Choosing one message and adapting it to listener needs.", examples: ["Example: a status update becomes a decision request.", "Example: technical detail is adjusted.", "Example: an audience takes one clear action."] },
      { title: "Structure and Story", focus: "Hook, point, evidence, transition, and close.", examples: ["Example: a personal example supports a claim.", "Example: a talk has one central idea.", "Example: a close repeats the action."] },
      { title: "Voice and Body Language", focus: "Pace, pause, emphasis, posture, eye contact, and gestures.", examples: ["Example: a pause replaces filler.", "Example: pace is varied.", "Example: an open posture supports trust."] },
      { title: "Visual Aids", focus: "Slides that support attention instead of repeating text.", examples: ["Example: one idea per slide.", "Example: a chart tells one story.", "Example: text is legible."] },
      { title: "Questions and Practice", focus: "Rehearsal, anxiety management, listening, and handling questions.", examples: ["Example: a hard question is restated.", "Example: an unknown answer is honest.", "Example: a timed rehearsal improves pace."] },
      { title: "Capstone Presentation", focus: "Creating, rehearsing, delivering, and improving a complete talk.", examples: ["Example: a five-minute talk.", "Example: peer feedback.", "Example: a revised recording."] }
    ]
  },
  "Python": {
    level: "Beginner", time: "5 weeks",
    description: "Use Python for clear scripts, logic, files, data, automation, and dependable small tools.",
    intro: "Learn readable syntax and practical problem solving from the first script to a final automation project.",
    outcome: "Automate a small real workflow and explain the script, tests, and edge cases.",
    lessons: [
      { title: "Python Setup and Values", focus: "Environment, variables, types, input, output, and basic operations.", examples: ["Example: a greeting script.", "Example: a number is converted to text.", "Example: a variable name is corrected."] },
      { title: "Conditionals and Loops", focus: "Decisions, iteration, ranges, and predictable control flow.", examples: ["Example: a pass/fail check.", "Example: a list is counted.", "Example: a loop avoids an infinite condition."] },
      { title: "Functions and Collections", focus: "Reusable functions, lists, dictionaries, and transformation.", examples: ["Example: a report function.", "Example: a task dictionary.", "Example: a list is filtered."] },
      { title: "Files and Data", focus: "Reading and writing text or CSV data safely.", examples: ["Example: a CSV summary.", "Example: a file is closed with context management.", "Example: an invalid row is reported."] },
      { title: "Errors and Testing", focus: "Exception handling, validation, tracebacks, and repeatable checks.", examples: ["Example: a missing file.", "Example: bad input.", "Example: a function is tested with edge cases."] },
      { title: "Capstone Automation", focus: "Building, testing, documenting, and running a practical workflow.", examples: ["Example: a file organizer.", "Example: a report generator.", "Example: a checklist reminder."] }
    ]
  },
  "Self Improvement": {
    level: "Beginner", time: "4 weeks",
    description: "Build realistic habits, improve focus and self-regulation, and use reflection to make sustainable progress.",
    intro: "Learn goal design, habit cues, environment, energy, feedback, setback recovery, and consistent review.",
    outcome: "Complete a four-week personal improvement plan with measurable reviews.",
    lessons: [
      { title: "Define a Meaningful Goal", focus: "Values, outcome, behavior, and a clear success measure.", examples: ["Example: vague improvement becomes a repeatable behavior.", "Example: a goal is scoped.", "Example: a baseline is recorded."] },
      { title: "Small Habits and Cues", focus: "Tiny actions, cues, routines, rewards, and repetition.", examples: ["Example: ten-minute study habit.", "Example: existing cue anchors a new routine.", "Example: reward is immediate."] },
      { title: "Environment and Energy", focus: "Reducing friction, protecting rest, attention, and realistic workload.", examples: ["Example: a phone is moved away.", "Example: an important block is scheduled.", "Example: sleep limits are respected."] },
      { title: "Consistency and Tracking", focus: "Streak-free progress, check-ins, and useful measures.", examples: ["Example: a missed day is recovered.", "Example: a tracker identifies patterns.", "Example: quantity is matched to quality."] },
      { title: "Setbacks and Feedback", focus: "Relapse, self-compassion, review, and adjustment.", examples: ["Example: a difficult week becomes data.", "Example: an environment problem is fixed.", "Example: help is requested."] },
      { title: "Capstone Four-Week Plan", focus: "Combining goal, routine, evidence, review, and next adjustment.", examples: ["Example: study consistency.", "Example: sleep routine.", "Example: weekly reflection."] }
    ]
  },
  "UI/UX Design": {
    level: "Intermediate", time: "5 weeks",
    description: "Research users, structure journeys, design clear interfaces, prototype, test, and communicate rationale.",
    intro: "Learn human-centered design from evidence and flows through visual hierarchy, accessibility, and usability testing.",
    outcome: "Present a tested mobile or web redesign with a clear problem-to-solution rationale.",
    lessons: [
      { title: "User Needs and Research", focus: "Questions, observation, pain points, and design assumptions.", examples: ["Example: neutral interview questions.", "Example: behavior differs from stated preference.", "Example: an insight is evidence-linked."] },
      { title: "Journeys and Information Architecture", focus: "Tasks, steps, content structure, and navigation.", examples: ["Example: a signup journey.", "Example: a confusing label is tested.", "Example: an empty state is designed."] },
      { title: "Wireframes and Visual Hierarchy", focus: "Layout, grouping, primary action, and progressive disclosure.", examples: ["Example: a low-fidelity flow.", "Example: whitespace creates hierarchy.", "Example: two important actions compete."] },
      { title: "Interaction and Accessibility", focus: "States, feedback, keyboard use, contrast, labels, and inclusive patterns.", examples: ["Example: a loading state.", "Example: an error stays visible.", "Example: focus is not trapped."] },
      { title: "Prototyping and Usability Testing", focus: "Clickable prototypes, task scripts, observations, and priorities.", examples: ["Example: a first-time test.", "Example: the user finds the wrong action.", "Example: a revision is justified by evidence."] },
      { title: "Capstone UX Case Study", focus: "Problem, research, decisions, prototype, tests, and next steps.", examples: ["Example: a redesign.", "Example: a before-and-after.", "Example: a measured usability improvement."] }
    ]
  },
  "Video Editing": {
    level: "Beginner", time: "4 weeks",
    description: "Plan, cut, refine, caption, export, and publish clear short-form or documentary video stories.",
    intro: "Use free editing tools to build a strong story with purpose, pacing, audio, captions, and responsible assets.",
    outcome: "Export a polished one-minute video story with a repeatable editing rationale.",
    lessons: [
      { title: "Story and Shot Planning", focus: "Objective, audience, shot list, b-roll, rights, and beginning-middle-end.", examples: ["Example: a student story outline.", "Example: five complementary shots.", "Example: unlicensed clips are avoided."] },
      { title: "Selection and Rough Cut", focus: "Reviewing clips, trimming, continuity, and a clear sequence.", examples: ["Example: an opening establishes context.", "Example: a weak take is removed.", "Example: a jump cut is repaired."] },
      { title: "Pacing and J and L Cuts", focus: "Timing, rhythm, dialogue, transitions, and emotional beats.", examples: ["Example: a 20-second sequence.", "Example: a pause supports impact.", "Example: a transition carries meaning."] },
      { title: "Sound and Captions", focus: "Dialogue, music, levels, noise, readable captions, and accessibility.", examples: ["Example: voice is balanced over music.", "Example: captions match speech.", "Example: a sound-only version is tested."] },
      { title: "Color and Export", focus: "Basic correction, consistency, resolution, frame rate, and platform export.", examples: ["Example: phone footage is normalized.", "Example: a vertical export is checked.", "Example: file size is reviewed."] },
      { title: "Capstone Short Video", focus: "Final edit, peer review, revision, title, thumbnail, and export.", examples: ["Example: a one-minute campus story.", "Example: a final cut checklist.", "Example: a readable thumbnail."] }
    ]
  }
};

Object.entries(standardCurriculumBlueprints).forEach(([title, blueprint]) => {
  const skill = skillCatalog.find((entry) => entry.title === title);
  if (!skill) return;
  skill.level = blueprint.level;
  skill.time = blueprint.time;
  skill.description = blueprint.description;
  skill.intro = blueprint.intro;
  skill.outcome = blueprint.outcome;
  skill.roadmap = [
    "Stage 1: Learn the core ideas and mental models.",
    "Stage 2: Explore real tools and worked examples.",
    "Stage 3: Practice a focused task and test the result.",
    "Stage 4: Complete and present a capstone project."
  ];
  skill.objectives = ["Learn the core workflow", "Practise with real tools", "Finish a verified project"];
  skill.lessonDetails = blueprint.lessons.map((lesson, index) => {
    const nextTitle = blueprint.lessons[index + 1]?.title || "";
    const examples = lesson.examples.join("\n\n");
    const practicePrompt = lesson.practice
      || `Open ${standardToolMap[title] || "an appropriate free tool"} and complete "${lesson.title}". First write a clear success check, then work through one guided example before adding a constraint or real input.`;
    return {
      title: lesson.title,
      description: lesson.focus,
      introduction: lesson.introduction
        || `In this lesson you will develop practical competence in ${lesson.title.toLowerCase()} for ${title}. The goal is not only to understand the concept, but to make, test, explain, and improve a real result.`,
      why: lesson.why || lesson.focus,
      simpleExplanation: lesson.simpleExplanation
        || `Learn the core idea, turn it into a smallest useful example, test the result, explain the choice, and improve one specific thing.`,
      analogy: lesson.analogy
        || `Think of ${lesson.title} as a training drill: isolate the skill, repeat it slowly, inspect the evidence, then apply it in a complete situation.`,
      visual: lesson.visual
        || `Learn → Explore → Practice → Check → Finish\nTopic: ${lesson.title}\nCore focus: ${lesson.focus}`,
      explanation: lesson.explanation
        || `${lesson.focus} Start with one concrete result, identify the decisions that shape it, apply the method step by step, and verify the result against a clear criterion.`,
      examples,
      interactive: practicePrompt,
      commonMistakes: lesson.commonMistakes || ["Trying to learn every related topic before practising", "Changing several variables without isolating the result", "Skipping verification and review", "Using the first answer instead of improving it"],
      memoryAid: `${title}: plan the result, make the smallest useful example, check the evidence, improve once.`,
      steps: lesson.steps || [
        `Read the objective and define what success for "${lesson.title}" looks like.`,
        "Open the listed tool and prepare a minimal example.",
        "Complete one worked example without changing unrelated details.",
        "Repeat the task with a new input or constraint.",
        "Check acceptance criteria, save the result, and explain one improvement."
      ],
      exercises: lesson.exercises || [
        `Complete a small guided example for "${lesson.title}".`,
        `Repeat the task with a new input and explain what changed.`,
        `Compare your first result with a revised result and keep the revision with the best evidence.`
      ],
      checks: lesson.checks || [
        { q: `A learner is trying to complete "${lesson.title}" but changes every variable at once. What should they do first?`, options: ["Keep changing everything", "Isolate one variable and verify the result", "Skip the practice", "Copy another learner's final result"], answer: 1, explanation: "Isolating one variable makes cause and effect visible and makes the learning repeatable." },
        { q: `What is the clearest evidence that a learner understands this lesson?`, options: ["They can name a long definition", "They can complete and explain a practical result", "They have watched several videos", "They have hidden their mistakes"], answer: 1, explanation: "A usable result plus a clear explanation demonstrates applied understanding." },
        { q: `When should a learner revise a first attempt?`, options: ["Only after it is perfect", "After a clear check identifies one improvement", "Never", "Before defining success"], answer: 1, explanation: "Revision should be tied to a specific acceptance criterion or feedback point." }
      ],
      quiz: { q: `What is the most effective next step after completing "${lesson.title}"?`, options: ["Check the result and improve one specific thing", "Start a different skill immediately", "Ignore feedback", "Memorize without practising"], answer: 0 },
      miniProject: lesson.miniProject
        || `Create a concrete ${title} mini-project for "${lesson.title}". Use accessible tools, save the result, and document one success check plus one specific improvement.`,
      summary: Array.isArray(lesson.finish)
        ? lesson.finish.join("\n")
        : `You unlocked a practical ${lesson.title} method that is usable in the next stage of ${title}.`,
      revision: lesson.revision
        || `Key idea: ${lesson.focus}. Before continuing, explain the result, show the evidence, and name one next improvement.`,
      nextLesson: nextTitle
    };
  });
  skill.lessons = skill.lessonDetails.map((lesson) => lesson.title);
  skill.modules = skill.lessons;
  skill.curriculum = {
    beginner: skill.lessonDetails.slice(0, 2),
    intermediate: skill.lessonDetails.slice(2, 4),
    advanced: skill.lessonDetails.slice(4)
  };
});

const socialClippingLessonBlueprint = [
  {
    title: "Finding the Clip-Worthy Moment",
    focus: "Identify hooks, emotions, stakes, questions, reveals, and shareable moments in long-form footage.",
    why: "A strong short clip starts with a complete idea, not a random segment.",
    simpleExplanation: "Mark moments that contain a clear tension, promise, or payoff and make sense without the full context.",
    visual: "Hook -> context -> tension -> payoff -> share",
    examples: ["A founder says \"We lost the first 12 clients\" at 18:30; the hook becomes a 12-second stakes reveal.", "A guest asks a surprising question that creates an immediate conflict.", "A 40-minute tutorial has one 25-second step-by-step result."],
    practice: "Open a licensed or owned 20-minute video. Mark five candidate timestamps, define one hook and one payoff for each, and choose one 20–45 second clip.",
    steps: ["Review with timestamps.", "Mark 10 candidate moments.", "Define hook and payoff.", "Remove anything needing hidden context.", "Choose the strongest clip."],
    exercises: ["Create 3 hook alternatives.", "Find one emotional spike.", "Mark a clear clip beginning and end."],
    checks: [
      { q: "A clip-worthy moment should:", options: ["Contain a hook and a payoff", "Start in the middle only", "Use random footage", "Depend on the full 20-minute episode"], answer: 0, explanation: "A short clip needs its own beginning and result." },
      { q: "The first 2 seconds should:", options: ["Create a clear reason to continue", "Show a logo slowly", "Hide the topic", "Repeat the outro"], answer: 0, explanation: "Immediate interest protects retention." },
      { q: "A safe source should:", options: ["Be owned or licensed", "Be downloaded without permission", "Use private faces", "Ignore consent"], answer: 0, explanation: "Clipping must respect rights and privacy." }
    ],
    finish: ["Choose moments with a complete idea.", "Use owned or licensed footage.", "Give every clip a hook and payoff.", "Next: structure the edit."]
  },
  {
    title: "Edit for Retention",
    focus: "Use jump cuts, pacing, pattern breaks, open loops, and intentional context for a strong short-form edit.",
    why: "Retention improves when every cut advances the promise and no beat feels unnecessary.",
    simpleExplanation: "Trim before the idea, tighten each sentence, and use a pattern break only when it adds meaning.",
    visual: "0-2 sec promise\n2-10 sec evidence\n10-20 sec tension\n20-30 sec payoff",
    examples: ["Remove filler and repeated phrases without changing meaning.", "Use a 1-second visual reaction to reset attention.", "End on the result instead of a slow paragraph."],
    practice: "Import your chosen clip into CapCut or DaVinci Resolve. Remove dead air, build a 20–45 second sequence, and preview it with sound off.",
    steps: ["Cut dead air.", "Place the hook at zero.", "Shorten repeated explanations.", "Use 2–4 meaningful visual changes.", "Check the final 3 seconds."],
    exercises: ["Remove 10 seconds of filler.", "Create a visual pattern break.", "End on an observable result."],
    checks: [
      { q: "A jump cut should:", options: ["Remove unnecessary time", "Create random visual change", "Hide missing context", "Add every pause"], answer: 0, explanation: "Purposeful cuts remove friction." },
      { q: "A pattern break should:", options: ["Support the idea", "Appear every second", "Replace the message", "Hide a bad hook"], answer: 0, explanation: "Visual changes work when they clarify or emphasize." },
      { q: "A good ending:", options: ["Pay off the opening promise", "Fade into a random outro", "Repeat the intro", "Leave the result missing"], answer: 0, explanation: "Closure improves satisfaction and completion." }
    ],
    finish: ["Trim with the hook in mind.", "Use cuts for meaning.", "Test the payoff at the end.", "Next: design captions."]
  },
  {
    title: "Captions and On-Screen Text",
    focus: "Create accurate, readable captions and a one-line on-screen hierarchy.",
    why: "Most short-form viewers watch without sound or need readable emphasis.",
    simpleExplanation: "Accurate words first, 2–3 lines maximum, readable contrast, and no duplicate wall of text.",
    visual: "Large line: claim\nSmall line: source or context\nCaption: accurate 1–2 lines",
    examples: ["A claim appears in bold as a 5-word highlight.", "Names are spelled correctly and names of brands are capped.", "Captions break on phrase boundaries instead of a single word."],
    practice: "Generate captions in your editor, correct proper nouns, add one text highlight, and preview at 320px. Test with sound muted.",
    steps: ["Generate a draft transcript.", "Correct names and terms.", "Split captions by phrase.", "Set safe margins.", "Verify muted playback."],
    exercises: ["Fix 5 caption words.", "Make a 5-word highlight.", "Review a 320px preview."],
    checks: [
      { q: "Which caption style is clearest?", options: ["2 short readable lines", "A 8-line transcript", "Unreadable decorative text", "Captions behind a speaker"], answer: 0, explanation: "Short lines protect readability." },
      { q: "An on-screen highlight should:", options: ["Repeat the spoken claim clearly", "Show every word", "Cover the speaker", "Use unreadable contrast"], answer: 0, explanation: "Highlighting should guide attention." },
      { q: "Caption accuracy matters because:", options: ["Misspellings and wrong meaning reduce trust", "It is decorative", "Only audio matters", "It slows exports"], answer: 0, explanation: "Viewers trust correct words." }
    ],
    finish: ["Correct machine captions.", "Keep text within safe areas.", "Verify muted playback.", "Next: brand the clip."]
  },
  {
    title: "Branding and Platform Adaptation",
    focus: "Adapt safe zones, aspect ratio, logo use, color, type, and CTA to each platform.",
    why: "A clip may fail to read when safe areas, text positions, or caption styles differ across platforms.",
    simpleExplanation: "Keep brand elements consistent while adapting framing, length, captions, and safe zones per platform.",
    visual: "9:16 phone\n1:1 or 4:5 feed\nLinkedIn: 1:1 or 16:9",
    examples: ["A 9:16 TikTok/Reels export keeps text away from UI.", "LinkedIn uses a 1:1 or 16:9 crop with a clearer title card.", "A brand logo appears only in the bottom-right if it does not cover content."],
    practice: "Export one clip into 9:16, 1:1, and 16:9 frames. Inspect safe zones, text positions, and speaker crops; choose the least intrusive brand marks.",
    steps: ["Choose platform sizes.", "Reframe the speaker.", "Move text to safe areas.", "Apply consistent brand marks.", "Preview each export."],
    exercises: ["Create 9:16 and 1:1 exports.", "Move one logo to a safe zone.", "Check if captions remain readable."],
    checks: [
      { q: "Platform adaptation should:", options: ["Reframe while preserving the message", "Stretch every crop", "Hide the speaker", "Remove all captions"], answer: 0, explanation: "Adaptation protects meaning and readability." },
      { q: "A logo should:", options: ["Stay out of UI and speaker areas", "Cover the mouth", "Use maximum size", "Change on every cut"], answer: 0, explanation: "Branding should not compete with content." },
      { q: "The safest source for responsive crops is:", options: ["Enough headroom and clean edges", "A tightly cropped original", "A tiny file", "A single fixed frame"], answer: 0, explanation: "Extra headroom enables clean reframing." }
    ],
    finish: ["Adapt framing per platform.", "Keep captions and logos in safe areas.", "Preserve brand consistency.", "Next: rights and publishing."]
  },
  {
    title: "Rights, Privacy, and Publishing",
    focus: "Confirm rights, consent, music licensing, sensitive data, captions, and platform disclosures.",
    why: "A popular clip can still be unusable or harmful if ownership or privacy is not resolved.",
    simpleExplanation: "Use owned/licensed assets, respect consent and local policy, remove sensitive data, and keep a publish record.",
    visual: "Asset source -> rights -> consent -> privacy check -> caption -> publish",
    examples: ["A podcast clip is used only if the distribution license permits clips.", "A person's face is blurred where consent is unclear.", "A financial claim is accompanied by an accurate caption."],
    practice: "Create a rights checklist for one clip. Record source, license, speaker consent, music source, sensitive-data review, and platform permissions.",
    steps: ["Check source rights.", "Confirm music rights.", "Review faces and private data.", "Write an honest caption.", "Save approval evidence."],
    exercises: ["Create a source log.", "Replace an unlicensed track.", "Blur or remove sensitive text."],
    checks: [
      { q: "Before publishing, confirm:", options: ["Rights, consent, and sensitive-data handling", "Only view count", "Only app name", "A friend's impression"], answer: 0, explanation: "Publishing combines legal and privacy review." },
      { q: "An unlicensed music track should:", options: ["Be replaced or removed", "Stay if only 10 seconds", "Be hidden in a screenshot", "Be assumed safe"], answer: 0, explanation: "Copyright and platform policies require licensed audio." },
      { q: "A clip with unknown consent:", options: ["Should not publish identifiable people until resolved", "Is safe if popular", "Needs only a logo", "Needs no review"], answer: 0, explanation: "Consent and privacy must be clear." }
    ],
    finish: ["Keep a rights log.", "Review privacy and consent.", "Publish accurate content.", "Next: measure and improve."]
  },
  {
    title: "Retention Review and Capstone",
    focus: "Measure opening hold, completion, rewatches, saves, negative feedback, and revise clips using evidence.",
    why: "Analytics become useful when they explain the next edit rather than only showing a view count.",
    simpleExplanation: "Check first 3 seconds, 50%/90% completion, replay, saves, and one audience comment, then revise one variable.",
    visual: "Export -> publish -> 24-hour sample -> retention drop -> one edit -> re-test",
    examples: ["A 40% opening drop means the first seconds are unclear.", "A replay spike supports a visual instruction.", "Low saves can indicate weak usefulness rather than bad pacing."],
    practice: "Create a 3-platform clip package from one source video. Publish in a safe test account if available. Review retention after 24 hours and write one revision for each clip.",
    steps: ["Create 3 platform versions.", "Set one success measure.", "Publish or share a test.", "Review retention and feedback.", "Revise and document."],
    exercises: ["Compare two hooks.", "Find the largest retention drop.", "Update one clip and explain the change."],
    checks: [
      { q: "A 50% opening drop suggests:", options: ["The first seconds need a clearer promise", "More logos", "A longer intro", "No hook"], answer: 0, explanation: "Early loss indicates the opening failed to earn attention." },
      { q: "The strongest revision approach:", options: ["Change one variable and compare", "Change every element", "Ignore data", "Copy another account exactly"], answer: 0, explanation: "One variable isolates a learning." },
      { q: "The capstone should include:", options: ["Three clips, rights review, metrics, and revisions", "One random export", "No caption", "No source"], answer: 0, explanation: "The full package demonstrates the workflow." }
    ],
    finish: ["Review one retention signal.", "Change one variable at a time.", "Save a rights and revision log.", "This completes Social Media Video Clipping."]
  }
];

const socialSkill = skillCatalog.find((skill) => skill.title === "Social Media Video Clipping");
if (socialSkill) {
  socialSkill.lessonDetails = socialClippingLessonBlueprint.map((lesson, index) => ({
    ...lesson,
    interactive: lesson.practice,
    exercises: lesson.exercises,
    commonMistakes: ["Starting at the source beginning instead of the strongest idea", "Ignoring rights or consent", "Changing every platform format at once", "Publishing without a retention review"],
    memoryAid: "Hook, context, pace, captions, rights, and review.",
    quiz: lesson.checks[0],
    checks: lesson.checks,
    miniProject: `Create and review the Social Media Video Clipping work for "${lesson.title}". Save or share the result and explain one improvement.`,
    summary: lesson.finish.join("\n"),
    revision: lesson.finish.join(" "),
    nextLesson: socialClippingLessonBlueprint[index + 1]?.title || ""
  }));
  socialSkill.lessons = socialSkill.lessonDetails.map((lesson) => lesson.title);
  socialSkill.modules = socialSkill.lessons;
  socialSkill.curriculum = {
    beginner: socialSkill.lessonDetails.slice(0, 2),
    intermediate: socialSkill.lessonDetails.slice(2, 4),
    advanced: socialSkill.lessonDetails.slice(4)
  };
}

const batchFiveLessonBlueprint = {
  "Public Speaking": [
    {
      title: "Purpose, Audience, and Message",
      focus: "Choose one audience takeaway and adapt structure to purpose.",
      why: "A talk becomes memorable when the listener knows why it matters and what to remember.",
      simpleExplanation: "Audience -> one main message -> two or three proofs -> one next action.",
      visual: "Who is listening? What should they know? What should they do?",
      examples: ["A status talk becomes a decision request.", "A classroom talk reduces five claims to one central argument.", "A speech to peers uses a short personal example."],
      practice: "Write a one-sentence audience takeaway, two supporting reasons, and one requested action. Ask a peer to repeat the takeaway.",
      steps: ["Name the audience.", "Write the one-line takeaway.", "Choose 2 proofs.", "Define the closing action.", "Test listener recall."],
      exercises: ["Rewrite a long topic as one takeaway.", "Adapt the same message for a manager and peer.", "Remove one irrelevant detail."],
      checks: [
        { q: "A strong talk should begin with:", options: ["A clear audience purpose", "Every statistic", "A random story", "The last slide"], answer: 0, explanation: "Purpose directs structure." },
        { q: "A listener should be able to repeat:", options: ["The one central takeaway", "Every sentence", "Every chart", "The speaker's notes"], answer: 0, explanation: "Recall verifies clarity." },
        { q: "If a detail does not support the takeaway:", options: ["Remove or relocate it", "Keep it for length", "Read it twice", "Hide it"], answer: 0, explanation: "Relevant proof protects attention." }
      ],
      finish: ["Define audience and purpose.", "Build around one takeaway.", "End with a clear action.", "Next: structure the talk."]
    },
    {
      title: "Structure and Story",
      focus: "Use hook, point, evidence, transition, and close.",
      why: "A clear sequence makes it easy to follow and remember.",
      simpleExplanation: "Open with meaning, prove it, transition once, and close with the audience takeaway.",
      visual: "Hook -> Point -> Proof -> Implication -> Action",
      examples: ["Hook: a result. Point: why it matters. Proof: one example. Close: one action.", "A personal story should connect to the lesson, not replace it.", "A talk outline is shorter than the final script."],
      practice: "Create a 5-minute talk outline with hook, point, 2 examples, transition, close, and backup question.",
      steps: ["Write the hook.", "State the central point.", "Choose 2 proofs.", "Plan one transition.", "Write the close."],
      exercises: ["Record a 30-second outline.", "Replace an unrelated story.", "Practice the close twice."],
      checks: [
        { q: "A hook should:", options: ["Create relevance or tension quickly", "Introduce every detail", "Hide the topic", "Copy the close"], answer: 0, explanation: "A hook earns attention." },
        { q: "A transition should:", options: ["Explain the relationship to the next idea", "Reset the deck", "Repeat the old point", "Start a new topic randomly"], answer: 0, explanation: "Transitions preserve continuity." },
        { q: "A close should:", options: ["Repeat the takeaway and action", "Add new evidence", "Apologize for length", "End abruptly"], answer: 0, explanation: "Closure reinforces recall." }
      ],
      finish: ["Follow hook-point-proof-transition-action.", "Keep stories relevant.", "Finish clearly.", "Next: use voice and body language."]
    },
    {
      title: "Voice, Pace, and Presence",
      focus: "Control pace, pauses, emphasis, posture, eye contact, and filler words.",
      why: "Delivery makes meaning audible and visible.",
      simpleExplanation: "Speak in clear units, pause at meaning shifts, emphasize one word per phrase, and look at listeners.",
      visual: "Pause -> emphasize -> breathe -> continue",
      examples: ["Pause after a claim instead of filling it.", "Mark 3 words to emphasize in a short script.", "Record twice at different pace."],
      practice: "Record a 60-second talk. Listen once for pace and filler, mark 3 pauses, and rerecord after removing one repeated filler.",
      steps: ["Mark the script.", "Time one paragraph.", "Add pauses.", "Practice standing or sitting tall.", "Rerecord."],
      exercises: ["Remove filler words.", "Practice a 2-second pause.", "Compare fast and measured reads."],
      checks: [
        { q: "A pause is useful for:", options: ["A meaning shift or key point", "Every word", "Hiding poor structure", "Ending a sentence randomly"], answer: 0, explanation: "Purposeful silence adds emphasis." },
        { q: "Posture should:", options: ["Support calm open presence", "Distract with movement", "Hide the speaker", "Replace the message"], answer: 0, explanation: "Posture supports credibility." },
        { q: "Filler words often indicate:", options: ["The speaker needs a planned pause", "The audience wants jargon", "The topic is complete", "A stronger chart"], answer: 0, explanation: "A silent pause is usually clearer." }
      ],
      finish: ["Control pace and pauses.", "Emphasize meaning.", "Reduce filler.", "Next: support the talk visually."]
    },
    {
      title: "Visual Aids",
      focus: "Create slides that support attention instead of repeating text.",
      why: "Visual aids should clarify evidence or emotion, not compete with the speaker.",
      simpleExplanation: "One idea per visual, readable at the back of the room, and a clear source.",
      visual: "One claim -> one visual -> one interpretation",
      examples: ["A chart labels only the trend needed.", "A photograph has a short caption.", "No slide contains the full script."],
      practice: "Create 4 slides for a short talk. Each slide has one idea and no more than 20 visible words. Test readability on a phone-sized preview.",
      steps: ["Outline the 4 ideas.", "Add only useful visual evidence.", "Label trends.", "Check contrast and size.", "Practice without reading slides."],
      exercises: ["Remove 30 words from a slide.", "Turn a table into one trend.", "Add a clear source."],
      checks: [
        { q: "A useful slide:", options: ["Supports one point", "Contains the complete speech", "Uses tiny text", "Has unrelated clips"], answer: 0, explanation: "A slide should reduce cognitive load." },
        { q: "A chart needs:", options: ["A clear takeaway and source", "No labels", "Every raw row", "Random colors"], answer: 0, explanation: "Context and source support interpretation." },
        { q: "A speaker should:", options: ["Explain the visual, not read it", "Turn toward the screen", "Use every word", "Skip the message"], answer: 0, explanation: "Visual and spoken language should complement each other." }
      ],
      finish: ["Use one idea per visual.", "Check size and source.", "Speak to the audience, not slides.", "Next: manage questions."]
    },
    {
      title: "Questions and Rehearsal",
      focus: "Prepare for questions, rehearse timing, and handle uncertainty honestly.",
      why: "Repetition and prediction make the talk reliable under pressure.",
      simpleExplanation: "Rehearse in timed passes, mark likely questions, and use a calm listen-answer-link structure.",
      visual: "Listen -> clarify -> answer -> link to main message",
      examples: ["Unknown answer: state what is known and offer to verify.", "Complex question: restate it in one sentence.", "Hostile question: keep the answer calm and factual."],
      practice: "Rehearse the full talk twice. Ask a peer 5 questions, restate 2, and answer without invented facts.",
      steps: ["Time 3 rehearsal passes.", "Mark difficult transitions.", "Prepare 5 likely questions.", "Restate first.", "Verify unknown facts."],
      exercises: ["Handle a difficult question.", "Say an honest unknown.", "Rehearse the opening and close."],
      checks: [
        { q: "If a fact is unknown:", options: ["Verify and return later", "Invent confidence", "Change the question", "Hide the uncertainty"], answer: 0, explanation: "Honesty preserves trust." },
        { q: "A question should be:", options: ["Restated briefly before answering", "Interrupted", "Ignored", "Answered with the original speech"], answer: 0, explanation: "Restatement confirms meaning." },
        { q: "Rehearsal should include:", options: ["Timing and transitions", "Only memorizing", "No audience", "Every possible sentence"], answer: 0, explanation: "The talk should flow reliably." }
      ],
      finish: ["Rehearse timing.", "Prepare question paths.", "Restate and verify.", "Next: complete the capstone."]
    },
    {
      title: "Capstone Presentation",
      focus: "Create, rehearse, deliver, and revise a timed 5-minute presentation.",
      why: "A complete performance connects purpose, structure, voice, visual aids, and feedback.",
      simpleExplanation: "Plan -> rehearse -> deliver -> gather feedback -> revise.",
      visual: "Purpose\nOutline\nVisuals\nTimed rehearsal\nAudience feedback",
      examples: ["A student presents a class project.", "A speaker receives one clarity and one delivery note.", "The recording improves one opening sentence."],
      practice: "Deliver a timed 5-minute talk. Record it, ask for one clarity and one delivery feedback, and revise the opening and one transition.",
      steps: ["Select one topic.", "Create the outline and 3 visuals.", "Rehearse twice.", "Deliver and record.", "Revise from specific feedback."],
      exercises: ["Time the talk.", "Add one visual.", "Improve one transition."],
      checks: [
        { q: "A strong capstone includes:", options: ["Clear purpose, timed rehearsal, visuals, and feedback", "Only memorization", "No structure", "No practice"], answer: 0, explanation: "The full path demonstrates skill." },
        { q: "Feedback should be:", options: ["Specific and actionable", "A simple like", "Personal criticism", "Ignored"], answer: 0, explanation: "Specific notes guide revision." },
        { q: "Revision should change:", options: ["One clear issue at a time", "The whole topic randomly", "The audience", "Every visual"], answer: 0, explanation: "Focused change reveals improvement." }
      ],
      finish: ["Plan, rehearse, deliver.", "Collect actionable feedback.", "Revise one clear issue.", "This completes Public Speaking."]
    }
  ],
  "Python": [
    {
      title: "Python Setup and First Script",
      focus: "Set up Python, variables, types, input, output, and first scripts.",
      why: "Readable syntax and clear execution make Python a practical automation starting point.",
      simpleExplanation: "A script runs line by line, variables hold values, and print displays output.",
      visual: "name=input(...)\\nprint(f\"Hello {name}\")",
      examples: ["name = 'Mina'", "score = 72", "print(f'Total: {score}')"],
      practice: "Open Google Colab or VS Code. Create a script that asks for a name and goal, prints a summary, and reruns with 2 inputs.",
      steps: ["Open Python.", "Create variables.", "Accept input.", "Format output.", "Run twice."],
      exercises: ["Print 3 values.", "Convert text input to an integer.", "Format a greeting."],
      checks: [
        { q: "Which function prints output?", options: ["print()", "echo()", "show()", "write()"], answer: 0, explanation: "print writes output to the terminal." },
        { q: "Which symbol assigns a value?", options: ["=", "==", "=>", "!="], answer: 0, explanation: "Assignment uses one equals sign." },
        { q: "A variable stores:", options: ["A named value", "Only a line", "No data", "A file name only"], answer: 0, explanation: "Variables make values reusable." }
      ],
      finish: ["Set up and run Python.", "Know variables and input.", "Format output clearly.", "Next: control flow."]
    },
    {
      title: "Conditionals and Loops",
      focus: "Make decisions with if/elif/else and repeat work with for and while.",
      why: "Real scripts respond to different values and repeat predictable work.",
      simpleExplanation: "Check a condition, choose a branch, and repeat only while there is work.",
      visual: "if score >= 70:\\n pass\\nelse:\\n review",
      examples: ["Pass/fail score.", "Loop through a task list.", "Count down only until 0."],
      practice: "Write a grade checker and a task printer. Test pass, fail, empty list, and 5 tasks.",
      steps: ["Write a condition.", "Use elif branches.", "Loop over a list.", "Handle empty input.", "Print actual and expected."],
      exercises: ["Check positive/negative.", "Print 1–10.", "Classify a score."],
      checks: [
        { q: "== checks:", options: ["Equality", "Assignment", "File size", "Import"], answer: 0, explanation: "== compares values." },
        { q: "for is useful for:", options: ["Iterating a known collection", "No repetition", "Random CSS", "One JSON key"], answer: 0, explanation: "for visits collection items." },
        { q: "A while loop needs:", options: ["A clearly changing exit condition", "No condition", "An image", "Only print"], answer: 0, explanation: "The condition must eventually become false." }
      ],
      finish: ["Use conditions for decisions.", "Use for/while with clear exits.", "Test edge values.", "Next: functions."]
    },
    {
      title: "Functions and Collections",
      focus: "Reuse behavior with functions and organize data with lists and dictionaries.",
      why: "Functions prevent duplication and collections represent real lists and entities.",
      simpleExplanation: "A function takes inputs and returns a result; a list holds sequence, dict holds named fields.",
      visual: "def summarize(items): ...\\ntasks=[]\\nstudent={'name':'Mina','score':82}",
      examples: ["def average(values)", "tasks.append('Review')", "student['name']"],
      practice: "Build a function that averages a list and a dictionary-based student summary. Test empty list and 5 values.",
      steps: ["Write a function.", "Choose input and return.", "Add list operations.", "Use dict keys.", "Handle empty data."],
      exercises: ["Write square(n).", "Return a list of completed tasks.", "Summarize a dict."],
      checks: [
        { q: "def creates:", options: ["A function", "A CSS rule", "A loop only", "A class only"], answer: 0, explanation: "def declares a Python function." },
        { q: "A dict uses:", options: ["Key/value pairs", "Only positions", "Only text files", "Only sets"], answer: 0, explanation: "Dict keys map to values." },
        { q: "A function should:", options: ["Have one clear responsibility", "Always print", "Use random global state", "Never return"], answer: 0, explanation: "Focused functions are testable." }
      ],
      finish: ["Reuse code with functions.", "Use lists and dicts appropriately.", "Return clear results.", "Next: files."]
    },
    {
      title: "Files and CSV Data",
      focus: "Read and write text/CSV safely and summarize real tabular data.",
      why: "Automation often starts with a file and ends with a report.",
      simpleExplanation: "Open with with, inspect headers and rows, validate types, and write a clear output.",
      visual: "with open('data.csv') as f:\\n reader=csv.DictReader(f)",
      examples: ["Read a CSV of 20 purchases.", "Write a summary report.", "Skip a row missing a score."],
      practice: "Use Colab or VS Code. Read a small CSV, validate 3 fields, calculate a summary, and write an output CSV.",
      steps: ["Create sample CSV.", "Open with context manager.", "Validate rows.", "Calculate summary.", "Write output."],
      exercises: ["Count rows.", "Calculate an average.", "Write missing-row errors."],
      checks: [
        { q: "csv.DictReader returns:", options: ["Rows as dictionaries", "Only line numbers", "A video", "A CSS file"], answer: 0, explanation: "Headers become dictionary keys." },
        { q: "with open() helps:", options: ["Close files reliably", "Ignore errors", "Create no file", "Delete data"], answer: 0, explanation: "The context closes resources." },
        { q: "Before numeric totals:", options: ["Validate and convert types", "Assume every value", "Delete headers", "Print only"], answer: 0, explanation: "CSV values may arrive as strings." }
      ],
      finish: ["Use context managers.", "Validate CSV fields.", "Write repeatable reports.", "Next: errors and testing."]
    },
    {
      title: "Errors and Testing",
      focus: "Catch exceptions, validate input, write repeatable checks, and read tracebacks.",
      why: "Reliable scripts explain failure and recover safely.",
      simpleExplanation: "Try a risky operation, catch the expected error, test normal and edge cases, and keep debugging evidence.",
      visual: "try:\\n value=int(input())\\nexcept ValueError:\\n print('Enter an integer')",
      examples: ["Missing file.", "Invalid integer.", "Empty list average."],
      practice: "Write a script with try/except and 3 assertions. Test valid input, text input, missing file, and empty list.",
      steps: ["Identify risky operations.", "Catch specific errors.", "Add input validation.", "Write assertions.", "Read the traceback."],
      exercises: ["Handle missing file.", "Reject non-integer.", "Test an empty list."],
      checks: [
        { q: "except ValueError handles:", options: ["Invalid numeric conversion", "Every computer error", "No error", "CSS only"], answer: 0, explanation: "ValueError matches bad value conversion." },
        { q: "A test should:", options: ["Set input and expected output", "Hide failures", "Randomly print", "Delete code"], answer: 0, explanation: "Repeatable tests compare actual to expected." },
        { q: "A traceback helps:", options: ["Locate the failing line and type", "Hide errors", "Format CSS", "Stop validation"], answer: 0, explanation: "It shows call context and exception." }
      ],
      finish: ["Catch expected exceptions.", "Validate input.", "Test edge cases.", "Next: capstone automation."]
    },
    {
      title: "Capstone Python Automation",
      focus: "Build, test, document, and run a practical file or report automation.",
      why: "A complete tool proves syntax, logic, files, error handling, and verification work together.",
      simpleExplanation: "Input -> validate -> process -> write output -> test -> document.",
      visual: "CSV/file -> validation -> transformation -> report -> sample run",
      examples: ["Rename files safely.", "Summarize a CSV.", "Generate a study checklist."],
      practice: "Build a CSV summarizer or file organizer. Add error handling, tests, sample input/output, and usage instructions.",
      steps: ["Choose one workflow.", "Write the input contract.", "Process safely.", "Write output.", "Test and document."],
      exercises: ["Run normal and empty cases.", "Handle one bad row.", "Save sample output."],
      checks: [
        { q: "A capstone should:", options: ["Save repeatable output", "Only print one demo", "Ignore invalid input", "Have no instructions"], answer: 0, explanation: "A tool should produce useful verified output." },
        { q: "Tests should include:", options: ["Normal and edge cases", "Only success", "No expected value", "Only screenshots"], answer: 0, explanation: "Edge cases reveal weak assumptions." },
        { q: "Documentation should explain:", options: ["Input, output, and run command", "Only one quote", "No files", "The author's opinion"], answer: 0, explanation: "Users need a repeatable execution path." }
      ],
      finish: ["Combine validation and automation.", "Test normal and edge paths.", "Save sample output and instructions.", "This completes Python."]
    }
  ],
  "UI/UX Design": [
    {
      title: "User Needs and Research",
      focus: "Observe users, ask neutral questions, find patterns, and separate evidence from assumptions.",
      why: "Design decisions improve when based on observed behavior rather than guesswork.",
      simpleExplanation: "Ask what happened, observe what users do, and summarize only repeated evidence.",
      visual: "Observation -> pain point -> pattern -> design hypothesis",
      examples: ["A signup is abandoned because the form asks for a rare field.", "A user says they want speed but repeatedly chooses a safe option.", "Three interviews reveal a scheduling issue."],
      practice: "Create a 5-question interview guide for one app task. Interview 3 consenting adults and summarize patterns without personal details.",
      steps: ["Choose a task.", "Ask neutral questions.", "Record behaviors.", "Find repeated patterns.", "Write design hypotheses."],
      exercises: ["Remove a leading question.", "Create an evidence statement.", "Translate a quote into a pain point."],
      checks: [
        { q: "A neutral question:", options: ["Does not imply one answer", "Leads to approval", "Uses a product name", "Gives the solution"], answer: 0, explanation: "Neutral wording preserves the user's view." },
        { q: "Observation is strongest when:", options: ["It records what happened", "It repeats opinions", "It is anonymous only", "It changes the task"], answer: 0, explanation: "Behavior evidence is observable." },
        { q: "A design hypothesis should:", options: ["Identify a problem and proposed change", "State a final fact", "Hide evidence", "Name every feature"], answer: 0, explanation: "Hypotheses guide testable design." }
      ],
      finish: ["Observe real behavior.", "Use neutral questions.", "Separate evidence and assumptions.", "Next: structure journeys."]
    },
    {
      title: "Journey and Information Architecture",
      focus: "Map tasks, steps, content structure, navigation, and empty/error paths.",
      why: "Users need a clear path from intention to completion.",
      simpleExplanation: "A journey is one user goal, each screen decision, and each recovery state.",
      visual: "Start -> action -> system state -> result -> recovery",
      examples: ["A password reset includes request, email, validation, success, and expired-link recovery.", "An app menu has 4 primary destinations.", "A search page has empty and no-result states."],
      practice: "Map one core task in Figma or a whiteboard. Include entry, 3 decisions, success, and 2 recovery states.",
      steps: ["Write the core goal.", "List task steps.", "Add states.", "Reduce duplicate screens.", "Label every action."],
      exercises: ["Add an empty state.", "Add an expired-link state.", "Remove one unnecessary screen."],
      checks: [
        { q: "An information architecture test asks:", options: ["Can users find and predict categories?", "Is every icon colorful?", "Can animation hide text?", "Is the page full?"], answer: 0, explanation: "Information structure makes content findable." },
        { q: "A recovery state should:", options: ["Offer a next step", "Repeat the error", "Hide the action", "End the flow"], answer: 0, explanation: "Recovery preserves task progress." },
        { q: "A journey is complete when:", options: ["It includes entry, decision, success, and recovery", "It has only one screen", "It uses no labels", "It skips errors"], answer: 0, explanation: "Real use includes alternatives." }
      ],
      finish: ["Map the full task.", "Include recovery states.", "Keep navigation predictable.", "Next: wireframe and hierarchy."]
    },
    {
      title: "Wireframes and Visual Hierarchy",
      focus: "Create low-fidelity layouts with clear content, hierarchy, one primary action, and 44px targets.",
      why: "Wireframes let teams test structure before visual polish.",
      simpleExplanation: "Structure first, hierarchy second, polish last.",
      visual: "Context -> heading -> content -> primary action -> support",
      examples: ["A signup screen uses one primary action and a clear secondary sign-in link.", "A dashboard puts status before secondary metrics.", "A card uses a title, summary, and action."],
      practice: "Sketch 3 phone wireframes for the core task. Use placeholders, one primary action per screen, and a 44px target minimum.",
      steps: ["Choose content.", "Place hierarchy.", "Add target sizes.", "Label actions.", "Review in grayscale."],
      exercises: ["Turn a cluttered screen into 3 zones.", "Add one primary action.", "Increase weak contrast."],
      checks: [
        { q: "Wireframes should prioritize:", options: ["Structure and flow", "Final photos", "Shadows", "Brand animation"], answer: 0, explanation: "Wireframes test layout before polish." },
        { q: "A strong hierarchy uses:", options: ["Content order and emphasis", "Every element in the same size", "Random placement", "Hidden labels"], answer: 0, explanation: "Hierarchy creates reading order." },
        { q: "A primary action should:", options: ["Be clear and reachable", "Have the smallest target", "Vary randomly", "Depend on hover"], answer: 0, explanation: "Clear primary actions reduce friction." }
      ],
      finish: ["Structure before polish.", "Keep one primary action.", "Protect touch targets.", "Next: interaction and accessibility."]
    },
    {
      title: "Interaction and Accessibility",
      focus: "Define states, feedback, labels, contrast, keyboard focus, motion, and assistive context.",
      why: "A polished interface must work for varied input and accessibility needs.",
      simpleExplanation: "Every action needs a label, visible state, feedback, and an accessible alternative.",
      visual: "Label + state + feedback + error recovery",
      examples: ["A submit button shows loading and success.", "An error remains next to the field.", "A modal manages focus and closes with Escape."],
      practice: "Audit 3 prototype screens. Add labels, focus states, error text, contrast checks, and a no-motion alternative.",
      steps: ["List states.", "Label controls.", "Add feedback.", "Check contrast and focus.", "Test keyboard."],
      exercises: ["Fix an unlabeled icon.", "Add an inline error.", "Remove a motion-only signal."],
      checks: [
        { q: "A control should have:", options: ["A clear accessible name", "Only an icon", "No label", "No feedback"], answer: 0, explanation: "Names describe function to assistive tools." },
        { q: "Focus state should:", options: ["Remain visible", "Match nothing", "Disappear", "Use only hover"], answer: 0, explanation: "Keyboard users need visible focus." },
        { q: "Error feedback should:", options: ["State what failed and what to do", "Only turn red", "Hide the field", "Block every retry"], answer: 0, explanation: "Actionable errors aid recovery." }
      ],
      finish: ["Label controls and states.", "Protect contrast and focus.", "Provide accessible feedback.", "Next: prototype and test."]
    },
    {
      title: "Prototype and Usability Test",
      focus: "Build clickable flows, observe first-time users, and prioritize evidence-based fixes.",
      why: "Usability testing reveals what labels and screens actually communicate.",
      simpleExplanation: "Give a task, observe, ask no leading questions, record friction, revise, and retest.",
      visual: "Task -> first use -> friction -> issue -> fix -> retest",
      examples: ["A participant misses Saved; the icon lacks a label.", "A back button loses draft progress.", "A three-step setup fails for 2 of 5 users."],
      practice: "Create a clickable 4-screen prototype. Ask 3 people to complete one task without coaching. Record success, time, and 1–3 friction points.",
      steps: ["Define the task.", "Prototype one flow.", "Observe 3 users.", "List high-impact issues.", "Fix and retest."],
      exercises: ["Write a neutral test prompt.", "Add a back-state recovery.", "Revise the weakest label."],
      checks: [
        { q: "A usability test prompt should:", options: ["Describe a goal without prescribing controls", "Give exact clicks", "Name the expected answer", "Coach continuously"], answer: 0, explanation: "Neutral tasks reveal real behavior." },
        { q: "A blocked task is:", options: ["High severity", "A cosmetic issue", "A preference", "A visual effect"], answer: 0, explanation: "Task impact determines severity." },
        { q: "A redesign should first:", options: ["Fix the highest-impact evidence", "Change every color", "Add 10 features", "Ignore findings"], answer: 0, explanation: "Evidence guides priority." }
      ],
      finish: ["Test real goals.", "Record friction.", "Fix highest-impact issues.", "Next: present a case study."]
    },
    {
      title: "Capstone UX Case Study",
      focus: "Present problem, research, decisions, prototype, tests, and a prioritized next step.",
      why: "A case study demonstrates not just a polished screen but a reasoned design process.",
      simpleExplanation: "Problem -> evidence -> concept -> prototype -> test -> change -> next.",
      visual: "Before -> insight -> wireframe -> prototype -> test -> revised design",
      examples: ["A signup redesign improves completion.", "A dashboard hierarchy reduces the wrong-click rate.", "A prototype moves to a measured test."],
      practice: "Create a before/after case study with 1 problem, 3 findings, 1 flow, 1 prototype, 3 test observations, and 3 next decisions.",
      steps: ["Define scope.", "Add evidence.", "Show 2 design options.", "Document testing.", "Prioritize next work."],
      exercises: ["Write one research insight.", "Show a before/after wireframe.", "Present the result in 5 minutes."],
      checks: [
        { q: "A case study should explain:", options: ["Problem, evidence, decision, test, and next step", "Only the final screen", "Every tool name", "No limitations"], answer: 0, explanation: "Process makes the solution credible." },
        { q: "A before/after pair should:", options: ["Support a specific insight", "Look different randomly", "Hide the original", "Use no text"], answer: 0, explanation: "Comparison should explain change." },
        { q: "Next steps should:", options: ["Be prioritized from evidence", "Contain every idea", "Ignore tests", "Repeat the brief"], answer: 0, explanation: "Prioritization turns findings into action." }
      ],
      finish: ["Tell the evidence-based story.", "Show the tested change.", "Name next priorities.", "This completes UI/UX Design."]
    }
  ]
};

Object.entries(batchFiveLessonBlueprint).forEach(([title, lessons]) => {
  const skill = skillCatalog.find((entry) => entry.title === title);
  if (!skill) return;
  skill.lessonDetails = lessons.map((lesson, index) => ({
    ...lesson,
    interactive: lesson.practice,
    exercises: lesson.exercises,
    commonMistakes: ["Skipping the evidence", "Changing several variables at once", "Starting with visual polish", "Not testing the core task"],
    memoryAid: `${title}: understand, plan, make, test, improve.`,
    quiz: lesson.checks[0],
    checks: lesson.checks,
    miniProject: `Create and review the ${title} work for "${lesson.title}". Save the result and explain one improvement.`,
    summary: lesson.finish.join("\n"),
    revision: lesson.finish.join(" "),
    nextLesson: lessons[index + 1]?.title || ""
  }));
  skill.lessons = skill.lessonDetails.map((lesson) => lesson.title);
  skill.modules = skill.lessons;
  skill.curriculum = {
    beginner: skill.lessonDetails.slice(0, 2),
    intermediate: skill.lessonDetails.slice(2, 4),
    advanced: skill.lessonDetails.slice(4)
  };
});

const videoEditingLessonBlueprint = [
  {
    title: "Story and Shot Planning",
    focus: "Define audience, message, shot list, rights, and beginning-middle-end.",
    why: "Editing is faster and stronger when the story is planned before the timeline.",
    simpleExplanation: "Choose one promise, collect shots that prove it, and plan an opening, development, and close.",
    visual: "Promise -> opening -> proof -> close",
    examples: ["A campus story: establishing shot, speaker, action, detail, result.", "A product clip: problem, demonstration, benefit, close.", "A rights log tracks every owned or licensed source."],
    practice: "Create a shot list for a 30–60 second story. Include 6 shots, source rights, an opening, and a clear close.",
    steps: ["Write one audience takeaway.", "Build a shot list.", "Confirm rights.", "Choose the strongest opening.", "Plan the close."],
    exercises: ["Write a one-sentence promise.", "List 6 complementary shots.", "Identify one safe source."]
    ,
    checks: [
      { q: "A shot list helps:", options: ["Plan evidence and coverage", "Remove editing", "Hide the story", "Avoid rights"], answer: 0, explanation: "Coverage makes editing possible." },
      { q: "An opening should:", options: ["Promise the viewer a clear idea", "Show every logo", "Repeat the close", "Ignore consent"], answer: 0, explanation: "The opening earns attention." },
      { q: "Rights should be checked:", options: ["Before publishing", "Only after a viral view", "Never", "In the final screenshot"], answer: 0, explanation: "Rights protect people and the project." }
    ],
    finish: ["Plan the message before the timeline.", "Use owned or licensed footage.", "Choose a clear close.", "Next: build the rough cut."]
  },
  {
    title: "Selection and Rough Cut",
    focus: "Choose strong clips, remove dead time, establish continuity, and build a clear sequence.",
    why: "A rough cut proves whether the story works before effects or polish.",
    simpleExplanation: "Select the best moments, place them in order, and remove anything that does not advance the message.",
    visual: "Select -> sequence -> trim -> continuity -> rough cut",
    examples: ["A 3-minute interview becomes a 45-second sequence.", "A repeated explanation is removed.", "A jump cut is repaired with a reaction shot."],
    practice: "Import clips into Clipchamp, CapCut, or DaVinci Resolve. Build a rough cut and remove 20% of dead time.",
    steps: ["Create a sequence.", "Place strongest opening.", "Remove repetition.", "Repair continuity.", "Preview start to finish."],
    exercises: ["Trim 5 clips.", "Remove one repeated phrase.", "Fix one jump cut."],
    checks: [
      { q: "A rough cut should prioritize:", options: ["Story clarity before polish", "Effects first", "Every raw clip", "Random transitions"], answer: 0, explanation: "Content should work before decoration." },
      { q: "Continuity means:", options: ["Shots connect logically", "No cuts are allowed", "Every frame is identical", "The same music only"], answer: 0, explanation: "Continuity preserves spatial and narrative logic." },
      { q: "A rough cut can be improved by:", options: ["Removing dead time", "Adding every clip", "Hiding poor storytelling", "Ignoring feedback"], answer: 0, explanation: "Editing is selection and reduction." }
    ],
    finish: ["Make the story readable first.", "Remove repetition.", "Repair continuity.", "Next: control pacing."]
  },
  {
    title: "Pacing and Transitions",
    focus: "Use rhythm, pauses, J/L cuts, transitions, and emotional beats.",
    why: "Pacing controls attention and makes cuts feel intentional.",
    simpleExplanation: "Cut when a viewer needs the next idea; hold when the image or emotion needs time.",
    visual: "Beat -> cut -> breathe -> next beat",
    examples: ["An L cut lets voice continue over a visual.", "A pause preserves a reaction.", "A transition mirrors a concept rather than just effects."],
    practice: "Create a 20-second sequence. Mark 5 beats, add one J or L cut, and remove two unnecessary transitions.",
    steps: ["Mark beats.", "Choose cut points.", "Try one J/L cut.", "Remove decorative cuts.", "Preview with sound."],
    exercises: ["Hold one reaction for 1 second.", "Remove a generic dissolve.", "Add an L cut."],
    checks: [
      { q: "A cut should:", options: ["Help the viewer understand or feel", "Use the flashiest effect", "Always happen in 1 second", "Hide missing context"], answer: 0, explanation: "Purpose defines pace." },
      { q: "An L cut connects:", options: ["Audio and visual across shots", "Only two logos", "A title to a file", "Two tracks randomly"], answer: 0, explanation: "L cuts let sound lead or follow the edit." },
      { q: "A transition should:", options: ["Support meaning", "Appear everywhere", "Slow every beat", "Replace the story"], answer: 0, explanation: "Transitions are not substitutes for editing." }
    ],
    finish: ["Edit to meaning.", "Use J/L cuts deliberately.", "Reduce decorative transitions.", "Next: sound and captions."]
  },
  {
    title: "Sound and Captions",
    focus: "Balance voice, music, effects, noise, readable captions, and accessibility.",
    why: "Clear sound and text help audiences understand the story with or without audio.",
    simpleExplanation: "Voice first, music under it, captions accurate and readable, effects only when meaningful.",
    visual: "Voice 0dB\nMusic lower\nEffects support\nCaptions readable",
    examples: ["Dialogue remains clear over a licensed track.", "A word is highlighted only when it adds meaning.", "Captions break on phrase boundaries."],
    practice: "Balance a 30-second clip, remove avoidable noise, add corrected captions, and test muted and loudspeakers.",
    steps: ["Clean the voice.", "Set music under speech.", "Add captions.", "Check safe text areas.", "Preview muted."],
    exercises: ["Lower music under voice.", "Correct 5 caption words.", "Remove a distracting effect."],
    checks: [
      { q: "Voice should:", options: ["Remain clearly dominant", "Be always quieter than music", "Have no captions", "Use random noise"], answer: 0, explanation: "Speech is usually the primary information." },
      { q: "Captions should:", options: ["Be accurate and readable", "Display every breath", "Hide behind speakers", "Use tiny text"], answer: 0, explanation: "Clear captions support comprehension." },
      { q: "A muted preview tests:", options: ["Whether the visual story remains clear", "Only file size", "Only music", "Only brand"], answer: 0, explanation: "Many viewers watch with sound off." }
    ],
    finish: ["Prioritize voice.", "Keep captions accurate.", "Test muted and audible.", "Next: color and export."]
  },
  {
    title: "Color and Export",
    focus: "Correct exposure and white balance, maintain consistency, choose format, frame rate, and platform export.",
    why: "Consistent color and correct settings prevent artifacts and platform surprises.",
    simpleExplanation: "Correct first, grade second, export the requested size and frame rate, then verify playback.",
    visual: "Fix exposure -> white balance -> consistent grade -> export -> device test",
    examples: ["A skin tone remains natural while shadows lift.", "All clips use the same contrast scale.", "A 9:16 export keeps the speaker in frame."],
    practice: "Correct and grade 3 clips, choose 9:16 and 1:1 exports, and verify size, codec, frame rate, and playback.",
    steps: ["Correct exposure.", "Match white balance.", "Apply consistent grade.", "Choose export settings.", "Preview both formats."],
    exercises: ["Fix one overexposed clip.", "Match two skin tones.", "Export a 9:16 H.264 file."],
    checks: [
      { q: "Color work should begin with:", options: ["A correction pass", "A random filter", "Only export", "No white balance"], answer: 0, explanation: "Correctness comes before style." },
      { q: "A 9:16 export should:", options: ["Keep speaker and text in safe areas", "Stretch 16:9", "Hide captions", "Ignore the platform"], answer: 0, explanation: "Vertical framing requires deliberate crop." },
      { q: "After export:", options: ["Verify playback and size", "Delete the source", "Ignore artifacts", "Publish without preview"], answer: 0, explanation: "Real playback catches hidden issues." }
    ],
    finish: ["Correct before grade.", "Keep a consistent look.", "Verify export and platform preview.", "Next: publish and review."]
  },
  {
    title: "Capstone Short-Form Package",
    focus: "Deliver a rights-checked, captioned, platform-ready clip set with a retention review.",
    why: "A complete package demonstrates story, edit, sound, format, rights, and revision judgment.",
    simpleExplanation: "One source -> three cuts -> rights log -> exports -> review -> revision.",
    visual: "Hook package\nVertical export\nSquare export\nCaption set\nRights and revision log",
    examples: ["A 30-second clip in 9:16 and 1:1.", "One 24-hour retention review.", "A revised opening based on drop-off."],
    practice: "From one licensed or owned source, publish or prepare 3 platform-ready clips. Include rights, captions, exports, and a one-page retention review.",
    steps: ["Choose the source.", "Build 3 cuts.", "Add captions and branding.", "Export and preview.", "Review and revise."],
    exercises: ["Create 9:16 and 1:1 exports.", "Write a rights log.", "Revise one opening."],
    checks: [
      { q: "The capstone should include:", options: ["Rights, cuts, captions, exports, and review", "Only one random clip", "No source evidence", "No revision"], answer: 0, explanation: "The complete workflow proves applied skill." },
      { q: "A retention revision should:", options: ["Change one clear variable", "Change every cut", "Ignore the signal", "Remove the message"], answer: 0, explanation: "Focused revision isolates improvement." },
      { q: "The final exports should be:", options: ["Verified on real devices or previews", "Never previewed", "The largest file only", "Hidden"], answer: 0, explanation: "Playback verification catches errors." }
    ],
    finish: ["Package cuts, rights, and captions.", "Export for target platforms.", "Review one retention signal.", "This completes Video Editing."]
  }
];

const videoEditingSkill = skillCatalog.find((skill) => skill.title === "Video Editing");
if (videoEditingSkill) {
  videoEditingSkill.lessonDetails = videoEditingLessonBlueprint.map((lesson, index) => ({
    ...lesson,
    interactive: lesson.practice,
    exercises: lesson.exercises,
    commonMistakes: ["Planning no story", "Ignoring rights", "Changing every variable at once", "Skipping playback verification"],
    memoryAid: "Plan, cut, pace, caption, export, review.",
    quiz: lesson.checks[0],
    checks: lesson.checks,
    miniProject: `Complete the Video Editing work for "${lesson.title}". Save or share the result and explain one improvement.`,
    summary: lesson.finish.join("\n"),
    revision: lesson.finish.join(" "),
    nextLesson: videoEditingLessonBlueprint[index + 1]?.title || ""
  }));
  videoEditingSkill.lessons = videoEditingSkill.lessonDetails.map((lesson) => lesson.title);
  videoEditingSkill.modules = videoEditingSkill.lessons;
  videoEditingSkill.curriculum = {
    beginner: videoEditingSkill.lessonDetails.slice(0, 2),
    intermediate: videoEditingSkill.lessonDetails.slice(2, 4),
    advanced: videoEditingSkill.lessonDetails.slice(4)
  };
}

// Turn every course module into a complete in-platform lesson. The data below gives
// each skill its own vocabulary, method, practice, and final deliverable rather
// than sending learners to another platform.
const skillTeachingGuides = {
  "HTML & CSS": { core: "semantic structure, layout, and responsive styling", tools: "VS Code with Live Server, or CodePen in a browser", do: "build one section of a responsive student portfolio", check: "Does every image have useful alternative text and does the layout still work at 360px?", project: "a responsive portfolio landing page", output: "the source files and screenshots at mobile and desktop widths" },
  "Business Strategies": { core: "customer insight, positioning, value, execution, and evidence", tools: "Google Docs or paper plus a spreadsheet for a simple experiment budget", do: "choose a real customer problem and write one testable strategy hypothesis", check: "Can a reader explain the target customer, problem, offer, channel, and measure of success?", project: "a one-page business strategy and validation plan", output: "a short strategy document, experiment plan, and evidence summary" },
  "Self Improvement": { core: "goal setting, habits, reflection, wellbeing, and consistent review", tools: "a notes app or paper journal plus a simple weekly checklist", do: "choose one useful behavior and design a small, repeatable habit with a clear cue and reward", check: "Can you complete the habit consistently without relying on perfect motivation?", project: "a four-week personal improvement plan", output: "a habit tracker, weekly reflection, and next-month adjustment" },
  "JavaScript": { core: "values, functions, events, and the DOM", tools: "VS Code or CodePen plus the browser console", do: "write one small function, connect it to a button, and inspect the result", check: "Can you explain what changes when the user clicks and where the data is stored?", project: "an interactive study tracker", output: "the runnable source and a screenshot showing the interaction" },
  "Python": { core: "variables, control flow, functions, and data collections", tools: "Replit or VS Code with Python; run the script in its terminal", do: "solve a small input-to-output problem before looking at a solution", check: "Can you trace the value of each variable line by line?", project: "a command-line study planner", output: "the Python file, sample run, and short run instructions" },
  "UI/UX Design": { core: "user needs, flows, hierarchy, and usability", tools: "Figma starter plan or the free Penpot browser app", do: "sketch a low-fidelity screen for one real student task", check: "Can a first-time user identify the main action in five seconds?", project: "a tested mobile-app onboarding flow", output: "a shareable prototype link or screenshots with one round of test notes" },
  "Graphic Design": { core: "contrast, hierarchy, alignment, and visual consistency", tools: "Canva free plan or Figma", do: "create three layout variations using the same words and assets", check: "Can a viewer find the headline, key message, and action in that order?", project: "a small campus-event brand kit", output: "an exported PNG plus an editable design file" },
  "Photography": { core: "light, exposure, composition, and visual storytelling", tools: "a phone camera and Snapseed or Lightroom mobile", do: "photograph one subject from three angles and compare the strongest frame", check: "Is the subject clear, the background helpful, and the exposure intentional?", project: "a five-image photo story", output: "the original and edited images with a short note on each choice" },
  "AI Automation": { core: "mapping repetitive work, input-output rules, and human review", tools: "n8n, Make's free plan, or a spreadsheet prototype; use synthetic data only", do: "map a recurring task as a trigger, action, and human review step before building a small safe prototype", check: "What can go wrong and where does a human approve the output?", project: "a safe student-workflow automation plan", output: "a workflow diagram, test cases, and a note naming the human approval step" },
  "AI Prompt Engineering": { core: "clear instructions, context, constraints, and evaluation", tools: "any free AI assistant such as ChatGPT, Gemini, or Claude; use non-sensitive sample text", do: "compare the vague prompt Help me study with a revision that names the topic, learner level, output format, constraints, and a way to verify the answer", check: "Could another person reproduce a useful answer from your prompt?", project: "a tested prompt library for study tasks", output: "three prompts with sample inputs, outputs, and a brief quality check" },
  "Social Media Video Clipping": { core: "hooks, pacing, captions, platform formats, rights, and retention", tools: "CapCut, Adobe Express, Descript, or DaVinci Resolve", do: "select one owned or licensed moment and turn it into a 20–45 second platform-ready clip", check: "Does the opening promise, the edit retain attention, and the caption remain accurate?", project: "a three-platform social clip package", output: "three exports, a rights log, captions, and a retention review" },
  "Public Speaking": { core: "purpose, audience, structure, delivery, and rehearsal", tools: "a phone voice recorder, timer, and notes or Google Slides", do: "record a one-minute talk using a hook, one point, one example, and a close; listen back and mark one improvement", check: "Can a listener state your single main message after hearing it once?", project: "a timed five-minute persuasive talk", output: "a timed recording or live delivery plus one peer feedback note" },
  "Video Editing": { core: "story, selection, pacing, audio, and export", tools: "Clipchamp, CapCut, or DaVinci Resolve; free alternatives are fine", do: "import your own or openly licensed clips and make a 20-second sequence with a clear beginning, middle, and end", check: "Does every cut help the viewer understand or feel something?", project: "a one-minute student story", output: "an exported video and a note describing one edit made after review" },
  "Kotlin": { core: "types, functions, null safety, and object-oriented design", tools: "Kotlin Playground in a browser, or IntelliJ IDEA / Android Studio", do: "write a small function, run it with two inputs, and compare the actual output with your prediction", check: "What type does each expression produce and where can null appear?", project: "a Kotlin console study helper", output: "the runnable Kotlin source and two sample runs" },
  "Mobile App Development": { core: "user flows, screens, state, and accessible interaction", tools: "Figma starter plan or the free Penpot browser app with phone preview", do: "map one student task from opening the app to success, then prototype the screens and recovery path", check: "Can the task be completed with a clear label, feedback, and recovery path?", project: "a clickable student-service app prototype", output: "a clickable prototype and notes from one first-time user test" },
  "Entrepreneurship": { core: "customer problems, value propositions, experiments, and simple economics", tools: "paper or Google Docs/Forms; interview people with consent and collect no sensitive details", do: "ask three potential users open questions about a real problem before describing your idea", check: "What evidence shows the problem is important enough to solve?", project: "a one-page student venture experiment", output: "an anonymized problem summary, testable offer, and measurable success criterion" },
  "Communication Skills": { core: "audience, purpose, structure, listening, and clear action", tools: "Docs or Notes, a phone recorder, and a peer for feedback", do: "rewrite a real low-stakes message so its purpose and requested action appear first, then ask a reader to state the next step", check: "Can the receiver repeat the next step without asking a question?", project: "a professional message and short briefing", output: "the before-and-after message and one piece of feedback" }
};

const coursePracticeActivities = {
  "Business Strategies": [
    "Interview or observe three people with a similar problem; record anonymized patterns, repeated frustrations, and important exceptions.",
    "Write a one-sentence problem statement that names the customer, situation, need, and consequence.",
    "Create three possible value propositions, then choose the clearest one and explain what a customer can do after using it.",
    "Sketch a simple channel and revenue assumption in a spreadsheet, separating confirmed facts from guesses.",
    "Design a low-cost experiment with a specific audience, action, time limit, and measurable success threshold.",
    "Review the evidence, decide whether to continue, change the offer, or stop, and present the reasoning in a one-page strategy."
  ],
  "Self Improvement": [
    "Choose one meaningful outcome and reduce it to a behavior you can repeat for ten minutes or less.",
    "Write the cue, routine, and reward for one habit, then complete it in a low-distraction location.",
    "Remove one friction point from your environment and add one helpful reminder or prepared resource.",
    "Track the habit for seven days using a simple checkmark, plus one short note on what helped or blocked it.",
    "Schedule a weekly review, compare progress with your goal, and record one adjustment instead of judging yourself.",
    "Complete a four-week review: keep what worked, change one weak step, and set a realistic next-month target."
  ],
  "Social Media Video Clipping": [
    "Review a 20-minute licensed or owned video and mark 5 timestamped moments with a hook and payoff.",
    "Trim the strongest moment into a 20–45 second clip and remove dead air or repeated phrases.",
    "Generate captions, correct names and terms, and add one readable on-screen highlight.",
    "Export the clip in 9:16 and 1:1 formats, then inspect safe zones and speaker framing.",
    "Create a rights log covering source, music, consent, privacy, and platform permissions.",
    "Review a sample retention chart or peer feedback and make one specific revision to the opening or ending."
  ],
  "Public Speaking": [
    "Use a phone timer and recorder to deliver a 60-second introduction; listen once and note where your main point appears.",
    "Draft a short talk outline in Notes or Docs with a hook, one claim, one example, and a clear close.",
    "Mark pauses and emphasis in your script, then rehearse once without reading full sentences.",
    "Record the same opening twice at different pace; compare which version is easiest to follow.",
    "Make three simple Canva or Google Slides visuals that support, rather than repeat, your main point.",
    "Deliver a timed five-minute talk to a peer and ask them to repeat your main message and one suggested improvement."
  ],
  "Video Editing": [
    "Collect 6 to 10 short clips you recorded yourself or have permission to use, then sort them into a project folder.",
    "Import the clips into Clipchamp, CapCut, or DaVinci Resolve; trim dead time and place the strongest opening shot first.",
    "Build a 20-second sequence with a beginning, middle, and end; remove any cut that does not help the story.",
    "Add readable captions and balance voice against music; preview on a phone-sized screen with sound off.",
    "Edit a one-minute story about a simple campus routine using a shot list and consistent pacing.",
    "Export the final video, watch it from start to finish, and make one revision based on a specific issue you noticed."
  ],
  Kotlin: [
    "Open Kotlin Playground, run a program that prints a study goal, and change the text before running again.",
    "Create typed variables for a course and remaining tasks, then write a function that formats a progress message.",
    "Use a list of three tasks and a loop to print numbered output; add a condition for completed tasks.",
    "Make a nullable note value, handle the null case safely, and run both null and non-null examples.",
    "Build a console study helper that adds a task and prints the remaining task list.",
    "Run the helper with an empty list and a populated list, fix one edge case, and save both sample outputs."
  ],
  "Mobile App Development": [
    "Write one student problem and one user goal in a Figma or Penpot file before drawing any screens.",
    "Map the screens and arrows needed to complete one task, including a clear success and back path.",
    "Design three phone-sized wireframes with readable labels, one primary action, and a useful empty state.",
    "Connect the screens into a clickable prototype and ask a first-time user to complete the task without coaching.",
    "Use the prototype's phone preview, check touch-target spacing, and revise the most confusing screen.",
    "Share the final prototype with a short task description and record what changed after the usability test."
  ],
  Entrepreneurship: [
    "List three recurring student frustrations and choose one you can investigate without collecting private information.",
    "Ask three potential users open questions about the problem; record anonymized patterns, not names or sensitive details.",
    "Group interview notes into repeated needs and surprises, then write the problem in one evidence-based sentence.",
    "Draft a simple value proposition and estimate one cost and one possible revenue or sustainability assumption.",
    "Create a no-payment concept page in Docs or Canva and ask users what they understand before explaining it.",
    "Write a one-page experiment with a hypothesis, a safe test, a measurable success threshold, and a next decision."
  ],
  "Communication Skills": [
    "Choose a low-stakes message, remove personal details, and rewrite its purpose as the first sentence.",
    "Draft a short request that names the context, action needed, deadline, and a polite way to ask questions.",
    "Role-play a two-minute conversation: listen without interrupting, paraphrase the other person's point, then confirm it.",
    "Record a one-minute status update, listen back, and remove one unclear sentence or repeated phrase.",
    "Give a peer one specific, respectful observation and one actionable suggestion; ask for the same in return.",
    "Deliver a two-minute briefing and ask the listener to repeat the next step to confirm shared understanding."
  ]
};

function enrichLesson(skill, lesson, index, allLessons) {
  const guide = skillTeachingGuides[skill.title] || {
    core: "foundations, deliberate practice, feedback, and reflection",
    tools: "a browser-based editor or free tool for this skill",
    do: "complete one small practice task",
    check: "Can you explain your result clearly?",
    project: `a practical ${skill.title} project`,
    output: "a saved project file or screenshot"
  };
  const title = lesson.title || lesson;
  const nextTitle = allLessons[index + 1]?.title || allLessons[index + 1] || "";
  const lessonPractice = coursePracticeActivities[skill.title]?.[index];
  const genericMiniProject = lesson.miniProject?.startsWith(`Create a small ${skill.title} project that solves a real student problem`);
  const genericInteractive = lesson.interactive?.startsWith("Complete the exercise below")
    || lesson.interactive === "Complete one short task and keep your notes nearby so you can revisit them later.";
  const practicePrompt = lessonPractice
    ? `Open ${guide.tools}. Before you begin, write one success check for "${title}": ${guide.check}`
    : genericInteractive
      ? `Open ${guide.tools}. Make a small example focused on "${title}", predict what will happen, then check your result.`
      : lesson.interactive
        ? `${lesson.interactive} Use ${guide.tools}.`
        : `Open ${guide.tools}. Make a small example focused on "${title}", then check your result.`;
  const miniProject = genericMiniProject
    ? `Use ${guide.tools} to build ${guide.project}, focusing this lesson's work on "${title}". Include one example that tests the lesson's main idea. Check your result: ${guide.check} Save or share: ${guide.output}.`
    : lesson.miniProject
      ? `${lesson.miniProject} Tools: ${guide.tools}. Finish by saving ${guide.output}.`
      : `Use ${guide.tools} to build ${guide.project}, focusing this lesson's work on "${title}". Check your result: ${guide.check} Save or share: ${guide.output}.`;
  const browserCode = skill.id === "html-css" ? `<!doctype html>\n<html><head><style>body{font-family:system-ui;padding:24px}.card{max-width:360px;padding:20px;border-radius:16px;background:#ede9fe;color:#312e81}button{padding:10px 14px;border:0;border-radius:8px;background:#6d28d9;color:#fff}</style></head><body><main class="card"><h1>${title}</h1><p>Change this text, colour, or spacing, then press Run.</p><button>Practise</button></main></body></html>` : skill.id === "javascript" ? `<!doctype html>\n<html><body style="font-family:system-ui;padding:24px"><h1 id="count">0</h1><button id="add">Add one</button><script>let count=0;document.querySelector('#add').addEventListener('click',()=>{count+=1;document.querySelector('#count').textContent=count;});</script></body></html>` : "";
  const syntax = skill.id === "python" ? `# ${title}\nname = "Ada"\nprint(f"Hello, {name}")` : skill.id === "kotlin" ? `// ${title}\nfun greet(name: String): String {\n  return "Hello, $name"\n}\nprintln(greet("Ada"))` : "";
  const generatedExercises = lessonPractice
    ? [
        lessonPractice,
        `Change one condition in your "${title}" example and compare the result.`,
      `Save the "${title}" result as ${guide.output} and check it against: ${guide.check}`
      ]
    : [
        `Use "${title}" to complete a small task in ${guide.tools}.`,
        `Repeat your "${title}" example with one different input or constraint, then compare the result.`,
      `Save the "${title}" result as ${guide.output} and check it against: ${guide.check}`
      ];
  return {
    ...lesson,
    title,
    description: lesson.description || `Learn ${title} through a clear explanation, guided practice, and a quick self-check.`,
    introduction: lesson.introduction || `${title} is one practical part of ${skill.title}. You will learn it by doing a small task, reviewing the result, and improving it once.`,
    why: lesson.why || `This matters because ${guide.core} are the building blocks of useful ${skill.title} work.`,
    simpleExplanation: lesson.simpleExplanation || `First understand the goal. Then make the smallest possible example. Change one thing at a time and observe the effect.`,
    analogy: lesson.analogy || `Treat this as a short training drill: isolate one movement, practise it slowly, then use it in a real situation.`,
    visual: lesson.visual || syntax || `Goal → small example → observe → improve → apply\nTopic: ${title}`,
    code: lesson.code || browserCode,
    explanation: lesson.explanation || `Work in three passes. Pass 1: identify the outcome and the key idea. Pass 2: follow the example and name each choice you make. Pass 3: change one part and explain how the result changes. This method makes learning active instead of passive.`,
    examples: lesson.examples || `Guided example: ${guide.do}. Keep the first version simple. Then create a second version that improves one choice-clarity, structure, contrast, correctness, or pacing.`,
    steps: lesson.steps?.length ? lesson.steps : undefined,
    interactive: `${practicePrompt} Check: ${guide.check} Save: ${guide.output}.`,
    commonMistakes: lesson.commonMistakes?.length ? lesson.commonMistakes : ["Trying to make the first attempt perfect", "Changing several things before checking the result", "Skipping the self-check or feedback step"],
    memoryAid: lesson.memoryAid || "Learn it, do it, check it, improve it.",
    exercises: lessonPractice
      ? generatedExercises
      : lesson.exercises?.length
        ? lesson.exercises
        : generatedExercises,
    quiz: lesson.quiz || { q: `What is the most effective next step after a first attempt at ${title}?`, options: ["Check the result and improve one specific thing", "Start a different topic immediately", "Memorize without practising", "Ignore feedback"], answer: 0 },
    miniProject,
    summary: lesson.summary || `${title} becomes easier when you practise one focused action, inspect the result, and improve deliberately.`,
    revision: lesson.revision || `Key idea: ${guide.core}. Before moving on, complete this check: ${guide.check}`,
    nextLesson: lesson.nextLesson || nextTitle
  };
}

const courseLessonPlans = {
};

Object.entries(courseLessonPlans).forEach(([title, plan]) => {
  const skill = skillCatalog.find((entry) => entry.title === title);
  if (!skill) return;
  const lessons = plan.map((lessonTitle) => ({ title: lessonTitle, description: `A focused ${title} chapter with explanation, example, practice, and a self-check.` }));
  skill.curriculum = { beginner: lessons.slice(0, 4), intermediate: lessons.slice(4, 7), advanced: lessons.slice(7) };
  skill.roadmap = ["Stage 1: Learn the essential language and methods.", "Stage 2: Apply each idea through focused practice.", "Stage 3: Build a complete project, review it, and prepare to share it."];
});

skillCatalog.forEach((skill) => {
  const flatLessons = Object.values(skill.curriculum || {}).flat();
  const lessonSource = flatLessons.length ? flatLessons : (skill.lessonDetails || skill.lessons || []);
  const completedLessons = lessonSource.map((lesson, index) => enrichLesson(skill, lesson, index, lessonSource));
  skill.lessonDetails = completedLessons;
  skill.lessons = completedLessons.map((lesson) => lesson.title);
  skill.curriculum = { beginner: completedLessons.slice(0, Math.ceil(completedLessons.length / 3)), intermediate: completedLessons.slice(Math.ceil(completedLessons.length / 3), Math.ceil(completedLessons.length * 2 / 3)), advanced: completedLessons.slice(Math.ceil(completedLessons.length * 2 / 3)) };
});

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch (error) {
    return fallback;
  }
}

function buildSkillLearningPath(skill) {
  const title = skill.title || "this skill";
  const lessonTitles = [
    `Start with ${title}`,
    `Practice ${title}`,
    `Build a mini project with ${title}`,
    `Review and improve your work`,
    `Share what you learned`
  ];

  const lessonDetails = lessonTitles.map((lessonTitle, index) => ({
    title: lessonTitle,
    description: index === 0
      ? `Learn the basics of ${title} in a simple, guided way.`
      : index === 1
        ? `Try a quick exercise so the idea feels practical.`
        : index === 2
          ? `Apply what you learned in a small project.`
          : `Reflect on your progress and prepare for the next step.`,
    introduction: `This shortcut lesson introduces the core idea behind ${title}.`,
    why: `Learning ${title} in small steps makes it easier to understand and remember.`,
    simpleExplanation: `Focus on one concept at a time and practice it until it feels natural.`,
    analogy: `Think of it as building a strong base before adding more advanced ideas.`,
    visual: `Learn -> Practice -> Build -> Improve`,
    explanation: `You can follow this guided path from the first idea to a mini project without needing a long manual.`,
    examples: `Try one small example connected to ${title} and write down what you learned.`,
    interactive: `Complete one short task and keep your notes nearby so you can revisit them later.`,
    commonMistakes: ["Trying to learn everything at once", "Skipping practice", "Forgetting to review your notes"],
    memoryAid: "Small steps every day help you build momentum faster.",
    exercises: ["Write a short summary", "Try one exercise", "Create one tiny result"],
    quiz: {
      q: `What is the best first step when learning ${title}?`,
      options: ["Skip the basics", "Learn the foundation", "Wait for motivation", "Ignore practice"],
      answer: 1
    },
    miniProject: `Create a tiny project around ${title} that you can finish in one session.`,
    summary: `A guided shortcut path helps you learn ${title} from the beginning to a practical finish.`,
    revision: "Review the main idea, practice once more, and keep going.",
    nextLesson: index < lessonTitles.length - 1 ? lessonTitles[index + 1] : ""
  }));

  return {
    curriculum: {
      beginner: lessonDetails.slice(0, 2),
      intermediate: lessonDetails.slice(2, 4)
    },
    lessonDetails,
    lessons: lessonDetails.map((lesson) => lesson.title)
  };
}

function getSkillLessonEntries(skill) {
  if (Array.isArray(skill?.lessonDetails) && skill.lessonDetails.length) return skill.lessonDetails;
  if (skill?.curriculum && typeof skill.curriculum === "object") {
    return Object.values(skill.curriculum).flat().filter(Boolean);
  }

  const generated = buildSkillLearningPath(skill);
  skill.lessonDetails = generated.lessonDetails;
  skill.curriculum = generated.curriculum;
  skill.lessons = generated.lessons;
  return generated.lessonDetails;
}

function groupLessonsIntoUnits(lessons) {
  return engineGroupLessonsIntoUnits?.(lessons) || [];
}

function getSkillCurriculumSections(skill) {
  const lessonEntries = getSkillLessonEntries(skill);
  if (skill.curriculum && typeof skill.curriculum === "object" && !Array.isArray(skill.curriculum)) {
    return Object.entries(skill.curriculum);
  }

  const generated = buildSkillLearningPath(skill);
  skill.curriculum = generated.curriculum;
  skill.lessons = generated.lessons;
  return Object.entries(generated.curriculum);
}

function normalizeSkill(skill) {
  if (!skill) return skill;
  if (!skill.lessonDetails || !skill.lessonDetails.length) {
    const generated = buildSkillLearningPath(skill);
    skill.lessonDetails = generated.lessonDetails;
    skill.curriculum = generated.curriculum;
    skill.lessons = generated.lessons;
  }
  return skill;
}

function renderLessonContent(skill, lessonTitle) {
  if (!lessonRenderer || typeof lessonRenderer.renderLessonContent !== "function") {
    console.error("The focused lesson experience could not be initialized.");
    const lessonView = document.getElementById("lesson-view");
    if (lessonView) {
      lessonView.innerHTML = '<p role="alert">This lesson could not be opened. Please refresh the page and try again.</p>';
      lessonView.hidden = false;
    }
    return;
  }
  return lessonRenderer.renderLessonContent(skill, lessonTitle);

  const lessonView = document.getElementById('lesson-view');
  if (!lessonView) return;

  const lessonEntries = getSkillLessonEntries(skill);
  const lessonIndex = lessonEntries.findIndex((l) => l.title === lessonTitle);
  const lessonEntry = lessonEntries[lessonIndex] || lessonEntries[0] || { title: lessonTitle };

  // Build quiz options HTML safely
  let quizHTML = '';
  if (lessonEntry.quiz && lessonEntry.quiz.options) {
    quizHTML = `
      <div class="quiz-block">
        <p><strong>Quiz:</strong> ${lessonEntry.quiz.q || 'Test your understanding'}</p>
        <div class="quiz-options">
          ${(lessonEntry.quiz.options || []).map((opt, i) =>
            `<button class="btn btn-secondary quiz-opt" data-index="${i}">${opt}</button>`
          ).join('')}
        </div>
        <p class="quiz-feedback"></p>
      </div>
    `;
  }

  // Build steps HTML
  let stepsHTML = '';
  if (lessonEntry.steps && lessonEntry.steps.length) {
    stepsHTML = `
      <h4>Steps to Follow</h4>
      <ol>
        ${lessonEntry.steps.map(s => `<li>${s}</li>`).join('')}
      </ol>
    `;
  }

  // Build exercises HTML
  let exercisesHTML = '';
  if (lessonEntry.exercises && lessonEntry.exercises.length) {
    exercisesHTML = `
      <h4>Practice Exercises</h4>
      <ul>
        ${lessonEntry.exercises.map(e => `<li>${e}</li>`).join('')}
      </ul>
    `;
  }

  // Build common mistakes HTML
  let mistakesHTML = '';
  if (lessonEntry.commonMistakes && lessonEntry.commonMistakes.length) {
    mistakesHTML = `
      <h4>Common Mistakes to Avoid</h4>
      <ul>
        ${lessonEntry.commonMistakes.map(m => `<li>${m}</li>`).join('')}
      </ul>
    `;
  }

  // Previous/Next navigation
  const prevLesson = lessonIndex > 0 ? lessonEntries[lessonIndex - 1] : null;
  const nextLesson = lessonIndex < lessonEntries.length - 1 ? lessonEntries[lessonIndex + 1] : null;

  // Progress tracking
  const progress = getSkillProgress(skill.id);
  const completedCount = progress.completedLessons?.length || 0;
  const totalCount = lessonEntries.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);

  lessonView.innerHTML = `
    <article class="lesson-view-card lesson-full-content">
      <!-- Header -->
      <div class="lesson-header">
        <span class="lesson-level-badge">${progressPercent}% Complete</span>
        <button class="btn btn-secondary btn-small bookmark-btn" data-lesson="${lessonTitle}" type="button">
          ${isLessonBookmarked(skill.id, lessonTitle) ? 'Saved' : 'Save Lesson'}
        </button>
      </div>

      <!-- Title & Description -->
      <h2>${lessonEntry.title}</h2>
      <p class="lesson-desc">${lessonEntry.description || ''}</p>

      <!-- Introduction -->
      ${lessonEntry.introduction ? `<div class="lesson-section"><h4>Introduction</h4><p>${lessonEntry.introduction}</p></div>` : ''}

      <!-- Why Learn This -->
      ${lessonEntry.why ? `<div class="lesson-section"><h4>Why This Matters</h4><p>${lessonEntry.why}</p></div>` : ''}

      <!-- Simple Explanation -->
      ${lessonEntry.simpleExplanation ? `<div class="lesson-section"><h4>Simple Explanation</h4><p>${lessonEntry.simpleExplanation}</p></div>` : ''}

      <!-- Analogy -->
      ${lessonEntry.analogy ? `<div class="lesson-section lesson-analogy"><h4>Think of it like this</h4><p>${lessonEntry.analogy}</p></div>` : ''}

      <!-- Visual/Code Example -->
      ${lessonEntry.visual ? `<div class="lesson-section"><h4>Visual Example</h4><pre class="visual-code">${lessonEntry.visual}</pre></div>` : ''}

      <!-- Detailed Explanation -->
      ${lessonEntry.explanation ? `<div class="lesson-section"><h4>How It Works</h4><p>${lessonEntry.explanation}</p></div>` : ''}

      <!-- Examples -->
      ${lessonEntry.examples ? `<div class="lesson-section"><h4>Examples</h4><p>${lessonEntry.examples}</p></div>` : ''}

      <!-- Steps -->
      ${stepsHTML}

      <!-- Exercises -->
      ${exercisesHTML}

      <!-- Common Mistakes -->
      ${mistakesHTML}

      <!-- Mini Project -->
      ${lessonEntry.miniProject ? `<div class="lesson-section lesson-project"><h4>Mini Project</h4><p>${lessonEntry.miniProject}</p></div>` : ''}

      <!-- Summary -->
      ${lessonEntry.summary ? `<div class="lesson-section lesson-summary"><h4>Summary</h4><p>${lessonEntry.summary}</p></div>` : ''}

      <!-- Memory Aid -->
      ${lessonEntry.memoryAid ? `<div class="lesson-section lesson-tip"><strong>Memory Tip:</strong> ${lessonEntry.memoryAid}</div>` : ''}

      <!-- Interactive -->
      ${lessonEntry.interactive ? `<div class="lesson-section lesson-interactive"><strong>Try it now:</strong> ${lessonEntry.interactive}</div>` : ''}

      <!-- Quiz -->
      ${quizHTML}

      <!-- Revision -->
      ${lessonEntry.revision ? `<div class="lesson-section lesson-revision"><strong>Quick Review:</strong> ${lessonEntry.revision}</div>` : ''}

      <!-- Navigation -->
      <div class="lesson-nav">
        ${prevLesson
          ? `<button class="btn btn-secondary prev-lesson-btn" data-lesson="${prevLesson.title}" type="button">← ${prevLesson.title}</button>`
          : `<span class="lesson-nav-placeholder"></span>`
        }
        ${nextLesson
          ? `<button class="btn next-lesson-btn" data-lesson="${nextLesson.title}" type="button">${nextLesson.title} →</button>`
          : `<span class="lesson-nav-placeholder"></span>`
        }
      </div>

      <!-- Mark Complete Button -->
      <div class="lesson-complete-section">
        <button class="btn complete-lesson-btn" data-lesson="${lessonTitle}" type="button">
          ${progress.completedLessons?.includes(lessonTitle) ? '✓ Completed' : 'Mark as Complete'}
        </button>
      </div>
    </article>
  `;

  // Attach event listeners

  // Quiz functionality
  lessonView.querySelectorAll('.quiz-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.index, 10);
      const correct = lessonEntry.quiz?.answer;
      const feedback = lessonView.querySelector('.quiz-feedback');

      lessonView.querySelectorAll('.quiz-opt').forEach(b => {
        b.classList.remove('is-correct', 'is-wrong');
        b.disabled = true;
      });

      if (idx === correct) {
        btn.classList.add('is-correct');
        if (feedback) feedback.textContent = '✓ Correct! Well done.';
      } else {
        btn.classList.add('is-wrong');
        const correctBtn = lessonView.querySelector(`.quiz-opt[data-index="${correct}"]`);
        if (correctBtn) correctBtn.classList.add('is-correct');
        if (feedback) feedback.textContent = `✗ Not quite. The correct answer is highlighted above.`;
      }
    });
  });

  // Bookmark toggle
  lessonView.querySelector('.bookmark-btn')?.addEventListener('click', () => {
    const isSaved = toggleLessonBookmark(skill.id, lessonTitle);
    const bookmarkBtn = lessonView.querySelector('.bookmark-btn');
    if (bookmarkBtn) bookmarkBtn.textContent = isSaved ? 'Saved' : 'Save Lesson';
  });

  // Previous lesson
  lessonView.querySelector('.prev-lesson-btn')?.addEventListener('click', (e) => {
    const title = e.target.dataset.lesson;
    saveSkillProgress(skill.id, { activeLesson: title });
    renderLessonContent(skill, title);
    renderSkillDetailPage();
  });

  // Next lesson
  lessonView.querySelector('.next-lesson-btn')?.addEventListener('click', (e) => {
    const title = e.target.dataset.lesson;
    saveSkillProgress(skill.id, { activeLesson: title });
    renderLessonContent(skill, title);
    renderSkillDetailPage();
  });

  // Complete lesson
  lessonView.querySelector('.complete-lesson-btn')?.addEventListener('click', () => {
    const updated = getSkillProgress(skill.id);
    const completedLessons = updated.completedLessons || [];
    if (!completedLessons.includes(lessonTitle)) {
      completedLessons.push(lessonTitle);
    }
    saveSkillProgress(skill.id, { completedLessons });

    const completeBtn = lessonView.querySelector('.complete-lesson-btn');
    if (completeBtn) completeBtn.textContent = '✓ Completed';

    const levelBadge = lessonView.querySelector('.lesson-level-badge');
    if (levelBadge) {
      const newProgress = getSkillProgress(skill.id);
      const newCompleted = newProgress.completedLessons?.length || 0;
      levelBadge.textContent = Math.round((newCompleted / totalCount) * 100) + '% Complete';
    }
  });
}

function defaultCodeFor(skillId, lessonTitle) {
  if (skillId === 'html-css') return '<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;padding:20px} .box{display:flex;gap:8px}</style></head><body><div class="box"><div>Home</div><div>About</div><div>Contact</div></div></body></html>';
  if (skillId === 'javascript') return '<!doctype html><html><body><script>document.body.innerHTML = "<h1>JS example</h1><p>Open the console to log values.</p>";console.log("Hello from JS");</script></body></html>';
  return '<!doctype html><html><body><p>No code example for this lesson.</p></body></html>';
}

function writeStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getCurrentUser() {
  return readStorage(STORAGE_KEYS.currentUser, null);
}

function saveCurrentUser(user) {
  if (!user) {
    localStorage.removeItem(STORAGE_KEYS.currentUser);
    window.__SKILLEX_PROFILE_CACHE = null;
    window.__SKILLEX_USER_DATA_CACHE = null;
    return;
  }
  const { password, ...safeUser } = user;
  writeStorage(STORAGE_KEYS.currentUser, safeUser);
  window.__SKILLEX_PROFILE_CACHE = {
    userId: safeUser.id,
    profile: safeUser,
    expiresAt: Date.now() + 30000
  };
}

function getUsers() {
  return readStorage(STORAGE_KEYS.users, []);
}

function saveUsers(users) {
  writeStorage(STORAGE_KEYS.users, users);
}

function getSavedSkills() {
  return readStorage(STORAGE_KEYS.savedSkills, []);
}

function saveSavedSkills(skills) {
  const previous = getSavedSkills();
  writeStorage(STORAGE_KEYS.savedSkills, skills);
  const next = new Set(skills);
  const entries = Object.fromEntries([...new Set([...previous, ...skills])]
    .filter((skillId) => previous.includes(skillId) !== next.has(skillId))
    .map((skillId) => [skillId, next.has(skillId)]));
  persistForCurrentUser(
    (user) => backend.replaceSavedSkills(user.id, skills),
    "save your skills",
    { type: "savedSkills", entries }
  );
}

function getSkillProgressMap() {
  return readStorage(STORAGE_KEYS.progress, {});
}

function saveSkillProgressMap(value) {
  writeStorage(STORAGE_KEYS.progress, value);
}

function getSkillProgress(skillId) {
  const progressMap = getSkillProgressMap();
  return progressMap[skillId] || { completedLessons: [], activeLesson: "", notes: "" };
}

function getSkillBrowseActionLabel(progress, progressPercent) {
  if (progressPercent >= 100) return "Review course";
  if (progress?.activeLesson || progress?.completedLessons?.length) return "Continue learning";
  return "Start learning";
}

function getSkillLearningHref(skill) {
  if (!skill) return "browse.html";
  const progress = getSkillProgress(skill.id);
  const firstLesson = skill.lessons?.[0] || skill.lessonDetails?.[0]?.title || "";
  const lesson = progress.activeLesson || firstLesson;
  return `skill.html?skill=${encodeURIComponent(skill.id)}${lesson ? `&lesson=${encodeURIComponent(lesson)}` : ""}`;
}

function saveSkillProgress(skillId, updates) {
  const progressMap = getSkillProgressMap();
  const current = getSkillProgress(skillId);
  const timestamp = Date.now();
  progressMap[skillId] = { ...current, ...updates, lastUpdated: timestamp };
  saveSkillProgressMap(progressMap);
  persistForCurrentUser(
    (user) => backend.saveProgress(user.id, skillId, progressMap[skillId]),
    "save your learning progress",
    { type: "progress", skillId, progress: progressMap[skillId] }
  );
  return progressMap[skillId];
}

function formatDateKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLearningStreak() {
  const progressMap = getSkillProgressMap();
  const days = new Set();
  Object.values(progressMap).forEach((entry) => {
    if (entry.lastUpdated) days.add(formatDateKey(entry.lastUpdated));
  });
  let streak = 0;
  const today = new Date();
  let startOffset = 0;
  const todayKey = formatDateKey(today.getTime());
  if (!days.has(todayKey)) startOffset = 1;
  for (let i = startOffset; i < startOffset + 30; i++) {
    const check = new Date(today);
    check.setDate(today.getDate() - i);
    const key = `${check.getFullYear()}-${String(check.getMonth() + 1).padStart(2, '0')}-${String(check.getDate()).padStart(2, '0')}`;
    if (days.has(key)) streak++; else break;
  }
  return streak;
}

function computeRecommendations() {
  const progressMap = getSkillProgressMap();
  const completed = Object.keys(progressMap).filter((skillId) => getSkillProgressPercent(skillId) === 100);
  const saved = new Set(getSavedSkills());
  const started = new Set(Object.entries(progressMap)
    .filter(([, progress]) => progress?.activeLesson || progress?.completedLessons?.length)
    .map(([skillId]) => skillId));
  const isAvailable = (skill) => !saved.has(skill.id)
    && !started.has(skill.id)
    && getSkillProgressPercent(skill.id) < 100;
  const recs = [];
  completed.forEach((id) => {
    const base = getSkillById(id);
    if (!base) return;
    skillCatalog.forEach((s) => {
      if (s.id === id) return;
      if (!isAvailable(s)) return;
      if (s.category === base.category && !recs.includes(s.id)) recs.push(s.id);
    });
  });
  // fallback: popular picks
  if (!recs.length) {
    recs.push(...skillCatalog.filter(isAvailable).slice(0, 5).map((s) => s.id));
  }
  return recs.slice(0, 6).map((id) => getSkillById(id)).filter(Boolean);
}

function generateCertificate(skillId) {
  const skill = getSkillById(skillId);
  const user = getCurrentUser() || { name: 'Guest Learner' };
  const date = new Date().toLocaleDateString();
  const html = `
    <html><head><title>Certificate</title>
    <style>body{font-family:Arial;text-align:center;padding:60px;background:#f7f7fb} .card{border:4px solid #6d28d9;padding:40px;border-radius:12px;background:white} h1{color:#6d28d9} p{color:#333}</style>
    </head><body><div class="card"><h1>Certificate of Completion</h1><p>This certifies that</p><h2>${user.name}</h2><p>has successfully completed the</p><h3>${skill.title}</h3><p>on ${date}</p></div></body></html>`;
  const win = window.open('', '_blank');
  if (win) {
    win.document.write(html);
    win.document.close();
  }
}

function getRecentlyViewed() {
  return readStorage(STORAGE_KEYS.recentSkills, []);
}

function saveRecentlyViewed(skills) {
  writeStorage(STORAGE_KEYS.recentSkills, skills);
}

function addRecentlyViewed(skillId) {
  const recent = getRecentlyViewed().filter((id) => id !== skillId);
  recent.unshift(skillId);
  saveRecentlyViewed(recent.slice(0, 4));
}

function getSavedLessons() {
  return readStorage(STORAGE_KEYS.savedLessons, []);
}

function saveSavedLessons(list) {
  const previous = getSavedLessons();
  writeStorage(STORAGE_KEYS.savedLessons, list);
  const next = new Set(list);
  const entries = Object.fromEntries([...new Set([...previous, ...list])]
    .filter((key) => previous.includes(key) !== next.has(key))
    .map((key) => [key, next.has(key)]));
  persistForCurrentUser(
    (user) => backend.replaceSavedLessons(user.id, list),
    "save your lessons",
    { type: "savedLessons", entries }
  );
}

function toggleLessonBookmark(skillId, lessonTitle) {
  const key = `${skillId}::${lessonTitle}`;
  const saved = getSavedLessons();
  const idx = saved.indexOf(key);
  if (idx >= 0) {
    saved.splice(idx, 1);
  } else {
    saved.push(key);
  }
  saveSavedLessons(saved);
  return idx < 0;
}

function isLessonBookmarked(skillId, lessonTitle) {
  const key = `${skillId}::${lessonTitle}`;
  return getSavedLessons().includes(key);
}

function addTimeSpent(skillId, seconds) {
  const map = readStorage(STORAGE_KEYS.timeSpent, {});
  map[skillId] = (map[skillId] || 0) + seconds;
  writeStorage(STORAGE_KEYS.timeSpent, map);
  const user = getCurrentUser();
  if (user?.id) saveSkillProgress(skillId, { timeSpentSeconds: map[skillId] });
}

function getSkillById(skillId) {
  const skill = skillCatalog.find((entry) => entry.id === skillId) || null;
  return skill ? normalizeSkill(skill) : null;
}

function getSkillProgressPercent(skillId) {
  const skill = getSkillById(skillId);
  if (!skill) return 0;
  const progress = getSkillProgress(skillId);
  const completedTitles = new Set(Array.isArray(progress.completedLessons) ? progress.completedLessons : []);
  const completedCount = skill.lessons.filter((title) => completedTitles.has(title)).length;
  return skill.lessons.length ? Math.round((completedCount / skill.lessons.length) * 100) : 0;
}

function updateSwapRequestBadge(requests) {
  const user = getCurrentUser();
  const swapLink = document.querySelector('.quick-nav__link[href="swap.html"]');
  if (!swapLink || !user?.id) return;

  const count = requests.filter((request) =>
    request.receiverId === user.id && request.status === "requested"
  ).length;
  let badge = swapLink.querySelector(".quick-nav__badge");
  if (count && !badge) {
    badge = document.createElement("span");
    badge.className = "quick-nav__badge";
    badge.setAttribute("aria-hidden", "true");
    swapLink.append(badge);
  }
  if (badge) {
    badge.textContent = count > 9 ? "9+" : String(count);
    if (!count) badge.remove();
  }
  if (count) swapLink.setAttribute("aria-label", `Swap, ${count} pending incoming request${count === 1 ? "" : "s"}`);
  else swapLink.removeAttribute("aria-label");
}

function updateMessageUnreadBadge(count) {
  const unreadCount = Math.max(0, Number(count) || 0);
  window.__SKILLEX_UNREAD_MESSAGE_COUNT = unreadCount;
  document.querySelectorAll("[data-message-count]").forEach((badge) => {
    badge.hidden = unreadCount === 0;
    badge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
    const link = badge.closest("a");
    if (link) {
      if (unreadCount) link.setAttribute("aria-label", `Messages, ${unreadCount} unread`);
      else link.removeAttribute("aria-label");
    }
  });
  const total = document.getElementById("messages-unread-total");
  if (total) {
    total.hidden = unreadCount === 0;
    total.textContent = unreadCount ? `${unreadCount} unread` : "";
  }
}

async function refreshUnreadMessageCount() {
  const user = getCurrentUser();
  if (!user?.id || !backend?.isConfigured) {
    updateMessageUnreadBadge(0);
    return 0;
  }
  const count = await backend.loadUnreadMessageCount(user.id);
  updateMessageUnreadBadge(count);
  return count;
}

function getSwapRequestSnapshot(requests) {
  return Object.fromEntries(requests.map((request) => [request.id, {
    status: request.status,
    receiverId: request.receiverId,
    requesterId: request.requesterId,
    peerName: request.peerName
  }]));
}

function saveSwapNotificationSnapshot(requests, userId) {
  writeStorage(`${STORAGE_KEYS.swapNotifications}:${userId}`, getSwapRequestSnapshot(requests));
}

async function refreshSwapNotifications() {
  const user = getCurrentUser();
  if (!user?.id || !backend?.isConfigured) return;
  if (window.__SKILLEX_SWAP_NOTIFICATION_REFRESH) {
    await window.__SKILLEX_SWAP_NOTIFICATION_REFRESH;
    return;
  }

  const refresh = (async () => {
    try {
      const requests = await backend.loadSwapRequests(user.id, skillCatalog);
      initializeMessageNotifications(user, false, requests);
      writeStorage(STORAGE_KEYS.swapRequests, requests);
      if (window.__SKILLEX_USER_DATA_CACHE?.userId === user.id) {
        window.__SKILLEX_USER_DATA_CACHE.state.requests = requests;
      }
      updateSwapRequestBadge(requests);

      const storageKey = `${STORAGE_KEYS.swapNotifications}:${user.id}`;
      const previous = readStorage(storageKey, null);
      const unseenAcceptances = requests.filter((request) =>
        request.requesterId === user.id && request.acceptedAt
        && ["accepted", "completed", "cancelled"].includes(request.status)
        && !request.acceptanceSeenAt
      );
      const seenAcceptanceIds = new Set(unseenAcceptances.length
        ? await backend.markSwapAcceptanceSeen(unseenAcceptances.map((request) => request.id), user.id)
        : []);
      for (const request of requests) {
        const prior = previous?.[request.id];
        if (seenAcceptanceIds.has(request.id)) {
          showToast(`Your exchange request with ${request.peerName} was accepted. Open Menu → Messages to continue.`, "success", 9000);
        } else if (previous && !prior && request.receiverId === user.id && request.status === "requested") {
          showToast(`New skill exchange request from ${request.peerName}.`, "info", 7000);
        } else if (previous && prior && prior.status !== request.status && request.status !== "accepted") {
          const status = request.status === "declined" ? "declined"
            : request.status === "completed" ? "marked complete" : "updated";
          showToast(`Your exchange request with ${request.peerName} was ${status}.`, "info", 7000);
        }
      }
      saveSwapNotificationSnapshot(requests, user.id);
      await refreshUnreadMessageCount();
    } catch (error) {
      reportBackendError(error, "check exchange request notifications");
    }
  })();
  window.__SKILLEX_SWAP_NOTIFICATION_REFRESH = refresh;
  try {
    await refresh;
  } finally {
    window.__SKILLEX_SWAP_NOTIFICATION_REFRESH = null;
  }
}

function initializeSwapNotifications(enabled = true) {
  const user = getCurrentUser();
  initializeMessageNotifications(user);
  if (!enabled || localStorage.getItem(STORAGE_KEYS.swapNotificationsEnabled) === "false" || !user?.id) {
    if (window.__SKILLEX_SWAP_NOTIFICATION_TIMER) {
      clearInterval(window.__SKILLEX_SWAP_NOTIFICATION_TIMER);
      window.__SKILLEX_SWAP_NOTIFICATION_TIMER = null;
    }
    if (window.__SKILLEX_SWAP_VISIBILITY_HANDLER) {
      document.removeEventListener("visibilitychange", window.__SKILLEX_SWAP_VISIBILITY_HANDLER);
      window.__SKILLEX_SWAP_VISIBILITY_HANDLER = null;
    }
    if (user?.id) refreshUnreadMessageCount().catch((error) => {
      reportBackendError(error, "check unread messages");
    });
    else updateMessageUnreadBadge(0);
    return;
  }
  const cachedRequests = readStorage(STORAGE_KEYS.swapRequests, []);
  updateSwapRequestBadge(cachedRequests);
  const storageKey = `${STORAGE_KEYS.swapNotifications}:${user.id}`;
  if (!readStorage(storageKey, null)) saveSwapNotificationSnapshot(cachedRequests, user.id);

  if (window.__SKILLEX_SWAP_NOTIFICATION_TIMER) {
    clearInterval(window.__SKILLEX_SWAP_NOTIFICATION_TIMER);
  }
  window.__SKILLEX_SWAP_NOTIFICATION_TIMER = setInterval(refreshSwapNotifications, 60000);
  if (window.__SKILLEX_SWAP_VISIBILITY_HANDLER) {
    document.removeEventListener("visibilitychange", window.__SKILLEX_SWAP_VISIBILITY_HANDLER);
  }
  window.__SKILLEX_SWAP_VISIBILITY_HANDLER = () => {
    if (document.visibilityState === "visible") refreshSwapNotifications();
  };
  document.addEventListener("visibilitychange", window.__SKILLEX_SWAP_VISIBILITY_HANDLER);
  refreshSwapNotifications();
}

function initializeMessageNotifications(user = getCurrentUser(), force = false, knownRequests = null) {
  const state = window.__SKILLEX_MESSAGE_NOTIFICATION_STATE ||= {
    userId: "",
    requestIds: "",
    initialized: false,
    loading: false,
    unsubscribe: null,
    seenIds: new Set(),
    requestRefreshTimer: 0,
    visibilityHandler: null,
    generation: 0
  };
  if (!user?.id || !backend?.isConfigured) {
    state.generation += 1;
    state.unsubscribe?.();
    if (state.requestRefreshTimer) clearInterval(state.requestRefreshTimer);
    if (state.visibilityHandler) document.removeEventListener("visibilitychange", state.visibilityHandler);
    state.userId = "";
    state.requestIds = "";
    state.initialized = false;
    state.loading = false;
    state.unsubscribe = null;
    state.requestRefreshTimer = 0;
    state.visibilityHandler = null;
    return;
  }
  if (state.userId !== user.id) {
    state.generation += 1;
    state.unsubscribe?.();
    if (state.requestRefreshTimer) clearInterval(state.requestRefreshTimer);
    if (state.visibilityHandler) document.removeEventListener("visibilitychange", state.visibilityHandler);
    state.userId = user.id;
    state.requestIds = "";
    state.initialized = false;
    state.loading = false;
    state.unsubscribe = null;
    state.requestRefreshTimer = 0;
    state.visibilityHandler = null;
    state.seenIds.clear();
  }
  if (localStorage.getItem(STORAGE_KEYS.swapNotificationsEnabled) === "false") {
    if (!state.requestRefreshTimer) {
      state.requestRefreshTimer = window.setInterval(() => initializeMessageNotifications(getCurrentUser(), true), 60000);
    }
    if (!state.visibilityHandler) {
      state.visibilityHandler = () => {
        if (document.visibilityState === "visible") initializeMessageNotifications(getCurrentUser(), true);
      };
      document.addEventListener("visibilitychange", state.visibilityHandler);
    }
  } else {
    if (state.requestRefreshTimer) clearInterval(state.requestRefreshTimer);
    if (state.visibilityHandler) document.removeEventListener("visibilitychange", state.visibilityHandler);
    state.requestRefreshTimer = 0;
    state.visibilityHandler = null;
  }
  if (state.loading || (state.initialized && !force && !knownRequests)) return;

  state.loading = true;
  const generation = ++state.generation;
  const requestLoad = knownRequests ? Promise.resolve(knownRequests) : backend.loadSwapRequests(user.id, skillCatalog);
  requestLoad.then((requests) => {
    if (state.generation !== generation || getCurrentUser()?.id !== user.id) return;
    const accepted = requests.filter((request) =>
      request.acceptedAt && request.status === "accepted"
    );
    const requestIds = accepted.map((request) => request.id).sort().join(",");
    if (requestIds === state.requestIds && state.initialized) return;
    state.unsubscribe?.();
    state.unsubscribe = null;
    state.requestIds = requestIds;
    if (requestIds) {
      state.unsubscribe = backend.subscribeToSwapMessages(accepted.map((request) => request.id), (message, eventType) => {
        if (eventType !== "INSERT" || getCurrentUser()?.id !== user.id || message.sender_id === user.id || !message.id) return;
        if (state.seenIds.has(message.id)) return;
        state.seenIds.add(message.id);
        if (state.seenIds.size > 200) state.seenIds.delete(state.seenIds.values().next().value);
        const request = accepted.find((item) => item.id === message.swap_request_id);
        showToast(`New message from ${request?.peerName || "your exchange partner"}.`, "info", 7000);
        refreshUnreadMessageCount().catch((error) => reportBackendError(error, "update unread message notifications"));
      }, (status) => {
        if (["CHANNEL_ERROR", "TIMED_OUT"].includes(status)) {
          console.error("Skillex could not keep the live message notification connection open:", status);
        }
      });
    }
    state.initialized = true;
  }).catch((error) => {
    if (state.generation === generation && getCurrentUser()?.id === user.id) {
      reportBackendError(error, "receive new message notifications");
    }
  }).finally(() => {
    if (state.generation === generation) state.loading = false;
  });
}

function updateAuthLinks() {
  const currentUser = getCurrentUser();
  const isLoggedIn = !!currentUser;
  document.querySelector(".site-header")?.classList.toggle("site-header--guest", !isLoggedIn);
  const navActions = document.querySelector(".nav-actions");

  if (navActions) {
    const navLinks = [...navActions.querySelectorAll("a[href]")];
    navLinks.forEach((link) => {
      const page = new URL(link.href, window.location.origin).pathname.split("/").pop();
      if (page === "login.html") {
        link.dataset.auth = "login";
      } else if (page === "dashboard.html") {
        link.dataset.auth = "dashboard";
      } else if (page === "settings.html") {
        link.dataset.auth = "settings";
      }
    });

    if (!navActions.querySelector('[data-auth="login"]')) {
      const loginLink = document.createElement("a");
      loginLink.href = "login.html";
      loginLink.className = "btn btn-sm";
      loginLink.dataset.auth = "login";
      loginLink.textContent = "Login";
      navActions.append(loginLink);
    }

    if (!navActions.querySelector('[data-auth="profile"]')) {
      const profileLink = document.createElement("a");
      profileLink.href = "profile.html";
      profileLink.className = "btn btn-sm";
      profileLink.dataset.auth = "profile";
      profileLink.textContent = "Profile";
      navActions.append(profileLink);
    }
  }

  const accessRequest = getStoredAccessRequest();
  document.querySelectorAll('[data-auth="guest-home-cta"]').forEach((section) => {
    section.hidden = isLoggedIn;
  });
  document.querySelectorAll('[data-auth="request-access"]').forEach((link) => {
    link.hidden = isLoggedIn || Boolean(accessRequest?.token);
    if (accessRequest?.token && accessRequest.status !== "completed") {
      link.href = `signup.html#request=${encodeURIComponent(accessRequest.token)}`;
      link.textContent = accessRequest.status === "invited" ? "Invitation status" : "Request status";
    } else {
      link.href = "signup.html";
      link.textContent = "Request invitation";
    }
  });

  const loginElements = document.querySelectorAll('[data-auth="login"]');
  const currentPage = window.SKILLEX_ROUTE_URL?.pathname.split("/").pop() || "";
  const dashboardElements = document.querySelectorAll('[data-auth="dashboard"]');
  const settingsElements = document.querySelectorAll('[data-auth="settings"]');
  const logoutElements = document.querySelectorAll('[data-auth="logout"]');
  const profileElements = document.querySelectorAll('[data-auth="profile"]');
  const authOnlyElements = document.querySelectorAll('[data-auth="auth-only"]');
  const guestOnlyElements = document.querySelectorAll('[data-auth="guest-only"]');
  const memberOnlyElements = document.querySelectorAll('[data-auth="member-only"]');

  loginElements.forEach((link) => {
    link.textContent = "Login";
    link.href = "login.html";
    link.hidden = isLoggedIn;
    link.style.display = isLoggedIn ? "none" : "";
  });
  dashboardElements.forEach((link) => {
    const label = link.querySelector("span");
    const desktopLabel = link.dataset.desktopLabel;
    const isQuickNavLink = Boolean(link.closest(".quick-nav__links"));
    if (label) {
      label.textContent = isQuickNavLink ? desktopLabel || "My learning" : "Dashboard";
    } else {
      link.textContent = "Dashboard";
    }
    link.href = "dashboard.html";
    if (link.closest(".quick-nav__links")) link.hidden = !isLoggedIn;
    link.style.display = isLoggedIn ? "" : "none";
  });
  settingsElements.forEach((link, index) => {
    const label = link.querySelector("span");
    if (label) label.textContent = "Settings";
    else link.textContent = "Settings";
    link.href = "settings.html";
    const isQuickNavLink = Boolean(link.closest(".quick-nav__links"));
    const isPrimaryLink = Boolean(link.closest(".quick-nav__links:not(.quick-nav__menu)"));
    const isMenuLink = Boolean(link.closest(".quick-nav__menu"));
    if (isQuickNavLink) link.hidden = !isLoggedIn && !isPrimaryLink && !isMenuLink;
    link.style.display = isLoggedIn || isPrimaryLink || isMenuLink || index === 0 ? "" : "none";
    if (isLoggedIn && isQuickNavLink && link.getAttribute("aria-current") === "page") {
      const linksViewport = link.closest(".quick-nav__links");
      if (linksViewport) {
        const viewportRect = linksViewport.getBoundingClientRect();
        const linkRect = link.getBoundingClientRect();
        linksViewport.scrollLeft = Math.max(
          0,
          linksViewport.scrollLeft + linkRect.left - viewportRect.left
            - (linksViewport.clientWidth - link.offsetWidth) / 2
        );
      }
    }
  });
  logoutElements.forEach((link) => {
    link.style.display = isLoggedIn ? "" : "none";
  });
  profileElements.forEach((link) => {
    link.style.display = isLoggedIn ? "" : "none";
    if (isLoggedIn) link.textContent = currentUser.name || "Profile";
  });
  authOnlyElements.forEach((element) => {
    element.style.display = isLoggedIn ? "none" : "";
  });
  guestOnlyElements.forEach((element) => {
    element.hidden = isLoggedIn;
    element.style.display = isLoggedIn ? "none" : "";
  });
  memberOnlyElements.forEach((element) => {
    element.hidden = !isLoggedIn;
  });
  updateMessageUnreadBadge(window.__SKILLEX_UNREAD_MESSAGE_COUNT || 0);

  updateAccessRequestNavigation(accessRequest);
  // Update breadcrumb if it exists
  const breadcrumb = document.querySelector('.breadcrumb-user');
  if (breadcrumb) {
    breadcrumb.style.display = isLoggedIn ? '' : 'none';
    const breadcrumbText = breadcrumb.querySelector('.user-name');
    if (breadcrumbText && currentUser) {
      breadcrumbText.textContent = currentUser.name || 'User';
    }
  }

  // Update any "logged in as" text
  document.querySelectorAll('.logged-in-name').forEach(el => {
    if (isLoggedIn && currentUser) {
      el.textContent = currentUser.name || 'User';
      el.style.display = '';
    } else {
      el.style.display = 'none';
    }
  });
  window.SkillexSyncQuickNavigation?.();
}

function applyTheme() {
  const preference = getThemePreference();
  const isDark = resolveDarkTheme(preference);

  body.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme-preference", preference);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#0D110F" : "#F4F7F2");

  if (themeToggle) {
    const icon = themeToggle.querySelector(".theme-toggle__icon");
    if (icon) {
      icon.innerHTML = isDark
        ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z"/></svg>'
        : '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
    }
    themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
  }
  document.querySelectorAll('#settings-form input[name="theme"]').forEach((control) => {
    control.checked = control.value === preference;
  });
  const currentValue = document.getElementById("theme-current-value");
  if (currentValue) currentValue.textContent = preference[0].toUpperCase() + preference.slice(1);
}

function getThemePreference() {
  const preference = localStorage.getItem(STORAGE_KEYS.theme);
  return ["system", "light", "dark"].includes(preference) ? preference : "system";
}

function resolveDarkTheme(preference) {
  return preference === "dark"
    || (preference === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
}

function setThemePreference(preference) {
  if (!["system", "light", "dark"].includes(preference)) {
    throw new Error("Choose system, light, or dark appearance.");
  }
  localStorage.setItem(STORAGE_KEYS.theme, preference);
  applyTheme();
}

function applyAccessibilityPreferences() {
  document.documentElement.classList.toggle("reduce-motion", localStorage.getItem(STORAGE_KEYS.reduceMotion) === "true");
}

function syncSettingsPreferences() {
  const notifications = document.getElementById("swap-notifications");
  if (notifications) notifications.checked = localStorage.getItem(STORAGE_KEYS.swapNotificationsEnabled) !== "false";
  const reduceMotion = document.getElementById("reduce-motion");
  if (reduceMotion) reduceMotion.checked = localStorage.getItem(STORAGE_KEYS.reduceMotion) === "true";
  applyTheme();
  applyAccessibilityPreferences();
}

if (themeToggle) {
  applyTheme();

  themeToggle.addEventListener("click", () => {
    setThemePreference(resolveDarkTheme(getThemePreference()) ? "light" : "dark");
  });
}

window.SkillexApplyTheme = applyTheme;
const systemThemeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
if (systemThemeQuery && !window.__SKILLEX_SYSTEM_THEME_LISTENER) {
  window.__SKILLEX_SYSTEM_THEME_LISTENER = true;
  systemThemeQuery.addEventListener("change", () => {
    if (getThemePreference() === "system") window.SkillexApplyTheme?.();
  });
}

if (navToggle && navLinks) {
  navToggle.addEventListener("click", () => {
    navLinks.classList.toggle("open");
    const expanded = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!expanded));
  });

  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
    });
  });
}

function ensureProtectedAccess() {
  const route = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  const page = route.pathname.split("/").pop() || window.location.pathname.split("/").pop();
  const protectedPages = ["dashboard.html", "profile.html", "saved-skills.html", "messages.html"];
  if (protectedPages.includes(page) && !getCurrentUser()) {
    requireMemberSignIn(page.replace(".html", ""), getCurrentRoutePath(), "replace");
    return false;
  }
  if (page === "login.html" && getCurrentUser()) {
    navigateTo("dashboard.html", "replace");
    return false;
  }
  return true;
}

function showLoginRequirementNotice() {
  const route = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  const params = route.searchParams;
  if (params.get("reason") !== "member-access") return;

  const notice = document.getElementById("login-required-notice");
  if (!notice) return;
  const featureLabels = {
    dashboard: "your dashboard",
    profile: "your profile",
    "saved-skills": "your saved skills",
    messages: "your messages",
    "save-skill": "save skills",
    "peer-matches": "peer matches",
    "skill-progress": "save your learning progress"
  };
  const feature = params.get("feature");
  const destination = featureLabels[feature] || "this member feature";
  notice.textContent = `A Skillex member account is required to access ${destination}. Log in below, or request an invitation from the membership panel.`;
  notice.hidden = false;
}

function getPostLoginDestination() {
  const route = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  const returnTo = route.searchParams.get("returnTo");
  if (!returnTo) return "dashboard.html";

  const allowedPages = new Set([
    "browse.html",
    "communities.html",
    "dashboard.html",
    "messages.html",
    "profile.html",
    "saved-skills.html",
    "skill.html",
    "swap.html"
  ]);
  let target;
  try {
    target = new URL(returnTo, window.location.origin);
  } catch (error) {
    console.error("Could not restore the page requested before login:", error);
    return "dashboard.html";
  }
  const page = target.pathname.slice(1);
  if (target.origin !== window.location.origin || target.pathname !== `/${page}` || !allowedPages.has(page)) {
    return "dashboard.html";
  }
  return `${page}${target.search}${target.hash}`;
}

function attachBrowseInteractions() {
  const searchInput = document.querySelector(".skill-search");
  const browseGrid = document.querySelector(".browse-grid");
  const learningPanel = document.querySelector(".learning-panel__content");
  const filterTags = document.querySelectorAll(".filter-tag");
  const mentorPanel = document.querySelector(".mentor-panel");
  let activeFilter = "all";
  const routeUrl = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  const initialSearch = routeUrl.searchParams.get("q") || "";
  if (searchInput && initialSearch) searchInput.value = initialSearch;

  function renderPeerMatchPrompt() {
    if (!mentorPanel) return;
    mentorPanel.innerHTML = getCurrentUser()
      ? `<h3>Find peer matches</h3><p>Use your profile skills to connect with real Skillex members through Skill Swap.</p><a href="swap.html" class="btn btn-small">Open Skill Swap</a>`
      : `<h3>Find peer matches</h3><p>Sign in and add your skills to discover real Skillex members with shared interests.</p><a href="${getLoginRequiredPath("peer-matches", "browse.html")}" class="btn btn-small">Login to find peers</a>`;
  }

  function renderCatalogCards() {
    if (!browseGrid) return;

    const savedSkills = new Set(getSavedSkills());
    browseGrid.innerHTML = skillCatalog.map((skill, index) => {
      const progress = getSkillProgress(skill.id);
      const isSaved = savedSkills.has(skill.id);
      const actionLabel = getSkillBrowseActionLabel(progress, getSkillProgressPercent(skill.id));
      return `
        <article class="skill-card" data-card-tone="${getCatalogueCardTone(index)}" data-skill-id="${skill.id}" data-category="${skill.category}" data-title="${skill.title}">
          <div class="skill-card__top">
            <h3>${skill.title}</h3>
            <span class="pill">${skill.level}</span>
          </div>
          <p>${skill.description}</p>
          <div class="skill-card__actions">
            <button class="btn btn-small learn-btn" type="button">${actionLabel}</button>
            <button class="btn btn-secondary btn-small save-btn${isSaved ? " is-saved" : ""}" type="button" aria-pressed="${isSaved}">${isSaved ? "Saved" : "Save for later"}</button>
          </div>
        </article>
      `;
    }).join("");
    browseGrid.setAttribute("aria-busy", "false");

    browseGrid.querySelectorAll(".skill-card").forEach((card) => {
      const skillId = card.dataset.skillId;
      const skill = getSkillById(skillId);
      const searchText = `${skill?.title || ""} ${skill?.category || ""} ${skill?.description || ""} ${(skill?.objectives || []).join(" ")} ${(skill?.lessons || []).join(" ")}`.toLowerCase();
      card.dataset.searchText = searchText;

      const learnButton = card.querySelector(".learn-btn");
      const saveButton = card.querySelector(".save-btn");

      learnButton?.addEventListener("click", () => {
        addRecentlyViewed(skillId);
        navigateTo(getSkillLearningHref(skill));
      });

      card.addEventListener("click", (event) => {
        if (event.target.closest("button")) return;
        addRecentlyViewed(skillId);
        navigateTo(getSkillLearningHref(skill));
      });

      saveButton?.addEventListener("click", (event) => {
        event.stopPropagation();
        const currentUser = getCurrentUser();

        if (!currentUser) {
          requireMemberSignIn("save-skill");
          return;
        }

        const saved = new Set(getSavedSkills());
        const isSaved = saved.has(skillId);
        if (isSaved) saved.delete(skillId);
        else saved.add(skillId);
        saveSavedSkills([...saved]);
        saveButton.textContent = isSaved ? "Save for later" : "Saved";
        saveButton.setAttribute("aria-pressed", String(!isSaved));
        saveButton.classList.toggle("is-saved", !isSaved);
        if (learningPanel) {
          const title = card.dataset.title || "Skill";
          learningPanel.innerHTML = isSaved
            ? `<h3>${escapeHTML(title)} removed from saved skills</h3><p>You can save it again whenever you like.</p>`
            : `<h3>${escapeHTML(title)} saved</h3><p>You can revisit it anytime from your dashboard or saved skills page.</p>`;
        }
      });
    });

    applyFilters();
  }

  function applyFilters() {
    const skillCards = browseGrid ? browseGrid.querySelectorAll(".skill-card") : [];
    const searchValue = searchInput?.value.toLowerCase().trim() || "";

    skillCards.forEach((card) => {
      const category = card.dataset.category || "";
      const searchText = card.dataset.searchText || "";
      const matchesSearch = searchText.includes(searchValue);
      const matchesCategory = activeFilter === "all" || category === activeFilter;
      card.classList.toggle("is-hidden", !(matchesSearch && matchesCategory));
    });

    if (learningPanel) {
      if (!searchValue) {
        learningPanel.innerHTML = `<h3>Learning path</h3><p>Select a skill to see a short, actionable path for learning it.</p>`;
      } else {
        const matches = [];
        skillCatalog.forEach((s) => {
          const lessons = s.curriculum ? Object.values(s.curriculum).flat() : s.lessonDetails || s.lessons || [];
          lessons.forEach((l) => {
            const title = l.title || l;
            const text = `${s.title} ${title} ${s.category} ${s.description || ""}`.toLowerCase();
            if (text.includes(searchValue)) {
              matches.push({ skillId: s.id, skillTitle: s.title, lessonTitle: title });
            }
          });
        });

        if (matches.length) {
          learningPanel.innerHTML = `
            <h3>Quick results</h3>
            <div class="quick-results">
              ${matches.slice(0, 6).map((match) => `<div class="quick-item"><a href="skill.html?skill=${match.skillId}&lesson=${encodeURIComponent(match.lessonTitle)}">${match.skillTitle} - ${match.lessonTitle}</a></div>`).join("")}
            </div>
          `;
        } else {
          learningPanel.innerHTML = `<h3>No direct lesson matches</h3><p>Try broader keywords or browse by category.</p>`;
        }
      }
    }
  }

  window.SkillexRefreshBrowse = renderCatalogCards;
  searchInput?.addEventListener("input", applyFilters);

  filterTags.forEach((tag) => {
    tag.addEventListener("click", () => {
      activeFilter = tag.dataset.filter || "all";
      filterTags.forEach((item) => item.classList.toggle("active", item === tag));
      applyFilters();
    });
  });

  renderCatalogCards();
  renderPeerMatchPrompt();
}

function renderDashboard() {
  const profileContainer = document.getElementById("dashboard-profile");
  const savedList = document.getElementById("saved-skills-list");
  const completedList = document.getElementById("completed-lessons-list");
  const progressOverview = document.getElementById("progress-overview");
  const recentList = document.getElementById("recent-skills-list");
  const currentUser = getCurrentUser();

  if (!currentUser) return;

  const timeMap = readStorage(STORAGE_KEYS.timeSpent, {});
  const totalSeconds = Object.values(timeMap).reduce((sum, value) => {
    const seconds = Number(value);
    return sum + (Number.isFinite(seconds) ? Math.max(0, seconds) : 0);
  }, 0);
  const totalMinutes = Math.round(totalSeconds / 60);
  const streak = getLearningStreak();
  const recommendations = computeRecommendations();
  const progressMap = getSkillProgressMap();
  const completedLessons = Object.entries(progressMap).flatMap(([skillId, progress]) => {
    const skill = getSkillById(skillId);
    return (progress.completedLessons || []).map((title) => ({
      skillId,
      skillTitle: skill?.title || skillId,
      title
    }));
  });
  const activeSkills = Object.keys(progressMap).filter((skillId) => {
    const progress = getSkillProgress(skillId);
    return getSkillProgressPercent(skillId) < 100
      && (progress.activeLesson || progress.completedLessons?.length);
  }).length;
  const completedSkills = Object.keys(progressMap).filter((skillId) =>
    getSkillProgressPercent(skillId) === 100).length;
  const savedSkills = getSavedSkills();
  const timeLabel = totalMinutes >= 60
    ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`
    : `${totalMinutes} min`;

  if (profileContainer) {
    const displayName = String(currentUser.name || "Learner").trim() || "Learner";
    const firstName = displayName.split(/\s+/)[0];
    const goals = [currentUser.learnGoals, currentUser.teachGoals]
      .filter(Boolean)
      .map((goal) => String(goal).trim())
      .filter(Boolean);
    profileContainer.innerHTML = `
      <span class="learner-dashboard__avatar" aria-hidden="true">${escapeHTML(displayName.slice(0, 1).toLocaleUpperCase())}</span>
      <div class="learner-dashboard__welcome-copy">
        <p class="eyebrow">Your learning space</p>
        <h2>Welcome back, ${escapeHTML(firstName)}</h2>
        <p>${escapeHTML(currentUser.bio || "Your next step is ready when you are.")}</p>
        ${goals.length ? `<span class="learner-dashboard__focus">${escapeHTML(goals.slice(0, 2).join(" · "))}</span>` : ""}
      </div>
    `;
  }

  const primaryAction = document.getElementById("dashboard-primary-action");
  if (primaryAction) {
    const learningCandidates = [...new Set([
      ...getRecentlyViewed(),
      ...Object.keys(progressMap),
      ...savedSkills
    ])]
      .map((skillId) => getSkillById(skillId))
      .filter((skill) => skill && getSkillProgressPercent(skill.id) < 100);
    const nextSkill = learningCandidates[0];
    if (nextSkill) {
      const progress = getSkillProgress(nextSkill.id);
      primaryAction.href = getSkillLearningHref(nextSkill);
      primaryAction.textContent = progress.activeLesson || progress.completedLessons?.length
        ? "Continue learning"
        : "Start learning";
    }
  }

  const statsEl = document.getElementById("dashboard-stats");
  if (statsEl) {
    const metrics = [
      [completedLessons.length.toLocaleString(), "Lessons completed"],
      [activeSkills.toLocaleString(), "Skills in progress"],
      [timeLabel, "Learning time"],
      [`${streak.toLocaleString()} days`, "Current streak"]
    ];
    statsEl.innerHTML = metrics.map(([value, label]) => `
      <article class="learner-dashboard__stat">
        <strong>${escapeHTML(value)}</strong>
        <span>${escapeHTML(label)}</span>
      </article>
    `).join("");
  }

  if (savedList) {
    if (savedSkills.length) {
      savedList.innerHTML = `
        <div class="rec-list">
          ${savedSkills.slice(0, 4)
            .map((skillId) => {
              const skill = getSkillById(skillId);
              return skill
                ? `<div class="rec-item"><a href="${escapeHTML(getSkillLearningHref(skill))}">${escapeHTML(skill.title)}</a><span class="status-pill">Saved</span></div>`
                : "";
            })
            .join("")}
        </div>
        ${savedSkills.length > 4 ? `<p class="learner-dashboard__more">Plus ${savedSkills.length - 4} more saved skills.</p>` : ""}
      `;
    } else {
      savedList.innerHTML = '<p class="learner-dashboard__empty">Your saved skills will appear here.</p>';
    }
  }

  if (completedList) {
    if (completedLessons.length) {
      completedList.innerHTML = `
        <div class="lesson-list">
          ${completedLessons.slice(-4).reverse().map((lesson) => `
            <a class="learner-dashboard__completed-item" href="skill.html?skill=${encodeURIComponent(lesson.skillId)}">
              <span><strong>${escapeHTML(lesson.title)}</strong><small>${escapeHTML(lesson.skillTitle)}</small></span>
              <span class="status-pill">Done</span>
            </a>
          `).join("")}
        </div>
      `;
    } else {
      completedList.innerHTML = '<p class="learner-dashboard__empty">Finish a lesson and your progress will show up here.</p>';
    }
  }

  if (progressOverview) {
    const trackedSkillIds = new Set([...savedSkills, ...Object.keys(progressMap)]);
    const lessonCounts = [...trackedSkillIds].map((skillId) => {
      const skill = getSkillById(skillId);
      if (!skill) return { total: 0, completed: 0 };
      const completedTitles = new Set(getSkillProgress(skillId).completedLessons || []);
      return {
        total: skill.lessons.length,
        completed: skill.lessons.filter((title) => completedTitles.has(title)).length
      };
    });
    const completedLessons = lessonCounts.reduce((sum, entry) => sum + entry.completed, 0);
    const totalLessons = lessonCounts.reduce((sum, entry) => sum + entry.total, 0);
    const percent = totalLessons ? Math.round((completedLessons / totalLessons) * 100) : 0;

    progressOverview.innerHTML = `
      <div class="learner-dashboard__progress-summary">
        <strong>${percent}%</strong>
        <span>overall completion</span>
      </div>
      <div class="learner-dashboard__progress-track" role="progressbar" aria-label="Overall course completion"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
        <span style="width:${percent}%"></span>
      </div>
      <div class="learner-dashboard__progress-meta">
        <span>${completedLessons.toLocaleString()} of ${totalLessons.toLocaleString()} lessons</span>
        <span>${trackedSkillIds.size.toLocaleString()} skills tracked</span>
      </div>
    `;
  }

  if (recentList) {
    const recent = getRecentlyViewed();
    const recentSkills = recent.map((skillId) => getSkillById(skillId)).filter(Boolean);
    if (recentSkills.length) {
      const savedSkillIds = new Set(savedSkills);
      recentList.innerHTML = `
        <div class="rec-list">
          ${recentSkills.slice(0, 3)
            .map((skill) => {
              const actionLabel = getSkillBrowseActionLabel(
                getSkillProgress(skill.id),
                getSkillProgressPercent(skill.id)
              );
              const status = actionLabel === "Start learning" && savedSkillIds.has(skill.id)
                ? "Saved"
                : actionLabel === "Start learning"
                  ? "Explore"
                  : actionLabel;
              return `<div class="rec-item"><a href="${escapeHTML(getSkillLearningHref(skill))}">${escapeHTML(skill.title)}</a><span class="status-pill">${escapeHTML(status)}</span></div>`;
            })
            .join("")}
        </div>
      `;
    } else {
      recentList.innerHTML = '<p class="learner-dashboard__empty">Open a course to find it here next time.</p>';
    }
  }

  const recEl = document.getElementById('dashboard-recommendations');
  if (recEl) {
    recEl.innerHTML = recommendations.length
      ? `<div class="rec-list">${recommendations.slice(0, 4).map((skill) => `<div class="rec-item"><a href="skill.html?skill=${encodeURIComponent(skill.id)}">${escapeHTML(skill.title)}</a></div>`).join("")}</div>`
      : '<p class="learner-dashboard__empty">Explore a few skills to get recommendations picked for you.</p>';
  }
}

function renderSavedSkillsPage() {
  const container = document.getElementById("saved-skill-list");
  if (!container) return;

  const savedSkills = getSavedSkills();
  if (!savedSkills.length) {
    container.innerHTML = '<p class="auth-link">No saved skills yet. Visit the browse page and save a topic to build your list.</p>';
    return;
  }

  container.innerHTML = savedSkills
    .map((skillId) => {
      const skill = getSkillById(skillId);
      if (!skill) return "";
      return `
        <article class="skill-card">
          <h3>${skill.title}</h3>
          <p>${skill.description}</p>
          <p><strong>Level:</strong> ${skill.level}</p>
          <div class="skill-card__actions">
            <a href="skill.html?skill=${skill.id}" class="btn btn-small">Continue</a>
            <button class="btn btn-secondary btn-small" type="button" data-remove-skill="${skill.id}">Remove</button>
          </div>
        </article>
      `;
    })
    .join("");

  container.querySelectorAll('[data-remove-skill]').forEach((button) => {
    button.addEventListener("click", () => {
      const skillId = button.getAttribute("data-remove-skill");
      const updated = getSavedSkills().filter((id) => id !== skillId);
      saveSavedSkills(updated);
      renderSavedSkillsPage();
    });
  });
}

function updateSkillPageMetadata(skill) {
  const canonicalUrl = new URL("/skill.html", window.location.origin);
  canonicalUrl.searchParams.set("skill", skill.id);
  const title = `Skillex | Learn ${skill.title}`;
  const description = `${skill.description} Follow practical lessons and build a project on Skillex.`;
  const canonical = document.querySelector('link[rel="canonical"]');

  document.title = title;
  if (canonical) canonical.href = canonicalUrl.href;

  [
    ['meta[name="description"]', description],
    ['meta[property="og:title"]', title],
    ['meta[property="og:description"]', description],
    ['meta[property="og:url"]', canonicalUrl.href],
    ['meta[name="twitter:title"]', title],
    ['meta[name="twitter:description"]', description]
  ].forEach(([selector, content]) => {
    const element = document.querySelector(selector);
    if (element) element.setAttribute("content", content);
  });
}

function renderSkillDetailPage() {
  const detailContainer = document.getElementById("skill-detail");
  if (!detailContainer) return;
  const lessonList = document.getElementById("lesson-list");
  const courseOverview = document.getElementById("course-overview");
  const lessonView = document.getElementById("lesson-view");
  const notesBox = document.getElementById("notes-box");
  const params = new URLSearchParams(window.SKILLEX_ROUTE_URL?.search || window.location.search);
  const skillId = params.get("skill") || "html-css";
  const skill = getSkillById(skillId);

  if (!skill) {
    if (detailContainer) detailContainer.innerHTML = '<h2>Skill not found</h2>';
    return;
  }

  updateSkillPageMetadata(skill);
  addRecentlyViewed(skill.id);

  const progress = getSkillProgress(skill.id);
  const progressPercent = getSkillProgressPercent(skill.id);
  const curriculumSections = getSkillCurriculumSections(skill);
  const courseLessons = curriculumSections.flatMap(([level, lessons]) =>
    lessons.map((lesson) => ({
      ...lesson,
      level: level.charAt(0).toUpperCase() + level.slice(1),
    }))
  );
  const courseUnits = groupLessonsIntoUnits(courseLessons);

  if (!progress.activeLesson && courseLessons.length) {
    saveSkillProgress(skill.id, { activeLesson: courseLessons[0].title });
  }

  if (detailContainer) {
    detailContainer.innerHTML = `
      <p class="eyebrow">${skill.category}</p>
      <h2>${skill.title}</h2>
      <p class="detail-intro">${skill.intro || skill.description}</p>
      <div class="detail-meta">
        <span class="meta-pill"><strong>Level:</strong> ${skill.level}</span>
        <span class="meta-pill"><strong>Estimated time:</strong> ${skill.time}</span>
      </div>
      <p><strong>Outcome:</strong> ${skill.outcome}</p>
      <p><strong>Current progress:</strong> ${progressPercent}%</p>
      <div class="progress-bar"><span style="width:${progressPercent}%"></span></div>
      <p class="active-lesson">Current lesson: <strong>${progress.activeLesson || courseLessons[0]?.title || skill.lessons[0]}</strong></p>
      <h3>Course roadmap</h3>
      <ol class="roadmap-list">${(skill.roadmap || []).map((step) => `<li>${step}</li>`).join("")}</ol>
      <p class="course-unit-count">${courseUnits.length} learning units · ${courseLessons.length} authored topics</p>
      <h3>Projects you will build</h3>
      <ul class="course-project-list">${(skill.projects || skill.practice || []).map((item) => `<li>${item}</li>`).join("")}</ul>
      <div class="detail-actions">
        <button class="btn" id="start-learning-btn" type="button">${progress.activeLesson ? "Resume learning" : "Start learning"}</button>
        <a class="btn btn-secondary" href="swap.html">Learn from students</a>
        <button class="btn btn-tertiary" id="save-skill-btn" type="button">Save skill</button>
      </div>
    `;

    document.getElementById("start-learning-btn")?.addEventListener("click", () => {
      const currentLesson = progress.activeLesson || courseLessons[0]?.title || skill.lessons[0];
      lessonViewActive = true;
      suppressAutoLesson = false;
      saveSkillProgress(skill.id, { activeLesson: currentLesson });
      renderSkillDetailPage();
    });

    document.getElementById("save-skill-btn")?.addEventListener("click", () => {
      const currentUser = getCurrentUser();
      if (!currentUser) {
        requireMemberSignIn("save-skill");
        return;
      }
      const saved = getSavedSkills();
      if (!saved.includes(skill.id)) {
        saved.push(skill.id);
        saveSavedSkills(saved);
      }
      renderSkillDetailPage();
    });
  }

  // If a lesson query param is present, open that lesson immediately.
  // Only do this once (on first load) - otherwise every re-render (e.g.
  // after clicking Next Lesson) would re-read the same stale URL param
  // and snap the view back to it, undoing in-page navigation.
  const lessonParam = params.get('lesson');
  if (lessonParam && !lessonParamApplied) {
    lessonParamApplied = true;
    lessonViewActive = true;
    suppressAutoLesson = false;
    saveSkillProgress(skill.id, { activeLesson: lessonParam });
  } else if (progress.activeLesson && !suppressAutoLesson) {
    lessonViewActive = true;
  }

  const activeLessonTitle = getSkillProgress(skill.id).activeLesson;
  if (courseOverview) courseOverview.hidden = false;
  if (detailContainer) detailContainer.hidden = lessonViewActive;
  if (lessonView) lessonView.hidden = !lessonViewActive;
  if (lessonViewActive && activeLessonTitle) renderLessonContent(skill, activeLessonTitle);

  if (lessonList) {
    const lessonEntries = courseLessons.length ? courseLessons : skill.lessonDetails || skill.lessons.map((lesson) => ({ title: lesson, description: "Continue building practical experience with this lesson." }));
    const units = groupLessonsIntoUnits(lessonEntries);
    lessonList.innerHTML = units
      .map((unit) => {
        const completedTopics = unit.lessons.filter((lesson) => progress.completedLessons?.includes(lesson.title)).length;
        const isComplete = completedTopics === unit.lessons.length;
        const isActive = unit.lessons.some((lesson) => lesson.title === progress.activeLesson);
        const isExpanded = isActive || unit.number === 1;
        const nextLesson = unit.lessons.find((lesson) => !progress.completedLessons?.includes(lesson.title)) || unit.lessons[0];
        const topicSummary = unit.lessons.map((lesson) => lesson.title).join(" · ");
        return `
          <article class="course-unit ${isComplete ? "is-complete" : ""} ${isActive ? "is-active" : ""}">
            <div class="course-unit__header">
              <button class="course-unit__open" data-unit-open="${unit.number}" type="button">
                <span class="lesson-item__number">${String(unit.number).padStart(2, "0")}</span>
                <span class="lesson-item__copy"><strong>Unit ${unit.number} · ${escapeHTML(unit.title)}</strong><small>${unit.lessons.length} ${unit.lessons.length === 1 ? "topic" : "topics"}: ${escapeHTML(topicSummary)}</small></span>
                <span class="lesson-item__status">${isComplete ? "Complete" : `${completedTopics} of ${unit.lessons.length} done`}</span>
              </button>
              <button class="course-unit__toggle" type="button" aria-expanded="${isExpanded}" aria-controls="course-unit-topics-${escapeHTML(skill.id)}-${unit.number}">${isExpanded ? "Hide topics" : "Show topics"}</button>
            </div>
            <div class="course-unit__topics" id="course-unit-topics-${escapeHTML(skill.id)}-${unit.number}" ${isExpanded ? "" : "hidden"}>
              ${unit.lessons.map((lesson, index) => {
                const isCompleted = progress.completedLessons?.includes(lesson.title);
                const isTopicActive = progress.activeLesson === lesson.title;
                return `<div class="lesson-item ${isCompleted ? "is-complete" : ""}">
                  <button class="lesson-link" data-lesson="${escapeHTML(lesson.title)}" type="button" ${isTopicActive ? 'aria-current="step"' : ""}>
                    <span class="lesson-item__number">${String(index + 1).padStart(2, "0")}</span>
                    <span class="lesson-item__copy"><strong>${escapeHTML(lesson.title)}</strong><small>${escapeHTML(lesson.description || lesson.level || "Guided topic")}</small></span>
                    <span class="lesson-item__status">${isCompleted ? "Complete" : isTopicActive ? "Continue" : "Start"}</span>
                  </button>
                </div>`;
              }).join("")}
            </div>
          </article>
        `;
      })
      .join("");

    lessonList.querySelectorAll("[data-unit-open]").forEach((button) => {
      button.addEventListener("click", () => {
        const unit = units.find((entry) => entry.number === Number(button.dataset.unitOpen));
        const targetLesson = unit?.lessons.find((lesson) => !getSkillProgress(skill.id).completedLessons?.includes(lesson.title))
          || unit?.lessons[0];
        if (!targetLesson) return;
        lessonViewActive = true;
        suppressAutoLesson = false;
        saveSkillProgress(skill.id, { activeLesson: targetLesson.title });
        renderSkillDetailPage();
      });
    });

    lessonList.querySelectorAll(".course-unit__toggle").forEach((button) => {
      button.addEventListener("click", () => {
        const expanded = button.getAttribute("aria-expanded") === "true";
        const topics = document.getElementById(button.getAttribute("aria-controls"));
        if (!topics) return;
        button.setAttribute("aria-expanded", String(!expanded));
        button.textContent = expanded ? "Show topics" : "Hide topics";
        topics.hidden = expanded;
      });
    });

    lessonList.querySelectorAll('.lesson-link').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lessonTitle = btn.getAttribute('data-lesson');
        lessonViewActive = true;
        suppressAutoLesson = false;
        saveSkillProgress(skill.id, { activeLesson: lessonTitle });
        renderSkillDetailPage();
      });
    });
  }

  if (notesBox) {
    notesBox.value = progress.notes || "";
    notesBox.addEventListener("input", (event) => {
      saveSkillProgress(skill.id, { notes: event.target.value });
    });
  }

}

function showCourseOverview() {
  lessonViewActive = false;
  suppressAutoLesson = true;
  renderSkillDetailPage();
  document.getElementById("course-overview")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

lessonRenderer = window.SkillSwapLearningUI?.createLessonRenderer({
  getSkillById,
  getSkillLessonEntries,
  groupLessonsIntoUnits,
  getSkillCurriculumSections,
  getSkillProgress,
  saveSkillProgress,
  isLessonBookmarked,
  toggleLessonBookmark,
  addTimeSpent,
  renderSkillDetailPage,
  showCourseOverview,
  escapeHTML,
  defaultCodeFor
});

async function handleLoginSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const email = formData.get("email")?.toString().trim() || "";
  const password = formData.get("password")?.toString() || "";
  const status = document.getElementById("login-status");
  const submit = form.querySelector('button[type="submit"]');
  if (!form.checkValidity()) {
    const credentialInputs = [...form.querySelectorAll('input[name="email"], input[name="password"]')];
    const invalidInputs = credentialInputs.filter((input) => !input.validity.valid);
    setLoginCredentialInvalidState(form, false);
    invalidInputs.forEach((input) => input.setAttribute("aria-invalid", "true"));
    form.classList.remove("is-invalid");
    void form.offsetWidth;
    form.classList.add("is-invalid");
    const emailInput = form.querySelector('input[name="email"]');
    const passwordInput = form.querySelector('input[name="password"]');
    const missingEmail = invalidInputs.includes(emailInput);
    const missingPassword = invalidInputs.includes(passwordInput);
    if (status) {
      status.className = "form-status is-error";
      if (missingEmail && missingPassword) status.textContent = "Enter your email address and password.";
      else if (missingEmail) {
        status.textContent = emailInput.validity.typeMismatch
          ? "Enter the email address in the highlighted field."
          : "Enter your email address.";
      } else {
        status.textContent = "Enter your password.";
      }
    }
    (missingEmail ? emailInput : passwordInput)?.focus();
    return;
  }
  setLoginCredentialInvalidState(form, false);
  if (submit) submit.disabled = true;
  try {
    const result = await backend.signIn(email, password);
    const profile = await backend.loadProfile(result.user, skillCatalog);
    saveCurrentUser(profile);
    await hydrateUserData(profile.id);
    savePendingToast("Welcome back. You are now signed in.", "success");
    navigateTo(getPostLoginDestination());
  } catch (error) {
    const message = getUserFacingError(error, "Unable to log in. Please check your details and try again.");
    if (/invalid login credentials|invalid email or password/i.test(error?.message || "")) {
      setLoginCredentialInvalidState(form, true);
      if (status) {
        status.className = "form-status is-error";
        status.textContent = "The email or password is incorrect. Check the highlighted fields.";
      }
    } else {
      setLoginCredentialInvalidState(form, false);
      if (status) {
        status.className = "form-status";
        status.textContent = message;
      }
    }
    showToast(message, "error");
  } finally {
    if (submit) submit.disabled = false;
  }
}

function setLoginCredentialInvalidState(form, invalid) {
  form.querySelectorAll('input[name="email"], input[name="password"]').forEach((input) => {
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  });
  form.classList.remove("is-invalid");
  if (invalid) {
    void form.offsetWidth;
    form.classList.add("is-invalid");
  }
}

function attachPasswordVisibility() {
  document.querySelectorAll("[data-password-visibility]").forEach((toggle) => {
    if (toggle.dataset.passwordVisibilityBound === "true") return;
    const input = document.getElementById(toggle.getAttribute("aria-controls") || "");
    if (!input || input.type !== "password") return;

    toggle.dataset.passwordVisibilityBound = "true";
    toggle.addEventListener("click", () => {
      const shouldShow = input.type === "password";
      input.type = shouldShow ? "text" : "password";
      toggle.textContent = shouldShow ? "Hide" : "Show";
      toggle.setAttribute("aria-label", `${shouldShow ? "Hide" : "Show"} password`);
      toggle.setAttribute("aria-pressed", String(shouldShow));
    });
  });
}

function getConfirmedPassword(formData) {
  const password = formData.get("newPassword")?.toString() || "";
  const confirmation = formData.get("confirmPassword")?.toString() || "";
  if (password.length < 8) throw new Error("Choose a password with at least 8 characters.");
  if (password.length > 128) throw new Error("Choose a password with no more than 128 characters.");
  if (password !== confirmation) throw new Error("The new passwords do not match.");
  return password;
}

function getPasswordResetRedirectUrl() {
  return new URL("/reset-password.html", window.location.origin).href;
}

function getInvitationSetupRoute(session, callbackUrl, currentPage) {
  const requestId = session?.user?.user_metadata?.access_request_id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId || "")
    || currentPage === "complete-profile.html") return "";

  const url = new URL(callbackUrl);
  const params = new URLSearchParams(url.search);
  new URLSearchParams(url.hash.slice(1)).forEach((value, key) => params.set(key, value));
  const callbackType = params.get("type");
  const isAuthCallback = ["access_token", "refresh_token", "code", "token_hash"]
    .some((key) => params.has(key));
  if (callbackType && callbackType !== "invite") return "";
  if (callbackType !== "invite" && !isAuthCallback) return "";

  return `complete-profile.html?requestId=${encodeURIComponent(requestId)}`;
}

async function handleForgotPasswordSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const email = new FormData(form).get("email")?.toString().trim() || "";
  const status = document.getElementById("forgot-password-status");
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    await backend.sendPasswordReset(email, getPasswordResetRedirectUrl());
    const message = "If an account exists for that email, a secure reset link is on its way. Check your inbox and spam folder.";
    if (status) status.textContent = message;
    showToast(message, "success", 7000);
    form.reset();
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't send a reset link. Please try again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleResetPasswordSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const status = document.getElementById("reset-password-status");
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const session = await backend.getSession();
    if (!session) throw new Error("Open the latest password-reset email link first, or request a new one.");
    const password = getConfirmedPassword(new FormData(form));
    await backend.updatePassword(password);
    savePendingToast("Your password has been updated.", "success");
    navigateTo("dashboard.html");
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't update your password. Request a new reset link and try again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleInvitationCompleteSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const status = document.getElementById("complete-invitation-status");
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const session = await backend.getSession();
    if (!session) {
      throw new Error("Open the latest Skillex invitation link first, or request a new invitation.");
    }
    const currentUser = getCurrentUser() || {
      id: session.user.id,
      email: session.user.email || "",
      name: session.user.user_metadata?.display_name || session.user.email?.split("@")[0] || "Learner",
      bio: "",
      learnGoals: "",
      teachGoals: ""
    };
    const name = formData.get("name")?.toString().trim() || "";
    if (!name) throw new Error("Enter your profile name to finish setting up your account.");
    const password = getConfirmedPassword(formData);
    const routeUrl = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
    const requestId = new URLSearchParams(routeUrl.search).get("requestId")
      || session.user.user_metadata?.access_request_id;
    if (!requestId) throw new Error("This invitation link is missing its access request. Open the latest invite email again.");
    const result = await backend.updateProfile(session.user, {
      name,
      email: session.user.email || currentUser.email,
      bio: currentUser.bio || "",
      learnGoals: currentUser.learnGoals || "",
      teachGoals: currentUser.teachGoals || ""
    }, skillCatalog);
    saveCurrentUser(result.profile);
    await backend.updatePassword(password);
    await callAccessRequestFunction({
      method: "POST",
      body: { action: "complete", requestId },
      accessToken: session.access_token
    });
    savePendingToast("Your Skillex account is ready.", "success");
    navigateTo("dashboard.html");
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't complete account setup. Please try the invitation link again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleSettingsPasswordSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const status = document.getElementById("password-change-status");
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const currentUser = getCurrentUser();
    const currentPassword = formData.get("currentPassword")?.toString() || "";
    if (!currentUser?.email) throw new Error("Log in again before changing your password.");
    if (!currentPassword) throw new Error("Enter your current password to continue.");
    const password = getConfirmedPassword(formData);
    await backend.signIn(currentUser.email, currentPassword);
    await backend.updatePassword(password);
    form.reset();
    if (status) status.textContent = "Your password has been changed.";
    showToast("Your password has been changed.", "success");
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't change your password. Check your current password and try again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleSettingsPasswordReset() {
  const status = document.getElementById("password-change-status");
  const button = document.getElementById("settings-reset-password");
  try {
    const currentUser = getCurrentUser();
    if (!currentUser?.email) throw new Error("Log in again before requesting a password reset.");
    if (button) button.disabled = true;
    await backend.sendPasswordReset(currentUser.email, getPasswordResetRedirectUrl());
    const message = "If your account email can receive mail, a secure password-reset link is on its way.";
    if (status) status.textContent = message;
    showToast(message, "success", 7000);
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't send a reset link. Please try again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
  } finally {
    if (button) button.disabled = false;
  }
}

function clearDeletedAccountLocalData(user) {
  saveCurrentUser(null);
  [
    STORAGE_KEYS.savedSkills,
    STORAGE_KEYS.progress,
    STORAGE_KEYS.recentSkills,
    STORAGE_KEYS.savedLessons,
    STORAGE_KEYS.timeSpent,
    STORAGE_KEYS.swapRequests,
    STORAGE_KEYS.communities,
    ACCESS_REQUEST_STORAGE_KEY,
    ACCESS_REQUEST_EMAIL_KEY
  ].forEach((key) => localStorage.removeItem(key));
  if (user?.id) localStorage.removeItem(`${STORAGE_KEYS.swapNotifications}:${user.id}`);

  const users = getUsers();
  if (Array.isArray(users)) {
    saveUsers(users.filter((entry) => entry.email?.toLowerCase() !== user?.email?.toLowerCase()));
  }
}

async function handleDeleteAccountSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const status = document.getElementById("delete-account-status");
  const submit = document.getElementById("delete-account-confirm");
  if (submit) submit.disabled = true;

  try {
    const user = getCurrentUser();
    const password = formData.get("password")?.toString() || "";
    const confirmation = formData.get("confirmation")?.toString() || "";
    if (!user?.id || !user.email) throw new Error("Log in again before deleting your account.");
    if (!password) throw new Error("Enter your current password to continue.");
    if (confirmation !== "DELETE") throw new Error("Type DELETE exactly to confirm account deletion.");

    const result = await backend.deleteAccount(password, user.id);
    clearDeletedAccountLocalData(user);
    const warning = result.warnings?.length
      ? " Your account was deleted, but some associated files could not be removed. Contact the Skillex team."
      : "";
    savePendingToast(`Your Skillex account was deleted.${warning}`, result.warnings?.length ? "error" : "success");
    navigateTo("login.html");
  } catch (error) {
    const message = getUserFacingError(error, "We couldn't delete your account. Check your password and try again.");
    if (status) status.textContent = message;
    showToast(message, "error", 7000);
    if (submit) submit.disabled = false;
  }
}

function getFormDraftKey(form) {
  return `skillex-form-draft:${form.name || form.id}`;
}

function saveFormDraft(form) {
  const draft = {};
  [...form.elements].forEach((field) => {
    if (!field.name || field.name === "bot-field"
      || ["hidden", "password", "file", "submit", "button"].includes(field.type)) return;
    draft[field.name] = field.type === "checkbox" || field.type === "radio"
      ? { checked: field.checked, value: field.value }
      : { value: field.value };
  });
  try {
    sessionStorage.setItem(getFormDraftKey(form), JSON.stringify(draft));
  } catch (error) {
    console.error("Could not save Skillex form draft:", error);
    showBackendStatus("Your form is still available, but this browser could not save a draft while you visit another page.");
  }
}

function restoreFormDraft(form) {
  const key = getFormDraftKey(form);
  try {
    const saved = sessionStorage.getItem(key);
    if (!saved) return;
    const draft = JSON.parse(saved);
    [...form.elements].forEach((field) => {
      if (!field.name || !draft[field.name]) return;
      const value = draft[field.name];
      if (field.type === "checkbox" || field.type === "radio") {
        field.checked = value.checked === true && value.value === field.value;
      } else if (field.type !== "password" && field.type !== "file") {
        field.value = value.value ?? "";
      }
    });
  } catch (error) {
    console.error("Could not restore Skillex form draft:", error);
    showBackendStatus("We couldn't restore your saved form draft. Your form is still available to fill in again.");
  }
}

function clearFormDraft(form) {
  try {
    sessionStorage.removeItem(getFormDraftKey(form));
  } catch (error) {
    console.error("Could not clear the sent Skillex form draft:", error);
    showBackendStatus("Your form was sent, but this browser could not clear its saved draft.");
  }
}

function attachFormDrafts() {
  const form = document.getElementById("access-request-form");
  if (!form || form.dataset.draftAttached) return;
  form.dataset.draftAttached = "true";
  restoreFormDraft(form);
  form.addEventListener("input", () => saveFormDraft(form));
  form.addEventListener("change", () => saveFormDraft(form));
}

function getStoredAccessRequest() {
  try {
    const stored = localStorage.getItem(ACCESS_REQUEST_STORAGE_KEY);
    if (!stored) return null;
    const request = JSON.parse(stored);
    return request && typeof request.token === "string" && typeof request.email === "string"
      ? request
      : null;
  } catch (error) {
    console.error("Could not read the saved Skillex access request:", error);
    return null;
  }
}

function saveStoredAccessRequest(request) {
  try {
    localStorage.setItem(ACCESS_REQUEST_STORAGE_KEY, JSON.stringify(request));
    localStorage.setItem(ACCESS_REQUEST_EMAIL_KEY, request.email);
  } catch (error) {
    console.error("Could not save the Skillex access request:", error);
    throw new Error("Your browser could not save the private status link. Enable site storage and try again.");
  }
}

function updateAccessRequestNavigation(request = getStoredAccessRequest()) {
  const nav = document.querySelector(".quick-nav__menu");
  if (!nav) return;
  let link = nav.querySelector("[data-access-request-status-link]");
  if (!request?.token || request.status === "sending") {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement("a");
    link.className = "quick-nav__link quick-nav__request-status";
    link.dataset.accessRequestStatusLink = "true";
    nav.insertBefore(link, nav.children[1] || null);
  }
  const statuses = {
    pending: "Verifying",
    approved: "Approved",
    invited: "Invitation sent",
    completed: "Account ready",
    declined: "Request update"
  };
  const statusLabel = statuses[request.status] || "Awaiting invite";
  link.href = `signup.html#request=${encodeURIComponent(request.token)}`;
  link.textContent = request.status === "pending" ? "Verifying" : statusLabel;
  link.setAttribute("aria-label", `Access request status: ${statusLabel}`);
  link.title = `Invite status: ${statusLabel}`;
  const isStatusPage = window.SKILLEX_ROUTE_URL?.pathname.endsWith("/signup.html")
    && window.SKILLEX_ROUTE_URL.hash.includes("request=");
  link.classList.toggle("active", isStatusPage);
  if (isStatusPage) link.setAttribute("aria-current", "page");
  else link.removeAttribute("aria-current");
}

function createAccessRequestToken() {
  if (!window.crypto?.getRandomValues || !window.btoa) {
    throw new Error("This browser cannot create a secure request link. Update your browser and try again.");
  }
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function accessRequestTokenFromUrl() {
  const routeHash = window.SKILLEX_ROUTE_URL?.hash || window.location.hash;
  return new URLSearchParams(routeHash.replace(/^#/, "")).get("request");
}

async function callAccessRequestFunction({ method = "GET", token, body, accessToken } = {}) {
  const url = new URL("/.netlify/functions/access-requests", window.location.origin);
  if (token) url.searchParams.set("token", token);
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(url.href, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  let result;
  try {
    result = await response.json();
  } catch (error) {
    console.error("The Skillex access request service returned an invalid response:", error);
    throw new Error("The access request service returned an invalid response. Please try again later.");
  }
  if (!response.ok) {
    const requestError = new Error(result.error || "The access request service could not complete this operation.");
    requestError.code = result.code || "";
    requestError.status = response.status;
    throw requestError;
  }
  return result;
}

function renderAccessRequestStatus(request, token) {
  const state = document.getElementById("access-request-state");
  const form = document.getElementById("access-request-form");
  if (!state || !form) return;
  const copy = {
    pending: ["Verifying", "Your request is being reviewed", "Your request is submitted for review. If approved, expect an invitation email from Supabase. Accept it, then create your password and complete your profile."],
    approved: ["Approved", "Your request has been approved", "The Skillex team is preparing your Supabase invitation. Watch your inbox; when it arrives, accept it, create a password, and complete your profile."],
    invited: ["Invitation sent", "Your invitation is on its way", "Check your inbox for the Supabase invitation email. Open and accept it, then create your password and complete your profile."],
    completed: ["Account ready", "Your account is ready", "Your invitation has been accepted. You can now sign in to Skillex."],
    declined: ["Request update", "Your request was not approved", "The Skillex team is unable to approve this request at this time."]
  };
  const status = copy[request.status];
  if (!status) throw new Error("The access request has an unrecognized status.");
  form.hidden = true;
  state.hidden = false;
  document.getElementById("access-request-state-badge").textContent = status[0];
  document.getElementById("access-request-state-title").textContent = status[1];
  document.getElementById("access-request-state-message").textContent = status[2];
  document.getElementById("access-request-state-email").textContent = request.email;
  document.getElementById("access-request-updated-email").value = request.email;
  document.getElementById("access-request-share-link").value = `${window.location.origin}/signup.html#request=${encodeURIComponent(token)}`;
  document.getElementById("access-request-login").hidden = !["invited", "completed"].includes(request.status);
  document.getElementById("access-request-login-prompt").hidden = true;
  updateAccessRequestNavigation({ token, email: request.email, status: request.status });
}

async function updateAccessRequestEmail(event) {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button[type="submit"]');
  const status = document.getElementById("access-request-state-status");
  const request = getStoredAccessRequest();
  const email = new FormData(form).get("email")?.toString().trim().toLowerCase() || "";
  if (!request?.token) {
    if (status) status.textContent = "We couldn't find your private request. Submit a new request to continue.";
    return;
  }
  if (button) button.disabled = true;
  if (status) status.textContent = "Updating your request email…";
  try {
    const updated = await callAccessRequestFunction({
      method: "POST",
      body: { action: "update-email", requestToken: request.token, email }
    });
    const saved = { ...request, email: updated.email, status: updated.status, name: updated.name || request.name };
    saveStoredAccessRequest(saved);
    renderAccessRequestStatus(saved, request.token);
    if (status) status.textContent = "Your request email has been updated.";
  } catch (error) {
    if (status) status.textContent = getUserFacingError(error, "We couldn't update your email. Please try again.");
  } finally {
    if (button) button.disabled = false;
  }
}

async function refreshAccessRequestStatus(token = accessRequestTokenFromUrl() || getStoredAccessRequest()?.token) {
  const status = document.getElementById("access-request-state-status");
  const button = document.getElementById("refresh-access-request");
  if (!token) {
    if (status) status.textContent = "Open your private status link to check a request from another device.";
    return;
  }
  if (button) button.disabled = true;
  if (status) status.textContent = "Checking your request status…";
  try {
    const result = await callAccessRequestFunction({ token });
    const saved = { ...getStoredAccessRequest(), token, name: result.name, email: result.email, status: result.status, createdAt: result.createdAt };
    saveStoredAccessRequest(saved);
    renderAccessRequestStatus(result, token);
    if (status) status.textContent = "Your request status is up to date.";
  } catch (error) {
    if (status) status.textContent = getUserFacingError(error, "We couldn't check your request status. Please try again.");
  } finally {
    if (button) button.disabled = false;
  }
}

async function initializeAccessRequestPage() {
  const form = document.getElementById("access-request-form");
  if (!form) return;
  const routeToken = accessRequestTokenFromUrl();
  const saved = getStoredAccessRequest();
  const isNewRequest = new URLSearchParams(window.SKILLEX_ROUTE_URL?.hash.slice(1) || "").has("new-request");
  const token = routeToken || (!isNewRequest && saved?.status && saved.status !== "sending" ? saved.token : null);
  const emailInput = form.elements.namedItem("email");
  const nameInput = form.elements.namedItem("name");
  let savedEmail = "";
  try {
    savedEmail = localStorage.getItem(ACCESS_REQUEST_EMAIL_KEY) || "";
  } catch (error) {
    console.error("Could not read the saved Skillex request email:", error);
  }
  const user = getCurrentUser();
  if (emailInput && !emailInput.value) emailInput.value = savedEmail || user?.email || "";
  if (nameInput && !nameInput.value && user?.name) nameInput.value = user.name;
  document.getElementById("refresh-access-request")
    ?.addEventListener("click", () => refreshAccessRequestStatus(token));
  document.getElementById("access-request-email-form")?.addEventListener("submit", updateAccessRequestEmail);
  document.getElementById("copy-access-request-link")?.addEventListener("click", async () => {
    const linkInput = document.getElementById("access-request-share-link");
    try {
      await navigator.clipboard.writeText(linkInput.value);
      document.getElementById("access-request-state-status").textContent = "Private status link copied.";
    } catch (error) {
      console.error("Could not copy the access request status link:", error);
      linkInput.focus();
      linkInput.select();
      document.getElementById("access-request-state-status").textContent = "Copy is unavailable. Select and copy the status link.";
    }
  });
  document.getElementById("start-another-access-request")?.addEventListener("click", () => navigateTo("signup.html#new-request"));
  if (token) {
    form.hidden = true;
    document.getElementById("access-request-state").hidden = false;
    if (saved?.status && saved.status !== "sending") renderAccessRequestStatus(saved, token);
    await refreshAccessRequestStatus(token);
  }
}

async function handleAccessRequestSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const status = form.querySelector("[data-access-request-status]")
    || document.getElementById("access-request-status");
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const formData = new FormData(form);
    const previousRequest = getStoredAccessRequest();
    const token = previousRequest?.status === "sending" && previousRequest.email === formData.get("email")?.toString().trim().toLowerCase()
      ? previousRequest.token
      : createAccessRequestToken();
    const request = {
      token,
      name: formData.get("name")?.toString().trim() || "",
      email: formData.get("email")?.toString().trim().toLowerCase() || "",
      status: "sending"
    };
    saveStoredAccessRequest(request);
    const result = await callAccessRequestFunction({
      method: "POST",
      body: {
        name: request.name,
        email: request.email,
        consent: formData.get("privacy-and-terms-consent") === "accepted",
        company: formData.get("company")?.toString() || "",
        botField: formData.get("bot-field")?.toString() || "",
        requestToken: token
      }
    });
    if (result.delivery === "email" && result.sent === true) {
      const message = "The request service is unavailable, so we emailed your name and email to the Skillex owner for manual review. This does not create an account or a status link.";
      clearFormDraft(form);
      if (status) {
        status.className = "form-status is-success";
        status.textContent = message;
      }
      showToast(message, "success", 9000);
      return;
    }
    const saved = { ...request, name: result.name || request.name, email: result.email || request.email, status: result.status, createdAt: result.createdAt };
    saveStoredAccessRequest(saved);
    clearFormDraft(form);
    navigateTo(`signup.html#request=${encodeURIComponent(token)}`);
  } catch (error) {
    const deliveryUnavailable = error.code === "ACCESS_REQUEST_DELIVERY_UNAVAILABLE";
    const message = deliveryUnavailable
      ? "Neither the request service nor its automatic email fallback is available. Nothing was sent; your details remain in the form."
      : getUserFacingError(error, "We couldn't send your access request. Please try again.");
    if (status) {
      status.className = "form-status is-error";
      if (deliveryUnavailable) {
        const formData = new FormData(form);
        const name = formData.get("name")?.toString().trim() || "";
        const email = formData.get("email")?.toString().trim() || "";
        const manualRequest = document.createElement("a");
        manualRequest.href = `mailto:aliyujaxuli@gmail.com?subject=${encodeURIComponent("Skillex invitation request")}&body=${encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\nI would like to request access to Skillex.`)}`;
        manualRequest.textContent = "Email the request manually";
        status.replaceChildren(document.createTextNode(`${message} `), manualRequest);
      } else {
        status.textContent = message;
      }
    }
    console.error("Skillex access request was not submitted:", error);
    showToast(deliveryUnavailable ? "Your request wasn't sent. Your details remain in the form." : message, "error", 7000);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const name = formData.get("name")?.toString().trim() || "";
  const email = formData.get("email")?.toString().trim() || "";
  const bio = formData.get("bio")?.toString().trim() || "";
  const status = document.getElementById("profile-status");
  const currentUser = getCurrentUser();

  if (!currentUser) {
    if (status) status.textContent = "Log in before editing your profile.";
    return;
  }
  if (!name || !email) {
    if (status) status.textContent = "Enter your name and a valid email address.";
    return;
  }
  const learnGoals = formData.get("learnGoals")?.toString().trim() || "";
  const teachGoals = formData.get("teachGoals")?.toString().trim() || "";
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const result = await backend.updateProfile(currentUser, {
      name,
      email,
      bio,
      learnGoals,
      teachGoals
    }, skillCatalog);
    saveCurrentUser(result.profile);
    if (status) {
      status.textContent = result.emailChangePending
        ? "Profile saved. Check your inbox to confirm the email address change."
        : "Your profile has been updated.";
    }
    showToast(result.emailChangePending
      ? "Profile saved. Confirm your new email address to finish the change."
      : "Your profile has been updated.", "success");
  } catch (error) {
    const message = getUserFacingError(error, "Unable to update your profile. Please try again.");
    if (status) status.textContent = message;
    showToast(message, "error");
  } finally {
    if (submit) submit.disabled = false;
  }
}

function attachAuthForms() {
  const loginForm = document.getElementById("login-form");
  const forgotPasswordForm = document.getElementById("forgot-password-form");
  const resetPasswordForm = document.getElementById("reset-password-form");
  const completeInvitationForm = document.getElementById("complete-invitation-form");
  const accessRequestForm = document.getElementById("access-request-form");
  const homeAccessRequestForm = document.getElementById("home-access-request-form");
  const profileForm = document.getElementById("profile-form");
  const settingsForm = document.getElementById("settings-form");
  const passwordChangeForm = document.getElementById("password-change-form");
  const logoutButton = document.getElementById("logout-btn");

  loginForm?.addEventListener("submit", handleLoginSubmit);
  loginForm?.addEventListener("input", (event) => {
    if (!event.target.matches('input[name="email"], input[name="password"]')) return;
    setLoginCredentialInvalidState(loginForm, false);
    const status = document.getElementById("login-status");
    if (status) status.textContent = "";
  });
  forgotPasswordForm?.addEventListener("submit", handleForgotPasswordSubmit);
  resetPasswordForm?.addEventListener("submit", handleResetPasswordSubmit);
  completeInvitationForm?.addEventListener("submit", handleInvitationCompleteSubmit);
  accessRequestForm?.addEventListener("submit", handleAccessRequestSubmit);
  homeAccessRequestForm?.addEventListener("submit", handleAccessRequestSubmit);
  profileForm?.addEventListener("submit", handleProfileSubmit);
  passwordChangeForm?.addEventListener("submit", handleSettingsPasswordSubmit);
  document.getElementById("settings-reset-password")?.addEventListener("click", handleSettingsPasswordReset);
  settingsForm?.addEventListener("change", (event) => {
    if (event.target.name !== "theme") return;
    try {
      setThemePreference(event.target.value);
      const status = document.getElementById("theme-preference-status");
      if (status) {
        status.textContent = event.target.value === "system"
          ? "Follow system updates automatically when your device appearance changes."
          : `${event.target.value[0].toUpperCase()}${event.target.value.slice(1)} appearance selected.`;
      }
    } catch (error) {
      showToast(getUserFacingError(error, "Unable to update appearance."), "error");
    }
  });
  settingsForm?.addEventListener("change", (event) => {
    if (event.target.id === "swap-notifications") {
      localStorage.setItem(STORAGE_KEYS.swapNotificationsEnabled, String(event.target.checked));
      initializeSwapNotifications(event.target.checked);
      showToast(`Exchange notifications ${event.target.checked ? "enabled" : "disabled"}.`, "success");
    } else if (event.target.id === "reduce-motion") {
      localStorage.setItem(STORAGE_KEYS.reduceMotion, String(event.target.checked));
      applyAccessibilityPreferences();
      showToast(`Reduced motion ${event.target.checked ? "enabled" : "disabled"}.`, "success");
    }
  });
  document.getElementById("delete-account-open")?.addEventListener("click", () => {
    const dialog = document.getElementById("delete-account-dialog");
    dialog?.showModal();
  });
  document.getElementById("delete-account-cancel")?.addEventListener("click", () => {
    document.getElementById("delete-account-dialog")?.close();
  });
  document.getElementById("delete-account-form")?.addEventListener("submit", handleDeleteAccountSubmit);
  document.getElementById("export-data")?.addEventListener("click", exportUserData);
  document.getElementById("import-data")?.addEventListener("change", importUserData);
  logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
      await backend.signOut();
      saveCurrentUser(null);
      navigateTo("login.html");
    } catch (error) {
      reportBackendError(error, "log out");
      logoutButton.disabled = false;
    }
  });

  if (profileForm) {
    const currentUser = getCurrentUser();
    if (currentUser) {
      profileForm.querySelector('input[name="name"]').value = currentUser.name || "";
      profileForm.querySelector('input[name="email"]').value = currentUser.email || "";
      profileForm.querySelector('textarea[name="bio"]').value = currentUser.bio || "";
      profileForm.querySelector('input[name="learnGoals"]').value = currentUser.learnGoals || "";
      profileForm.querySelector('input[name="teachGoals"]').value = currentUser.teachGoals || "";
    }
  }

  if (completeInvitationForm) {
    const currentUser = getCurrentUser();
    const nameInput = completeInvitationForm.querySelector('input[name="name"]');
    if (currentUser) {
      if (nameInput) nameInput.value = currentUser.name || "";
    }
  }
}

function exportUserData() {
  const user = getCurrentUser();
  if (!user?.id) {
    showToast("Log in to export your Skillex data.", "error");
    return;
  }
  const backup = {
    format: "skillex-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    ownerId: user.id,
    data: {
      theme: getThemePreference(),
      savedSkills: getSavedSkills(),
      progress: getSkillProgressMap(),
      savedLessons: getSavedLessons(),
      recentSkills: getRecentlyViewed(),
      timeSpent: readStorage(STORAGE_KEYS.timeSpent, {})
    }
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `skillex-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Your Skillex learning backup has been downloaded.", "success");
}

function validateUserBackup(backup, user) {
  if (backup?.format !== "skillex-backup" || backup.version !== 1 || backup.ownerId !== user.id) {
    throw new Error("This backup is invalid or belongs to a different Skillex account.");
  }
  const data = backup.data;
  const knownSkills = new Map(skillCatalog.map((skill) => [skill.id, new Set(skill.lessons)]));
  if (!data || !["system", "light", "dark"].includes(data.theme)) {
    throw new Error("The backup has invalid appearance settings.");
  }
  const isSkillList = (value) => Array.isArray(value)
    && value.every((id) => typeof id === "string" && knownSkills.has(id));
  if (!isSkillList(data.savedSkills) || !isSkillList(data.recentSkills) || !Array.isArray(data.savedLessons)) {
    throw new Error("The backup contains invalid saved-skill data.");
  }
  const savedLessons = [...new Set(data.savedLessons)];
  for (const key of savedLessons) {
    if (typeof key !== "string") throw new Error("The backup contains an invalid saved lesson.");
    const separator = key.indexOf("::");
    const skillId = key.slice(0, separator);
    const lessonTitle = key.slice(separator + 2);
    if (separator < 1 || !knownSkills.get(skillId)?.has(lessonTitle)) {
      throw new Error("The backup contains a lesson that is not in the Skillex catalog.");
    }
  }
  if (!data.progress || typeof data.progress !== "object" || Array.isArray(data.progress)) {
    throw new Error("The backup contains invalid learning progress.");
  }
  const progress = {};
  for (const [skillId, entry] of Object.entries(data.progress)) {
    const lessons = knownSkills.get(skillId);
    if (!lessons || !entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("The backup contains progress for an unknown skill.");
    }
    const completedLessons = entry.completedLessons || [];
    if (!Array.isArray(completedLessons) || !completedLessons.every((title) => lessons.has(title))) {
      throw new Error("The backup contains an invalid completed lesson.");
    }
    if (entry.activeLesson && !lessons.has(entry.activeLesson)) {
      throw new Error("The backup contains an invalid active lesson.");
    }
    if (typeof (entry.notes || "") !== "string" || (entry.notes || "").length > 20000) {
      throw new Error("The backup contains invalid lesson notes.");
    }
    const quizScores = entry.quizScores || {};
    if (!quizScores || typeof quizScores !== "object" || Array.isArray(quizScores)
      || Object.values(quizScores).some((score) => typeof score !== "boolean")) {
      throw new Error("The backup contains invalid quiz results.");
    }
    const timeSpentSeconds = entry.timeSpentSeconds || 0;
    if (!Number.isSafeInteger(timeSpentSeconds) || timeSpentSeconds < 0) {
      throw new Error("The backup contains an invalid learning-time value.");
    }
    progress[skillId] = {
      completedLessons: [...new Set(completedLessons)],
      activeLesson: entry.activeLesson || "",
      notes: entry.notes || "",
      quizScores,
      timeSpentSeconds,
      lastUpdated: Number.isFinite(entry.lastUpdated) ? entry.lastUpdated : Date.now()
    };
  }
  const timeSpent = data.timeSpent || {};
  if (!timeSpent || typeof timeSpent !== "object" || Array.isArray(timeSpent)
    || Object.entries(timeSpent).some(([id, seconds]) =>
      !knownSkills.has(id) || !Number.isSafeInteger(seconds) || seconds < 0
    )) {
    throw new Error("The backup contains invalid learning-time data.");
  }
  return {
    theme: data.theme,
    savedSkills: [...new Set(data.savedSkills)],
    progress,
    savedLessons,
    recentSkills: [...new Set(data.recentSkills)].slice(0, 4),
    timeSpent
  };
}

async function importUserData(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast("Choose a backup file smaller than 2 MB.", "error");
    input.value = "";
    return;
  }
  const user = getCurrentUser();
  if (!user?.id) {
    showToast("Log in to import your Skillex data.", "error");
    input.value = "";
    return;
  }
  try {
    const backup = JSON.parse(await file.text());
    const data = validateUserBackup(backup, user);
    if (!window.confirm("Importing this backup replaces saved skills, lesson progress, notes, quiz results, and saved lessons for this account. Continue?")) {
      return;
    }
    await backend.replaceLearningState(
      user.id,
      data.savedSkills,
      data.savedLessons,
      data.progress
    );
    writeStorage(STORAGE_KEYS.savedSkills, data.savedSkills);
    writeStorage(STORAGE_KEYS.progress, data.progress);
    writeStorage(STORAGE_KEYS.savedLessons, data.savedLessons);
    writeStorage(STORAGE_KEYS.recentSkills, data.recentSkills);
    writeStorage(STORAGE_KEYS.timeSpent, data.timeSpent);
    setThemePreference(data.theme);
    showToast("Your backup has been imported and synced to your account.", "success", 7000);
  } catch (error) {
    console.error("Skillex data import failed:", error);
    showToast(getUserFacingError(error, "We couldn't import this backup."), "error", 7000);
  } finally {
    input.value = "";
  }
}

function attachContactForm() {
  const contactForm = document.querySelector('form[name="contact"]');
  if (!contactForm) return;
  const formStatus = document.getElementById("contact-form-status");
  contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = contactForm.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    if (formStatus) {
      formStatus.className = "form-status";
      formStatus.textContent = "Sending your message…";
    }
    try {
      const values = new FormData(contactForm);
      const response = await fetch("/.netlify/functions/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.get("name")?.toString().trim() || "",
          email: values.get("email")?.toString().trim() || "",
          message: values.get("message")?.toString().trim() || "",
          company: values.get("company")?.toString() || ""
        })
      });
      let result;
      try {
        result = await response.json();
      } catch (error) {
        console.error("Contact email function returned an invalid response:", error);
        throw new Error("Contact email delivery is unavailable in this preview. Please try again on the hosted site.");
      }
      if (!response.ok) throw new Error(result.error || "We couldn't send your message. Please try again.");
      contactForm.reset();
      if (formStatus) {
        formStatus.className = "form-status is-success";
        formStatus.textContent = "Your message was sent. We’ll reply to the email address you provided.";
      }
      showToast("Your message was sent. We’ll reply to the email address you provided.", "success", 7000);
    } catch (error) {
      const deliveryError = getUserFacingError(error, "We couldn't send your message.");
      const message = `${deliveryError} Your message is still in the form. You can try again or email it directly.`;
      if (formStatus) {
        formStatus.className = "form-status is-error";
        formStatus.replaceChildren();
        const values = new FormData(contactForm);
        const name = values.get("name")?.toString().trim() || "";
        const email = values.get("email")?.toString().trim() || "";
        const messageBody = values.get("message")?.toString().trim() || "";
        formStatus.append(document.createTextNode(`${message} `));
        const emailLink = document.createElement("a");
        emailLink.href = `mailto:aliyujaxuli@gmail.com?subject=${encodeURIComponent("Skillex contact message")}&body=${encodeURIComponent([
          `Name: ${name}`,
          `Email: ${email}`,
          "",
          messageBody
        ].join("\n"))}`;
        emailLink.textContent = "Email the message";
        formStatus.append(emailLink);
      }
      console.error("Skillex contact message was not submitted:", error);
      showToast("Message not sent. Your text is still in the form.", "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

function escapeHTML(value) {
  const element = document.createElement("div");
  element.textContent = String(value || "");
  return element.innerHTML;
}

function createTextElement(tagName, className = "", text = "") {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function getSwapRequests() {
  return readStorage(STORAGE_KEYS.swapRequests, []);
}

function saveSwapRequests(requests) {
  writeStorage(STORAGE_KEYS.swapRequests, requests);
}

function splitSkillGoals(value) {
  return String(value || "").split(/[,;\n]/).map((skill) => skill.trim()).filter(Boolean);
}

function includeSkillGoal(goals, skill) {
  const current = splitSkillGoals(goals);
  if (!current.some((entry) => entry.toLocaleLowerCase() === skill.toLocaleLowerCase())) {
    current.push(skill);
  }
  return current.join(", ");
}

function getSwapSkill(value) {
  const label = String(value || "").trim().replace(/\s+/g, " ");
  const skillId = findSkillId(label);
  return {
    skillId,
    customSkill: skillId ? "" : label,
    label: skillId ? getSkillById(skillId)?.title || label : label
  };
}

function attachSwapPage() {
  const form = document.getElementById("swap-form");
  if (!form) return;
  const learnInput = document.getElementById("swap-learn");
  const teachInput = document.getElementById("swap-teach");
  const status = document.getElementById("swap-status");
  const options = skillCatalog.map((skill) => `<option value="${escapeHTML(skill.title)}">${escapeHTML(skill.title)}</option>`).join("");
  const skillOptions = document.getElementById("swap-skill-options");
  if (skillOptions) skillOptions.innerHTML = options;
  const user = getCurrentUser();
  if (user) {
    learnInput.value = splitSkillGoals(user.learnGoals)[0] || "";
    teachInput.value = splitSkillGoals(user.teachGoals)[0] || "";
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const learnSkill = getSwapSkill(learnInput.value);
    const teachSkill = getSwapSkill(teachInput.value);
    if (!learnSkill.label || !teachSkill.label) {
      status.textContent = "Choose a skill to learn and a skill to share.";
      return;
    }
    if ([learnInput.value, teachInput.value].some((value) => /[,;\n]/.test(value))) {
      status.textContent = "Enter one skill per field. Use a single skill name without commas or semicolons.";
      return;
    }
    const currentUser = getCurrentUser();
    if (!currentUser?.id) {
      status.innerHTML = `Sign in to save your skills and find real member matches. <a href="${getLoginRequiredPath("skill-progress", getCurrentRoutePath())}">Log in</a>`;
      return;
    }

    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    status.textContent = "Saving your skills and searching for peers…";
    try {
      const learnGoals = includeSkillGoal(currentUser.learnGoals, learnSkill.label);
      const teachGoals = includeSkillGoal(currentUser.teachGoals, teachSkill.label);
      await backend.saveProfileSkills(currentUser.id, learnGoals, teachGoals, skillCatalog);
      saveCurrentUser({ ...currentUser, learnGoals, teachGoals });
      const loaded = await renderSwapMatches(
        learnSkill,
        teachSkill,
        new FormData(form).get("message")?.toString().trim() || ""
      );
      status.textContent = loaded
        ? "Your skills are saved to your profile and your matches are up to date."
        : "Your skills are saved, but matches could not be loaded. Try again.";
    } catch (error) {
      reportBackendError(error, "save your exchange skills");
      status.textContent = getUserFacingError(error, "We couldn't save your skills. Please try again.");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  renderSwapRequests();
}

function renderSwapMatchSkeletons() {
  return Array.from({ length: 2 }, () => `
    <article class="swap-match-skeleton" aria-hidden="true">
      <span></span><span></span><span></span><span></span>
    </article>`).join("");
}

async function renderSwapMatches(learnSkill, teachSkill, message) {
  const target = document.getElementById("swap-matches");
  if (!target) return false;
  const currentUser = getCurrentUser();
  if (!currentUser?.id || !learnSkill?.label || !teachSkill?.label) {
    target.innerHTML = `<p class="status-pill">Sign in and choose two skills to find a peer.</p>`;
    return false;
  }
  target.setAttribute("aria-busy", "true");
  target.innerHTML = renderSwapMatchSkeletons();
  try {
    const entries = await backend.loadMatches(currentUser.id);
    const matches = backend.rankMatches(entries, learnSkill, teachSkill);
    if (!matches.length) {
      target.innerHTML = `<div class="swap-empty-state"><strong>No members share these skills yet.</strong><p>Your skills are on your profile now. Try another skill or check back later.</p></div>`;
      return true;
    }
    target.innerHTML = matches.map((peer) => `
      <article class="skill-card">
        <div class="skill-card__top"><h3>${escapeHTML(peer.name)}</h3></div>
        <p>${escapeHTML(peer.bio || "Skillex member")}</p>
        <p><strong>${peer.score === 3 ? "Strong exchange match" : peer.score === 2 ? "Skill exchange match" : "Shared skill match"}</strong></p>
        <p>Skills in common: ${peer.matchedSkills.map((skill) => escapeHTML(getSkillById(skill)?.title || skill)).join(", ")}</p>
        <p>Skills offered: ${peer.teaches.map((skill) => escapeHTML(getSkillById(skill)?.title || skill)).join(", ") || "Not specified"}</p>
        <p>Wants to learn: ${peer.learns.map((skill) => escapeHTML(getSkillById(skill)?.title || skill)).join(", ") || "Not specified"}</p>
        <div class="skill-card__actions"><button class="btn btn-small send-swap-btn" data-peer="${escapeHTML(peer.id)}" data-learn-id="${escapeHTML(learnSkill.skillId)}" data-learn-custom="${escapeHTML(learnSkill.customSkill)}" data-teach-id="${escapeHTML(teachSkill.skillId)}" data-teach-custom="${escapeHTML(teachSkill.customSkill)}" type="button">Send swap request</button></div>
      </article>`).join("");
    target.querySelectorAll(".send-swap-btn").forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const duplicate = getSwapRequests().some((request) =>
          request.receiverId === button.dataset.peer && ["requested", "accepted"].includes(request.status)
        );
        if (duplicate) {
          button.textContent = "Request already sent";
          return;
        }
        await backend.createSwapRequest({
          requesterId: currentUser.id,
          receiverId: button.dataset.peer,
          learnSkillId: button.dataset.learnId,
          teachSkillId: button.dataset.teachId,
          learnCustomSkill: button.dataset.learnCustom,
          teachCustomSkill: button.dataset.teachCustom,
          message
        });
        window.__SKILLEX_USER_DATA_CACHE = null;
        await hydrateUserData(currentUser.id);
        renderSwapRequests();
        button.textContent = "Request sent";
      } catch (error) {
        reportBackendError(error, "send your exchange request");
        button.disabled = false;
      }
    }));
    return true;
  } catch (error) {
    reportBackendError(error, "search for members");
    target.innerHTML = `<div class="swap-empty-state"><strong>We couldn't load member matches.</strong><button class="btn btn-small" type="button" data-match-retry>Try again</button></div>`;
    target.querySelector("[data-match-retry]")?.addEventListener("click", () => {
      renderSwapMatches(learnSkill, teachSkill, message);
    });
    return false;
  } finally {
    target.removeAttribute("aria-busy");
  }
}

function renderSwapRequests() {
  const target = document.getElementById("swap-requests");
  const user = getCurrentUser();
  if (!user?.id) {
    if (target) target.innerHTML = `<p class="status-pill">Log in to view your exchange requests.</p>`;
    renderSwapSummary();
    return;
  }
  const requests = getSwapRequests();
  updateSwapRequestBadge(requests);
  if (target) {
    target.innerHTML = requests.length ? requests.map((request) => {
      const requester = request.requesterId === user.id;
      const status = request.status;
      const actions = [
        !requester && status === "requested" ? ["accepted", "Accept"] : null,
        !requester && status === "requested" ? ["declined", "Decline"] : null,
        requester && ["requested", "accepted"].includes(status) ? ["cancelled", "Cancel"] : null,
        status === "accepted" ? ["completed", "Mark completed"] : null
      ].filter(Boolean);
      const messageLink = request.acceptedAt && ["accepted", "completed", "cancelled"].includes(status)
        ? `<a class="btn btn-small" href="messages.html?requestId=${encodeURIComponent(request.id)}">${status === "accepted" ? "Open messages" : "View messages"}</a>`
        : "";
      return `<article class="swap-request"><div class="swap-request__top"><div><h3>${escapeHTML(request.peerName)}</h3><p>You learn <strong>${escapeHTML(request.learnSkill)}</strong> · You teach <strong>${escapeHTML(request.teachSkill)}</strong></p></div><span class="status-pill">${escapeHTML(status)}</span></div>${request.message ? `<p>“${escapeHTML(request.message)}”</p>` : ""}<div class="swap-request__actions">${actions.map(([nextStatus, label]) => `<button class="btn btn-small swap-action" data-id="${escapeHTML(request.id)}" data-status="${nextStatus}">${label}</button>`).join("")}${messageLink}</div></article>`;
    }).join("") : `<p class="status-pill">No exchange requests yet. Use the form above to find a peer.</p>`;
    target.querySelectorAll(".swap-action").forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      const updated = await updateSwapStatus(button.dataset.id, button.dataset.status);
      if (!updated && button.isConnected) button.disabled = false;
    }));
  }
  renderSwapSummary();
}

async function updateSwapStatus(id, status) {
  try {
    await backend.updateSwapStatus(id, status);
    const requests = getSwapRequests().map((request) => request.id === id ? { ...request, status } : request);
    saveSwapRequests(requests);
    if (getCurrentUser()?.id) saveSwapNotificationSnapshot(requests, getCurrentUser().id);
    if (status === "accepted") initializeMessageNotifications(getCurrentUser(), true);
    renderSwapRequests();
    if (status === "accepted") navigateTo(`messages.html?requestId=${encodeURIComponent(id)}`);
    return true;
  } catch (error) {
    reportBackendError(error, "update the exchange request");
    return false;
  }
}

function renderSwapSummary() {
  const target = document.getElementById("dashboard-swaps");
  if (!target) return;
  const requests = getSwapRequests();
  target.innerHTML = requests.length ? `<div class="stat-list">${requests.slice(0, 4).map((request) => `<div class="stat-item"><strong>${escapeHTML(request.peerName)}</strong> - ${escapeHTML(request.learnSkill)} for ${escapeHTML(request.teachSkill)} <span class="status-pill">${escapeHTML(request.status)}</span></div>`).join("")}</div><p class="detail-actions"><a class="btn btn-small" href="swap.html">Manage swaps</a></p>` : `<p>No exchanges yet. <a href="swap.html">Find a student to swap skills with.</a></p>`;
}

function formatMessageDate(value, includeDate = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, includeDate
    ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
    : { hour: "numeric", minute: "2-digit" }).format(date);
}

function getMessageInitials(name) {
  return String(name || "Skillex member").trim().split(/\s+/).slice(0, 2)
    .map((part) => part[0] || "").join("").toLocaleUpperCase() || "S";
}

function setMessagesRoute(requestId = "") {
  const route = new URL("/messages.html", window.location.origin);
  if (requestId) route.searchParams.set("requestId", requestId);
  window.SkillexReplaceRouteState?.(`${route.pathname}${route.search}`);
}

function initializeMessagesPage() {
  const layout = document.getElementById("messages-layout");
  const list = document.getElementById("messages-thread-list");
  const search = document.getElementById("messages-search");
  const empty = document.getElementById("messages-empty");
  const activePanel = document.getElementById("messages-active");
  const thread = document.getElementById("messages-thread");
  const compose = document.getElementById("messages-compose");
  const composeInput = document.getElementById("messages-compose-input");
  const pageStatus = document.getElementById("messages-page-status");
  if (!layout || !list || !search || !empty || !activePanel || !thread || !compose || !composeInput) return;

  const user = getCurrentUser();
  if (!user?.id) return;

  let inbox = [];
  let selectedRequestId = "";
  let selectedRequest = null;
  let alive = true;
  let interval = 0;
  let unsubscribe = null;
  let subscribedRequestIds = "";
  let selectionSequence = 0;
  const queryParams = new URLSearchParams(window.SKILLEX_ROUTE_URL?.search || "");
  const requestedId = queryParams.get("requestId") || "";
  const threadStatus = document.getElementById("messages-thread-status");
  const confirmDialog = document.getElementById("messages-confirm-dialog");
  const reportDialog = document.getElementById("messages-report-dialog");
  const reportForm = document.getElementById("messages-report-form");
  const reportStatus = document.getElementById("messages-report-status");
  let reportTarget = null;

  const confirmMessageAction = ({ title, description, confirmLabel, danger = false }) => new Promise((resolve) => {
    const cancelButton = confirmDialog?.querySelector("[data-confirm-cancel]");
    const acceptButton = confirmDialog?.querySelector("[data-confirm-accept]");
    if (!confirmDialog?.showModal || !cancelButton || !acceptButton) {
      pageStatus.textContent = "Confirmation dialogs are unavailable in this browser. Update your browser and try again.";
      resolve(false);
      return;
    }
    document.getElementById("messages-confirm-title").textContent = title;
    document.getElementById("messages-confirm-description").textContent = description;
    acceptButton.textContent = confirmLabel;
    acceptButton.dataset.danger = String(danger);
    const finish = (accepted) => {
      cancelButton.removeEventListener("click", cancel);
      acceptButton.removeEventListener("click", accept);
      confirmDialog.removeEventListener("cancel", cancelDialog);
      confirmDialog.close();
      resolve(accepted);
    };
    const cancel = () => finish(false);
    const accept = () => finish(true);
    const cancelDialog = (event) => {
      event.preventDefault();
      finish(false);
    };
    cancelButton.addEventListener("click", cancel, { once: true });
    acceptButton.addEventListener("click", accept, { once: true });
    confirmDialog.addEventListener("cancel", cancelDialog, { once: true });
    confirmDialog.showModal();
  });

  const openReportDialog = (target) => {
    if (!reportDialog?.showModal || !reportForm) {
      pageStatus.textContent = "Reporting is unavailable in this browser. Refresh and try again.";
      return;
    }
    reportTarget = target;
    reportForm.reset();
    if (reportStatus) reportStatus.textContent = "";
    reportDialog.showModal();
  };

  const updateEmptyState = () => {
    const heading = empty.querySelector("h2");
    const description = empty.querySelector("p");
    const link = empty.querySelector("a");
    const hasThreads = inbox.length > 0;
    if (heading) heading.textContent = hasThreads ? "Choose a conversation" : "Your exchange conversations";
    if (description) {
      description.textContent = hasThreads
        ? "Select a conversation from your inbox to read and reply."
        : "Accept a skill-exchange request to start messaging your partner.";
    }
    if (link) link.hidden = hasThreads;
  };

  const updateThreadList = () => {
    const query = search.value.trim().toLocaleLowerCase();
    const filtered = inbox.filter((request) => [
      request.peerName,
      request.learnSkill,
      request.teachSkill,
      request.latestMessage?.body,
      request.message
    ].some((value) => String(value || "").toLocaleLowerCase().includes(query)));

    list.innerHTML = filtered.length ? filtered.map((request) => {
      const preview = request.latestMessage?.body || request.message || "Say hello and plan your exchange.";
      const when = request.latestMessage?.created_at || request.acceptedAt || request.createdAt;
      const unread = request.unreadCount || 0;
      return `<button class="messages-thread-button${request.id === selectedRequestId ? " is-active" : ""}" type="button" data-message-request-id="${escapeHTML(request.id)}" aria-pressed="${request.id === selectedRequestId}">
        <span class="messages-avatar" aria-hidden="true">${escapeHTML(getMessageInitials(request.peerName))}</span>
        <span class="messages-thread-copy">
          <span class="messages-thread-top"><strong>${escapeHTML(request.peerName)}</strong><time>${escapeHTML(formatMessageDate(when, true))}</time></span>
          <span class="messages-thread-skills">${escapeHTML(request.learnSkill)} ↔ ${escapeHTML(request.teachSkill)}</span>
          <span class="messages-thread-preview">${escapeHTML(preview)}</span>
        </span>
        ${unread ? `<span class="messages-thread-unread" aria-label="${unread} unread">${unread > 9 ? "9+" : unread}</span>` : ""}
      </button>`;
    }).join("") : `<p class="messages-list-empty">${inbox.length ? "No conversations match your search." : "Accepted exchanges will appear here."}</p>`;

    list.querySelectorAll("[data-message-request-id]").forEach((button) => {
      button.addEventListener("click", () => selectMessageConversation(button.dataset.messageRequestId));
    });
    const unreadTotal = inbox.reduce((total, request) => total + (request.unreadCount || 0), 0);
    updateMessageUnreadBadge(unreadTotal);
  };

  const updateMessageRealtime = () => {
    const ids = inbox.map((request) => request.id).sort().join(",");
    if (ids === subscribedRequestIds) return;
    unsubscribe?.();
    unsubscribe = null;
    subscribedRequestIds = ids;
    if (!ids) return;
    unsubscribe = backend.subscribeToSwapMessages(inbox.map((request) => request.id), () => {
      refreshMessageInbox(true).catch((error) => {
        console.error("Could not refresh the conversation after a new message:", error);
        if (threadStatus) threadStatus.textContent = getUserFacingError(error, "We couldn’t refresh this conversation. We’ll keep trying.");
      });
    }, (status) => {
      if (threadStatus && !["SUBSCRIBED", "CLOSED"].includes(status)) {
        threadStatus.textContent = "Live updates are reconnecting. We’ll check for new messages automatically.";
      } else if (threadStatus && status === "SUBSCRIBED") {
        threadStatus.textContent = "";
      }
    });
  };

  const renderConversation = async (request, preserveScroll = false) => {
    const sequence = ++selectionSequence;
    selectedRequest = request;
    selectedRequestId = request.id;
    layout.classList.add("has-active-thread");
    empty.hidden = true;
    activePanel.hidden = false;
    pageStatus.textContent = "";

    const peerName = request.peerName || "Skillex learner";
    document.getElementById("messages-peer-avatar").textContent = getMessageInitials(peerName);
    document.getElementById("messages-peer-name").textContent = peerName;
    document.getElementById("messages-peer-subtitle").textContent = `${request.learnSkill} ↔ ${request.teachSkill}`;
    document.getElementById("messages-request-status").textContent = request.status;
    const blockButton = activePanel.querySelector('[data-conversation-action="block"]');
    if (blockButton) blockButton.textContent = request.blockedByMe ? "Unblock member" : "Block member";
    document.getElementById("messages-exchange-context").innerHTML =
      `<strong>Skill exchange</strong> &nbsp; You learn ${escapeHTML(request.learnSkill)} · You share ${escapeHTML(request.teachSkill)}`;
    compose.hidden = request.status !== "accepted" || request.blockedByMe;
    composeInput.disabled = request.status !== "accepted" || request.blockedByMe;
    threadStatus.textContent = request.blockedByMe
      ? "You blocked this member. Unblock them to send messages or new exchange requests."
      : request.status === "accepted"
        ? "Keep passwords and personal details private."
        : "This exchange is no longer active. The conversation is read-only.";
    updateThreadList();

    const previousBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
    thread.setAttribute("aria-busy", "true");
    try {
      const messages = await backend.loadSwapMessages(request.id);
      if (!alive || sequence !== selectionSequence) return;
      const messageRows = messages.map((message) => {
        const mine = message.sender_id === user.id;
        const metadata = `${formatMessageDate(message.created_at)}${mine && message.read_at ? " · Read" : ""}`;
        const canUnsend = mine && Date.now() - Date.parse(message.created_at) <= 15 * 60 * 1000;
        return `<div class="messages-bubble-row${mine ? " is-mine" : ""}">
          <article class="messages-bubble${mine ? " is-mine" : ""}" data-message-id="${escapeHTML(message.id)}" data-created-at="${escapeHTML(message.created_at)}"><p>${escapeHTML(message.body)}</p><time>${escapeHTML(metadata)}</time></article>
          <details class="messages-bubble-actions">
            <summary aria-label="Message options" title="Message options"><svg aria-hidden="true" viewBox="0 0 24 24" focusable="false"><circle cx="5" cy="12" r="1.5"></circle><circle cx="12" cy="12" r="1.5"></circle><circle cx="19" cy="12" r="1.5"></circle></svg></summary>
            <div class="messages-bubble-actions__menu">
              <button type="button" data-message-action="hide" data-message-id="${escapeHTML(message.id)}">Delete for me</button>
              ${canUnsend ? `<button type="button" data-message-action="unsend" data-message-id="${escapeHTML(message.id)}" data-danger="true">Unsend for everyone</button>` : ""}
              ${mine ? "" : `<button type="button" data-message-action="report" data-message-id="${escapeHTML(message.id)}">Report message</button>`}
            </div>
          </details>
        </div>`;
      }).join("");
      const requestNote = request.message
        ? `<p class="messages-first-note"><strong>Original exchange note:</strong> ${escapeHTML(request.message)}</p>`
        : "";
      thread.innerHTML = messageRows || requestNote || `<p class="messages-first-note">No messages yet. Say hello to start planning your exchange.</p>`;
      if (preserveScroll && previousBottom > 80) thread.scrollTop = Math.max(0, thread.scrollHeight - thread.clientHeight - previousBottom);
      else thread.scrollTop = thread.scrollHeight;

      if (request.unreadCount > 0) {
        try {
          await backend.markSwapMessagesRead(request.id, user.id);
          request.unreadCount = 0;
          updateThreadList();
          await refreshUnreadMessageCount();
        } catch (error) {
          console.error("Could not mark incoming messages as read:", error);
          threadStatus.textContent = getUserFacingError(error, "The messages loaded, but we couldn't update their read status.");
        }
      }
    } catch (error) {
      if (!alive || sequence !== selectionSequence) return;
      console.error("Could not load this Skillex conversation:", error);
      thread.innerHTML = `<p class="messages-list-empty">${escapeHTML(getUserFacingError(error, "We couldn't load this conversation. Try again."))}</p>`;
    } finally {
      if (sequence === selectionSequence) thread.removeAttribute("aria-busy");
    }
  };

  const selectMessageConversation = async (requestId) => {
    const request = inbox.find((item) => item.id === requestId);
    if (!request) return;
    setMessagesRoute(request.id);
    await renderConversation(request);
  };

  const refreshMessageInbox = async (preserveScroll = false) => {
    if (!alive || document.visibilityState === "hidden") return;
    const previousId = selectedRequestId;
    const nextInbox = await backend.loadMessageInbox(user.id, skillCatalog);
    if (!alive) return;
    inbox = nextInbox.sort((left, right) =>
      Date.parse(right.latestMessage?.created_at || right.acceptedAt || right.createdAt)
        - Date.parse(left.latestMessage?.created_at || left.acceptedAt || left.createdAt)
    );
    updateEmptyState();
    updateThreadList();
    updateMessageRealtime();
    const nextSelected = inbox.find((request) => request.id === previousId);
    if (nextSelected) await renderConversation(nextSelected, preserveScroll);
    await refreshUnreadMessageCount();
  };

  search.addEventListener("input", updateThreadList);
  activePanel.addEventListener("click", async (event) => {
    const conversationAction = event.target.closest("[data-conversation-action]");
    const messageAction = event.target.closest("[data-message-action]");
    if ((!conversationAction && !messageAction) || !selectedRequest) return;
    const actionButton = conversationAction || messageAction;
    actionButton.closest("details")?.removeAttribute("open");
    if (conversationAction) {
      const action = conversationAction.dataset.conversationAction;
      if (action === "report") {
        openReportDialog({
          requestId: selectedRequest.id,
          reportedUserId: selectedRequest.peerId,
          messageId: null
        });
        return;
      }
      if (action === "hide") {
        const confirmed = await confirmMessageAction({
          title: "Delete this conversation?",
          description: "It will disappear from your inbox only. The other person keeps their copy, and a new message can make it appear again.",
          confirmLabel: "Delete for me",
          danger: true
        });
        if (!confirmed) return;
        try {
          await backend.hideSwapConversation(selectedRequest.id, user.id);
          inbox = inbox.filter((request) => request.id !== selectedRequest.id);
          selectedRequest = null;
          selectedRequestId = "";
          layout.classList.remove("has-active-thread");
          activePanel.hidden = true;
          empty.hidden = false;
          setMessagesRoute();
          updateEmptyState();
          updateThreadList();
          showToast("Conversation deleted from your inbox.", "success");
        } catch (error) {
          pageStatus.textContent = getUserFacingError(error, "We couldn't delete this conversation. Try again.");
        }
        return;
      }
      if (action === "block") {
        const shouldBlock = !selectedRequest.blockedByMe;
        const confirmed = await confirmMessageAction({
          title: shouldBlock ? `Block ${selectedRequest.peerName}?` : `Unblock ${selectedRequest.peerName}?`,
          description: shouldBlock
            ? "They won't be able to message you or send new exchange requests. Existing exchanges and their history won't be canceled."
            : "This member will be able to message you and send new exchange requests again.",
          confirmLabel: shouldBlock ? "Block member" : "Unblock member",
          danger: shouldBlock
        });
        if (!confirmed) return;
        try {
          await backend.setSwapUserBlock(user.id, selectedRequest.peerId, shouldBlock);
          selectedRequest.blockedByMe = shouldBlock;
          inbox = inbox.map((request) => request.id === selectedRequest.id
            ? { ...request, blockedByMe: shouldBlock }
            : request);
          await renderConversation(selectedRequest, true);
          showToast(shouldBlock ? "Member blocked. Existing exchanges were not changed." : "Member unblocked.", "success");
        } catch (error) {
          pageStatus.textContent = getUserFacingError(error, "We couldn't update this member's block status. Try again.");
        }
      }
      return;
    }

    const messageId = messageAction.dataset.messageId;
    if (messageAction.dataset.messageAction === "report") {
      const message = [...thread.querySelectorAll("[data-message-id]")].find((item) => item.dataset.messageId === messageId);
      if (!message || message.classList.contains("is-mine")) return;
      openReportDialog({
        requestId: selectedRequest.id,
        reportedUserId: selectedRequest.peerId,
        messageId
      });
      return;
    }
    if (messageAction.dataset.messageAction === "hide") {
      try {
        await backend.hideSwapMessage(messageId, user.id);
        await refreshMessageInbox(true);
        showToast("Message deleted for you.", "success");
      } catch (error) {
        pageStatus.textContent = getUserFacingError(error, "We couldn't delete this message. Try again.");
      }
      return;
    }
    if (messageAction.dataset.messageAction === "unsend") {
      const message = [...thread.querySelectorAll("[data-message-id]")].find((item) => item.dataset.messageId === messageId);
      const createdAt = message?.dataset.createdAt;
      if (!createdAt || Date.now() - Date.parse(createdAt) > 15 * 60 * 1000) {
        pageStatus.textContent = "Messages can only be unsent within 15 minutes of sending.";
        return;
      }
      const confirmed = await confirmMessageAction({
        title: "Unsend this message?",
        description: "This removes the message for both people in this exchange. You can unsend it only within 15 minutes of sending.",
        confirmLabel: "Unsend for everyone",
        danger: true
      });
      if (!confirmed) return;
      try {
        await backend.unsendSwapMessage(messageId, user.id);
        await refreshMessageInbox(true);
        showToast("Message unsent for everyone.", "success");
      } catch (error) {
        pageStatus.textContent = getUserFacingError(error, "This message could not be unsent. The 15-minute window may have passed.");
      }
    }
  });
  reportForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!reportTarget) return;
    const submit = reportForm.querySelector('button[type="submit"]');
    const values = new FormData(reportForm);
    if (submit) submit.disabled = true;
    try {
      await backend.reportSwapUser({
        reporterId: user.id,
        reportedUserId: reportTarget.reportedUserId,
        requestId: reportTarget.requestId,
        messageId: reportTarget.messageId,
        reason: values.get("reason"),
        details: values.get("details")
      });
      reportDialog.close();
      reportTarget = null;
      if (reportStatus) reportStatus.textContent = "";
      showToast("Report sent to the Skillex moderation team.", "success");
    } catch (error) {
      if (reportStatus) {
        const reason = values.get("reason")?.toString() || "member-report";
        const details = values.get("details")?.toString().trim() || "";
        const subject = encodeURIComponent(`Skillex message report: ${reason}`);
        const body = encodeURIComponent([
          "A Skillex member submitted a message report.",
          "",
          `Reason: ${reason}`,
          `Details: ${details || "No extra details"}`,
          `Reported user ID: ${reportTarget.reportedUserId}`,
          `Exchange request ID: ${reportTarget.requestId}`,
          `Message ID: ${reportTarget.messageId || "Not attached"}`
        ].join("\n"));
        reportStatus.replaceChildren();
        reportStatus.append(document.createTextNode(`${getUserFacingError(error, "We couldn't send your report through the dashboard.")} `));
        const fallback = document.createElement("a");
        fallback.href = `mailto:aliyujaxuli@gmail.com?subject=${subject}&body=${body}`;
        fallback.textContent = "Email the report";
        reportStatus.append(fallback);
      }
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  reportForm?.querySelector("[data-report-cancel]")?.addEventListener("click", () => {
    reportDialog.close();
    reportTarget = null;
  });
  reportDialog?.addEventListener("cancel", () => {
    reportTarget = null;
  });
  document.getElementById("messages-back")?.addEventListener("click", () => {
    selectedRequestId = "";
    selectedRequest = null;
    layout.classList.remove("has-active-thread");
    activePanel.hidden = true;
    empty.hidden = false;
    setMessagesRoute();
    updateEmptyState();
    updateThreadList();
  });
  compose.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = composeInput.value.trim();
    if (!selectedRequest || selectedRequest.status !== "accepted" || !body) return;
    const sendButton = compose.querySelector('button[type="submit"]');
    const requestId = selectedRequest.id;
    const optimisticId = `pending-${Date.now()}`;
    const optimisticRow = document.createElement("div");
    optimisticRow.className = "messages-bubble-row is-mine";
    const optimisticBubble = document.createElement("article");
    optimisticBubble.className = "messages-bubble is-mine messages-bubble--pending";
    optimisticBubble.dataset.messageId = optimisticId;
    const optimisticBody = document.createElement("p");
    optimisticBody.textContent = body;
    const optimisticTime = document.createElement("time");
    optimisticTime.textContent = "Sending…";
    optimisticBubble.append(optimisticBody, optimisticTime);
    optimisticRow.append(optimisticBubble);
    thread.append(optimisticRow);
    thread.scrollTop = thread.scrollHeight;
    if (sendButton) sendButton.disabled = true;
    threadStatus.textContent = "Sending…";
    try {
      const sentMessage = await backend.sendSwapMessage(requestId, user.id, body);
      optimisticBubble.classList.remove("messages-bubble--pending");
      optimisticBubble.dataset.messageId = sentMessage.id;
      optimisticBubble.dataset.createdAt = sentMessage.created_at;
      optimisticTime.textContent = formatMessageDate(sentMessage.created_at);
      composeInput.value = "";
      threadStatus.textContent = "Keep passwords and personal details private.";
      try {
        await refreshMessageInbox();
      } catch (refreshError) {
        console.error("Could not refresh the inbox after sending a message:", refreshError);
        threadStatus.textContent = getUserFacingError(refreshError, "Your message was sent, but the inbox could not refresh yet.");
      }
    } catch (error) {
      optimisticRow.remove();
      console.error("Could not send this Skillex message:", error);
      const errorMessage = String(error?.message || "");
      threadStatus.textContent = String(error?.code || "") === "42501" || /row-level security|permission denied/i.test(errorMessage)
        ? "Messaging isn't available for this exchange. The other member may have blocked messages, or this exchange may no longer be active."
        : getUserFacingError(error, "We couldn't send your message. Check your connection and try again.");
    } finally {
      if (sendButton) sendButton.disabled = false;
    }
  });
  composeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      compose.requestSubmit();
    }
  });

  const cleanup = () => {
    alive = false;
    if (interval) window.clearInterval(interval);
    unsubscribe?.();
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") refreshMessageInbox(true).catch((error) => {
      console.error("Could not refresh Skillex messages:", error);
      if (threadStatus) threadStatus.textContent = getUserFacingError(error, "We couldn’t refresh your messages. We’ll keep trying.");
    });
  };
  window.__SKILLEX_MESSAGES_CLEANUP = cleanup;
  document.addEventListener("visibilitychange", onVisibilityChange);
  layout.setAttribute("aria-busy", "true");
  backend.loadMessageInbox(user.id, skillCatalog).then(async (loadedInbox) => {
    if (!alive) return;
    inbox = loadedInbox.sort((left, right) =>
      Date.parse(right.latestMessage?.created_at || right.acceptedAt || right.createdAt)
        - Date.parse(left.latestMessage?.created_at || left.acceptedAt || left.createdAt)
    );
    updateEmptyState();
    updateThreadList();
    updateMessageRealtime();
    if (requestedId) {
      if (inbox.some((request) => request.id === requestedId)) {
        await selectMessageConversation(requestedId);
      } else {
        pageStatus.textContent = "This conversation isn’t available to your account or the exchange hasn’t been accepted.";
      }
    } else if (window.matchMedia("(min-width: 601px)").matches && inbox.length) {
      await selectMessageConversation(inbox[0].id);
    }
    await refreshUnreadMessageCount();
    interval = window.setInterval(() => {
      refreshMessageInbox(true).catch((error) => {
        console.error("Could not refresh Skillex messages:", error);
        if (threadStatus) {
          threadStatus.textContent = navigator.onLine === false
            ? "You’re offline. Messages will refresh when you reconnect."
            : getUserFacingError(error, "We couldn’t refresh your messages. We’ll keep trying.");
        }
      });
    }, 30000);
  }).catch((error) => {
    if (!alive) return;
    console.error("Could not load Skillex conversations:", error);
    pageStatus.textContent = getUserFacingError(error, "We couldn’t load your conversations. Refresh and try again.");
    list.replaceChildren();
  }).finally(() => {
    if (alive) layout.removeAttribute("aria-busy");
  });
}

function getJoinedCommunities() { return readStorage(STORAGE_KEYS.communities, []); }
function saveJoinedCommunities(list) { writeStorage(STORAGE_KEYS.communities, list); }

const communityData = skillCatalog.map((skill) => ({
  id: skill.id,
  skill: skill.title,
  focus: skill.description
}));

function attachProfileImage() {
  const input = document.getElementById("profile-photo-input");
  const preview = document.getElementById("profile-photo-preview");
  const chooseButton = document.getElementById("choose-profile-photo");
  const uploadStatus = document.getElementById("profile-photo-status");
  if (!input || !preview) return;
  const user = getCurrentUser();
  const fallback = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96'%3E%3Crect width='100%25' height='100%25' fill='%23176b56'/%3E%3Ctext x='50%25' y='58%25' text-anchor='middle' font-family='Arial' font-size='34' fill='white'%3EYou%3C/text%3E%3C/svg%3E";
  preview.src = user?.avatarUrl || fallback;
  chooseButton?.addEventListener("click", () => input.click());
  if (user?.avatarPath) {
    backend.getAvatarUrl(user.avatarPath).then((url) => {
      preview.src = url;
      saveCurrentUser({ ...getCurrentUser(), avatarUrl: url });
    }).catch((error) => reportBackendError(error, "load your profile photo"));
  }
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!user?.id) {
      showBackendStatus("Log in to update your profile photo.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      showBackendStatus("Choose a PNG, JPEG, or WebP image.");
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showBackendStatus("Choose an image smaller than 5 MB.");
      input.value = "";
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    if (uploadStatus) uploadStatus.textContent = "Uploading your profile photo…";
    input.disabled = true;
    if (chooseButton) chooseButton.disabled = true;
    try {
      const current = getCurrentUser();
      const avatarPath = await backend.uploadAvatar(current.id, file, current.avatarPath);
      const avatarUrl = await backend.getAvatarUrl(avatarPath);
      preview.src = avatarUrl;
      saveCurrentUser({ ...current, avatarPath, avatarUrl });
      if (uploadStatus) uploadStatus.textContent = "Profile photo updated.";
      showToast("Profile photo updated.", "success");
    } catch (error) {
      preview.src = getCurrentUser()?.avatarUrl || fallback;
      if (uploadStatus) uploadStatus.textContent = getUserFacingError(error, "Unable to upload this photo.");
      reportBackendError(error, "update your profile photo");
    } finally {
      URL.revokeObjectURL(previewUrl);
      input.disabled = false;
      if (chooseButton) chooseButton.disabled = false;
    }
  });
}

function renderCommunities() {
  const container = document.getElementById("community-list");
  if (!container) return;
  const search = document.getElementById("community-search");
  const user = getCurrentUser();
  let memberEntries = null;
  let memberLoadFailed = false;
  const render = () => {
    const term = search?.value.trim().toLowerCase() || "";
    const items = communityData.filter((item) => `${item.skill} ${item.focus}`.toLowerCase().includes(term));
    container.innerHTML = items.map((community, index) => {
      const members = memberEntries === null
        ? null
        : (() => {
          const memberIds = new Set(memberEntries
            .filter((entry) => entry.skill_id === community.id)
            .map((entry) => entry.user_id));
          const ownSkills = `${user?.learnGoals || ""},${user?.teachGoals || ""}`
            .split(/[,;\n]/)
            .map((skill) => findSkillId(skill));
          if (ownSkills.includes(community.id)) memberIds.add(user.id);
          return memberIds.size;
        })();
      const memberMessage = memberLoadFailed
        ? "Member information is unavailable right now."
        : members === null
          ? "Sign in to discover learners sharing this skill."
          : members === 0
            ? "No users yet. Start your own group by posting the first question."
            : `${members} member${members === 1 ? "" : "s"} share this skill.`;
      return `
        <article class="skill-card" data-card-tone="${getCatalogueCardTone(index)}">
          <div class="skill-card__top"><h3>${escapeHTML(community.skill)} Community</h3></div>
          <p>${escapeHTML(community.focus)}</p>
          <p class="community-members" aria-live="polite">${memberMessage}</p>
          <div class="skill-card__actions">
            <button class="btn btn-small" data-start-community="${escapeHTML(community.skill)}" type="button">Start your own</button>
            <a class="btn btn-secondary btn-small" href="swap.html">Find learners</a>
          </div>
        </article>`;
    }).join("") || `<p class="status-pill">No communities match that search. Try another skill.</p>`;
  };

  search?.addEventListener("input", render);
  container.addEventListener("click", (event) => {
    const button = event.target.closest("[data-start-community]");
    if (!button) return;
    const select = document.getElementById("discussion-skill");
    const postField = document.querySelector('#discussion-form textarea[name="post"]');
    if (select) select.value = button.dataset.startCommunity;
    document.getElementById("discussion-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
    postField?.focus({ preventScroll: true });
  });
  render();
  if (!user?.id) return;
  backend.loadMatches(user.id).then((entries) => {
    memberEntries = entries;
    render();
  }).catch((error) => {
    reportBackendError(error, "load community members");
    memberLoadFailed = true;
    render();
  });
}

function attachDiscussionForm() {
  const form = document.getElementById("discussion-form");
  if (!form) return;
  const select = document.getElementById("discussion-skill");
  select.innerHTML = communityData.map((community) => `<option value="${escapeHTML(community.skill)}">${escapeHTML(community.skill)} Community</option>`).join("");
  const postList = document.getElementById("discussion-list");
  const status = document.getElementById("discussion-status");
  const renderPosts = async () => {
    const user = getCurrentUser();
    if (!user?.id) {
      postList.replaceChildren();
      status.textContent = "Sign in to read and join shared skill discussions.";
      return;
    }
    status.textContent = "Loading community posts…";
    try {
      const posts = await backend.loadCommunityPosts(findSkillId(select.value));
      if (!posts.length) {
        postList.replaceChildren(createTextElement("p", "status-pill", "No posts yet. Start the discussion with a focused question."));
      } else {
        postList.replaceChildren(...posts.map((post) => {
          const article = createTextElement("article", "swap-request");
          const heading = createTextElement("div", "swap-request__heading");
          heading.append(createTextElement("strong", "", post.author));
          const skill = skillCatalog.find((item) => item.id === post.skill_id);
          heading.append(createTextElement("span", "status-pill", skill?.title || post.skill_id));
          article.append(heading);
          article.append(createTextElement("p", "", post.body));
          return article;
        }));
      }
      status.textContent = "";
    } catch (error) {
      postList.replaceChildren();
      status.textContent = "Community posts could not be loaded. Try again shortly.";
      reportBackendError(error, "load community posts");
    }
  };
  select.addEventListener("change", renderPosts);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const user = getCurrentUser();
    if (!user?.id) {
      status.textContent = "Sign in before posting to a skill discussion.";
      return;
    }
    const text = new FormData(form).get("post")?.toString().trim() || "";
    const skillId = findSkillId(select.value);
    if (!text || text.length > 2000 || !skillId) {
      status.textContent = "Choose a skill and enter a message of up to 2,000 characters.";
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    status.textContent = "Posting to the community…";
    try {
      await backend.createCommunityPost(user.id, skillId, text);
      form.reset();
      status.textContent = "Your post was shared with the community.";
      await renderPosts();
    } catch (error) {
      status.textContent = "We couldn't publish your post. Try again shortly.";
      reportBackendError(error, "publish a community post");
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  renderPosts();
}

function renderCommunityDashboard() {
  const communities = document.getElementById("dashboard-communities");
  if (communities) communities.innerHTML = `<p>Explore skill groups and start a discussion.</p><a class="btn btn-small" href="communities.html">Explore communities</a>`;
  const certificates = document.getElementById("dashboard-certificates");
  if (certificates) { const complete = skillCatalog.filter((skill) => getSkillProgressPercent(skill.id) === 100); certificates.innerHTML = complete.length ? `<p>${complete.length} course certificate${complete.length > 1 ? "s" : ""} earned.</p><div class="badge-list">${complete.map((skill) => `<div class="badge-item">${escapeHTML(skill.title)} - Certified</div>`).join("")}</div>` : `<p>Complete a course to unlock a certificate and begin your mentor path.</p><a class="btn btn-small" href="browse.html">Continue learning</a>`; }
}

function findSkillId(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return skillCatalog.find((skill) =>
    skill.id.toLowerCase() === normalized || skill.title.toLowerCase() === normalized
  )?.id || "";
}

const publishedContentCacheLifetime = 10 * 60 * 1000;

function readPublishedContentCache(key) {
  try {
    const cache = JSON.parse(localStorage.getItem(`skillex-public-content:${key}`) || "null");
    return cache && typeof cache === "object" && Number.isFinite(cache.expiresAt)
      ? cache
      : null;
  } catch (error) {
    console.error("Could not read saved public Skillex content:", error);
    return null;
  }
}

function writePublishedContentCache(key, value) {
  try {
    localStorage.setItem(`skillex-public-content:${key}`, JSON.stringify({
      value,
      expiresAt: Date.now() + publishedContentCacheLifetime
    }));
  } catch (error) {
    console.error("Could not cache public Skillex content:", error);
  }
}

async function fetchPublishedResource(url, key, fallback) {
  const cached = readPublishedContentCache(key);
  if (cached && (cached.expiresAt > Date.now() || navigator.onLine === false)) {
    return cached.value;
  }
  try {
    const response = await fetch(url);
    if (response.status === 404) {
      writePublishedContentCache(key, fallback);
      return fallback;
    }
    if (!response.ok) throw new Error(`Published Skillex content could not be loaded (${response.status}).`);
    const value = await response.json();
    writePublishedContentCache(key, value);
    return value;
  } catch (error) {
    if (!cached) throw error;
    console.warn(`Using saved public Skillex content for ${key}:`, error);
    return cached.value;
  }
}

async function loadPublishedContent() {
  const getCurrentPageKey = () => {
    const pathname = window.SKILLEX_ROUTE_URL?.pathname || window.location.pathname;
    return (pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";
  };
  const pageKey = getCurrentPageKey();
  const main = document.querySelector("main");
  if (!main) return;
  const endpoint = new URL("/.netlify/functions/public-content", window.location.origin);
  const pageParams = new URLSearchParams({ resource: "page", page: pageKey });
  const announcementParams = new URLSearchParams({ resource: "announcements" });
  const settingsParams = new URLSearchParams({ resource: "settings" });

  const applyPage = (page) => {
    if (!page || getCurrentPageKey() !== pageKey) return;
    if (page.title) {
      document.title = page.title;
      document.querySelector('meta[property="og:title"]')?.setAttribute("content", page.title);
      document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", page.title);
    }
    if (!page.content || typeof page.content !== "object") return;
    document.querySelectorAll("[data-cms-key]").forEach((target) => {
      const value = page.content[target.dataset.cmsKey];
      if (typeof value === "string") target.textContent = value;
    });
  };

  const renderAnnouncements = (items) => {
    if (getCurrentPageKey() !== pageKey || !items.length) return;
    const region = document.createElement("section");
    region.className = "site-announcement-feed";
    region.setAttribute("aria-label", "Latest announcements");
    items.forEach((announcement) => {
      const card = document.createElement("article");
      card.className = "site-announcement";
      const title = document.createElement("h2");
      title.textContent = announcement.title;
      const message = document.createElement("p");
      message.textContent = announcement.body;
      card.append(title, message);
      region.append(card);
    });
    main.insertBefore(region, main.firstChild);
  };

  const pageRequest = window.__SKILLEX_PUBLISHED_PAGE_CACHE?.pageKey === pageKey
    && window.__SKILLEX_PUBLISHED_PAGE_CACHE.expiresAt > Date.now()
    ? Promise.resolve(window.__SKILLEX_PUBLISHED_PAGE_CACHE.page)
    : fetchPublishedResource(`${endpoint.href}?${pageParams}`, `page:${pageKey}`, null).then((payload) => {
      const page = payload?.page || null;
      window.__SKILLEX_PUBLISHED_PAGE_CACHE = {
        pageKey,
        page,
        expiresAt: Date.now() + 60000
      };
      return page;
    });

  const announcementRequest = window.__SKILLEX_PUBLISHED_ANNOUNCEMENTS_CACHE?.expiresAt > Date.now()
    ? Promise.resolve(window.__SKILLEX_PUBLISHED_ANNOUNCEMENTS_CACHE.items)
    : fetchPublishedResource(`${endpoint.href}?${announcementParams}`, "announcements", { announcements: [] }).then((payload) => {
      const items = Array.isArray(payload?.announcements) ? payload.announcements : [];
      window.__SKILLEX_PUBLISHED_ANNOUNCEMENTS_CACHE = {
        items,
        expiresAt: Date.now() + 60000
      };
      return items;
    });
  const settingsRequest = window.__SKILLEX_PUBLIC_SETTINGS_CACHE?.expiresAt > Date.now()
    ? Promise.resolve(window.__SKILLEX_PUBLIC_SETTINGS_CACHE.settings)
    : fetchPublishedResource(`${endpoint.href}?${settingsParams}`, "settings", { settings: {} }).then((payload) => {
      const settings = payload?.settings && typeof payload.settings === "object" ? payload.settings : {};
      window.__SKILLEX_PUBLIC_SETTINGS_CACHE = {
        settings,
        expiresAt: Date.now() + 60000
      };
      return settings;
    });

  const [pageResult, announcementsResult, settingsResult] = await Promise.allSettled([pageRequest, announcementRequest, settingsRequest]);
  if (pageResult.status === "fulfilled") applyPage(pageResult.value);
  else console.error("Could not load published Skillex page content:", pageResult.reason);
  if (announcementsResult.status === "fulfilled") renderAnnouncements(announcementsResult.value);
  else console.error("Could not load Skillex announcements:", announcementsResult.reason);
  if (settingsResult.status === "fulfilled") {
    const settings = settingsResult.value;
    window.__SKILLEX_FEATURED_SKILL_ID = typeof settings.featured_skill_id === "string"
      ? settings.featured_skill_id
      : "html-css";
    const configuredExploreLabel = typeof settings.explore_skills_label === "string"
      ? settings.explore_skills_label.trim()
      : "";
    window.__SKILLEX_EXPLORE_SKILLS_LABEL = configuredExploreLabel && configuredExploreLabel !== "Explore skills"
      ? configuredExploreLabel
      : "Explore course";
    if (getCurrentPageKey() === "index") renderHomePage(false);
  } else {
    console.error("Could not load published Skillex settings:", settingsResult.reason);
  }
}

async function hydrateUserData(userId) {
  const cached = window.__SKILLEX_USER_DATA_CACHE;
  if (cached?.userId === userId && cached.expiresAt > Date.now()) return cached.state;

  const state = await backend.loadUserData(userId, skillCatalog);
  writeStorage(STORAGE_KEYS.savedSkills, state.saved);
  writeStorage(STORAGE_KEYS.progress, state.progress);
  writeStorage(STORAGE_KEYS.savedLessons, state.savedLessons);
  writeStorage(STORAGE_KEYS.swapRequests, state.requests);
  writeStorage(STORAGE_KEYS.timeSpent, Object.fromEntries(
    Object.entries(state.progress).map(([skillId, progress]) => [skillId, progress.timeSpentSeconds || 0])
  ));
  window.__SKILLEX_USER_DATA_CACHE = {
    userId,
    state,
    expiresAt: Date.now() + 15000
  };
  return state;
}

function mergeLocalCoursePractice(content, localSkill) {
  const mergedContent = { ...content };
  const curriculumBlueprints = typeof standardCurriculumBlueprints !== "undefined"
    ? standardCurriculumBlueprints
    : null;
  if (curriculumBlueprints?.[localSkill.title]) {
    mergedContent.level = localSkill.level;
    mergedContent.time = localSkill.time;
    mergedContent.description = localSkill.description;
    mergedContent.intro = localSkill.intro;
    mergedContent.outcome = localSkill.outcome;
    mergedContent.roadmap = localSkill.roadmap;
    mergedContent.objectives = localSkill.objectives;
    mergedContent.modules = localSkill.modules;
    mergedContent.lessons = localSkill.lessons;
    mergedContent.curriculum = localSkill.curriculum;
    mergedContent.lessonDetails = localSkill.lessonDetails;
    return mergedContent;
  }
  if (!Array.isArray(content.lessonDetails)) return mergedContent;

  const localLessons = new Map(
    (localSkill.lessonDetails || []).map((lesson) => [lesson.title, lesson])
  );
  mergedContent.lessonDetails = content.lessonDetails.map((lesson) => {
    const localLesson = localLessons.get(lesson.title);
    if (!localLesson) return lesson;

    return {
      ...lesson,
      interactive: lesson.interactive || localLesson.interactive,
      exercises: lesson.exercises?.length ? lesson.exercises : localLesson.exercises,
      miniProject: lesson.miniProject || localLesson.miniProject
    };
  });
  return mergedContent;
}

async function hydrateCourseCatalog() {
  let remoteSkills = [];
  try {
    remoteSkills = await backend.loadCourses();
  } catch (error) {
    if (!skillCatalog.length) throw error;
    console.error("Could not refresh course content; using the built-in course catalogue:", error);
    showBackendStatus(navigator.onLine === false
      ? "You're offline. The built-in course catalogue is available on this device."
      : "Course updates are unavailable right now. Showing the built-in course catalogue.");
  }
  const deprecatedRemoteIds = new Set(["html", "css", "mathematics", "cybersecurity"]);
  const localSkills = new Map(skillCatalog.map((skill) => [skill.id, skill]));
  const visibleRemoteSkills = remoteSkills.filter((entry) => !deprecatedRemoteIds.has(entry.id));
  const visibleRemoteIds = new Set(visibleRemoteSkills.map((entry) => entry.id));
  const merged = visibleRemoteSkills.map((entry) => {
    const skill = localSkills.get(entry.id);
    if (!skill) {
      throw new Error(`The local course data is missing for "${entry.title}" (${entry.id}).`);
    }
    const content = mergeLocalCoursePractice(entry.course_content || {}, skill);
    Object.assign(skill, content, {
      id: entry.id,
      title: entry.title,
      category: entry.category,
      description: entry.description
    });
    normalizeSkill(skill);
    return skill;
  });
  localSkills.forEach((skill, id) => {
    if (!visibleRemoteIds.has(id) && !deprecatedRemoteIds.has(id)) {
      normalizeSkill(skill);
      merged.push(skill);
    }
  });
  skillCatalog.splice(0, skillCatalog.length, ...merged);
}

function renderHomePage(isLoading = false) {
  const card = document.getElementById("home-hero-card");
  const featured = document.getElementById("home-featured-skills");
  const popular = document.getElementById("home-popular");
  const homeTrackDefinitions = [
    { id: "ai-automation", category: "AI & Tech", description: "Build reliable workflows that take repetitive work off your hands." },
    { id: "ai-prompt-engineering", category: "AI & Tech", description: "Write prompts that produce clearer, more useful results." },
    { id: "communication-skills", category: "Business", description: "Practice clearer conversations, writing, and collaboration." },
    { id: "entrepreneurship", category: "Business", description: "Test a useful idea, understand customers, and plan your next steps." },
    { id: "graphic-design", category: "Design", description: "Use color, type, and layout to make ideas easy to understand." },
    { id: "html-css", category: "Code", description: "Build responsive pages with semantic HTML and thoughtful CSS." }
  ];
  const findHomeCourse = (id) => skillCatalog.find((skill) => skill.id === id);
  const homeTracks = homeTrackDefinitions
    .map((definition) => ({ ...definition, course: findHomeCourse(definition.id) }))
    .filter((track) => track.course);
  const courses = homeTracks.map((track) => track.course);
  const getLessonCount = (course) => {
    if (Array.isArray(course.lessonDetails) && course.lessonDetails.length) return course.lessonDetails.length;
    if (Array.isArray(course.lessons) && course.lessons.length) return course.lessons.length;
    return Array.isArray(course.modules) ? course.modules.length : 0;
  };
  const renderHomeSkillCards = () => homeTracks
    .filter((track) => track.course.id !== "html-css")
    .map((track) => {
      const { course } = track;
      const isFeaturedTrack = course.id === "ai-automation";
      const lessonCount = getLessonCount(course);
      const modules = Array.isArray(course.modules) && course.modules.length
        ? course.modules
        : (course.lessonDetails || []).map((lesson) => typeof lesson === "string" ? lesson : lesson.title);
      return `
        <article class="skill-card ${isFeaturedTrack ? "skill-card--featured" : ""}">
          <div class="skill-card__main">
            <span class="home-skill-category">${escapeHTML(track.category)}</span>
            <h3>${escapeHTML(course.title)}</h3>
            <p>${escapeHTML(track.description)}</p>
            <p class="home-skill-meta">${lessonCount ? `${lessonCount} lessons` : "Peer-led track"}</p>
            <a class="skill-card__open" href="skill.html?skill=${encodeURIComponent(course.id)}">Explore track <span aria-hidden="true">→</span></a>
          </div>
          ${isFeaturedTrack ? `<ol class="home-featured-modules" aria-label="Example modules">${modules.slice(0, 3).map((module, index) =>
            `<li><span>${index + 1}.</span>${escapeHTML(typeof module === "string" ? module : module.title || "")}</li>`
          ).join("")}</ol>` : ""}
        </article>`;
    }).join("");
  const renderPopularSkillChips = () => {
    if (!popular || !skillCatalog.length) return;
    const preferredPopularIds = ["ai-automation", "ai-prompt-engineering", "communication-skills"];
    const popularSkills = preferredPopularIds
      .map((id) => findHomeCourse(id))
      .filter(Boolean);
    const chips = popularSkills.length === preferredPopularIds.length ? popularSkills : skillCatalog.slice(0, 3);
    popular.innerHTML = `<span class="hero-popular__label">Popular:</span> ${chips.map((skill) =>
      `<button class="hero-popular__chip" type="button" data-home-search-skill="${escapeHTML(skill.id)}">${escapeHTML(skill.title)}</button>`
    ).join("")}`;
    if (popular.dataset.searchBound === "true") return;
    popular.dataset.searchBound = "true";
    popular.addEventListener("click", (event) => {
      const chip = event.target.closest?.("[data-home-search-skill]");
      const search = document.getElementById("home-skill-search");
      if (!chip || !search) return;
      const skill = findHomeCourse(chip.dataset.homeSearchSkill);
      if (!skill) return;
      search.value = skill.title;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.focus({ preventScroll: true });
    });
  };

  if (featured) {
    featured.setAttribute("aria-busy", String(isLoading));
  }
  if (card) {
    card.setAttribute("aria-busy", String(isLoading));
  }

  if (isLoading) {
    if (card) {
      card.innerHTML = `
        <div class="hero-preview__loading" role="status" aria-live="polite">
          <span class="hero-preview__loading-line hero-preview__loading-line--title"></span>
          <span class="hero-preview__loading-panel"></span>
          <span class="hero-preview__loading-line hero-preview__loading-line--action"></span>
        </div>`;
    }
    if (featured && skillCatalog.length) {
      featured.setAttribute("aria-busy", "false");
      featured.innerHTML = renderHomeSkillCards();
    }
    renderPopularSkillChips();
    return;
  }

  if (window.__SKILLEX_CATALOG_LOAD_FAILED || !skillCatalog.length) {
    if (card) {
      card.setAttribute("aria-busy", "false");
      card.innerHTML = '<div class="hero-preview__empty"><h2 id="exchange-board-title">Catalogue unavailable</h2><p>Course information could not be loaded.</p><a class="hero-preview__action" href="browse.html">Try Browse skills</a></div>';
    }
    if (featured) {
      featured.setAttribute("aria-busy", "false");
      featured.innerHTML = '<p class="browse-loading" role="status">Course information could not be loaded. Try Browse skills.</p>';
    }
    if (popular) {
      popular.textContent = "Course information unavailable";
    }
    return;
  }

  if (featured) {
    featured.setAttribute("aria-busy", "false");
    featured.innerHTML = renderHomeSkillCards();
  }

  if (popular) {
    renderPopularSkillChips();
  }

  if (!card) return;
  card.setAttribute("aria-busy", "false");
  const user = getCurrentUser();
  card.classList.toggle("has-member-board", Boolean(user?.id));

  if (!user?.id) {
    const featuredId = window.__SKILLEX_FEATURED_SKILL_ID;
    const course = skillCatalog.find((skill) => skill.id === featuredId)
      || findHomeCourse("ai-automation")
      || courses[0];
    const exploreLabel = window.__SKILLEX_EXPLORE_SKILLS_LABEL || "Explore track";
    const lessonCount = getLessonCount(course);
    card.innerHTML = `
      <div class="hero-preview__public">
        <p>Featured track</p>
        <h2 id="exchange-board-title">${escapeHTML(course.title)}</h2>
        ${course.description ? `<p class="hero-preview__description">${escapeHTML(course.description)}</p>` : ""}
        <p class="hero-preview__metadata">${lessonCount ? `<span>${lessonCount} lessons</span><span aria-hidden="true">•</span>` : ""}<span>${escapeHTML(course.time || "Self-paced")}</span><span aria-hidden="true">•</span><span>${escapeHTML(course.level || "Guided track")}</span></p>
        <a class="hero-preview__action" href="skill.html?skill=${encodeURIComponent(course.id)}">${escapeHTML(exploreLabel)} <span aria-hidden="true">→</span></a>
      </div>
      <section class="hero-preview__exchange-gate hero-preview__exchange-gate--guest" aria-label="Sample skill swap">
        <div class="hero-preview__exchange-copy">
          <span class="hero-preview__exchange-label">Sample skill swap</span>
          <div class="home-swap-match">
            <div class="home-swap-member"><span class="home-swap-avatar" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"></circle><path d="M5 21v-1a7 7 0 0 1 14 0v1"></path></svg></span><p><span>Peer offers</span><strong>UI Design</strong></p></div>
            <span class="hero-preview__swap-arrow" aria-hidden="true">↔</span>
            <div class="home-swap-member"><span class="home-swap-avatar" aria-hidden="true">YOU</span><p><span>You offer</span><strong>AI Automation</strong></p></div>
          </div>
          <a class="hero-preview__action home-swap-action" href="signup.html">Request swap</a>
        </div>
      </section>`;
    return;
  }

  const progressMap = getSkillProgressMap();
  const saved = getSavedSkills();
  const recent = getRecentlyViewed();
  const activeId = recent.find((id) => progressMap[id])
    || saved.find((id) => progressMap[id])
    || Object.keys(progressMap).find((id) => progressMap[id]?.completedLessons?.length
      || progressMap[id]?.activeLesson);
  const course = activeId ? getSkillById(activeId) : null;

  if (!course) {
    card.innerHTML = `
      <div class="hero-preview__member-empty">
        <h2 id="exchange-board-title">Your learning space is ready.</h2>
        <p>Choose a skill to begin your first lesson.</p>
        <a class="hero-preview__action" href="browse.html">Explore skills <span aria-hidden="true">→</span></a>
      </div>
      <div class="hero-preview__exchange-gate hero-preview__exchange-gate--member" id="home-exchange-board" role="status" aria-live="polite">
        Loading exchange information…
      </div>`;
    renderHomeExchangePanel();
    return;
  }

  const progress = getSkillProgress(course.id);
  const completedLessons = Array.isArray(progress.completedLessons) ? progress.completedLessons : [];
  const lessonSource = course.lessonDetails?.length
    ? course.lessonDetails
    : (course.lessons || []).map((title) => ({ title }));
  const completedTitles = new Set(completedLessons);
  const completedCount = lessonSource.filter((lesson) =>
    completedTitles.has(typeof lesson === "string" ? lesson : lesson.title)
  ).length;
  const totalCount = lessonSource.length;
  const nextLesson = lessonSource.find((lesson) => {
    const title = typeof lesson === "string" ? lesson : lesson.title;
    return !completedTitles.has(title);
  });
  const nextTitle = nextLesson
    ? (typeof nextLesson === "string" ? nextLesson : nextLesson.title)
    : "";
  const percent = totalCount ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

  card.innerHTML = `
    <div class="hero-preview__head">
      <div>
        <small>Your learning</small>
        <h2 id="exchange-board-title">${escapeHTML(course.title)}</h2>
      </div>
      ${saved.includes(course.id) ? '<span class="hero-preview__bookmark" aria-label="Saved course">Saved</span>' : ""}
    </div>
    ${totalCount ? `
      <div class="hero-preview__progress">
        <p>${completedCount} of ${totalCount} lessons complete</p>
        <h3>${escapeHTML(course.title)}</h3>
        ${nextTitle ? `<p class="hero-preview__next-lesson">${escapeHTML(nextTitle)}</p>` : ""}
        <div class="hero-preview__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>
      </div>` : ""}
    ${nextTitle ? `<a class="hero-preview__action" href="skill.html?skill=${encodeURIComponent(course.id)}">Continue learning <span aria-hidden="true">→</span></a>`
      : `<a class="hero-preview__action" href="skill.html?skill=${encodeURIComponent(course.id)}">Review course <span aria-hidden="true">→</span></a>`}
    <div class="hero-preview__exchange-gate hero-preview__exchange-gate--member" id="home-exchange-board" role="status" aria-live="polite">
      Loading exchange information…
    </div>`;
  renderHomeExchangePanel();
}

async function renderHomeExchangePanel() {
  const panel = document.getElementById("home-exchange-board");
  if (!panel) return;
  const user = getCurrentUser();
  if (!user?.id) return;
  panel.innerHTML = '<span>Loading exchange information…</span>';
  try {
    const entries = await backend.loadMatches(user.id);
    if (document.getElementById("home-exchange-board") !== panel) return;
    if (!Array.isArray(entries) || !entries.length) {
      panel.innerHTML = `
        <strong>Set what you want to learn and teach to find compatible members.</strong>
        <a href="swap.html">Set exchange goals</a>`;
      return;
    }
    const peers = new Map();
    entries.forEach((entry) => {
      if (!entry.user_id || entry.user_id === user.id) return;
      let peer = peers.get(entry.user_id);
      if (!peer) {
        peer = {
          name: typeof entry.name === "string" ? entry.name : "Skillex learner",
          skills: []
        };
        peers.set(entry.user_id, peer);
      }
      const skill = skillCatalog.find((item) => item.id === entry.skill_id)?.title
        || entry.custom_skill
        || entry.skill_id
        || "";
      if (skill && !peer.skills.includes(skill)) peer.skills.push(skill);
    });
    const uniquePeers = [...peers.values()];
    const memberCount = uniquePeers.length;
    panel.innerHTML = `
      <p class="home-board-count">${memberCount} member profile${memberCount === 1 ? "" : "s"} available</p>
      ${uniquePeers.slice(0, 3).map((peer) => `
        <article class="home-match-row">
          <strong>${escapeHTML(peer.name)}</strong>
          <span>${escapeHTML(peer.skills.join(", "))}</span>
        </article>`).join("")}`;
  } catch (error) {
    console.error("Could not load home exchange information:", error);
    if (document.getElementById("home-exchange-board") !== panel) return;
    panel.innerHTML = '<strong>Exchange information could not be loaded.</strong><button type="button" data-home-exchange-retry>Try again</button>';
    panel.querySelector("[data-home-exchange-retry]")?.addEventListener("click", renderHomeExchangePanel);
  }
}

function initializePage() {
  updateAuthLinks();
  if (!ensureProtectedAccess()) return;
  attachPasswordVisibility();
  const page = window.SKILLEX_ROUTE_URL?.pathname.split("/").pop() || "";
  window.__SKILLEX_MESSAGES_CLEANUP?.();
  window.__SKILLEX_MESSAGES_CLEANUP = null;
  if (page === "messages.html") initializeMessagesPage();
  if (page === "login.html") showLoginRequirementNotice();
  if (page === "index.html") renderHomePage(true);
  applyAccessibilityPreferences();
  syncSettingsPreferences();
  window.SkillexSettingsNavigation?.initialize();
  window.SkillexAppLifecycle?.initSettings();
  initializeSwapNotifications(true);
  attachFormDrafts();
  attachBrowseInteractions();
  renderDashboard();
  renderSavedSkillsPage();
  renderSkillDetailPage();
  attachAuthForms();
  initializeAccessRequestPage().catch((error) => {
    console.error("Could not initialize the Skillex access request page:", error);
    showBackendStatus("We couldn't load your request status. Refresh the page to try again.");
  });
  attachContactForm();
  attachSwapPage();
  renderSwapSummary();
  attachProfileImage();
  renderCommunities();
  attachDiscussionForm();
  renderCommunityDashboard();
  loadPublishedContent().catch((error) => console.error("Could not load Skillex content:", error));
}

function showInvitationAccountStatus(session, error) {
  const status = document.getElementById("complete-invitation-account");
  if (!status) return;

  const routeUrl = window.SKILLEX_ROUTE_URL || new URL(window.location.href);
  const callbackParams = new URLSearchParams(routeUrl.search);
  new URLSearchParams(routeUrl.hash.replace(/^#/, "")).forEach((value, key) => callbackParams.set(key, value));
  const callbackError = callbackParams.get("error_description") || callbackParams.get("error_code");

  if (error || callbackError) {
    status.textContent = getUserFacingError(
      error || new Error(callbackError),
      "We couldn't verify this invitation. Open the latest invitation email and try again."
    );
  } else if (session?.user && (
    callbackParams.get("type") === "invite"
    || routeUrl.searchParams.has("requestId")
    || session.user.user_metadata?.access_request_id
  )) {
    const email = session.user.email;
    const nameInput = document.querySelector('#complete-invitation-form input[name="name"]');
    if (nameInput && !nameInput.value) {
      nameInput.value = session.user.user_metadata?.display_name || "";
    }
    status.textContent = email
      ? `Invitation verified for ${email}. Choose a password to finish setting up your account.`
      : "Invitation verified. Choose a password to finish setting up your account.";
  } else {
    status.textContent = "Open the latest Skillex invitation email in this browser to verify your account before choosing a password.";
  }
  status.hidden = false;
}

async function initializeApp() {
  showPendingToast();

  const legacyUsers = readStorage(STORAGE_KEYS.users, null);
  if (Array.isArray(legacyUsers)) {
    saveUsers(legacyUsers
      .filter((user) => user && typeof user === "object")
      .map(({ password, ...user }) => user));
  }
  const clearAuthCallbackUrl = () => {
    const routeUrl = window.SKILLEX_ROUTE_URL;
    const callbackParams = new URLSearchParams(routeUrl?.search || window.location.search);
    new URLSearchParams((routeUrl?.hash || window.location.hash).replace(/^#/, ""))
      .forEach((value, key) => callbackParams.set(key, value));
    if (["access_token", "refresh_token", "error", "error_description", "code"]
      .some((key) => callbackParams.has(key))) {
      history.replaceState(
        { skillexRoute: `${routeUrl?.pathname || window.location.pathname}${routeUrl?.search || ""}` },
        "",
        window.location.origin
      );
    }
  };

  const page = window.SKILLEX_ROUTE_URL?.pathname.split("/").pop() || "";
  const immediatePages = new Set([
    "index.html",
    "about.html",
    "browse.html",
    "contact.html",
    "privacy.html",
    "settings.html",
    "swap.html",
    "communities.html",
    "login.html",
    "signup.html",
    "skill.html",
    "complete-profile.html",
    "forgot-password.html",
    "reset-password.html",
    "terms.html"
  ]);
  const protectedPages = new Set(["dashboard.html", "profile.html", "saved-skills.html", "messages.html"]);
  const coursePages = new Set(["browse.html", "skill.html", "dashboard.html", "saved-skills.html"]);
  const userDataPages = new Set(["browse.html", "dashboard.html", "profile.html", "saved-skills.html", "settings.html", "swap.html", "communities.html", "messages.html"]);
  const currentUser = getCurrentUser();
  if (immediatePages.has(page) || (protectedPages.has(page) && currentUser?.id)) {
    initializePage();
    window.SkillexPageSkeleton?.hide();
    const pageAtStart = window.SKILLEX_ROUTE_URL?.pathname.split("/").pop() || page;
    const isCurrentPage = () => (window.SKILLEX_ROUTE_URL?.pathname.split("/").pop() || "") === pageAtStart;
    Promise.resolve().then(() => {
      const sessionTask = (async () => {
      let userId = "";
      try {
        const session = await backend.getSession();
        if (pageAtStart === "complete-profile.html") showInvitationAccountStatus(session);
        const invitationSetupRoute = getInvitationSetupRoute(session, window.location.href, pageAtStart);
        clearAuthCallbackUrl();
        if (invitationSetupRoute) {
          navigateTo(invitationSetupRoute, "replace");
          return;
        }
        if (!session) {
          saveCurrentUser(null);
        } else {
          const profile = await backend.loadProfile(session.user, skillCatalog);
          saveCurrentUser(profile);
          userId = profile.id;
        }
      } catch (error) {
        reportBackendError(error, "connect to Skillex");
        if (pageAtStart === "complete-profile.html") showInvitationAccountStatus(null, error);
        if (navigator.onLine !== false && !isNetworkFailure(error)) saveCurrentUser(null);
        else userId = getCurrentUser()?.id || "";
        clearAuthCallbackUrl();
      }
      updateAuthLinks();
      if (!ensureProtectedAccess()) return;
      if (!userId && getCurrentUser()?.id) userId = getCurrentUser().id;
      if (userId && userDataPages.has(pageAtStart)) {
        if (navigator.onLine === false) {
          showOfflineLearningSaved();
        } else {
          try {
            await hydrateUserData(userId);
          } catch (error) {
            reportBackendError(error, "load Skillex learning data");
          }
        }
      }
      await syncOfflineLearningChanges();
      initializeSwapNotifications(true);
      if (!isCurrentPage()) return;
      if (pageAtStart === "index.html") renderHomePage(false);
      if (pageAtStart === "browse.html") window.SkillexRefreshBrowse?.();
      if (pageAtStart === "dashboard.html") renderDashboard();
      if (pageAtStart === "saved-skills.html") renderSavedSkillsPage();
      if (pageAtStart === "swap.html") renderSwapRequests();
      if (pageAtStart === "communities.html") {
        renderCommunities();
        renderCommunityDashboard();
      }
      })();
      const courseTask = (async () => {
      if (!coursePages.has(pageAtStart) && pageAtStart !== "index.html") return;
      try {
        await hydrateCourseCatalog();
        window.__SKILLEX_CATALOG_LOAD_FAILED = false;
      } catch (error) {
        window.__SKILLEX_CATALOG_LOAD_FAILED = true;
        reportBackendError(error, "load course content");
        }
      if (!isCurrentPage()) return;
      if (pageAtStart === "index.html") renderHomePage(false);
      if (pageAtStart === "browse.html") window.SkillexRefreshBrowse?.();
      if (pageAtStart === "skill.html") renderSkillDetailPage();
      if (pageAtStart === "dashboard.html") renderDashboard();
      if (pageAtStart === "saved-skills.html") renderSavedSkillsPage();
      })();
      return Promise.allSettled([sessionTask, courseTask]);
    });
    return true;
  }

  try {
    const session = await backend.getSession();
    const invitationSetupRoute = getInvitationSetupRoute(session, window.location.href, page);
    clearAuthCallbackUrl();
    if (invitationSetupRoute) {
      navigateTo(invitationSetupRoute, "replace");
      return true;
    }
    if (!session) {
      saveCurrentUser(null);
    } else {
      const profile = await backend.loadProfile(session.user, skillCatalog);
      saveCurrentUser(profile);
    }
  } catch (error) {
    reportBackendError(error, "connect to Skillex");
    if (navigator.onLine !== false && !isNetworkFailure(error)) saveCurrentUser(null);
    clearAuthCallbackUrl();
  }

  if (!ensureProtectedAccess()) return;

  const pendingLoads = [];
  if (coursePages.has(page)) pendingLoads.push(hydrateCourseCatalog());
  if (userDataPages.has(page) && getCurrentUser()?.id && navigator.onLine !== false) {
    pendingLoads.push(hydrateUserData(getCurrentUser().id));
  }
  const loadResults = await Promise.allSettled(pendingLoads);
  loadResults.forEach((result) => {
    if (result.status === "rejected") reportBackendError(result.reason, "load Skillex learning data");
  });
  await syncOfflineLearningChanges();
  initializePage();
  return true;
}

window.SkillexAppReady = initializeApp()
  .then((ready) => {
    if (ready) window.SkillexPageSkeleton?.hide();
    return ready;
  })
  .catch((error) => {
    console.error("Skillex failed to initialize:", error);
    showBackendStatus("Skillex could not finish loading. Refresh the page to try again.");
    window.SkillexPageSkeleton?.hide();
    return false;
  });
})();