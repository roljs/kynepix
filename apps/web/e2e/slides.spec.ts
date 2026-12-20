// Slides and the soundtrack's fades and reactions in the studio and in the
// exported file (specs/title-slides, specs/music-sync, specs/studio-interface).
import { expect, test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { clickTrack, makeEnv, TWELVE } from '../../desktop/e2e/helpers';

test.describe.configure({ timeout: 600_000, mode: 'parallel' }); // exports are slow on CPU-only CI machines

async function choose(page: Page, button: string, files: string | string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}

async function project(page: Page, photos: number) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New project' }).click();
  await choose(page, 'Add photos…', TWELVE.slice(0, photos));
  await expect(page.getByTestId('import-report')).toContainText(`Added ${photos} photos`, { timeout: 60_000 });
}

/** Colours at places in a picture of an element, given as shares of its size. */
async function colours(page: Page, element: Locator, places: Array<[number, number]>) {
  const png = (await element.screenshot()).toString('base64');
  return page.evaluate(
    async ([png, places]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
      c.drawImage(img, 0, 0);
      return places.map(([x, y]) => [...c.getImageData(Math.floor(x * img.width), Math.floor(y * img.height), 1, 1).data.slice(0, 3)]);
    },
    [png, places] as const,
  );
}

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
};

// Scenarios: Edit the title, Position by dragging, Slide turned off, Other video shape, Reopen
test('a title slide is edited in its picture and shown in the video', async ({ page }) => {
  await project(page, 6);
  await page.getByLabel('Project name').fill('Summer by the sea');
  const panel = page.getByRole('group', { name: 'Title slide' });
  await panel.getByRole('checkbox').check();
  await expect(panel.getByLabel('Title', { exact: true })).toHaveValue('Summer by the sea');
  await panel.getByLabel('Background').fill('#b03060');
  await panel.getByLabel('Text', { exact: true }).fill('#ffffff');
  await panel.getByLabel('Font').selectOption({ label: 'Cinema' });
  await panel.getByLabel('Subtitle', { exact: true }).fill('Two weeks\nwith everyone');
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded' && f.family.includes('Cinzel')).length)).toBeGreaterThan(0);

  // Drag the subtitle to the lower left.
  const picture = panel.getByRole('img');
  await picture.scrollIntoViewIfNeeded();
  const box = (await picture.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.62);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.8, { steps: 5 });
  await page.mouse.up();
  expect(Number(await panel.getByLabel('Subtitle: left to right').inputValue())).toBeCloseTo(0.3, 1);
  expect(Number(await panel.getByLabel('Subtitle: top to bottom').inputValue())).toBeCloseTo(0.8, 1);

  // The video's first frame is the slide, in its own colour.
  await expect(page.getByTestId('time')).toHaveText(/^0:00/);
  const preview = page.getByTestId('preview');
  await expect.poll(async () => (await colours(page, preview, [[0.04, 0.5]]))[0]!.every((x, i) => Math.abs(x - [0xb0, 0x30, 0x60][i]!) < 5), { timeout: 20_000 }).toBe(true);
  await shot(page, 'title');

  // Portrait: the slide fills the new shape.
  await page.getByLabel('Aspect ratio').selectOption('9:16');
  const corners: Array<[number, number]> = [[0.06, 0.04], [0.94, 0.04], [0.06, 0.96], [0.94, 0.96]];
  await expect.poll(async () => (await colours(page, preview, corners)).every((c) => c.every((x, i) => Math.abs(x - [0xb0, 0x30, 0x60][i]!) < 5)), { timeout: 20_000 }).toBe(true);
  await shot(page, 'title-portrait');

  // Off, saved, reopened and on again: nothing is lost.
  await panel.getByRole('checkbox').uncheck();
  await expect(panel.getByRole('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'My projects' }).click();
  await page.getByRole('button', { name: 'Open Summer by the sea' }).click();
  await expect(panel.getByRole('checkbox')).not.toBeChecked();
  await panel.getByRole('checkbox').check();
  await expect(panel.getByLabel('Subtitle', { exact: true })).toHaveValue('Two weeks\nwith everyone');
  await expect(panel.getByLabel('Font')).toHaveValue('cinzel');
});

// Scenario: Long title
test('a long title stays inside the frame', async ({ page }) => {
  await project(page, 5);
  const panel = page.getByRole('group', { name: 'Outro slide' });
  await panel.getByRole('checkbox').check();
  await panel.getByLabel('Background').fill('#000000');
  await panel.getByLabel('Text', { exact: true }).fill('#ffffff');
  await panel.getByLabel('Title', { exact: true }).fill('An extraordinarily long goodbye to the unforgettable Donaudampfschifffahrtsgesellschaftskapitän');
  await panel.getByRole('slider', { name: 'Title size', exact: true }).fill('0.3');
  await panel.getByRole('slider', { name: 'Title: left to right', exact: true }).fill('1');
  const ink = () =>
    panel.getByRole('img').evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      const box = { left: c.width, right: 0, top: c.height, bottom: 0, all: 0 };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! < 60) continue;
        const [x, y] = [(i / 4) % c.width, Math.floor(i / 4 / c.width)];
        Object.assign(box, { left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y), bottom: Math.max(box.bottom, y), all: box.all + 1 });
      }
      return { ...box, inside: box.left > 4 && box.top > 4 && box.right < c.width - 5 && box.bottom < c.height - 5 };
    });
  await expect.poll(async () => (await ink()).inside).toBe(true);
  expect((await ink()).all).toBeGreaterThan(5000);
  // Editing the outro shows the end of the video.
  await expect(page.getByTestId('time')).toHaveText(/^(\d+:\d+) \/ \1$/);
  await shot(page, 'outro');
});

