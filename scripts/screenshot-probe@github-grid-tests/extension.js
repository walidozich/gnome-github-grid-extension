// Repository-only helper loaded by scripts/screenshots.sh in a headless shell.
// Feeds the real indicator a synthetic year for the placeholder account
// `demo-user`, then captures the open popup and the preferences window.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

Gio._promisify(Shell.Screenshot.prototype, 'screenshot_area', 'screenshot_area_finish');

const UUID = 'github-grid@walidozich';
const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

async function captureArea(path, x, y, width, height) {
    const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot_area(Math.round(x), Math.round(y),
        Math.round(width), Math.round(height), stream);
    stream.close(null);
}

// Deterministic year: mostly active with gaps, a 12-day current streak ending
// yesterday, and one contribution so far today.
function syntheticYear() {
    const now = GLib.DateTime.new_now_local();
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const days = [];
    for (let offset = 370; offset >= 0; offset--) {
        let count = rand() < 0.3 ? 0 : 1 + Math.floor(rand() * rand() * 12);
        if (offset >= 200 && offset < 214)
            count = Math.max(count, 2);
        if (offset === 214 || offset === 199 || offset === 13)
            count = 0;
        if (offset >= 1 && offset <= 12)
            count = Math.max(count, 1);
        if (offset === 0)
            count = 1;
        days.push({date: now.add_days(-offset).format('%Y-%m-%d'), count});
    }
    return {
        days,
        total: days.reduce((sum, day) => sum + day.count, 0),
        maxCount: Math.max(...days.map(day => day.count)),
        longestStreak: 14,
        range: {from: days[0].date, to: days[days.length - 1].date},
    };
}

export default class ScreenshotProbe extends Extension {
    enable() {
        // Re-enabled when GitHub Grid is toggled by the shell; run once only.
        if (globalThis.__githubGridScreenshotsRan)
            return;
        globalThis.__githubGridScreenshotsRan = true;
        this._run().catch(error => console.log(`SHOTS error ${error.message}\n${error.stack}`));
    }

    async _run() {
        const outDir = GLib.getenv('SHOTS_DIR');
        await wait(3000);
        // The session starts in the Overview, which shows windows as scaled thumbnails.
        Main.overview.hide();
        await wait(1000);
        const indicator = Main.panel.statusArea['github-grid'];
        const settings = indicator._settings;
        settings.set_value('rest-days', new GLib.Variant('ai', [0, 6]));
        settings.set_int('daily-goal', 3);
        settings.set_strv('local-repo-folders', [GLib.getenv('SHOTS_REPO')]);
        await indicator.refreshLocalCommits();
        indicator.showLoadedState('demo-user', syntheticYear());

        indicator.menu.open(false);
        await wait(800);
        const [x, y] = indicator.menu.actor.get_transformed_position();
        const [width, height] = indicator.menu.actor.get_transformed_size();
        const margin = 10;
        // Include the top bar so the panel label is in the image.
        await captureArea(`${outDir}/dropdown.png`, x - margin, 0, width + margin, y + height + margin);
        console.log(`SHOTS popup label=${JSON.stringify(indicator._panelLabel.text)} ` +
            `hint-cut=${indicator._hintLabel.clutter_text.get_layout().is_ellipsized()}`);
        indicator.menu.close(false);
        await wait(500);

        // Show an example path, not the temporary repository.
        settings.set_strv('local-repo-folders', ['/home/you/code']);
        Main.extensionManager.openExtensionPrefs(UUID, '', {});
        let window = null;
        for (let i = 0; i < 40 && !window; i++) {
            await wait(250);
            window = global.get_window_actors().map(actor => actor.meta_window)
                .find(w => w.get_title()?.includes('GitHub Grid')) ?? null;
        }
        if (!window)
            throw new Error('preferences window did not open');
        Main.overview.hide();
        await wait(1500);
        // The window manager may place it after the first request; repeat.
        for (let i = 0; i < 3; i++) {
            window.move_resize_frame(true, 320, 40, 640, 1400);
            await wait(800);
        }
        const frame = window.get_frame_rect();
        await captureArea(`${outDir}/parameters.png`, frame.x, frame.y, frame.width, frame.height);
        console.log(`SHOTS prefs size=${frame.width}x${frame.height}`);
        console.log('SHOTS done');
    }

    disable() {}
}
