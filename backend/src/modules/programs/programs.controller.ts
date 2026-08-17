import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod/zod-validation.pipe';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/decorators';
import { ProgramsService } from './programs.service';

const publishSchema = z.object({ rules: z.array(z.any()).min(1) });

/** Public program catalogue + generated rulebook; admin-only rule-set publishing. */
@Controller()
export class ProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  // ── Public (marketing) ──
  @Get('programs')
  async list() {
    const programs = await this.programs.listPrograms();
    return {
      programs: programs.map((p) => ({
        slug: p.slug,
        name: p.name,
        assetClass: p.assetClass,
        accountSize: Number(p.accountSize),
        currency: p.currency,
        model: p.model,
        feeMinor: p.priceMinor,
        feeCurrency: p.priceCurrency,
        profitSplitPct: p.profitSplitPct,
        dayBoundaryTz: p.dayBoundaryTz,
        phases: p.phases.map((ph) => ({ index: ph.index, kind: ph.kind, label: ph.label })),
      })),
    };
  }

  /** The full generated rulebook — structured, so `/rules` renders from data (not hand-written). */
  @Get('rules')
  async rules() {
    return { programs: await this.programs.getRulebook() };
  }

  @Get('programs/:slug')
  detail(@Param('slug') slug: string) {
    return this.programs.getRulebookForProgram(slug);
  }

  // ── Admin (rule-set publishing — append-only, creates a new version) ──
  @Post('programs/:id/rulesets')
  @UseGuards(SessionGuard, RolesGuard)
  @Roles('ADMIN')
  async publish(@Param('id') id: string, @Body(new ZodValidationPipe(publishSchema)) body: { rules: unknown[] }) {
    return this.programs.publishRuleSet(id, body);
  }
}
