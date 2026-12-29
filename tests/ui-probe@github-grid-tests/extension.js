// Test-only extension loaded by tests/shell-runtime-smoke.sh. It feeds the
// GitHub Grid indicator a synthetic history ending today, prints what the real
// panel label shows, and optionally screenshots the open popup.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

Gio._promisify(Shell.Screenshot.prototype, 'screenshot', 'screenshot_finish');

// `streakDays` days before today with contributions, then today with `todayCount`.
function syntheticResult(streakDays, todayCount) {
    const now = GLib.DateTime.new_now_local();
    const days = [];
    for (let offset = streakDays; offset >= 0; offset--) {
        days.push({
            date: now.add_days(-offset).format('%Y-%m-%d'),
            count: offset === 0 ? todayCount : (offset % 4) + 1,
        });
    }
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const maxCount = Math.max(...days.map(day => day.count));
    return {
        days, total, maxCount, longestStreak: streakDays,
        range: {from: days[0].date, to: days[days.length - 1].date},
    };
}

function reminderNotifications() {
    return Main.messageTray.getSources()
        .filter(source => source.title === 'GitHub Grid')
        .flatMap(source => source.notifications);
}

async function screenshot(path) {
    const file = Gio.File.new_for_path(path);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot(false, stream);
    stream.close(null);
}

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => resolve()));

function report(step, indicator) {
    const label = indicator._panelLabel;
    console.log(`PROBE ${step} label=${JSON.stringify(label.text)} ` +
        `pending=${label.has_style_class_name('github-grid-panel-pending')} ` +
        `best=${JSON.stringify(indicator._bestLabel.visible ? indicator._bestLabel.text : '')}`);
}

export default class UiProbe extends Extension {
    enable() {
        this._sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
            this._sourceId = null;
            this._run().catch(error => console.log(`PROBE error ${error.message}`));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _run() {
        const indicator = Main.panel.statusArea['github-grid'];
        if (!indicator) {
            console.log('PROBE error indicator-missing');
            return;
        }

        // Fresh install (spec.md R7): empty username, cached data for another account.
        const stateOf = () => `label=${JSON.stringify(indicator._panelLabel.text)} ` +
            `state=${JSON.stringify(indicator._stateLabel.text)}`;
        console.log(`PROBE fresh ${stateOf()}`);

        // A real name with the network blocked: the error state, not stale data.
        indicator._settings.set_string('username', 'octocat');
        for (let i = 0; i < 50 && !indicator._stateLabel.text.startsWith('Unable'); i++)
            await wait(200);
        console.log(`PROBE offline state=${JSON.stringify(indicator._stateLabel.text)}`);

        console.log(`PROBE legacy-token-cleared=${indicator._settings.get_string('github-token') === ''}`);

        indicator.showLoadedState('octocat', syntheticResult(34, 2));
        report('met', indicator);

        // Popup hint text must be shown whole, never cut off with an ellipsis.
        const hintCut = async () => {
            await wait(300);
            return indicator._hintLabel.clutter_text.get_layout().is_ellipsized();
        };
        indicator.menu.open(false);
        console.log(`PROBE range-hint cut=${await hintCut()} text=${JSON.stringify(indicator._hintLabel.text)}`);
        indicator.showErrorState('Unable to load @octocat.',
            'Error resolving \u201capi.github.com\u201d: Temporary failure in name resolution while loading the contributions page');
        console.log(`PROBE long-error-hint cut=${await hintCut()}`);
        indicator.menu.close(false);
        await wait(300);

        indicator.showLoadedState('octocat', syntheticResult(34, 0));
        report('pending', indicator);

        const path = GLib.getenv('PROBE_SCREENSHOT');
        if (path) {
            indicator.menu.open(false);
            await wait(500);
            await screenshot(path);
            indicator.menu.close(false);
        }

        // Reminder (spec.md R4), default time 20:00, panel data still "pending".
        const now = GLib.DateTime.new_now_local();
        const at = (hour, minute) => GLib.DateTime.new_local(
            now.get_year(), now.get_month(), now.get_day_of_month(), hour, minute, 0);
        for (const [hour, minute] of [[19, 59], [20, 0], [20, 1]]) {
            await indicator.onClockTick(at(hour, minute));
            const sent = reminderNotifications();
            const last = sent[sent.length - 1];
            console.log(`PROBE reminder ${hour}:${String(minute).padStart(2, '0')} count=${sent.length}` +
                (last ? ` title=${JSON.stringify(last.title)} body=${JSON.stringify(last.body)}` : ''));
        }
        // Goal met: a due reminder is consumed but nothing is sent.
        indicator._settings.set_string('reminder-last-sent', '');
        indicator.showLoadedState('octocat', syntheticResult(34, 2));
        await indicator.onClockTick(at(20, 2));
        console.log(`PROBE reminder-met count=${reminderNotifications().length} ` +
            `last-sent-today=${indicator._settings.get_string('reminder-last-sent') === now.format('%Y-%m-%d')}`);

        // Midnight rollover: panel rendered "yesterday" is redrawn on the next tick.
        indicator.showLoadedState('octocat', syntheticResult(34, 0));
        indicator._renderedDay = now.add_days(-1).format('%Y-%m-%d');
        indicator._panelLabel.text = 'STALE';
        await indicator.onClockTick(at(0, 1));
        report('rollover', indicator);

        if (path) {
            await wait(800);
            await screenshot(path.replace(/\.png$/, '-reminder.png'));
        }

        // Local unpushed commits (spec.md R6): one commit today in a temp repo.
        indicator.showLoadedState('octocat', syntheticResult(34, 0));
        // The second folder does not exist; its markup-like name is for the preferences check.
        indicator._settings.set_strv('local-repo-folders', [GLib.getenv('PROBE_LOCAL_REPO'), '/tmp/<b>bold & co</b>']);
        await indicator.refreshLocalCommits();
        report('local', indicator);
        console.log(`PROBE local-line=${JSON.stringify(indicator._localLabel.visible ? indicator._localLabel.text : '')}`);
        if (path) {
            indicator.menu.open(false);
            await wait(500);
            await screenshot(path.replace(/\.png$/, '-local.png'));
            indicator.menu.close(false);
        }

        // Error boundary: a failing clock tick is logged with its stack trace.
        indicator.onClockTick = async () => {
            throw new Error('probe clock failure');
        };
        indicator._onClockTimer();
        await wait(200);
        delete indicator.onClockTick;

        // Clearing the username drops the loaded account (spec.md R7).
        indicator.showLoadedState('octocat', syntheticResult(34, 0));
        indicator._settings.set_string('username', '');
        await wait(200);
        console.log(`PROBE cleared ${stateOf()} loaded=${indicator._lastLoaded !== null}`);

        // Teardown: destroy() disconnects the menu handler (EGO-L-003). Uses a second
        // indicator, because disabling the extension would also restart this probe.
        const extra = new indicator.constructor(indicator._settings, indicator._session, () => {});
        const extraMenu = extra.menu;
        let scans = 0;
        extra.refreshLocalCommits = async () => {
            scans += 1;
        };
        extra._lastLocalScanUs = -Infinity;
        extraMenu.emit('open-state-changed', true);
        const before = scans;
        extra.destroy();
        extraMenu.emit('open-state-changed', true);
        console.log(`PROBE menu-signal before-destroy=${before} after-destroy=${scans - before}`);

        console.log('PROBE done');
    }

    disable() {
        if (this._sourceId)
            GLib.Source.remove(this._sourceId);
        this._sourceId = null;
    }
}
