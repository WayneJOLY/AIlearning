import { startSphere } from "./sphere.js";
import { normalizeSearch, searchCatalog } from "./search.js";

const $ = (s) => document.querySelector(s),
  area = $("#catalog"),
  query = $('input[type="search"]'),
  fav = $("#fav"),
  theme = $(".theme-switch"),
  status = $("main > [role=status]");
const sessionStorageFallback = new Map();
const get = (key, fallback) => {
  if (sessionStorageFallback.has(key)) return sessionStorageFallback.get(key);
  try {
    return JSON.parse(localStorage.getItem("kai:" + key)) ?? fallback;
  } catch {
    return fallback;
  }
};
function save(key, value) {
  try {
    localStorage.setItem("kai:" + key, JSON.stringify(value));
    sessionStorageFallback.delete(key);
  } catch {
    sessionStorageFallback.set(key, value);
    status.textContent = "Stockage indisponible.";
  }
}
const root = document.documentElement;
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const reducedThemeMotion = matchMedia("(prefers-reduced-motion: reduce)");
const themeKnob = $(".theme-knob");
let chosenTheme = get("theme", null);
let stopThemeTransition = () => {};

function resolveTheme() {
  return chosenTheme === "dark" || chosenTheme === "light"
    ? chosenTheme
    : systemTheme.matches
      ? "dark"
      : "light";
}

function applyTheme(nextTheme, animateKnob = false) {
  const changed = root.dataset.theme !== nextTheme;
  if (changed && animateKnob) {
    themeKnob.classList.remove("is-jelly");
    void themeKnob.offsetWidth;
    themeKnob.classList.add("is-jelly");
  } else {
    themeKnob.classList.remove("is-jelly");
  }
  root.dataset.theme = nextTheme;
  theme.setAttribute("aria-checked", String(nextTheme === "dark"));
}

function changeTheme(nextTheme) {
  stopThemeTransition();
  if (reducedThemeMotion.matches || root.dataset.theme === nextTheme) {
    applyTheme(nextTheme);
    return;
  }

  const bounds = theme.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const radius = Math.ceil(
    Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)),
  );
  const end = `circle(${radius}px at ${x}px ${y}px)`;
  if (typeof document.startViewTransition === "function") {
    root.style.setProperty("--x", x + "px");
    root.style.setProperty("--y", y + "px");
    root.style.setProperty("--tide-radius", radius + "px");
    root.setAttribute("data-theme-tide", "");
    let cancelled = false;
    const transition = document.startViewTransition(() => {
      if (!cancelled) applyTheme(nextTheme, true);
    });
    const clean = () => {
      if (stopThemeTransition !== cancel) return;
      root.removeAttribute("data-theme-tide");
      stopThemeTransition = () => {};
    };
    const cancel = () => {
      cancelled = true;
      transition.skipTransition();
      clean();
    };
    stopThemeTransition = cancel;
    transition.ready.catch(() => undefined);
    transition.finished.then(clean, clean);
    return;
  }

  const overlay = document.createElement("div");
  overlay.className = "theme-wave";
  overlay.dataset.waveTheme = nextTheme;
  overlay.setAttribute("aria-hidden", "true");
  document.body.append(overlay);
  let animation = overlay.animate(
    [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: end }],
    { duration: 400, easing: "ease-in-out", fill: "both" },
  );
  const cancel = () => {
    animation.cancel();
    overlay.remove();
    stopThemeTransition = () => {};
  };
  stopThemeTransition = cancel;
  animation.onfinish = () => {
    applyTheme(nextTheme, true);
    animation = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 300,
      easing: "ease-in-out",
      fill: "forwards",
    });
    animation.onfinish = cancel;
  };
}

applyTheme(resolveTheme());
themeKnob.addEventListener("animationend", (event) => {
  if (event.animationName === "theme-jelly")
    themeKnob.classList.remove("is-jelly");
});
theme.addEventListener("click", () => {
  chosenTheme = resolveTheme() === "dark" ? "light" : "dark";
  save("theme", chosenTheme);
  changeTheme(chosenTheme);
});
systemTheme.addEventListener("change", () => {
  if (chosenTheme !== "light" && chosenTheme !== "dark")
    changeTheme(resolveTheme());
});
reducedThemeMotion.addEventListener("change", () => {
  if (!reducedThemeMotion.matches) return;
  stopThemeTransition();
  applyTheme(resolveTheme());
});

