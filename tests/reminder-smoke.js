// Tests for the streak-at-risk reminder rules in spec.md R4.
import System from 'system';

import {
    formatReminder,
    isReminderDue,
} from '../github-grid@walidozich/contributionData.js';

let failures = 0;

function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e)
        return;
    failures += 1;
    print(`FAIL ${name}: expected ${e}, got ${a}`);
}

// Reminder at 20:00 = 1200 minutes after midnight.
const base = {enabled: true, today: '2026-12-21', lastSent: '', reminderMinutes: 20 * 60};

check('before reminder time', isReminderDue({...base, nowMinutes: 19 * 60 + 59}), false);
check('exactly at reminder time', isReminderDue({...base, nowMinutes: 20 * 60}), true);
check('after reminder time (late login)', isReminderDue({...base, nowMinutes: 23 * 60}), true);
check('already sent today', isReminderDue({...base, nowMinutes: 21 * 60, lastSent: '2026-12-21'}), false);
check('sent yesterday, due again today', isReminderDue({...base, nowMinutes: 20 * 60, lastSent: '2026-12-20'}), true);
check('disabled', isReminderDue({...base, nowMinutes: 21 * 60, enabled: false}), false);
check('midnight reminder', isReminderDue({...base, reminderMinutes: 0, nowMinutes: 0}), true);

check('streak at risk', formatReminder(12, 1, 3), {
    title: 'Streak at risk',
    body: 'Your 12-day streak ends at midnight. 1/3 today.',
});
check('no streak yet', formatReminder(0, 0, 1), {
    title: 'Start a streak today',
    body: '0/1 contributions so far.',
});

if (failures > 0) {
    print(`${failures} reminder test(s) failed.`);
    System.exit(1);
}
print('Reminder tests passed.');
