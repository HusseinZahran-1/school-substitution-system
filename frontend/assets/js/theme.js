(() => {
  const preference = matchMedia("(prefers-color-scheme: dark)");
  const cookie = "badil_appearance";
  let chosen = document.cookie.split("; ").find(value => value.startsWith(cookie + "="))?.slice(cookie.length + 1);
  if (chosen !== "dark" && chosen !== "light") chosen = null;
  const root = document.documentElement;

  function render() {
    const dark = (chosen ?? (preference.matches ? "dark" : "light")) === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    for (const button of document.querySelectorAll("[data-theme-toggle]")) {
      button.setAttribute("aria-pressed", String(dark));
      button.title = dark ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن";
    }
  }

  render();
  preference.addEventListener("change", render);
  document.addEventListener("DOMContentLoaded", () => {
    render();
    for (const button of document.querySelectorAll("[data-theme-toggle]")) {
      button.addEventListener("click", () => {
        chosen = root.dataset.theme === "dark" ? "light" : "dark";
        const secure = location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `${cookie}=${chosen}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
        render();
      });
    }
  });
})();
