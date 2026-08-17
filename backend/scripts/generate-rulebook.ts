/**
 * Generate docs/RULEBOOK.md from the published rule-set data. The SAME generator powers the
 * `/rules` page, so the rulebook and the platform can never disagree. Run: `npm run rulebook`.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'fs';
import * as path from 'path';
import { AppModule } from '../src/app.module';
import { ProgramsService } from '../src/modules/programs/programs.service';
import { rulebookToMarkdown } from '../src/modules/rules-engine/rulebook';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    const programs = await app.get(ProgramsService).getRulebook();
    const md = rulebookToMarkdown(programs);
    const out = path.resolve(__dirname, '../../docs/RULEBOOK.md');
    writeFileSync(out, md, 'utf8');
    console.log(`✓ Wrote ${programs.length} program(s) to docs/RULEBOOK.md`);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