// Scenario: Played right after a slide was edited
test('the video goes on playing when the picture of an edited slide is ready', async ({ page }) => {
  await project(page, 5);
  const panel = page.getByRole('group', { name: 'Title slide' });
  await panel.getByRole('checkbox').check();
  await panel.getByLabel('Background').fill('#204080');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByTestId('time')).toHaveText(/^0:0[3-9] \/ /, { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

// Scenarios: Both slides, Fade out, Music added, Photos pop
test('slides and fades are in the exported video', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: async (o: { suggestedName: string }) => (await navigator.storage.getDirectory()).getFileHandle(o.suggestedName, { create: true }) });
  });
  const env = makeEnv();
  await project(page, 5);
  await expect(page.getByRole('group', { name: 'Sound' })).toHaveCount(0);
  await choose(page, 'Add music…', clickTrack(path.join(env.files, 'click.wav'), 24));
  await expect(page.getByTestId('music-name')).toContainText('120 BPM', { timeout: 60_000 });
  for (const [name, colour] of [['Title slide', '#204080'], ['Outro slide', '#806020']] as const) {
    const panel = page.getByRole('group', { name });
    await panel.getByRole('checkbox').check();
    await panel.getByLabel('Background').fill(colour);
  }
  await expect(page.getByTestId('music-pace')).toContainText('5 photos in 0:24');
  await page.getByLabel('Fade in, in seconds').fill('4');
  await page.getByLabel('Fade out, in seconds').fill('6');
  await page.getByLabel('How photos react to the sound').selectOption({ label: 'Swells in the middle' });
  await page.getByRole('slider', { name: 'Strength of the reaction' }).fill('1.5');
  await shot(page, 'sound');

  // The preview plays quietly at first.
  await page.getByLabel('Timeline').fill('0.5');
  // Noted in the page as the music starts: on a busy computer the fade may be over before a test can ask.
  await page.evaluate(() => {
    const audio = document.querySelector('audio')!;
    audio.addEventListener('play', () => (audio.dataset['startedAt'] = String(audio.volume)), { once: true });
  });
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('audio')).toHaveAttribute('data-started-at', /^0(\.[0-8]\d*)?$/);
  const volume = () => page.evaluate(() => document.querySelector('audio')!.volume);
  await expect.poll(volume, { timeout: 20_000 }).toBe(1);
  await page.getByRole('button', { name: 'Pause' }).click();

  await page.getByLabel('Project name').fill('Trip');
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Saved Trip.mp4', { timeout: 540_000 });

  const seen = await page.evaluate(async () => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle('Trip.mp4')).getFile();
    const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
    const d = audio.getChannelData(0);
    const peak = (a: number, b: number) => d.subarray(a * 48000, b * 48000).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    const video = document.createElement('video');
    video.src = URL.createObjectURL(file);
    video.muted = true;
    const at = async (t: number) => {
      const there = new Promise((r) => (video.onseeked = r));
      video.currentTime = t;
      await there;
      const c = new OffscreenCanvas(video.videoWidth, video.videoHeight).getContext('2d')!;
      c.drawImage(video, 0, 0);
      return [...c.getImageData(40, 360, 1, 1).data.slice(0, 3)];
    };
    await new Promise((r) => (video.onloadeddata = r));
    return { peaks: [peak(0, 0.4), peak(1.9, 2.4), peak(8, 14), peak(20.9, 21.4), peak(23.4, 24)], first: await at(1), last: await at(video.duration - 0.2) };
  });
  const [start, rising, full, falling, end] = seen.peaks as [number, number, number, number, number];
  expect(start).toBeLessThan(full * 0.05);
  expect(rising / full).toBeGreaterThan(0.35);
  expect(rising / full).toBeLessThan(0.7);
  expect(falling / full).toBeGreaterThan(0.3);
  expect(falling / full).toBeLessThan(0.7);
  expect(end).toBeLessThan(full * 0.07);
  seen.first.forEach((x, i) => expect(Math.abs(x - [0x20, 0x40, 0x80][i]!)).toBeLessThan(8));
  seen.last.forEach((x, i) => expect(Math.abs(x - [0x80, 0x60, 0x20][i]!)).toBeLessThan(8));
});