function enableReader() {
  const main = $("main");
  const settings = $("#reader-settings");
  const selects = settings.querySelectorAll("select");
  const focus = settings.querySelector("input");
  const preferences = get("reader", {});
  for (const select of selects) {
    const value = preferences[select.name];
    if (Array.from(select.options).some((option) => option.value === value)) {
      select.value = value;
    }
  }
  focus.checked = preferences.focus === true;

  function applyReader() {
    const values = { focus: focus.checked };
    for (const select of selects) {
      values[select.name] = select.value;
      main.dataset[select.name] = select.value;
    }
    main.toggleAttribute("data-reader-focus", focus.checked);
    return values;
  }

  applyReader();
  settings.addEventListener("change", () => save("reader", applyReader()));
  main.setAttribute("data-reader", "");
  area.setAttribute("aria-label", "Contenu de lecture");
  settings.hidden = false;
}

const add = (parent, tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
};
const labels = {
  article: "Article",
  tutorial: "Tutoriel",
  course: "Formation",
  resource: "Ressource",
  prompt: "Prompt",
};
const formatNames = {
  article: "Articles",
  tutorial: "Tutoriels",
  course: "Formations",
  resource: "Ressources",
  prompt: "Prompts",
};
const data = async (path) => {
  const r = await fetch(path + ".json");
  if (!r.ok) throw Error();
  return r.json();
};

async function copyText(text, feedback) {
  const existing = feedback.nextElementSibling;
  if (existing?.matches("textarea[data-copy-fallback]")) existing.remove();
  try {
    await navigator.clipboard.writeText(text);
    feedback.textContent = "Copié.";
  } catch {
    feedback.textContent = "Copiez le texte sélectionné.";
    const field = document.createElement("textarea");
    field.setAttribute("data-copy-fallback", "");
    feedback.after(field);
    field.readOnly = true;
    field.value = text;
    field.setAttribute("aria-label", "Texte à copier");
    field.focus();
    field.select();
  }
}

const destination = (key, value) => "?" + new URLSearchParams([[key, value]]);
const explorer = "?view=explorer";
const prompts = destination("type", "prompt");
const photoCategory = "3";
const promptCategoryNames = new Map([
  [photoCategory, "Photo"],
  ["4", "Vidéo"],
  ["10", "Études"],
]);
const desktop = matchMedia("(min-width: 1024px)");
const filterForm = $("#mobile-filters");

function revealHome() {
  if (!$("#home-hero").hidden) return;
  $("#home-hero").hidden = false;
  $("#home-footer").hidden = false;
  const draft = $("#home-ai-draft");
  if (draft) draft.replaceWith(draft.content);
  const updateNavigation = () => {
    document.body.toggleAttribute("data-hero-navigation", window.scrollY <= 12);
  };
  updateNavigation();
  window.addEventListener("scroll", updateNavigation, { passive: true });
  window.addEventListener("pageshow", updateNavigation);
  startSphere($("#network-sphere"));
}
if (!location.search) revealHome();

function showHome(items) {
  revealHome();
  const steps = {
    review: /\bfiches? de revision\b/,
    presentation: /\bpresentation\b/,
    planning: /\bsemaine\b/,
  };
  for (const link of document.querySelectorAll("[data-first-step]")) {
    const topic = steps[link.dataset.firstStep];
    const item = items.find(({ title }) => topic.test(normalizeSearch(title)));
    if (!item) continue;
    link.href = destination("id", item.id);
    const duration = link.querySelector("small");
    duration.textContent = item.minutes + " min";
    duration.hidden = false;
  }
}

function setUpExplorerHighlights(items) {
  for (const [key, title] of Object.entries(formatNames)) {
    if (!items.some((item) => item.type === key)) continue;
    add(add($(".explorer-formats"), "li", ""), "a", title).href = destination(
      "type",
      key,
    );
    $("#explorer-formats").hidden = false;
  }
  const feedback = $("#explorer-copy-status");
  for (const item of items
    .filter(({ type }) => type === "prompt")
    .slice(0, 3)) {
    const card = add($(".explorer-featured"), "li", "");
    add(add(card, "h3", ""), "a", item.title).href = destination("id", item.id);
    add(card, "p", item.description);
    const button = add(card, "button", "Copier le prompt");
    button.type = "button";
    button.setAttribute(
      "aria-label",
      "Copier le prompt « " + item.title + " »",
    );
    button.onclick = async () => {
      button.disabled = true;
      try {
        const prompt = await data("content/" + item.id);
        await copyText(prompt.body.join("\n\n"), feedback);
      } catch {
        feedback.textContent = "Impossible de charger le prompt. Réessayez.";
      } finally {
        button.disabled = false;
      }
    };
    $("#explorer-featured").hidden = false;
  }
}

