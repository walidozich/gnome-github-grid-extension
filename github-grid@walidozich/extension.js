import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Soup from 'gi://Soup';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {
    buildContributionsUrl,
    buildWeekColumns,
    completeToday,
    computeStreaks,
    formatContributionLabel,
    formatPanelLabel,
    formatReminder,
    formatWeekComparison,
    getContributionRange,
    getPersonalBestLine,
    getTodayCount,
    getTodayStatus,
    getWeekComparison,
    isReminderDue,
    isRestDay,
    withLocalToday,
    isValidUsername,
    normalizeUsername,
    parseCachedResult,
    parseContributionHtml,
    parseContributionSvg,
    serializeCachedResult,
    summarizeContributions,
} from './contributionData.js';
import {countLocalCommits} from './localCommits.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const DECODER = new TextDecoder();

// St.BoxLayout gained `orientation` in GNOME 48 and dropped `vertical` in 51.
const VERTICAL_BOX = GObject.Object.find_property.call(St.BoxLayout, 'orientation')
    ? {orientation: Clutter.Orientation.VERTICAL}
    : {vertical: true};

async function fetchDays(session, url) {
    Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

    const message = Soup.Message.new('GET', url);
    message.request_headers.append('User-Agent', 'github-grid-gnome-extension');

    const bytes = await session.send_and_read_async(
        message,
        GLib.PRIORITY_DEFAULT,
        null
    );

    const statusCode = message.get_status();
    if (statusCode !== Soup.Status.OK)
        throw new Error(`GitHub returned HTTP ${statusCode}`);

    const svg = DECODER.decode(bytes.get_data());
    const days = parseContributionSvg(svg);
    return days.length > 0 ? days : parseContributionHtml(svg);
}

async function fetchContributions(session, username, today) {
    const days = await completeToday(
        await fetchDays(session, buildContributionsUrl(username)),
        today,
        date => fetchDays(session, buildContributionsUrl(username, date))
    );

    const {total, maxCount, longestStreak} = summarizeContributions(days);
    const range = getContributionRange(days);

    return {days, total, maxCount, longestStreak, range};
}

