import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultOutputDirectory = join(
  projectDirectory,
  'social',
  'instagram',
  'prototype',
  'generated',
);
const palette = {
  background: '#faf7f0',
  surface: '#ffffff',
  earth: '#8a5a32',
  green: '#2f6f4e',
  text: '#1f2933',
  muted: '#5f6b6d',
  accent: '#c47c2c',
  warning: '#8d2f24',
};
const width = 1080;
const height = 1350;
const margin = 80;

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapText(value, maxCharacters) {
  const words = String(value).trim().split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxCharacters && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function textSvg(value, x, y, options = {}) {
  const {
    size = 40,
    color = palette.text,
    weight = 400,
    maxCharacters = Math.floor(52 * 40 / size),
    lineHeight = Math.round(size * 1.35),
    maxLines = 6,
  } = options;
  const lines = wrapText(value, maxCharacters).slice(0, maxLines);
  const tspans = lines
    .map(
      (line, index) =>
        `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join('');
  return `<text x="${x}" y="${y}" fill="${color}" font-family="Aptos, 'Segoe UI', sans-serif" font-size="${size}" font-weight="${weight}">${tspans}</text>`;
}

function slideSvg({ title, body, eyebrow, page, imageCredit }) {
  const sections = [
    textSvg('RADICI · IL PAESE, LUOGO PER LUOGO', margin, 120, {
      size: 25,
      color: palette.earth,
      weight: 700,
      maxCharacters: 62,
      maxLines: 1,
    }),
    textSvg(eyebrow.toUpperCase(), margin, 205, {
      size: 23,
      color: palette.green,
      weight: 700,
      maxCharacters: 70,
      maxLines: 1,
    }),
    textSvg(title, margin, 290, {
      size: 58,
      color: palette.earth,
      weight: 700,
      maxCharacters: 27,
      lineHeight: 68,
      maxLines: 3,
    }),
    textSvg(body, margin, 420, {
      size: 38,
      maxCharacters: 43,
      lineHeight: 55,
      maxLines: 8,
    }),
    imageCredit
      ? textSvg(imageCredit, margin, 1040, {
          size: 22,
          color: palette.muted,
          maxCharacters: 68,
          maxLines: 2,
        })
      : '',
    textSvg('BOZZA · NON PUBBLICARE', margin, 1195, {
      size: 34,
      color: palette.warning,
      weight: 700,
      maxCharacters: 42,
      maxLines: 1,
    }),
    textSvg('Revisione umana e diritti da completare', margin, 1245, {
      size: 21,
      color: palette.muted,
      maxCharacters: 60,
      maxLines: 1,
    }),
    textSvg(page, 930, 1300, {
      size: 22,
      color: palette.earth,
      weight: 700,
      maxCharacters: 8,
      maxLines: 1,
    }),
  ].join('');

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="100%" height="100%" fill="${palette.background}"/>
      <rect x="34" y="34" width="1012" height="1282" rx="18" fill="none" stroke="${palette.earth}" stroke-opacity=".35" stroke-width="2"/>
      <rect x="34" y="34" width="1012" height="14" fill="${palette.green}"/>
      ${sections}
    </svg>`,
  );
}

function sourceBlockers(place, imageRights) {
  const blockers = [];
  if (place.sourceStatus !== 'verified' || place.isVerifiedContent !== true) {
    blockers.push('Contenuto del luogo non verificato con fonti editoriali.');
  }
  if (place.editorialStatus !== 'published') {
    blockers.push('Scheda app non marcata come pubblicata.');
  }
  if (place.coordinateStatus !== 'field-verified') {
    blockers.push('Coordinate non verificate sul posto.');
  }
  if (imageRights?.status !== 'rights-documented') {
    blockers.push('Diritti dell’immagine della scheda non documentati; immagine esclusa.');
  }
  blockers.push('Diritti/provenienza del logo non documentati; usato solo il wordmark.');
  return blockers;
}

function makeTrackedUrl(baseUrl, path, campaignId, contentId, query = {}) {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  url.searchParams.set('utm_source', 'instagram');
  url.searchParams.set('utm_medium', 'social');
  url.searchParams.set('utm_campaign', campaignId);
  url.searchParams.set('utm_content', contentId);
  return url.toString();
}

async function loadJson(dataDirectory, filename) {
  const contents = await readFile(join(dataDirectory, filename), 'utf8');
  return { data: JSON.parse(contents), hash: sha256(contents) };
}

async function renderSlides(item, outputDirectory, imagesDirectory, rootDirectory) {
  const slideFiles = [];
  const photo = item.imagePath && item.imageRights?.status === 'rights-documented'
    ? resolve(rootDirectory, 'src', item.imagePath)
    : null;
  const expectedImageRoot = resolve(imagesDirectory);
  if (photo) {
    const relativeImagePath = relative(expectedImageRoot, photo);
    if (relativeImagePath.startsWith(`..${sep}`) || relativeImagePath === '..') {
      throw new Error(`Image source must remain in src/assets/images: ${item.imagePath}`);
    }
  }

  for (let index = 0; index < item.slides.length; index += 1) {
    const slide = item.slides[index];
    const fileName = `${item.id}-${String(index + 1).padStart(2, '0')}.png`;
    const target = join(outputDirectory, fileName);
    const pipeline = sharp(slideSvg({ ...slide, page: `${index + 1}/${item.slides.length}` }));
    if (index === 0 && photo) {
      const photoBuffer = await sharp(photo)
        .resize(920, 420, { fit: 'cover', position: 'centre' })
        .jpeg({ quality: 86 })
        .toBuffer();
      pipeline.composite([{ input: photoBuffer, left: margin, top: 555 }]);
    }
    await pipeline.png().toFile(target);
    slideFiles.push(relative(rootDirectory, target).replaceAll('\\', '/'));
  }
  return slideFiles;
}

export async function buildInstagramPrototype({
  rootDirectory = projectDirectory,
  outputDirectory = defaultOutputDirectory,
} = {}) {
  const root = resolve(rootDirectory);
  const dataDirectory = join(root, 'src', 'assets', 'data');
  const configPath = join(root, 'social', 'instagram', 'prototype', 'source.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const [placesFile, storiesFile, itinerariesFile, imageAssetsFile] = await Promise.all([
    loadJson(dataDirectory, 'places.json'),
    loadJson(dataDirectory, 'stories.json'),
    loadJson(dataDirectory, 'itineraries.json'),
    loadJson(dataDirectory, 'image-assets.json'),
  ]);
  const imagesByPath = new Map(imageAssetsFile.data.map((asset) => [asset.path, asset]));
  const placesById = new Map(placesFile.data.map((place) => [place.id, place]));
  const storiesById = new Map(storiesFile.data.map((story) => [story.id, story]));
  const itinerariesById = new Map(itinerariesFile.data.map((itinerary) => [itinerary.id, itinerary]));
  const output = resolve(outputDirectory);
  const imagesDirectory = join(root, 'src', 'assets', 'images');
  await mkdir(output, { recursive: true });

  const items = [];
  for (const placeId of config.placeIds) {
    const place = placesById.get(placeId);
    if (!place) throw new Error(`Place ID not found in places.json: ${placeId}`);
    const imageRights = imagesByPath.get(place.image);
    const title = place.name[config.locale];
    const imageAttribution = imageRights?.status === 'rights-documented'
      ? `\n\nImmagine: ${imageRights.attribution}. Ritaglio per il layout social; adattamento distribuito con ${imageRights.license}.`
      : '';
    const caption = `${title}: ${place.shortDescription[config.locale]}\n\nBozza tratta dalla scheda app, ancora in verifica. Non pubblicare prima dell’approvazione. Link in bio.${imageAttribution}`;
    const targetUrl = makeTrackedUrl(
      config.baseUrl,
      '/esplora',
      config.campaignId,
      place.id,
      { place: place.id },
    );
    const credit = imageRights?.status === 'rights-documented'
      ? `${imageRights.attribution}. Ritaglio per il layout social.`
      : '';
    const item = {
      id: `place-${place.id}`,
      contentId: place.id,
      type: 'place',
      title,
      sourceRef: `src/assets/data/places.json#${place.id}`,
      sourceSha256: placesFile.hash,
      sourceStatus: place.sourceStatus ?? 'missing',
      sourceImage: place.image,
      imageRightsStatus: imageRights?.status ?? 'missing',
      imageRights: imageRights ?? null,
      imageDerivativeLicense: imageRights?.status === 'rights-documented' ? imageRights.license : null,
      imagePath: imageRights?.status === 'rights-documented' ? place.image : null,
      caption,
      targetUrl,
      approvalStatus: 'draft',
      humanApprovalRequired: true,
      publication: { enabled: false, permalink: null },
      blockers: sourceBlockers(place, imageRights),
      slides: [
        {
          eyebrow: 'Scheda luogo',
          title,
          body: place.shortDescription[config.locale],
          imageCredit: credit,
        },
        {
          eyebrow: 'Dalla scheda app · testo da verificare',
          title: 'Descrizione',
          body: place.description[config.locale],
        },
        {
          eyebrow: 'CTA · link tracciato',
          title: 'Esplora il luogo',
          body: 'Apri la mappa e consulta la scheda completa. Link in bio.',
        },
      ],
    };
    item.slideFiles = await renderSlides(item, output, imagesDirectory, root);
    delete item.slides;
    items.push(item);
  }

  const story = storiesById.get(config.storyId);
  if (!story) throw new Error(`Story ID not found in stories.json: ${config.storyId}`);
  const storyBlockers = [];
  if (story.isMock) storyBlockers.push('Racconto dimostrativo/mock: non è una testimonianza reale.');
  if (story.sourceStatus !== 'verified') storyBlockers.push('Fonti del racconto non verificate.');
  if (story.consent?.status !== 'documented') storyBlockers.push('Manca il consenso documentato per la pubblicazione social.');
  storyBlockers.push('Diritti/provenienza del logo non documentati; usato solo il wordmark.');
  const storyItem = {
    id: `story-${story.id}`,
    contentId: story.id,
    type: 'story',
    title: story.title[config.locale],
    sourceRef: `src/assets/data/stories.json#${story.id}`,
    sourceSha256: storiesFile.hash,
    sourceStatus: story.sourceStatus ?? 'missing',
    isMock: story.isMock,
    caption: `${story.title[config.locale]}\n\n${story.excerpt[config.locale]}\n\nContenuto dimostrativo: non è un ricordo reale. Non pubblicare come testimonianza.`,
    targetUrl: makeTrackedUrl(config.baseUrl, '/racconti', config.campaignId, story.id),
    approvalStatus: 'draft',
    humanApprovalRequired: true,
    publication: { enabled: false, permalink: null },
    blockers: storyBlockers,
    slides: [
      {
        eyebrow: 'Racconto app · contenuto dimostrativo',
        title: story.title[config.locale],
        body: story.excerpt[config.locale],
      },
    ],
  };
  storyItem.slideFiles = await renderSlides(storyItem, output, imagesDirectory, root);
  delete storyItem.slides;
  items.push(storyItem);

  const itinerary = itinerariesById.get(config.itineraryId);
  if (!itinerary) throw new Error(`Itinerary ID not found in itineraries.json: ${config.itineraryId}`);
  const itineraryBlockers = [];
  if (itinerary.verificationStatus !== 'field-verified') {
    itineraryBlockers.push('Itinerario non verificato sul posto.');
  }
  itineraryBlockers.push('Accessibilità, tempi e condizioni delle tappe richiedono verifica sul posto.');
  itineraryBlockers.push('Diritti/provenienza del logo non documentati; usato solo il wordmark.');
  const stops = itinerary.placeIds.map((id) => placesById.get(id)?.name[config.locale] ?? id);
  const itineraryItem = {
    id: `itinerary-${itinerary.id}`,
    contentId: itinerary.id,
    type: 'itinerary',
    title: itinerary.title[config.locale],
    sourceRef: `src/assets/data/itineraries.json#${itinerary.id}`,
    sourceSha256: itinerariesFile.hash,
    verificationStatus: itinerary.verificationStatus,
    stopIds: itinerary.placeIds,
    caption: `${itinerary.title[config.locale]}\n\n${itinerary.shortDescription[config.locale]}\n\nPercorso non verificato sul posto: verifica tappe, tempi e accessibilità prima della visita. Non pubblicare prima dell’approvazione.`,
    targetUrl: makeTrackedUrl(config.baseUrl, '/itinerari', config.campaignId, itinerary.id),
    approvalStatus: 'draft',
    humanApprovalRequired: true,
    publication: { enabled: false, permalink: null },
    blockers: itineraryBlockers,
    slides: [
      {
        eyebrow: 'Itinerario app · da verificare sul posto',
        title: itinerary.title[config.locale],
        body: itinerary.shortDescription[config.locale],
      },
      {
        eyebrow: 'Tappe derivate da placeIds',
        title: 'Il percorso',
        body: stops.map((stop, index) => `${index + 1}. ${stop}`).join('\n'),
      },
      {
        eyebrow: 'Nota di verifica',
        title: 'Prima di partire',
        body: itinerary.description[config.locale],
      },
      {
        eyebrow: 'CTA · link tracciato',
        title: 'Apri gli itinerari',
        body: 'Consulta il percorso nell’app. Verifica le condizioni sul posto.',
      },
    ],
  };
  itineraryItem.slideFiles = await renderSlides(itineraryItem, output, imagesDirectory, root);
  delete itineraryItem.slides;
  items.push(itineraryItem);

  const manifest = {
    campaignId: config.campaignId,
    generatedAt: new Date().toISOString(),
    baseUrl: config.baseUrl,
    locale: config.locale,
    profile: {
      handle: config.instagramHandle ?? null,
      verified: Boolean(config.instagramHandle),
    },
    releaseBlockers: config.instagramHandle
      ? []
      : ['Confermare handle e titolarità del profilo Instagram prima della pubblicazione.'],
    sources: {
      places: { path: 'src/assets/data/places.json', sha256: placesFile.hash },
      stories: { path: 'src/assets/data/stories.json', sha256: storiesFile.hash },
      itineraries: { path: 'src/assets/data/itineraries.json', sha256: itinerariesFile.hash },
      imageAssets: { path: 'src/assets/data/image-assets.json', sha256: imageAssetsFile.hash },
    },
    automaticPublishingEnabled: false,
    items,
  };
  await writeFile(join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const outputArgumentIndex = process.argv.indexOf('--output');
  const outputDirectory =
    outputArgumentIndex >= 0
      ? resolve(process.argv[outputArgumentIndex + 1])
      : defaultOutputDirectory;
  buildInstagramPrototype({ outputDirectory })
    .then((manifest) => {
      const slideCount = manifest.items.reduce((total, item) => total + item.slideFiles.length, 0);
      console.log(
        `Generated ${manifest.items.length} draft items and ${slideCount} slides. Automatic publishing is disabled.`,
      );
    })
    .catch((error) => {
      console.error(`Instagram prototype generation failed: ${error.message}`);
      process.exitCode = 1;
    });
}