function keepDialogFocus(event) {
  if (event.key !== "Tab") return;
  const controls = [
    ...event.currentTarget.querySelectorAll(
      "a[href], button:enabled, select:enabled, input:enabled:not([type=hidden])",
    ),
  ].filter((element) => element.getClientRects().length);
  const first = controls[0];
  const last = controls.at(-1);
  const active = document.activeElement;
  if (
    (event.shiftKey && active === first) ||
    (!event.shiftKey && active === last)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

function dismissOnBackdrop(dialog) {
  let startedOutside = false;
  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    );
  }
  dialog.addEventListener("pointerdown", (event) => {
    startedOutside = isBackdrop(event);
  });
  dialog.addEventListener("click", (event) => {
    if (startedOutside && isBackdrop(event)) dialog.close();
    startedOutside = false;
  });
}

function setUpMobileNavigation() {
  const toggle = $("#mobile-toggle");
  const sheet = $("#mobile-sheet");
  const close = $("#mobile-close");
  toggle.addEventListener("click", () => {
    sheet.showModal();
    toggle.setAttribute("aria-expanded", "true");
  });
  close.addEventListener("click", () => sheet.close());
  sheet.addEventListener("close", () => {
    toggle.setAttribute("aria-expanded", "false");
    (desktop.matches ? $(".brand") : toggle).focus();
  });
  dismissOnBackdrop(sheet);
  sheet.addEventListener("keydown", keepDialogFocus);
  desktop.addEventListener("change", () => {
    if (desktop.matches && sheet.open) sheet.close();
  });
  filterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const entries = [...new FormData(filterForm)].filter(([, value]) => value);
    location.assign(
      entries.length ? "?" + new URLSearchParams(entries) : explorer,
    );
  });
}
setUpMobileNavigation();

function setUpSearchPalette(search) {
  const launch = $("#search-launch");
  const dialog = $("#search-palette");
  const form = $("#quick-search");
  const input = form.elements.namedItem("q");
  const results = $("#search-suggestions");
  const stored = get("search-history", []);
  let recent = Array.isArray(stored)
    ? stored.filter((value) => typeof value === "string").slice(0, 10)
    : [];
  let returnFocus;

  function remember(value) {
    value = value.trim();
    if (!value) return;
    recent = [
      value,
      ...recent.filter(
        (entry) => normalizeSearch(entry) !== normalizeSearch(value),
      ),
    ].slice(0, 10);
    save("search-history", recent);
  }
  function render() {
    results.replaceChildren();
    if (!input.value.trim()) {
      if (!recent.length) return;
      add(results, "h3", "Recherches récentes");
      const list = add(results, "ul", "");
      for (const term of recent) {
        const url = new URLSearchParams({ view: "explorer", q: term });
        add(add(list, "li", ""), "a", term).href = "?" + url;
      }
      const clear = add(results, "button", "Effacer l’historique");
      clear.onclick = () => {
        recent = [];
        save("search-history", recent);
        render();
        input.focus();
      };
      return;
    }
    const matches = search(input.value).slice(0, 8);
    if (!matches.length) add(results, "p", "Aucun résultat.");
    for (const [type, label] of Object.entries(formatNames)) {
      const group = matches.filter((record) => record.type === type);
      if (!group.length) continue;
      add(results, "h3", label);
      const list = add(results, "ul", "");
      for (const item of group) {
        const link = add(add(list, "li", ""), "a", item.title);
        link.href = destination("id", item.id);
        link.onclick = () => remember(input.value);
      }
    }
  }
  function open(trigger = document.activeElement) {
    if (dialog.open || $("#mobile-sheet").open) return;
    returnFocus = trigger;
    input.value = query.hidden ? "" : query.value;
    render();
    dialog.showModal();
    input.focus();
  }
  launch.disabled = false;
  launch.onclick = () => open(launch);
  $("#search-close").onclick = () => dialog.close();
  dialog.addEventListener("close", () =>
    (returnFocus === document.body ? launch : returnFocus)?.focus(),
  );
  dismissOnBackdrop(dialog);
  form.addEventListener("submit", () => remember(input.value));
  input.oninput = render;
  dialog.addEventListener("keydown", keepDialogFocus);
  dialog.addEventListener("keydown", (event) => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    const links = [...results.querySelectorAll("a")];
    if (!links.length) return;
    const current = links.indexOf(document.activeElement);
    if (current < 0 && document.activeElement !== input) return;
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    if (
      (current === 0 && direction < 0) ||
      (current === links.length - 1 && direction > 0)
    ) {
      input.focus();
    } else {
      links[
        current < 0 && direction < 0 ? links.length - 1 : current + direction
      ].focus();
    }
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open();
    }
  });
}

