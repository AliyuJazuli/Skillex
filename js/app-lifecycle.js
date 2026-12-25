(() => {
  let installPromptEvent = null;
  let registrationPromise = null;
  let applyUpdateOnControllerChange = false;
  let installedOnDevice = false;
  const dismissedUpdateKey = "skillex-update-dismissed-version";

  const appVersion = () => window.SKILLEX_APP_VERSION || "unknown";
  const setStatus = (id, message, state = "info") => {
    const status = document.getElementById(id);
    if (!status) return;
    status.textContent = message;
    status.dataset.state = state;
  };
  const updateStatus = (message, state) => setStatus("app-update-status", message, state);
  const installStatus = (message, state) => setStatus("app-install-status", message, state);
  const isInstalled = () => window.matchMedia?.("(display-mode: standalone)").matches
    || navigator.standalone === true
    || installedOnDevice;

  function isUpdatePromptDismissed() {
    try {
      return sessionStorage.getItem(dismissedUpdateKey) === appVersion();
    } catch (error) {
      console.error("Could not read the update prompt preference:", error);
      return false;
    }
  }

  function dismissUpdatePrompt() {
    try {
      sessionStorage.setItem(dismissedUpdateKey, appVersion());
    } catch (error) {
      console.error("Could not save the update prompt preference:", error);
    }
  }

  function showUpdateDialog(registration, force = false) {
    if (!registration?.waiting) return false;
    if (!force && isUpdatePromptDismissed()) {
      updateStatus("An update is ready. Select Check for updates when you want to install it.", "ready");
      return false;
    }

    updateStatus("A new version is ready to install.", "ready");
    const dialog = document.getElementById("app-update-dialog");
    if (dialog && !dialog.open) dialog.showModal();
    return true;
  }

  function watchRegistration(registration) {
    registration.addEventListener("updatefound", () => {
      const installingWorker = registration.installing;
      if (!installingWorker) return;

      installingWorker.addEventListener("statechange", () => {
        if (installingWorker.state !== "installed") return;
        if (navigator.serviceWorker.controller) {
          showUpdateDialog(registration);
        } else {
          updateStatus(`Skillex ${appVersion()} is installed and ready to use.`, "success");
        }
      });
    });

    if (registration.waiting && navigator.serviceWorker.controller) {
      showUpdateDialog(registration);
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

    registrationPromise = navigator.serviceWorker.register("./service-worker.js", {
      scope: "./",
      updateViaCache: "none"
    });
    registrationPromise.then(watchRegistration, (error) => {
      console.error("Could not register the Skillex app worker:", error);
      updateStatus("App updates are unavailable right now. Check your connection and try again.", "error");
    });
  }

  function setInstallControls(message, state) {
    const button = document.getElementById("install-app");
    if (!button) return;

    if (isInstalled()) {
      button.textContent = "Uninstall instructions";
      button.disabled = false;
      const heading = document.getElementById("install-app-heading");
      if (heading) heading.textContent = "Installed on this device";
      installStatus("Skillex is installed. Use the button for removal instructions.", "success");
      return;
    }

    button.disabled = false;
    const heading = document.getElementById("install-app-heading");
    if (heading) heading.textContent = "Install Skillex";
    button.textContent = "Install Skillex";
    installStatus(message || (installPromptEvent
      ? "This browser can install Skillex directly."
      : "One-tap install is unavailable in this browser. Select Install Skillex for setup instructions."), state);
  }

  function installInstructions() {
    const userAgent = navigator.userAgent;
    const isAppleMobile = /iPad|iPhone|iPod/.test(userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isSafari = /Safari/.test(userAgent)
      && !/(Chrome|Chromium|CriOS|Edg|OPR|FxiOS)/.test(userAgent);
    if (isAppleMobile) return "In Safari, tap Share, then choose Add to Home Screen.";
    if (isSafari && /Macintosh|Mac OS X/.test(userAgent)) return "In Safari on Mac, choose File, then Add to Dock.";
    if (/Android/.test(userAgent)) return "In Chrome on Android, open the menu and choose Install app or Add to Home screen.";
    return "Open Skillex in Chrome or Edge, then use the browser menu to choose Install app.";
  }

  function showInstallHelp(message = "Use the instructions in the dialog to add Skillex to this device.", state = "info") {
    const description = document.getElementById("app-install-description");
    if (description) description.textContent = installInstructions();
    const title = document.getElementById("app-install-title");
    if (title) title.textContent = "Add Skillex to this device";
    const dialog = document.getElementById("app-install-dialog");
    if (dialog && !dialog.open) dialog.showModal();
    setInstallControls(message, state);
  }

  function showUninstallHelp() {
    const description = document.getElementById("app-install-description");
    if (description) {
      description.textContent = "Use your device's app launcher or browser's installed-app settings to remove Skillex. The website cannot uninstall apps for you.";
    }
    const title = document.getElementById("app-install-title");
    if (title) title.textContent = "Remove Skillex from this device";
    const dialog = document.getElementById("app-install-dialog");
    if (dialog && !dialog.open) dialog.showModal();
    setInstallControls("Use your device or browser app settings to remove Skillex.", "info");
  }

  async function handleInstall() {
    if (isInstalled()) {
      showUninstallHelp();
      return;
    }
    if (!installPromptEvent) {
      showInstallHelp();
      return;
    }

    const promptEvent = installPromptEvent;
    installPromptEvent = null;
    setInstallControls("Opening the browser's install prompt…", "loading");
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setInstallControls("Installation accepted. Follow your browser's prompts to finish.", "success");
      } else {
        setInstallControls("Installation was canceled. You can try again from your browser menu.", "info");
      }
    } catch (error) {
      console.error("Could not open the Skillex install prompt:", error);
      showInstallHelp(error.message || "Could not open the install prompt. Use the instructions instead.", "error");
    }
  }

  async function checkForUpdates(forcePrompt = false) {
    const button = document.getElementById("check-app-update");
    if (button) {
      button.disabled = true;
      button.textContent = "Checking…";
    }
    updateStatus("Checking for updates…", "loading");

    try {
      if (!("serviceWorker" in navigator) || !window.isSecureContext) {
        throw new Error("App updates require a supported secure browser.");
      }
      const registration = await registrationPromise;
      if (!registration) throw new Error("The app update service is not available.");

      await registration.update();
      if (registration.waiting && navigator.serviceWorker.controller) {
        showUpdateDialog(registration, forcePrompt);
      } else if (registration.installing) {
        updateStatus("A new version is being prepared. We will ask before switching.", "loading");
      } else {
        updateStatus(`No updates available. You are using version ${appVersion()}.`, "success");
      }
    } catch (error) {
      console.error("Could not check for Skillex updates:", error);
      updateStatus(error.message || "Could not check for updates. Please try again.", "error");
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Check for updates";
      }
    }
  }

  function initSettings() {
    const installButton = document.getElementById("install-app");
    const updateButton = document.getElementById("check-app-update");
    if (!installButton || !updateButton) return;

    const versionLabel = document.getElementById("app-version");
    if (versionLabel) versionLabel.textContent = `Version ${appVersion()}`;
    setInstallControls();

    if (!installButton.dataset.bound) {
      installButton.dataset.bound = "true";
      installButton.addEventListener("click", handleInstall);
    }
    if (!updateButton.dataset.bound) {
      updateButton.dataset.bound = "true";
      updateButton.addEventListener("click", () => checkForUpdates(true));
    }

    const closeInstallButton = document.getElementById("close-app-install-dialog");
    if (closeInstallButton && !closeInstallButton.dataset.bound) {
      closeInstallButton.dataset.bound = "true";
      closeInstallButton.addEventListener("click", () => {
        document.getElementById("app-install-dialog")?.close();
      });
    }

    const keepCurrentButton = document.getElementById("keep-current-version");
    if (keepCurrentButton && !keepCurrentButton.dataset.bound) {
      keepCurrentButton.dataset.bound = "true";
      keepCurrentButton.addEventListener("click", () => {
        dismissUpdatePrompt();
        document.getElementById("app-update-dialog")?.close();
        updateStatus(`You are staying on version ${appVersion()}. The available update will wait until you choose to install it.`, "info");
      });
    }

    const applyUpdateButton = document.getElementById("apply-app-update");
    if (applyUpdateButton && !applyUpdateButton.dataset.bound) {
      applyUpdateButton.dataset.bound = "true";
      applyUpdateButton.addEventListener("click", async () => {
        const dialog = document.getElementById("app-update-dialog");
        applyUpdateButton.disabled = true;
        try {
          const registration = await registrationPromise;
          if (!registration?.waiting) {
            dialog?.close();
            updateStatus("That update is no longer available. Check again for the latest version.", "error");
            applyUpdateButton.disabled = false;
            return;
          }
          applyUpdateOnControllerChange = true;
          updateStatus("Installing the update…", "loading");
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
          dialog?.close();
        } catch (error) {
          console.error("Could not apply the Skillex update:", error);
          updateStatus(error.message || "Could not apply the update. Please try again.", "error");
          applyUpdateButton.disabled = false;
        }
      });
    }

    if (registrationPromise) {
      registrationPromise.then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          showUpdateDialog(registration);
        }
        checkForUpdates();
      }, (error) => {
        console.error("Could not prepare the Skillex update check:", error);
        updateStatus("App updates are unavailable right now. Check your connection and try again.", "error");
      });
    } else {
      updateStatus("App updates require a supported secure browser.", "error");
    }
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPromptEvent = event;
    setInstallControls();
  });
  window.addEventListener("appinstalled", () => {
    installedOnDevice = true;
    installPromptEvent = null;
    setInstallControls("Skillex is installed on this device.", "success");
  });
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (applyUpdateOnControllerChange) window.location.reload();
  });

  registerServiceWorker();
  window.SkillexAppLifecycle = { initSettings };
})();
