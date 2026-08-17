import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import { CurrentUser } from '../auth/decorators';
import { AuthedUser } from '../auth/auth.types';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthedUser) {
    return this.notifications.list(user.id);
  }

  @Get('unread-count')
  unread(@CurrentUser() user: AuthedUser) {
    return this.notifications.unreadCount(user.id);
  }

  @Post('read')
  markAll(@CurrentUser() user: AuthedUser) {
    return this.notifications.markAll(user.id);
  }

  @Post(':id/read')
  markOne(@CurrentUser() user: AuthedUser, @Param('id') id: string) {
    return this.notifications.markRead(user.id, id);
  }
}
