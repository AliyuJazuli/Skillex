(() => {
  try {
    const savedTheme = localStorage.getItem("skillswap-theme");
    const preference = ["system", "light", "dark"].includes(savedTheme) ? savedTheme : "system";
    const useDarkTheme = preference === "dark"
      || (preference === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", useDarkTheme);
    document.documentElement.setAttribute("data-theme", useDarkTheme ? "dark" : "light");
    document.documentElement.setAttribute("data-theme-preference", preference);
    document.documentElement.style.colorScheme = useDarkTheme ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", useDarkTheme ? "#0A100D" : "#F4F7F2");
  } catch (error) {
    console.error("Could not restore the saved Skillex theme:", error);
  }
})();
