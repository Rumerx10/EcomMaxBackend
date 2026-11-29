import { BadRequestException } from '@nestjs/common';
import { normalizeHost } from '../../tenant/host.js';

// A store's own domain as it is stored: "https://www.Mrinalini.com/" -> "mrinalini.com".
// The "www." goes, because the store answers at www.<domain> as well (TenantService).
// Subdomains of the platform come with every store, so they can't be added.
export const parseStoreDomain = (
  raw: string,
  platformDomain: string,
): string => {
  const typed = raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0];
  const host = normalizeHost(typed)?.replace(/^www\./, '');
  if (!host || !host.includes('.')) {
    throw new BadRequestException('Enter a domain such as mrinalini.com');
  }
  if (host === platformDomain || host.endsWith(`.${platformDomain}`)) {
    throw new BadRequestException(
      `Subdomains of ${platformDomain} come with the store; enter the store's own domain`,
    );
  }
  return host;
};
