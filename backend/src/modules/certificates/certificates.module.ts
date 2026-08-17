import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CertificateService } from './certificate.service';
import { CertificatesController } from './certificates.controller';

@Module({
  imports: [AuthModule],
  controllers: [CertificatesController],
  providers: [CertificateService],
  exports: [CertificateService],
})
export class CertificatesModule {}