function setUpDesktopNavigation(groups) {
  const nav = $(".desktop-nav");
  const toggle = $("#explore-toggle");
  const panel = $("#explore-panel");
  const grid = $(".explore-groups");
  for (const { key, label, available } of groups) {
    if (!available.length) continue;
    const group = add(grid, "div", "");
    const title = add(group, "p", label);
    title.id = "explore-" + key;
    const list = add(group, "ul", "");
    list.setAttribute("aria-labelledby", title.id);
    for (const [value, name] of available) {
      add(add(list, "li", ""), "a", name).href = destination(key, value);
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  nav.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    event.preventDefault();
    setOpen(false);
    toggle.focus();
  });
  document.addEventListener("focusin", (event) => {
    if (event.target !== toggle && !panel.contains(event.target))
      setOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!toggle.contains(event.target) && !panel.contains(event.target))
      setOpen(false);
  });
  desktop.addEventListener("change", () => {
    const hadFocus = nav.contains(document.activeElement);
    setOpen(false);
    if (hadFocus) $(".brand").focus();
  });
  toggle.disabled = false;
}

function showBreadcrumbs(steps) {
  const nav = $(".breadcrumbs");
  const list = nav.querySelector("ol");
  for (const [label, href] of steps) {
    const item = add(list, "li", "");
    if (href) add(item, "a", label).href = href;
    else add(item, "span", label).setAttribute("aria-current", "page");
  }
  nav.hidden = false;
}

function addReaderActions(card, record) {
  const byline = add(card, "p", record.author);
  byline.className = "reader-byline reader-extra";
  if (record.status === "published" && record.reviewed) {
    byline.append(" · Révisé le ");
    const date = new Date(record.reviewed + "T00:00:00Z");
    add(
      byline,
      "time",
      date.toLocaleDateString("fr", { timeZone: "UTC" }),
    ).dateTime = record.reviewed;
  }
  addShareAction(card, record.id).className = "reader-extra";
}

function addShareAction(card, id) {
  const share = add(card, "button", "Copier le lien");
  share.type = "button";
  share.onclick = () =>
    copyText(new URL(destination("id", id), location.href).href, status);
  return share;
}

function showRelated(items, selected) {
  const matches = items.filter(
    (item) =>
      item.id !== selected.id &&
      item.categories.some((category) =>
        selected.categories.includes(category),
      ),
  );
  const related = [
    ...matches.filter((item) => item.type === selected.type),
    ...matches.filter((item) => item.type !== selected.type),
  ].slice(0, 3);
  if (!related.length) return;
  const aside = add(area, "aside", "");
  aside.className = "reader-related reader-extra";
  aside.setAttribute("aria-labelledby", "related-heading");
  add(aside, "h2", "À lire aussi").id = "related-heading";
  const list = add(aside, "ul", "");
  for (const item of related) {
    add(add(list, "li", ""), "a", item.title).href = destination("id", item.id);
  }
}

const formatBytes = (bytes) =>
  bytes < 1024
    ? bytes + " o"
    : new Intl.NumberFormat("fr", { maximumFractionDigits: 1 }).format(
        bytes / 1024,
      ) + " ko";

function addDownloads(card, item) {
  if (!item.downloads.length) return;
  const list = add(card, "ul", "");
  list.className = "download-list";
  list.setAttribute("aria-label", "Téléchargements");
  for (const extension of item.downloads) {
    const size = item.downloadBytes?.[extension];
    const label =
      extension.toUpperCase() + (size ? " · " + formatBytes(size) : "");
    const link = add(add(list, "li", ""), "a", label);
    link.href = "downloads/" + item.id + "." + extension;
    link.download = "";
  }
}

function addPromptAction(card, item, detail) {
  const button = add(card, "button", "Copier le prompt");
  button.type = "button";
  button.onclick = async () => {
    button.disabled = true;
    try {
      const prompt = detail || (await data("content/" + item.id));
      await copyText(prompt.body.join("\n\n"), status);
    } catch {
      status.textContent = "Impossible de charger le prompt. Réessayez.";
    } finally {
      button.disabled = false;
    }
  };
  return button;
}

function photoPromptPanel(card, label) {
  card.className = "photo-prompt-card";
  const panel = add(card, "div", "");
  panel.className = "photo-prompt-panel";
  add(panel, "small", label);
  return panel;
}

