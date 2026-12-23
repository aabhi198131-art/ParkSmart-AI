import { describe, expect, it } from 'vitest'
import { DEMAND, hoursBetween, toHHMM } from '../utils/format'

describe('format utilities', () => {
  it('computes booking duration in hours', () => {
    expect(hoursBetween('09:00', '11:30')).toBe(2.5)
    expect(hoursBetween('10:15', '10:45')).toBe(0.5)
  })
  it('formats a time as HH:MM', () => {
    expect(toHHMM(new Date(2026, 0, 1, 7, 5))).toBe('07:05')
  })
  it('defines a text label for every demand level (never colour alone)', () => {
    for (const level of ['low', 'moderate', 'high', 'critical'] as const) {
      expect(DEMAND[level].label.length).toBeGreaterThan(0)
    }
  })
})
