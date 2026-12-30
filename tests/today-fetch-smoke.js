// Tests spec.md R8: GitHub's default calendar ends at the current UTC day, so
// east of UTC the local "today" is missing after midnight and must be fetched.
import System from 'system';
import {buildContributionsUrl, completeToday} from '../github-grid@walidozich/contributionData.js';

let failures = 0;
function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e)
        return;
    failures += 1;
    print(`FAIL ${name}: expected ${e}, got ${a}`);
}

const day = (date, count) => ({date, count});
// Stands in for GitHub's dated request, which returns a whole calendar year.
function fakeYear(days) {
    const calls = [];
    return {calls, fetchYear: async date => {
        calls.push(date);
        return days;
    }};
}

const base = [day('2026-12-28', 25), day('2026-12-29', 20)];

const missing = fakeYear([day('2026-01-01', 9), day('2026-12-29', 20), day('2026-12-30', 6), day('2026-12-31', 0)]);
check('local today is added, future and duplicate days are not',
    await completeToday(base, '2026-12-30', missing.fetchYear), [...base, day('2026-12-30', 6)]);
check('one extra request, for today', missing.calls, ['2026-12-30']);

const present = fakeYear([]);
check('nothing changes when today is already there',
    await completeToday(base, '2026-12-29', present.fetchYear), base);
check('no extra request when today is there', present.calls, []);

const newYear = fakeYear([day('2027-01-01', 3), day('2027-01-02', 0)]);
check('new year', await completeToday([day('2026-12-31', 1)], '2027-01-01', newYear.fetchYear),
    [day('2026-12-31', 1), day('2027-01-01', 3)]);

const empty = fakeYear([day('2026-12-30', 6)]);
check('an empty calendar stays empty', await completeToday([], '2026-12-30', empty.fetchYear), []);
check('no extra request for an empty calendar', empty.calls, []);

let message = '';
try {
    await completeToday(base, '2026-12-30', async () => {
        throw new Error('GitHub returned HTTP 500');
    });
} catch (error) {
    message = error.message;
}
check('a failed extra request is reported, not shown as 0', message, 'GitHub returned HTTP 500');

check('default url', buildContributionsUrl('octocat'), 'https://github.com/users/octocat/contributions');
check('dated url', buildContributionsUrl('octocat', '2026-12-30'),
    'https://github.com/users/octocat/contributions?from=2026-12-30&to=2026-12-30');

if (failures > 0) {
    print(`${failures} today-fetch test(s) failed.`);
    System.exit(1);
}
print('Today fetch tests passed.');
