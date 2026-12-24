/** Release notes: taken from the changelog and shown correctly in HA's update dialog. */
import { latestRelease, readLatestRelease } from '../scripts/release-notes.ts';
import { expect, test } from './fixtures.ts';

const HEADER = '# Changelog\n\n## [Unreleased]\n\n- Not yet\n\n';

test('takes the newest version from the changelog', () => {
  const changelog = `${HEADER}## [1.3.0] - 2026-12-24\n\n### Added\n- New\n\n## [1.2.0] - 2026-04-24\n\n- Old\n\n[1.3.0]: https://example.com\n`;
  expect(latestRelease(changelog)).toEqual({ tag: 'v1.3.0', previousTag: 'v1.2.0', notes: '### Added\n- New' });

  const first = `${HEADER}## [1.0.0] - 2026-03-28\n\n- First\n\n[1.0.0]: https://example.com\n`;
  expect(latestRelease(first)).toEqual({ tag: 'v1.0.0', previousTag: null, notes: '- First' });
});

test('rejects changelogs that would give a broken release', () => {
  expect(() => latestRelease(HEADER)).toThrow('no version heading');
  expect(() => latestRelease(`${HEADER}## [1.0.0] - 2026-03-28\n\n[1.0.0]: https://example.com\n`)).toThrow('no notes');
  expect(() => latestRelease(`${HEADER}## [1.0.0] - 2026-03-28\n\n# Title\n\n- Text\n`)).toThrow('headings');
});

test('update dialog shows the next release', async ({ ha, page }, testInfo) => {
  const { tag, notes } = readLatestRelease();
  expect(await ha.state('update.charging_slider_card')).toBe('on');

  await page.goto('/?more-info-entity-id=update.charging_slider_card');
  const content = page.locator('ha-more-info-dialog more-info-update');
  const markdown = content.locator('ha-markdown');

  // HA adds the tag as the only main heading
  await expect(markdown.locator('h1')).toHaveText([tag]);
  const headings = [...notes.matchAll(/^### (.+)$/gm)].map((match) => match[1]);
  await expect(markdown.locator('h3')).toHaveText(headings);
  await expect(markdown.locator('li')).toHaveCount(notes.match(/^- /gm)?.length ?? 0);
  // No Markdown left over as plain text
  expect(await markdown.innerText()).not.toMatch(/\*\*|`|^#|\\/m);

  await page.setViewportSize({ width: 900, height: 1400 });
  await page.waitForTimeout(500);
  await testInfo.attach('update-dialog', { body: await page.screenshot(), contentType: 'image/png' });
});
