/**
 * Writes the seeded synthetic catalog to fixtures/data. Run with `pnpm fixtures:generate`.
 * The output is committed; a test fails if it drifts from what this script would write.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogSchema } from '@stopover/contracts';
import { generateCatalog, serializeCatalog } from './src/generator.js';

const catalog = catalogSchema.parse(generateCatalog());
const dataDir = fileURLToPath(new URL('./data/', import.meta.url));
mkdirSync(dataDir, { recursive: true });
for (const [file, contents] of Object.entries(serializeCatalog(catalog))) {
  writeFileSync(`${dataDir}${file}`, contents);
}
console.log(
  `Wrote ${catalog.destinations.length} destinations, ${catalog.accommodations.length} stays, ` +
    `${catalog.roomTypes.length} room types and ${catalog.reviews.length} reviews to fixtures/data/`,
);
