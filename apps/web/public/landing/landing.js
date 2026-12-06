(() => {
  const root = document.documentElement;
  const themeChoice = document.getElementById("theme-choice");
  const themeKey = "personal-universe-theme";
  const darkSystem = window.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const value = themeChoice.value;
    root.dataset.theme =
      value === "system" ? (darkSystem.matches ? "dark" : "light") : value;
  }
  function loadTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(themeKey);
    } catch {
      /* Use the system preference when storage is unavailable. */
    }
    themeChoice.value =
      saved === "light" || saved === "dark" ? saved : "system";
    applyTheme();
  }
  loadTheme();
  themeChoice.closest("label").hidden = false;
  themeChoice.addEventListener("change", () => {
    applyTheme();
    try {
      if (themeChoice.value === "system") localStorage.removeItem(themeKey);
      else localStorage.setItem(themeKey, themeChoice.value);
    } catch {
      /* The selected theme still applies for this visit. */
    }
  });
  darkSystem.addEventListener("change", applyTheme);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === themeKey) loadTheme();
  });

  const stage = document.querySelector("[data-model-stage]");
  const control = stage.querySelector(".motion-control");
  const steps = Array.from(stage.querySelectorAll(".stage-rail li"));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let index = 0;
  let inView = true;
  function setMotion(playing) {
    root.dataset.motion = playing ? "playing" : "paused";
    const label = playing ? "Pause motion" : "Play motion";
    control.setAttribute("aria-label", label);
    control.title = label;
  }
  function syncVisibility() {
    stage.classList.toggle("stage-inactive", !inView || document.hidden);
  }
  setMotion(!reduced.matches);
  reduced.addEventListener("change", () => setMotion(!reduced.matches));
  control.hidden = false;
  control.addEventListener("click", () =>
    setMotion(root.dataset.motion === "paused"),
  );
  stage.addEventListener("animationend", (event) => {
    if (event.animationName !== "mark-step") return;
    steps[index].classList.remove("is-current");
    index = (index + 1) % steps.length;
    steps[index].classList.add("is-current");
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncVisibility();
    }).observe(stage);
  }
  document.addEventListener("visibilitychange", syncVisibility);
  syncVisibility();
})();
(() => {
  const breakpoint = window.matchMedia("(max-width: 680px)");

  function connectTabs(tablist, verticalOnDesktop = false) {
    const tabs = Array.from(tablist.querySelectorAll("a[href^='#']"));
    const panels = tabs.map((tab) =>
      document.getElementById(tab.hash.slice(1)),
    );
    tablist.setAttribute("role", "tablist");
    let active = 0;

    function select(index, focus = false) {
      active = index;
      tabs.forEach((tab, i) => {
        const selected = i === active;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[i].hidden = !selected;
      });
      if (focus) tabs[index].focus();
    }
    function followFragment() {
      const index = tabs.findIndex((tab) => tab.hash === window.location.hash);
      if (index >= 0) select(index);
    }
    function orient() {
      tablist.setAttribute(
        "aria-orientation",
        verticalOnDesktop && !breakpoint.matches ? "vertical" : "horizontal",
      );
    }
    orient();
    if (verticalOnDesktop) breakpoint.addEventListener("change", orient);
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
        const vertical =
          tablist.getAttribute("aria-orientation") === "vertical";
        let target;
        if (event.key === (vertical ? "ArrowDown" : "ArrowRight"))
          target = (index + 1) % tabs.length;
        else if (event.key === (vertical ? "ArrowUp" : "ArrowLeft"))
          target = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") target = 0;
        else if (event.key === "End") target = tabs.length - 1;
        else if (event.key === " ") target = index;
        else return;
        event.preventDefault();
        select(target, true);
      });
    });
    select(active);
    followFragment();
    window.addEventListener("hashchange", followFragment);
  }

  const showcase = document.querySelector("[data-capabilities]");
  connectTabs(showcase.querySelector(".feature-tabs"));
  const display = showcase.querySelector(".feature-display");
  display.dataset.enhanced = "";
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        display.classList.add("feat-present");
        observer.disconnect();
      },
      { threshold: 0.12 },
    );
    observer.observe(display);
  } else {
    display.classList.add("feat-present");
  }

  const review = document.querySelector("[data-review-example]");
  connectTabs(review.querySelector(".review-stage-links"), true);
  review.dataset.enhanced = "";
})();
