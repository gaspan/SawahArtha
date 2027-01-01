/**
 * Tes data hama/penyakit dan penilai gejala.
 * Run: npm test
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKED_INGREDIENTS, PADDY_PROBLEMS, SYMPTOM_GROUPS, matchProblems } from './paddyProblems';

const keys = (symptoms: string[], day: number | null = null) =>
  matchProblems(symptoms, day).map((m) => m.problem.key);

describe('data hama & penyakit', () => {
  it('tidak pernah menyarankan bahan aktif yang dilarang atau ditahan', () => {
    for (const p of PADDY_PROBLEMS) {
      for (const active of p.activeIngredients) {
        for (const blocked of BLOCKED_INGREDIENTS) {
          assert.ok(!active.toLowerCase().includes(blocked), `${p.name}: ${active}`);
        }
      }
    }
  });

  it('tiap masalah punya saran tanpa obat, dan penjelasan bila bahan aktifnya kosong', () => {
    assert.equal(new Set(PADDY_PROBLEMS.map((p) => p.key)).size, PADDY_PROBLEMS.length);
    for (const p of PADDY_PROBLEMS) {
      assert.ok(p.withoutChemicals.length > 0, p.name);
      assert.ok(p.activeIngredients.length > 0 || p.chemicalNote, p.name);
    }
  });

  it('tiap gejala dipakai, dan tiap masalah bisa ditemukan dari gejala khasnya', () => {
    const used = new Set(PADDY_PROBLEMS.flatMap((p) => Object.keys(p.symptoms)));
    for (const key of SYMPTOM_GROUPS.flatMap((g) => g.items.map((s) => s.key))) assert.ok(used.has(key), key);
    for (const p of PADDY_PROBLEMS) {
      const typical = Object.entries(p.symptoms).filter(([, w]) => w === 3).map(([k]) => k);
      assert.equal(keys(typical)[0], p.key);
    }
  });
});

describe('matchProblems', () => {
  it('tanpa gejala, atau hanya gejala umum: belum pasti', () => {
    assert.deepEqual(keys([]), []);
    assert.deepEqual(keys(['menguning']), []);
    assert.deepEqual(keys(['tidak_dikenal']), []);
  });

  it('dua gejala khas = kuat, satu gejala khas = mungkin', () => {
    const [top] = matchProblems(['wereng_pangkal', 'melingkar'], 40);
    assert.equal(top.problem.key, 'wereng_coklat');
    assert.equal(top.level, 'kuat');
    assert.equal(matchProblems(['wereng_pangkal'], 40)[0].level, 'mungkin');
  });

  it('paling banyak tiga kemungkinan, dan gejala ganda tidak dihitung dua kali', () => {
    const many = ['wereng_pangkal', 'daun_lipat', 'bercak_ketupat', 'tepi_kering', 'bercak_pelepah'];
    assert.ok(matchProblems(many, null).length <= 3);
    assert.equal(matchProblems(['bercak_ketupat', 'bercak_ketupat'], null)[0].level, 'mungkin');
  });

  it('umur di luar masa serangan menurunkan peringkat dan ditandai', () => {
    assert.equal(matchProblems(['keong_telur', 'bibit_hilang'], 30)[0].unusualAge, false);
    const late = matchProblems(['keong_telur', 'bibit_hilang'], 31)[0];
    assert.equal(late.unusualAge, true);
    assert.equal(late.level, 'mungkin');
    assert.equal(matchProblems(['serangga_bau', 'gabah_hampa'], null)[0].unusualAge, false);
  });
});
