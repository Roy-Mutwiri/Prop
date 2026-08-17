import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Program, ProgramPhase } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ruleSetHash } from '../rules-engine/canonical';
import { parseRuleSet, RuleSetDoc } from '../rules-engine/rule-set.schema';
import { buildRulebookProgram, ProgramInput, RulebookProgram } from '../rules-engine/rulebook';

type ProgramWithPhases = Program & { phases: ProgramPhase[] };

@Injectable()
export class ProgramsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active programs (marketing grid), with phases, ordered for display. */
  listPrograms(): Promise<ProgramWithPhases[]> {
    return this.prisma.program.findMany({
      where: { active: true },
      include: { phases: { orderBy: { index: 'asc' } } },
      orderBy: [{ assetClass: 'asc' }, { sortOrder: 'asc' }, { accountSize: 'asc' }],
    });
  }

  async getProgramBySlug(slug: string): Promise<ProgramWithPhases> {
    const program = await this.prisma.program.findUnique({
      where: { slug },
      include: { phases: { orderBy: { index: 'asc' } } },
    });
    if (!program) throw new NotFoundException({ code: 'program_not_found', message: `No program "${slug}".` });
    return program;
  }

  /** The latest published rule-set version for a program (what new purchases pin to). */
  async latestRuleSet(programId: string) {
    return this.prisma.ruleSet.findFirst({
      where: { programId },
      orderBy: { version: 'desc' },
    });
  }

  /** Build the full structured rulebook for all active programs (the `/rules` page + docs source). */
  async getRulebook(): Promise<RulebookProgram[]> {
    const programs = await this.listPrograms();
    const out: RulebookProgram[] = [];
    for (const program of programs) {
      const rs = await this.latestRuleSet(program.id);
      if (!rs) continue; // a program with no published ruleset is not shown
      const doc = parseRuleSet(rs.rulesJson);
      out.push(buildRulebookProgram(toProgramInput(program), doc, rs.version, rs.hash));
    }
    return out;
  }

  async getRulebookForProgram(slug: string): Promise<RulebookProgram> {
    const program = await this.getProgramBySlug(slug);
    const rs = await this.latestRuleSet(program.id);
    if (!rs) throw new NotFoundException({ code: 'ruleset_not_found', message: `No published ruleset for "${slug}".` });
    const doc = parseRuleSet(rs.rulesJson);
    return buildRulebookProgram(toProgramInput(program), doc, rs.version, rs.hash);
  }

  /**
   * Publish a NEW rule-set version for a program (append-only — never mutates an existing version).
   * Validates the document against the shared zod schema and stores the canonical sha-256 hash.
   * The DB trigger (prisma/sql/ruleset_immutability.sql) blocks any UPDATE/DELETE of published rows.
   */
  async publishRuleSet(programId: string, rulesJson: unknown, tx?: Prisma.TransactionClient): Promise<{ version: number; hash: string }> {
    const client = tx ?? this.prisma;
    let doc: RuleSetDoc;
    try {
      doc = parseRuleSet(rulesJson);
    } catch (e) {
      throw new BadRequestException({ code: 'invalid_ruleset', message: (e as Error).message });
    }
    const program = await client.program.findUnique({ where: { id: programId } });
    if (!program) throw new NotFoundException({ code: 'program_not_found', message: 'Unknown program.' });

    const last = await client.ruleSet.findFirst({ where: { programId }, orderBy: { version: 'desc' } });
    const version = (last?.version ?? 0) + 1;
    const hash = ruleSetHash(doc);
    await client.ruleSet.create({
      data: { programId, version, rulesJson: doc as unknown as Prisma.InputJsonValue, hash },
    });
    return { version, hash };
  }
}

function toProgramInput(program: ProgramWithPhases): ProgramInput {
  return {
    slug: program.slug,
    name: program.name,
    assetClass: program.assetClass,
    accountSize: Number(program.accountSize),
    currency: program.currency,
    priceMinor: program.priceMinor,
    priceCurrency: program.priceCurrency,
    model: program.model,
    profitSplitPct: program.profitSplitPct,
    dayBoundaryTz: program.dayBoundaryTz,
    phases: program.phases.map((p) => ({ index: p.index, kind: p.kind, label: p.label })),
  };
}
