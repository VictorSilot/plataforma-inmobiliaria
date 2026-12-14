import { describe, expect, it } from 'vitest';
import { expiryAlertBucket, simulateAdjustment } from './adjustment';

describe('simulateAdjustment', () => {
  it('aplica o índice informado sem inventar valor', () => {
    expect(simulateAdjustment(2000, 5)).toEqual({
      currentValue: 2000, indexPercent: 5, newValue: 2100, difference: 100,
    });
  });
  it('arredonda para centavos', () => {
    expect(simulateAdjustment(1234.56, 4.62).newValue).toBe(1291.6);
  });
});
describe('expiryAlertBucket', () => {
  const today = new Date('2026-12-14T12:00:00');
  it('classifica 30/15/7', () => {
    expect(expiryAlertBucket('2027-01-10', today)).toBe(30);
    expect(expiryAlertBucket('2026-12-28', today)).toBe(15);
    expect(expiryAlertBucket('2026-12-20', today)).toBe(7);
    expect(expiryAlertBucket('2027-06-01', today)).toBeNull();
    expect(expiryAlertBucket('2026-12-01', today)).toBeNull();
  });
});
