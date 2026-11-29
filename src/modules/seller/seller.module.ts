import { Module } from '@nestjs/common';
import {
  DNS_TXT_RESOLVER,
  defaultTxtResolver,
  DomainService,
} from './domain.service.js';
import { SellerService } from './seller.service.js';
import { StoreController } from './store.controller.js';

@Module({
  providers: [
    SellerService,
    DomainService,
    { provide: DNS_TXT_RESOLVER, useValue: defaultTxtResolver },
  ],
  controllers: [StoreController],
  exports: [SellerService],
})
export class SellerModule {}
