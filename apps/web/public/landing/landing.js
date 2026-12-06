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
})();

(() => {
  const player = document.querySelector("[data-product-tour]");
  const root = document.documentElement;
  const shot = player.querySelector(".tour-image");
  const source = player.querySelector(".tour-source");
  const before = player.querySelector(".tour-before");
  const highlight = player.querySelector(".tour-statement mark");
  const after = player.querySelector(".tour-after");
  const progress = player.querySelector(".tour-progress");
  const expand = player.querySelector("[data-zoom]");
  const headline = player.querySelector(".tour-headline");
  const chapters = [...player.querySelectorAll("[data-chapter]")];
  const control = player.querySelector(".motion-control");
  const dialog = document.getElementById("screen-viewer");
  const viewerImage = dialog.querySelector("img");
  const sizeControl = dialog.querySelector(".viewer-size");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Frames are captured from the Portfolio UI with a fictional account.
  const frames = [
    {
      chapter: "filing",
      image: "tour-model",
      position: "center 55%",
      source: "Aster Vale · Q2 shareholder letter",
      before: "Margin outlook cut to ",
      emphasis: "18–19%",
      after: ".",
      title: "Your model still assumes 20.5%.",
      alt: "Aster Vale’s model review cites its Q2 shareholder letter and a cut from 20–21% guidance to 18–19%.",
      duration: 5200,
    },
    {
      chapter: "model",
      image: "tour-model-detail",
      position: "center 48%",
      source: "Aster Vale · Proposed revision",
      before: "Modeled return falls from 16.2% to ",
      emphasis: "14.8%",
      after: ".",
      title: "The proposed revision falls below your 15% hurdle.",
      alt: "The valuation preview compares the accepted 20.5% EBIT margin with 18.5% proposed, and enterprise cash-flow IRR of 16.2% with 14.8%.",
      duration: 5300,
    },
    {
      chapter: "allocation",
      image: "tour-execution",
      position: "center 43%",
      source: "Execution · €500 available",
      before: "Calder clears your hurdle at ",
      emphasis: "17.2%",
      after: ".",
      title:
        "With the revision accepted, wait on Aster Vale. Add to Calder in stages.",
      alt: "Execution Pace shows both holdings underweight. Calder Instruments is marked Add in stages and Aster Vale is marked Wait for a limit.",
      duration: 5500,
    },
  ];

  let current = 0;
  let playing = !reduced.matches;
  let visible = true;
  let clock;
  let opener;
  function syncPlayback() {
    root.dataset.motion = playing ? "playing" : "paused";
    const label = playing ? "Pause motion" : "Play motion";
    control.setAttribute("aria-label", label);
    control.title = label;
    if (!clock) return;
    if (playing && visible && !document.hidden && !dialog.open) clock.play();
    else clock.pause();
  }

  function showFrame(index) {
    if (clock) {
      clock.onfinish = null;
      clock.cancel();
    }
    current = index;
    const frame = frames[index];
    const url = "/landing/" + frame.image + ".webp";
    shot.src = url;
    shot.alt = frame.alt;
    shot.style.objectPosition = frame.position;
    source.textContent = frame.source;
    before.textContent = frame.before;
    highlight.textContent = frame.emphasis;
    after.textContent = frame.after;
    expand.href = url;
    expand.dataset.caption = frame.title;
    headline.textContent = frame.title;
    chapters.forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.chapter === frame.chapter),
      ),
    );
    clock = progress.firstElementChild.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: frame.duration, fill: "both" },
    );
    clock.onfinish = () => showFrame((current + 1) % frames.length);
    syncPlayback();
    const next = new Image();
    next.src =
      "/landing/" + frames[(index + 1) % frames.length].image + ".webp";
  }

  function select(index) {
    playing = false;
    player.querySelector("figcaption").setAttribute("aria-live", "polite");
    showFrame(index);
  }
  chapters.forEach((button) =>
    button.addEventListener("click", () =>
      select(
        frames.findIndex((frame) => frame.chapter === button.dataset.chapter),
      ),
    ),
  );
  player
    .querySelector(".tour-next")
    .addEventListener("click", () => select((current + 1) % frames.length));
  control.addEventListener("click", () => {
    playing = !playing;
    if (playing)
      player.querySelector("figcaption").setAttribute("aria-live", "off");
    syncPlayback();
  });
  reduced.addEventListener("change", () => {
    playing = !reduced.matches;
    syncPlayback();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    }).observe(player);
  }
  document.addEventListener("visibilitychange", syncPlayback);
  progress.hidden = false;
  showFrame(0);
  player.querySelector(".tour-controls").hidden = false;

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
    const image = link.querySelector("img") || shot;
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
    syncPlayback();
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
    syncPlayback();
  });
})();

