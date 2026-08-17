import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod/zod-validation.pipe';
import { SessionGuard } from '../auth/session.guard';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser, Roles } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { AdminService } from './admin.service';
import { PayoutService } from '../payouts/payout.service';
import { KycService } from '../kyc/kyc.service';
import { FraudService } from '../fraud/fraud.service';

const STAFF = ['SUPPORT', 'RISK', 'COMPLIANCE', 'PAYMENTS', 'ADMIN'] as const;

@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles(...STAFF)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly payouts: PayoutService,
    private readonly kyc: KycService,
    private readonly fraud: FraudService,
  ) {}

  // ── Payout queue (maker-checker) ──
  @Get('payouts') payoutQueue() { return this.admin.payoutQueue(); }
  @Get('payouts/:id/preview') preview(@Param('id') id: string) { return this.payouts.ledgerPreview(id); }
  @Post('payouts/:id/prepare') @Roles('PAYMENTS', 'ADMIN') prepare(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.payouts.prepare(id, u.id); }
  @Post('payouts/:id/approve') @Roles('COMPLIANCE', 'ADMIN') approve(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.payouts.approve(id, u.id); }
  @Post('payouts/:id/execute') @Roles('PAYMENTS', 'ADMIN') execute(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.payouts.execute(id, u.id); }
  @Post('payouts/:id/reject') @Roles('COMPLIANCE', 'PAYMENTS', 'ADMIN') reject(@CurrentUser() u: AuthedUser, @Param('id') id: string, @Body(new ZodValidationPipe(z.object({ note: z.string().min(1) }))) b: { note: string }) { return this.payouts.reject(id, u.id, b.note); }

  // ── KYC ──
  @Get('kyc') @Roles('COMPLIANCE', 'ADMIN') kycQueue() { return this.kyc.listPending(); }
  @Post('kyc/:userId/review') @Roles('COMPLIANCE', 'ADMIN') kycReview(@CurrentUser() u: AuthedUser, @Param('userId') userId: string, @Body(new ZodValidationPipe(z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().optional() }))) b: { decision: 'APPROVED' | 'REJECTED'; note?: string }) { return this.kyc.review(userId, b.decision, b.note, u.id); }

  // ── Breach review + dual-approval override ──
  @Get('breaches') @Roles('RISK', 'ADMIN') breaches() { return this.admin.breaches(); }
  @Get('overrides') @Roles('RISK', 'ADMIN') overrides() { return this.admin.overrides(); }
  @Post('breaches/:id/override') @Roles('RISK', 'ADMIN') requestOverride(@CurrentUser() u: AuthedUser, @Param('id') id: string, @Body(new ZodValidationPipe(z.object({ reason: z.string().min(3) }))) b: { reason: string }) { return this.admin.requestOverride(id, b.reason, u.id); }
  @Post('overrides/:id/approve') @Roles('RISK', 'ADMIN') approveOverride(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.admin.approveOverride(id, u.id); }

  // ── Fraud desk ──
  @Get('fraud') @Roles('RISK', 'ADMIN') fraudQueue(@Query('status') status?: 'OPEN' | 'REVIEWING' | 'DISMISSED' | 'ACTIONED') { return this.fraud.list(status); }
  @Post('fraud/scan') @Roles('RISK', 'ADMIN') fraudScan(@CurrentUser() u: AuthedUser) { return this.fraud.runScan(u.id); }
  @Post('fraud/:id/review') @Roles('RISK', 'ADMIN') fraudReview(@CurrentUser() u: AuthedUser, @Param('id') id: string, @Body(new ZodValidationPipe(z.object({ decision: z.enum(['DISMISSED', 'ACTIONED']) }))) b: { decision: 'DISMISSED' | 'ACTIONED' }) { return this.fraud.review(id, b.decision, u.id); }

  // ── Finance ──
  @Get('finance/accounts') @Roles('PAYMENTS', 'COMPLIANCE', 'ADMIN') financeAccounts() { return this.admin.ledgerAccounts(); }
  @Get('finance/entries') @Roles('PAYMENTS', 'COMPLIANCE', 'ADMIN') financeEntries(@Query('limit') limit?: string) { return this.admin.ledgerEntries(limit ? Number(limit) : 100); }
  @Get('finance/revenue') @Roles('PAYMENTS', 'COMPLIANCE', 'ADMIN') financeRevenue() { return this.admin.revenueSummary(); }

  // ── Audit ──
  @Get('audit') @Roles('COMPLIANCE', 'ADMIN') auditLog(@Query('action') action?: string) { return this.admin.audit_(action); }

  // ── Evaluations ──
  @Get('evaluations') searchEval(@Query('q') q?: string) { return this.admin.searchEvalAccounts(q); }
  @Get('evaluations/:id/timeline') evalTimeline(@Param('id') id: string) { return this.admin.evalTimeline(id); }
  @Post('evaluations/:id/transition') @Roles('RISK', 'ADMIN') transitionEval(@CurrentUser() u: AuthedUser, @Param('id') id: string, @Body(new ZodValidationPipe(z.object({ to: z.string(), reason: z.string().min(1) }))) b: { to: string; reason: string }) { return this.admin.transitionEval(id, b.to as never, b.reason, u.id); }

  // ── Affiliates / coupons ──
  @Get('affiliates') @Roles('PAYMENTS', 'ADMIN') affiliates() { return this.admin.affiliates(); }
  @Post('affiliates/:id/approve') @Roles('PAYMENTS', 'ADMIN') approveAffiliate(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.admin.approveAffiliate(id, u.id); }
  @Post('affiliates/:id/pay') @Roles('PAYMENTS', 'ADMIN') payAffiliate(@CurrentUser() u: AuthedUser, @Param('id') id: string) { return this.admin.payAffiliate(id, u.id); }
  @Get('coupons') @Roles('PAYMENTS', 'ADMIN') coupons() { return this.admin.coupons(); }
  @Post('coupons') @Roles('PAYMENTS', 'ADMIN') createCoupon(@CurrentUser() u: AuthedUser, @Body(new ZodValidationPipe(z.object({ code: z.string().min(2), kind: z.enum(['PERCENT', 'FIXED']), value: z.number().int().positive() }))) b: { code: string; kind: 'PERCENT' | 'FIXED'; value: number }) { return this.admin.createCoupon(b.code, b.kind, b.value, u.id); }
  @Post('coupons/:id/toggle') @Roles('PAYMENTS', 'ADMIN') toggleCoupon(@CurrentUser() u: AuthedUser, @Param('id') id: string, @Body(new ZodValidationPipe(z.object({ active: z.boolean() }))) b: { active: boolean }) { return this.admin.toggleCoupon(id, b.active, u.id); }
}
