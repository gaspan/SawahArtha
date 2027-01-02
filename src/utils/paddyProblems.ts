/**
 * Data hama, penyakit, dan gangguan tanah padi beserta penilai gejalanya (murni — unit-testable).
 *
 * Sumber dan tingkat keyakinan tiap isi ada di docs/data-hama-padi.md. Merek tidak
 * dicantumkan di kode; pengguna mengisinya sendiri (brandService). Kekurangan hara dan bercak coklat sempit
 * belum masuk karena cirinya belum punya sumber yang kuat.
 */

export const SYMPTOM_GROUPS = [
  {
    title: 'Hewan atau serangga yang terlihat',
    items: [
      { key: 'wereng_pangkal', label: 'Serangga kecil coklat bergerombol di pangkal batang' },
      { key: 'wereng_daun', label: 'Serangga kecil hijau di daun' },
      { key: 'kepinding', label: 'Serangga hitam pipih di pangkal batang' },
      { key: 'serangga_bau', label: 'Serangga di malai, berbau menyengat' },
      { key: 'ulat_lipatan', label: 'Ulat di dalam lipatan daun' },
      { key: 'ngengat_telur', label: 'Ngengat atau kelompok telur di daun' },
      { key: 'keong_telur', label: 'Keong atau telur merah muda' },
    ],
  },
  {
    title: 'Daun',
    items: [
      { key: 'daun_lipat', label: 'Daun melipat memanjang, ada garis putih' },
      { key: 'bercak_ketupat', label: 'Bercak berujung runcing, tengah kelabu, tepi coklat' },
      { key: 'bercak_oval', label: 'Bercak coklat kecil menyebar' },
      { key: 'tepi_kering', label: 'Hijau keabu-abuan lalu kering dari tepi atau ujung' },
      { key: 'lendir', label: 'Lendir atau butiran kuning di daun pada pagi hari' },
      { key: 'kuning_oranye', label: 'Daun muda kuning sampai oranye dari ujung' },
      { key: 'menguning', label: 'Daun menguning lalu kering' },
    ],
  },
  {
    title: 'Batang dan malai',
    items: [
      { key: 'pucuk_mati', label: 'Pucuk anakan mati (sundep)' },
      { key: 'bercak_pelepah', label: 'Bercak besar di pelepah, tengah seperti jerami' },
      { key: 'benang_jamur', label: 'Benang jamur putih di pelepah saat lembap' },
      { key: 'malai_putih', label: 'Malai putih dan hampa (beluk)' },
      { key: 'leher_busuk', label: 'Leher malai busuk dan mudah patah' },
      { key: 'gabah_hampa', label: 'Gabah hampa atau mengapur' },
    ],
  },
  {
    title: 'Akar (cabut satu rumpun)',
    items: [{ key: 'akar_karat', label: 'Akar coklat seperti karat, mudah mengelupas atau busuk' }],
  },
  {
    title: 'Hamparan sawah',
    items: [
      { key: 'tergenang', label: 'Petak terus tergenang, jarang dikeringkan' },
      { key: 'melingkar', label: 'Kering melingkar seperti terbakar' },
      { key: 'rusak_tengah', label: 'Rusak dari tengah petak, pinggir masih utuh' },
      { key: 'bibit_hilang', label: 'Bibit hilang, potongan daun mengambang' },
      { key: 'kerdil', label: 'Tanaman kerdil, anakan sedikit' },
    ],
  },
] as const;

export type SymptomKey = (typeof SYMPTOM_GROUPS)[number]['items'][number]['key'];

const SYMPTOM_LABELS = new Map<string, string>(
  SYMPTOM_GROUPS.flatMap((g) => g.items.map((s) => [s.key, s.label] as const))
);
export const symptomLabel = (key: string): string => SYMPTOM_LABELS.get(key) ?? key;

