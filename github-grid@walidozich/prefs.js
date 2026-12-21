import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

Gio._promisify(Gtk.FileDialog.prototype, 'select_folder', 'select_folder_finish');

const LOCAL_FOLDERS_KEY = 'local-repo-folders';

export default class GithubGridPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'GitHub Grid',
            icon_name: 'applications-development-symbolic',
        });

        const generalGroup = new Adw.PreferencesGroup({
            title: 'General',
            description: 'Configure the GitHub account and refresh behavior.',
        });

        const usernameRow = new Adw.EntryRow({
            title: 'GitHub Username',
            text: settings.get_string('username'),
        });
        usernameRow.connect('changed', row => {
            settings.set_string('username', row.text.trim());
        });
        generalGroup.add(usernameRow);

        const refreshRow = new Adw.SpinRow({
            title: 'Refresh Interval',
            subtitle: 'Minutes between background refreshes',
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 1440,
                step_increment: 5,
                page_increment: 30,
                value: settings.get_int('refresh-interval-minutes'),
            }),
        });
        refreshRow.connect('changed', row => {
            settings.set_int('refresh-interval-minutes', row.get_value());
        });
        generalGroup.add(refreshRow);

        const goalGroup = new Adw.PreferencesGroup({
            title: 'Streak and Goal',
            description: 'Rest days never break your streak.',
        });

        const goalRow = new Adw.SpinRow({
            title: 'Daily Goal',
            subtitle: 'Contributions per day',
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 50,
                step_increment: 1,
                page_increment: 5,
                value: settings.get_int('daily-goal'),
            }),
        });
        goalRow.connect('changed', row => {
            settings.set_int('daily-goal', row.get_value());
        });
        goalGroup.add(goalRow);

        // Monday first; values match the schema (0 = Sunday ... 6 = Saturday).
        const weekdays = [
            [1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'],
            [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday'],
        ];
        for (const [weekday, name] of weekdays) {
            const restRow = new Adw.SwitchRow({
                title: `Rest on ${name}`,
                active: settings.get_value('rest-days').deepUnpack().includes(weekday),
            });
            restRow.connect('notify::active', row => {
                const current = settings.get_value('rest-days').deepUnpack()
                    .filter(day => day !== weekday);
                if (row.active)
                    current.push(weekday);
                settings.set_value('rest-days', new GLib.Variant('ai', current.sort()));
            });
            goalGroup.add(restRow);
        }

        const privateGroup = new Adw.PreferencesGroup({
            title: 'Private Contributions',
            description: 'To count work in private repositories, turn on "Include private contributions on my profile" in your GitHub profile settings. GitHub then adds private contribution counts (never repository names) to the public calendar this extension reads. No token is needed.',
        });

        // Text is set after construction so `use_markup: false` is already in
        // effect; construct-time property order is not guaranteed.
        const privateRow = new Adw.ActionRow({use_markup: false});
        privateRow.set_title('GitHub Profile Settings');
        privateRow.set_subtitle('github.com/settings/profile, under Contributions & activity');
        privateRow.add_suffix(new Gtk.LinkButton({
            label: 'Open',
            uri: 'https://github.com/settings/profile',
            valign: Gtk.Align.CENTER,
        }));
        privateGroup.add(privateRow);

        const reminderGroup = new Adw.PreferencesGroup({
            title: 'Evening Reminder',
            description: 'Once a day, if today\'s goal is not met yet. Never on rest days.',
        });

        const reminderRow = new Adw.SwitchRow({
            title: 'Streak-at-Risk Notification',
            active: settings.get_boolean('reminder-enabled'),
        });
        reminderRow.connect('notify::active', row => {
            settings.set_boolean('reminder-enabled', row.active);
        });
        reminderGroup.add(reminderRow);

        for (const [key, title, upper] of [['reminder-hour', 'Hour', 23], ['reminder-minute', 'Minute', 59]]) {
            const timeRow = new Adw.SpinRow({
                title,
                adjustment: new Gtk.Adjustment({
                    lower: 0,
                    upper,
                    step_increment: 1,
                    page_increment: 5,
                    value: settings.get_int(key),
                }),
            });
            timeRow.connect('changed', row => {
                settings.set_int(key, row.get_value());
            });
            reminderRow.bind_property('active', timeRow, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
            reminderGroup.add(timeRow);
        }

        const localGroup = this._buildLocalCommitsGroup(window, settings);

        page.add(generalGroup);
        page.add(goalGroup);
        page.add(reminderGroup);
        page.add(privateGroup);
        page.add(localGroup);
        window.add(page);
    }

    _buildLocalCommitsGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: 'Local Commits',
            description: 'Commits made today that are not pushed yet count toward today. Add a repository, or a folder that contains repositories one level down (up to 50).',
        });

        const addButton = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            tooltip_text: 'Add Folder',
            valign: Gtk.Align.CENTER,
        });
        addButton.add_css_class('flat');
        addButton.connect('clicked', () => {
            this._chooseFolder(window, settings).catch(error => {
                console.error(`[github-grid] folder chooser failed: ${error.message}`);
            });
        });
        group.set_header_suffix(addButton);

        let rows = [];
        const rebuild = () => {
            for (const row of rows)
                group.remove(row);
            rows = [];

            const folders = settings.get_strv(LOCAL_FOLDERS_KEY);
            if (folders.length === 0) {
                rows.push(new Adw.ActionRow({title: 'No folders yet', subtitle: 'Local commits are not counted'}));
            }
            for (const folder of folders) {
                // Folder names are user data: never parse them as markup.
                const row = new Adw.ActionRow({use_markup: false});
                row.set_title(folder);
                const removeButton = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    tooltip_text: 'Remove',
                    valign: Gtk.Align.CENTER,
                });
                removeButton.add_css_class('flat');
                removeButton.connect('clicked', () => {
                    settings.set_strv(LOCAL_FOLDERS_KEY,
                        settings.get_strv(LOCAL_FOLDERS_KEY).filter(path => path !== folder));
                });
                row.add_suffix(removeButton);
                rows.push(row);
            }
            for (const row of rows)
                group.add(row);
        };

        const changedId = settings.connect(`changed::${LOCAL_FOLDERS_KEY}`, rebuild);
        window.connect('close-request', () => {
            settings.disconnect(changedId);
            return false;
        });
        rebuild();
        return group;
    }

    async _chooseFolder(window, settings) {
        const dialog = new Gtk.FileDialog({title: 'Choose a Folder With Git Repositories'});
        let file;
        try {
            file = await dialog.select_folder(window, null);
        } catch (error) {
            if (error.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED))
                return;
            throw error;
        }

        const path = file?.get_path();
        const folders = settings.get_strv(LOCAL_FOLDERS_KEY);
        if (path && !folders.includes(path))
            settings.set_strv(LOCAL_FOLDERS_KEY, [...folders, path]);
    }
}
