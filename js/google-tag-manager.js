(function (window, document) {
  if (window.__SKILLEX_GTM_INITIALIZED) return;
  window.__SKILLEX_GTM_INITIALIZED = true;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    "gtm.start": new Date().getTime(),
    event: "gtm.js"
  });

  var firstScript = document.getElementsByTagName("script")[0];
  if (!firstScript || !firstScript.parentNode) {
    throw new Error("Google Tag Manager could not find a script insertion point.");
  }

  var gtmScript = document.createElement("script");
  gtmScript.async = true;
  gtmScript.src = "https://www.googletagmanager.com/gtm.js?id=GTM-WSQ8XHPK";
  firstScript.parentNode.insertBefore(gtmScript, firstScript);
})(window, document);
