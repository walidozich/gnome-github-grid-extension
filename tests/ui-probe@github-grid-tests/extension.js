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

        indicator.showLoadedState('octocat', syntheticResult(34, 2));
        report('met', indicator);

        indicator.showLoadedState('octocat', syntheticResult(34, 0));
        report('pending', indicator);

        const path = GLib.getenv('PROBE_SCREENSHOT');
        if (path) {
            indicator.menu.open(false);
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => resolve()));
            const file = Gio.File.new_for_path(path);
            const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
            await new Shell.Screenshot().screenshot(false, stream);
            stream.close(null);
            indicator.menu.close(false);
        }
        console.log('PROBE done');
    }

    disable() {
        if (this._sourceId)
            GLib.Source.remove(this._sourceId);
        this._sourceId = null;
    }
}
