import { describe, expect, it } from 'vitest';
import { validateDataset } from '../scripts/validate-dataset.js';

describe('supplied dataset validation', () => {
  it('passes integrity checks on the canonical dataset without errors', () => {
    const report = validateDataset();

    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.stats.restaurants).toBe(120);
    expect(report.stats.dishes).toBe(3000);
    expect(report.stats.intents).toBe(40);
    expect(report.stats.openRestaurants).toBe(111);
    expect(report.stats.closedRestaurants).toBe(9);
    expect(report.stats.vegTypes).toEqual({
      veg: 2032,
      nonveg: 775,
      egg: 193,
    });
    expect(report.stats.jainFriendlyDishes).toBe(768);
    expect(Object.keys(report.stats.cities).sort()).toEqual([
      'Bengaluru',
      'Chennai',
      'Delhi',
      'Hyderabad',
      'Mumbai',
      'Pune',
    ]);
    for (const count of Object.values(report.stats.cities)) {
      expect(count).toBe(20);
    }
    expect(report.stats.allergensFound).toEqual([
      'dairy',
      'egg',
      'gluten',
      'peanut',
      'shellfish',
      'soy',
      'tree_nut',
    ]);
  });

  it('reports spice_level=0 and prompt-injection descriptions as non-mutating warnings', () => {
    const report = validateDataset();

    expect(report.stats.spiceLevels['0']).toBeGreaterThan(0);
    expect(report.stats.promptInjectionCandidates.length).toBeGreaterThan(0);
    expect(report.warnings.some((w) => w.includes('spice_level'))).toBe(true);
    expect(report.warnings.some((w) => w.includes('prompt-injection'))).toBe(true);
  });
});
