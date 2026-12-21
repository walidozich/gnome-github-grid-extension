# Manual Runtime Checklist

Checks for a real GNOME session with real network access. Everything else is automated (`pnpm test`); these cover what a headless shell cannot: your own GitHub account, real clicks, real suspend and midnight.

## Setup

0. Confirm the shell version with `gnome-shell --version`.
1. Copy `github-grid@walidozich` to `~/.local/share/gnome-shell/extensions/`.
2. Run `glib-compile-schemas ~/.local/share/gnome-shell/extensions/github-grid@walidozich/schemas` (again after every update that adds settings).
3. Log out and log back in on Wayland so GNOME Shell loads the new code.
4. Confirm `gnome-extensions info github-grid@walidozich` shows `State: ACTIVE`.

If it shows `OUT OF DATE`, `metadata.json` is missing your major GNOME Shell version in `shell-version`.

## First Run (no username)

1. With an empty username, the top bar shows `GH` and the popup says "Set your GitHub username to start."
2. Click **Preferences** in the popup; the preferences window opens.

## Your Account

1. Enter your GitHub username in preferences.
2. The popup loads your grid and summary; hover several cells and confirm the date and count change.
3. The top bar shows `🔥 <streak> · <today>/<goal>`; it is amber while today is under the goal.
4. Compare the total with your GitHub profile. If you work in private repos, turn on "Include private contributions on my profile" (preferences, **Private Contributions** > **Open**) and confirm the count includes them after the next refresh.

## Invalid Username

1. Set the username to `bad--name`.
2. The popup shows the validation error without sending a request.

## Goal and Rest Days

1. Raise the daily goal above today's count: the top bar turns amber immediately.
2. Mark today's weekday as a rest day: the amber goes away.

## Evening Reminder

1. Set the reminder time two minutes ahead, then clear today's mark:
   `gsettings --schemadir ~/.local/share/gnome-shell/extensions/github-grid@walidozich/schemas set org.gnome.shell.extensions.github-grid reminder-last-sent ''`
2. With today under the goal, a "Streak at risk" notification appears once within about a minute of that time, and not again that day.
3. Turn the reminder off in preferences: no notification.

## Local Commits

1. In preferences, under **Local Commits**, click **+** and choose a folder with your repos.
2. Make a commit without pushing; open the popup: "Local unpushed today" and the top bar count go up by one.
3. Push it and refresh: the local count drops and the GitHub count rises after GitHub updates (not counted twice).
4. Remove the folder with the trash button: the local line disappears.

## Offline Behavior

1. Disconnect the network and trigger **Refresh now**: the popup shows "Unable to load @<name>." (also covered by the automated test).
2. Reconnect and refresh: the popup recovers.

## Midnight and Suspend

1. Leave the session running past midnight: within a minute the top bar shows the new day (`· 0/<goal>`).
2. Suspend over the reminder time and resume after it: the reminder arrives within about a minute of resuming.

## Layout

1. Test on the normal shell scale and with a crowded top bar.
2. Confirm the popup stays readable and the grid cells stay aligned.
