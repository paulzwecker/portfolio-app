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
    viewerImage.src =
      image && link.hasAttribute("data-responsive-zoom")
        ? image.currentSrc || image.src
        : link.href;
    viewerImage.alt =
      image?.alt || link.dataset.caption || link.textContent.trim();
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
  function prepareTabs(bar, owner, readyAttribute) {
    const links = Array.from(bar.querySelectorAll("a[href^='#']"));
    const panels = links.map((link) =>
      document.getElementById(link.hash.slice(1)),
    );
    function select(index, focus) {
      links.forEach((link, i) => {
        const active = i === index;
        link.setAttribute("aria-selected", String(active));
        link.tabIndex = active ? 0 : -1;
        panels[i].hidden = !active;
      });
      if (focus) links[index].focus();
    }
    function followFragment() {
      const target = document.getElementById(location.hash.slice(1));
      const index = panels.findIndex(
        (panel) => target && panel.contains(target),
      );
      if (index < 0) return;
      const hidden = panels[index].hidden;
      select(index, false);
      if (hidden)
        requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    }
    bar.setAttribute("role", "tablist");
    links.forEach((link, i) => {
      link.setAttribute("role", "tab");
      link.setAttribute("aria-controls", panels[i].id);
      panels[i].setAttribute("role", "tabpanel");
      panels[i].setAttribute("aria-labelledby", link.id);
      panels[i].tabIndex = 0;
      link.addEventListener("click", (event) => {
        if (
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          event.defaultPrevented
        )
          return;
        event.preventDefault();
        select(i, false);
      });
      link.addEventListener("keydown", (event) => {
        const target = {
          ArrowRight: (i + 1) % links.length,
          ArrowLeft: (i + links.length - 1) % links.length,
          Home: 0,
          End: links.length - 1,
          " ": i,
        }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        select(target, true);
      });
    });
    owner.setAttribute(readyAttribute, "");
    select(0, false);
    followFragment();
    window.addEventListener("hashchange", followFragment);
  }
  const display = document.querySelector(".feature-display");
  prepareTabs(
    document.querySelector(".feature-tabs"),
    display,
    "data-enhanced",
  );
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
(() => {
  const proof = document.querySelector("[data-fund-proof]");
  if (
    !proof ||
    !("IntersectionObserver" in window) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      proof.setAttribute("data-entered", "");
      observer.disconnect();
    }
  });
  observer.observe(proof);
})();
(() => {
  const scenario = document.querySelector(".br-scenario");
  if (!scenario) return;

  const status = scenario.querySelector(".br-status");
  // CSS also swaps the results when JavaScript is unavailable.
  scenario.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const visibleText = (selector) =>
      Array.from(scenario.querySelectorAll(selector)).find(
        (element) => element.getClientRects().length,
      )?.textContent;
    const prices = [...scenario.querySelectorAll(".br-price")].map((price) =>
      price.innerText.trim(),
    );
    const action = visibleText(".br-ticket-decision h3");
    status.textContent = `Fair value ${prices[0]}. Highest entry price ${prices[1]}. ${action}`;
  });
})();
(() => {
  const section = document.getElementById("one-holding");
  if (!section) return;
  const form = section.querySelector("#oh-form");
  const sample = section.querySelector("#oh-sample");
  const result = section.querySelector("#oh-result");
  const holding = section.querySelector("#oh-holding");
  const metric = section.querySelector("#oh-metric");
  const model = section.querySelector("#oh-model");
  const reported = section.querySelector("#oh-reported");
  const source = section.querySelector("#oh-source");
  const heading = section.querySelector("#oh-result-title");
  const download = section.querySelector("#oh-download");
  const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  const checks = {
    capex:
      "Check spending through a full investment cycle. A delayed project can lower one period’s capital spending without changing the amount the business needs.",
    margin:
      "Reconcile reported and adjusted operating profit. Separate a recurring margin change from one-off costs before revising the forecast.",
    growth:
      "Match periods, currencies and acquisition treatment. A quarterly growth rate needs corroboration before it becomes a long-term assumption.",
  };
  sample.hidden = true;
  form.hidden = false;
  holding.addEventListener("input", () => holding.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = holding.value.trim();
    if (!name) {
      holding.setCustomValidity("Enter the holding you want to review.");
      holding.reportValidity();
      return;
    }
    const label = metric.selectedOptions[0].textContent;
    const saved = model.valueAsNumber;
    const actual = reported.valueAsNumber;
    const bps = Math.round(actual * 100) - Math.round(saved * 100);
    if (!Number.isSafeInteger(bps)) {
      reported.setCustomValidity(
        "Enter percentages within the supported numeric range.",
      );
      reported.reportValidity();
      return;
    }
    const delta =
      bps === 0
        ? "0 bps"
        : (bps > 0 ? "+" : "−") + format.format(Math.abs(bps)) + " bps";
    const comparison =
      label +
      " · Model " +
      format.format(saved) +
      "% · Filing " +
      format.format(actual) +
      "%";
    const check = checks[metric.value];
    const record =
      source.value.trim() || "Add the filing, page and reporting period.";
    const brief = [
      "ONE-HOLDING REVIEW",
      name,
      "",
      comparison,
      "Reported minus model: " + delta,
      "Source or period: " + record,
      "",
      "Comparability check",
      check,
      "",
      "Investment decision",
      "Record why you would retain or revise this assumption:",
      "If revised, rerun the model and compare fair value and position limits:",
      "Next evidence and date to revisit:",
    ].join("\n");
    heading.textContent = name;
    section.querySelector("#oh-change").textContent = delta;
    section.querySelector("#oh-evidence").textContent = comparison;
    section.querySelector("#oh-note").textContent = check;
    download.href =
      "data:text/plain;charset=utf-8," + encodeURIComponent(brief);
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    download.download = (slug || "holding") + "-review.txt";
    form.hidden = true;
    result.hidden = false;
    heading.focus();
  });
  [model, reported].forEach((input) =>
    input.addEventListener("input", () => reported.setCustomValidity("")),
  );
  section.querySelector("#oh-edit").addEventListener("click", () => {
    result.hidden = true;
    form.hidden = false;
    holding.focus();
  });
})();