export interface PaddyProblem {
  key: string;
  kind: 'Hama' | 'Penyakit' | 'Gangguan tanah';
  name: string;
  /** Bobot gejala: 3 = khas, 2 = mendukung, 1 = umum */
  symptoms: Partial<Record<SymptomKey, 1 | 2 | 3>>;
  /** Rentang umur (hari setelah tanam) serangan biasanya terjadi */
  minDay?: number;
  maxDay?: number;
  /** Yang perlu dicek di sawah sebelum memutuskan */
  check: string;
  threshold: string;
  withoutChemicals: string[];
  /** Kosong = belum ada data, atau memang tidak ada obatnya (lihat chemicalNote) */
  activeIngredients: string[];
  chemicalNote?: string;
}

export const PADDY_PROBLEMS: PaddyProblem[] = [
  {
    key: 'wereng_coklat',
    kind: 'Hama',
    name: 'Wereng batang coklat',
    symptoms: { wereng_pangkal: 3, melingkar: 3, menguning: 1 },
    check: 'Sibak rumpun dan hitung serangga di pangkal batang pada beberapa rumpun.',
    threshold: '4 ekor per rumpun saat vegetatif, 7 ekor per rumpun saat generatif. Panduan lain memakai angka berbeda.',
    withoutChemicals: ['Jangan berlebihan memberi urea.', 'Tambah pupuk K.', 'Musim depan: varietas tahan dan tanam serentak.'],
    activeIngredients: ['buprofezin', 'BPMC', 'imidakloprid', 'tiametoksam', 'fipronil', 'dinotefuran', 'triflumezopirim', 'dimehipo'],
    chemicalNote: 'Semprotan harus mengenai pangkal batang. Keringkan petak sebelum menyemprot.',
  },
  {
    key: 'wereng_hijau',
    kind: 'Hama',
    name: 'Wereng hijau',
    symptoms: { wereng_daun: 3, kuning_oranye: 1, kerdil: 1 },
    check: 'Cari serangga hijau di daun, lalu cek apakah ada tanaman bergejala tungro di sekitarnya.',
    threshold: '5 ekor per rumpun. Lebih waspada bila ada gejala tungro.',
    withoutChemicals: ['Jangan berlebihan memberi urea.', 'Musim depan: varietas tahan dan tanam serentak.'],
    activeIngredients: ['buprofezin', 'BPMC', 'imidakloprid', 'MIPC', 'tiametoksam'],
  },
  {
    key: 'penggerek_batang',
    kind: 'Hama',
    name: 'Penggerek batang (sundep/beluk)',
    symptoms: { pucuk_mati: 3, malai_putih: 3, ngengat_telur: 2, gabah_hampa: 1 },
    check: 'Belah batang yang mati dan cari ulat di dalamnya. Kresek juga bisa mirip sundep, tetapi tidak ada ulatnya.',
    threshold: 'Saat vegetatif: lebih dari 1 kelompok telur per 3 m², atau serangan di atas 5%. Saat bunting: 4 kelompok telur per rumpun.',
    withoutChemicals: ['Kumpulkan dan musnahkan kelompok telur.', 'Pasang perangkap feromon.', 'Saat panen, potong jerami serendah mungkin.'],
    activeIngredients: ['dimehipo', 'monosultap'],
    chemicalNote: 'Bila malai sudah putih (beluk), penyemprotan sudah terlambat.',
  },
  {
    key: 'putih_palsu',
    kind: 'Hama',
    name: 'Hama putih palsu (pelipat daun)',
    symptoms: { daun_lipat: 3, ulat_lipatan: 3 },
    check: 'Buka lipatan daun dan cari ulat di dalamnya.',
    threshold: 'Kerusakan daun di atas 50%. Sumber lain memakai angka lebih rendah, jadi tanyakan ke penyuluh bila ragu.',
    withoutChemicals: ['Beri urea secukupnya.', 'Hindari menyemprot terlalu dini supaya musuh alami tetap hidup.'],
    activeIngredients: ['BPMC', 'monosultap'],
  },
  {
    key: 'walang_sangit',
    kind: 'Hama',
    name: 'Walang sangit',
    symptoms: { serangga_bau: 3, gabah_hampa: 2 },
    minDay: 45,
    check: 'Periksa malai pada pagi atau sore hari, saat serangga ada di bagian atas tanaman.',
    threshold: 'Lebih dari 1 ekor per 2 rumpun, sejak malai keluar sampai berbunga.',
    withoutChemicals: ['Bersihkan gulma di sawah dan pematang.', 'Tangkap dengan jaring sebelum berbunga.', 'Pasang umpan ikan busuk.'],
    activeIngredients: ['BPMC', 'MIPC', 'fipronil', 'propoksur', 'dinotefuran'],
    chemicalNote: 'Semprot pagi-pagi sekali atau sore hari.',
  },
  {
    key: 'kepinding_tanah',
    kind: 'Hama',
    name: 'Kepinding tanah',
    symptoms: { kepinding: 3, pucuk_mati: 1, malai_putih: 1, gabah_hampa: 1, menguning: 1 },
    check: 'Sibak rumpun dan hitung serangga hitam di pangkal batang.',
    threshold: '5 ekor per rumpun.',
    withoutChemicals: ['Pasang lampu perangkap, lalu musnahkan serangga yang tertangkap.'],
    activeIngredients: [],
    chemicalNote: 'Data bahan aktifnya belum ada. Tanyakan ke penyuluh.',
  },
  {
    key: 'keong_mas',
    kind: 'Hama',
    name: 'Keong mas',
    symptoms: { keong_telur: 3, bibit_hilang: 3 },
    maxDay: 30,
    check: 'Cari keong dan telur merah muda di batang, pematang, dan saluran air.',
    threshold: 'Tidak ada angka pasti. Paling rawan sampai 10 hari setelah tanam pindah, atau 21 hari setelah sebar.',
    withoutChemicals: ['Pungut keong dan hancurkan telurnya.', 'Pasang saringan di saluran air masuk.', 'Buat caren, lalu keringkan petak berselang.'],
    activeIngredients: ['niklosamida', 'saponin'],
    chemicalNote: 'Pakai di caren atau cekungan berair tempat keong berkumpul. Jauhkan dari kolam ikan.',
  },
  {
    key: 'tikus',
    kind: 'Hama',
    name: 'Tikus sawah',
    symptoms: { rusak_tengah: 3 },
    check: 'Cari lubang aktif dan jejak di pematang serta tanggul.',
    threshold: 'Tidak ada angka pasti. Kendalikan sejak awal musim, sebelum tikus berkembang biak.',
    withoutChemicals: ['Gropyokan bersama petani sekitar.', 'Bersihkan pematang dan tanggul.', 'Pasang bubu perangkap.'],
    activeIngredients: ['brodifakum'],
    chemicalNote: 'Umpan beracun juga berbahaya bagi anak dan ternak. Jangan pakai setrum listrik.',
  },
  {
    key: 'blas',
    kind: 'Penyakit',
    name: 'Blas / busuk leher',
    symptoms: { bercak_ketupat: 3, leher_busuk: 3, gabah_hampa: 1 },
    check: 'Lihat bentuk bercaknya: memanjang dengan kedua ujung runcing. Saat bermalai, periksa pangkal malai.',
    threshold: 'Belum ada angka dari sumber yang dipakai. Tanyakan ke penyuluh bila bercak terus bertambah.',
    withoutChemicals: ['Tunda atau kurangi urea.', 'Jangan biarkan petak kekurangan air.', 'Musim depan: ganti ke varietas tahan.'],
    activeIngredients: ['trisiklazol', 'metil tiofanat', 'isoprotiolan + fenoksanil', 'pikoksistrobin + siprokonazol'],
  },
  {
    key: 'hawar_pelepah',
    kind: 'Penyakit',
    name: 'Hawar pelepah',
    symptoms: { bercak_pelepah: 3, benang_jamur: 3 },
    check: 'Sibak rumpun dan lihat pelepah bagian bawah.',
    threshold: 'Belum ada angka dari sumber yang dipakai. Tanyakan ke penyuluh bila bercak naik ke daun atas.',
    withoutChemicals: ['Airi petak berselang, jangan digenangi terus.', 'Jangan berlebihan memberi urea.', 'Bersihkan gulma.', 'Musim depan: jarak tanam lebih longgar.'],
    activeIngredients: ['difenokonazol', 'mankozeb', 'benomil', 'pikoksistrobin + siprokonazol'],
  },
  {
    key: 'kresek',
    kind: 'Penyakit',
    name: 'Hawar daun bakteri (kresek)',
    symptoms: { tepi_kering: 3, lendir: 3, menguning: 1 },
    check: 'Periksa pagi hari saat berembun. Lendir kuning di daun menguatkan dugaan ini.',
    threshold: 'Tidak ada angka untuk mulai menyemprot. Hasil panen mulai turun bila keparahannya sekitar 20% menjelang panen.',
    withoutChemicals: ['Jangan berlebihan memberi urea.', 'Bersihkan gulma dan sisa tanaman sakit.', 'Musim depan: varietas tahan, dan jangan potong ujung bibit.'],
    activeIngredients: ['tembaga'],
    chemicalNote: 'Pilihan terakhir: belum ada bakterisida yang benar-benar efektif. Antibiotik dilarang dipakai sebagai pestisida.',
  },
  {
    key: 'bercak_coklat',
    kind: 'Penyakit',
    name: 'Bercak coklat',
    symptoms: { bercak_oval: 3 },
    check: 'Ingat lagi apakah petak ini kurang air atau kurang pupuk. Penyakit ini sering muncul di lahan seperti itu.',
    threshold: 'Belum ada angka dari sumber yang dipakai.',
    withoutChemicals: ['Lengkapi pupuk N, P, dan K sesuai anjuran.', 'Cukupi air.'],
    activeIngredients: [],
    chemicalNote: 'Data bahan aktifnya belum ada. Perbaiki pupuk dan air lebih dulu.',
  },
  {
    key: 'tungro',
    kind: 'Penyakit',
    name: 'Tungro',
    symptoms: { kuning_oranye: 3, kerdil: 2, wereng_daun: 1 },
    check: 'Bandingkan dengan rumpun sehat: tungro membuat rumpun kerdil dan anakannya sedikit. Cabut satu rumpun: bila akarnya coklat seperti karat, lebih mungkin asem-aseman, dan penanganan airnya berlawanan.',
    threshold: 'Segera bertindak bila ada tanaman bergejala dan wereng hijau. Angka pastinya berbeda antar sumber.',
    withoutChemicals: ['Cabut dan buang tanaman sakit.', 'Jangan keringkan petak, supaya wereng hijau tidak menyebar.', 'Musim depan: varietas tahan dan tanam serentak.'],
    activeIngredients: [],
    chemicalNote: 'Tidak ada obat untuk virusnya. Yang dikendalikan adalah wereng hijau sebagai penularnya.',
  },
  {
    key: 'asem_aseman',
    kind: 'Gangguan tanah',
    name: 'Asem-aseman',
    symptoms: { akar_karat: 3, kuning_oranye: 2, kerdil: 2, menguning: 1, tergenang: 1 },
    check: 'Cabut satu rumpun dan lihat akarnya. Pada asem-aseman akarnya coklat seperti karat, mudah mengelupas, dan sebagian busuk. Bila akarnya sehat dan ada wereng hijau, curigai tungro. Biasanya muncul 2 sampai 4 minggu setelah tanam.',
    threshold: 'Tidak perlu obat hama atau penyakit, karena penyebabnya keadaan tanah dan air.',
    withoutChemicals: [
      'Keringkan petak 2 sampai 3 hari, lalu airi lagi. Setelah itu airi berselang, jangan digenangi terus.',
      'Perbaiki saluran pembuangan supaya air cepat keluar.',
      'Tunda urea dan ZA. Menambah urea bisa memperparah.',
      'Musim depan: tunggu jerami terurai sebelum tanam, dan tanyakan ke penyuluh apakah tanahnya perlu dolomit.',
    ],
    activeIngredients: [],
    chemicalNote: 'Kekurangan seng sering menyertai dan gejalanya mirip. Tanyakan ke penyuluh apakah perlu pupuk seng, lalu ikuti takaran di kemasannya.',
  },
];