// Scenario: Without a connection
test('every slide font loads from the app itself, accented letters included', async ({ page }) => {
  const refused: string[] = [];
  page.on('console', (m) => {
    if (m.text().includes('Content Security Policy')) refused.push(m.text().slice(0, 200));
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  const failed = await page.evaluate(async () => {
    const faces = [...document.fonts].filter((f) => f.family.includes('Slide'));
    await Promise.allSettled(faces.map((f) => f.load()));
    return { count: faces.length, failed: faces.filter((f) => f.status !== 'loaded').map((f) => `${f.family} ${f.weight} ${f.unicodeRange.slice(0, 12)}`) };
  });
  expect(failed).toEqual({ count: 28, failed: [] });
  expect(refused).toEqual([]);
});

// Scenarios: Own timing chosen, Back to the song, Reaction turned off, Turned off and on again, Song shorter than the video, Song longer than the video
test('the own timing goes with any song, which repeats or stops with the video', async ({ page }) => {
  const env = makeEnv();
  await project(page, 5);
  const time = page.getByTestId('time');
  await expect(time).toHaveText(/ \/ 1:00$/);
  await choose(page, 'Add music…', clickTrack(path.join(env.files, 'short.wav'), 18));
  await expect(time).toHaveText(/ \/ 0:18$/, { timeout: 60_000 });
  const style = page.getByLabel('How photos react to the sound');
  await style.selectOption({ label: 'Ripples spread' });

  // The reaction has nothing to do with the pace.
  const reacts = page.getByRole('checkbox', { name: /React to the sound/ });
  const pace = page.getByTestId('music-pace');
  const before = await pace.textContent();
  await reacts.uncheck();
  await expect(style).toHaveCount(0);
  await expect(pace).toHaveText(before!);
  await expect(time).toHaveText(/ \/ 0:18$/);
  await reacts.check();
  await expect(style).toHaveValue('wave');

  await page.getByRole('button', { name: 'My own timing', exact: true }).click();
  await expect(time).toHaveText(/ \/ 1:00$/);
  await expect(pace).toHaveCount(0);
  await expect(style).toHaveValue('wave');
  await expect(page.getByTestId('song-length')).toHaveText('The song repeats until the video ends at 1:00.');
  await shot(page, 'own-timing');

  // The song is heard again when it is over, from there and from a place after it.
  const seconds = async () => {
    const [m, s] = (await time.textContent())!.split(' / ')[0]!.split(':').map(Number);
    return m! * 60 + s!;
  };
  const song = () => page.evaluate(() => ({ at: document.querySelector('audio')!.currentTime, silent: document.querySelector('audio')!.paused }));
  await page.getByLabel('Timeline').fill('16.5');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(seconds, { timeout: 20_000 }).toBeGreaterThanOrEqual(20);
  const again = await song();
  expect(again.silent).toBe(false);
  expect(again.at).toBeGreaterThan(1);
  expect(again.at).toBeLessThan(16); // before the place it was started from; a slow computer shows the time late
  await page.getByLabel('Timeline').fill('40');
  await expect.poll(seconds, { timeout: 20_000 }).toBeGreaterThanOrEqual(42);
  expect((await song()).at).toBeLessThan(12);
  await page.getByLabel('Timeline').fill('58.5');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 20_000 });
  await expect(time).toHaveText(/^1:00 \/ /, { timeout: 20_000 });
  expect((await song()).silent).toBe(true);

  await page.getByLabel('Video length in seconds').fill('15');
  await page.getByLabel('Time on each photo in seconds').fill('1');
  await expect(page.getByTestId('song-length')).toHaveText('The song stops when the video ends at 0:15.');

  await page.getByRole('button', { name: 'Fit the song' }).click();
  await expect(time).toHaveText(/ \/ 0:18$/);
});

