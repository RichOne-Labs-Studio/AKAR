import { LevelConfig, PerformanceLevelNumber } from '../types/models';

export const DEFAULT_LEVEL_CONFIGS: LevelConfig[] = [
  {
    level: 1,
    label: 'Level 1',
    outcomeCategory: 'Ultimate Outcome',
    color: '#16A34A',
    textColor: '#FFFFFF',
    description:
      'Dampak akhir (Ultimate Outcome) yang mencerminkan kondisi makro atau perubahan jangka panjang yang dirasakan masyarakat.',
    responsibleRoleHint: 'Kepala Perangkat Daerah / Pimpinan Tertinggi Instansi',
    allowedParentLevels: [],
  },
  {
    level: 2,
    label: 'Level 2',
    outcomeCategory: 'Intermediate Outcome',
    color: '#EAB308',
    textColor: '#1E293B',
    description:
      'Hasil antara strategis (Intermediate Outcome Sektor/Sasaran) yang menjadi pilar langsung pencapaian Ultimate Outcome.',
    responsibleRoleHint: 'Kepala Perangkat Daerah / Pejabat Administrator / Ketua Tim Strategis',
    allowedParentLevels: [1],
  },
  {
    level: 3,
    label: 'Level 3',
    outcomeCategory: 'Intermediate Outcome',
    color: '#1D4ED8',
    textColor: '#FFFFFF',
    description:
      'Hasil antara operasional (Intermediate Outcome Bidang/Program) yang menjembatani sasaran strategis ke perubahan perilaku atau kondisi layanan.',
    responsibleRoleHint: 'Pejabat Administrator / Kepala Bidang / Ketua Kelompok Substansi',
    allowedParentLevels: [1, 2],
  },
  {
    level: 4,
    label: 'Level 4',
    outcomeCategory: 'Immediate Outcome',
    color: '#38BDF8',
    textColor: '#0F172A',
    description:
      'Hasil langsung (Immediate Outcome) berupa pemanfaatan produk/layanan atau perubahan kapasitas penerima manfaat setelah output dihasilkan.',
    responsibleRoleHint: 'Pejabat Pengawas / Ketua Tim Kerja / Subkoordinator',
    allowedParentLevels: [2, 3],
  },
  {
    level: 5,
    label: 'Level 5',
    outcomeCategory: 'Output',
    color: '#94A3B8',
    textColor: '#0F172A',
    description:
      'Keluaran langsung (Output) berupa barang, jasa, regulasi, fasilitas, atau kegiatan terukur yang dihasilkan oleh unit pelaksana.',
    responsibleRoleHint: 'Pejabat Fungsional / Pelaksana Teknis / Penanggung Jawab Subkegiatan',
    allowedParentLevels: [3, 4],
  },
];

export function cloneDefaultLevelConfigs(): LevelConfig[] {
  return DEFAULT_LEVEL_CONFIGS.map((cfg) => ({
    ...cfg,
    allowedParentLevels: [...cfg.allowedParentLevels],
  }));
}

export function getLevelConfig(
  configs: LevelConfig[],
  level: PerformanceLevelNumber
): LevelConfig {
  return (
    configs.find((c) => c.level === level) ??
    DEFAULT_LEVEL_CONFIGS.find((c) => c.level === level)!
  );
}
