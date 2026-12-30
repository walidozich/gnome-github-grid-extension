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
- `git`, only for the optional Local Commits feature
- For development only: Node 24 and pnpm 10 (linting); see `SETUP.md`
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
- the pack script explicitly includes the extension modules (`contributionData.js`, `localCommits.js`)
- the bundle excludes repository-only files such as screenshots, tests, the test probe extension, dev tooling, and the repo root documentation

Before uploading to `extensions.gnome.org`, verify:

1. `./scripts/package.sh`
2. `unzip -l dist/github-grid@walidozich.shell-extension.zip`
3. confirm the archive contains exactly:
   `metadata.json`, `extension.js`, `prefs.js`, `stylesheet.css`, `contributionData.js`, `localCommits.js`, and `schemas/org.gnome.shell.extensions.github-grid.gschema.xml` (no `gschemas.compiled`)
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

Taken from the real extension in a headless GNOME Shell 51, with a synthetic year of data for a placeholder account `demo-user`. Regenerate both with `scripts/screenshots.sh` (no network, does not touch your session).

### Popup

Top bar: current streak and today's progress toward a goal of 3, in amber because the goal is not met yet. Today's count includes one local commit that is not pushed yet.

![Extension popup](./dropdown.png)

### Preferences

![Extension preferences](./parameters.png)

## How It Works

- The extension fetches public contribution data from GitHub's contributions endpoint
- GitHub's calendar ends at the current UTC day; when your local date is already a day ahead, a second request loads today's count
- It parses GitHub's current contribution markup and extracts real counts from the tooltip elements associated with each day cell
- It renders the data as week columns in a GNOME Shell popup
- It summarizes the visible range with total contributions, peak day, and longest streak
- It works out today's count (GitHub plus optional local unpushed commits), the current streak with rest days, and whether today's goal is met; the top bar label shows the result
- A one-minute clock switches to the new day at midnight and sends the evening reminder once a day when the goal is not met

## Settings

The extension stores these settings:

- `username` controls the GitHub account shown in the popup; empty by default, which shows a "Set your GitHub username to start." prompt
- `refresh-interval-minutes` controls background refresh timing
- `daily-goal` and `rest-days` control the streak and goal shown in the top bar
- `reminder-enabled`, `reminder-hour`, `reminder-minute` control the evening reminder; `reminder-last-sent` keeps it to once a day
- `local-repo-folders` lists folders whose unpushed commits from today count toward today; empty turns it off
- `cached-result` stores the last successful payload for faster startup
- `github-token` is a legacy key: a token saved by version 3 or earlier is wiped on enable, and nothing reads it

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
tests/package-smoke.sh
gjs -m tests/schema-smoke.js
gjs -m tests/metadata-smoke.js
gjs -m tests/contributions-smoke.js
gjs -m tests/today-fetch-smoke.js
gjs -m tests/motivation-smoke.js
gjs -m tests/reminder-smoke.js
gjs -m tests/local-commits-smoke.js
glib-compile-schemas github-grid@walidozich/schemas
```

Or run everything with `pnpm test`.

Run the GNOME Shell runtime smoke test with:

```bash
tests/shell-runtime-smoke.sh
tests/screenshots-smoke.sh
```

It boots a throwaway headless GNOME Shell (isolated `HOME` and D-Bus session, your real session is untouched), enables the extension with a cached grid, and fails unless the extension reaches `ACTIVE` with no JS errors. A test-only probe extension (`tests/ui-probe@github-grid-tests`, never shipped) then feeds the real indicator a synthetic history and checks the top bar label, the evening reminder (none before the reminder time, exactly one after, none once the goal is met), the midnight rollover, the legacy token wipe, a real local commit raising today's count, the fresh-install username prompt, and the offline error state (the test blocks the network with a dead proxy, so it never reaches GitHub). Finally it opens the preferences window and fails on any JS or markup error. Set `PROBE_SCREENSHOT=/absolute/path.png` to also save a screenshot with the popup open. It tests against whatever `gnome-shell` is installed, so it catches both a missing `shell-version` entry and Shell APIs removed in a new release.

```mermaid
flowchart LR
    A[Copy extension to temp HOME] --> B[Seed cached-result from fixture]
    B --> X[Block network with a dead proxy]
    X --> C[gnome-shell --headless]
    C --> D{gnome-extensions info}
    D -->|ACTIVE, no JS errors| P[UI probe: label, reminder, rollover,<br/>username prompt, offline, local commits]
    P -->|matches spec| Q[Open preferences window]
    Q -->|no JS or markup errors| E[pass]
    Q -->|errors| F
    P -->|mismatch| F
    D -->|OUT OF DATE / ERROR / timeout| F[fail + print stack]
```

What the automated tests cover:

| Suite | Covers |
|---|---|
| `tests/repo-modes-smoke.sh` | every shell script is committed executable |
| `tests/package-smoke.sh` | the release zip contains exactly the shipped files, no compiled schema |
| `tests/metadata-smoke.js` | `metadata.json`: uuid, no hand-written version label, supported GNOME versions, schema id |
| `tests/schema-smoke.js` | the compiled settings schema: numeric ranges reject out-of-range values, defaults |
| `tests/contributions-smoke.js` | parsing GitHub's markup, summaries, week columns, cache |
| `tests/today-fetch-smoke.js` | the extra request for the local today when GitHub's calendar (UTC) does not have it yet |
| `tests/motivation-smoke.js` | current/longest streak, rest days, today status, goal, personal best, week vs week, local commits added to today |
| `tests/reminder-smoke.js` | when the evening reminder is due, its text |
| `tests/local-commits-smoke.js` | the git scan against real temporary repos, including hostile repo config and shell characters in folder names |
| `tests/shell-runtime-smoke.sh` | the real extension in headless GNOME Shell: loads `ACTIVE`, top bar label, reminder, midnight rollover, username prompt, offline error, token wipe, local commits, preferences window, errors logged with a stack trace, popup hints never cut off, menu signal disconnected on teardown |
| `tests/screenshots-smoke.sh` | `scripts/screenshots.sh` produces both README images at the expected sizes |

Manual runtime checks (real session, real network) are documented in:

```text
tests/manual-runtime-checklist.md
```

## Project Layout

```text
github-grid@walidozich/          # shipped to extensions.gnome.org
├── contributionData.js          # parsing, streaks, goal, reminder rules (no Shell imports)
├── extension.js                 # top bar indicator, popup, timers, notifications
├── localCommits.js              # local unpushed commit scan (git, no Shell imports)
├── metadata.json
├── prefs.js                     # preferences window
├── schemas/
│   └── org.gnome.shell.extensions.github-grid.gschema.xml
└── stylesheet.css
scripts/package.sh               # builds the EGO zip
scripts/screenshots.sh           # regenerates dropdown.png and parameters.png (headless shell)
tests/                           # gjs suites, headless runtime test, test-only probe extension
```

## Notes

- The popup is intentionally placed in the top bar instead of the notification list so it remains easy to reopen
- GitHub may change the structure of the contributions markup in the future; parsing logic may need updates if that happens
- A logout/login cycle can be necessary on Wayland when GNOME Shell caches imported extension modules