const GithubGridIndicator = GObject.registerClass(
class GithubGridIndicator extends PanelMenu.Button {
    _init(settings, session, openPreferences) {
        super._init(0.0, 'GitHub Grid');
        this._settings = settings;
        this._session = session;
        this._refreshSourceId = null;
        this._isRefreshing = false;
        this._requestSerial = 0;
        this._lastLoaded = null;
        this._renderedDay = null;
        this._clockSourceId = null;
        this._notificationSource = null;
        this._local = {date: null, count: 0, repos: 0, error: null};
        this._localCancellable = null;
        this._lastLocalScanUs = 0;

        this._panelLabel = new St.Label({
            text: 'GH',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'github-grid-panel-label',
        });

        this.add_child(this._panelLabel);

        const popupItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });

        this._content = new St.BoxLayout({
            ...VERTICAL_BOX,
            style_class: 'github-grid-popup',
        });

        this._title = new St.Label({
            text: 'GitHub Contributions',
            style_class: 'github-grid-title',
            x_align: Clutter.ActorAlign.START,
        });

        this._stateLabel = new St.Label({
            text: '',
            style_class: 'github-grid-state',
            x_align: Clutter.ActorAlign.START,
        });

        this._hintLabel = new St.Label({
            text: '',
            style_class: 'github-grid-hint',
            x_align: Clutter.ActorAlign.START,
        });
        // Hints (date range, cache notice, error details) wrap instead of being cut off.
        this._hintLabel.clutter_text.set({
            line_wrap: true,
            line_wrap_mode: Pango.WrapMode.WORD_CHAR,
            ellipsize: Pango.EllipsizeMode.NONE,
        });

        this._summaryLabel = new St.Label({
            text: '',
            style_class: 'github-grid-summary',
            x_align: Clutter.ActorAlign.START,
        });

        this._bestLabel = new St.Label({
            text: '',
            style_class: 'github-grid-motivation',
            x_align: Clutter.ActorAlign.START,
            visible: false,
        });

        this._weekLabel = new St.Label({
            text: '',
            style_class: 'github-grid-motivation',
            x_align: Clutter.ActorAlign.START,
            visible: false,
        });

        this._localLabel = new St.Label({
            text: '',
            style_class: 'github-grid-motivation',
            x_align: Clutter.ActorAlign.START,
            visible: false,
        });

        this._gridFrame = new St.BoxLayout({
            style_class: 'github-grid-frame',
            x_expand: true,
        });

        this._grid = new St.BoxLayout({
            style_class: 'github-grid',
            x_expand: true,
        });

        this._gridFrame.add_child(this._grid);

        this._content.add_child(this._title);
        this._content.add_child(this._stateLabel);
        this._content.add_child(this._hintLabel);
        this._content.add_child(this._summaryLabel);
        this._content.add_child(this._bestLabel);
        this._content.add_child(this._weekLabel);
        this._content.add_child(this._localLabel);
        this._content.add_child(this._gridFrame);
        popupItem.add_child(this._content);
        this.menu.addMenuItem(popupItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._refreshItem = new PopupMenu.PopupMenuItem('Refresh now');
        this._refreshItem.connect('activate', () => {
            void this.refreshAll();
        });
        this.menu.addMenuItem(this._refreshItem);

        const prefsItem = new PopupMenu.PopupMenuItem('Preferences');
        prefsItem.connect('activate', () => openPreferences());
        this.menu.addMenuItem(prefsItem);

        // Re-count local commits when the popup opens, at most once a minute.
        this._menuSignalId = this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen && GLib.get_monotonic_time() - this._lastLocalScanUs > 60 * GLib.USEC_PER_SEC)
                void this.refreshLocalCommits();
        });

        this._settings.connectObject(
            'changed::username', () => void this.refresh(),
            'changed::refresh-interval-minutes', () => this.startAutoRefresh(),
            'changed::daily-goal', () => this._rerenderLastLoaded(),
            'changed::rest-days', () => this._rerenderLastLoaded(),
            'changed::local-repo-folders', () => void this.refreshLocalCommits(),
            this
        );

        this.showLoadingState();
    }

    async refresh() {
        if (this._isRefreshing)
            return;

        const username = this._getUsername();
        if (!username) {
            this.showSetupState();
            return;
        }

        if (!isValidUsername(username)) {
            this.showErrorState(
                `Invalid GitHub username: ${username}`,
                'Use only letters, numbers, and single hyphens between characters.'
            );
            return;
        }

        this._isRefreshing = true;
        const requestSerial = ++this._requestSerial;
        this._refreshItem.setSensitive(false);
        this.showLoadingState(username);

        try {
            const today = GLib.DateTime.new_now_local().format('%Y-%m-%d');
            const result = await fetchContributions(this._session, username, today);
            if (requestSerial !== this._requestSerial)
                return;

            if (result.days.length === 0) {
                this.showEmptyState(username);
                return;
            }

            this._settings.set_string(
                'cached-result',
                serializeCachedResult(username, result)
            );
            this.showLoadedState(username, result);
        } catch (error) {
            if (requestSerial !== this._requestSerial)
                return;

            this.showErrorState(
                `Unable to load @${username}.`,
                error.message
            );
        } finally {
            if (requestSerial === this._requestSerial) {
                this._refreshItem.setSensitive(true);
                this._isRefreshing = false;
            }
        }
    }

    async refreshAll() {
        await Promise.all([this.refresh(), this.refreshLocalCommits()]);
    }

    async refreshLocalCommits() {
        const folders = this._settings.get_strv('local-repo-folders');
        const today = GLib.DateTime.new_now_local().format('%Y-%m-%d');

        this._localCancellable?.cancel();
        if (folders.length === 0) {
            this._localCancellable = null;
            this._local = {date: today, count: 0, repos: 0, error: null};
            this._rerenderLastLoaded();
            return;
        }

        const cancellable = new Gio.Cancellable();
        this._localCancellable = cancellable;
        let local;
        try {
            const {count, repos} = await countLocalCommits(folders, today, cancellable);
            local = {date: today, count, repos, error: null};
        } catch (error) {
            // Superseded by a newer scan, or the indicator was destroyed.
            if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return;
            local = {date: today, count: 0, repos: 0, error: error.message};
        }

        // A newer scan started (or the indicator was destroyed) while this one ran.
        if (this._localCancellable !== cancellable)
            return;
        this._local = local;
        this._localCancellable = null;
        this._lastLocalScanUs = GLib.get_monotonic_time();
        this._rerenderLastLoaded();
    }

    startAutoRefresh() {
        this.stopAutoRefresh();

        const minutes = this._getRefreshIntervalMinutes();
        this._refreshSourceId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            minutes * 60,
            () => {
                void this.refreshAll();
                return GLib.SOURCE_CONTINUE;
            }
        );

        GLib.Source.set_name_by_id(this._refreshSourceId, '[github-grid] auto-refresh');
    }

    // Ticks every minute rather than once at the target time: GLib timeouts
    // pause during suspend, so one long timer would fire late after resume.
    startClock() {
        this.stopClock();
        this._clockSourceId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
            this._onClockTimer();
            return GLib.SOURCE_CONTINUE;
        });
        GLib.Source.set_name_by_id(this._clockSourceId, '[github-grid] clock');
    }

    // Error boundary for the clock: log the Error itself so the stack is kept.
    _onClockTimer() {
        this.onClockTick(GLib.DateTime.new_now_local())
            .catch(error => console.error('[github-grid] clock tick failed:', error));
    }

    stopClock() {
        if (this._clockSourceId !== null) {
            GLib.Source.remove(this._clockSourceId);
            this._clockSourceId = null;
        }
    }

    async onClockTick(now) {
        const today = now.format('%Y-%m-%d');

        if (this._lastLoaded && today !== this._renderedDay) {
            this._rerenderLastLoaded();
            void this.refreshAll();
        }

        const due = isReminderDue({
            enabled: this._settings.get_boolean('reminder-enabled'),
            today,
            lastSent: this._settings.get_string('reminder-last-sent'),
            nowMinutes: now.get_hour() * 60 + now.get_minute(),
            reminderMinutes: this._settings.get_int('reminder-hour') * 60 +
                this._settings.get_int('reminder-minute'),
        });
        if (!due || !this._lastLoaded)
            return;

        // Mark first so a slow refresh cannot lead to a second reminder.
        this._settings.set_string('reminder-last-sent', today);
        await this.refreshAll();

        // The indicator may have been destroyed while the refresh ran.
        if (!this._lastLoaded)
            return;

        const info = this._computeToday(this._lastLoaded.result, today);
        if (info.status === 'pending')
            this._notify(formatReminder(info.streaks.current, info.todayCount, info.goal));
    }

    _notify({title, body}) {
        if (!this._notificationSource) {
            this._notificationSource = new MessageTray.Source({
                title: 'GitHub Grid',
                iconName: 'alarm-symbolic',
            });
            this._notificationSource.connect('destroy', () => {
                this._notificationSource = null;
            });
            Main.messageTray.add(this._notificationSource);
        }

        this._notificationSource.addNotification(new MessageTray.Notification({
            source: this._notificationSource,
            title,
            body,
        }));
    }

    stopAutoRefresh() {
        if (this._refreshSourceId !== null) {
            GLib.Source.remove(this._refreshSourceId);
            this._refreshSourceId = null;
        }
    }

    showLoadingState(username = '') {
        this._clearGrid();
        const target = username ? ` for @${username}` : '';
        this._setState(
            `Loading contribution grid${target}...`,
            'Fetching public contribution data from GitHub.'
        );
    }

    // No username yet: drop any loaded account so the panel, the reminder and
    // local-commit rerenders cannot keep showing someone else's streak.
    showSetupState() {
        this._lastLoaded = null;
        this._renderedDay = null;
        this._clearGrid();
        this._panelLabel.text = 'GH';
        this._panelLabel.remove_style_class_name('github-grid-panel-pending');
        this._setState(
            'Set your GitHub username to start.',
            'Use Preferences below to enter it.'
        );
    }

    showEmptyState(username = '') {
        this._clearGrid();
        const target = username ? ` for @${username}` : '';
        this._setState(
            `No contribution data available${target}.`,
            'GitHub returned no contribution cells for the selected period.'
        );
    }

    showLoadedState(username, result) {
        this._lastLoaded = {username, result};
        this._renderGrid(result);
        this._setState(
            `Loaded ${result.days.length} daily cells for @${username}.`,
            `Public contributions from ${result.range.from} to ${result.range.to}.`
        );

        const today = GLib.DateTime.new_now_local().format('%Y-%m-%d');
        const {goal, streaks, todayCount, status} = this._computeToday(result, today);
        this._renderedDay = today;

        this._panelLabel.text = formatPanelLabel(streaks.current, todayCount, goal);
        if (status === 'pending')
            this._panelLabel.add_style_class_name('github-grid-panel-pending');
        else
            this._panelLabel.remove_style_class_name('github-grid-panel-pending');

        this._summaryLabel.text = `Total: ${result.total} | Peak day: ${result.maxCount} | Longest streak: ${streaks.longest}`;
        this._setMotivationLine(this._bestLabel, getPersonalBestLine(streaks.current, streaks.longest));
        this._setMotivationLine(this._weekLabel, formatWeekComparison(getWeekComparison(result.days, today)));
        this._setMotivationLine(this._localLabel, this._formatLocalLine(today));
    }

    _formatLocalLine(today) {
        if (this._settings.get_strv('local-repo-folders').length === 0 || this._local.date !== today)
            return '';
        if (this._local.error)
            return `Local commits unavailable: ${this._local.error}`;
        const repos = `${this._local.repos} ${this._local.repos === 1 ? 'repo' : 'repos'}`;
        return `Local unpushed today: ${this._local.count} (${repos} scanned)`;
    }

    _computeToday(result, today) {
        const goal = this._settings.get_int('daily-goal');
        const restDays = this._settings.get_value('rest-days').deepUnpack();
        const localCount = this._local.date === today ? this._local.count : 0;
        const days = withLocalToday(result.days, today, localCount);
        const streaks = computeStreaks(days, today, restDays);
        const todayCount = getTodayCount(days, today);
        const status = getTodayStatus(todayCount, goal, isRestDay(today, restDays));
        return {goal, streaks, todayCount, status};
    }

    _setMotivationLine(label, text) {
        label.text = text;
        label.visible = text !== '';
    }

    _rerenderLastLoaded() {
        if (this._lastLoaded)
            this.showLoadedState(this._lastLoaded.username, this._lastLoaded.result);
    }

    restoreCachedState() {
        const cached = parseCachedResult(this._settings.get_string('cached-result'));
        // Never show another account's data (for example after the username changed).
        if (!cached || cached.username !== this._getUsername())
            return false;

        this.showLoadedState(cached.username, cached.result);
        this._hintLabel.text = `Showing cached data from ${cached.cachedAt} until refresh completes.`;
        return true;
    }

    showErrorState(message = 'Unable to load contribution data.', hint = 'Check the username or network access.') {
        this._clearGrid();
        this._setState(
            message,
            hint
        );
        this._stateLabel.add_style_class_name('github-grid-state-error');
    }

    _setState(stateText, hintText) {
        this._stateLabel.remove_style_class_name('github-grid-state-error');
        this._stateLabel.text = stateText;
        this._hintLabel.text = hintText;
        if (!this._grid.visible) {
            this._summaryLabel.text = '';
            this._setMotivationLine(this._bestLabel, '');
            this._setMotivationLine(this._weekLabel, '');
            this._setMotivationLine(this._localLabel, '');
        }
    }

    _getUsername() {
        return normalizeUsername(this._settings.get_string('username'));
    }

    _getRefreshIntervalMinutes() {
        return Math.max(5, this._settings.get_int('refresh-interval-minutes'));
    }

    _clearGrid() {
        this._grid.destroy_all_children();
        this._grid.hide();
    }

    _renderGrid(result) {
        this._clearGrid();

        const weeks = buildWeekColumns(result.days, result.maxCount);
        for (const weekDays of weeks) {
            const weekColumn = new St.BoxLayout({
                ...VERTICAL_BOX,
                style_class: 'github-grid-week',
            });

            for (const day of weekDays) {
                const cell = new St.Widget({
                    style_class: `github-grid-cell github-grid-cell-level-${day.level}`,
                    width: 10,
                    height: 10,
                    reactive: true,
                    track_hover: true,
                });
                cell.connect('enter-event', () => {
                    this._hintLabel.text = formatContributionLabel(day);
                });
                cell.connect('leave-event', () => {
                    this._hintLabel.text = 'Public contributions from the last year.';
                });
                weekColumn.add_child(cell);
            }

            this._grid.add_child(weekColumn);
        }

        this._grid.show();
    }

    destroy() {
        this._requestSerial += 1;
        this._isRefreshing = false;
        this.stopAutoRefresh();
        this.stopClock();
        this._localCancellable?.cancel();
        this._localCancellable = null;
        this._notificationSource?.destroy();
        this._notificationSource = null;

        this.menu.disconnect(this._menuSignalId);
        this._menuSignalId = null;
        this._settings.disconnectObject(this);
        this._clearGrid();
        this._content.destroy_all_children();
        this._refreshItem = null;
        this._grid = null;
        this._gridFrame = null;
        this._summaryLabel = null;
        this._bestLabel = null;
        this._weekLabel = null;
        this._localLabel = null;
        this._panelLabel = null;
        this._lastLoaded = null;
        this._hintLabel = null;
        this._stateLabel = null;
        this._title = null;
        super.destroy();
    }
});

let indicator = null;
let session = null;

export default class GithubGridExtension extends Extension {
    enable() {
        const settings = this.getSettings();
        // Versions 3 and earlier could store a token in plaintext dconf; wipe it.
        if (settings.get_string('github-token') !== '')
            settings.reset('github-token');

        session = new Soup.Session();
        indicator = new GithubGridIndicator(settings, session, () => this.openPreferences());
        Main.panel.addToStatusArea('github-grid', indicator);
        indicator.startAutoRefresh();
        indicator.startClock();
        indicator.restoreCachedState();
        void indicator.refreshAll();
    }

    disable() {
        if (indicator) {
            indicator.destroy();
            indicator = null;
        }

        if (session)
            session.abort();

        session = null;
    }
}
