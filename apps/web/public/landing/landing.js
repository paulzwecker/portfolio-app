(() => {
  const example = document.querySelector("[data-review-example]");
  if (!example) return;

  const tablist = example.querySelector(".review-stage-links");
  const tabs = Array.from(tablist.querySelectorAll("a"));
  const panels = tabs.map((tab) => document.getElementById(tab.hash.slice(1)));
  const mobile = window.matchMedia("(max-width: 680px)");

  function select(index, focus = false) {
    tabs.forEach((tab, current) => {
      const active = current === index;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[current].hidden = !active;
    });
    if (focus) tabs[index].focus();
  }

  function orientTabs() {
    tablist.setAttribute(
      "aria-orientation",
      mobile.matches ? "horizontal" : "vertical",
    );
  }

  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Model review stages");
  orientTabs();
  mobile.addEventListener("change", orientTabs);

  tabs.forEach((tab, index) => {
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panels[index].id);
    panels[index].setAttribute("role", "tabpanel");
    panels[index].setAttribute("aria-labelledby", tab.id);
    panels[index].tabIndex = 0;
    tab.addEventListener("click", (event) => {
      event.preventDefault();
      select(index);
    });
    tab.addEventListener("keydown", (event) => {
      const next = mobile.matches ? "ArrowRight" : "ArrowDown";
      const previous = mobile.matches ? "ArrowLeft" : "ArrowUp";
      let target;
      if (event.key === next) target = (index + 1) % tabs.length;
      else if (event.key === previous)
        target = (index + tabs.length - 1) % tabs.length;
      else if (event.key === "Home") target = 0;
      else if (event.key === "End") target = tabs.length - 1;
      else if (event.key === " ") target = index;
      else return;
      event.preventDefault();
      select(target, true);
    });
  });
  const initial = tabs.findIndex((tab) => tab.hash === window.location.hash);
  select(initial < 0 ? 0 : initial);
  example.dataset.enhanced = "";
})();
