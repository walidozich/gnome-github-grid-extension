import GLib from 'gi://GLib';

export const USERNAME_PATTERN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function normalizeUsername(username) {
    return username.trim();
}

export function isValidUsername(username) {
    return USERNAME_PATTERN.test(username);
}

// Without a date: the rolling last year, ending at the current UTC day.
// With a date: the whole calendar year containing it, including local "today".
export function buildContributionsUrl(username, date = null) {
    const url = `https://github.com/users/${encodeURIComponent(username)}/contributions`;
    return date ? `${url}?from=${date}&to=${date}` : url;
}

// East of UTC the default calendar lacks the local today for the first hours
// after midnight (spec.md R8). `fetchYear(date)` loads the dated calendar.
export async function completeToday(days, today, fetchYear) {
    const {to} = getContributionRange(days);
    if (days.length === 0 || to >= today)
        return days;

    const missing = (await fetchYear(today)).filter(day => day.date > to && day.date <= today);
    return [...days, ...missing];
}

export function getContributionRange(days) {
    const sortedDays = [...days].sort((left, right) => left.date.localeCompare(right.date));
    const firstDay = sortedDays[0];
    const lastDay = sortedDays[sortedDays.length - 1];

    return {
        from: firstDay?.date ?? '',
        to: lastDay?.date ?? '',
    };
}

export function parseContributionSvg(svg) {
    const rectTags = svg.match(/<rect\b[^>]*>/g) ?? [];
    const days = [];

    for (const rectTag of rectTags) {
        const dateMatch = rectTag.match(/data-date="([^"]+)"/);
        const countMatch = rectTag.match(/data-count="([^"]+)"/);

        if (!dateMatch || !countMatch)
            continue;

        days.push({
            date: dateMatch[1],
            count: Number.parseInt(countMatch[1], 10) || 0,
        });
    }

    return days;
}

export function parseContributionHtml(html) {
    const tooltipCounts = new Map();
    const tooltipMatches = html.matchAll(/<tool-tip\b[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g);

    for (const [, targetId, tooltipText] of tooltipMatches) {
        const numberMatch = tooltipText.match(/(\d+)\s+contribution/);
        tooltipCounts.set(targetId, numberMatch ? Number.parseInt(numberMatch[1], 10) || 0 : 0);
    }

    const cellTags = html.match(/<td\b[^>]*ContributionCalendar-day[^>]*>/g) ?? [];
    const days = [];

    for (const cellTag of cellTags) {
        const dateMatch = cellTag.match(/data-date="([^"]+)"/);
        const idMatch = cellTag.match(/id="([^"]+)"/);
        const countMatch = cellTag.match(/data-level="([^"]+)"/);
        const textMatch = cellTag.match(/data-issue-count="([^"]+)"/);
        const ariaMatch = cellTag.match(/aria-label="([^"]+)"/);

        if (!dateMatch)
            continue;

        let count = 0;

        if (idMatch && tooltipCounts.has(idMatch[1]))
            count = tooltipCounts.get(idMatch[1]) ?? 0;
        else if (textMatch)
            count = Number.parseInt(textMatch[1], 10) || 0;
        else if (ariaMatch) {
            const numberMatch = ariaMatch[1].match(/(\d+)\s+contribution/);
            count = numberMatch ? Number.parseInt(numberMatch[1], 10) || 0 : 0;
        } else if (countMatch) {
            count = Number.parseInt(countMatch[1], 10) || 0;
        }

        days.push({
            date: dateMatch[1],
            count,
        });
    }

    return days;
}

export function getContributionLevel(count, maxCount) {
    if (count <= 0 || maxCount <= 0)
        return 0;

    const ratio = count / maxCount;
    if (ratio >= 0.75)
        return 4;
    if (ratio >= 0.5)
        return 3;
    if (ratio >= 0.25)
        return 2;
    return 1;
}

export function buildWeekColumns(days, maxCount) {
    const sortedDays = [...days].sort((left, right) => left.date.localeCompare(right.date));
    const weeks = [];

    for (let index = 0; index < sortedDays.length; index += 7) {
        const weekDays = sortedDays.slice(index, index + 7).map(day => ({
            ...day,
            level: getContributionLevel(day.count, maxCount),
        }));
        weeks.push(weekDays);
    }

    return weeks;
}

export function formatContributionLabel(day) {
    const date = GLib.DateTime.new_from_iso8601(`${day.date}T00:00:00Z`, null);
    const formattedDate = date ? date.format('%b %d, %Y') : day.date;
    const contributionText = day.count === 1 ? '1 contribution' : `${day.count} contributions`;

    return `${contributionText} on ${formattedDate}`;
}

