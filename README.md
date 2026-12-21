# GNOME GitHub Grid Extension

GNOME Shell extension that shows a GitHub-style contribution grid for a selected account in a top bar popup.

## Features

- Shows the last 365 days of GitHub contribution activity
- Renders a GitHub-style grid directly in the GNOME top bar popup
- Uses a configurable GitHub username; a fresh install asks for it (no default account)
- Supports manual refresh and timed background refresh
- Displays summary data including total contributions, peak day, and longest streak
- Shows your current streak and daily goal in the top bar (`🔥 12 · 1/3`), in amber while today is still under the goal
- Rest days you choose never break a streak; today at 0 only breaks it after midnight
- Popup shows how close you are to your best streak and this week vs the same days last week
- Evening "Streak at risk" notification (default 20:00, once a day) when today's goal is not met yet; never on rest days
- Top bar switches to the new day at midnight without waiting for the next refresh
- Optional: today's unpushed commits in folders you choose count toward today's goal and streak (scanned with `git`, read-only)
- Includes a preferences window for username, refresh interval, daily goal, rest days, the reminder time, and local repository folders

## Architecture

```mermaid
flowchart LR
    GH[(github.com<br/>/users/NAME/contributions)] -->|HTTPS GET, libsoup 3| EXT
    subgraph Shell[GNOME Shell process]
        EXT[extension.js<br/>panel label, popup, refresh timer, 60 s clock]
        TRAY[GNOME message tray]
        EXT -->|streak-at-risk notification| TRAY
        DATA[contributionData.js<br/>parsing, streaks, goal, week stats, reminder rules]
        LOCAL[localCommits.js<br/>find repos, count unpushed commits]
        EXT --> DATA
        EXT --> LOCAL
    end
    subgraph Prefs[Preferences process]
        PREFS[prefs.js<br/>username, interval, goal, rest days, reminder, folders]
    end
    LOCAL -->|git rev-list, argument array, no shell| GIT[(local git repos<br/>chosen folders)]
    PREFS -->|writes| GS[(GSettings<br/>org.gnome.shell.extensions.github-grid)]
    GS -->|changed:: signals| EXT
    EXT -->|cached-result| GS
```

`contributionData.js` and `localCommits.js` have no GNOME Shell imports, so their rules are tested in plain `gjs`.

## Requirements

- GNOME Shell `46` through `51` (Fedora 45 ships `51`)
- `glib-compile-schemas`
- `gnome-extensions`
- `gjs`
- GPL-3.0-or-later license for EGO submission compatibility

## Install From Source

1. Copy the extension directory into the local GNOME extensions directory:

   ```bash
   mkdir -p ~/.local/share/gnome-shell/extensions/github-grid@walidozich
   cp -r github-grid@walidozich/. ~/.local/share/gnome-shell/extensions/github-grid@walidozich/
   ```

2. Compile the schema:

   ```bash
   glib-compile-schemas ~/.local/share/gnome-shell/extensions/github-grid@walidozich/schemas
   ```

3. On Wayland, log out and log back in if GNOME does not immediately discover the extension.

4. Check that GNOME sees the extension:

   ```bash
   gnome-extensions info github-grid@walidozich
   ```

5. Open preferences and set the GitHub username:

   ```bash
   gnome-extensions prefs github-grid@walidozich
   ```

6. Enable the extension:

   ```bash
   gnome-extensions enable github-grid@walidozich
   ```

## Build A Bundle

Build a distributable extension bundle with:

```bash
./scripts/package.sh
```

This writes:

```text
dist/github-grid@walidozich.shell-extension.zip
```

Install the built bundle with:

```bash
gnome-extensions install -f dist/github-grid@walidozich.shell-extension.zip
```

## EGO Submission Notes

The current upload-ready bundle target is:

```text
dist/github-grid@walidozich.shell-extension.zip
```

Submission preparation completed:

- license switched to GPL-3.0-or-later
- `metadata.json` includes a homepage URL
- the pack script explicitly includes the contribution data modules
- the bundle excludes repository-only files such as screenshots, tests, and the repo root documentation

Before uploading to `extensions.gnome.org`, verify:

1. `./scripts/package.sh`
2. `unzip -l dist/github-grid@walidozich.shell-extension.zip`
3. confirm the archive contains:
   `metadata.json`, `extension.js`, `prefs.js`, `stylesheet.css`, `contributionData.js`, and the schema files
4. upload the zip through the EGO upload form

## Development Workflow

For local iteration without reinstalling the zip each time:

```bash
cp -r github-grid@walidozich/. ~/.local/share/gnome-shell/extensions/github-grid@walidozich/
glib-compile-schemas ~/.local/share/gnome-shell/extensions/github-grid@walidozich/schemas
gnome-extensions disable github-grid@walidozich || true
gnome-extensions enable github-grid@walidozich
```

