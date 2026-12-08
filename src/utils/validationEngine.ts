import { getLevelConfig } from '../constants/defaultLevels';
import {
  ProjectBundle,
  ValidationFinding,
  ValidationStatusCategory,
} from '../types/models';

export function runProjectValidation(bundle: ProjectBundle): ValidationFinding[] {
  const findings: ValidationFinding[] = [];
  const { project, nodes, relations, indicators, targets, validationOverrides } = bundle;
  const projectId = project.id;

  const applyOverride = (finding: ValidationFinding): ValidationFinding => {
    const ov = validationOverrides[finding.id];
    if (!ov) return finding;
    return {
      ...finding,
      humanOverrideStatus: ov.humanOverrideStatus,
      humanReviewNote: ov.humanReviewNote,
      reviewedAt: ov.reviewedAt,
    };
  };

  if (nodes.length === 0) {
    findings.push(
      applyOverride({
        id: `val-${projectId}-empty-tree`,
        projectId,
        ruleCode: 'ISOLATED_NODE',
        status: 'perlu_pemeriksaan',
        title: 'Belum ada simpul kinerja pada proyek ini',
        description:
          'Pohon Kinerja masih kosong. Tambahkan minimal satu simpul Level 1 (Ultimate Outcome) dan simpul turunannya.',
        recommendation: 'Buka menu Pohon Kinerja dan klik Tambah Simpul untuk memulai penyusunan.',
      })
    );
    return findings;
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  // 1. Node checks: indicator, responsible, source, targets, isolated
  let nodesWithCompleteMeta = 0;

  for (const node of nodes) {
    const hasIndicator =
      node.indicatorIds.length > 0 ||
      indicators.some((ind) => ind.nodeIds.includes(node.id));
    const hasResponsible = Boolean(node.responsible && node.responsible.trim().length > 0);
    const hasSource = node.sourceReferences.length > 0;
    const nodeTargets = targets.filter((t) => t.nodeId === node.id && t.targetValue.trim() !== '');
    const hasTargets = nodeTargets.length > 0;

    const connectedRelations = relations.filter(
      (r) => r.sourceNodeId === node.id || r.targetNodeId === node.id
    );
    const isIsolated = nodes.length > 1 && connectedRelations.length === 0;

    if (!hasIndicator) {
      findings.push(
        applyOverride({
          id: `val-no-ind-${node.id}`,
          projectId,
          ruleCode: 'NO_INDICATOR',
          status: 'tidak_sesuai',
          nodeId: node.id,
          title: `Simpul L${node.level} belum memiliki indikator kinerja`,
          description: `Simpul "${node.title}" belum terhubung dengan indikator pengukuran apa pun.`,
          recommendation:
            'Tambahkan atau tautkan indikator kinerja melalui Panel Detail Simpul atau Kamus Indikator.',
        })
      );
    }

    if (!hasResponsible) {
      findings.push(
        applyOverride({
          id: `val-no-resp-${node.id}`,
          projectId,
          ruleCode: 'NO_RESPONSIBLE',
          status: 'tidak_sesuai',
          nodeId: node.id,
          title: `Simpul L${node.level} belum memiliki penanggung jawab`,
          description: `Simpul "${node.title}" belum mencantumkan jabatan atau unit penanggung jawab.`,
          recommendation:
            'Tetapkan penanggung jawab sesuai struktur jabatan instansi pada Panel Detail Simpul.',
        })
      );
    }

    if (!hasSource) {
      findings.push(
        applyOverride({
          id: `val-no-src-${node.id}`,
          projectId,
          ruleCode: 'NO_SOURCE',
          status: 'perlu_pemeriksaan',
          nodeId: node.id,
          title: `Simpul L${node.level} belum mencantumkan dokumen sumber`,
          description: `Simpul "${node.title}" belum memiliki rujukan dokumen perencanaan (Renstra, Renja, IKU, atau PK).`,
          recommendation:
            'Isi judul dokumen sumber beserta halaman atau sheet rujukan agar jejak perencanaan dapat diaudit.',
        })
      );
    }

    if (isIsolated) {
      findings.push(
        applyOverride({
          id: `val-isolated-${node.id}`,
          projectId,
          ruleCode: 'ISOLATED_NODE',
          status: 'tidak_sesuai',
          nodeId: node.id,
          title: `Simpul L${node.level} belum terhubung dalam pohon`,
          description: `Simpul "${node.title}" berdiri sendiri tanpa hubungan induk maupun anak.`,
          recommendation:
            'Hubungkan simpul ini ke simpul lain menggunakan relasi hierarkis atau kontribusi lintas bidang.',
        })
      );
    }

    if (hasIndicator && !hasTargets) {
      findings.push(
        applyOverride({
          id: `val-no-target-${node.id}`,
          projectId,
          ruleCode: 'MISSING_TARGETS',
          status: 'perlu_pemeriksaan',
          nodeId: node.id,
          title: `Target tahunan simpul L${node.level} belum terisi`,
          description: `Simpul "${node.title}" sudah memiliki indikator, tetapi tabel target tahun ${project.startYear}–${project.endYear} masih kosong.`,
          recommendation:
            'Lengkapi nilai target tahunan beserta satuan yang sesuai pada Panel Detail Simpul.',
        })
      );
    }

    if (hasIndicator && hasResponsible && hasSource && !isIsolated && hasTargets) {
      nodesWithCompleteMeta += 1;
    }
  }

  if (nodesWithCompleteMeta > 0) {
    findings.push(
      applyOverride({
        id: `val-${projectId}-complete-nodes`,
        projectId,
        ruleCode: 'NO_INDICATOR',
        status: 'sesuai',
        title: `${nodesWithCompleteMeta} simpul memenuhi kelengkapan metadata inti`,
        description:
          'Simpul tersebut telah memiliki indikator, penanggung jawab, dokumen sumber, relasi pohon, dan target tahunan.',
        recommendation: 'Pertahankan kelengkapan metadata saat melakukan perubahan cabang.',
      })
    );
  }

  // 2. Relation checks: invalid cross-level links & missing contribution explanation
  let validRelationsCount = 0;

  for (const rel of relations) {
    const parent = nodeMap.get(rel.sourceNodeId);
    const child = nodeMap.get(rel.targetNodeId);
    if (!parent || !child) continue;

    const childConfig = getLevelConfig(project.levelConfigs, child.level);
    const isParentLevelAllowed =
      rel.relationType === 'crosscutting' ||
      rel.relationType === 'supporting' ||
      rel.relationType === 'contribution' ||
      rel.relationType === 'prerequisite' ||
      childConfig.allowedParentLevels.includes(parent.level);

    if (!isParentLevelAllowed) {
      findings.push(
        applyOverride({
          id: `val-lvl-link-${rel.id}`,
          projectId,
          ruleCode: 'INVALID_LEVEL_LINK',
          status: 'perlu_pemeriksaan',
          relationId: rel.id,
          nodeId: child.id,
          title: `Relasi lintas level perlu pemeriksaan (L${parent.level} → L${child.level})`,
          description: `Hubungan dari "${parent.title}" (Level ${parent.level}) ke "${child.title}" (Level ${child.level}) tidak termasuk pola induk default (${childConfig.allowedParentLevels.map((l) => `L${l}`).join(', ') || 'Tidak ada'}). Perbedaan nomenklatur antarinstansi tetap dimungkinkan jika substansi kontribusinya logis.`,
          recommendation:
            'Periksa kesesuaian logika kausalitas. Jika memang lintas bidang yang sah, ubah tipe relasi menjadi Crosscutting atau beri catatan penilaian manual.',
        })
      );
    } else if (!rel.explanation || rel.explanation.trim().length < 5) {
      findings.push(
        applyOverride({
          id: `val-no-expl-${rel.id}`,
          projectId,
          ruleCode: 'MISSING_CONTRIBUTION_NOTE',
          status: 'perlu_pemeriksaan',
          relationId: rel.id,
          nodeId: child.id,
          title: `Cabang L${parent.level} → L${child.level} belum memiliki penjelasan kontribusi`,
          description: `Relasi menuju "${child.title}" belum menjelaskan bagaimana hasil tersebut berkontribusi pada induknya.`,
          recommendation:
            'Klik garis relasi pada editor Pohon Kinerja dan isi penjelasan kontribusi kausalitasnya.',
        })
      );
    } else {
      validRelationsCount += 1;
    }
  }

  if (validRelationsCount > 0) {
    findings.push(
      applyOverride({
        id: `val-${projectId}-valid-relations`,
        projectId,
        ruleCode: 'MISSING_CONTRIBUTION_NOTE',
        status: 'sesuai',
        title: `${validRelationsCount} relasi cabang memiliki konfigurasi level dan narasi kontribusi yang jelas`,
        description:
          'Hubungan antar-simpul telah mengikuti konfigurasi level dan menyertakan penjelasan logika kontribusi.',
        recommendation: 'Tinjau secara berkala apabila ada penyesuaian dokumen Renstra/Renja.',
      })
    );
  }

  // 3. Duplicate indicators check (normalized name similarity)
  const nameGroups = new Map<string, typeof indicators>();
  for (const ind of indicators) {
    const normalized = ind.name
      .toLowerCase()
      .replace(/\(ilustratif\)/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normalized) continue;
    const list = nameGroups.get(normalized) ?? [];
    list.push(ind);
    nameGroups.set(normalized, list);
  }

  for (const [normName, group] of nameGroups.entries()) {
    if (group.length > 1) {
      findings.push(
        applyOverride({
          id: `val-dup-ind-${normName.slice(0, 32)}`,
          projectId,
          ruleCode: 'DUPLICATE_INDICATOR',
          status: 'perlu_pemeriksaan',
          indicatorId: group[0].id,
          title: `Terdeteksi ${group.length} indikator dengan nama serupa`,
          description: `Indikator "${group[0].name}" tercatat lebih dari satu kali pada Kamus Indikator. Jika memang mengukur hal yang sama, pertimbangkan menautkan satu indikator ke beberapa simpul daripada menggandakan entri.`,
          recommendation:
            'Periksa di Kamus Indikator apakah kedua indikator perlu digabung atau memiliki definisi operasional berbeda.',
        })
      );
    }
  }

  return findings;
}

export function getEffectiveValidationStatus(
  finding: ValidationFinding
): ValidationStatusCategory {
  return finding.humanOverrideStatus ?? finding.status;
}
