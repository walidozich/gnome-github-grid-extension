import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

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

        const privateRow = new Adw.ActionRow({
            title: 'GitHub Profile Settings',
            subtitle: 'github.com/settings/profile, under Contributions & activity',
        });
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

        page.add(generalGroup);
        page.add(goalGroup);
        page.add(reminderGroup);
        page.add(privateGroup);
        window.add(page);
    }
}