export function summarizeContributions(days) {
    const sortedDays = [...days].sort((left, right) => left.date.localeCompare(right.date));
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const maxCount = days.reduce((max, day) => Math.max(max, day.count), 0);
    let longestStreak = 0;
    let currentStreak = 0;

    for (const day of sortedDays) {
        if (day.count > 0) {
            currentStreak += 1;
            longestStreak = Math.max(longestStreak, currentStreak);
        } else {
            currentStreak = 0;
        }
    }

    return {total, maxCount, longestStreak};
}

export function serializeCachedResult(username, result) {
    return JSON.stringify({
        username,
        result,
        cachedAt: GLib.DateTime.new_now_utc().format('%Y-%m-%dT%H:%M:%SZ'),
    });
}

export function parseCachedResult(rawValue) {
    if (!rawValue)
        return null;

    try {
        const parsed = JSON.parse(rawValue);
        if (!parsed?.username || !parsed?.result?.days)
            return null;

        return parsed;
    } catch {
        return null;
    }
}

// --- Streak and goal rules (spec.md R3). Dates are 'YYYY-MM-DD' strings. ---

function addDays(date, offset) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

// 0 = Sunday ... 6 = Saturday, matching the `rest-days` setting.
function weekdayOf(date) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function countsByDate(days) {
    return new Map(days.map(day => [day.date, day.count]));
}

export function computeStreaks(days, today, restDays) {
    if (days.length === 0)
        return {current: 0, longest: 0};

    const counts = countsByDate(days);
    const isRest = date => restDays.includes(weekdayOf(date));
    const firstDate = [...counts.keys()].sort()[0];

    let current = 0;
    for (let date = today; date >= firstDate; date = addDays(date, -1)) {
        const count = counts.get(date) ?? 0;
        if (count > 0)
            current += 1;
        else if (date !== today && !isRest(date))
            break;
    }

    let longest = 0;
    let run = 0;
    for (let date = firstDate; date <= today; date = addDays(date, 1)) {
        const count = counts.get(date) ?? 0;
        if (count > 0) {
            run += 1;
            longest = Math.max(longest, run);
        } else if (date !== today && !isRest(date)) {
            run = 0;
        }
    }

    return {current, longest};
}

export function getTodayCount(days, today) {
    return countsByDate(days).get(today) ?? 0;
}

export function isRestDay(date, restDays) {
    return restDays.includes(weekdayOf(date));
}

export function getTodayStatus(todayCount, goal, isRest) {
    if (todayCount >= goal)
        return 'met';
    return isRest ? 'rest' : 'pending';
}

export function formatPanelLabel(streak, todayCount, goal) {
    return `🔥 ${streak} · ${todayCount}/${goal}`;
}

export function getPersonalBestLine(current, longest) {
    if (current <= 0)
        return '';
    if (current >= longest)
        return `Personal best: ${current} days`;

    const gap = longest - current;
    if (gap > 3)
        return '';
    return `${gap} ${gap === 1 ? 'day' : 'days'} from your best (${longest})`;
}

// This week runs Monday to today; compared with the same weekdays a week earlier.
export function getWeekComparison(days, today) {
    const counts = countsByDate(days);
    const daysSinceMonday = (weekdayOf(today) + 6) % 7;
    let thisWeek = 0;
    let lastWeek = 0;

    for (let offset = 0; offset <= daysSinceMonday; offset++) {
        const date = addDays(today, -offset);
        thisWeek += counts.get(date) ?? 0;
        lastWeek += counts.get(addDays(date, -7)) ?? 0;
    }

    return {thisWeek, lastWeek};
}

export function formatWeekComparison({thisWeek, lastWeek}) {
    const diff = thisWeek - lastWeek;
    const sign = diff < 0 ? '-' : '+';
    return `This week: ${thisWeek} | same days last week: ${lastWeek} (${sign}${Math.abs(diff)})`;
}

// --- Streak-at-risk reminder (spec.md R4) ---

export function isReminderDue({enabled, today, lastSent, nowMinutes, reminderMinutes}) {
    return enabled && lastSent !== today && nowMinutes >= reminderMinutes;
}

export function formatReminder(streak, todayCount, goal) {
    if (streak > 0) {
        return {
            title: 'Streak at risk',
            body: `Your ${streak}-day streak ends at midnight. ${todayCount}/${goal} today.`,
        };
    }
    return {
        title: 'Start a streak today',
        body: `${todayCount}/${goal} contributions so far.`,
    };
}

// --- Local unpushed commits (spec.md R6) ---

// Returns the days with today's count raised by `localCount` (today added if missing).
export function withLocalToday(days, today, localCount) {
    if (localCount <= 0)
        return days;
    if (!days.some(day => day.date === today))
        return [...days, {date: today, count: localCount}];
    return days.map(day => (day.date === today ? {...day, count: day.count + localCount} : day));
}
