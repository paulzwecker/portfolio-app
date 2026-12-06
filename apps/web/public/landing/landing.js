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
  const decisions = [...section.querySelectorAll('input[name="oh-verdict"]')];
  const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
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
      next === "revise" && evidence.replay
        ? evidence.replay.summary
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
    if (loaded) form.reset();
    loaded = undefined;
    showForm();
  });
  const filingList = byId("filings");
  filingList.hidden = false;
  for (const button of filingList.querySelectorAll("button[data-filing]")) {
    button.addEventListener("click", () => {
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
  byId("edit").addEventListener("click", showForm);
  function showLibrary() {
    show(sample);
    filingList.querySelector("button").focus();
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
    const changed =
      !evidence ||
      evidence.name !== name ||
      evidence.comparison !== comparison ||
      evidence.source !== reference;
    const check =
      original && saved === original.saved
        ? original.check
        : checks[metric.value];
    const replay =
      original && saved === original.saved ? original.replay : undefined;
    evidence = {
      name,
      comparison,
      delta,
      source: reference,
      check,
      filing: original,
      replay,
    };
    if (changed) {
      drafts = {};
      decisions.find((input) => input.value === "investigate").checked = true;
      showJudgment("investigate");
      byId("judgment-notes").open = false;
    }
    byId("result-title").textContent = name;
    byId("change").textContent = delta;
    byId("evidence").textContent = comparison;
    byId("result-source").textContent = reference;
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
    if (original?.priorUrl) priorLink.href = original.priorUrl;
    else priorLink.removeAttribute("href");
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
    byId("result-title").focus();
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