// Scenario: Song shorter than the video (exported)
test('a song that repeats is in the exported video, and fades at its ends', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { showSaveFilePicker: async (o: { suggestedName: string }) => (await navigator.storage.getDirectory()).getFileHandle(o.suggestedName, { create: true }) });
  });
  const env = makeEnv();
  await project(page, 5);
  await page.getByLabel('Time on each photo in seconds').fill('1');
  await page.getByLabel('Video length in seconds').fill('15');
  await choose(page, 'Add music…', clickTrack(path.join(env.files, 'click.wav'), 6.2));
  await page.getByRole('button', { name: 'My own timing', exact: true }).click({ timeout: 60_000 });
  await expect(page.getByTestId('song-length')).toHaveText('The song repeats until the video ends at 0:15.');
  await page.getByLabel('Fade out, in seconds').fill('3');
  await page.getByLabel('Project name').fill('Again');
  await expect(page.getByTestId('preset-status')).not.toHaveText(/Checking/, { timeout: 120_000 });
  await page.getByLabel('Resolution').selectOption('720p');
  await page.getByLabel('Frame rate').selectOption('24');
  await page.getByRole('button', { name: 'Export video…' }).click();
  await expect(page.getByTestId('export-message')).toHaveText('Saved Again.mp4', { timeout: 400_000 });
  const { clicks, length } = await page.evaluate(async () => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle('Again.mp4')).getFile();
    const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
    const d = audio.getChannelData(0);
    const clicks: Array<[number, number]> = [];
    for (let i = 0; i < d.length; i++) {
      if (Math.abs(d[i]!) < 0.1) continue;
      clicks.push([i / 48000, d.subarray(i, i + 4800).reduce((m, x) => Math.max(m, Math.abs(x)), 0)]);
      i += 4800;
    }
    return { clicks, length: audio.duration };
  });
  expect(length).toBeGreaterThan(14.9);
  expect(length).toBeLessThan(15.1);
  // A click every half second, counted anew each time the song starts.
  const planned = [0, 6.2, 12.4].flatMap((start) => Array.from({ length: 13 }, (_, i) => start + i / 2));
  for (const [t] of clicks) expect(Math.min(...planned.map((p) => Math.abs(p - t))), `click at ${t}`).toBeLessThan(0.015);
  for (const t of [5.5, 6.2, 6.7, 11.7, 12.4, 12.9]) expect(Math.min(...clicks.map(([c]) => Math.abs(c - t))), `click at ${t}`).toBeLessThan(0.015);
  const loud = (t: number) => clicks.find(([c]) => Math.abs(c - t) < 0.015)?.[1] ?? 0;
  expect(loud(6.7)).toBeGreaterThan(0.4); // no fade in between
  expect(loud(13.9)).toBeLessThan(loud(6.7) * 0.5);
});

