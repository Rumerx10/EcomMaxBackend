import { BadRequestException } from '@nestjs/common';
import { parseStoreDomain } from './store-domain.js';

describe('parseStoreDomain', () => {
  const parse = (raw: string) => parseStoreDomain(raw, 'myplatform.com');

  it('keeps the bare host name, without www.', () => {
    expect(parse('mrinalini.com')).toBe('mrinalini.com');
    expect(parse('  https://WWW.Mrinalini.com/products?x=1 ')).toBe(
      'mrinalini.com',
    );
    expect(parse('shop.nextpower.com.bd:443')).toBe('shop.nextpower.com.bd');
  });

  it('refuses junk and the platform’s own domain', () => {
    for (const raw of ['', 'not a domain', 'localhost', 'x.myplatform.com']) {
      expect(() => parse(raw)).toThrow(BadRequestException);
    }
    expect(() => parse('myplatform.com')).toThrow(/come with the store/);
  });
});
