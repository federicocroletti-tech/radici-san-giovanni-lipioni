import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const requiredFlows = [
  'audio-guide',
  'chatbot-sources',
  'explore-discovery',
  'itinerary-progress',
  'offline-download',
  'pdf-export',
];
const testFiles = (await readdir('e2e')).filter((file) => file.endsWith('.spec.ts'));
const testSources = await Promise.all(
  testFiles.map((file) => readFile(join('e2e', file), 'utf8')),
);
const declaredFlows = new Set(
  testSources.flatMap((source) =>
    [...source.matchAll(/@critical-flow:([a-z0-9-]+)/g)].map((match) => match[1]),
  ),
);
const missingFlows = requiredFlows.filter((flow) => !declaredFlows.has(flow));

if (missingFlows.length > 0) {
  console.error(`Missing critical Playwright flows: ${missingFlows.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`Critical Playwright flow coverage: ${requiredFlows.length}/${requiredFlows.length}`);
}
