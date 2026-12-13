/**
 * Unit tests for Panen CSV formatting & parsing round-trip (mandiri + maro GKP/GKG).
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatPanenCsvDetail, parsePanenCsvDetail } from './csvPanen';

describe('Panen CSV detail format & parse round-trip', () => {
  it('format & parse panen mandiri (legacy compatible)', () => {
    const detail = formatPanenCsvDetail({
      harvest_method: 'mandiri',
      gkp_weight: 1000,
      gkg_weight: 800,
    });
    assert.equal(detail, 'GKP: 1000 kg | GKG: 800 kg');

    const parsed = parsePanenCsvDetail(detail);
    assert.equal(parsed.harvestMethod, 'mandiri');
    assert.equal(parsed.grainUnit, 'gkp');
    assert.equal(parsed.gkpWeight, 1000);
    assert.equal(parsed.gkgWeight, 800);
    assert.equal(parsed.sharePercent, 100);
    assert.equal(parsed.ownerShareWeight, 0);
  });

  it('round-trip maro basis GKP dengan gacong', () => {
    const detail = formatPanenCsvDetail({
      harvest_method: 'maro',
      grain_unit: 'gkp',
      share_percent: 60,
      gross_weight: 1200,
      owner_share_weight: 400,
      gacong_weight: 200,
      gkp_weight: 1200,
      gkg_weight: 480,
    });

    const parsed = parsePanenCsvDetail(detail);
    assert.equal(parsed.harvestMethod, 'maro');
    assert.equal(parsed.grainUnit, 'gkp');
    assert.equal(parsed.sharePercent, 60);
    assert.equal(parsed.grossWeight, 1200);
    assert.equal(parsed.ownerShareWeight, 400);
    assert.equal(parsed.gacongWeight, 200);
    assert.equal(parsed.gkpWeight, 1200);
    assert.equal(parsed.netGkp, 600);
    assert.equal(parsed.gkgWeight, 480);
  });

  it('round-trip maro basis GKG tidak tertukar dengan Total GKG', () => {
    const detail = formatPanenCsvDetail({
      harvest_method: 'maro',
      grain_unit: 'gkg',
      share_percent: 50,
      gross_weight: 1000,
      owner_share_weight: 500,
      gacong_weight: 0,
      gkp_weight: 0,
      gkg_weight: 500,
    });

    const parsed = parsePanenCsvDetail(detail);
    assert.equal(parsed.harvestMethod, 'maro');
    assert.equal(parsed.grainUnit, 'gkg');
    assert.equal(parsed.sharePercent, 50);
    assert.equal(parsed.grossWeight, 1000);
    assert.equal(parsed.ownerShareWeight, 500);
    assert.equal(parsed.gkpWeight, 0);
    assert.equal(parsed.netGkp, 0);
    assert.equal(parsed.gkgWeight, 500);
  });
});
