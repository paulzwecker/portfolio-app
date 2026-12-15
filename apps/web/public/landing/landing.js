(() => {
  // Fragments on old workspace bookmarks never reach the server.
  if (
    location.pathname === "/portfolio" &&
    /^#(portfolio-|decision-|holdings-confirmation$|shared-exposures$|transaction-history$)/.test(
      location.hash,
    )
  ) {
    location.replace("/portfolio/overview" + location.search + location.hash);
    return;
  }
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

  const disclosure = document.getElementById("booking-sensitivity");
  function revealLinkedDecision() {
    if (
      ["#booking-plan", "#flow-values", "#desk-portfolio"].includes(
        location.hash,
      )
    ) {
      disclosure.open = true;
      requestAnimationFrame(() =>
        document.getElementById("booking-plan").scrollIntoView(),
      );
    }
  }
  window.addEventListener("hashchange", revealLinkedDecision);
  revealLinkedDecision();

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
  const panel = document.getElementById("cap-workflow");
  if (!panel) return;
  const status = panel.querySelector(".av-status");
  panel.querySelector(".av-switch").addEventListener("change", () => {
    const proposed = panel.querySelector("#av-proposed").checked;
    const outcome = panel.querySelector(
      proposed ? ".av-verdict.av-proposed-only" : ".av-verdict.av-saved-only",
    );
    const values = Array.from(
      panel.querySelectorAll(".av-metrics dd"),
      (value) => value.innerText.trim(),
    );
    status.textContent = `Fair value ${values[0]}. Modeled return ${values[1]}. ${outcome.querySelector("strong").textContent}.`;
  });
})();

