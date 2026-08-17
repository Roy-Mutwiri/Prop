import { Injectable } from '@nestjs/common';
import { KycDocumentType, KycStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PayoutService } from '../payouts/payout.service';

/**
 * KYC — gated at first payout, not signup. Demo note: documents are recorded as metadata (type +
 * storageKey placeholder); real file bytes + short-lived signed URLs are a P7 hardening item.
 */
@Injectable()
export class KycService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payouts: PayoutService,
  ) {}

  async submit(userId: string, input: { legalName: string; dateOfBirth?: string; documents: KycDocumentType[] }) {
    await this.prisma.kycProfile.upsert({
      where: { userId },
      update: { status: 'PENDING', legalName: input.legalName, dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null },
      create: { userId, status: 'PENDING', legalName: input.legalName, dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null },
    });
    // Replace any prior document set.
    await this.prisma.kycDocument.deleteMany({ where: { userId } });
    for (const type of input.documents) {
      await this.prisma.kycDocument.create({ data: { userId, type, storageKey: `kyc/${userId}/${type.toLowerCase()}`, status: 'PENDING' } });
    }
    await this.audit.write({ actorId: userId, action: 'kyc.submit', targetType: 'user', targetId: userId });
    return { status: 'PENDING' as const };
  }

  async status(userId: string) {
    const profile = await this.prisma.kycProfile.findUnique({ where: { userId } });
    const documents = await this.prisma.kycDocument.findMany({ where: { userId }, select: { type: true, status: true } });
    return { status: profile?.status ?? 'NONE', legalName: profile?.legalName ?? null, documents };
  }

  async listPending() {
    return this.prisma.kycProfile.findMany({
      where: { status: 'PENDING' },
      include: { user: { select: { email: true } } },
      orderBy: { updatedAt: 'asc' },
    });
  }

  /** Admin review. On APPROVED, release any payouts waiting on KYC. */
  async review(userId: string, decision: KycStatus, note: string | undefined, reviewerId: string) {
    await this.prisma.kycProfile.update({ where: { userId }, data: { status: decision, reviewedBy: reviewerId, reviewedAt: new Date(), reviewNote: note ?? null } });
    await this.prisma.kycDocument.updateMany({ where: { userId }, data: { status: decision, reviewedBy: reviewerId, reviewedAt: new Date() } });
    if (decision === 'APPROVED') await this.payouts.onKycApproved(userId);
    await this.audit.write({ actorId: reviewerId, action: `kyc.${decision.toLowerCase()}`, targetType: 'user', targetId: userId, metadata: { note } });
    return { status: decision };
  }
}