If GNOME Shell appears to hold stale module state on Wayland after code changes, log out and log back in.

## Screenshots

### Preferences

![Extension parameters](./parameters.png)

### Popup

![Extension dropdown](./dropdown.png)

## How It Works

- The extension fetches public contribution data from GitHub's contributions endpoint
- It parses GitHub's current contribution markup and extracts real counts from the tooltip elements associated with each day cell
- It renders the data as week columns in a GNOME Shell popup
- It summarizes the visible range with total contributions, peak day, and longest streak

## Settings

The extension stores these settings:

- `username` controls the GitHub account shown in the popup; empty by default, which shows a "Set your GitHub username to start." prompt
- `refresh-interval-minutes` controls background refresh timing
- `daily-goal` and `rest-days` control the streak and goal shown in the top bar
- `reminder-enabled`, `reminder-hour`, `reminder-minute` control the evening reminder; `reminder-last-sent` keeps it to once a day
- `local-repo-folders` lists folders whose unpushed commits from today count toward today; empty turns it off
- `cached-result` stores the last successful payload for faster startup
- `github-token` is a legacy key: a token saved by version 2 or earlier is wiped on enable, and nothing reads it

## Local Commits

In preferences, under **Local Commits**, add a repository or a folder that contains repositories one level down (up to 50 repos). For each repo the extension runs `git rev-list` to count commits made today, by that repo's `user.email`, that are not on any remote yet. Those count toward today's goal, streak, and reminder. The contribution grid and history are not changed.

- Pushed commits are not counted locally, so nothing is counted twice. Work pushed to a non-GitHub remote is not counted at all.
- The scan only reads: `git` runs with an argument array (never a shell), with `core.fsmonitor` turned off, no prompts, and no locks.
- It runs after every refresh and when you open the popup (at most once a minute).

## Private Contributions

The extension needs no token. To count work in private repositories, turn on **Include private contributions on my profile** at [github.com/settings/profile](https://github.com/settings/profile) (under *Contributions & activity*). GitHub then adds private contribution counts, never repository names, to the public calendar the extension reads. The preferences window links there too.

## Testing

Run the local smoke tests with:

```bash
pnpm lint
bash tests/repo-modes-smoke.sh
gjs -m tests/contributions-smoke.js
gjs -m tests/motivation-smoke.js
gjs -m tests/reminder-smoke.js
gjs -m tests/local-commits-smoke.js
glib-compile-schemas github-grid@walidozich/schemas
```

Or run everything with `pnpm test`.

Run the GNOME Shell runtime smoke test with:

```bash
tests/shell-runtime-smoke.sh
```

It boots a throwaway headless GNOME Shell (isolated `HOME` and D-Bus session, your real session is untouched), enables the extension with a cached grid, and fails unless the extension reaches `ACTIVE` with no JS errors. A test-only probe extension (`tests/ui-probe@github-grid-tests`, never shipped) then feeds the real indicator a synthetic history and checks the top bar label, the evening reminder (none before the reminder time, exactly one after, none once the goal is met), the midnight rollover, the legacy token wipe, a real local commit raising today's count, the fresh-install username prompt, and the offline error state (the test blocks the network with a dead proxy, so it never reaches GitHub). Finally it opens the preferences window and fails on any JS or markup error. Set `PROBE_SCREENSHOT=/absolute/path.png` to also save a screenshot with the popup open. It tests against whatever `gnome-shell` is installed, so it catches both a missing `shell-version` entry and Shell APIs removed in a new release.

```mermaid
flowchart LR
    A[Copy extension to temp HOME] --> B[Seed cached-result from fixture]
    B --> C[gnome-shell --headless]
    C --> D{gnome-extensions info}
    D -->|ACTIVE, no JS errors| P[UI probe checks panel label]
    P -->|matches spec| E[pass]
    P -->|mismatch| F
    D -->|OUT OF DATE / ERROR / timeout| F[fail + print stack]
```

What has been verified:

- shared parsing and summary logic through `gjs` smoke tests
- GNOME Shell extension discovery and activation
- valid username handling
- invalid username handling
- refresh path behavior
- rolling 365-day grid rendering
- chronological day ordering
- real count extraction from GitHub tooltip markup

Manual runtime checks are documented in:

```text
tests/manual-runtime-checklist.md
```

## Project Layout

```text
github-grid@walidozich/
├── contributionData.js
├── extension.js
├── metadata.json
├── prefs.js
├── schemas/
│   └── org.gnome.shell.extensions.github-grid.gschema.xml
└── stylesheet.css
```

## Notes

- The popup is intentionally placed in the top bar instead of the notification list so it remains easy to reopen
- GitHub may change the structure of the contributions markup in the future; parsing logic may need updates if that happens
- A logout/login cycle can be necessary on Wayland when GNOME Shell caches imported extension modules
