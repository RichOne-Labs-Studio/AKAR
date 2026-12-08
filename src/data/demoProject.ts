import { cloneDefaultLevelConfigs } from '../constants/defaultLevels';
import { Organization, ProjectBundle } from '../types/models';

export const DEFAULT_PROJECT_ID = 'proj-clean-perangkat-daerah';
export const DEFAULT_ORG_ID = 'org-clean-perangkat-daerah';

export function createDefaultOrganization(): Organization {
  return {
    id: DEFAULT_ORG_ID,
    name: 'Dinas Perangkat Daerah',
    shortName: 'OPD',
    governmentLevel: 'Pemerintah Daerah',
    regionName: 'Nama Wilayah / Kabupaten / Kota',
    headOfAgency: '',
    headNip: '',
    address: '',
    email: '',
    website: '',
    missionSummary: 'Visi dan Misi Perangkat Daerah sesuai RPJMD.',
    updatedAt: new Date().toISOString(),
  };
}

export function createDemoProjectBundle(): ProjectBundle {
  const now = new Date().toISOString();
  const org = createDefaultOrganization();

  return {
    schemaVersion: '1.0.0',
    organization: org,
    project: {
      id: DEFAULT_PROJECT_ID,
      organizationId: org.id,
      organizationName: 'Dinas Perangkat Daerah',
      name: 'Pohon Kinerja Perangkat Daerah',
      description: 'Penyusunan arsitektur kinerja 5 level dan penjabaran cascading perangkat daerah.',
      startYear: new Date().getFullYear(),
      endYear: new Date().getFullYear() + 4,
      status: 'penyusunan',
      isDemo: false,
      levelConfigs: cloneDefaultLevelConfigs(),
      sourceDocuments: [],
      createdAt: now,
      updatedAt: now,
    },
    responsibles: [],
    indicators: [],
    targets: [],
    nodes: [],
    relations: [],
    cascading: [],
    validationOverrides: {},
    auditLogs: [],
  };
}
