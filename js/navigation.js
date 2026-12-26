(() => {
  const routeKey = "skillex-current-route";
  const initialUrl = new URL(window.location.href);
  const appPages = new Set([
    "about.html",
    "browse.html",
    "communities.html",
    "complete-profile.html",
    "contact.html",
    "dashboard.html",
    "forgot-password.html",
    "index.html",
    "login.html",
    "messages.html",
    "privacy.html",
    "profile.html",
    "reset-password.html",
    "saved-skills.html",
    "settings.html",
    "signup.html",
    "skill.html",
    "swap.html",
    "terms.html"
  ]);
  const resolveRoute = (url) => {
    if (url.origin !== window.location.origin) return null;
    if (url.pathname.endsWith(".html")) {
      return appPages.has(url.pathname.split("/").pop()) ? url : null;
    }

    const pathname = url.pathname.replace(/\/+$/, "");
    const filename = pathname.split("/").pop() || "index";
    if (!appPages.has(`${filename}.html`)) return null;
    return new URL(`/${filename}.html${url.search}${url.hash}`, url.origin);
  };
  const initialRoute = resolveRoute(initialUrl);
  const isDirectPage = initialUrl.pathname !== "/" && initialRoute !== null;
  const authParams = new URLSearchParams(initialUrl.search);
  new URLSearchParams(initialUrl.hash.slice(1)).forEach((value, key) => authParams.set(key, value));
  const authType = authParams.get("type");
  const isAuthCallback = (url) => {
    const params = new URLSearchParams(url.search);
    new URLSearchParams(url.hash.slice(1)).forEach((value, key) => params.set(key, value));
    return params.has("access_token") || params.has("refresh_token") || params.has("code")
      || params.has("error") || params.has("error_description");
  };
  let route = isDirectPage
    ? `${initialRoute.pathname}${window.location.search}${window.location.hash}`
    : authType === "invite"
      ? `/complete-profile.html${window.location.search}${window.location.hash}`
      : authType === "recovery"
        ? `/reset-password.html${window.location.search}${window.location.hash}`
        : null;

  if (!route) {
    try {
      route = sessionStorage.getItem(routeKey) || "/index.html";
    } catch (error) {
      console.error("Could not restore the current Skillex page:", error);
      route = "/index.html";
    }
  }

  window.SKILLEX_ROUTE_URL = new URL(route, window.location.origin);
  let renderedRoute = isDirectPage
    ? window.SKILLEX_ROUTE_URL.href
    : new URL("/index.html", window.location.origin).href;
  if (isDirectPage) {
    try {
      sessionStorage.setItem(routeKey, route);
      if (!isAuthCallback(initialUrl)) {
        history.replaceState({ skillexRoute: route }, "", window.location.origin);
      }
    } catch (error) {
      console.error("Could not normalize the Skillex page address:", error);
    }
  }

  const pageSkeleton = window.SkillexPageSkeleton;

  function preventPageScrollOutsideOpenMenu(event) {
    const openMenu = document.querySelector(".quick-nav.is-expanded .quick-nav__menu");
    if (!openMenu || openMenu.contains(event.target)) return;
    event.preventDefault();
  }

  document.addEventListener("wheel", preventPageScrollOutsideOpenMenu, { passive: false });
  document.addEventListener("touchmove", preventPageScrollOutsideOpenMenu, { passive: false });
  document.addEventListener("keydown", (event) => {
    const openMenu = document.querySelector(".quick-nav.is-expanded .quick-nav__menu");
    if (!openMenu || openMenu.contains(event.target)) return;
    if (["ArrowDown", "ArrowUp", "End", "Home", "PageDown", "PageUp"].includes(event.key)) {
      event.preventDefault();
    }
  });

  function positionActiveIndicator(linksViewport, activeLink) {
    const update = String((Number(linksViewport.dataset.indicatorUpdate) || 0) + 1);
    linksViewport.dataset.indicatorUpdate = update;

    requestAnimationFrame(() => {
      if (!linksViewport.isConnected || !activeLink.isConnected || linksViewport.dataset.indicatorUpdate !== update) return;

      linksViewport.style.setProperty("--active-x", `${activeLink.offsetLeft}px`);
      linksViewport.style.setProperty("--active-y", `${activeLink.offsetTop}px`);
      linksViewport.style.setProperty("--active-width", `${activeLink.offsetWidth}px`);
      linksViewport.style.setProperty("--active-height", `${activeLink.offsetHeight}px`);

      if (linksViewport.dataset.indicatorReady !== "true") {
        linksViewport.dataset.indicatorReady = "true";
        linksViewport.classList.add("has-active-indicator");
      }
    });
  }

  function positionCurrentActiveIndicator(quickNav) {
    const linksViewport = quickNav.querySelector(".quick-nav__links:not(.quick-nav__menu)");
    if (!linksViewport) return;
    const activeLink = [...linksViewport.querySelectorAll(".quick-nav__link[aria-current='page']")]
      .find((link) => window.getComputedStyle(link).display !== "none");
    if (activeLink) {
      positionActiveIndicator(linksViewport, activeLink);
      return;
    }
    linksViewport.classList.remove("has-active-indicator");
    delete linksViewport.dataset.indicatorReady;
    linksViewport.style.setProperty("--active-width", "0px");
    linksViewport.style.setProperty("--active-height", "0px");
  }

  function getPageMain() {
    return [...document.querySelectorAll("main")]
      .find((main) => !main.closest(".page-skeleton")) || null;
  }

  function getRouteHashTarget(target) {
    if (!target.hash) return null;
    try {
      return document.getElementById(decodeURIComponent(target.hash.slice(1)));
    } catch (error) {
      console.error("Could not decode the Skillex page anchor:", error);
      return null;
    }
  }

  function scrollToRouteHash(target) {
    getRouteHashTarget(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function loadScripts(documentToRender) {
    const scripts = [...documentToRender.body.querySelectorAll("script")];
    const pendingScripts = [];
    scripts.forEach((sourceScript) => {
      if (sourceScript.src.endsWith("/js/navigation.js")
        || sourceScript.src.endsWith("/js/page-skeleton.js")) return;
      if (sourceScript.src.includes("/@supabase/supabase-js@2") && window.supabase?.createClient) return;
      const script = document.createElement("script");
      for (const attribute of sourceScript.attributes) {
        script.setAttribute(attribute.name, attribute.value);
      }
      if (sourceScript.src) {
        script.async = false;
        pendingScripts.push(new Promise((resolve, reject) => {
          script.addEventListener("load", resolve, { once: true });
          script.addEventListener("error", () => reject(new Error(`Could not load ${sourceScript.src}.`)), { once: true });
          document.body.append(script);
        }));
        return;
      }
      script.textContent = sourceScript.textContent;
      document.body.append(script);
    });
    return Promise.allSettled(pendingScripts).then((results) => {
      const failedScript = results.find((result) => result.status === "rejected");
      if (failedScript) throw failedScript.reason;
    });
  }

  async function replaceHead(nextDocument) {
    const stylesheetKey = (link) => {
      const href = link.getAttribute("href");
      return href ? new URL(href, window.location.href).href : null;
    };
    const existingStylesheets = new Map(
      [...document.head.querySelectorAll('link[rel~="stylesheet"]')]
        .map((link) => [stylesheetKey(link), link])
        .filter(([href]) => href)
    );
    const nextStylesheets = new Map(existingStylesheets);

    for (const sourceLink of nextDocument.head.querySelectorAll('link[rel~="stylesheet"]')) {
      const href = stylesheetKey(sourceLink);
      if (!href || nextStylesheets.has(href)) continue;

      const link = sourceLink.cloneNode(true);
      if (new URL(href).origin === window.location.origin) {
        await new Promise((resolve, reject) => {
          link.addEventListener("load", resolve, { once: true });
          link.addEventListener("error", () => reject(new Error(`Could not load stylesheet ${href}.`)), { once: true });
          document.head.append(link);
        });
      }
      nextStylesheets.set(href, link);
    }

    const headNodes = [...nextDocument.head.childNodes].map((node) => {
      if (node.nodeType === Node.ELEMENT_NODE && node.matches('link[rel~="stylesheet"]')) {
        return nextStylesheets.get(stylesheetKey(node)) || node.cloneNode(true);
      }
      return node.cloneNode(true);
    });
    document.head.replaceChildren(...headNodes);
  }

  function syncQuickNavigationPresentation(quickNav) {
    const menu = quickNav.querySelector(".quick-nav__menu");
    const navbar = quickNav.closest(".navbar");
    const navActions = navbar?.querySelector(".nav-actions");
    const menuTools = menu?.querySelector(".quick-nav__menu-tools");
    const actionThemeToggle = navActions?.querySelector(".theme-toggle");
    const menuThemeToggle = menuTools?.querySelector(".theme-toggle");
    if (actionThemeToggle && menuThemeToggle && actionThemeToggle !== menuThemeToggle) {
      menuThemeToggle.remove();
    }
    const themeToggle = actionThemeToggle || menuThemeToggle;

    if (themeToggle && navActions && menuTools) {
      const isCompactViewport = window.matchMedia("(max-width: 900px)").matches;
      if (isCompactViewport) {
        if (themeToggle.parentElement !== menuTools) menuTools.append(themeToggle);
      } else if (themeToggle.parentElement !== navActions) {
        navActions.insertBefore(themeToggle, navActions.firstChild);
      }
    }

    const isNavigationElementVisible = (element) => {
      let current = element;
      while (current && current !== navbar) {
        if (current.hidden || window.getComputedStyle(current).display === "none") return false;
        current = current.parentElement;
      }
      return Boolean(current);
    };

    const getNavigationDestination = (link) => {
      const href = link.getAttribute("href");
      return href ? new URL(href, window.location.href).href : null;
    };
    const visibleNavigationDestinations = new Set(
      [
        ...quickNav.querySelectorAll(".quick-nav__links:not(.quick-nav__menu) .quick-nav__link"),
        ...(navActions?.querySelectorAll("a[href]") || [])
      ]
        .filter((link) => isNavigationElementVisible(link))
        .map(getNavigationDestination)
        .filter(Boolean)
    );

    menu?.querySelectorAll(".quick-nav__link").forEach((link) => {
      const target = getNavigationDestination(link);
      link.dataset.primaryDuplicate = String(Boolean(target && visibleNavigationDestinations.has(target)));
      link.dataset.menuAuthHidden = String(link.hidden || link.style.display === "none");
    });

    menu?.querySelectorAll(".quick-nav__menu-group").forEach((group) => {
      const hasVisibleLink = [...group.querySelectorAll(".quick-nav__link")]
        .some((link) => link.dataset.primaryDuplicate !== "true" && link.dataset.menuAuthHidden !== "true");
      group.hidden = !hasVisibleLink;
    });
  }

  window.SkillexSyncQuickNavigation = () => {
    const quickNav = document.querySelector(".quick-nav");
    if (quickNav) syncQuickNavigationPresentation(quickNav);
  };

  function renderQuickNavigation(deferIndicator = false) {
    const siteHeader = document.querySelector(".site-header");
    if (!siteHeader) return;
    const navbar = siteHeader.querySelector(".navbar");
    const currentPage = window.SKILLEX_ROUTE_URL.pathname.split("/").pop() || "index.html";
    const authPages = new Set([
      "login.html",
      "signup.html",
      "complete-profile.html",
      "forgot-password.html",
      "reset-password.html"
    ]);
    siteHeader.classList.toggle("site-header--auth", authPages.has(currentPage));
    document.body.dataset.page = currentPage;

    const logo = siteHeader.querySelector(".logo");
    if (logo && logo.dataset.branded !== "true") {
      logo.innerHTML = `
        <svg class="brand-mark" width="38" height="38" viewBox="0 0 512 512" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="skillex-brand-flow" x1="120" y1="126" x2="397" y2="393" gradientUnits="userSpaceOnUse">
              <stop stop-color="#B9F2D8"></stop>
              <stop offset=".52" stop-color="#F7F7F2"></stop>
              <stop offset="1" stop-color="#83D9B6"></stop>
            </linearGradient>
            <linearGradient id="skillex-brand-tile" x1="64" y1="52" x2="448" y2="460" gradientUnits="userSpaceOnUse">
              <stop stop-color="#217C64"></stop>
              <stop offset="1" stop-color="#0D4C40"></stop>
            </linearGradient>
          </defs>
          <rect width="512" height="512" fill="#0B342E"></rect>
          <rect x="14" y="14" width="484" height="484" rx="112" fill="url(#skillex-brand-tile)"></rect>
          <rect x="15" y="15" width="482" height="482" rx="111" stroke="#FFFFFF" stroke-opacity=".1" stroke-width="2"></rect>
          <path class="brand-mark__flow brand-mark__flow--top" pathLength="1" d="M136 253V211a84 84 0 0 1 84-84h76a76 76 0 0 1 76 76v42" stroke="url(#skillex-brand-flow)" stroke-width="27" stroke-linecap="round" stroke-linejoin="round"></path>
          <path class="brand-mark__arrow brand-mark__arrow--down" pathLength="1" d="m337 228 35 38 35-38" stroke="#B9F2D8" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"></path>
          <path class="brand-mark__flow brand-mark__flow--bottom" pathLength="1" d="M376 259v42a84 84 0 0 1-84 84h-76a76 76 0 0 1-76-76v-42" stroke="url(#skillex-brand-flow)" stroke-width="27" stroke-linecap="round" stroke-linejoin="round"></path>
          <path class="brand-mark__arrow brand-mark__arrow--up" pathLength="1" d="m101 284 35-38 35 38" stroke="#F7F7F2" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"></path>
          <path d="m256 210 12 30 30 12-30 12-12 30-12-30-30-12 30-12 12-30Z" fill="#E7B94F"></path>
          <circle class="brand-mark__spark" cx="256" cy="252" r="5" fill="#FFF6D6"></circle>
        </svg>
        <span class="logo__wordmark">Skillex</span>
      `;
      logo.dataset.branded = "true";
    }

    // Keep an icon visible before the page controller applies the saved theme.
    const themeIcon = siteHeader.querySelector(".theme-toggle__icon");
    if (themeIcon && !themeIcon.querySelector("svg")) {
      themeIcon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
    }

    let quickNav = document.querySelector(".quick-nav");
    if (!quickNav) {
      quickNav = document.createElement("div");
      quickNav.className = "quick-nav";
      quickNav.innerHTML = `
        <div class="container">
          <nav class="quick-nav__links" aria-label="Primary navigation">
            <a class="quick-nav__link" data-mobile-primary href="index.html" data-desktop-label="Home"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg><span>Home</span></a>
            <a class="quick-nav__link" data-mobile-primary href="browse.html" data-desktop-label="Discover"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><span>Discover</span></a>
            <a class="quick-nav__link" data-mobile-primary data-auth="guest-only" data-compact-menu-only href="index.html#how-it-works" data-desktop-label="How It Works"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.36-6.36-2.12 2.12M7.76 16.24l-2.12 2.12m12.72 0-2.12-2.12M7.76 7.76 5.64 5.64"/><circle cx="12" cy="12" r="4"/></svg><span>How It Works</span></a>
            <a class="quick-nav__link" data-mobile-primary data-auth="guest-only" data-compact-menu-only href="communities.html" data-desktop-label="Community"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1zm13-9a3 3 0 1 0-1-5.8M18 14a5 5 0 0 1 3 4.6v1"/></svg><span>Community</span></a>
            <a class="quick-nav__link" data-mobile-primary href="dashboard.html" data-auth="dashboard" data-desktop-label="Dashboard" hidden><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg><span>Dashboard</span></a>
            <a class="quick-nav__link" data-mobile-menu-only data-auth="member-only" href="swap.html" data-desktop-label="Exchange"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h15l-3-3M20 17H5l3 3"/></svg><span>Exchange</span></a>
            <a class="quick-nav__link" data-mobile-menu-only data-auth="member-only" href="communities.html"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1zm13-9a3 3 0 1 0-1-5.8M18 14a5 5 0 0 1 3 4.6v1"/></svg><span>Community</span></a>
          </nav>
          <nav class="quick-nav__links quick-nav__menu" id="quick-nav-menu" aria-label="More navigation" hidden>
            <div class="quick-nav__menu-intro">
              <strong>Explore Skillex</strong>
              <span>Go straight to a page</span>
            </div>
            <section class="quick-nav__menu-group" aria-labelledby="quick-nav-menu-learning">
              <h2 id="quick-nav-menu-learning">Your learning</h2>
              <div class="quick-nav__menu-items">
                <a class="quick-nav__link" href="dashboard.html" data-auth="dashboard"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg><span>My learning</span></a>
                <a class="quick-nav__link" href="saved-skills.html" data-auth="member-only" hidden><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/></svg><span>Saved skills</span></a>
              </div>
            </section>
            <section class="quick-nav__menu-group" aria-labelledby="quick-nav-menu-explore">
              <h2 id="quick-nav-menu-explore">Explore</h2>
              <div class="quick-nav__menu-items">
                <a class="quick-nav__link" href="index.html#how-it-works" data-auth="guest-only"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.36-6.36-2.12 2.12M7.76 16.24l-2.12 2.12m12.72 0-2.12-2.12M7.76 7.76 5.64 5.64"/><circle cx="12" cy="12" r="4"/></svg><span>How It Works</span></a>
                <a class="quick-nav__link" href="communities.html" data-auth="guest-only"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1zm13-9a3 3 0 1 0-1-5.8M18 14a5 5 0 0 1 3 4.6v1"/></svg><span>Community</span></a>
              </div>
            </section>
            <section class="quick-nav__menu-group" aria-labelledby="quick-nav-menu-connect">
              <h2 id="quick-nav-menu-connect">Connect</h2>
              <div class="quick-nav__menu-items">
                <a class="quick-nav__link" href="messages.html" data-auth="member-only" hidden><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.5a2 2 0 0 1-2-2z"/><path d="M8 8h8m-8 4h5"/></svg><span>Messages</span><span class="messages-nav-badge" data-message-count hidden></span></a>
                <a class="quick-nav__link" href="communities.html" data-auth="member-only"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1zm13-9a3 3 0 1 0-1-5.8M18 14a5 5 0 0 1 3 4.6v1"/></svg><span>Community</span></a>
                <a class="quick-nav__link" href="swap.html" data-auth="member-only" aria-label="Exchange"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h15l-3-3M20 17H5l3 3"/></svg><span>Exchange</span></a>
              </div>
            </section>
            <section class="quick-nav__menu-group" aria-labelledby="quick-nav-menu-account">
              <h2 id="quick-nav-menu-account">Account</h2>
              <div class="quick-nav__menu-items">
                <a class="quick-nav__link" href="settings.html" data-auth="settings" hidden><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1 .1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.8-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.8 1l1.7-.7 1.4 2.4a7 7 0 0 1 0 2Z" transform="translate(-1 -1) scale(1.08)"/></svg><span>Settings</span></a>
                <a class="quick-nav__link" href="profile.html" data-auth="profile"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><span>Profile</span></a>
                <a class="quick-nav__link" href="login.html" data-auth="login"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg><span>Login</span></a>
                <a class="quick-nav__link" href="signup.html" data-auth="request-access"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14m-7-7h14"/></svg><span>Request invitation</span></a>
              </div>
            </section>
            <section class="quick-nav__menu-group" aria-labelledby="quick-nav-menu-info">
              <h2 id="quick-nav-menu-info">About Skillex</h2>
              <div class="quick-nav__menu-items">
                <a class="quick-nav__link" href="about.html"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/></svg><span>About</span></a>
                <a class="quick-nav__link" href="contact.html"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg><span>Contact</span></a>
                <a class="quick-nav__link" href="privacy.html"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.4 2.9 8.4 7 10 4.1-1.6 7-5.6 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg><span>Privacy</span></a>
                <a class="quick-nav__link" href="terms.html"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6m-6 4h6"/></svg><span>Terms</span></a>
              </div>
            </section>
            <div class="quick-nav__menu-tools">
              <span>Appearance</span>
            </div>
          </nav>
          <button class="quick-nav__more" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="quick-nav-menu"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg><span>Menu</span></button>
        </div>
      `;
    }

    const navActions = navbar?.querySelector(".nav-actions");
    if (navbar && quickNav.parentElement !== navbar) navbar.append(quickNav);
    if (navbar && navActions && quickNav.nextElementSibling !== navActions) {
      navbar.insertBefore(quickNav, navActions);
    }

    let menuBackdrop = document.querySelector(".quick-nav__backdrop");
    if (!menuBackdrop) {
      menuBackdrop = document.createElement("div");
      menuBackdrop.className = "quick-nav__backdrop";
      menuBackdrop.setAttribute("aria-hidden", "true");
      menuBackdrop.hidden = true;
      document.body.insertBefore(menuBackdrop, siteHeader);
    }

    navActions?.querySelector(".nav-request")?.remove();

    const moreButton = quickNav.querySelector(".quick-nav__more");
    const menu = quickNav.querySelector(".quick-nav__menu");
    const closedLabel = () => {
      const currentPageLabel = [...menu.querySelectorAll(".quick-nav__link[aria-current='page']")]
        .find((link) => link.dataset.primaryDuplicate !== "true" && link.dataset.menuAuthHidden !== "true")
        ?.querySelector("span")?.textContent.trim();
      return currentPageLabel ? `Open menu. Current page: ${currentPageLabel}` : "Open menu";
    };
    const setExpanded = (expanded) => {
      quickNav.classList.toggle("is-expanded", expanded);
      siteHeader?.classList.toggle("quick-nav-open", expanded);
      moreButton.setAttribute("aria-expanded", String(expanded));
      moreButton.setAttribute("aria-label", expanded ? "Close menu" : closedLabel());
      menu.hidden = !expanded;
      const backdrop = document.querySelector(".quick-nav__backdrop");
      if (backdrop) backdrop.hidden = !expanded;
      positionCurrentActiveIndicator(quickNav);
    };
    quickNav.classList.remove("is-expanded");
    siteHeader?.classList.remove("quick-nav-open");
    menu.hidden = true;
    menuBackdrop.hidden = true;
    moreButton.setAttribute("aria-expanded", "false");
    moreButton.setAttribute("aria-label", closedLabel());

    if (quickNav.dataset.moreBound !== "true") {
      quickNav.dataset.moreBound = "true";
      moreButton.addEventListener("click", () => {
        const expanded = !quickNav.classList.contains("is-expanded");
        setExpanded(expanded);
        if (expanded) {
          const firstMoreLink = [...menu.querySelectorAll(".quick-nav__link")]
            .find((link) => link.dataset.primaryDuplicate !== "true"
              && link.dataset.menuAuthHidden !== "true"
              && window.getComputedStyle(link).display !== "none");
          firstMoreLink?.focus({ preventScroll: true });
        }
      });
      quickNav.addEventListener("click", (event) => {
        if (event.target.closest(".quick-nav__link")) {
          setExpanded(false);
        }
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !quickNav.classList.contains("is-expanded")) return;
        setExpanded(false);
        moreButton.focus({ preventScroll: true });
      });
      document.addEventListener("click", (event) => {
        const eventPath = event.composedPath();
        if (!eventPath.includes(quickNav) && !eventPath.includes(moreButton)) setExpanded(false);
      });
    }

    const parentPages = {
      "complete-profile.html": "dashboard.html",
      "forgot-password.html": "index.html",
      "login.html": "index.html",
      "profile.html": "dashboard.html",
      "reset-password.html": "dashboard.html",
      "signup.html": "index.html",
      "skill.html": "browse.html",
      "terms.html": "index.html",
      "privacy.html": "index.html"
    };
    const activePage = parentPages[currentPage] || (appPages.has(currentPage) ? currentPage : "index.html");
    quickNav.querySelectorAll(".quick-nav__link").forEach((link) => {
      const labelSpan = link.querySelector("span");
      if (window.matchMedia("(min-width: 768px)").matches) {
        if (link.dataset.desktopLabel && labelSpan) labelSpan.textContent = link.dataset.desktopLabel;
      } else if (labelSpan) {
        const mobileLabels = {
          "index.html": "Home",
          "browse.html": "Discover",
          "dashboard.html": "Dashboard",
          "messages.html": "Messages",
          "swap.html": "Exchange",
          "communities.html": "Community",
          "saved-skills.html": "Saved",
          "settings.html": "Settings"
        };
        const target = link.getAttribute("href")?.split("/").pop();
        if (target && mobileLabels[target]) labelSpan.textContent = mobileLabels[target];
      }
      const label = labelSpan?.textContent.trim();
      if (label) link.setAttribute("aria-label", label);
      const targetUrl = new URL(link.getAttribute("href"), window.location.origin);
      const targetPage = targetUrl.pathname.split("/").pop() || "index.html";
      const targetAnchorMatches = !targetUrl.hash || targetUrl.hash === window.SKILLEX_ROUTE_URL.hash;
      if (activePage === targetPage && targetAnchorMatches) {
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
      } else {
        link.classList.remove("active");
        link.removeAttribute("aria-current");
      }
    });

    syncQuickNavigationPresentation(quickNav);
    const currentPageInMenu = [...menu.querySelectorAll(".quick-nav__link[aria-current='page']")]
      .find((link) => link.dataset.primaryDuplicate !== "true" && link.dataset.menuAuthHidden !== "true");
    moreButton.classList.toggle("has-current-page", Boolean(currentPageInMenu));
    if (!quickNav.classList.contains("is-expanded")) {
      moreButton.setAttribute("aria-label", closedLabel());
    }

    if (!deferIndicator) positionCurrentActiveIndicator(quickNav);

    const pageBackTargets = {
      "about.html": ["index.html", "Home"],
      "communities.html": ["index.html", "Home"],
      "complete-profile.html": ["index.html", "Home"],
      "contact.html": ["index.html", "Home"],
      "dashboard.html": ["index.html", "Home"],
      "forgot-password.html": ["login.html", "Login"],
      "login.html": ["index.html", "Home"],
      "privacy.html": ["index.html", "Home"],
      "profile.html": ["dashboard.html", "Dashboard"],
      "reset-password.html": ["login.html", "Login"],
      "saved-skills.html": ["dashboard.html", "Dashboard"],
      "settings.html": ["index.html", "Home"],
      "signup.html": ["index.html", "Home"],
      "skill.html": ["browse.html", "Discover"],
      "swap.html": ["index.html", "Home"],
      "terms.html": ["index.html", "Home"]
    };
    const backTarget = pageBackTargets[currentPage];
    const main = getPageMain();
    if (backTarget && main && !main.querySelector(".page-back-link")) {
      const backLink = document.createElement("a");
      backLink.className = "page-back-link";
      backLink.href = backTarget[0];
      backLink.setAttribute("aria-label", `Back to ${backTarget[1]}`);
      backLink.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6M9 12h12"/></svg><span>Back to ${backTarget[1]}</span>`;
      main.prepend(backLink);
    }

    if (quickNav.dataset.indicatorResizeBound !== "true") {
      quickNav.dataset.indicatorResizeBound = "true";
      window.addEventListener("resize", () => {
        syncQuickNavigationPresentation(quickNav);
        const menuLink = [...(menu?.querySelectorAll(".quick-nav__link[aria-current='page']") || [])]
          .find((link) => link.dataset.primaryDuplicate !== "true"
            && link.dataset.menuAuthHidden !== "true"
            && window.getComputedStyle(link).display !== "none");
        const currentLink = [...quickNav.querySelectorAll(".quick-nav__links:not(.quick-nav__menu) .quick-nav__link[aria-current='page']")]
          .find((link) => window.getComputedStyle(link).display !== "none");
        moreButton.classList.toggle("has-current-page", Boolean(menuLink && !currentLink));
        positionCurrentActiveIndicator(quickNav);
      }, { passive: true });
    }
  }

  async function renderPage(html, target, sequence) {
    pageSkeleton?.show(target.pathname);
    const nextDocument = new DOMParser().parseFromString(html, "text/html");
    const quickNavigation = document.querySelector(".quick-nav");
    const bodyNodes = [...nextDocument.body.childNodes].map((node) => node.cloneNode(true));
    document.title = nextDocument.title;
    document.documentElement.lang = nextDocument.documentElement.lang || "en";
    await replaceHead(nextDocument);
    if (sequence !== navigationSequence) return;
    window.SkillexSettingsNavigation?.destroy();
    document.body.replaceChildren(...bodyNodes, pageSkeleton.element);
    document.body.classList.toggle("dark", document.documentElement.classList.contains("dark"));
    window.SKILLEX_ROUTE_URL = target;
    renderedRoute = target.href;
    if (quickNavigation) {
      const siteHeader = document.querySelector(".site-header");
      if (siteHeader) document.body.insertBefore(quickNavigation, siteHeader.nextSibling);
      else document.body.append(quickNavigation);
    }
    renderQuickNavigation();
    getPageMain()?.setAttribute("aria-busy", "true");
    await loadScripts(nextDocument);
    if (sequence !== navigationSequence) return;
    if (!window.SkillexAppReady) throw new Error("Skillex did not report app readiness.");
    const initialized = await window.SkillexAppReady;
    if (sequence === navigationSequence) {
      const quickNav = document.querySelector(".quick-nav");
      if (quickNav) positionCurrentActiveIndicator(quickNav);
      getPageMain()?.removeAttribute("aria-busy");
      if (getRouteHashTarget(target)) scrollToRouteHash(target);
      else if (initialized) window.scrollTo(0, 0);
    }
  }

  let navigationSequence = 0;

  async function navigate(url, historyMode = "push") {
    const requestedUrl = new URL(url, window.location.origin);
    const target = resolveRoute(requestedUrl);
    if (!target) {
      window.location.assign(requestedUrl.href);
      return;
    }

    const currentRoute = window.SKILLEX_ROUTE_URL;
    if (target.hash && currentRoute.pathname === target.pathname && currentRoute.search === target.search) {
      if (target.href === renderedRoute) {
        scrollToRouteHash(target);
        return;
      }
      const routePath = `${target.pathname}${target.search}${target.hash}`;
      window.SKILLEX_ROUTE_URL = target;
      renderedRoute = target.href;
      try {
        sessionStorage.setItem(routeKey, routePath);
      } catch (error) {
        console.error("Could not save the current Skillex page:", error);
      }
      if (historyMode === "push") {
        history.pushState({ skillexRoute: routePath }, "", window.location.origin);
      } else if (historyMode === "replace" && !isAuthCallback(target)) {
        history.replaceState({ skillexRoute: routePath }, "", window.location.origin);
      }
      renderQuickNavigation();
      scrollToRouteHash(target);
      return;
    }

    if (target.href === renderedRoute) return;

    const sequence = ++navigationSequence;
    const routePath = `${target.pathname}${target.search}${target.hash}`;
    getPageMain()?.setAttribute("aria-busy", "true");
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 20000);
      let response;
      try {
        response = await fetch(routePath, {
          headers: { "X-Skillex-Navigation": "1" },
          signal: controller.signal
        });
      } finally {
        window.clearTimeout(timeout);
      }
      if (!response.ok) throw Object.assign(new Error("Page request failed."), { status: response.status });
      const html = await response.text();
      if (sequence !== navigationSequence) return;
      try {
        sessionStorage.setItem(routeKey, routePath);
      } catch (error) {
        console.error("Could not save the current Skillex page:", error);
      }
      if (historyMode === "push") {
        history.pushState({ skillexRoute: routePath }, "", window.location.origin);
      } else if (historyMode === "replace" && !isAuthCallback(target)) {
        history.replaceState({ skillexRoute: routePath }, "", window.location.origin);
      }
      await renderPage(html, target, sequence);
    } catch (error) {
      if (sequence === navigationSequence) {
        console.error("Skillex page navigation failed:", error);
        pageSkeleton?.hide();
        const status = Number(error?.status) || 0;
        let message = "We couldn't load this page. Please try again.";
        if (navigator.onLine === false) {
          message = "You're offline. Reconnect to open this page.";
        } else if (error?.name === "AbortError") {
          message = "This page took too long to load. Check your connection and try again.";
        } else if (status === 404) {
          message = "This page could not be found. Choose another page or go back.";
        } else if (status === 401 || status === 403) {
          message = "You need the right Skillex access to open this page. Log in or request an invitation.";
        } else if (status >= 500) {
          message = "Skillex is temporarily unavailable. Please try again in a moment.";
        } else if (error instanceof TypeError || /could not load .*https?:/i.test(error?.message || "")) {
          message = "We couldn't reach Skillex. Check your connection and try again.";
        }
        window.SkillexShowToast?.(message, "error", 7500);
        getPageMain()?.removeAttribute("aria-busy");
      }
    }
  }

  function replaceRouteState(url) {
    const target = resolveRoute(new URL(url, window.location.origin));
    if (!target) return false;
    const routePath = `${target.pathname}${target.search}${target.hash}`;
    window.SKILLEX_ROUTE_URL = target;
    renderedRoute = target.href;
    try {
      sessionStorage.setItem(routeKey, routePath);
    } catch (error) {
      console.error("Could not save the current Skillex page:", error);
    }
    history.replaceState({ skillexRoute: routePath }, "", window.location.origin);
    return true;
  }

  window.SkillexNavigate = navigate;
  window.SkillexReplaceRouteState = replaceRouteState;
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest("a[href]");
    if (!anchor || anchor.target && anchor.target !== "_self" || anchor.hasAttribute("download")) return;
    if (anchor.getAttribute("href")?.startsWith("#")) return;
    const target = resolveRoute(new URL(anchor.href, window.location.href));
    if (!target) return;
    event.preventDefault();
    navigate(target.href);
  });

  window.addEventListener("popstate", (event) => {
    const directRoute = resolveRoute(new URL(window.location.href))?.href || "/index.html";
    navigate(event.state?.skillexRoute || directRoute, "none");
  });

  window.addEventListener("offline", () => {
    window.SkillexShowToast?.("You're offline. Pages and saved actions may be unavailable until you reconnect.", "error", 8000);
  });
  window.addEventListener("online", () => {
    window.SkillexShowToast?.("You're back online. You can try that action again.", "success", 5000);
  });

  renderQuickNavigation();
  if (window.SKILLEX_ROUTE_URL.hash) {
    requestAnimationFrame(() => scrollToRouteHash(window.SKILLEX_ROUTE_URL));
  }
  const settleActiveIndicator = () => {
    const quickNav = document.querySelector(".quick-nav");
    if (quickNav) positionCurrentActiveIndicator(quickNav);
  };
  if (document.readyState === "complete") {
    requestAnimationFrame(settleActiveIndicator);
  } else {
    window.addEventListener("load", settleActiveIndicator, { once: true });
  }
  const getNavigationViewport = () => [
    window.matchMedia("(min-width: 768px)").matches,
    window.matchMedia("(min-width: 901px)").matches
  ].join(":");
  let navigationViewport = getNavigationViewport();
  let navigationResizeFrame = 0;
  window.addEventListener("resize", () => {
    const nextViewport = getNavigationViewport();
    if (nextViewport === navigationViewport) return;
    navigationViewport = nextViewport;
    window.cancelAnimationFrame(navigationResizeFrame);
    navigationResizeFrame = window.requestAnimationFrame(() => {
      navigationResizeFrame = 0;
      renderQuickNavigation();
    });
  }, { passive: true });
  if (!isDirectPage && window.SKILLEX_ROUTE_URL.pathname !== "/"
    && window.SKILLEX_ROUTE_URL.pathname !== "/index.html") {
    navigate(window.SKILLEX_ROUTE_URL, "replace");
  }
})();