// Scenarios: Watch on the whole screen, Controls out of the way, Space bar
test('the preview fills the screen', async ({ page }) => {
  await project(page, 5);
  const viewer = page.getByTestId('viewer');
  const preview = page.getByTestId('preview');
  const width = async () => (await preview.boundingBox())!.width;
  const inside = await width();
  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid'))).toBe('viewer');
  const [w, h] = await page.evaluate(() => [innerWidth, innerHeight] as const);
  await expect.poll(async () => Math.abs((await width()) - Math.min(w, (h * 16) / 9))).toBeLessThan(3);
  await expect.poll(() => preview.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(inside * 1.2);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(1); // still playing
  await shot(page, 'full-screen');
  await expect(viewer).toHaveClass(/idle/, { timeout: 10_000 });
  await page.mouse.move(300, 300);
  await expect(viewer).not.toHaveClass(/idle/);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.getByLabel('Timeline')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(viewer).not.toHaveClass(/full/);
  await expect.poll(async () => Math.abs((await width()) - inside)).toBeLessThan(3);
  await preview.dblclick();
  await expect(viewer).toHaveClass(/full/);
  await page.keyboard.press('Escape');
  await expect(viewer).not.toHaveClass(/full/);
});

// Scenario: Browser without full screen
test('without full screen in the browser, the preview fills the window', async ({ page }) => {
  await page.addInitScript(() => Object.assign(Element.prototype, { requestFullscreen: undefined }));
  await project(page, 5);
  await page.getByRole('button', { name: 'Full screen', exact: true }).click();
  const size = page.viewportSize()!;
  expect(await page.getByTestId('viewer').boundingBox()).toMatchObject({ x: 0, y: 0, width: size.width, height: size.height });
  await page.getByRole('button', { name: 'Leave full screen' }).click();
  await expect(page.getByTestId('viewer')).not.toHaveClass(/full/);
});

// Scenarios: Close a section, Led to a closed section
test('sections close, say what is chosen, and stay closed', async ({ page }) => {
  await project(page, 5);
  const section = (name: string) => page.getByRole('region', { name, exact: true });
  const heading = (name: string) => section(name).getByRole('button', { expanded: true }).first();
  for (const name of ['Photos', 'Template', 'Title and outro', 'Pace and music']) await heading(name).click();
  await expect(section('Photos')).toHaveText(/Your photos\s+5 photos$/i, { useInnerText: true });
  await expect(section('Template')).toHaveText(/Template\s+Collage Plane$/i, { useInnerText: true });
  await expect(section('Title and outro')).toHaveText(/None$/, { useInnerText: true });
  await expect(page.getByRole('button', { name: 'Add photos…' })).toHaveCount(0);
  await shot(page, 'closed');

  // By keyboard, and remembered.
  const template = section('Template').getByRole('button', { name: /Template/ });
  await template.press('Enter');
  await expect(page.getByRole('button', { name: /^Flock/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^Open / }).click();
  await expect(template).toHaveAttribute('aria-expanded', 'true');
  await expect(section('Photos').getByRole('button')).toHaveAttribute('aria-expanded', 'false');

  // A warning leads to the photos.
  await section('Pace and music').getByRole('button', { name: /Pace and music/ }).click();
  await page.getByLabel('Time on each photo in seconds').fill('10');
  await page.getByLabel('Video length in seconds').fill('15');
  await page.getByRole('button', { name: 'Remove some photos' }).click();
  await expect(page.getByRole('button', { name: 'Add photos…' })).toBeVisible();
});
