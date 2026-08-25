// Netka Academy login page — purely decorative เข้าสู่ระบบ/สมัครสมาชิก tab
// toggle. Never touches #kc-form-login or anything inside it; only shows/
// hides the two sibling <div data-netka-panel> blocks login.ftl renders.
// If this script fails to load for any reason, both panels' default state
// (signin panel visible via the "signin" default in the CSS below, signup
// panel hidden via its own [hidden] attribute set directly in login.ftl)
// still leaves the real login form fully usable — this is enhancement only.

const tabs = document.querySelectorAll(".netka-tab");
const panels = document.querySelectorAll("[data-netka-panel]");

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const target = tab.getAttribute("data-netka-tab");

    tabs.forEach((t) => {
      const active = t === tab;
      t.classList.toggle("netka-tab--active", active);
      t.setAttribute("aria-selected", String(active));
    });

    panels.forEach((panel) => {
      panel.hidden = panel.getAttribute("data-netka-panel") !== target;
    });
  });
});