export const findProblem = (key: string | null | undefined): PaddyProblem | undefined =>
  PADDY_PROBLEMS.find((p) => p.key === key);

/**
 * Tidak boleh muncul sebagai saran. Lampiran I Permentan 43/2019: dilarang untuk padi, ditambah
 * golongan antibiotik. Karbofuran (sangat beracun) dan etofenproks (mirip piretroid) ditahan
 * atas pertimbangan app ini.
 */
export const BLOCKED_INGREDIENTS = [
  'asefat', 'azinfosmetil', 'diazinon', 'dimetoat', 'entrimfos', 'fenitrotion', 'fention', 'fentoat',
  'fonofos', 'fosfamidon', 'isazofos', 'kadusafos', 'karbaril', 'karbofenotion', 'kartap', 'klorpirifos',
  'kuinalfos', 'malation', 'mefosfolan', 'metidation', 'metomil', 'metamidofos', 'monokrotofos',
  'ometoat', 'piridafention', 'profenofos', 'sianofenfos', 'triazofos', 'triklorfon',
  'sipermetrin', 'deltametrin', 'sihalotrin', 'permetrin', 'fenvalerat', 'bifentrin', 'siflutrin',
  'streptomisin', 'oksitetrasiklin', 'validamisin', 'kasugamisin',
  'karbofuran', 'etofenproks',
];

