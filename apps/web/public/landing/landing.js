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
  const layer = player.querySelector(".tour-layer");
  const shot = player.querySelector(".tour-image");
  const pointer = player.querySelector(".tour-pointer");
  const expand = player.querySelector("[data-zoom]");
  const headline = player.querySelector(".tour-headline");
  const detail = player.querySelector(".tour-detail");
  const chapters = [...player.querySelectorAll("[data-chapter]")];
  const control = player.querySelector(".motion-control");
  const dialog = document.getElementById("screen-viewer");
  const viewerImage = dialog.querySelector("img");
  const sizeControl = dialog.querySelector(".viewer-size");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Frames are captured from the Portfolio UI with a fictional account.
  // Pointer positions are percentages of each capture, independent of screen size.
  const frames = [
    {
      chapter: "payday",
      image: "tour-overview",
      point: [50.97, 55.02],
      click: true,
      title: "Your paycheck leaves €500 to invest.",
      description:
        "Select the cash slice in Portfolio Overview to see what’s available.",
      alt: "Portfolio Overview shows a €12,100 fictional account, five holdings and its execution priorities.",
      ratio: 1.572327,
    },
    {
      chapter: "payday",
      image: "tour-contribution",
      point: [40.1, 57.6],
      click: false,
      title: "€500 in cash, ready for a decision.",
      description:
        "Before adding to an underweight holding, check whether its model still reflects the latest filing.",
      alt: "The selected cash slice on the Portfolio Overview gauge displays EUR cash of €500 in the fictional account.",
      ratio: 1.572327,
    },
    {
      chapter: "model",
      image: "tour-model",
      point: [87.3, 10.4],
      click: true,
      title: "The filing changed. The accepted model still says 20.5%.",
      description:
        "Aster Vale now guides to 18–19% operating margins. Open the agent’s proposed revision.",
      alt: "Aster Vale’s pending model proposal links the Q2 shareholder letter and offers Preview changes.",
      ratio: 1.750332,
    },
    {
      chapter: "model",
      image: "tour-model-detail",
      point: [71, 69],
      click: false,
      title: "The revised model falls below the 15% hurdle.",
      description:
        "At an 18.5% base margin, modeled IRR falls from 16.2% to 14.8%. You decide whether to accept the change.",
      alt: "Valuation preview compares the accepted and proposed EBIT margin, fair value per share and enterprise cash-flow IRR.",
      duration: 5500,
      ratio: 1.750332,
    },
    {
      chapter: "allocation",
      image: "tour-execution",
      point: [96.7, 56.6],
      click: true,
      title: "Both holdings are underweight. Their recommendations differ.",
      description:
        "With the revision accepted in this example, open Aster Vale’s recommendation to see why.",
      alt: "Execution Pace lists Calder Instruments at Add in stages and Aster Vale Industries at Wait for a limit.",
      ratio: 1.726959,
    },
    {
      chapter: "allocation",
      image: "tour-execution-detail",
      point: [96.7, 45],
      click: true,
      title: "Aster Vale waits at its current weight.",
      description:
        "Its 14.8% modeled return falls short. Open Calder’s review to compare the second candidate.",
      alt: "Aster Vale’s expanded recommendation shows the 14.8% modeled IRR, 15% hurdle and rationale for waiting.",
      ratio: 1.726959,
    },
    {
      chapter: "allocation",
      image: "tour-execution-calder",
      point: [63, 62],
      click: false,
      title: "Calder clears the hurdle. Add in stages.",
      description:
        "At 17.2% modeled IRR and a 4% weight against a 6% target, Calder earns a staged addition. You choose how much of the €500 to invest.",
      alt: "Calder’s expanded execution recommendation shows 17.2% expected IRR against a 15% hurdle and a staged addition.",
      duration: 6400,
      ratio: 1.726959,
    },
  ];

  let current = 0;
  let playing = !reduced.matches;
  let visible = true;
  let travel;
  let opener;
  function syncPlayback() {
    root.dataset.motion = playing ? "playing" : "paused";
    const label = playing ? "Pause motion" : "Play motion";
    control.setAttribute("aria-label", label);
    control.title = label;
    if (!travel) return;
    if (playing && visible && !document.hidden && !dialog.open) travel.play();
    else travel.pause();
  }

  function showFrame(index) {
    if (travel) {
      travel.onfinish = null;
      travel.cancel();
    }
    current = index;
    const frame = frames[index];
    const url = "/landing/" + frame.image + ".webp";
    shot.src = url;
    shot.alt = frame.alt;
    layer.style.setProperty("--shot-ratio", frame.ratio);
    expand.href = url;
    expand.dataset.caption = frame.title;
    headline.textContent = frame.title;
    detail.textContent = frame.description;
    chapters.forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.chapter === frame.chapter),
      ),
    );
    const [x, y] = frame.point;
    pointer.style.left = x + "%";
    pointer.style.top = y + "%";
    pointer.hidden = false;
    const startX = x > 50 ? x - 24 : x + 24;
    const startY = y > 45 ? y - 16 : y + 16;
    const rest = { left: startX + "%", top: startY + "%", opacity: 0 };
    const target = { left: x + "%", top: y + "%", opacity: 1 };
    const normal = "translate(-12%,-10%) scale(1)";
    travel = pointer.animate(
      [
        { ...rest, transform: normal, offset: 0 },
        { ...rest, transform: normal, offset: 0.18 },
        { ...target, transform: normal, easing: "ease-out", offset: 0.68 },
        { ...target, transform: normal, offset: 0.86 },
        {
          ...target,
          transform: frame.click ? "translate(-12%,-10%) scale(.68)" : normal,
          offset: 0.94,
        },
        { ...target, transform: normal, offset: 1 },
      ],
      { duration: frame.duration || 4300, fill: "both" },
    );
    travel.onfinish = () => showFrame((current + 1) % frames.length);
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
