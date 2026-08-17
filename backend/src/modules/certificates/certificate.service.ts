import { Injectable, NotFoundException } from '@nestjs/common';
import { CertificateType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { money } from '../../common/money/decimal';

const TITLE: Record<CertificateType, string> = {
  FUNDED: 'Certificate of Funding',
  PHASE_PASS: 'Certificate of Achievement',
  PAYOUT: 'Certificate of Payout',
};

/** Shareable certificates (per phase-pass / funded / payout), generated server-side as SVG. */
@Injectable()
export class CertificateService {
  constructor(private readonly prisma: PrismaService) {}

  private async load(shareId: string) {
    const cert = await this.prisma.certificate.findUnique({
      where: { shareId },
      include: { user: { select: { firstName: true, lastName: true, email: true } }, evalAccount: { include: { program: { select: { name: true, currency: true } } } } },
    });
    if (!cert) throw new NotFoundException({ code: 'certificate_not_found', message: 'Certificate not found.' });
    return cert;
  }

  private holderName(u: { firstName: string | null; lastName: string | null; email: string }): string {
    const n = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
    return n || u.email.split('@')[0];
  }

  private subtitle(cert: Awaited<ReturnType<CertificateService['load']>>): string {
    const program = cert.evalAccount?.program?.name ?? 'Aurum Funded';
    const details = (cert.detailsJson ?? {}) as { payableMinor?: number; currency?: string };
    switch (cert.type) {
      case 'FUNDED': return `Funded trader — ${program}`;
      case 'PHASE_PASS': return `Evaluation passed — ${program}`;
      case 'PAYOUT': return `Payout of ${money((details.payableMinor ?? 0) / 100).toString()} — ${program}`;
    }
  }

  async listOwn(userId: string) {
    const certs = await this.prisma.certificate.findMany({ where: { userId }, orderBy: { issuedAt: 'desc' } });
    return certs.map((c) => ({ id: c.id, type: c.type, shareId: c.shareId, issuedAt: c.issuedAt }));
  }

  async byShareId(shareId: string) {
    const cert = await this.load(shareId);
    return { type: cert.type, title: TITLE[cert.type], holder: this.holderName(cert.user), subtitle: this.subtitle(cert), issuedAt: cert.issuedAt, shareId };
  }

  async wall() {
    const certs = await this.prisma.certificate.findMany({
      orderBy: { issuedAt: 'desc' }, take: 12,
      include: { user: { select: { firstName: true, lastName: true, email: true } }, evalAccount: { include: { program: { select: { name: true } } } } },
    });
    return certs.map((c) => {
      const u = c.user;
      const first = u.firstName || u.email.split('@')[0];
      const last = u.lastName ? `${u.lastName[0]}.` : '';
      return { type: c.type, title: TITLE[c.type], holder: `${first} ${last}`.trim(), program: c.evalAccount?.program?.name ?? null, issuedAt: c.issuedAt, shareId: c.shareId };
    });
  }

  /** Render the certificate as a self-contained SVG string (theme-consistent, no external assets). */
  async renderSvg(shareId: string): Promise<string> {
    const cert = await this.load(shareId);
    const title = TITLE[cert.type];
    const holder = esc(this.holderName(cert.user));
    const subtitle = esc(this.subtitle(cert));
    const date = cert.issuedAt.toISOString().slice(0, 10);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="640" viewBox="0 0 1000 640" font-family="Georgia, 'Times New Roman', serif">
  <rect width="1000" height="640" fill="#0f1116"/>
  <rect x="24" y="24" width="952" height="592" fill="none" stroke="#8a6e33" stroke-width="2"/>
  <rect x="34" y="34" width="932" height="572" fill="none" stroke="#232733" stroke-width="1"/>
  <g transform="translate(500,120)" text-anchor="middle">
    <rect x="-26" y="-34" width="52" height="52" rx="6" fill="#e6b450"/>
    <text x="0" y="4" text-anchor="middle" font-size="26" font-weight="700" fill="#0f1116">Au</text>
    <text x="0" y="52" font-size="15" letter-spacing="4" fill="#9aa3b2" font-family="Inter, sans-serif">AURUM FUNDED</text>
  </g>
  <text x="500" y="250" text-anchor="middle" font-size="40" font-weight="700" fill="#e7eaf0">${esc(title)}</text>
  <text x="500" y="300" text-anchor="middle" font-size="15" fill="#9aa3b2" font-family="Inter, sans-serif">This certifies that</text>
  <text x="500" y="360" text-anchor="middle" font-size="46" font-weight="700" fill="#e6b450">${holder}</text>
  <line x1="330" y1="392" x2="670" y2="392" stroke="#232733" stroke-width="1"/>
  <text x="500" y="430" text-anchor="middle" font-size="20" fill="#e7eaf0" font-family="Inter, sans-serif">${subtitle}</text>
  <text x="500" y="470" text-anchor="middle" font-size="13" fill="#5c6675" font-family="Inter, sans-serif">Issued ${date}</text>
  <text x="500" y="560" text-anchor="middle" font-size="12" fill="#5c6675" font-family="Inter, sans-serif">Simulated trading. Real payouts. · Verify at aurumfunded.com/certificates/share/${esc(shareId)}</text>
</svg>`;
  }
}

function esc(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' })[c]!);
}
