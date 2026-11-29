import { Module } from '@nestjs/common';
import { SellerModule } from '../seller/seller.module.js';
import { PlatformAuthController } from './platform-auth.controller.js';
import { PlatformAuthService } from './platform-auth.service.js';
import { PlatformOverviewController } from './platform-overview.controller.js';
import { PlatformOverviewService } from './platform-overview.service.js';
import { PlatformStoresController } from './platform-stores.controller.js';
import { PlatformStoresService } from './platform-stores.service.js';
import { PlatformUsersService } from './platform-users.service.js';
import { PlatformGuard } from './platform.guard.js';

// The superadmin panel's API (/platform/...): its own sign-in, the dashboard across every
// store, the store list and the accounts of every store. JwtModule is global (AuthModule).
@Module({
  imports: [SellerModule],
  providers: [
    PlatformAuthService,
    PlatformGuard,
    PlatformStoresService,
    PlatformOverviewService,
    PlatformUsersService,
  ],
  controllers: [
    PlatformAuthController,
    PlatformStoresController,
    PlatformOverviewController,
  ],
})
export class PlatformModule {}
