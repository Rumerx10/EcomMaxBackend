import { Module } from '@nestjs/common';
import { SellerModule } from '../seller/seller.module.js';
import { PlatformAuthController } from './platform-auth.controller.js';
import { PlatformAuthService } from './platform-auth.service.js';
import { PlatformLedgerController } from './platform-ledger.controller.js';
import { PlatformLedgerService } from './platform-ledger.service.js';
import { PlatformMembersService } from './platform-members.service.js';
import { PlatformOverviewController } from './platform-overview.controller.js';
import { PlatformOverviewService } from './platform-overview.service.js';
import { PlatformStoresController } from './platform-stores.controller.js';
import { PlatformStoresService } from './platform-stores.service.js';
import { PlatformUsersService } from './platform-users.service.js';
import { PlatformGuard } from './platform.guard.js';

// The superadmin panel's API (/platform/...): its own sign-in, the dashboard across every
// store, the store list, the accounts of every store and the platform's own books (costs,
// members, returns). JwtModule is global (AuthModule).
@Module({
  imports: [SellerModule],
  providers: [
    PlatformAuthService,
    PlatformGuard,
    PlatformStoresService,
    PlatformOverviewService,
    PlatformUsersService,
    PlatformMembersService,
    PlatformLedgerService,
  ],
  controllers: [
    PlatformAuthController,
    PlatformStoresController,
    PlatformOverviewController,
    PlatformLedgerController,
  ],
})
export class PlatformModule {}
