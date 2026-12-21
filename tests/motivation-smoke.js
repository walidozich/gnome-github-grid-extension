// Tests for the streak and goal rules in spec.md R3.
import System from 'system';

import {
    computeStreaks,
    formatPanelLabel,
    formatWeekComparison,
    getPersonalBestLine,
    getTodayCount,
    getTodayStatus,
    getWeekComparison,
    withLocalToday,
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

// Builds consecutive days starting at `start` (YYYY-MM-DD) with the given counts.
function daysFrom(start, counts) {
    const [y, m, d] = start.split('-').map(Number);
    return counts.map((count, i) => ({
        date: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10),
        count,
    }));
}

const SAT = 6, SUN = 0;

// --- Current and longest streak ---
// 2026-12-17 Thu, 18 Fri, 19 Sat, 20 Sun, 21 Mon
check('plain streak ending today',
    computeStreaks(daysFrom('2026-12-17', [1, 2, 0, 3, 4]), '2026-12-21', []),
    {current: 2, longest: 2});

check('today at 0 does not break the streak',
    computeStreaks(daysFrom('2026-12-18', [1, 1, 1, 0]), '2026-12-21', []),
    {current: 3, longest: 3});

check('yesterday at 0 breaks the streak',
    computeStreaks(daysFrom('2026-12-18', [1, 1, 0, 0]), '2026-12-21', []),
    {current: 0, longest: 2});

check('today with contributions counts',
    computeStreaks(daysFrom('2026-12-20', [0, 1]), '2026-12-21', []),
    {current: 1, longest: 1});

check('rest days at 0 are skipped, not broken',
    computeStreaks(daysFrom('2026-12-18', [1, 0, 0, 2]), '2026-12-21', [SAT, SUN]),
    {current: 2, longest: 2});

check('without rest days the same weekend breaks it',
    computeStreaks(daysFrom('2026-12-18', [1, 0, 0, 2]), '2026-12-21', []),
    {current: 1, longest: 1});

check('rest day with contributions adds to the streak',
    computeStreaks(daysFrom('2026-12-18', [1, 1, 0, 2]), '2026-12-21', [SAT, SUN]),
    {current: 3, longest: 3});

check('longest streak spans rest days',
    computeStreaks(daysFrom('2026-12-17', [1, 1, 0, 0, 0]), '2026-12-21', [SAT, SUN]),
    {current: 2, longest: 2});

check('today missing from data is treated as in progress',
    computeStreaks(daysFrom('2026-12-18', [1, 1, 1]), '2026-12-21', []),
    {current: 3, longest: 3});

check('empty data',
    computeStreaks([], '2026-12-21', []),
    {current: 0, longest: 0});

// --- Today count and status ---
check('today count', getTodayCount(daysFrom('2026-12-20', [4, 2]), '2026-12-21'), 2);
check('today count when missing', getTodayCount(daysFrom('2026-12-19', [4, 2]), '2026-12-21'), 0);

check('goal met', getTodayStatus(3, 3, false), 'met');
check('goal pending', getTodayStatus(1, 3, false), 'pending');
check('rest day under goal', getTodayStatus(0, 1, true), 'rest');
check('rest day with goal met', getTodayStatus(2, 1, true), 'met');

// --- Panel label ---
check('panel label', formatPanelLabel(12, 1, 3), '🔥 12 · 1/3');

// --- Personal-best line ---
check('at personal best', getPersonalBestLine(14, 14), 'Personal best: 14 days');
check('2 days from best', getPersonalBestLine(12, 14), '2 days from your best (14)');
check('1 day from best', getPersonalBestLine(13, 14), '1 day from your best (14)');
check('3 days from best', getPersonalBestLine(11, 14), '3 days from your best (14)');
check('far from best', getPersonalBestLine(5, 14), '');
check('no streak', getPersonalBestLine(0, 0), '');
check('no current streak, has best', getPersonalBestLine(0, 2), '');

// --- Week vs week (weeks start Monday) ---
// 2026-12-14 Mon ... 2026-12-23 Wed; counts equal to the day index.
const twoWeeks = daysFrom('2026-12-14', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
check('Wednesday: Mon-Wed vs Mon-Wed last week',
    getWeekComparison(twoWeeks, '2026-12-23'), {thisWeek: 7 + 8 + 9, lastWeek: 0 + 1 + 2});
check('Monday: only Monday vs last Monday',
    getWeekComparison(twoWeeks, '2026-12-21'), {thisWeek: 7, lastWeek: 0});

check('week line up', formatWeekComparison({thisWeek: 5, lastWeek: 3}),
    'This week: 5 | same days last week: 3 (+2)');
check('week line down', formatWeekComparison({thisWeek: 1, lastWeek: 4}),
    'This week: 1 | same days last week: 4 (-3)');
check('week line equal', formatWeekComparison({thisWeek: 2, lastWeek: 2}),
    'This week: 2 | same days last week: 2 (+0)');

// --- Local unpushed commits add to today (spec.md R6) ---
check('local commits add to today',
    withLocalToday(daysFrom('2026-12-20', [1, 0]), '2026-12-21', 2),
    daysFrom('2026-12-20', [1, 2]));
check('today missing from GitHub data gets added',
    withLocalToday(daysFrom('2026-12-19', [1, 1]), '2026-12-21', 3),
    [...daysFrom('2026-12-19', [1, 1]), {date: '2026-12-21', count: 3}]);
check('no local commits leaves data unchanged',
    withLocalToday(daysFrom('2026-12-20', [1, 4]), '2026-12-21', 0),
    daysFrom('2026-12-20', [1, 4]));
check('local commit after a gap starts the streak today',
    computeStreaks(withLocalToday(daysFrom('2026-12-18', [1, 0, 0, 0]), '2026-12-21', 1), '2026-12-21', []),
    {current: 1, longest: 1});

if (failures > 0) {
    print(`${failures} motivation test(s) failed.`);
    System.exit(1);
}
print('Motivation tests passed.');