(() => {
  const panel = document.getElementById("msft-replay");
  if (!panel) return;
  const status = panel.querySelector(".msft-status");
  panel.querySelector(".av-switch").addEventListener("change", () => {
    status.textContent = panel.querySelector("#msft-prior").checked
      ? "Year 1 free cash flow is 91.57 billion dollars. Highest qualifying bid is 244 dollars and 92 cents."
      : "Year 1 free cash flow is 47.67 billion dollars. Highest qualifying bid is 239 dollars and 56 cents.";
  });
})();
(() => {
  const section = document.getElementById("one-holding");
  if (!section) return;
  const byId = (id) => section.querySelector("#oh-" + id);
  const form = byId("form");
  const sample = byId("sample");
  const result = byId("result");
  const holding = byId("holding");
  const metric = byId("metric");
  const model = byId("model");
  const filing = byId("reported");
  const source = byId("source");
  const download = byId("download");
  const reason = byId("reason");
  const size = byId("size");
  const trigger = byId("trigger");
  const ticker = byId("ticker");
  const expectation = byId("expectation");
  const sensitivityInput = byId("sensitivity-input");
  const decisions = [...section.querySelectorAll('input[name="oh-verdict"]')];
  const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  const modeledFormat = new Intl.NumberFormat("en", {
    maximumFractionDigits: 6,
  });
  function setPilotTicker(value) {
    document.dispatchEvent(
      new CustomEvent("portfolio:public-ticker", { detail: value }),
    );
  }
  const checks = {
    gross: {
      question:
        "Compare the reporting period, product mix and guidance definitions before changing the forecast.",
      trigger:
        "Recheck the company’s gross-margin outlook and product mix in the next report.",
    },
    capex: {
      question:
        "Compare spending over a full investment cycle. A delayed project can lower one period’s capex.",
      trigger:
        "Recheck the ratio against the next full-year cash flow statement.",
    },
    margin: {
      question:
        "Reconcile reported and adjusted operating profit. Identify one-off items before resetting margin.",
      trigger:
        "Check the next reported operating margin and management’s reconciliation.",
    },
    growth: {
      question:
        "Check the comparison period and the treatment of acquisitions and currencies.",
      trigger:
        "Compare full-year revenue growth on the same currency and acquisition basis.",
    },
  };
  const judgments = {
    retain: {
      label: "Retain the assumption",
      reason: "I would keep the saved assumption pending further evidence.",
      size: "Continue to apply the existing position rule and entry limit.",
    },
    revise: {
      label: "Revise the assumption",
      reason:
        "I would use the filing as the starting point for a model revision.",
      size: "Rerun the affected valuation case and check the new entry limit before resizing.",
    },
    investigate: {
      label: "Seek more evidence",
      reason: "I need comparable evidence before changing the forecast.",
      size: "Defer a model-driven change in position size until the review is complete.",
    },
  };
  const filings = {
    booking: {
      name: "Booking Holdings",
      saved: 1.5,
      actual: 1.2,
      baseline: "Saved model",
      period: "FY 2025",
      source: "Booking Holdings · FY 2025 results, pp. 5–6",
      url: "https://www.bookingholdings.com/wp-content/uploads/2026/02/Q4-25-BKNG-Earnings-Release.pdf#page=5",
      figures:
        "Property and equipment purchases of $322m on $26,917m of revenue.",
      check: {
        question:
          "Would you lower year-one capital spending to 1.20% of revenue, or retain the 1.50% assumption through a full spending cycle?",
        trigger: "Recheck the ratio in the next annual cash flow statement.",
      },
    },
    asml: {
      name: "ASML",
      metric: "gross",
      saved: 55,
      actual: 52,
      baseline: "Prior FY 2025 scenario midpoint",
      period: "Revised FY 2025 outlook midpoint",
      source: "ASML · November 2022 Investor Day and October 2024 Q3 update",
      url: "https://investor.asml.com/news-releases/news-release-details/asml-reports-eu7.5-billion-total-net-sales-and-eu2.1-billion-net-income-q3-2024",
      priorUrl:
        "https://www.sec.gov/Archives/edgar/data/937966/000119312522283523/d369368dex993.htm",
      outcome: {
        text: "On 28 January 2026 ASML reported FY 2025 gross margin of 52.8%, within the revised range. That result became available after the October 2024 model question.",
        url: "https://investor.asml.com/news-releases/news-release-details/q4-2025-financial-results",
      },
      figures:
        "The Investor Day scenario put FY 2025 gross margin at 54–56%. On 15 October 2024 management guided to 51–53%, citing delays in EUV demand. Both ranges concern the same forecast year.",
      check: {
        question:
          "Would delayed EUV shipments change only the near-term margin in your model, or also your assumptions about the mature product mix?",
        trigger:
          "Check EUV shipment timing and product mix against the next gross-margin update.",
      },
    },
    microsoft: {
      name: "Microsoft",
      saved: 22.91,
      actual: 34.94,
      baseline: "FY 2025 actual",
      period: "FY 2026",
      source:
        "Microsoft · FY 2026 Form 10-K, Item 8, income and cash flow statements",
      url: "https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm",
      figures:
        "Cash additions to property and equipment rose from $64,551m on $281,724m revenue in FY 2025 to $115,948m on $331,839m in FY 2026.",
      replay: {
        summary:
          "In Portfolio’s illustrative DCF, revising year-one capex at a fixed 10% hurdle lowers the highest qualifying bid from $244.92 to $239.56. Both cases wait at the hypothetical $250 price.",
        url: new URL("/#msft-replay", window.location.origin).href,
      },
      check: {
        question:
          "The baseline uses last year’s reported ratio. How much of the increase belongs in your next forecast? Test a sustained build-out against a temporary investment peak.",
        trigger:
          "Check cash additions and revenue in the next quarterly filing, alongside capital investment guidance.",
      },
    },
  };
  let loaded;
  let evidence;
  let verdict = "investigate";
  let drafts = {};

  const narrowScreen = matchMedia("(max-width: 767px)");
  const sourceToggle = document.getElementById("brief-evidence-toggle");
  const decision = result.querySelector(".oh-decision");
  function arrangeBrief() {
    // Match focus order to the phone's model impact, decision and evidence.
    if (narrowScreen.matches) sourceToggle.before(byId("impact"), decision);
    else byId("note").after(byId("impact"), decision);
  }
  arrangeBrief();
  narrowScreen.addEventListener("change", arrangeBrief);
  function focusReview(heading, panel) {
    if (narrowScreen.matches) {
      heading.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "start", behavior: "instant" });
    } else {
      heading.focus();
    }
  }
  function show(view) {
    for (const panel of [form, sample, result]) panel.hidden = panel !== view;
    byId("type").textContent =
      view === sample ? "Filing library" : "Private draft";
  }

  function buildDownload() {
    const brief = [
      "ONE-HOLDING REVIEW",
      evidence.name,
      "",
      evidence.comparison,
      "Change from baseline: " + evidence.delta,
      "Source or period: " + evidence.source,
      ...(evidence.filing
        ? [evidence.filing.figures, evidence.filing.url]
        : []),
      ...(evidence.filing?.locator
        ? ["Source location: " + evidence.filing.locator]
        : []),
      ...(evidence.filing?.priorUrl
        ? ["Prior outlook: " + evidence.filing.priorUrl]
        : []),
      ...(evidence.filing?.outcome
        ? [
            "",
            "Subsequent outcome",
            evidence.filing.outcome.text,
            evidence.filing.outcome.url,
          ]
        : []),
      ...(evidence.replay
        ? [
            "",
            "Illustrative valuation replay",
            evidence.replay.summary,
            evidence.replay.url,
          ]
        : []),
      ...(evidence.impact
        ? [
            "",
            "Sensitivity under your assumptions",
            evidence.impact.summary,
            evidence.impact.math,
          ]
        : []),
      "",
      "Comparability check",
      evidence.check.question,
      "",
      "Investment decision",
      judgments[verdict].label,
      "Decision rationale: " +
        (reason.value.trim() || "Pending reviewer rationale."),
      "Position implication: " + (size.value.trim() || "Pending review."),
      "Next review trigger: " +
        (trigger.value.trim() || "Pending next review trigger."),
      "",
      "NEXT-RELEASE PILOT SCORECARD",
      "Open the pilot scorecard: " +
        new URL("/#pilot-scorecard", location.origin).href,
      "Agreed filing and publication date: ",
      "Baseline comparison: " + evidence.comparison,
      "Investor’s saved rule to check: ",
      "Relevant changes the agent missed: ",
      "Minutes reviewing manually: ",
      "Minutes verifying the agent brief: ",
      "After comparing both reviews, my decision: ",
    ].join("\n");
    download.href =
      "data:text/plain;charset=utf-8," + encodeURIComponent(brief);
  }

  function showJudgment(next) {
    verdict = next;
    const draft = drafts[next];
    reason.value = draft?.reason ?? judgments[next].reason;
    const sizing =
      next === "revise"
        ? (evidence.replay?.summary ??
          evidence.impact?.implication ??
          judgments[next].size)
        : judgments[next].size;
    size.value = draft?.size ?? sizing;
    trigger.value = draft?.trigger ?? evidence.check.trigger;
    buildDownload();
  }

  const start = byId("start");
  start.hidden = false;
  function showForm() {
    byId("baseline-label").textContent = loaded
      ? loaded.baseline + " (%)"
      : "In your model (%)";
    byId("updated-label").textContent = loaded
      ? loaded.period + " (%)"
      : "In the filing (%)";
    show(form);
    holding.focus();
  }
  start.addEventListener("click", () => {
    setPilotTicker("");
    if (loaded) form.reset();
    loaded = undefined;
    showForm();
  });
  const filingList = byId("filings");
  filingList.hidden = false;
  for (const button of filingList.querySelectorAll("button[data-filing]")) {
    button.addEventListener("click", () => {
      setPilotTicker(
        { booking: "BKNG", asml: "ASML", microsoft: "MSFT" }[
          button.dataset.filing
        ],
      );
      loaded = filings[button.dataset.filing];
      form.reset();
      holding.setCustomValidity("");
      filing.setCustomValidity("");
      holding.value = loaded.name;
      metric.value = loaded.metric ?? "capex";
      model.value = loaded.saved;
      filing.value = loaded.actual;
      source.value = loaded.source;
      form.requestSubmit();
    });
  }
  byId("edit").addEventListener("click", () => {
    if (evidence?.fromLookup) {
      show(sample);
      expectation.focus();
    } else {
      showForm();
    }
  });
  function showLibrary() {
    show(sample);
    if (narrowScreen.matches) {
      focusReview(document.getElementById("phone-lookup-title"), sample);
    } else {
      filingList.querySelector("button").focus();
    }
  }
  byId("back").addEventListener("click", showLibrary);
  byId("library").addEventListener("click", showLibrary);
  form.addEventListener("input", () => {
    holding.setCustomValidity("");
    filing.setCustomValidity("");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = holding.value.trim();
    if (!name) {
      holding.setCustomValidity("Enter the holding you want to review.");
      holding.reportValidity();
      return;
    }
    const saved = model.valueAsNumber,
      actual = filing.valueAsNumber;
    const bps = Math.round(actual * 100) - Math.round(saved * 100);
    if (
      ![bps, Math.round(actual * 100), Math.round(saved * 100)].every(
        Number.isSafeInteger,
      )
    ) {
      filing.setCustomValidity(
        "Enter percentages within the supported numeric range.",
      );
      filing.reportValidity();
      return;
    }
    const delta =
      bps === 0
        ? "0 bps"
        : (bps > 0 ? "+" : "−") + format.format(Math.abs(bps)) + " bps";
    const reference = source.value.trim() || "Source pending";
    const original =
      loaded &&
      name === loaded.name &&
      metric.value === (loaded.metric ?? "capex") &&
      actual === loaded.actual &&
      reference === loaded.source
        ? loaded
        : undefined;
    const baselineLabel =
      original && saved === original.saved ? original.baseline : "Model";
    const reportedLabel = original?.period ?? "Filing";
    const comparison =
      metric.selectedOptions[0].textContent +
      " · " +
      baselineLabel +
      " " +
      format.format(saved) +
      "% · " +
      reportedLabel +
      " " +
      format.format(actual) +
      "%";
    const check =
      original && saved === original.saved
        ? original.check
        : checks[metric.value];
    const replay =
      original && saved === original.saved ? original.replay : undefined;
    displayEvidence({
      name,
      comparison,
      delta,
      source: reference,
      check,
      filing: original,
      replay,
    });
  });

  const mathToggle = byId("toggle-math");
  function showMath(open) {
    mathToggle.setAttribute("aria-expanded", String(open));
    mathToggle.textContent = open ? "Hide calculation" : "Show calculation";
  }
  mathToggle.addEventListener("click", () =>
    showMath(mathToggle.getAttribute("aria-expanded") !== "true"),
  );
  function displayEvidence(next) {
    showMath(false);
    const changed =
      !evidence ||
      evidence.name !== next.name ||
      evidence.comparison !== next.comparison ||
      evidence.source !== next.source ||
      evidence.impact?.math !== next.impact?.math;
    evidence = next;
    const {
      name,
      comparison,
      delta,
      source: reference,
      filing: original,
      replay,
    } = evidence;
    if (changed) {
      document.dispatchEvent(new Event("portfolio:brief-changed"));
      drafts = {};
      decisions.find((input) => input.value === "investigate").checked = true;
      showJudgment("investigate");
      byId("judgment-notes").open = false;
    }
    byId("result-title").textContent = name;
    byId("change").textContent = delta;
    byId("evidence").textContent = comparison;
    const record = document.getElementById("trial-record");
    record.hidden = !next.driver;
    if (next.driver) {
      const booking = next.driver.ticker === "BKNG";
      const example = byId("price-example");
      example.href = booking ? "#booking-plan" : "#msft-replay";
      example.textContent = booking
        ? "Separate example · Booking sizing at $83"
        : "Separate example · Microsoft’s $242 bid";
      document.getElementById("trial-record-metric").textContent =
        next.driver.metric;
      document.getElementById("trial-forecast-label").textContent = next.driver
        .sample
        ? "Flat forecast"
        : "Your forecast";
      document.getElementById("trial-forecast").textContent = format.format(
        next.driver.forecast,
      );
      document.getElementById("trial-actual").textContent = format.format(
        next.driver.actual,
      );
    }
    sourceToggle.textContent = [
      "Filing & sources",
      next.driver?.period || original?.period,
    ]
      .filter(Boolean)
      .join(" · ");
    sourceToggle.hidden = !original;
    sourceToggle.setAttribute("aria-expanded", "false");
    byId("price-example").hidden = !next.fromLookup;
    byId("result-source").textContent = reference;
    byId("brief-locator").hidden = !original?.locator;
    byId("brief-locator").textContent = original?.locator || "";
    byId("impact").hidden = !evidence.impact;
    byId("impact-summary").textContent = evidence.impact?.summary || "";
    byId("impact-math").textContent = evidence.impact?.math || "";
    const originalLink = byId("source-link");
    const excerpt = byId("excerpt");
    originalLink.hidden = excerpt.hidden = !original;
    if (original) {
      originalLink.href = original.url;
      excerpt.textContent = original.figures;
    } else {
      originalLink.removeAttribute("href");
      excerpt.textContent = "";
    }
    const priorLink = byId("prior-link");
    priorLink.hidden = !original?.priorUrl;
    if (original?.priorUrl) {
      priorLink.href = original.priorUrl;
      priorLink.textContent = original.priorLabel || "Open prior outlook";
    } else priorLink.removeAttribute("href");
    const followup = byId("followup");
    followup.hidden = !original?.outcome;
    followup.open = false;
    byId("followup-text").textContent = original?.outcome?.text || "";
    const followupLink = byId("followup-link");
    if (original?.outcome) followupLink.href = original.outcome.url;
    else followupLink.removeAttribute("href");
    byId("replay").hidden = !replay;
    byId("replay-summary").textContent = replay?.summary || "";
    byId("note").textContent = evidence.check.question;
    download.download =
      (name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "holding") + "-review.txt";
    show(result);
    focusReview(byId("result-title"), result);
  }
  // Load a fixed public asset. Tickers and forecasts stay in this browser.
  let catalogRequest;
  let activeIssuer;
  // Explicit demo inputs for the product's issuer-specific sensitivity calculation.
  const sampleSensitivities = {
    BKNG: { value: 20, label: "$20 revenue per room night" },
    ASML: { value: 40, label: "€40 million per new system" },
    MSFT: { value: 40, label: "40% of contracts recognized in 12 months" },
  };
  const lookup = byId("lookup");
  const lookupOutput = byId("lookup-output");
  const lookupStatus = byId("lookup-status");
  const missing = byId("lookup-missing");
  sample.addEventListener("click", (event) => {
    const company = event.target.closest("a[data-lookup-ticker]");
    if (
      !company ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    ticker.value = company.dataset.lookupTicker;
    ticker.dispatchEvent(new Event("input", { bubbles: true }));
    byId("covered").open = false;
    lookup.requestSubmit();
  });
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const dateLabel = (iso) => dateFormat.format(new Date(iso + "T00:00:00Z"));
  const normalize = (term) =>
    term
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");

  function getCatalog() {
    if (!catalogRequest) {
      catalogRequest = fetch("/landing/filing-lookup.json")
        .then(async (response) => {
          if (!response.ok) throw new Error("Filing index unavailable");
          const { issuers } = await response.json();
          if (!Array.isArray(issuers) || !issuers.length)
            throw new Error("Filing index unavailable");
          const options = byId("ticker-options");
          for (const issuer of issuers)
            options.append(new Option(issuer.name, issuer.ticker));
          return issuers;
        })
        .catch((error) => {
          catalogRequest = undefined;
          throw error;
        });
    }
    return catalogRequest;
  }
  lookup.hidden = false;
  ticker.addEventListener(
    "focus",
    () => {
      getCatalog().catch(() => {});
    },
    { once: true },
  );
  ticker.addEventListener("input", () => {
    setPilotTicker("");
    ticker.setCustomValidity("");
    activeIssuer = undefined;
    lookupOutput.hidden = missing.hidden = true;
    lookupStatus.textContent = "";
  });
  lookup.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = ticker.value.trim(),
      key = normalize(query);
    if (!key) {
      ticker.setCustomValidity("Enter a company name or ticker.");
      ticker.reportValidity();
      return;
    }
    lookupOutput.hidden = missing.hidden = true;
    activeIssuer = undefined;
    lookupStatus.textContent = "Reading the filing archive…";
    let issuers;
    try {
      issuers = await getCatalog();
    } catch {
      if (normalize(ticker.value) === key)
        lookupStatus.textContent =
          "The filing index could not be loaded. Try again or open a case below.";
      return;
    }
    if (normalize(ticker.value) !== key || sample.hidden) return;
    activeIssuer = issuers.find((issuer) =>
      [issuer.ticker, issuer.name, ...issuer.aliases].some(
        (alias) => normalize(alias) === key,
      ),
    );
    if (!activeIssuer) {
      setPilotTicker("");
      lookupStatus.textContent =
        query +
        " is outside this 21-company archive. Choose a company from the list or open its public filings.";
      byId("lookup-edgar").href =
        "https://www.sec.gov/edgar/search/#/entityName=" +
        encodeURIComponent(query);
      byId("lookup-request").href =
        "mailto:paul.zwecker@gmail.com?" +
        new URLSearchParams({
          subject: "One-holding pilot review",
          body:
            "Hi Portfolio team,\n\nI’d like to review a public filing for " +
            query +
            " in a 20-minute one-holding session.",
        })
          .toString()
          .replace(/\+/g, "%20");
      missing.hidden = false;
      return;
    }
    const issuer = activeIssuer,
      latest = issuer.periods.at(-1);
    const prior = issuer.periods.at(-2);
    byId("flat-option").hidden = !Number.isFinite(prior?.value);
    if (!byId("flat-option").hidden) {
      const assumption = sampleSensitivities[issuer.ticker];
      byId("flat-explanation").textContent =
        "Sample assumptions · flat at " +
        format.format(prior.value) +
        " " +
        issuer.unit +
        (assumption ? ", with " + assumption.label : "") +
        ".";
    }
    setPilotTicker(issuer.ticker);
    byId("lookup-name").textContent = issuer.name + " · " + issuer.ticker;
    byId("lookup-metric").textContent = issuer.metric;
    byId("lookup-value").textContent = format.format(latest.value);
    byId("lookup-unit").textContent = issuer.unit;
    byId("lookup-date").textContent =
      latest.period +
      " · ended " +
      dateLabel(latest.end) +
      " · published " +
      dateLabel(latest.published);
    byId("lookup-url").href = latest.url;
    byId("lookup-locator").textContent = latest.locator;
    document.getElementById("trial-period-locator").textContent =
      latest.locator;
    byId("lookup-question").textContent = issuer.question;
    byId("forecast-unit").textContent =
      " · " + latest.period + " · " + issuer.unit;
    const history = byId("lookup-history");
    history.replaceChildren();
    for (const period of issuer.periods) {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      const value = document.createElement("dd");
      const link = document.createElement("a");
      label.textContent = period.period;
      link.textContent =
        period.value === null
          ? "Quarter unavailable"
          : format.format(period.value);
      link.href = period.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute(
        "aria-label",
        period.period + " source · " + link.textContent,
      );
      link.title = period.locator;
      value.append(link);
      row.append(label, value);
      history.append(row);
    }
    lookupOutput.querySelector("details").open = false;
    lookupOutput.hidden = false;
    byId("reported-figure").hidden = byId("forecast-first").checked;
    lookupStatus.textContent = "";
    expectation.value = "";
    expectation.setCustomValidity("");
    expectation.removeAttribute("max");
    if (issuer.ticker === "TSM") expectation.max = "100";
    if (issuer.unit === "percent" && issuer.ticker !== "TSM")
      expectation.removeAttribute("min");
    else expectation.min = "0";
    sensitivityInput.value = "";
    sensitivityInput.setCustomValidity("");
    sensitivityInput.disabled = !issuer.sensitivity;
    byId("sensitivity-field").hidden = !issuer.sensitivity;
    if (issuer.sensitivity) {
      const { parameter, inputUnit, operation, allowNegative } =
        issuer.sensitivity;
      byId("sensitivity-label").textContent =
        parameter + " (" + inputUnit + ")";
      if (allowNegative) sensitivityInput.removeAttribute("min");
      else sensitivityInput.min = "0";
      if (operation === "percent") sensitivityInput.max = "100";
      else sensitivityInput.removeAttribute("max");
    }
    byId("sensitivity-preview").hidden = true;
    byId("sensitivity-preview").textContent = "";
    focusReview(byId("lookup-metric"), lookupOutput);
  });
  function getImpact(illustrative = false) {
    const sensitivity = activeIssuer?.sensitivity;
    if (
      !sensitivity ||
      !expectation.value ||
      !sensitivityInput.value ||
      !expectation.validity.valid ||
      !sensitivityInput.validity.valid
    )
      return;
    const issuer = activeIssuer,
      reported = issuer.periods.at(-1).value,
      forecast = expectation.valueAsNumber;
    const parameter = sensitivityInput.valueAsNumber;
    const forecastCents = Math.round(forecast * 100),
      reportedCents = Math.round(reported * 100);
    const parameterCents = Math.round(parameter * 100);
    const forecastProduct = forecastCents * parameterCents,
      reportedProduct = reportedCents * parameterCents;
    const difference = reportedProduct - forecastProduct;
    if (
      ![
        forecastCents,
        reportedCents,
        parameterCents,
        forecastProduct,
        reportedProduct,
        difference,
      ].every(Number.isSafeInteger)
    ) {
      sensitivityInput.setCustomValidity(
        "These inputs exceed the precision supported by this calculation.",
      );
      return;
    }
    // Both inputs use hundredths. A percentage adds one further division by 100.
    const divisor = sensitivity.operation === "percent" ? 1000000 : 10000;
    const signedDelta =
      (difference > 0 ? "+" : difference < 0 ? "−" : "") +
      modeledFormat.format(Math.abs(difference) / divisor);
    const term =
      format.format(parameter) +
      (sensitivity.operation === "percent" ? "%" : " " + sensitivity.inputUnit);
    const line = sensitivity.output;
    const summary =
      signedDelta + " " + sensitivity.unit + " in modeled " + line + ".";
    const unit = " " + sensitivity.unit;
    const math =
      (illustrative ? "The sample " : "Your ") +
      sensitivity.parameter.toLowerCase() +
      " of " +
      term +
      " implies " +
      modeledFormat.format(forecastProduct / divisor) +
      unit +
      " on your forecast and " +
      modeledFormat.format(reportedProduct / divisor) +
      unit +
      " on the reported driver. (" +
      format.format(reported) +
      " − " +
      format.format(forecast) +
      ") " +
      issuer.unit +
      " × " +
      term +
      " = " +
      signedDelta +
      unit +
      ".";
    return {
      summary,
      math,
      implication:
        summary +
        " Recheck the valuation and entry rule using this revised model line.",
    };
  }
  function updateImpact() {
    expectation.setCustomValidity("");
    sensitivityInput.setCustomValidity("");
    const impact = getImpact();
    const preview = byId("sensitivity-preview");
    const reveal = impact && !byId("forecast-first").checked;
    preview.hidden = !reveal;
    preview.textContent = reveal ? impact.summary + " " + impact.math : "";
  }
  byId("forecast-first").addEventListener("change", (event) => {
    byId("reported-figure").hidden = event.currentTarget.checked;
    updateImpact();
  });
  for (const input of [expectation, sensitivityInput])
    input.addEventListener("input", updateImpact);
  const flatForecast = byId("flat-forecast");
  flatForecast.addEventListener("click", () => {
    const prior = activeIssuer?.periods.at(-2);
    if (!Number.isFinite(prior?.value)) return;
    expectation.value = String(prior.value);
    sensitivityInput.value = String(
      sampleSensitivities[activeIssuer.ticker]?.value ?? "",
    );
    updateImpact();
  });
  byId("compare").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!activeIssuer) return;
    const issuer = activeIssuer,
      latest = issuer.periods.at(-1);
    const forecast = expectation.valueAsNumber;
    const cents = Math.round(latest.value * 100) - Math.round(forecast * 100);
    if (!Number.isSafeInteger(cents)) {
      expectation.setCustomValidity(
        "Enter a forecast within the supported numeric range.",
      );
      expectation.reportValidity();
      return;
    }
    const difference =
      (cents < 0 ? "−" : cents > 0 ? "+" : "") +
      format.format(Math.abs(cents) / 100);
    const delta =
      difference +
      (issuer.unit === "percent" ? " percentage points" : " " + issuer.unit);
    const saved = format.format(forecast) + " " + issuer.unit;
    const reported = format.format(latest.value) + " " + issuer.unit;
    const figures =
      issuer.name +
      " reported " +
      reported +
      " for " +
      latest.period +
      ", ending " +
      dateLabel(latest.end) +
      ".";
    const samplePeriod =
      event.submitter === flatForecast ? issuer.periods.at(-2) : null;
    const impact = getImpact(Boolean(samplePeriod));
    if (!sensitivityInput.validity.valid) {
      sensitivityInput.reportValidity();
      return;
    }
    const forecastLabel = samplePeriod
      ? "Illustrative flat forecast (" + samplePeriod.period + ")"
      : "Your forecast";
    displayEvidence({
      fromLookup: true,
      driver: {
        ticker: issuer.ticker,
        period: latest.period,
        metric: issuer.metric,
        forecast,
        actual: latest.value,
        sample: Boolean(samplePeriod),
      },
      name: issuer.name,
      comparison:
        issuer.metric +
        " · " +
        forecastLabel +
        " " +
        saved +
        " · Reported " +
        reported,
      delta,
      source:
        latest.period +
        " · " +
        issuer.ticker +
        " · published " +
        dateLabel(latest.published),
      filing: {
        figures,
        url: latest.url,
        locator: latest.locator,
        priorUrl: samplePeriod?.url,
        priorLabel: "Open prior filing",
      },
      impact,
      check: {
        question: issuer.question,
        trigger:
          "Check " +
          issuer.metric.toLowerCase() +
          " against the next comparable report from " +
          issuer.name +
          ".",
      },
    });
  });
  for (const input of decisions) {
    input.addEventListener("change", () => {
      drafts[verdict] = {
        reason: reason.value,
        size: size.value,
        trigger: trigger.value,
      };
      showJudgment(input.value);
    });
  }
  for (const input of [reason, size, trigger])
    input.addEventListener("input", buildDownload);
})();
(() => {
  const request = document.getElementById("pilot-request-options");
  const calendar = document.getElementById("pilot-calendar");
  if (!request || !calendar) return;
  const byId = (id) => document.getElementById(id);
  function reopenLookup() {
    if (byId("oh-result").hidden === false) byId("oh-library").click();
    else if (byId("oh-form").hidden === false) byId("oh-back").click();
    requestAnimationFrame(() => {
      // Let phone visitors choose a sample before opening their keyboard.
      const target = matchMedia("(max-width: 767px)").matches
        ? "phone-lookup-title"
        : "oh-ticker";
      byId(target).focus({ preventScroll: true });
    });
  }
  for (const link of document.querySelectorAll('a[href="#issuer-lookup"]')) {
    link.addEventListener("click", reopenLookup);
  }
  const contact = byId("pilot-email");
  const copy = byId("pilot-copy");
  const status = byId("pilot-copy-status");
  const fallback = byId("pilot-copy-fallback");
  const recipient = new URL(contact.href).pathname;
  const subject = "One-holding pilot review";
  const tickerInput = byId("pilot-ticker");
  const context = byId("pilot-ticker-context");
  let body = "";
  request.hidden = copy.hidden = calendar.hidden = false;

  function updateRequest() {
    const written = request.querySelector("input:checked").value === "written";
    byId("pilot-times-label").hidden = written;
    const ticker = tickerInput.value.trim();
    const times = byId("pilot-times").value.trim();
    context.hidden = !ticker;
    context.textContent = ticker ? "Ticker for your review · " + ticker : "";
    body = [
      "Hi Portfolio team,",
      "",
      written
        ? "Could we review one holding by email?"
        : "I’d like a 20-minute one-holding review.",
      "I’d like to try the free pilot through its next scheduled release.",
      "Public ticker: " + ticker,
    ];
    if (!written && times) body.push("Times that work for me: " + times);
    body = body.join("\n");
    contact.href =
      "mailto:" +
      recipient +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(body);
    byId("pricing-email").href = contact.href;
    contact.textContent = written
      ? "Request a written review"
      : "Request a one-holding review";
    status.textContent = "";
    fallback.hidden = true;
  }
  updateRequest();
  request.addEventListener("input", updateRequest);
  document.addEventListener("portfolio:public-ticker", (event) => {
    tickerInput.value = event.detail;
    updateRequest();
    clearCalendarReceipt();
  });

  copy.addEventListener("click", async () => {
    const message =
      "To: " + recipient + "\nSubject: " + subject + "\n\n" + body;
    try {
      await navigator.clipboard.writeText(message);
      status.textContent = "Copied. Paste the request into your email app.";
    } catch {
      fallback.value = message;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      status.textContent = "The request is selected for copying.";
    }
  });

  // RFC 5545 TEXT escaping and 75-octet folding for Unicode holding names and notes.
  function calendarText(value) {
    return value
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/([,;])/g, "\\$1");
  }
  function foldLine(value) {
    const encoder = new TextEncoder();
    let line = "",
      size = 0;
    for (const char of value) {
      const bytes = encoder.encode(char).length;
      if (size + bytes > 75) {
        line += "\r\n ";
        size = 1;
      }
      line += char;
      size += bytes;
    }
    return line;
  }
  const calendarFile = byId("pilot-calendar-file");
  document.addEventListener("portfolio:brief-changed", () => {
    clearCalendarReceipt();
    byId("pilot-review-day").value = "";
    calendar.open = false;
  });
  function clearCalendarReceipt() {
    byId("pilot-calendar-status").textContent = "";
    calendarFile.hidden = true;
    calendarFile.removeAttribute("href");
  }
  byId("pilot-review-day").addEventListener("input", clearCalendarReceipt);
  document
    .querySelectorAll('input[name="oh-verdict"], #oh-trigger')
    .forEach((input) => input.addEventListener("input", clearCalendarReceipt));
  byId("pilot-calendar-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const day = byId("pilot-review-day").value.replaceAll("-", "");
    if (!/^\d{8}$/.test(day)) return;
    const holding = byId("oh-result-title").textContent;
    const brief = byId("oh-download");
    const trigger = byId("oh-trigger").value;
    const judgment = document
      .querySelector('input[name="oh-verdict"]:checked')
      .parentElement.textContent.trim();
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Portfolio//Filing review//EN",
      "BEGIN:VEVENT",
      "UID:" + crypto.randomUUID() + "@portfolio-review",
      "DTSTAMP:" +
        new Date().toISOString().replace(/[-:]/g, "").split(".")[0] +
        "Z",
      "DTSTART;VALUE=DATE:" + day,
      "SUMMARY:" + calendarText("Review " + holding + " filing"),
      "DESCRIPTION:" + calendarText(judgment + ". " + trigger),
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    calendarFile.download = brief.download.replace(/\.txt$/i, ".ics");
    calendarFile.href =
      "data:text/calendar;charset=utf-8," +
      encodeURIComponent(lines.map(foldLine).join("\r\n") + "\r\n");
    calendarFile.hidden = false;
    byId("pilot-calendar-status").textContent =
      holding + " reminder ready for " + byId("pilot-review-day").value + ".";
    calendarFile.click();
  });
})();
(() => {
  const panel = document.getElementById("pilot-scorecard");
  if (!panel) return;
  const field = (name) => document.getElementById("score-" + name);
  const baseline = field("baseline");
  const results = field("results");
  const status = field("status");
  const download = field("download");
  const key = "portfolio.one-release-scorecard.v1";
  const planKeys = ["holding", "rule", "release"];
  const resultKeys = [
    "manual",
    "verify",
    "caught",
    "missed",
    "unnecessary",
    "evidence",
    "note",
    "decision",
  ];
  const numberKeys = ["manual", "verify", "caught", "missed", "unnecessary"];
  const displayDate = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  let record = null;

  function readSaved() {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (!data || !Number.isFinite(Date.parse(data.recordedAt))) return null;
      if (
        !planKeys.every(
          (name) => typeof data[name] === "string" && data[name].trim(),
        )
      )
        return null;
      return data;
    } catch {
      return null;
    }
  }

  function store() {
    try {
      if (record) localStorage.setItem(key, JSON.stringify(record));
      else localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function timeResult() {
    const [manual, assisted] = [field("manual"), field("verify")];
    if (
      [manual, assisted].some(
        (input) =>
          input.value === "" ||
          !input.validity.valid ||
          !Number.isSafeInteger(input.valueAsNumber),
      )
    )
      return "";
    const delta = manual.valueAsNumber - assisted.valueAsNumber;
    if (!delta) return "Both reviews took the same time.";
    const minutes = Math.abs(delta) === 1 ? " minute" : " minutes";
    return (
      Math.abs(delta) +
      minutes +
      (delta > 0 ? " saved on this release." : " more with agent assistance.")
    );
  }

  function updateExport() {
    const time = timeResult();
    field("time").textContent = time;
    field("continue").hidden =
      !record.completedAt || record.decision !== "continue";
    const label = (name) => field(name).selectedOptions[0]?.textContent || "";
    const text = [
      "ONE-RELEASE PILOT SCORECARD",
      "",
      "BEFORE THE RELEASE",
      "Holding: " + record.holding,
      "Model row and review rule: " + record.rule,
      "Filing or review date: " + record.release,
      "Baseline recorded: " + record.recordedAt,
      "",
      "AFTER PUBLICATION",
      "Manual review minutes: " + (record.manual || "Pending"),
      "Agent-assisted minutes (setup, checks and corrections): " +
        (record.verify || "Pending"),
      "Observed time difference: " + (time || "Pending"),
      "Material changes the agent caught: " + (record.caught || "Pending"),
      "Material changes the agent missed: " + (record.missed || "Pending"),
      "Unnecessary alerts: " + (record.unnecessary || "Not recorded"),
      "Source verification: " +
        (record.evidence ? label("evidence") : "Pending"),
      "Evidence or missed signal: " + (record.note || "None recorded"),
      "Investor’s decision: " +
        (record.decision ? label("decision") : "Pending"),
      record.completedAt
        ? "Result saved: " + record.completedAt
        : "Result awaiting final review",
      "Paid coverage requires a separate request.",
    ];
    download.download =
      (record.holding
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "holding") + "-pilot-scorecard.txt";
    download.href =
      "data:text/plain;charset=utf-8," +
      encodeURIComponent(text.join("\n") + "\n");
  }

  function showRecord() {
    baseline.hidden = false;
    results.hidden = field("actions").hidden = !record;
    field("lock").hidden = !!record;
    field("stamp").hidden = !record;
    for (const name of [...planKeys, ...resultKeys]) {
      field(name).value =
        typeof record?.[name] === "string" ? record[name] : "";
      field(name).setCustomValidity("");
    }
    for (const name of planKeys) field(name).readOnly = !!record;
    status.textContent = "";
    if (record) {
      field("recorded").dateTime = record.recordedAt;
      field("recorded").textContent =
        displayDate.format(new Date(record.recordedAt)) + " UTC";
      updateExport();
      status.textContent = record.completedAt
        ? "Saved pilot result."
        : "Baseline recorded. Complete the comparison after publication.";
    } else {
      field("recorded").textContent = "";
      field("continue").hidden = true;
      field("recorded").removeAttribute("datetime");
      field("time").textContent = "";
      download.removeAttribute("href");
    }
  }

  function useBrief() {
    const brief = document.getElementById("oh-result");
    if (record || !panel.open || !brief || brief.hidden) return;
    if (!field("holding").value)
      field("holding").value =
        document.getElementById("oh-result-title").textContent;
    const metric = document
      .getElementById("oh-evidence")
      .textContent.split(" · ")[0];
    if (metric)
      field("rule").placeholder =
        metric + ". What result would trigger a review?";
  }

  baseline.addEventListener("input", (event) =>
    event.target.setCustomValidity(""),
  );
  baseline.addEventListener("submit", (event) => {
    event.preventDefault();
    if (record) return;
    for (const name of planKeys) {
      const input = field(name);
      if (!input.value.trim()) {
        input.setCustomValidity(
          "Enter the " +
            {
              holding: "holding",
              rule: "review rule",
              release: "filing or date",
            }[name] +
            ".",
        );
        input.reportValidity();
        return;
      }
    }
    record = Object.fromEntries(
      planKeys.map((name) => [name, field(name).value.trim()]),
    );
    record.recordedAt = new Date().toISOString();
    const saved = store();
    showRecord();
    status.textContent = saved
      ? "Baseline saved on this device."
      : "Browser storage is unavailable. Download your baseline to keep a copy.";
    download.focus();
  });

  function captureResults() {
    for (const name of resultKeys) record[name] = field(name).value;
    updateExport();
    return store();
  }

  results.addEventListener("input", (event) => {
    if (!record) return;
    const input = event.target;
    if (numberKeys.some((name) => field(name) === input)) {
      input.setCustomValidity(
        input.value && !Number.isSafeInteger(input.valueAsNumber)
          ? "Enter a whole number within the supported range."
          : "",
      );
    }
    record.completedAt = "";
    const saved = captureResults();
    status.textContent = saved
      ? "Review draft saved on this device."
      : "Browser storage is unavailable. Download the scorecard to keep your draft.";
  });
  results.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!record) return;
    record.completedAt = new Date().toISOString();
    const saved = captureResults();
    status.textContent = saved
      ? "Pilot result saved on this device."
      : "Pilot result ready to download. Browser storage is unavailable.";
  });
  field("reset").addEventListener("click", () => {
    record = null;
    const removed = store();
    showRecord();
    status.textContent = removed
      ? "Scorecard cleared from this device."
      : "Scorecard cleared for this visit. Browser storage is unavailable.";
    field("holding").focus();
  });
  panel.addEventListener("toggle", useBrief);
  function openLinkedScorecard() {
    if (location.hash === "#pilot-scorecard") panel.open = true;
  }
  window.addEventListener("hashchange", openLinkedScorecard);
  document.querySelectorAll('a[href="#pilot-scorecard"]').forEach((link) =>
    link.addEventListener("click", () => {
      panel.open = true;
    }),
  );
  openLinkedScorecard();
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      record = readSaved();
      showRecord();
    }
  });
  record = readSaved();
  showRecord();
})();

