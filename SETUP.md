# Setup

How to run, test, and package the GitHub Grid extension locally.

## Prerequisites

- GNOME Shell 46 to 51 (Fedora 45 ships 51). Check with `gnome-shell --version`.
- `gjs`, `glib-compile-schemas`, `gnome-extensions` (all ship with GNOME on Fedora).
- `git` (only for the optional Local Commits feature, and for the tests).
- `zip` and `unzip` (only for packaging and its test).
- Node 24 and pnpm 10 (only for linting): `pnpm install`, then `pnpm lint`.

No environment variables, database, or external accounts are needed. The extension reads public GitHub data and stores no credentials. To count private-repo work, enable "Include private contributions on my profile" at https://github.com/settings/profile.

## Install the dev copy

```bash
mkdir -p ~/.local/share/gnome-shell/extensions/github-grid@walidozich
cp -r github-grid@walidozich/. ~/.local/share/gnome-shell/extensions/github-grid@walidozich/
glib-compile-schemas ~/.local/share/gnome-shell/extensions/github-grid@walidozich/schemas
```

This overwrites any copy installed from extensions.gnome.org.

On Wayland, GNOME Shell only picks up new or changed extension code after you **log out and log back in**.

```bash
gnome-extensions enable github-grid@walidozich
gnome-extensions prefs github-grid@walidozich   # set your GitHub username
gnome-extensions info github-grid@walidozich    # expect "State: ACTIVE"
```

## Run the tests

```bash
pnpm lint                             # ESLint
bash tests/repo-modes-smoke.sh        # every shell script is committed executable
tests/package-smoke.sh                # exact contents of the release zip (needs zip and unzip)
gjs -m tests/schema-smoke.js          # settings schema ranges and defaults
gjs -m tests/metadata-smoke.js        # metadata.json: uuid, GNOME versions, schema id
gjs -m tests/contributions-smoke.js   # parsing and summary logic
gjs -m tests/today-fetch-smoke.js     # local today when GitHub is still on yesterday (UTC)
gjs -m tests/motivation-smoke.js      # streak, goal, rest-day, week rules
gjs -m tests/reminder-smoke.js        # evening reminder rules
gjs -m tests/local-commits-smoke.js   # local commit scan, against real temp git repos
tests/shell-runtime-smoke.sh          # loads the extension in a headless GNOME Shell
tests/screenshots-smoke.sh            # the screenshot tool still produces both images
```

Or all of them: `pnpm test`.

The runtime test needs no logout and does not touch your session or settings. Add `PROBE_SCREENSHOT=/absolute/path.png` to save a screenshot of the popup (and `-reminder.png` next to it with the notification banner).

After installing a new version that adds settings, re-run `glib-compile-schemas` on the installed `schemas` folder (step above), or the extension fails to read the new keys.

## Regenerate the README screenshots

```bash
scripts/screenshots.sh        # rewrites dropdown.png and parameters.png in the repo root
scripts/screenshots.sh /tmp/x # or writes them somewhere else
```

Runs the real extension in a headless GNOME Shell with synthetic data for `demo-user` and the network blocked. Your session and settings are not touched.

## Package for extensions.gnome.org

```bash
scripts/package.sh            # writes dist/github-grid@walidozich.shell-extension.zip
```

## Troubleshooting

- `permission denied` running `tests/shell-runtime-smoke.sh` or `scripts/package.sh` in a clone: the script was committed without its executable bit. This happens when the repo lives on a drive where git ignores file modes (`git config core.fileMode` prints `false`, common on NTFS/FUSE mounts). Fix it in git, not just on disk: `git update-index --chmod=+x <script>`. `tests/repo-modes-smoke.sh` catches this.

- `State: OUT OF DATE`: your GNOME major version is missing from `shell-version` in `metadata.json`.
- `State: ERROR`, or something stops updating: read the error and its stack trace with `journalctl --user -b | grep -A8 github-grid`.
