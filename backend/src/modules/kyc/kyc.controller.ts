import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod/zod-validation.pipe';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { KycService } from './kyc.service';

const submitSchema = z.object({
  legalName: z.string().min(2),
  dateOfBirth: z.string().optional(),
  documents: z.array(z.enum(['ID_FRONT', 'ID_BACK', 'SELFIE', 'PROOF_OF_ADDRESS'])).min(1),
});
type SubmitDto = z.infer<typeof submitSchema>;

@Controller('kyc')
@UseGuards(SessionGuard)
export class KycController {
  constructor(private readonly kyc: KycService) {}

  @Post()
  submit(@CurrentUser() user: AuthedUser, @Body(new ZodValidationPipe(submitSchema)) dto: SubmitDto) {
    return this.kyc.submit(user.id, dto);
  }

  @Get()
  status(@CurrentUser() user: AuthedUser) {
    return this.kyc.status(user.id);
  }
}
