import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { CertificateService } from './certificate.service';

@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certs: CertificateService) {}

  // ── Public ──
  @Get('wall')
  wall() {
    return this.certs.wall();
  }

  @Get('share/:shareId')
  byShareId(@Param('shareId') shareId: string) {
    return this.certs.byShareId(shareId);
  }

  @Get('share/:shareId/image.svg')
  async image(@Param('shareId') shareId: string, @Res() reply: FastifyReply) {
    const svg = await this.certs.renderSvg(shareId);
    void reply.type('image/svg+xml').header('cache-control', 'public, max-age=300').send(svg);
  }

  // ── Authed (own) ──
  @Get()
  @UseGuards(SessionGuard)
  own(@CurrentUser() user: AuthedUser) {
    return this.certs.listOwn(user.id);
  }
}
