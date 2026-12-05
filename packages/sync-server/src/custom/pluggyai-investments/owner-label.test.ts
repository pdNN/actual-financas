import { describe, expect, it } from 'vitest';

import { ownerLabelFromIdentity } from './owner-label';

describe('ownerLabelFromIdentity', () => {
  it('uses the first name, title-cased, from the full name', () => {
    expect(ownerLabelFromIdentity({ fullName: 'JOANA DA SILVA' })).toBe(
      'Joana',
    );
  });

  it('prefers the social name when the aggregator has one', () => {
    expect(
      ownerLabelFromIdentity({ fullName: 'JOANA DA SILVA', socialName: 'JO' }),
    ).toBe('Jo');
  });

  it('returns undefined when there is no usable name', () => {
    expect(ownerLabelFromIdentity(null)).toBeUndefined();
    expect(ownerLabelFromIdentity({ fullName: null })).toBeUndefined();
    expect(ownerLabelFromIdentity({ fullName: '   ' })).toBeUndefined();
  });

  it('never exposes more than the first name', () => {
    const label = ownerLabelFromIdentity({ fullName: 'ANA MARIA SOUZA LIMA' });
    expect(label).toBe('Ana');
    expect(label).not.toMatch(/souza|lima/i);
  });
});
