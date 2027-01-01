# argonauta

**English** · [Español](README.es.md)

A minimal browser for Linux and Windows, built with Electron. Like argon: inert, no extras.
A frameless window with a minimal title bar (the page title, minimize, maximize, close) and the page. One page per window (Ctrl+N opens another; tabs are optional), no menus (except a minimal context menu) and no telemetry; extensions, only the ones you install.

**Documentation:** [argonauta.axelroman.dev/docs](https://argonauta.axelroman.dev/docs/), also from the palette and Settings › About.

The interface is in English and Spanish: Settings › General › Language (Automatic follows the system; it applies after
a restart). Another language? Copy `src/idiomas/en.json`, translate it and open a PR.

![argonauta with an app on localhost: title and URL in the bar, and the active states (mocks, blocked URLs, slow CPU) as chips](docs/capturas/principal.png)

## Install

- **Windows:** download `argonauta-<version>-setup.exe` from the [latest release](https://github.com/axelroman-dev/argonauta/releases/latest)
  and open it. It installs for your user (no administrator rights) and creates shortcuts on the desktop and in the
  Start menu. Since it is not signed, SmartScreen warns about an "unknown publisher": "More info" ›
  "Run anyway". The configuration lives in `%APPDATA%\argonauta` (wherever this says `~/.config/argonauta`).
- **Linux:** the `.AppImage` from the same page (see [Packaging](#packaging)), or from source with bun (below).

## Usage

```sh
bun install
bun start example.com
bun link                     # installs the `argonauta` and `argo` commands in ~/.bun/bin
argo --escritorio            # adds it to the applications menu, with its icon (optional)
argo                         # blank window: the URL bar, the profile, commands and bookmarks
argo localhost:5173          # -> http://localhost:5173
argo github.com              # -> https://github.com
argo docs/index.html         # -> file:///…/docs/index.html (an existing file or folder)
```

`argo --escritorio` installs `argonauta.desktop` and the icon (the sail) in `~/.local/share`, so argonauta shows up in
the applications menu and its window has an icon in the taskbar (on Wayland it is taken from there). If you move the
project, run it again. `argo --escritorio quitar` removes them.

`argo` detaches from the terminal: the prompt comes back right away and closing the terminal doesn't close the browser.
With `argo --fg` it stays in the foreground and prints its messages (useful for debugging).

![The start page (argo with no URL, or Alt+Home): the profile pill, the search box, the buttons for commands, bookmarks, history and settings, and the bookmarks by folder](docs/capturas/inicio.png)

If a URL doesn't load (unknown host, server down), an error page shows the reason; `Ctrl+R` retries and `Ctrl+L`
lets you fix it. If the server answers with an empty body (an API's bare 404 or 500), instead of a blank window you
see the status, what it usually means and buttons to try again or inspect it; a 204 shows a notice.

JSON and XML responses open as a tree with colors and collapsible sections: `Ctrl+F` also searches what is collapsed,
hovering a row lets you copy its path or value, links can be clicked, large numbers keep all their digits, and
“Original” goes back to the browser's plain view. Turn it off in Settings › Appearance.

`argo --help` shows the usage and the shortcuts. If the URL has parameters, quote it:
`argo 'localhost:8080/app?id=5&debug=true'`.

Without a protocol, `http://` is added for localhost/127.0.0.1 and `https://` for everything else.
A path to an existing file or folder opens as `file://`: relative to the current folder on the command line; in the
URL bar, absolute or with `~` (`~/project/index.html`). It opens in the temporary profile.

In the URL bar, what isn't an address is searched: `weather tomorrow`, `node.js`. With `?` in front it always searches
(`?github.com`), and with a trailing `/` it opens a one-word host (`backend/`). Nothing is sent to the search engine until you press Enter.

## Shortcuts

| Key              | Action                              |
| ---------------- | ----------------------------------- |
| `Ctrl+N`         | New blank window, in the same profile, with the bar ready (in a window without a page, the bar doesn't close: `Esc` clears it) |
| `Ctrl+Shift+N`   | Isolated window (like incognito) with this page |
| `Ctrl+Alt+N`     | Another window with this page, in the same profile (or the same isolated session) |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Window switcher: a grid with thumbnail, number, title and host, by recent use. A quick tap goes back to the previous window without showing it; keep `Ctrl` held and it appears: the arrows or `Tab` pick one, releasing `Ctrl` goes to it (a number goes straight) and `Esc` cancels. In the palette, "Go to: …" lists them as a tree (each followed by the ones its page opened), indented |
| `Ctrl+1` … `Ctrl+9` | Go to the window with that number. With more than one window, each shows its number in the bar and in the system title (taskbar, Alt+Tab); when one closes, its number is free for the next |
| Wheel / `Ctrl`+click | Open the link in another window (also `Shift`+click and the context menu) |
| `Ctrl+H`         | The profile's history: search and open (`Shift+Del` deletes one; delete everything in Settings › History) |
| `Ctrl+D`         | Bookmark the page or edit its bookmark: name, URL and folder (or a new one). Also the star in the title bar |
| `Ctrl+J`         | Downloads: open, show in folder, pause or download again |
| `Ctrl+P`         | Print the page or save it as PDF |
| `Ctrl+Shift+B`   | Search bookmarks, grouped by folder: Enter opens, `Ctrl+Enter` in another window; "Organize into folders…" goes to the settings |
| `Ctrl+Shift+P`   | Command palette: find any action by its name (accents optional) and run it, with its shortcut next to it |
| `Ctrl+L`         | Edit the URL in the title bar, same as clicking it (Enter confirms; Esc or clicking outside closes it) |
| `Alt+←` / `Alt+→` | Back / forward (also the arrows in the title bar and the mouse side buttons) |
| `Alt+Home`       | Back to the start page in this same window (also the house in the title bar); `Alt+←` returns to the page |
| `Ctrl+W`         | Close the window                    |
| `Ctrl+T`         | New tab, if you turn them on in Settings › Appearance › Tabs (without them, it offers to turn them on) |
| `Ctrl+PageUp` / `Ctrl+PageDown` | Previous or next tab |
| `Ctrl+Shift+T`   | Reopen the last closed window, with its history (back and forward); at startup, the windows from last time |
| `Ctrl+R` / `F5`  | Reload (also the button next to the arrows, which stops while loading; right-click or Shift+click it to skip the cache). While the page loads, a strip runs under the title bar |
| `Ctrl+Shift+R` / `Ctrl+F5` | Reload without cache (a toast at the bottom right says so; the normal one doesn't) |
| `Ctrl+Alt+L`     | URL inspector: parts, parameters, decoded JWTs and copy as curl or fetch |
| `Ctrl+Alt+K`     | Saved parameters of this host (`?debug=true`, `?lang=en`): turn them on or off in the URL |
| `Ctrl+Alt+O`     | Open this path on another host or port (same path, query and hash) |
| `Ctrl+Alt+H`     | Try an API: send requests and save them in Bruno collections, with environments and variables |
| `Ctrl+Alt+Q`     | Requests: the latest fetch and XHR, to copy as curl or fetch or repeat them |
| `Ctrl+Alt+J`     | Utilities: JSON, Base64, JWT, hash, UUID, dates, colors, regex, compare texts… |
| `Ctrl+Alt+A`     | AI chat next to the page: Claude Code in your project, or Claude, ChatGPT, Copilot or Gemini (off until you choose one) |
| `Ctrl+Alt+S`     | Storage: view and edit localStorage, sessionStorage and cookies |
| `Ctrl+Alt+R`     | Bug report: screenshot, information, errors and requests in Markdown, without secrets |
| `Ctrl+Alt+I`     | Page information: load, Web Vitals, server, framework, storage (also the ⓘ button) |
| `Ctrl+F`         | Find in page (Enter next, Shift+Enter previous, Esc closes) |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom (also `Ctrl`+wheel); away from 100 % it shows in the bar, and a click resets it |
| `F11`            | Full screen                         |
| `Ctrl+B`         | Toggle thin border                  |
| `Ctrl+Shift+L`   | URL next to the title: always → on change → never |
| `Ctrl+U`         | Test users for the login            |
| `Ctrl+Alt+U`     | Saved sessions for the site: switch user without logging in, or save the current one |
| `Ctrl+Alt+P`     | New window in another profile (each with its own cookies, bookmarks, mocks…); typing a name creates it |
| `Ctrl+,`         | Settings (or the title bar button) |
| `Ctrl+Shift+U`   | Settings › test credentials |
| `Ctrl+Shift+Del` | Clear this site's data and reload |
| `Ctrl+Shift+D`   | `prefers-color-scheme`: system → dark → light |
| `Ctrl+Shift+M`   | Page size: mobile 375×812 → tablet 768×1024 → 1280×800 → 1440×900 |
| `Ctrl+Shift+S`   | Screenshot of the visible area (clipboard and `~/Pictures/argonauta`) |
| `Ctrl+Shift+Alt+S` | Screenshot of the whole page, scroll included |
| `Ctrl+Alt+M`     | Screenshots of the visible area on mobile, tablet and desktop, at once |
| `Ctrl+Shift+O`   | Simulated network: normal → slow 3G → offline |
| `Ctrl+Shift+C`   | Slower CPU: normal → 4× → 6× |
| `Ctrl+Shift+G`   | Region (language and time zone): system → New York → Madrid → UTC → Tokyo → Kolkata → Cairo |
| `Ctrl+Shift+X`   | Disable or enable CORS in this window (localhost only) |
| `Ctrl+Shift+K`   | Settings › extensions |
| `Ctrl+Shift+Y`   | The password vault (with a manager on) |
| `Ctrl+Shift+A`   | Always on top (X11 only; see below) |
| `Ctrl+Shift+E`   | Copy the network URL (the local IP instead of localhost) |
| `F12` or `Ctrl+Shift+I` | DevTools inside the window, docked as in Chrome: its ⋮ menu › "Dock side", `Ctrl+Shift+D` and its divider work, and the side is remembered |
| `Alt+F12`        | DevTools right → bottom → left → in another window |
| `F1`             | Show the shortcuts (Esc or a click closes) |

All of them can be changed in **Settings › Shortcuts** (except `Ctrl+Tab` and `Ctrl+1` … `Ctrl+9`): click one and press the new combination. You can
also give one to a command that has none, or remove it: the key then reaches the page (handy if your app uses `Ctrl+K` or `Ctrl+P`). The palette, the
help (`F1`) and the texts show yours. They are kept in `atajos`, in `ajustes.json`, and travel with the sync.

To move the window, drag the title bar. In a narrow window, the buttons that don’t fit go into the `⋯` menu.

Inside an editor on the page (`contenteditable` or an iframe), `Ctrl+B` and `Ctrl+U` reach the page (bold and
underline) instead of being shortcuts.

## The first time

The first time argonauta opens (without `ajustes.json`) a five-step welcome shows up: what it is, the essential
shortcuts, what it warns about and checks while you develop, your machines (profiles and connecting a repo for
[sync](#sync-between-machines-git)) and a one-click initial setup (add it to the applications menu, install React, Vue
or Redux DevTools and the URL mode). You can skip it (Esc) and see it again from the palette: "Welcome". Whoever saw it
in an earlier version gets, once, a card with what's new (also in the palette: "What's new").

## Pages and permissions

- **Field autofill:** what you type and submit in a field is offered next time, right below it, when you click it, type or press ↓.
  Click, Enter or Tab fill it in; the ✕ (or `Shift+Delete`) removes it; Enter with nothing chosen submits the form as usual. Only on
  localhost and in named profiles, per site, in `campos.json` (plain text, readable only by you; it doesn't travel with the sync).
  Never passwords, codes, cards or fields with `autocomplete="off"`; nor the ones inside an iframe. Settings › Autofill
  shows everything saved, per site and field, and deletes a value, a field, a site or all of it; you can also turn it off there.
- **Save the username and password?** When you log in on localhost or in a named profile (`--perfil=`), if the form goes
  away (the login worked), a card over the page asks whether to save them in Test users: the login dropdown offers
  them (also with `Ctrl+U`). If they were already saved, it doesn't ask; "Never on this site" doesn't ask there again
  (`noGuardar` in `ajustes.json`). The session (cookies and storage) is saved only when you do it, with `Ctrl+Alt+U`.
  Never on external sites: `usuarios.json` is plain text, for test users.
- **In a login with saved users**, the first focus shows the credentials; if you type, or click the field again, it switches to
  what you already typed there (the autofill), to log in as another user.

- **Right-click:** a minimal menu depending on where you click: cut, copy, paste and select all in a field; copy the
  selected text, a link or an image; if none of those, back, forward and reload. "Inspect" is always there.

- **Popups:** `window.open` with a size (OAuth, payments…) opens a popup of that size, with `window.opener`, that closes with
  its window; it's an argonauta window, so signing in there (with Google, say) gets the logins dropdown and passkeys. `window.open` without a size and links or forms with `target=_blank` open another argonauta window, with
  `window.opener`, the window name and, for a form, the POST (like Jasper report buttons). PDFs show in Chromium's
  viewer (with download and print). Those windows get the chip "↖ Opened from «title»" (click: go to that window;
  "now closed" if it's gone); in the palette's "Go to" they come right after it, indented, and in the `Ctrl+Tab`
  switcher with "↖" before the title. The ones you open yourself (wheel, `Ctrl`/`Shift`+click) don't get it.
- **Print and PDF** (`Ctrl+P`): paper, orientation and whether backgrounds are included; they are remembered. "Save as PDF" follows the
  downloads' rules and stays in their list; an open PDF is saved as is. "Print…" opens the system dialog. If the page sets its own
  size (`@page`), that one wins. Without printers, a page's "Print" button (`window.print()`) opens this card.
- **Downloads** (the arrow in the title bar, `Ctrl+J` or the palette): the list with progress and speed;
  pause, resume or cancel; and, once done, open, show in folder, copy the path or download again. It **asks where to save each
  file** unless you turn that off (the switch in the list, or Settings › Downloads). Those actions are in each file's ⋯ menu; "Always save … here" saves everything from that
  site in that folder without asking (for example, your backend's reports). Saved directly, an existing name gets `(1)`: nothing is
  overwritten. A window opened only for a download (a report with `target=_blank`) closes by itself. What came from a POST can't be
  downloaded again from the list: run the report again. Programs are shown in their folder, not run. The list is kept for localhost
  and named profiles, and for other sites if their sessions are remembered; otherwise it's forgotten on exit (the files stay). Closing argonauta with downloads in progress asks first.
- **Another window:** middle click, `Ctrl`+click or `Shift`+click on a link, `target=_blank`, and "Open link in another
  window" from the context menu open it in another argonauta window with the same profile (the localhost session, the
  named profile or that window's isolated session); `Ctrl+Alt+N` does the same with the current page.
- **Tabs, optional** (off by default; Settings › Appearance › Tabs, the welcome screen or `Ctrl+T`): several pages in one window,
  each with all its tools. Links that open another page go in a tab next to yours; with the wheel or `Ctrl`+click, in the
  background; with `Shift`+click, in a window. `Ctrl+1`…`Ctrl+9` go by position, `Ctrl+Tab` to the previous one you used,
  `Ctrl+W` closes the tab and `Ctrl+Shift+W` the window. Drag to sort them, drop them outside the bar to give them their own window, or onto the bar of another window of the same profile to move them there (even the only one of its window); right click: duplicate, move to a new window
  (without reloading), close the others. Each profile and each isolated session has its own window.
  Three styles: **top** (the strip above the bar), **single bar** (inside the usual bar: the visible one shows the URL and the
  others are chips beside it) and **bottom** (below the page); also where new ones open, which one to show after closing one,
  the ✕, the width and whether to ask before closing a window with several.
- **Window switcher** (`Ctrl+Tab`): argonauta's windows as cards, with thumbnail, number, title and host, by recent
  use. A quick tap goes back to the previous one without showing it; keep `Ctrl` held and it appears: the arrows move around the grid (↑ and ↓ change row), `Tab` goes to the next
  one and releasing `Ctrl` takes you to the chosen one; a number goes straight to it and `Esc` cancels. With more than one window, each shows its number in
  the bar (lit in the one with the focus) and in the system title, and `Ctrl+1`…`Ctrl+9` goes to it.

  ![Window switcher (Ctrl+Tab): three windows of the same dashboard as cards with thumbnail, number, title and host; the chosen one highlighted](docs/capturas/ventanas.png)
- **Permissions:** localhost gets whatever it asks for (camera, microphone, location, notifications…). External sites
  only the harmless ones (full screen, writing to the clipboard, pointer lock). The camera, microphone, location,
  notifications and reading the clipboard are asked in a card over the page, if the site uses https; the rest are denied. The answer
  lasts until argonauta closes; in a named profile, what you allow is remembered. ⓘ lists the site's
  permissions, each one with Ask, Allow or Block (in a named profile, a block set there is remembered too).
- **`alert()`, `confirm()` and `prompt()`:** in argonauta's own card, which says which site is talking. Enter accepts, Esc cancels and,
  from the second one on, you can silence the page until it navigates. `prompt()`, which Electron lacks, works too (not inside an iframe).
- **HTTPS on localhost:** self-signed certificates are accepted (mkcert, `vite --https`). On other hosts, an invalid
  certificate shows the error page; if it's a self-signed one from a machine you know (Proxmox, a router or a NAS by IP), "Continue anyway"
  asks you to confirm and remembers it for that host and port, pinned to its fingerprint: if the certificate changes, it asks again.
- **HTTP authentication** (server or proxy username and password): asked in a dialog; Esc cancels.
- **Unsaved changes:** if the page asks for it (`beforeunload`), it asks before reloading, leaving it or closing the window.
  It also asks when you close a window where Claude Code is working, or the last one with a download running. Each question can be
  turned off with “… and don’t ask again”, and back on in Settings › Notifications and prompts.
- If the page's process crashes (for example, out of memory), an error page shows; `Ctrl+R` reloads it.
- **The page isn't responding:** if it doesn't answer within about 6 seconds of a click or a key, a notice offers "Reload" (ends its
  process and opens it again) or "Wait". It stays quiet with the DevTools open or an `alert` on screen.
- **Screen sharing** (`getDisplayMedia`): you always choose what is shared, on any site: on Wayland, with your desktop's dialog; on
  X11 and Windows, in a card with the screens and windows (on Windows, the computer's audio too).

## Settings

`Ctrl+,` or the title bar button opens the settings panel, with a section for each thing, grouped in the sidebar (Browser, Your data,
Development, More). The search box above them looks inside every section: picking a result opens it and highlights the option.

![Settings panel, API mocks section: rules per host with method, path, status and delay, and the JSON body of one of them](docs/capturas/ajustes.png)

- **Mode** (Settings › Appearance and the welcome tour): **Zen**, the essentials (each page in its own window, the usual bar), or **Classic** (tabs on top,
  like any browser). Changing anything by hand makes it **Custom**. The tour can be seen again from the palette or Settings › About.
- Settings opens in its own tab, full size, with tabs on, or in its own window without them (only one: `Ctrl+,` or the gear go to it). When an option
  needs a restart to show (the language, turning tabs on or off), it asks whether to restart now; afterwards the windows reopen where they were.
- **General:** the language, what opening argonauta offers (also asking which profile to open and opening in the last profile used, on: without a URL, `--perfil` or
  `.argonauta-perfil`), the sessions of other sites, the configuration folder and the
  applications menu (like `argo --escritorio`).
- **Search**: the URL bar's search engine. DuckDuckGo by default, Google, Bing, Brave Search, Ecosia or your own, with `%s` in its URL
  where the search goes (`https://example.com/search?q=%s`).
- **Downloads**: always ask or save directly, the folder, a folder per site (without asking) and whether PDFs open in the viewer or are
  downloaded. They are this machine's (`descargas` in `ajustes.json`): they don't travel with the sync.
- **Bookmarks** (from the search, `Ctrl+Shift+B` › "Organize into folders…", or the palette): a tree, with folders
  inside folders. Name and URL are edited in place, they are dragged by the handle (onto a folder they go inside; onto
  a bookmark, before it), and the open button opens them in the window (`Ctrl`+click or the wheel, in another one).
  The search filters by name, URL or folder.
- **Appearance:** the title bar editor, a sample bar with the real buttons: drag them to sort them or move them to the other side of
  the URL, and to the tray below to hide them (their shortcuts still work); a click on one in the tray brings it back. With the keyboard,
  `Shift+←`/`Shift+→` move them and `Delete` hides them; "Back to the default bar" undoes everything. From "More buttons" you add
  any palette command as a button (the common ones with their own icon, the rest with their initial), separators and flexible spaces;
  dragging them back to a tray removes them. Below, the size (compact, normal or large: 32, 38 or 44 px), the side of the window
  buttons (right or left), the URL (fills the free space, fits its text, or custom: drag its right edge in the sample, as a share of the bar; then
  flexible spaces move it, one on each side centers it) and names next to the icons (never, some: a click on one in the sample, or all). The profile pill moves too. Right-clicking any button
  of the bar works too, and its last item opens this editor. The page title is hidden by default (hover the URL to see it) and shows only
  when no URL is visible; turn it on here. Also the URL next to the title, JSON and XML, and the tabs (on or off, style and options).
- **Home button** (in Appearance, or by right-clicking the house): what it does: go to the start page in that window (the default), open a page of
  yours or a new window. It can also be hidden; `Alt+Home` always goes to the start page.
- **Bookmarks on the start page** (in Appearance, or with the three buttons above them): cards by folder (the default), a compact list with
  the address on the right, or big icons with the name below. Each profile keeps its own.
- **History**: the window's profile's, by day, with the time and each site's icon (to search and open quickly, `Ctrl+H` shows it in its own view, like the
  bookmark search). Search by URL or title, and filter by date (all, today, yesterday, the last 7 or 30 days, or two dates you choose; by the last
  visit, since each page is kept once). A click opens the page in the window; each entry, what the filter shows («Delete these») or
  everything can be deleted.
- **Profiles:** a card per profile with its color and icon: open a window in it, edit it, choose which repo it syncs
  with and delete it; "+ New profile" (see [Named profiles](#named-profiles)).
- **Sync:** the connected git repo or server (one at a time), with its profiles and status; connect it, sync now or disconnect it (see
  [Sync](#sync-between-machines-git)).
- **Sessions:** the ones saved with `Ctrl+Alt+U`, per site (the window's first): rename (edit the name), use it in this
  window or delete it. Without the cookie values.
- **Notifications and prompts:** the notifications that arrive by themselves, by type, and the questions before closing.
- **About** (the last one): the version, the author, the repository and the Electron and Chromium versions.
- **Test users** (`Ctrl+Shift+U`): all of them, in one card per site, the page's first; search by user or site.
- **Ads and trackers** (General): argonauta blocks them itself, since uBlock Origin and uBO Lite don't work in Electron. It uses EasyList and
  EasyPrivacy (their per-domain rules, refreshed daily), it's on by default and it never touches `localhost` or private IPs. ⓘ shows how many were
  blocked on the page and allows them on a site that breaks; the allowed sites are listed here, with a button to update the lists.
  Its own button, on the right of the bar (🚫, with the count for the page), opens a card with the blocked domains, a switch for the site and
  another for the whole blocker; it's also in the palette. It also stops the ad windows that open when you click anywhere on a page (the
  `$popup` rules): one going straight to an ad isn't opened, and one opened blank and then sent to an ad is closed.
  Ad domains change daily, so it also looks at how the window was opened: if the click landed on an invisible layer covering the page, or wasn't
  on a link to that site, a window to another site is blocked, with «Open it» in the notice in case it was a good one.
- **Extensions** (`Ctrl+Shift+K`), **API mocks**, **Blocked URLs** and **Headers**:
  editors per host (the page's comes preselected; "Also in" leads to the others that have data).

Everything saves by itself, to the same files in `~/.config/argonauta` (which you can still edit by hand). An invalid
field is marked in orange and isn't saved until it's fixed; if the file has a JSON error, the section shows it and
doesn't touch it. Mocks and blocks apply on save to the open page, and to the others when they navigate. Each window's
simulations (network, CPU, region, mobile, CORS, color scheme) aren't settings: they keep their shortcuts and chips.
Esc, `Ctrl+,` or the ✕ close the panel.

The file names and the keys inside them (`ruta`, `metodo`, `usuario`, `clave`…) are in Spanish: they are the data
format, and the same in every language.

## For development

- **History:** the pages you visit (with their title) are saved per profile, external sites included: the main one in
  `~/.config/argonauta/localhost/historial.json` and the named ones in their folder (the last 1000). Typing in `Ctrl+L` shows the ones that match (in a
  blank window, as when opening `argo` without a URL, the latest show up with a click on the bar or ↓, and go away when you leave it; above is the
  window's profile, which a click switches to another, and below the most used commands with their shortcut); the
  arrows put one in the bar, Enter opens it and `Shift+Del` deletes it. Also, what you type is completed inline with
  the most recent URL that starts the same: first the host (`loc` → `localhost:5173`) and, after the `/`, the path.
  The completion stays selected: Enter accepts it, `Del` or `Backspace` remove it and `Tab` or `→` keep it to go on
  typing. When it opens, the host is highlighted and the cursor is at the end (`Ctrl+A` to replace it all); while
  editing, the text turns white to read it well. Isolated windows (`Ctrl+Shift+N`) and `--temp` leave no history.
  Bookmarks that match by name, URL or folder (up to 3) show first, in their own group: one pointing to an IP is found by its name.
  Suggestions are ordered by the sites you visit most (a visit counts when you arrive from another site; old ones weigh less; on
  `localhost` and IP addresses each port is a site), and a «Most visited» row can be turned on for the start page in Settings › Appearance.
  The counts stay on the machine (`visitas.json`, next to the history) and are deleted with it.

  ![URL bar (Ctrl+L) with the history filtered by what was typed](docs/capturas/barra.png)

- **Bookmarks:** so you don't depend on the history, and for any site (external ones and `--temp` too). `Ctrl+D` or
  the star in the title bar open a form with the name, the URL and the folder, all editable: the folder is one of yours
  or a new one (`Client A/API`, one inside another). If the page is already saved (★), the same form edits it or
  removes it; in the search, ✎ (or `F2`) edits any bookmark. `Ctrl+Shift+B` is its search, separate from the URL bar (which stays history only): grouped by folder, with name and URL below,
  accents optional. In the blank window they show as cards, one per folder, below the bar (click opens; `Ctrl`+click
  or the wheel, in another window). Each one carries its site's favicon, taken when you visit or save it (its initial until then) and kept in
  `iconos.json`. They are saved in `~/.config/argonauta/marcadores.json`, which you can edit by hand:
  `[{ "nombre": "Dashboard", "url": "http://localhost:5173/" }, { "carpeta": "Client A", "marcadores": [ … ] }]`.
- **HTTP status:** if the document answers 4xx or 5xx, the title bar shows it (`500`), even if the page has content.
- **Padlock** (next to the URL, on external sites): green if the connection is secure, amber and open if it's `http://`, red if the page didn't open
  because of its certificate. A click shows the connection and the certificate: who it's for, who issued it and its days left; "More details" adds
  the domains it covers, the key, the chain and the fingerprint, and it can be copied as PEM.
- **Save image or link**: in the context menu, with the same rules as downloads.
- **Page information** (the ⓘ button next to reload, `Ctrl+Alt+I` or the palette): a card with what's useful while
  developing, so the bar doesn't fill up:
  - **Page:** detected framework (React, Vue, Angular, Next.js, Nuxt, Svelte, jQuery, Vite in development, with its
    version if exposed), HTTP status, protocol (`h2`, `http/1.1`, TLS), server IP and port and navigation type.
  - **Load:** first response (TTFB), DOM ready, `load` and the Web Vitals (FCP, LCP, CLS, in green, yellow or red by
    web.dev's thresholds), and the document's weight.
  - **Resources:** how many requests and how much they weigh, by type; the failed ones and the console errors.
  - **Document headers** that matter (`Server`, `Cache-Control`, `Content-Security-Policy`, CORS…).
  - **Storage:** cookies (how many HttpOnly), localStorage and sessionStorage (keys and size), IndexedDB, service
    workers (with a warning: they can serve old versions) and Cache Storage.
  - **Screen and window:** viewport, DPR, zoom, DOM elements, profile, mocks, extra headers and CORS.
  - **Accessibility (quick check):** images without `alt`, fields without a label (the placeholder doesn't count),
    buttons or links without text, how many `h1` and whether headings skip levels, `lang` and `<title>`. The tooltip
    gives examples. For a full audit, Lighthouse in the DevTools.

  With "Copy as text". If it's open, it updates when the page finishes loading. Esc or a click outside closes it.
- **Developer tools** (the wrench button next to ⓘ, or the palette): a menu with the extra tools and their shortcut,
  grouped: DevTools, requests and errors, storage, URL inspector, saved parameters, another host, network URL, saved
  sessions, clear site data, bug report and responsive screenshots. Those with tabs
  (requests and errors, storage) are a single entry, with their tabs as buttons below that open right there. Arrows and
  Enter, or a click; Esc closes it.
- **Utilities** (the `{ }` button next to the wrench, `Ctrl+Alt+J` or the palette): standalone converters and
  generators, apart from the page's tools, that also work in a blank window. Convert: JSON (format, minify, sort keys,
  escape and back), JSON to TypeScript, JSON ↔ CSV, Base64, URL, HTML entities, JWT (and its signature, given the key),
  dates and timestamps, cron (what it means and its next runs; with 6 fields, Spring's), number bases and colors.
  Generate: UUID v4 and v7, passwords and tokens, signed JWTs (HS256/384/512, already expired ones too), password hashes
  with scrypt (and checking them), hash and HMAC, QR, fake data and lorem ipsum. Text: regular expressions, comparing two texts,
  SQL queries or JSONs (it marks the words removed and added, not the whole line; it can ignore case), and camelCase, snake_case… with counts. Everything runs in the window: nothing goes to the network or is saved,
  and what you type lasts until you close it.
- **AI chat** (its button in the title bar, `Ctrl+Alt+A` or the palette; **off by default**), in a panel to the right of the page; drag its edge to
  change the width. It has two tabs, each turned on by choosing its service (there, in the welcome or in
  Settings › AI), and switching between them keeps both conversations. Right-click on the button, or Settings › AI, hides it:
  - **Agent: Claude Code** works in your project folder while you watch the page. It uses the `claude` command you already have, with
    its account and settings. It suggests the folder of the server on that port (Linux) and remembers the one you
    choose for each site. It **asks before editing or running** anything your Claude Code settings don't already allow, showing
    the exact change or command; you can accept all the edits of a conversation. You can attach the page's errors or a
    screenshot, stop it (Esc) and continue the folder's last conversation, also the terminal's (in a copy).
  - **Web chat: Claude, ChatGPT, Copilot or Gemini**: their website, with your account, in its own persistent session, shared by all the
    profiles («Sign out» in Settings › AI deletes it). They can't see your page: only what you paste. Google may
    refuse to sign in from a browser like this one: use the email option.

  ![The AI panel (Ctrl+Alt+A) next to the page: Claude Code shows a change to a file and asks for permission to make it](docs/capturas/ia.png)
- **Errors:** the title bar counts the page's console errors (exceptions, `console.error`, resources that didn't
  load): `● 3`. It resets on navigation; the tooltip shows the last one and a click opens the list (Problems ›
  Errors): each with its type, where it comes from (`file:line:column`) and its stack, identical ones grouped (`× 5`),
  with "Copy" and "Open DevTools (Console)". On localhost and named profiles the stack comes from the DevTools
  protocol, so there's no need to have them open.
- **Bug report** (`Ctrl+Alt+R`, the palette or the wrench): gathers the screenshot, the page information, the
  console errors with their stack and the failed requests (as curl, with the response) in Markdown, to the clipboard
  and to a `.md` next to the screenshot (`~/Pictures/argonauta/reporte-…`), to paste into a ticket or send to someone.
  **No secrets:** `Authorization`, `Cookie`, the extra headers and the body keys (`password`, `token`, `clave`…) come
  out as `<oculto>`.
- **Notifications (toasts):** at the bottom right of the page, up to 3 at a time, for 3 s (they stay while the mouse
  is over them; a click closes them). Blue informs, green confirms (screenshot saved, session, bookmark), yellow
  warns and red is an error. On localhost they also tell you about:
  - **Failing requests:** the page's `fetch` and XHR that answer 4xx or 5xx, or never arrive
    (`GET /api/users → connection refused: is it running?`). The ones from the same moment go together ("3 requests
    failed · the last one: …"). Images and scripts don't notify (`● 3` counts those), nor do cancelled or blocked
    ones or those of the simulated offline network. **"Details"** opens the latest ones that failed in that window
    (also from the palette): the response (JSON and XML as a tree, or the backend's stack), the request body and both sets of
    headers, with "Copy as curl" (with the cookies), "Copy response" and "Open DevTools (Network)". The DevTools don't
    need to be open when they fail. It's the same window as the error list (Problems), in another tab.
  - **Requests** (`Ctrl+Alt+Q` or the palette): the first tab of that window has the page's latest fetch and XHR
    calls, the ones that worked too, with their status, time and response. Each one can be copied as curl or as
    `fetch()` (for the DevTools console, without the headers the browser sets itself) or repeated from the page, with
    its cookies. A JWT in `Authorization` is shown decoded below. **"Edit and send"** takes it to "Try an API", and
    **"Save as mock"** turns its response into a mock rule for the page's host, so you can keep working with the API down.
  - **Try an API** (`Ctrl+Alt+H`, the palette or the wrench): a client in the style of [Bruno](https://www.usebruno.com),
    with parameters, headers, body (JSON, XML, forms, files, GraphQL), auth and the response as a tree. Pasting a curl
    command fills everything in. It uses this window's cookies and the host's extra headers, and there is no CORS. Mocks
    don't apply to it. Requests are saved in **collections**: the same folders Bruno opens (YAML,
    with `opencollection.yml`, or `.bru`), so you can keep them in the project's repo; new ones are created in YAML. With environments and variables (`{{base}}`), variables taken from a response,
    asserts without code (`res.status` · `eq 200`) and "Run all". The value of a **secret** variable stays in your
    profile's `colecciones.json`, readable only by your user, and never goes in the collection. It doesn't run Bruno's
    scripts (it keeps them), nor support OAuth 2, AWS Signature, gRPC or WebSocket.
  - **CORS:** when the browser blocks a request to another origin, it says which one and why
    (`localhost:8080 does not accept requests from localhost:5173 · Access-Control-Allow-Origin is missing`, or that
    the preflight failed), once per origin and page, with "Disable CORS" (like `Ctrl+Shift+X`).
  - **Page redirects:** `Redirected: /dashboard → /login (302)`, handy when the backend kicks you out because the
    session expired. Not the ones that only change the scheme or the trailing slash.
  - **Dev server:** "The connection to the dev server (`localhost:5173`) dropped: did it stop?" when the HMR
    WebSocket (Vite, webpack, Next) closes without the page navigating, and "The dev server is back" when it
    reconnects. Handy when the process dies in another terminal and you don't see it.
  - **New argonauta version:** when it opens and every 6 hours (installed version only, not from the repo) it checks the latest release on
    GitHub. If there's a newer one, when argonauta opens it shows a large card with what's new in that version and the button to update (once per version);
    while you work, only a discreet chip in the title bar (`↑ 0.30.0`) that opens the same card. Turned off in the settings, it asks nothing.
    With the Windows installer or the AppImage, **"Update and restart"** downloads it (with progress), checks that it's
    the release's (size and sha256), asks you to confirm, because argonauta closes, and restarts with it (always the newest at that moment): on Windows it runs the installer silently; on Linux it puts
    the new AppImage in place of the current one (its folder must be writable). The localhost windows are offered when
    it comes back, as always. Installed any other way, "Download" opens the release page.
  - **Reloads you didn't do:** "The page reloaded by itself" when the page calls `location.reload()` (Vite's or
    webpack's HMR when it can't hot-swap) and "Reloaded by `argo --reload`". `Ctrl+R` reloads don't notify;
    `Ctrl+Shift+R` ones do ("Reloaded without cache").

  The ones that arrive by themselves (the above, the reload without cache and the page size while resizing) can be
  turned off by type in Settings › Notifications and prompts (`avisos` in `ajustes.json`). The ones that answer
  something you did always show. They only appear on localhost: for a staging site in a named profile, turn on "Notify on
  other sites too" there.
- **Isolated window** (`Ctrl+Shift+N`, argonauta's incognito mode): the same page in its own session (separate cookies
  and storage), to have two users logged in at once. Each isolated window has its own; it's deleted when it closes. It
  saves no history, passwords, autofill or favicons, and can't be reopened. `--temp` does the same for the whole process.
- **Clear site data** (`Ctrl+Shift+Del`): localStorage, IndexedDB, service workers and cache of that origin
  (`localhost:3000`), and the session's HTTP cache; then it reloads. Cookies are per host: those of every port of
  that host go away.
- **Window states** (color scheme, simulated network, slow CPU, region, mobile, zoom, always on top, mocks, blocked
  URLs, no CORS, isolated, who opened it): they show in a second row under the title bar, which appears only if there
  is any; those with ✕ go away with a click. Everything belongs to that window, except the color scheme, which applies
  to all. Console errors (`● 3`) and the HTTP status (`500`) stay on top: they arrive by themselves, and this way the
  page doesn't change size in the middle of a test. On localhost the URL is shown whole, with the host in green and the port
  highlighted (`localhost:5173/orders`, without `http://`). The port can get a name ("Dashboard", from the URL inspector or
  the palette), saved in `ajustes.json` for all its windows: it shows as a green badge before the URL, and a click changes it.
  When the URL isn't visible, the badge says host and port (`Dashboard · 5173`).
- **Windows from last time:** on exit the open windows are saved with their history (if they're closed one by one, the last one), and each
  goes back to its profile. `Ctrl+Shift+T` in the blank window, or "Restore the windows from last time" in the palette, reopens them. In Settings
  › General, opening argonauta can show a blank window (the default), offer them with a button, or **continue where you left off**: like
  other browsers, it reopens them on its own (with a URL, only that one). After updating or restarting they're always offered.
  They are saved in `ventanas.json` (permissions `600`), and those of a named profile, among its data.
- **Always on top:** on Wayland an application can't put itself above the others, so `Ctrl+Shift+A` only says so: use
  your desktop's window menu (on GNOME, `Alt+Space` → "Always on Top"; on KDE, `Alt+F3` → "More Actions" → "Keep
  Above Others"). To have the shortcut, open `argo --ozone-platform=x11` (through XWayland).
- **Slow CPU** (`Ctrl+Shift+C`; formerly `Ctrl+Shift+T`, which now reopens the closed window, as in Chrome): 4 or 6
  times slower, as in the DevTools, to see the app as on a cheap phone. It combines with the simulated network and
  mobile.
- **Region** (`Ctrl+Shift+G`): the window's language (`Intl`, `navigator.language` and `Accept-Language`) and time
  zone, to test dates and translations: negative, positive and half-hour offsets (Kolkata) and a right-to-left
  language (Arabic). `Intl` and `Date` change right away; `navigator.language`, on reload.
- **Screenshot** (`Ctrl+Shift+S`): the visible area, to the clipboard and `~/Pictures/argonauta`. With `Alt`, the
  whole page (up to 16384 px tall). If the page scrolls inside a container instead of the document, only the visible
  part comes out.
- **Responsive screenshots** (`Ctrl+Alt+M`): the visible area on mobile (375 × 812), tablet (768 × 1024) and desktop
  (1440 × 900), in three files in `~/Pictures/argonauta` (`responsive-…-movil-375x812.png`…), without changing the
  size of the window or the page. Only the viewport's size and mobile mode, without scrollbars: if the page picks its
  layout by user agent, use `Ctrl+Shift+M` and reload.
- **Storage** (`Ctrl+Alt+S`, the palette or the wrench): localStorage, sessionStorage and the site's cookies (HttpOnly
  ones too), each in its tab, with a filter. You can edit a value (JSON can be formatted), rename the key, add a new
  one, delete one or empty the tab. Cookies keep their attributes (domain, path, HttpOnly, Secure, SameSite, expiry),
  shown below; a new one is host-only and a session cookie. The page sees the changes when it reads them again:
  "Reload the page" is at hand. `Ctrl+Enter` saves. A JWT, JSON or base64 value is shown decoded below.
- **URL inspector** (`Ctrl+Alt+L`, right-click on the URL in the title bar, the palette or the wrench): the URL split
  into scheme, host, port, path and hash, and its query parameters in a table, decoded: edit them, add one, remove one
  or turn it off without deleting it (it is remembered for that path). Repeated keys (`ids=1&ids=2`) are separate rows.
  A JWT shows its payload and when it expires ("expired 5 minutes ago"); JSON and base64 are shown formatted. `Enter`
  opens the result, `Ctrl+Enter` in another window. "Copy as": URL, curl (with the session's cookies and the extra
  headers, to reproduce the request with the login), `fetch()`, the parameters as JSON or a Markdown link.
- **Saved parameters** (`Ctrl+Alt+K`, the palette or the ☆ on a row of the inspector): the ones you always add
  (`?debug=true`, `?lang=en`, `?mock=1`), saved per host in `params.json`. Picking one turns it on or off in the URL
  (another value of the same key is replaced); typing `key=value` saves it and adds it. In the inspector they are
  switches below the table. They travel with the sync.
- **Open this path on…** (`Ctrl+Alt+O`, the palette or "On another host…" in the inspector): the same path, query and
  hash on another host. It offers the known ones (localhost history, open windows, bookmarks, port names), the most
  recent first; you can also type one: `8080` (same host, another port), `localhost:3000` or `staging.example.com`.
- **Sizes and mobile** (`Ctrl+Shift+M`): on mobile and tablet, besides the size, touch, the viewport's mobile mode
  (`<meta name=viewport>`) and Android's user agent and client hints are simulated; the page sees the user agent on
  reload. The `Mobile ✕`/`Tablet ✕` chip goes back to desktop with a click. When the window is resized, a notice shows
  the page's size for a few seconds.

  <img src="docs/capturas/movil.png" width="260" alt="Mobile mode (Ctrl+Shift+M): the page at 375 × 812, with the «Mobile ✕» chip in the second row">

- **Network URL** (`Ctrl+Shift+E`): copies the URL with the local IP (`http://192.168.1.5:5173/…`) and shows it as a
  **QR code** in a toast (20 s; it stays while the mouse is over it), to open it on your phone with the camera, and
  warns if the server doesn't answer there (it listens only on localhost: `vite --host`, `next dev -H 0.0.0.0`…).
- **Window:** the size and position of the last window closed are remembered (in `ajustes.json`; the position only
  for the first window and where the system allows it: not on Wayland).

### Extensions (React, Vue, Redux DevTools…)

```sh
argo --instalar react vue redux   # downloads from the Chrome Web Store (also updates them)
argo --instalar                   # lists the installed ones
argo --instalar <id>              # any other one, by its Chrome Web Store id (32 letters)
argo --quitar vue
```

The puzzle button in the bar opens Settings › Extensions (`Ctrl+Shift+K`), with a catalog of the ones tested in
argonauta (React, Vue, Redux, Svelte, Solid, Preact, MobX, Apollo and axe DevTools: their names also work with
`--instalar`). There they are managed too: install from the catalog or by id, enable and disable, update
and remove, without restarting; the changes show when the page reloads and, the panels, when the DevTools reopen.
The disabled ones are remembered in `ajustes.json`.

They live in `~/.config/argonauta/extensiones/<name>` (you can also put an unpacked extension there) and load in every
window at startup; what you install from the terminal applies after restarting argonauta. Their panels appear in the
DevTools (`F12`): React's Components and Profiler, Vue, Redux. Electron implements only part of the extensions API:
the DevTools ones work; the ones that live in their popup (Dark Reader, Wappalyzer) or use `webNavigation` (Bitwarden,
Angular DevTools) don't. There are no buttons for each extension or popups.

### API mocks and CORS

To fake responses without touching the backend, create rules in Settings › Rules per site › API mocks, or write them per host in
`~/.config/argonauta/mocks.json`:

```json
{
  "localhost:5173": [
    { "ruta": "/api/users", "metodo": "GET", "json": [{ "id": 1, "name": "Ana" }] },
    { "ruta": "/api/payments/*", "estado": 500, "texto": "Internal error", "retraso": 1500 },
    { "ruta": "http://localhost:8080/api/profile", "json": { "ok": true }, "encabezados": { "X-Version": "2" } },
    { "ruta": "/api/slow", "activo": false, "json": [] }
  ]
}
```

- `ruta` (path): relative to the page's origin or a full URL (another API); `*` matches anything, and the query is
  ignored unless the path has a `?`. `metodo` (method) is optional (any, by default).
- `estado` (status, 200 by default), `json` or `texto` (text), `encabezados` (headers), `retraso` (delay) in ms,
  `activo: false` (active) to turn it off.
- `"real": true` makes **a path slow**: the request goes to the real server, `retraso` ms later ("+ Slow down a path" in Settings).
  It shows as `Slow paths: N`. Example: `{ "ruta": "/api/orders", "real": true, "retraso": 2000 }`.
- Fake responses carry the CORS headers and answer the *preflight*, so they also work against another origin. Every
  other request goes to the server as usual.
- It's reread on every navigation. The title bar shows `Mocks: N rules` (the active ones); the tooltip lists them with
  how many responses they gave, and a click opens the settings.

`Ctrl+Shift+X` disables the same-origin policy in that window (chip `CORS disabled ✕`), for when the development
backend doesn't send the headers. Localhost only: if the page navigates to another site, it's re-enabled by itself.
It recreates the view, so that window's back/forward history is lost.

### Blocked URLs

To test without analytics, without third-party scripts or with a service down, add patterns in Settings › Blocked
URLs, or write them in `~/.config/argonauta/bloqueos.json`; `"*"` applies to every site:

```json
{
  "*": ["*google-analytics.com*", "*googletagmanager.com*"],
  "localhost:5173": ["*/api/notifications*"]
}
```

`*` matches anything. The page sees those requests fail as a network error. It's reread on every navigation; the
title bar shows `Blocked: N` (the requests blocked on this page), the tooltip lists the patterns and a click opens the
settings.

### Extra headers per host

To call an API that needs a token or a tenant without touching the code, add them in Settings › Rules per site › Headers, or in
`~/.config/argonauta/encabezados.json` (with permissions `600`, since they're usually tokens):

```json
{
  "localhost:8080": { "Authorization": "Bearer eyJ…", "X-Tenant": "acme" }
}
```

The host is **the request's**, not the page's: for an app on `localhost:5173` that calls `localhost:8080`, use
`localhost:8080`. They're added to every request to that host, from any page and window (and replace the page's
headers with the same name). There's no `"*"`: a token shouldn't go out to any site. It's reread on every navigation
and when saved in the settings; the second row shows `Headers: N` (this page's requests that carried them) and the
tooltip, to which hosts and which ones. In the settings the values show as passwords (the eye reveals them).

### Named profiles

```sh
argo --perfil=staging staging.myapp.com
argo --perfil=client localhost:3000
```

Like Firefox profiles: one per project, job or client, each with its own cookies, storage and logged-in sessions (in
`~/.config/argonauta/perfiles/<name>`) and **its own data**: bookmarks, mocks, blocked URLs, credentials, extra
headers, saved sessions and port names (in `perfiles/<name>/config`). That way two projects on `localhost:5173` don't
mix their mocks or their logins. The interface and the extensions are the same in all of them. It works for any site,
external ones too: you stay logged in to staging or a dashboard without mixing it with anything else.

**One profile per project, without remembering its name:** a `.argonauta-perfil` file in the project with the
profile's name makes `argo`, run from that folder or one inside it, use it (like `--perfil=`). It can be committed to
the project's repo, so the whole team uses the same name. `--perfil=other` and `--temp` take precedence, and
`--perfil=principal` ignores it.

```sh
echo client-a > ~/projects/client-a/.argonauta-perfil
cd ~/projects/client-a/web && argo localhost:5173   # in the client-a profile
```

Each profile has a **color and an icon** (from its own set): the title bar carries a pill with them and a line of that
color at the bottom, and the `Ctrl+Tab` switcher shows them too, so you can tell from afar which profile each window
is in. If there are other profiles, the main one gets a gray pill with a house, «Main», without the line. `Ctrl+Alt+P` (or a click on the pill) opens a window in another profile (typing a new name creates it), and
**Settings › Profiles** shows them as cards, which you drag to reorder (`Ctrl+Alt+P` follows that order): "Open", and in the `⋯` menu edit the name, color and icon, which repo it
syncs with, and delete; the "+ New profile" card creates one. Like the localhost one, a profile is used by a single
process: a second `argo --perfil=staging` passes it the URL and the first one opens the window. "principal" is the name
of the usual profile (localhost and every other site), with its data in `~/.config/argonauta`.

If there are named profiles, `argo` without a URL (or from the applications menu) first asks **which profile to open**: a small window
with all of them, in the order of Settings › Profiles and with the last one used selected (arrows and Enter, or `1`…`9`; Esc opens nothing).
"Don’t ask again" turns it off, and Settings › General › When argonauta opens turns it back on; off, it opens in the last profile used.
With a URL, `--perfil`, `--temp` or an `.argonauta-perfil` it doesn’t ask.

### Sync between machines (git)

```sh
argo --sync git@github.com:me/argonauta-config.git   # connect an empty repo (or one created by argonauta)
argo --sync --frase                                   # encrypt credentials and headers with a passphrase (on another machine: asks for it to bring them)
argo --sync --agregar=work                            # sync that profile too (--sacar=work stops doing it)
argo --sync https://sync.example.com --cuenta=me@example.com --desde=personal   # switch to an argonauta-server: takes the profiles and disconnects the repo
argo --sync                                           # sync now (it also does it by itself: on open, on close and after each change)
argo --sync-estado                                    # what is connected, last time and unresolved conflicts
argo --sync --mia                                     # in conflicts, this machine's win (--remota: the others')
argo --sync-desconectar                               # stop syncing; the data here stays as it is
```

Bookmarks, mocks, blocked URLs and the settings that are yours (port names, URL mode, notifications turned off,
disabled extensions) go to a git repo of yours, one folder per profile (`principal/`, `work/`). A repo can hold several
profiles; you choose which ones travel. There is only **one connection at a time**, a repo or a server: to use another,
"Switch to…" in Settings › Sync, or disconnect the current one. When you connect a repo that already has profiles (from another machine), it brings them and creates the
missing ones. All this can also be done from Settings › Sync and each profile's `⋯` menu. Each profile's color and
icon travel too. History, windows, saved sessions and what depends on the machine (window size, DevTools side, the
language) don't.

Test users and extra headers travel only if the repo has a **passphrase** (when connecting, or later with
`argo --sync --frase`): they go encrypted (AES-256-GCM, with a key derived from the passphrase with scrypt), so the
repo never sees them in plain text. It's the same on all your machines; each one keeps the key (not the passphrase) in
`repos/<repo>.clave`, with permissions 600 and wrapped by the **system keyring** when there is one (so is the
argonauta-server account). A machine that hasn't set it yet syncs everything else and says so. From the terminal,
`argo --sync` opens the keyring when there's a desktop; over SSH, without it, the secrets count as missing until
`argo --sync --frase`.

It syncs on open, on close, about 30 s after each change (so several go in a single commit) and every 10 min, to
bring what the other machines did. argonauta merges item by item (a mock, a bookmark, a port name, a user), so what
you change on two machines comes together. If both changed the same thing differently, it's a conflict: each keeps its
own, it isn't uploaded, and a notice with "Resolve" opens Settings › Sync, with both versions side by side (the
differing lines marked; for credentials, the passwords hidden until "Show"): "Use this one" on each, or all yours or
all the remote ones. `argo --sync` shows them too. It uses your git (SSH keys or the *credential helper*) and never
asks for a password: if the remote doesn't answer, `--sync-estado` says so. The clone lives in
`~/.config/argonauta/repos/`.

**Without git, with your own server:** [argonauta-server](server/README.md) (Docker) does the same with an email and a password, and
everything goes encrypted, credentials too. Choose it in Settings › Sync › "argonauta server", or with
`argo --sync https://sync.example.com --cuenta=me@example.com`. To move from one to the other, "Switch to a server…"
on your repo's card (or `--desde=personal`): it takes its profiles and disconnects it, without deleting what it stores.
"Account and devices" on its card shows where you're signed in, signs a device out and changes the password (server 0.3.0 or later).

### From the terminal

```sh
argo --reload                  # reloads every window (e.g. at the end of a build without HMR)
argo --reload localhost:5173   # only those of that origin; exits with 1 if none matches
argo --cdp localhost:3000      # remote debugging port on 127.0.0.1:9222 (--cdp=9333 for another)
```

`--reload` talks to the argonauta that has the localhost profile, through its socket. `--cdp` lets you connect
Playwright (`chromium.connectOverCDP('http://127.0.0.1:9222')`), Puppeteer or an agent to the real window; any local
program can use it while it's open. It applies to the process that opens the window: if there's already one with the
localhost profile, the URL goes to that one and `--cdp` does nothing.

## URL in the title bar

The title bar shows `Page title | URL`, with the host highlighted; click the URL to edit it. `Ctrl+Shift+L` (or
Settings › Appearance) changes the mode, saved in `~/.config/argonauta/ajustes.json`; `argo --url=<mode>` sets it for
that time only:

- **siempre** (always, the default): title and URL.
- **cambio** (on change): only the title; each time the URL changes (SPA routes and `#hash` too) `| URL` shows for 3 s.
- **nunca** (never): only the title.

## Test users

To avoid typing test credentials over and over, save them per host. Settings › Test users (`Ctrl+Shift+U`): pick the
host (the page's comes preselected), add, edit or delete users; it saves by itself, with permissions `600`, in
`~/.config/argonauta/usuarios.json`. You can also edit that file by hand:

```json
{
  "localhost:3000": [
    { "nombre": "Admin",    "usuario": "admin@test.com",    "clave": "admin123" },
    { "nombre": "Customer", "usuario": "customer@test.com", "clave": "1234" }
  ]
}
```

(`nombre` is the name shown, `usuario` the username and `clave` the password.) When you focus the username or password
field of a login on that host, a dropdown shows the users (the username in white and the name in gray), also in SPAs,
even if the form appears without a reload. A click, or the arrows and `Enter`, fills it in; with `Shift`
(`Shift+click`, `Shift+Enter`) it's also submitted; `Esc` closes. `Ctrl+U` opens it by hand. The key `"localhost:3000"`
can also be just `"localhost"` for any port. The file is reread on every page, so no restart is needed.

- Passwords are stored in plain text: use it only with test users and `chmod 600` it (otherwise the dropdown warns).
  For real passwords, a password manager (below).
- The page only receives the name and username; the password is typed into the field when you pick one. The
  dropdown runs in an isolated world: the page's JavaScript doesn't see its code.

### Passwords (argonauta's own, Bitwarden or KeePassXC)

Settings › Passwords chooses where each profile keeps its passwords, like picking a default browser: **argonauta**
(the default), **Bitwarden**, **KeePassXC** or **none**. Their logins for the site show in the login dropdown, in their own group, below
the test users (those stay apart: plain text, per host, for development); on `localhost` and its IPs (127.x, `[::1]`) the
dropdown offers only the test users, and the manager stays in the right-click menu, the vault and verification codes. The page gets only the name and username until
you pick one. After a login that works, "Save the login?" offers a single place: on `localhost`, the test users (an app in
development has test accounts); on any other site, the password manager (never in isolated windows or with `--temp`). Switching doesn't delete anything, and you can bring the logins from Bitwarden or move them there.

**argonauta's** need nothing else: a vault in each profile's data (`boveda.json`, permissions 600). A random vault key
encrypts each login separately (AES-256-GCM), and that key is kept by the **system keyring** (GNOME Keyring, KWallet,
Windows, macOS Keychain), so it opens by itself, like in Chrome. Optionally, a **master password** (scrypt) asks for it when
argonauta opens and after a while unused, like Firefox's primary password; on Linux without a real keyring (`basic_text`)
it's required. **With sync**, the vault travels to your other computers inside what sync already encrypts (the repo's
passphrase or the server account): a new computer that connects gets your passwords; two vaults are joined. The master
password belongs to each computer and doesn't travel. In the settings you can also **import** a CSV from Chrome, Edge,
Firefox or Safari, or an unencrypted Bitwarden JSON, and **export** to an unencrypted Bitwarden JSON. Logins match like
Bitwarden's, by base domain or, if you pick it in **Suggestions on each site**, by host (only the same subdomain and port),
by the address starting with the saved one, or exactly; it applies to Bitwarden too. `localhost` and IPs, always by host and port.

**Bitwarden** uses its CLI (`bw`, installed with `npm install -g @bitwarden/cli`, `bun add -g @bitwarden/cli`
or its standalone binary; argonauta also finds it in `~/.bun/bin` and runs it with its own Node, without a `node` in the PATH): log in once in a terminal with `bw login`; argonauta starts `bw serve` on `127.0.0.1:8087` when needed (or uses
the one you already run, on the port you set) and stops it on quit. When the vault is locked, the dropdown offers
"Locked: unlock…", which asks for the master password in a card; it goes only to `bw`. Its logins are never stored in
argonauta. The extensions of Bitwarden or KeePassXC don't work in Electron (it lacks `webNavigation` and native messaging),
so argonauta talks to them itself. `bw` itself is a single one, so the profiles that use it (on the same port) share
the account and its unlocked state. Each profile chooses separately; an isolated window follows the profile it was opened from.

**KeePassXC** uses its browser integration, the same one as its extension: turn it on in KeePassXC › Settings › Browser
Integration (no browser needs to be ticked) and keep KeePassXC open. The first time, KeePassXC asks you to accept the
connection and name it (once per database); when it's locked, "Locked: unlock…" opens its own unlock window. Messages are
encrypted like the extension's (NaCl box), and the connection is kept in the profile (`keepassxc.json`, 600, wrapped by
the system keyring). KeePassXC only gives a browser the logins of the open site, so the vault shows those; saving and
updating a password work, while deleting, folders and notes stay in KeePassXC. KeePassXC computes the verification code
(it shows in the dropdown, the right-click menu and the vault, but its secret never leaves KeePassXC), and passkeys are its
own too: its window asks which one to sign in with or where to save a new one (KeePassXC 2.7.7 or later, https only; on
`http://localhost`, Electron's).

- **Verification codes (TOTP):** when you focus a code field (`one-time-code`, or named `otp`, `2fa`, `code`…), the dropdown
  offers the current code of the site's logins, with the seconds left; it also fills the six-box ones. argonauta computes
  it (RFC 6238, also `otpauth://` and Steam): the secret never reaches the page.
- **The vault** (the shield button, which shows with a manager on, or `Ctrl+Shift+Y`, like Bitwarden's extension): this site's
  logins first, search and filter by folder, view (copy the username, the password or the live code; the clipboard clears in 60 s),
  **fill in** the page's login (from the row or the login; one from another site asks first), create (with a generated password),
  edit, delete, folders and lock. While editing, it **scans the QR code** the page shows when you turn on two-step verification:
  it fills in the code's key, and the name and username if they're empty. With Bitwarden, also sync (the button spins meanwhile),
  and everything goes through `bw serve` to your server.
  On a `localhost` page it starts with **this site's test users** instead, the ones you use there: copy, fill in, edit, add and delete them in the same card,
  and its button goes to the vault.
- **Right click:** the manager's submenu, like Bitwarden's extension: fill in the login, copy the username, password or code,
  generate a password (typed into the field you clicked, and copied) and open the vault.
- **Saving:** "Save the login?" also offers to update the password if the manager already has that user.
- **Passkeys:** `navigator.credentials` uses the passkeys stored in the manager: signing in asks in a card which one to use,
  and creating one saves it in the site's login (or a new one). Only the main frame, and the site's own domain; the
  counter stays at 0, like synced passkeys. Without a passkey in the manager for the site, Electron's own behavior continues.

### Saved sessions

To check permissions with several users without logging out and in every time: log in as "admin", press
`Ctrl+Alt+U`, type `admin` and `Enter`. Do the same with "seller". Then `Ctrl+Alt+U` lists that site's sessions
(`host:port`): picking one sets its cookies (HttpOnly ones too), its `localStorage`/`sessionStorage` and its IndexedDB (Firebase keeps the login there), and reloads.
Typing a name that already exists offers to replace it with the current session; `Shift+Del` deletes the selected one.
To rename or delete them at leisure, **Settings › Sessions**.

They're saved in `~/.config/argonauta/sesiones.json` with permissions `600`: they carry session tokens, so use it with
test users. From IndexedDB, databases over 8 MB or with non-exportable keys are left out (a notice says so). If the backend invalidates the session (on logout or because it expired), log in
again and replace it.
- It doesn't work for logins inside an iframe from another origin.

## Profile

- **External sites:** their sessions are remembered, in the same profile as localhost, like in any browser. To make them
  temporary (in `/tmp/argonauta-<pid>`, deleted on exit), turn off "Remember sessions on other sites" in Settings ›
  General: it deletes what those sites had, leaving localhost alone. Isolated windows (`Ctrl+Shift+N`) and `--temp` are always temporary.
- **localhost / 127.0.0.1:** persistent profile in `~/.config/argonauta/localhost`, so you don't have to log in to your
  app every time. Cookies, localStorage and IndexedDB are kept. Session cookies too (without `Expires` or `Max-Age`,
  like those of `express-session` or `PHPSESSID`), which Chrome deletes on close: on exit they're saved with a 30-day
  expiry. To test that the session ends with the browser, `--temp` or `Ctrl+Shift+N`. Named profiles don't do this:
  there they're deleted on close, as in Chrome. Neither do external sites.
- `argo --temp localhost:3000` forces the temporary mode. To forget everything: `rm -rf ~/.config/argonauta`.
- Only one process at a time uses the main profile (the `Ctrl+N` windows share the process's). If one is already
  open, `argo <url>` asks it to open a new window and exits; with `--temp`, or if a blank window from another
  process navigates to a site, a temporary profile is used.
- If an abrupt shutdown leaves the profile locked, the orphan lock is cleaned up at startup.

## Tests

```sh
bun run prueba               # opens a window for a few seconds and tests shortcuts, permissions, popups, etc.
SOLO=zoom bun run prueba     # only the tests whose name matches
bun run prueba:todo          # all of them, in parallel (GRUPOS=3 for fewer processes)
```

It doesn't touch `~/.config`: it uses a temporary directory and its own local server. The tests run in Spanish.

The screenshots in this README come from `bun run capturas` (`capturas.js`): a sample app on `localhost:5173`, with
its data in `mocks.json`, and a temporary `HOME`. They're saved in `docs/capturas/` (English) and, with
`ARGONAUTA_IDIOMA=es bun run capturas`, in `docs/capturas/es/` (the Spanish README's).

## Packaging

```sh
bun run dist   # builds dist/argonauta-<version>.AppImage
chmod +x dist/argonauta-*.AppImage
./dist/argonauta-0.4.2.AppImage localhost:5173
```

The AppImage carries the icon (`build/icon.svg`, rendered to `build/icon.png` with `magick -background none -density
384 build/icon.svg -resize 512x512 build/icon.png`) and an `argonauta.desktop` (category `Development`). To get it in
the applications menu, integrate it with Gear Lever or AppImageLauncher. Unlike `argo`, the AppImage doesn't detach
from the terminal.

**Sandbox (Ubuntu 24.04 and others):** inside an AppImage, `chrome-sandbox` can't be setuid, so Chromium uses *user
namespaces*. Ubuntu 24.04 restricts them with AppArmor (`kernel.apparmor_restrict_unprivileged_userns=1`) and Electron
would close at startup. Nothing needs to be done: the AppImage's `AppRun` tries `unshare -Ur true` and, if it fails,
starts with `--no-sandbox`. Where namespaces work (Fedora, Arch, Debian…), the sandbox stays on. To have it on Ubuntu
too, they must be allowed system-wide (`sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0`), knowing that it
reduces the isolation of every program.

### Fedora (RPM)

```sh
bun run dist:rpm   # dist/argonauta-<version>.x86_64.rpm
bun run instalar   # builds it and installs it with dnf (asks for sudo); with the same version, it reinstalls it
```

It installs in `/opt/argonauta`, with the `.desktop` and `/usr/bin/argonauta`. To also have `argo`:
`sudo ln -s /usr/bin/argonauta /usr/local/bin/argo`. The RPM isn't published in the GitHub releases.

### Windows

```sh
bun run dist:win   # dist/argonauta-<version>-setup.exe (on Linux it needs wine)
```

Normally you leave it to GitHub: when a `v*` tag is pushed (`git tag v0.4.0 && git push origin v0.4.0`), the `version`
workflow builds the AppImage and the installer on Linux and Windows and uploads them to that tag's release. On
Windows, instead of the socket, a profile's owner listens on a *named pipe*, and `argo --escritorio` (the shortcuts
come from the installer), the `chmod 600` warning and the Wayland notes don't apply.

## License

MIT
