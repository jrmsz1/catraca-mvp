import assert from 'node:assert/strict';
import { test } from 'node:test';
import { routablePartnerUrl } from '../src/partner/url.ts';

const LONG = 'a'.repeat(101);

test('id que o roteador recusaria vira um que chega à rota, com a query preservada', () => {
  for (const [url, expected] of [
    [`/api/partner/tickets/${LONG}`, '/api/partner/tickets/-'],
    [`/api/partner/tickets/${LONG}?a=${LONG}/%FF`, `/api/partner/tickets/-?a=${LONG}/%FF`],
    [`/api/partner/events/${LONG}/purchases`, '/api/partner/events/-/purchases'],
    [`/api/partner/tickets/${'%C3%A9'.repeat(101)}`, '/api/partner/tickets/-'],
    ['/api/partner/tickets/%FF', '/api/partner/tickets/%00'],
    ['/api/partner/tickets/%', '/api/partner/tickets/%00'],
    ['/api/partner/events/evt_%C3/purchases', '/api/partner/events/%00/purchases'],
    ['/api/p%61rtner/tickets/%FF', '/api/p%61rtner/tickets/%00'],
  ] as const) assert.equal(routablePartnerUrl(url), expected);
});

test('as demais URLs voltam intactas, inclusive as que o roteador recusa em outras rotas', () => {
  for (const url of [
    '/', '*', '', '/api/partner/events', '/api/partner/tickets/tkt_1?x=1', `/api/partner/tickets/${'a'.repeat(100)}`,
    `/api/partner/tickets/${'%C3%A9'.repeat(100)}`, '/api/partner/tickets/%20', `/api/partner/events?x=${LONG}/%FF`,
    `/api/events/${LONG}`, '/api/events/%FF', '/api/%FF/partner', `/api/partners/${LONG}`, `/api/auth/partner/${LONG}`,
  ]) assert.equal(routablePartnerUrl(url), url);
});
