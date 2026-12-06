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

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  function applyMotion() {
    root.dataset.motion = motion.matches ? "paused" : "playing";
  }
  applyMotion();
  motion.addEventListener("change", applyMotion);
})();
(() => {
  const workspace = document.querySelector("[data-research-workspace]");
  if (!workspace) return;
  const panels = Array.from(workspace.querySelectorAll("[data-desk-view]"));
  const nav = workspace.querySelector(".desk-side");
  const crumb = workspace.querySelector("[data-desk-crumb]");
  const finder = workspace.querySelector(".dk-finder");
  const input = finder.querySelector("input");
  const result = finder.querySelector("[data-desk-go]");
  const noResults = finder.querySelector("p");
  const labels = {
    research: "Research",
    modeling: "Modeling",
    company: "Booking Holdings",
    portfolio: "Portfolio",
    universe: "Universe",
  };

  function show(view) {
    if (!Object.hasOwn(labels, view)) return;
    panels.forEach((panel) => {
      panel.toggleAttribute(
        "data-desk-active",
        panel.dataset.deskView === view,
      );
    });
    nav.querySelectorAll(".dk-nav-group [data-desk-go]").forEach((link) => {
      if (link.dataset.deskGo === view)
        link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    crumb.textContent = labels[view];
  }
  workspace.dataset.deskReady = "";
  function syncHash() {
    show(
      location.hash.startsWith("#desk-") ? location.hash.slice(6) : "research",
    );
  }
  syncHash();
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#desk-")) syncHash();
  });

  function filterCompanies() {
    const matches = "booking holdings nasdaq bkng".includes(
      input.value.trim().toLowerCase(),
    );
    result.hidden = !matches;
    noResults.hidden = matches;
  }
  input.parentElement.hidden = false;
  input.addEventListener("input", filterCompanies);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !result.hidden) {
      event.preventDefault();
      result.click();
    }
  });
  finder.addEventListener("toggle", () => {
    if (finder.open) {
      input.focus({ preventScroll: true });
    } else {
      input.value = "";
      filterCompanies();
    }
  });
  finder.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && finder.open) {
      finder.open = false;
      finder.querySelector("summary").focus({ preventScroll: true });
    }
  });
  document.addEventListener("click", (event) => {
    if (!finder.contains(event.target)) finder.open = false;
  });
  workspace.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-desk-go]");
    if (
      !link ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    finder.open = false;
    show(link.dataset.deskGo);
    if (!nav.contains(link)) {
      const heading = workspace.querySelector("[data-desk-active] h2");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  });

  const defaultFields = {
    revisionStatus: "Five-year room-night growth",
    revisionLine: "4.5% → 6.5%",
    open: "Open proposal",
    modelStatus: "Proposed",
    baseLabel: "Accepted model",
    revisedLabel: "Agent proposal",
    revisedValue: "6.5%",
    modelNote:
      "Room nights grew 6.7% this quarter. Your five-year model still assumes 4.5% a year.",
    holdingState: "Holding in review",
    decisionNote:
      "A proposed model revision could change where the next €500 goes.",
  };
  const reviewedFields = {
    accept: {
      revisionStatus: "Accepted room-night growth",
      revisionLine: "4.5% → 6.5%",
      modelStatus: "Accepted",
      revisedValue: "6.5%",
      modelNote:
        "The updated growth assumption lifts the illustrative fair value to $138.78 per share.",
      decisionNote:
        "At the example price of $122, stage €250 in Booking and keep €250 in reserve.",
    },
    counter: {
      revisionStatus: "Revised room-night growth",
      revisionLine: "4.5% → 5.5%",
      modelStatus: "Counter accepted",
      revisedValue: "5.5%",
      modelNote:
        "Your counter sets illustrative fair value at $133.08 per share.",
      decisionNote:
        "The example price of $122 leaves less than a 10% margin of safety. Keep the €500 in reserve.",
    },
  };
  const fields = Object.keys(defaultFields).map((name) => {
    const attribute = name.replace(
      /[A-Z]/g,
      (letter) => "-" + letter.toLowerCase(),
    );
    return [name, workspace.querySelector("[data-dk-" + attribute + "]")];
  });
  function reflectDecision(decision) {
    const values = Object.hasOwn(reviewedFields, decision)
      ? {
          ...defaultFields,
          open: "View revision",
          baseLabel: "Previous model",
          revisedLabel: "Reviewed model",
          holdingState: "Holding reviewed",
          ...reviewedFields[decision],
        }
      : defaultFields;
    fields.forEach(([name, element]) => {
      element.textContent = values[name];
    });
  }
  reflectDecision(document.documentElement.dataset.bookingDecision);
  document.addEventListener("booking-review", (event) =>
    reflectDecision(event.detail?.decision),
  );

  if (
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    "IntersectionObserver" in window
  ) {
    const arrival = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          workspace.dataset.deskArrived = "";
          arrival.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    arrival.observe(workspace);
    workspace.addEventListener("animationend", (event) => {
      if (event.animationName === "dk-review-arrive")
        delete workspace.dataset.deskArrived;
    });
  }
})();
(() => {
  const section = document.getElementById("booking-workflow");
  if (!section) return;

  const links = Array.from(section.querySelectorAll(".bk-index a"));
  const stops = links.map((link) => section.querySelector(link.hash));
  if (stops.some((stop) => !stop)) return;

  function markActive() {
    const marker = Math.max(50, Math.min(window.innerHeight * 0.19, 155));
    let current = 0;
    for (let index = 1; index < stops.length; index += 1) {
      if (stops[index].getBoundingClientRect().top <= marker) current = index;
    }
    links.forEach((link, index) => {
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  if ("IntersectionObserver" in window) {
    section.dataset.bkReady = "";
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.dataset.bkSeen = "";
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    stops.forEach((stop) => observer.observe(stop));
  }

  let pending = false;
  function onScroll() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      markActive();
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  markActive();

  const notice = section.querySelector(".bk-live");
  function synchronize(choice, announce) {
    const decision =
      choice?.value === "challenge" ? "counter" : choice?.value || "pending";
    document.documentElement.dataset.bookingDecision = decision;
    document.dispatchEvent(
      new CustomEvent("booking-review", { detail: { decision } }),
    );
    if (!choice || !announce) return;
    const result = section.querySelector(
      '[data-bk-case="' + choice.value + '"]',
    );
    if (!result) return;
    notice.textContent =
      result.querySelector("h4").textContent +
      ". " +
      result.querySelector(".bk-price").lastChild.textContent.trim() +
      " fair value. " +
      result.querySelector(".bk-allocation").textContent +
      ".";
  }
  function readChoice() {
    synchronize(
      section.querySelector('input[name="booking-decision"]:checked'),
      false,
    );
  }
  readChoice();
  window.addEventListener("pageshow", readChoice);
  section.addEventListener("change", (event) => {
    const choice = event.target;
    if (
      choice instanceof HTMLInputElement &&
      choice.name === "booking-decision"
    )
      synchronize(choice, true);
  });
})();
(() => {
  const dialog = document.getElementById("screen-viewer");
  const viewerImage = dialog.querySelector("img");
  const sizeControl = dialog.querySelector(".viewer-size");
  let opener;
  if (typeof dialog.showModal !== "function") return;
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-zoom]");
    if (
      !link ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    opener = link;
    const image = link.querySelector("img");
    viewerImage.src = link.href;
    viewerImage.alt = image.alt;
    dialog.querySelector("#screen-title").textContent =
      link.dataset.caption ||
      link
        .closest("figure")
        ?.querySelector("[data-screen-caption]")
        ?.textContent.trim() ||
      "Product screen";
    dialog.classList.remove("is-native");
    sizeControl.setAttribute("aria-pressed", "false");
    dialog.showModal();
  });
  sizeControl.addEventListener("click", () => {
    sizeControl.setAttribute(
      "aria-pressed",
      String(dialog.classList.toggle("is-native")),
    );
  });
  dialog
    .querySelector(".viewer-close")
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    )
      dialog.close();
  });
  dialog.addEventListener("close", () => {
    opener?.focus({ preventScroll: true });
  });
})();
(() => {
  const tabsRoot = document.querySelector("[data-capabilities] .feature-tabs");
  const tabs = Array.from(tabsRoot.querySelectorAll("a[href^='#']"));
  const panels = tabs.map((tab) => document.getElementById(tab.hash.slice(1)));
  function select(index, focus = false) {
    tabs.forEach((tab, i) => {
      const selected = i === index;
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
  tabsRoot.setAttribute("role", "tablist");
  tabsRoot.setAttribute("aria-orientation", "horizontal");
  tabs.forEach((tab, i) => {
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panels[i].id);
    panels[i].setAttribute("role", "tabpanel");
    panels[i].setAttribute("aria-labelledby", tab.id);
    panels[i].tabIndex = 0;
    tab.addEventListener("click", (event) => {
      event.preventDefault();
      select(i);
    });
    tab.addEventListener("keydown", (event) => {
      const targets = {
        ArrowRight: (i + 1) % tabs.length,
        ArrowLeft: (i - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
        " ": i,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      select(targets[event.key], true);
    });
  });
  select(0);
  followFragment();
  window.addEventListener("hashchange", followFragment);
  const display = document.querySelector(".feature-display");
  display.dataset.enhanced = "";
  display.classList.add("feat-present");
})();
document.querySelectorAll("[data-screen-action]").forEach((button) => {
  const figure = document.getElementById(button.getAttribute("aria-controls"));
  const link = figure.querySelector("[data-zoom]");
  const image = link.querySelector("img");
  const caption = figure.querySelector("[data-screen-caption]");
  const overview = {
    src: link.getAttribute("href"),
    alt: image.alt,
    caption: caption.textContent,
    zoomLabel: link.getAttribute("aria-label"),
    action: button.textContent,
  };
  const detail = {
    src: button.dataset.detailSrc,
    alt: button.dataset.detailAlt,
    caption: button.dataset.detailCaption,
    zoomLabel: "Enlarge " + button.dataset.detailCaption,
    action: button.dataset.returnLabel,
  };

  let showDetail = false;
  button.hidden = false;
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    showDetail = !showDetail;
    const frame = showDetail ? detail : overview;
    image.src = frame.src;
    image.alt = frame.alt;
    link.href = frame.src;
    link.setAttribute("aria-label", frame.zoomLabel);
    button.setAttribute("aria-expanded", String(showDetail));
    button.textContent = frame.action;
    caption.textContent = frame.caption;
    if (document.documentElement.dataset.motion === "playing") {
      image.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 180 });
    }
  });
});
