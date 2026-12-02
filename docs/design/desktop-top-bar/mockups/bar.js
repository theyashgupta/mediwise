/**
 * Builds the MEDI-209 before and after desktop frames on the real tokens.
 *
 * @remarks
 * A screen page holds only its content in `<template id="desk">` and its settings in data
 * attributes; this file draws the sidebar shell (before) and the top bar shell (after) around it.
 */
(() => {
  const paths = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    reports: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    trends: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    profiles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    updown: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    panel: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    compare: '<circle cx="5" cy="6" r="3"/><path d="M12 6h5a2 2 0 0 1 2 2v7"/><path d="m15 9-3-3 3-3"/><circle cx="19" cy="18" r="3"/><path d="M12 18H7a2 2 0 0 1-2-2V9"/><path d="m9 15 3 3-3 3"/>',
    export: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  };
  const icon = (name, size = 16) =>
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24">${paths[name] ?? ""}</svg>`;
  const mark =
    '<svg viewBox="0 0 20 20" width="20" height="20" style="fill:var(--primary);flex:none"><path fill-rule="evenodd" d="M10 0s-7 7.6-7 13a7 7 0 0 0 14 0c0-5.4-7-13-7-13ZM6.25 11.25h7.5a1.25 1.25 0 0 1 0 2.5h-7.5a1.25 1.25 0 0 1 0-2.5Z"/></svg>';
  const logo = `<span style="display:inline-flex;align-items:center;gap:8px;font:600 15px/1 var(--font-sans);letter-spacing:-0.025em">${mark}MediWise</span>`;
  const tint = "color-mix(in oklch,var(--primary) 10%,transparent)";
  const initial = (name, size = 28) =>
    `<span style="width:${size}px;height:${size}px;border-radius:50%;background:${tint};color:var(--primary);display:grid;place-items:center;font:500 ${Math.round(size * 0.46)}px/1 var(--font-sans);flex:none">${name[0]}</span>`;

  const places = [
    ["home", "Home"],
    ["reports", "Reports"],
    ["trends", "Trends"],
    ["profiles", "Profiles"],
  ];
  const demoProfiles = [
    ["Arjun Mehta", "You"],
    ["Meera Mehta", "Partner"],
  ];
  const fullFamily = [
    ["Arjun Mehta", "You"],
    ["Meera Mehta", "Partner"],
    ["Kavita Mehta", "Parent"],
    ["Ramesh Mehta", "Parent"],
    ["Ira Mehta", "Child"],
    ["Vihaan Mehta", "Child"],
    ["Nisha Kapoor", "Sibling"],
    ["Suresh Iyer", "Other"],
  ];

  const menuBox = (inner, style) =>
    `<div style="position:absolute;z-index:40;padding:4px;background:var(--popover);color:var(--popover-foreground);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow-overlay);font-size:14px;line-height:20px;${style}">${inner}</div>`;
  const sep = '<div style="height:1px;background:var(--border);margin:4px -4px"></div>';
  const label = (text) => `<div class="xs muted" style="padding:6px 8px 4px">${text}</div>`;
  const item = (inner, focused = false) =>
    `<div style="display:flex;align-items:center;gap:8px;height:32px;padding:0 8px;border-radius:12px;${focused ? "background:var(--accent);outline:2px solid var(--ring);outline-offset:-2px" : ""}">${inner}</div>`;
  const radio = (on) =>
    `<span style="width:16px;display:grid;place-items:center;margin-left:auto;color:var(--primary)">${on ? icon("check", 14) : ""}</span>`;

  /**
   * Draws the one profile menu of the after state.
   *
   * @remarks
   * `theme` "rows" keeps three radio rows, "sub" folds them into one row with a submenu.
   */
  const profileMenu = ({ profiles = demoProfiles, theme = "rows", subOpen = false, focus = 0 } = {}) => {
    const people = profiles
      .map(([name, rel], i) =>
        item(
          `${initial(name, 20)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${name}</span><span class="xs muted">${rel}</span>${radio(i === 0)}`,
          i === focus,
        ),
      )
      .join("");
    const themeRows =
      theme === "rows"
        ? `${label("Theme")}${item(`${icon("sun")}Light`)}${item(`${icon("moon")}Dark`)}${item(`${icon("monitor")}Same as system${radio(true)}`)}`
        : item(`${icon("monitor")}Theme<span class="muted" style="margin-left:auto">Same as system</span><span class="muted">${icon("right", 14)}</span>`, subOpen);
    const sub =
      theme === "sub" && subOpen
        ? menuBox(`${item(`${icon("sun")}Light`)}${item(`${icon("moon")}Dark`)}${item(`${icon("monitor")}Same as system${radio(true)}`)}`, "right:calc(100% + 4px);bottom:84px;width:200px")
        : "";
    return `${label("Viewing for")}${people}${item(`<span class="muted">${icon("profiles")}</span>Manage profiles`)}${sep}
      ${item(`<span class="muted">${icon("settings")}</span>Settings`)}${item(`<span class="muted">${icon("coins")}</span>Report credits<span class="xs muted" style="margin-left:auto">3 left</span>`)}${sep}
      ${themeRows}${sep}
      <div style="padding:6px 8px"><span class="xs muted" style="display:block">Signed in as</span><span style="display:block;font-weight:500">arjun.demo@example.com</span></div>
      ${item(`<span class="muted">${icon("logout")}</span>Sign out`)}${sub}`;
  };

  /**
   * Draws the after top bar.
   *
   * @remarks
   * `labels` false is the 768 to 1023 px state and option N2 B. `name` false shows the initial only.
   */
  const topBar = ({ nav, upload = true, labels = true, name = true, menu = "", trigger = "name", maxWidth = 1600 }) => {
    const items = places
      .map(([id, text]) => {
        const on = id === nav;
        return `<a ${on ? 'aria-current="page"' : ""} title="${text}" style="display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 ${labels ? 12 : 8}px;border-radius:12px;font-size:14px;text-decoration:none;${
          on ? `background:${tint};color:var(--primary);font-weight:500` : "color:var(--muted-foreground)"
        }">${icon(id)}${labels ? text : ""}</a>`;
      })
      .join("");
    const triggerHtml =
      trigger === "avatar"
        ? `<span style="width:40px;height:40px;display:grid;place-items:center;border-radius:50%;${menu ? "background:var(--accent)" : ""}"><span style="width:32px;height:32px;border-radius:50%;background:var(--secondary);display:grid;place-items:center;font:500 13px/1 var(--font-sans)">A</span></span>`
        : `<span style="display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 8px 0 6px;border-radius:12px;${menu ? "background:var(--accent)" : ""}">${initial("Arjun Mehta")}${name ? '<span style="font-size:14px;font-weight:500;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Arjun Mehta</span>' : ""}<span class="muted">${icon("down", 14)}</span></span>`;
    return `
      <header style="height:56px;position:relative;z-index:30">
        <div style="position:relative;max-width:${maxWidth}px;margin:0 auto;height:100%;padding:0 32px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px">
          <span>${logo}</span>
          <nav aria-label="Main" style="display:flex;gap:4px">${items}</nav>
          <span style="justify-self:end;display:flex;align-items:center;gap:12px">${upload ? `<a class="btn primary sm">${icon("upload")}Upload a report</a>` : ""}${triggerHtml}</span>
          ${menu ? menuBox(menu, "top:52px;right:32px;width:288px") : ""}
        </div>
      </header>`;
  };

  const crumbLine = (crumb) =>
    crumb
      ? `<nav class="sm muted" style="display:flex;align-items:center;gap:6px;margin-bottom:12px">${crumb
          .split(" / ")
          .map((c) => `<span>${c}</span><span>${icon("right", 14)}</span>`)
          .join("")}</nav>`
      : "";

  const footer = `
    <footer class="xs muted" style="margin-top:48px;padding-top:16px;border-top:1px solid var(--border);display:grid;gap:8px">
      <span style="display:flex;gap:6px;align-items:center">${icon("info", 14)}MediWise is for information. Ask your doctor before you act on this.</span>
      <span style="display:flex;flex-wrap:wrap;gap:12px">About MediWise<span>Terms of use</span><span>Privacy policy</span><span>Refund policy</span><span>Contact</span></span>
    </footer>`;

  /** Draws the after shell: one top bar, the breadcrumb in the content, no sidebar. */
  const afterShell = (content, o) =>
    `${topBar(o)}<main style="max-width:${o.maxWidth ?? 1600}px;margin:0 auto;padding:24px 32px 96px">${crumbLine(o.crumb)}${content}${footer}</main>`;

  /** Draws today's shell: the sidebar, the header with the breadcrumb, the theme toggle and the account menu. */
  const beforeShell = (content, { nav, title, crumb, upload, menu }) => {
    const rows = [...places, ["settings", "Settings"]]
      .map(
        ([id, text]) =>
          `<a style="display:flex;align-items:center;gap:10px;height:32px;padding:0 12px;border-radius:12px;font-size:14px;text-decoration:none;${
            id === nav ? `background:${tint};color:var(--primary);font-weight:500` : "color:var(--muted-foreground)"
          }">${icon(id)}${text}</a>`,
      )
      .join("");
    const switcherMenu = menu
      ? menuBox(
          `${label("Viewing for")}${demoProfiles.map(([n, r], i) => item(`${initial(n, 20)}<span style="flex:1">${n}</span><span class="xs muted">${r}</span>${radio(i === 0)}`)).join("")}${sep}${item(`<span class="muted">${icon("profiles")}</span>Manage profiles`)}`,
          "left:8px;bottom:100px;width:224px",
        )
      : "";
    const userMenu = menu
      ? menuBox(
          `<div style="padding:6px 8px"><span class="xs muted" style="display:block">Signed in as</span><span style="display:block;font-weight:500">arjun.demo@example.com</span></div>${sep}${item(`<span class="muted">${icon("settings")}</span>Settings`)}${sep}${label("Theme")}${item(`${icon("sun")}Light`)}${item(`${icon("moon")}Dark`)}${item(`${icon("monitor")}Same as system${radio(true)}`)}${sep}${item(`<span class="muted">${icon("logout")}</span>Sign out`)}`,
          "top:48px;right:32px;width:240px",
        )
      : "";
    return `<div style="display:flex;min-height:100%">
      <aside style="position:sticky;top:0;align-self:flex-start;height:var(--h);width:240px;flex:none;background:var(--glass-tint-bar);border-right:1px solid var(--border);display:flex;flex-direction:column">
        <div style="height:48px;display:flex;align-items:center;padding:0 16px">${logo}</div>
        <nav style="display:grid;gap:2px;margin-top:16px;padding:0 8px">${rows}</nav>
        <div style="margin-top:auto;border-top:1px solid var(--border);padding:8px;display:grid;gap:4px">
          <div style="display:flex;align-items:center;gap:8px;height:44px;padding:0 8px;border-radius:12px;${menu ? "background:var(--accent)" : ""}">${initial("Arjun Mehta")}<span style="flex:1;line-height:16px"><span style="display:block;font-size:14px;font-weight:500">Arjun Mehta</span><span class="xs muted">You</span></span><span class="muted">${icon("updown")}</span></div>
          <div class="muted" style="display:flex;align-items:center;gap:10px;height:32px;padding:0 12px;font-size:14px">${icon("panel")}Collapse</div>
        </div>
        ${switcherMenu}
      </aside>
      <div style="position:relative;flex:1;min-width:0">
        <div style="height:48px;display:flex;align-items:center;gap:8px;padding:0 32px">
          <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;font-size:14px">${
            crumb ? crumb.split(" / ").map((c) => `<span class="muted">${c}</span><span class="muted">${icon("right", 14)}</span>`).join("") : ""
          }<span style="font-size:18px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}</span></div>
          ${upload ? `<a class="btn primary sm" style="margin-right:8px">${icon("upload")}Upload a report</a>` : ""}
          <span class="muted" style="width:40px;display:grid;place-items:center">${icon("moon")}</span>
          <span style="width:40px;height:40px;display:grid;place-items:center;border-radius:50%;${menu ? "background:var(--accent)" : ""}"><span style="width:32px;height:32px;border-radius:50%;background:var(--secondary);display:grid;place-items:center;font:500 13px/1 var(--font-sans)">A</span></span>
          ${userMenu}
        </div>
        <main style="padding:24px 32px 96px;max-width:1600px;margin:0 auto">${content}${footer}</main>
      </div>
    </div>`;
  };

  /** Wraps content in a browser window of one width and theme. */
  const frame = (inner, { width, theme, path = "/" }) => {
    const height = width >= 1440 ? 900 : 800;
    return `<div class="window app" data-theme="${theme}" style="width:${width}px"><div class="chrome"><i></i><i></i><i></i><span class="url">app.mediwise.theyashgupta.me${path}</span></div>
      <div class="body" style="height:${height}px;--h:${height}px">${inner}</div></div>`;
  };

  const fill = (html) => html.replace(/\{\{(\w+)\}\}/g, (_, n) => icon(n));

  window.MW = { icon, frame, topBar, profileMenu, afterShell, beforeShell, fill, fullFamily, demoProfiles, menuBox, item, label, sep, initial, radio, logo, mark, tint, places };

  const root = document.querySelector("[data-screen]");
  if (!root) return;
  const tpl = document.getElementById("desk");
  const content = tpl ? fill(tpl.innerHTML) : "";
  const d = root.dataset;
  const base = { nav: d.nav, title: d.title, crumb: d.crumb, upload: d.upload === "1", menu: d.menu === "open" };
  const intro = root.querySelector("header").outerHTML;
  const notes = root.querySelector("#notes")?.outerHTML ?? "";
  const only = new URLSearchParams(location.search);
  const widths = only.get("w") ? [Number(only.get("w"))] : [1280, 1440];
  const themes = only.get("theme") ? [only.get("theme")] : ["light", "dark"];
  const states = only.get("state") ? [only.get("state")] : ["before", "after"];
  const shot = only.has("shot");

  const cell = (state, width, theme) => {
    const inner =
      state === "before"
        ? beforeShell(content, { ...base, upload: (d.uploadBefore ?? d.upload) === "1" })
        : afterShell(content, { ...base, menu: base.menu ? profileMenu() : "", name: width >= 1280 });
    return `<div class="col"><span class="cap">${state}, ${width} px, ${theme}</span><div class="${shot ? "" : "half"}">${frame(inner, { width, theme, path: d.path })}</div></div>`;
  };
  const grid = widths
    .flatMap((w) => themes.map((th) => `<div class="row">${states.map((s) => cell(s, w, th)).join("")}</div>`))
    .join("");
  root.innerHTML = shot ? grid : `${intro}${grid}${notes}`;
})();
