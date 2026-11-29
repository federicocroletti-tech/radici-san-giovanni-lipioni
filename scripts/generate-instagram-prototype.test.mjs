import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { buildInstagramPrototype } from './generate-instagram-prototype.mjs';

test('generates review-only carousels from three places, a story and an itinerary', async () => {
  const outputDirectory = await mkdtemp(join(tmpdir(), 'radici-instagram-'));
  try {
    const manifest = await buildInstagramPrototype({ outputDirectory });
    assert.equal(manifest.items.length, 5);
    assert.equal(manifest.items.filter((item) => item.type === 'place').length, 3);
    assert.equal(manifest.items.filter((item) => item.type === 'story').length, 1);
    assert.equal(manifest.items.filter((item) => item.type === 'itinerary').length, 1);
    assert.equal(manifest.automaticPublishingEnabled, false);
    assert.equal(manifest.profile.handle, null);
    assert.equal(manifest.profile.verified, false);
    assert.ok(manifest.releaseBlockers.some((blocker) => blocker.includes('handle')));
    assert.ok(manifest.items.every((item) => item.approvalStatus === 'draft'));
    assert.ok(manifest.items.every((item) => item.humanApprovalRequired));
    assert.ok(manifest.items.every((item) => item.publication.enabled === false));
    assert.ok(
      manifest.items.every((item) => item.targetUrl.includes('utm_source=instagram')),
    );

    const place = manifest.items.find((item) => item.contentId === 'centro-storico');
    assert.ok(place.targetUrl.includes('place=centro-storico'));
    assert.equal(place.imageRightsStatus, 'rights-documented');
    assert.equal(place.imageDerivativeLicense, 'CC BY-SA 3.0');
    assert.ok(place.caption.includes('commons.wikimedia.org'));
    assert.ok(place.blockers.some((blocker) => blocker.includes('non verificato')));

    const story = manifest.items.find((item) => item.type === 'story');
    assert.equal(story.isMock, true);
    assert.ok(story.blockers.some((blocker) => blocker.includes('mock')));
    const itinerary = manifest.items.find((item) => item.type === 'itinerary');
    assert.equal(itinerary.verificationStatus, 'unverified');
    assert.ok(itinerary.blockers.some((blocker) => blocker.includes('verificato sul posto')));

    for (const item of manifest.items) {
      for (const file of item.slideFiles) {
        const slidePath = resolve(process.cwd(), file);
        const image = await sharp(slidePath).metadata();
        assert.equal(image.format, 'png');
        assert.equal(image.width, 1080);
        assert.equal(image.height, 1350);
        const stats = await sharp(slidePath).stats();
        assert.ok(stats.channels.some((channel) => channel.stdev > 0));
        const warning = await sharp(slidePath)
          .extract({ left: 75, top: 1160, width: 850, height: 85 })
          .removeAlpha()
          .raw()
          .toBuffer();
        let hasDraftWarning = false;
        for (let index = 0; index < warning.length; index += 3) {
          if (warning[index] > warning[index + 1] * 1.6 && warning[index] > warning[index + 2] * 1.6) {
            hasDraftWarning = true;
            break;
          }
        }
        assert.ok(hasDraftWarning, `${file} must visibly carry the draft watermark`);
      }
    }
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});
