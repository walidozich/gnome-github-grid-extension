// Prints a `cached-result` settings value built from an SVG fixture, so the
// runtime smoke test can make the extension render the grid without network.
import GLib from 'gi://GLib';

const [extDir, fixturePath] = ARGV;
const data = await import(`file://${extDir}/contributionData.js`);
const [, bytes] = GLib.file_get_contents(fixturePath);
const days = data.parseContributionSvg(new TextDecoder().decode(bytes));
const summary = data.summarizeContributions(days);

print(data.serializeCachedResult('octocat', {
    days,
    ...summary,
    range: data.getContributionRange(days),
}));
