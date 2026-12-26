/**
 * Builds a before and after mockup page from two templates.
 *
 * @remarks
 * Each mockup HTML holds only its screen content in `<template id="phone">` and
 * `<template id="desk">`; this file wraps them in the app shell and the device frames, so the
 * six mockups share one shell and stay comparable.
 */
(() => {
  const icons = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    reports: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    trends: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    profiles: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    updown: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    compare: '<circle cx="5" cy="6" r="3"/><path d="M12 6h5a2 2 0 0 1 2 2v7"/><path d="m15 9-3-3 3-3"/><circle cx="19" cy="18" r="3"/><path d="M12 18H7a2 2 0 0 1-2-2V9"/><path d="m9 15 3 3-3 3"/>',
    export: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    filter: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    fileup: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 12v6"/><path d="m15 15-3-3-3 3"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    stethoscope: '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  };
  const mark =
    '<svg viewBox="0 0 20 20" width="20" height="20" style="fill:var(--primary)"><path fill-rule="evenodd" d="M10 0s-7 7.6-7 13a7 7 0 0 0 14 0c0-5.4-7-13-7-13ZM6.25 11.25h7.5a1.25 1.25 0 0 1 0 2.5h-7.5a1.25 1.25 0 0 1 0-2.5Z"/></svg>';
  /** Returns one lucide icon as inline SVG. */
  const icon = (name, size = 16, extra = "") =>
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" ${extra}>${icons[name] ?? ""}</svg>`;
  window.icon = icon;

  const root = document.querySelector("[data-screen]");
  const { screen, nav, title, crumb, upload } = root.dataset;
  const phoneTpl = document.getElementById("phone").innerHTML.replace(/\{\{(\w+)\}\}/g, (_, n) => icon(n));
  const deskTpl = document.getElementById("desk").innerHTML.replace(/\{\{(\w+)\}\}/g, (_, n) => icon(n));

  const navItems = [
    ["home", "Home"],
    ["reports", "Reports"],
    ["trends", "Trends"],
    ["profiles", "Profiles"],
    ["settings", "Settings"],
  ];
  const sidebar = `
    <aside style="width:240px;flex:none;background:var(--sidebar);border-right:1px solid var(--border);display:flex;flex-direction:column;padding:12px 8px">
      <div style="display:flex;align-items:center;gap:8px;height:32px;padding:0 8px;font:600 15px/1 var(--font-sans);letter-spacing:-0.025em">${mark}MediWise</div>
      <nav style="display:grid;gap:2px;margin-top:20px">
        ${navItems
          .map(
            ([id, label]) => `<a style="display:flex;align-items:center;gap:10px;height:32px;padding:0 8px;border-radius:10px;font-size:14px;text-decoration:none;${
              id === nav ? "background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary);font-weight:500" : "color:var(--foreground)"
            }">${icon(id)}${label}</a>`,
          )
          .join("")}
      </nav>
      <div style="margin-top:auto;display:flex;align-items:center;gap:10px;height:48px;padding:0 8px;border-radius:12px">
        <span style="width:28px;height:28px;border-radius:50%;background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary);display:grid;place-items:center;font:500 13px/1 var(--font-sans)">A</span>
        <span style="flex:1;line-height:18px"><span style="display:block;font-size:14px;font-weight:500">Arjun Mehta</span><span class="xs muted">You</span></span>
        <span class="muted">${icon("updown")}</span>
      </div>
    </aside>`;
  const header = `
    <div style="height:48px;display:flex;align-items:center;gap:12px;padding:0 32px">
      <div style="flex:1;min-width:0;display:flex;align-items:center;gap:8px;font-size:14px">${
        crumb ? `<span class="muted">${crumb}</span><span class="muted">${icon("right", 14)}</span>` : ""
      }<span style="font-size:17px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}</span></div>
      ${upload ? `<a class="btn primary sm">${icon("upload")}Upload a report</a>` : ""}
      <span class="muted" style="width:32px;display:grid;place-items:center">${icon("moon")}</span>
      <span style="width:32px;height:32px;border-radius:50%;background:var(--secondary);display:grid;place-items:center;font:500 13px/1 var(--font-sans)">A</span>
    </div>`;

  const tabs = [
    ["home", "Home"],
    ["reports", "Reports"],
    ["upload", "Upload"],
    ["trends", "Trends"],
    ["profiles", "Family"],
  ];
  const tabBar = `
    <nav style="position:absolute;z-index:15;left:16px;right:16px;bottom:42px;height:64px;border-radius:32px;border:1px solid var(--border);background:var(--glass-tint-bar);backdrop-filter:blur(12px) saturate(140%);box-shadow:var(--shadow-glass);display:flex;align-items:center;padding:0 6px">
      ${tabs
        .map(([id, label]) =>
          id === "upload"
            ? `<span style="flex:1;display:grid;justify-items:center;gap:4px;translate:0 -14px"><span style="width:48px;height:48px;border-radius:50%;background:var(--primary);color:var(--primary-foreground);display:grid;place-items:center;box-shadow:var(--shadow-control)">${icon("upload", 20)}</span><span style="font:500 11px/1 var(--font-sans);color:var(--muted-foreground)">${label}</span></span>`
            : `<span style="flex:1;display:grid;justify-items:center;gap:4px;padding:6px 0;border-radius:16px;${
                id === nav ? "background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary)" : "color:var(--muted-foreground)"
              }">${icon(id, 20)}<span style="font:500 11px/1 var(--font-sans)">${label}</span></span>`,
        )
        .join("")}
    </nav>`;
  const phoneHeader = `
    <div style="height:48px;display:flex;align-items:center;gap:8px;padding:0 16px">
      ${mark}
      <span style="display:flex;align-items:center;gap:6px;margin-left:8px;font-size:14px;font-weight:500"><span style="width:24px;height:24px;border-radius:50%;background:color-mix(in oklch,var(--primary) 10%,transparent);color:var(--primary);display:grid;place-items:center;font-size:12px">A</span>Arjun Mehta<span class="muted">${icon("updown", 14)}</span></span>
      <span style="margin-left:auto" class="muted">${icon("moon", 18)}</span>
      <span style="width:32px;height:32px;border-radius:50%;background:var(--secondary);display:grid;place-items:center;font:500 13px/1 var(--font-sans)">A</span>
    </div>`;
  const footer = `
    <footer class="xs muted" style="margin-top:48px;padding-top:16px;border-top:1px solid var(--border);display:grid;gap:8px">
      <span style="display:flex;gap:6px;align-items:center">${icon("info", 14)}MediWise is for information, not diagnosis. It does not replace a doctor.</span>
      <span style="display:flex;flex-wrap:wrap;gap:12px">About MediWise<span>Terms of use</span><span>Privacy policy</span><span>Refund policy</span><span>Contact</span></span>
    </footer>`;
  const statusBar = `
    <div class="statusbar"><span>9:41</span><span class="right">
      <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
      <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 2.4c2.2 0 4.2.8 5.7 2.2l1.2-1.3A10 10 0 0 0 8 .6 10 10 0 0 0 1.1 3.3l1.2 1.3A8.2 8.2 0 0 1 8 2.4Zm0 3.4c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.7 6.7 0 0 0 8 4a6.7 6.7 0 0 0-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3Zm0 3.4c-.5 0-1 .2-1.3.5L8 11.2l1.3-1.5c-.3-.3-.8-.5-1.3-.5Z"/></svg>
      <svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.5" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity=".4"/></svg>
    </span></div>`;

  /** Wraps phone content in an iPhone frame with the status bar and the home indicator. */
  const iphone = (inner, app = true) => `
    <div class="iphone"><div class="screen app" ${app ? "data-app" : ""}>
      <div class="island"></div>${statusBar}
      <div class="viewport" style="top:54px;overflow-y:auto">${inner}</div>
      ${app ? tabBar : ""}<div class="home-ind"></div>
    </div></div>`;
  /** Wraps desktop content in a browser window at 1280 by 800. */
  const browser = (inner) => `
    <div class="window app" data-app><div class="chrome"><i></i><i></i><i></i><span class="url">app.mediwise.theyashgupta.me${root.dataset.path}</span></div>
      <div class="body" style="overflow-y:auto">${inner}</div></div>`;

  const beforeImg = (w, theme) => `../pages/before-${screen}-${theme}-${w}.jpg`;
  const intro = root.querySelector("header").outerHTML;
  const notes = root.querySelector("#notes")?.outerHTML ?? "";
  root.innerHTML = `
    ${intro}
    <div style="display:flex;gap:8px;align-items:center" class="sm">Theme
      <button data-set="light" class="btn outline sm">Light</button><button data-set="dark" class="btn outline sm">Dark</button>
      <span class="muted">Each frame scrolls. Desktop is 1280 px at 60 percent, the phone is 390 px at 75 percent.</span></div>
    <section class="pair"><h2>Before</h2>
      <div class="row">
        <div class="col"><span class="cap">390 px</span><div class="scaled-phone">${iphone(`<img data-before="390" style="width:390px;display:block">`, false)}</div></div>
        <div class="col"><span class="cap">1280 px</span><div class="scaled-desk"><div class="window"><div class="chrome"><i></i><i></i><i></i><span class="url">app.mediwise.theyashgupta.me${root.dataset.path}</span></div><div class="body" style="overflow-y:auto"><img data-before="1280" style="width:1280px;display:block"></div></div></div></div>
      </div></section>
    <section class="pair"><h2>After</h2>
      <div class="row">
        <div class="col"><span class="cap">390 px</span><div class="scaled-phone">${iphone(`${phoneHeader}<main style="padding:8px 16px 164px">${phoneTpl}${footer}</main>`)}</div></div>
        <div class="col"><span class="cap">1280 px</span><div class="scaled-desk">${browser(`<div style="display:flex;min-height:800px">${sidebar}<div style="flex:1;min-width:0">${header}<main style="padding:24px 32px 96px;max-width:1600px">${deskTpl}${footer}</main></div></div>`)}</div></div>
      </div></section>
    ${notes}`;

  /** Applies one theme to every app frame and swaps the before screenshots to match. */
  const setTheme = (theme) => {
    document.querySelectorAll("[data-app]").forEach((el) => (el.dataset.theme = theme));
    document.querySelectorAll("[data-before]").forEach((img) => (img.src = beforeImg(img.dataset.before, theme)));
    document.querySelectorAll(".statusbar, .home-ind").forEach((el) => el.closest(".screen").setAttribute("data-theme", theme));
  };
  document.querySelectorAll("[data-set]").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.set)));
  setTheme(new URLSearchParams(location.search).get("theme") ?? "light");
})();