function renderCourse(card, course, requested) {
  const lessons = course.modules.flatMap((module) => module.lessons);
  const key = "course-progress:" + course.id;
  const progressRecord = get(key, null);
  const legacy = get(course.id, []);
  const validIds = new Set(lessons.map(({ id }) => id));
  const migrated = Array.isArray(legacy)
    ? legacy
        .filter(Number.isInteger)
        .map((position) => course.legacyLessonIds?.[position])
    : [];
  const savedIds = Array.isArray(progressRecord?.completed)
    ? progressRecord.completed
    : migrated;
  const complete = new Set(savedIds.filter((id) => validIds.has(id)));
  const active =
    lessons.find((lesson) => lesson.id === requested) ??
    lessons.find((lesson) => lesson.id === progressRecord?.last) ??
    lessons[0];
  const persist = () =>
    save(key, { completed: [...complete], last: active.id });
  if (
    progressRecord?.last !== active.id ||
    !Array.isArray(progressRecord?.completed)
  )
    persist();
  const layout = add(card, "div", "");
  layout.className = "course-layout";
  const plan = add(layout, "nav", "");
  plan.setAttribute("aria-label", "Plan de la formation");
  add(plan, "h2", "Programme");
  const progress = add(plan, "p", "");
  progress.id = "course-progress";
  progress.setAttribute("aria-live", "polite");
  for (const module of course.modules) {
    add(plan, "h3", module.title);
    const list = add(plan, "ol", "");
    list.start = lessons.indexOf(module.lessons[0]) + 1;
    for (const lesson of module.lessons) {
      const link = add(
        add(list, "li", ""),
        "a",
        "Leçon " + (lessons.indexOf(lesson) + 1),
      );
      link.href =
        "?" + new URLSearchParams({ id: course.id, lesson: lesson.id });
      if (lesson === active) link.setAttribute("aria-current", "page");
      if (complete.has(lesson.id)) link.dataset.complete = "true";
    }
  }
  const panel = add(layout, "div", "");
  const module = course.modules.find((entry) => entry.lessons.includes(active));
  add(panel, "h2", module.title);
  add(panel, "p", active.text);
  const action = add(panel, "button", "");
  action.type = "button";
  function update() {
    const done = complete.has(active.id);
    action.textContent = done
      ? "Annuler la fin de la leçon"
      : "Marquer la leçon comme terminée";
    action.setAttribute("aria-pressed", String(done));
    progress.textContent =
      "Progression : " +
      (lessons.length
        ? Math.round((100 * complete.size) / lessons.length)
        : 0) +
      " %";
    const current = plan.querySelector('a[aria-current="page"]');
    if (done) current.dataset.complete = "true";
    else delete current.dataset.complete;
  }
  action.onclick = () => {
    if (complete.has(active.id)) complete.delete(active.id);
    else complete.add(active.id);
    persist();
    update();
  };
  update();
}

