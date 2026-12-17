import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centsToInput, formatCents, formatDateTime, fromInputDateTime, parseReais, toInputDateTime } from '../src/format.ts';
import { afterLogin } from '../src/navigation.ts';

test('centavos viram reais, com milhar e espaço comum', () => {
  const cases: Array<[number, string]> = [
    [0, 'R$ 0,00'], [5, 'R$ 0,05'], [99, 'R$ 0,99'], [100, 'R$ 1,00'], [35_000, 'R$ 350,00'],
    [123_456, 'R$ 1.234,56'], [100_000_000, 'R$ 1.000.000,00'], [25_769_683_754_000, 'R$ 257.696.837.540,00'],
  ];
  for (const [cents, text] of cases) assert.equal(formatCents(cents), text);
});

test('reais digitados viram centavos exatos', () => {
  const cases: Array<[string, number]> = [
    ['150,00', 15_000], ['150', 15_000], ['150,5', 15_050], [' 0,01 ', 1], ['1.500', 150_000], ['1.500,00', 150_000],
    ['150.00', 15_000], ['19.9', 1_990], ['R$ 100,00', 10_000], ['0', 0],
  ];
  for (const [text, cents] of cases) assert.equal(parseReais(text), cents, text);
  for (let cents = 0; cents < 200_000; cents++) assert.equal(parseReais(centsToInput(cents)), cents);
});

test('texto que não é valor em reais é recusado', () => {
  for (const text of ['', ' ', 'abc', '-1', '1,234', '1,2,3', '1.50,00', '15.0000', '1e3', ',50', '10,', '9'.repeat(20)]) {
    assert.equal(parseReais(text), null, text);
  }
});

test('data vai ao campo e volta sem depender do fuso do navegador', () => {
  const startsAt = '2027-01-05T21:30:00-03:00';
  assert.equal(formatDateTime(startsAt), '05/01/2027 às 21:30');
  assert.equal(toInputDateTime(startsAt), '2027-01-05T21:30');
  assert.equal(fromInputDateTime(toInputDateTime(startsAt)), startsAt);
  assert.equal(fromInputDateTime('2027-01-05T21:30:15'), startsAt);
  for (const value of ['', '2027-01-05', 'amanhã']) assert.equal(fromInputDateTime(value), null);
});

test('depois de entrar, volta só para endereço do próprio produto', () => {
  assert.equal(afterLogin({ role: 'participant' }, '/eventos/evt_1'), '/eventos/evt_1');
  for (const back of [undefined, null, '', 'https://outro.site', '//outro.site', '/\\outro.site', 'javascript:alert(1)', ['/a']]) {
    assert.equal(afterLogin({ role: 'participant' }, back), '/');
    assert.equal(afterLogin({ role: 'organizer' }, back), '/organizador');
  }
});