(() => {
  const menu = document.querySelector(".phone-nav-menu");
  const menuButton = menu.querySelector("summary");
  const phone = window.matchMedia("(max-width: 767px)");
  const sizing = document.querySelector(".fund-sizing-bridge");
  const inspector = document.querySelector(".fund-inspector");

  const sources = document.querySelector(".fund-evidence-fold");
  function syncHero() {
    if (phone.matches) {
      // Match the reading order to the phone card, including its expandable evidence.
      sources.before(sizing);
      sources.append(inspector);
    } else if (sources.contains(inspector)) {
      sources.after(inspector);
      inspector.after(sizing);
      sources.open = false;
    }
    menu.open = false;
  }
  syncHero();
  phone.addEventListener("change", syncHero);
  document.addEventListener("click", (event) => {
    if (
      menu.open &&
      (!menu.contains(event.target) || event.target.closest("a"))
    ) {
      menu.open = false;
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menuButton.focus();
    }
  });
})();

(() => {
  const phone = window.matchMedia("(max-width: 767px)");
  const toggles = Array.from(document.querySelectorAll(".pw-toggle"));
  if (!toggles.length) return;

  // The full engine commentary is still available on wide screens and without scripting.
  const decisionNotes = Array.from(
    document.querySelectorAll("[data-phone-detail]"),
    (paragraph) => ({
      tail: paragraph.lastChild,
      full: paragraph.lastChild.textContent,
      short: " " + paragraph.dataset.phoneDetail,
    }),
  );
  function updateDecisionNotes() {
    for (const note of decisionNotes)
      note.tail.textContent = phone.matches ? note.short : note.full;
  }
  phone.addEventListener("change", updateDecisionNotes);
  updateDecisionNotes();

  // Keep the mobile inbox quiet until a visitor chooses a signal.
  const queue = document.querySelector(".cv-queue");
  const firstSignal = queue.querySelector(".cv-review");
  function setQueueDefault() {
    if (phone.matches && firstSignal.open) firstSignal.open = false;
    else if (!phone.matches && !queue.querySelector(".cv-row[open]"))
      firstSignal.open = true;
  }
  setQueueDefault();
  phone.addEventListener("change", setQueueDefault);

  function revealFragment() {
    if (!phone.matches) return;
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    let changed = false;
    for (const toggle of toggles) {
      const ids = toggle.getAttribute("aria-controls").split(" ");
      if (
        toggle.getAttribute("aria-expanded") === "false" &&
        (ids.some((id) => document.getElementById(id)?.contains(target)) ||
          (toggle.id === "pw-booking-toggle" &&
            target.closest("#booking-review")))
      ) {
        toggle.setAttribute("aria-expanded", "true");
        changed = true;
      }
    }
    for (
      let detail = target.closest("details");
      detail;
      detail = detail.parentElement?.closest("details")
    ) {
      if (!detail.open) {
        detail.open = true;
        changed = true;
      }
    }
    if (changed)
      requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
  }
  for (const toggle of toggles) {
    toggle.addEventListener("click", () => {
      toggle.setAttribute(
        "aria-expanded",
        toggle.getAttribute("aria-expanded") === "false" ? "true" : "false",
      );
    });
  }
  // A repeat visit to the same fragment does not fire hashchange.
  document.querySelectorAll('a[href="#booking-review"]').forEach((link) => {
    link.addEventListener("click", () => {
      if (location.hash === "#booking-review") revealFragment();
    });
  });
  document.documentElement.classList.add("pw-enabled");
  window.addEventListener("hashchange", revealFragment);
  phone.addEventListener("change", revealFragment);
  revealFragment();
})();