(() => {
  const section = document.getElementById("model-flow");
  if (!section) return;
  const stages = [...section.querySelectorAll("[data-flow-stage]")];
  const links = [...section.querySelectorAll(".mf-nav a")];
  let selected = -1;
  let marker = 0;
  let queued = false;

  function update() {
    queued = false;
    const reveal = window.innerHeight * 0.84;
    let active = 0;
    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      const top = stage.getBoundingClientRect().top;
      if (top <= marker) active = i;
      if (top <= reveal && !stage.hasAttribute("data-flow-drawn"))
        stage.dataset.flowDrawn = "";
    }
    if (active === selected) return;
    selected = active;
    stages.forEach((stage, index) => {
      stage.dataset.flowState =
        index === active ? "current" : index < active ? "passed" : "upcoming";
      if (index === active) links[index].setAttribute("aria-current", "step");
      else links[index].removeAttribute("aria-current");
    });
  }

  function schedule() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  }

  function measure() {
    // Align the navigation marker with the browser's native anchor landing position.
    marker =
      (parseFloat(
        getComputedStyle(document.documentElement).scrollPaddingTop,
      ) || 0) +
      (parseFloat(getComputedStyle(stages[0]).scrollMarginTop) || 0) +
      2;
    schedule();
  }

  measure();
  update();
  section.dataset.flowReady = "";
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", measure, { passive: true });
  window.addEventListener("pageshow", schedule);
})();

(() => {
  const section = document.querySelector("[data-investor-challenge]");
  if (!section) return;

  const question = section.querySelector("#challenge-question");
  const passage = section.querySelector("#challenge-passage");
  const choices = section.querySelectorAll('input[name="challenge-decision"]');
  const saved = section.querySelector("[data-challenge-saved]");
  const storageKey = "portfolio-landing-margin-review-v1";

  const review = section.querySelector(".review-disclosure");
  function openDeepLink() {
    const id = location.hash.slice(1);
    const target = document.getElementById(id);
    if (!target || !section.contains(target)) return;
    review.open = true;
    if (target === passage || target === question) target.open = true;
  }
  openDeepLink();
  window.addEventListener("hashchange", openDeepLink);
  document.querySelectorAll('a[href="#model-review"]').forEach((link) => {
    link.addEventListener("click", () => {
      review.open = true;
    });
  });
  function revealSource() {
    passage.open = true;
    passage.querySelector("summary").focus();
  }

  section.querySelectorAll(".challenge-citation").forEach((citation) => {
    citation.addEventListener("click", revealSource);
  });

  try {
    const previous = sessionStorage.getItem(storageKey);
    const choice = Array.from(choices).find(
      (option) => option.value === previous,
    );
    if (choice) {
      choice.checked = true;
      question.open = true;
      saved.hidden = false;
    }
  } catch {
    // The native controls work when storage is disabled.
  }

  choices.forEach((choice) => {
    choice.addEventListener("change", () => {
      try {
        sessionStorage.setItem(storageKey, choice.value);
        saved.hidden = false;
      } catch {
        saved.hidden = true;
      }
    });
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
