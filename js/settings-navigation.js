(() => {
  let observer = null;

  function initialize() {
    const navs = [...document.querySelectorAll(".settings-nav, .settings-nav-mobile")];
    if (!navs.length || navs.some((nav) => nav.dataset.bound === "true")) return;

    const buttons = navs.flatMap((nav) => [...nav.querySelectorAll("[data-settings-target]")]);
    const mobileButtons = [...document.querySelectorAll(".settings-nav-mobile [data-settings-target]")];
    let activeTarget = null;
    const prefersReducedMotion = () => document.documentElement.classList.contains("reduce-motion")
      || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const setActive = (targetId, revealMobileButton = false) => {
      if (!targetId) return;
      activeTarget = targetId;
      buttons.forEach((button) => {
        const isActive = button.dataset.settingsTarget === targetId;
        button.classList.toggle("is-active", isActive);
        if (isActive) button.setAttribute("aria-current", "location");
        else button.removeAttribute("aria-current");
      });
      if (revealMobileButton) {
        const mobileButton = mobileButtons.find((button) => button.dataset.settingsTarget === targetId);
        mobileButton?.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "nearest",
          inline: "center"
        });
      }
    };

    const scrollToSection = (targetId) => {
      const section = document.getElementById(targetId);
      if (!section) {
        console.error(`The settings section "${targetId}" could not be found.`);
        window.SkillexShowToast?.("This settings section is unavailable. Please refresh and try again.", "error");
        return;
      }

      setActive(section.id, true);
      section.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      section.focus({ preventScroll: true });
    };

    navs.forEach((nav) => {
      nav.dataset.bound = "true";
      nav.addEventListener("click", (event) => {
        const button = event.target.closest("[data-settings-target]");
        if (!button || !nav.contains(button)) return;
        scrollToSection(button.dataset.settingsTarget);
      });
    });

    const initialTarget = buttons.find((button) => button.getAttribute("aria-current") === "location")
      ?.dataset.settingsTarget || buttons[0]?.dataset.settingsTarget;
    setActive(initialTarget);
    if (window.IntersectionObserver) {
      const sections = [...new Set(buttons.map((button) => button.dataset.settingsTarget))]
        .map((targetId) => document.getElementById(targetId))
        .filter(Boolean);
      observer = new window.IntersectionObserver((entries) => {
        const current = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top)[0];
        if (current && current.target.id !== activeTarget) setActive(current.target.id, true);
      }, { rootMargin: "-15% 0px -70% 0px", threshold: 0 });
      sections.forEach((section) => observer.observe(section));
    }
  }

  function destroy() {
    observer?.disconnect();
    observer = null;
  }

  window.SkillexSettingsNavigation = { destroy, initialize };
  initialize();
})();