try {
  const optionalData = (name) => data("data/" + name).catch(() => []);
  const items = await data("data/content-index");
  const index = await data("data/search-index");
  const visibleIds = new Set(items.map(({ id }) => id));
  const storedFavorites = get("fav", []);
  const saved = new Set(
    Array.isArray(storedFavorites)
      ? storedFavorites.filter((id) => visibleIds.has(id))
      : [],
  );
  if (Array.isArray(storedFavorites) && saved.size !== storedFavorites.length) {
    save("fav", [...saved]);
  }
  let categories;
  const groups = [
    {
      key: "type",
      label: "Formats",
      options: () => Object.entries(formatNames),
      matches: (item, value) => item.type === value,
    },
    {
      key: "category",
      label: "Catégories",
      options: () =>
        (categories ??= optionalData("categories").then((entries) =>
          entries
            .filter((category) => category.active)
            .sort((a, b) => a.order - b.order)
            .map(({ id, label }) => [String(id), label]),
        )),
      matches: (item, value) => item.categories.includes(Number(value)),
    },
    {
      key: "objective",
      label: "Objectifs",
      options: async () =>
        (await optionalData("objectives")).map((value) => [value, value]),
      matches: (item, value) => item.objectives.includes(value),
    },
    {
      key: "profile",
      label: "Profils",
      options: async () =>
        (await optionalData("profiles")).map((value) => [value, value]),
      matches: (item, value) => item.profiles.includes(value),
    },
  ];
  const params = new URLSearchParams(location.search);
  const selected = items.find((item) => item.id === params.get("id"));
  const detail = selected && (await data("content/" + selected.id));
  const missing = params.has("id") && !selected;
  const reader = detail && ["article", "tutorial"].includes(detail.type);
  const favorites = !detail && params.get("view") === "favorites";
  let only = favorites;
  const filters = [];
  if (!detail && !favorites) {
    for (const group of groups) {
      const values = params.getAll(group.key).filter(Boolean);
      if (!values.length) continue;
      const options = await group.options();
      const choices = options.filter(([id]) => values.includes(id));
      filters.push({ group, options, choices, values });
    }
  }
  const listing =
    !detail &&
    !missing &&
    (favorites ||
      filters.length ||
      params.has("q") ||
      params.get("view") === "explorer");
  const home = !detail && !listing && !missing;
  const typeFilter = filters.find(({ group }) => group.key === "type");
  const categoryFilter = filters.find(({ group }) => group.key === "category");
  const promptView =
    listing &&
    typeFilter?.values.length === 1 &&
    typeFilter.values[0] === "prompt";
  const promptCategory =
    promptView &&
    categoryFilter?.choices.length === 1 &&
    categoryFilter.values.length === 1
      ? categoryFilter.choices[0]
      : null;
  const categoryName =
    promptCategory &&
    (promptCategoryNames.get(promptCategory[0]) ?? promptCategory[1]);
  const categoryOnly = Boolean(promptCategory && filters.length === 2);
  if (promptView) {
    const nav = $("#prompt-categories");
    const all = add(nav, "a", "Tous les prompts");
    all.href = prompts;
    if (!categoryFilter) all.setAttribute("aria-current", "page");
    const categories = new Map(promptCategoryNames);
    const categoryOptions =
      categoryFilter?.options ??
      (await groups.find(({ key }) => key === "category").options());
    for (const [id, label] of categoryOptions) {
      if (categories.has(id)) continue;
      if (
        id === promptCategory?.[0] ||
        items.some(
          (item) =>
            item.type === "prompt" && item.categories.includes(Number(id)),
        )
      )
        categories.set(id, label);
    }
    for (const [id, label] of categories) {
      const link = add(nav, "a", label);
      link.href = "?" + new URLSearchParams({ type: "prompt", category: id });
      if (id === promptCategory?.[0]) link.setAttribute("aria-current", "page");
    }
    nav.hidden = false;
  }
  const highlights =
    listing &&
    !favorites &&
    !filters.length &&
    params.get("view") === "explorer"
      ? $("#explorer-discover")
      : null;
  const trail = [["Accueil", "./"]];
  if (missing) {
    $("main").setAttribute("data-detail", "");
    document.title = "Page introuvable · Konbit AI";
    const robots = $('meta[name="robots"]') ?? add(document.head, "meta", "");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    trail.push(["Page introuvable"]);
  } else if (detail) {
    trail.push(
      ["Explorer", explorer],
      [formatNames[detail.type], destination("type", detail.type)],
      [detail.title],
    );
    $("main").setAttribute("data-detail", "");
    document.title = detail.title + " · Konbit AI";
    $('meta[name="description"]').content = detail.description;
    const canonical = $('link[rel="canonical"]');
    if (canonical)
      canonical.href = new URL(
        destination("id", detail.id),
        canonical.href,
      ).href;
  } else if (listing) {
    const title = favorites
      ? "Favoris"
      : categoryOnly
        ? "Prompts · " + categoryName
        : filters.length > 1 || (filters[0]?.values.length ?? 0) > 1
          ? "Résultats filtrés"
          : (filters[0]?.choices[0]?.[1] ?? "Explorer");
    if (filters.length && title !== "Explorer")
      trail.push(["Explorer", explorer]);
    if (categoryOnly) trail.push(["Prompts", prompts]);
    trail.push([title]);
    $("main").setAttribute("data-listing", "");
    const heading = $("h1[data-catalog-intro]");
    heading.textContent = title;
    heading.hidden = false;
    document.title = title + " · Konbit AI";
  }
  if (home) showHome(items);
  if (highlights) setUpExplorerHighlights(items);
  if (detail || listing || missing) showBreadcrumbs(trail);
  if (!detail && !missing) {
    const [filter] = filters;
    const format =
      filters.length === 1 &&
      filter.group.key === "type" &&
      filter.values.length === 1 &&
      filter.values[0];
    const route = favorites
      ? "favorites"
      : promptView
        ? "prompt"
        : format === "course"
          ? format
          : listing
            ? "explorer"
            : "home";
    if (route === "course") {
      const courses = $("#language-courses");
      const drafts = courses.querySelectorAll("template[data-formation-draft]");
      for (const draft of drafts) draft.replaceWith(draft.content);
      courses.hidden = !drafts.length;
      $("#formation-catalog-title").hidden = courses.hidden;
    }
    $(`[data-mobile-route="${route}"]`).setAttribute("aria-current", "page");
    if (route === "explorer") $("#explore-toggle").dataset.current = "";
    else
      $(`[data-desktop-route="${route}"]`)?.setAttribute(
        "aria-current",
        "page",
      );
  }
  const search = searchCatalog(items, index);
  setUpSearchPalette(search);
  query.hidden = !listing;
  fav.hidden = !listing || favorites;
  area.hidden = home;
  status.hidden = home;
  const sort = $("#catalog-sort select");
  query.value = detail ? "" : (params.get("q") ?? "");
  sort.value = ["title", "recent"].includes(params.get("sort"))
    ? params.get("sort")
    : "relevance";
  $("#catalog-sort").hidden = !listing;
  const pagination = $("#catalog-pages");
  const pageSize = 20;
  function show() {
    area.replaceChildren();
    if (missing) {
      add(area, "h1", "Page introuvable");
      status.textContent = "Ce contenu n’est pas disponible.";
      add(area, "a", "Retour à l’accueil").href = "./";
      return;
    }
    const q = query.value.trim();
    if (highlights)
      highlights.hidden =
        Boolean(q) ||
        only ||
        sort.value !== "relevance" ||
        Number(params.get("page")) > 1;
    const list = search(q).filter(
      (o) =>
        (detail
          ? o === selected
          : filters.every(({ group, choices }) =>
              choices.some(([value]) => group.matches(o, value)),
            )) &&
        (!only || saved.has(o.id)),
    );
    const emptyFavorites = favorites && !list.length && !q;
    const emptyCategory = categoryOnly && !list.length && !q && !only;
    status.textContent = emptyFavorites
      ? "Aucun favori pour le moment."
      : emptyCategory
        ? "Aucun prompt dans cette catégorie pour le moment."
        : !items.length
          ? "Les premières publications sont en préparation."
          : !list.length
            ? "Aucun résultat."
            : detail
              ? ""
              : list.length + " contenu(s)";
    if (emptyFavorites) add(area, "a", "Explorer les contenus").href = explorer;
    else if (
      !emptyCategory &&
      items.length &&
      !list.length &&
      (q || filters.length)
    ) {
      add(area, "a", "Réinitialiser la recherche").href = favorites
        ? "?view=favorites"
        : promptView
          ? prompts
          : explorer;
    }
    if (sort.value === "title")
      list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    if (sort.value === "recent")
      list.sort((a, b) => (b.reviewed ?? "").localeCompare(a.reviewed ?? ""));
    const pages = Math.ceil(list.length / pageSize);
    const page = detail
      ? 1
      : Math.min(
          Math.max(1, parseInt(params.get("page"), 10) || 1),
          pages || 1,
        );
    pagination.replaceChildren();
    pagination.hidden = pages < 2;
    for (let n = 1; n <= pages && pages > 1; n++) {
      const pageParams = new URLSearchParams(params);
      pageParams.set("page", n);
      const link = add(pagination, "a", String(n));
      link.href = "?" + pageParams;
      link.setAttribute("aria-label", "Page " + n);
      if (n === page) link.setAttribute("aria-current", "page");
    }
    for (const o of list.slice((page - 1) * pageSize, page * pageSize)) {
      const card = add(area, "article", "");
      const photo =
        !detail &&
        o.type === "prompt" &&
        o.categories.includes(Number(photoCategory));
      const cover =
        !detail && (o.cover || (o.pending && "covers/" + o.type + ".webp"));
      if (o.image || o.example || cover) {
        const img = add(card, "img", "");
        img.src = o.image || o.example || cover;
        img.alt = o.image
          ? o.alt
          : o.example
            ? "Planche illustrative de six autocollants"
            : "";
        if (!o.image && o.example) {
          img.className = "prompt-result";
          img.loading = "lazy";
          img.decoding = "async";
          img.width = 720;
          img.height = 960;
        } else if (!o.image) {
          img.className = "catalog-cover";
          img.loading = "lazy";
          img.decoding = "async";
          img.width = 960;
          img.height = 540;
        }
        if (reader) img.classList.add("reader-extra");
      } else if (o.pending)
        add(
          card,
          "figure",
          "Visuel attendu · 1600 × 900 · " + o.pending,
        ).classList.toggle("reader-extra", Boolean(reader));
      const illustrated = !o.image && o.example;
      const panel = photo
        ? photoPromptPanel(
            card,
            illustrated ? "Photo · Résultat illustratif" : "Photo",
          )
        : card;
      if (!photo) {
        const metadata = add(
          card,
          "small",
          labels[o.type] + " · " + o.minutes + " min",
        );
        if (reader) metadata.classList.add("reader-extra");
      }
      if (detail) {
        add(card, "h1", o.title);
        if (illustrated) add(card, "p", "Résultat illustratif");
      } else {
        add(add(panel, "h2", ""), "a", o.title).href = "?id=" + o.id;
      }
      add(panel, "p", o.description);
      if (reader) addReaderActions(card, detail);
      if (o.type === "prompt" && o.tools.length) {
        add(panel, "p", o.tools.join(" · ")).className = "card-tools";
      }
      const actions = photo ? add(panel, "div", "") : card;
      if (photo) {
        actions.className = "photo-prompt-actions";
        addPromptAction(actions, o, detail).className = "photo-prompt-copy";
      }
      const btn = add(
        actions,
        "button",
        saved.has(o.id) ? "Retirer des favoris" : "Ajouter aux favoris",
      );
      if (reader) btn.classList.add("reader-extra");
      btn.onclick = () => {
        if (saved.has(o.id)) saved.delete(o.id);
        else saved.add(o.id);
        if (only) {
          show();
          (
            area.querySelector("article button") ??
            area.querySelector("a") ??
            fav
          ).focus();
        } else {
          btn.textContent = saved.has(o.id)
            ? "Retirer des favoris"
            : "Ajouter aux favoris";
        }
        save("fav", [...saved]);
      };
      if (!photo && o.type === "prompt") addPromptAction(actions, o, detail);
      if (photo) addShareAction(actions, o.id);
      if (detail || o.type === "resource") addDownloads(card, o);
      if (!detail) continue;
      if (o.type === "course") {
        renderCourse(card, detail, params.get("lesson"));
      } else {
        const steps = o.type === "tutorial" ? add(card, "ol", "") : null;
        if (steps) steps.className = "tutorial-steps";
        for (const paragraph of detail.body) {
          const text = add(steps ? add(steps, "li", "") : card, "p", paragraph);
          if (detail.bodyLanguage) text.lang = detail.bodyLanguage;
        }
      }
      o.sources.forEach(
        (url, i) => (add(card, "a", " Source " + (i + 1) + " ").href = url),
      );
    }
    if (reader) showRelated(items, selected);
  }
  if (reader) enableReader();
  function updateQuery() {
    for (const [key, value] of [
      ["q", query.value.trim()],
      ["sort", sort.value === "relevance" ? "" : sort.value],
    ]) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    if (!params.size) params.set("view", "explorer");
    history.replaceState(null, "", "?" + params);
    show();
  }
  query.oninput = updateQuery;
  sort.onchange = updateQuery;
  fav.onclick = () => {
    only = !only;
    fav.setAttribute("aria-pressed", only);
    show();
  };
  if (!home) show();
  const facets = $("#catalog-facets");
  const facetToggle = facets.querySelector("summary");
  document.addEventListener("click", (event) => {
    if (!facets.open || facets.contains(event.target)) return;
    const focusInside = facets.contains(document.activeElement);
    facets.open = false;
    if (focusInside) facetToggle.focus({ preventScroll: true });
  });
  const navigationGroups = [];
  for (const group of groups) {
    const options =
      filters.find((filter) => filter.group === group)?.options ??
      (await group.options());
    const available = options.filter(([value]) =>
      items.some((item) => group.matches(item, value)),
    );
    navigationGroups.push({ ...group, available });
    const select = filterForm.elements.namedItem(group.key);
    for (const [value, label] of available) {
      add(select, "option", label).value = value;
    }
    const current = params.get(group.key);
    if (!detail && available.some(([value]) => value === current))
      select.value = current;
    if (listing && !favorites && available.length) {
      const fieldset = add($(".facet-options"), "fieldset", "");
      add(fieldset, "legend", group.label);
      for (const [value, name] of available) {
        const label = add(fieldset, "label", "");
        const option = add(label, "input", "");
        option.type = "checkbox";
        option.name = group.key;
        option.value = value;
        option.checked = params.getAll(group.key).includes(value);
        label.append(" ", name);
      }
      facets.hidden = false;
    }
  }
  $("#catalog-filter-form").onsubmit = (event) => {
    event.preventDefault();
    const next = new URLSearchParams(new FormData(event.currentTarget));
    next.set("view", "explorer");
    if (query.value.trim()) next.set("q", query.value.trim());
    if (sort.value !== "relevance") next.set("sort", sort.value);
    location.assign("?" + next);
  };
  filterForm.querySelector("fieldset").disabled = false;
  setUpDesktopNavigation(navigationGroups);
} catch {
  status.hidden = false;
  status.textContent = "Impossible de charger les contenus. Rechargez la page.";
}
