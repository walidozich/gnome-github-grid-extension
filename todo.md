# TODO

Original version 1 checklist, kept as history. Features added since (streak and goal, evening reminder, local commits, username prompt) are described in `README.md`; remaining real-session checks are in `tests/manual-runtime-checklist.md`.

## Project Setup

- [x] Decide the target GNOME Shell version.
- [x] Confirm the extension UUID.
- [x] Choose the GitHub username source:
  extension setting or hardcoded value.
- [x] Decide whether to support a GitHub token.
- [x] Create the base extension folder structure.

## Extension Scaffold

- [x] Create `metadata.json`.
- [x] Create `extension.js`.
- [x] Create `stylesheet.css`.
- [x] Create the `schemas` folder.
- [x] Create the settings schema XML file.
- [x] Add a basic README usage section.

## UI Placement

- [x] Decide where the grid should appear:
  top bar popup or calendar menu section.
- [x] Add a top bar indicator.
- [x] Add a popup container for the grid.
- [x] Add a loading state.
- [x] Add an empty state.
- [x] Add an error state.

## GitHub Data

- [x] Choose the data source:
  GraphQL API or public profile parsing.
- [x] Define the fetch function.
- [x] Add username validation.
- [x] Add network error handling.
- [x] Add refresh logic.
- [x] Add manual refresh support.

## Grid Rendering

- [x] Define the grid data format.
- [x] Map contribution counts to color levels.
- [x] Render week columns.
- [x] Render day cells.
- [x] Add hover text or labels if practical.
- [x] Match the GitHub-style visual spacing.

## Settings

- [x] Add a username setting.
- [x] Add a refresh interval setting.
- [x] Add an optional token setting. (Removed after the June 2026 build: no token is stored; see README "Private Contributions".)
- [x] Create a preferences UI.
- [x] Load settings inside the extension.

## Lifecycle

- [x] Load cached data on enable.
- [x] Start data fetch on enable.
- [x] Clean up timers on disable.
- [x] Destroy UI objects on disable.
- [x] Handle repeated enable and disable cycles safely.

## Testing

- [x] Add automated smoke tests for shared contribution logic.
- [x] Document manual GNOME runtime test cases.
- [x] Verify local shell-version compatibility metadata.
- [x] Test the extension with a valid username.
- [x] Test the extension with an invalid username.
- [x] Test offline behavior. (Automated: `tests/shell-runtime-smoke.sh` blocks the network and checks the error state.)
- [ ] Test API failure behavior. (Connection failures are automated; an HTTP error status from GitHub is still a manual check.)
- [x] Test the refresh path.
- [ ] Test UI layout on different panel sizes.

## Packaging

- [x] Add installation instructions.
- [x] Add local development instructions.
- [x] Add screenshots later. (`dropdown.png`, `parameters.png`, regenerated from GNOME Shell 51.)
- [x] Verify the final extension directory structure.
- [x] Prepare the first usable release.