/** Bahan terlarang yang disebut dalam tulisan label, mis. "alfa-sipermetrin 50 g/l". */
export const findBlockedIngredient = (text: string): string | undefined =>
  BLOCKED_INGREDIENTS.find((name) => text.toLowerCase().includes(name));

/** Sasaran yang bisa dipilih untuk merek. Tungro dan gangguan tanah tidak ada obatnya. */
export const BRAND_TARGETS = PADDY_PROBLEMS.filter((p) => p.key !== 'tungro' && p.kind !== 'Gangguan tanah');

export type MatchLevel = 'kuat' | 'mungkin' | 'lemah';

export interface ProblemMatch {
  problem: PaddyProblem;
  level: MatchLevel;
  matched: SymptomKey[];
  /** Umur tanaman di luar masa serangan yang biasa */
  unusualAge: boolean;
}

const MAX_MATCHES = 3;
const MIN_SCORE = 2;
const UNMATCHED_PENALTY = 0.5;
const AGE_PENALTY = 2;

/** Kemungkinan masalah dari gejala yang dipilih, paling cocok lebih dulu. Kosong = belum pasti. */
export function matchProblems(symptoms: string[], daysAfterPlanting: number | null): ProblemMatch[] {
  const picked = [...new Set(symptoms)];
  return PADDY_PROBLEMS.map((problem) => {
    const matched = picked.filter((s): s is SymptomKey => s in problem.symptoms);
    const unusualAge =
      daysAfterPlanting !== null &&
      (daysAfterPlanting < (problem.minDay ?? -Infinity) || daysAfterPlanting > (problem.maxDay ?? Infinity));
    const score =
      matched.reduce((sum, s) => sum + (problem.symptoms[s] ?? 0), 0) -
      (picked.length - matched.length) * UNMATCHED_PENALTY -
      (unusualAge ? AGE_PENALTY : 0);
    const level: MatchLevel = score >= 5 ? 'kuat' : score >= 3 ? 'mungkin' : 'lemah';
    return { problem, level, matched, unusualAge, score };
  })
    .filter((m) => m.matched.length > 0 && m.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES)
    .map(({ score: _score, ...match }) => match);
}
