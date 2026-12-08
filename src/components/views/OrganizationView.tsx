import { useEffect, useState } from 'react';
import { Plus, Save, Trash2, Users } from 'lucide-react';
import { Organization, ProjectBundle, ResponsiblePerson } from '../../types/models';
import { ConfirmModal } from '../common/ConfirmModal';

interface OrganizationViewProps {
  organization: Organization;
  activeBundle: ProjectBundle | null;
  onSaveOrganization: (org: Organization) => Promise<void>;
  onUpsertResponsible: (person: ResponsiblePerson) => Promise<void>;
  onDeleteResponsible: (personId: string) => Promise<void>;
}

export function OrganizationView({
  organization,
  activeBundle,
  onSaveOrganization,
  onUpsertResponsible,
  onDeleteResponsible,
}: OrganizationViewProps) {
  const [form, setForm] = useState<Organization>(organization);
  const [saving, setSaving] = useState(false);

  // Responsible Person quick add form
  const [respName, setRespName] = useState('');
  const [respPosition, setRespPosition] = useState('');
  const [respUnit, setRespUnit] = useState('');
  const [respCategory, setRespCategory] = useState('Administrator / Kepala Bidang');
  const [deleteTarget, setDeleteTarget] = useState<ResponsiblePerson | null>(null);

  useEffect(() => {
    setForm(organization);
  }, [organization]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveOrganization(form);
    } finally {
      setSaving(false);
    }
  };

  const handleAddResponsible = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBundle || !respPosition.trim()) return;
    const now = new Date().toISOString();
    await onUpsertResponsible({
      id: `resp-${Date.now()}`,
      projectId: activeBundle.project.id,
      name: respName.trim() || respPosition.trim(),
      positionTitle: respPosition.trim(),
      unitName: respUnit.trim() || activeBundle.project.organizationName,
      roleCategory: respCategory,
      createdAt: now,
      updatedAt: now,
    });
    setRespName('');
    setRespPosition('');
    setRespUnit('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Organization Identity Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="border-b border-slate-200 pb-4 mb-5">
          <h2 className="text-lg font-bold text-slate-900">
            Identitas Perangkat Daerah
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Profil instansi pengguna. Nomenklatur jabatan bersifat fleksibel sesuai struktur organisasi masing-masing daerah atau instansi.
          </p>
        </div>

        <form onSubmit={handleSaveOrg} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap Perangkat Daerah
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Singkatan / Nama Pendek OPD
              </label>
              <input
                type="text"
                required
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tingkat Pemerintahan
              </label>
              <input
                type="text"
                value={form.governmentLevel}
                onChange={(e) => setForm({ ...form, governmentLevel: e.target.value })}
                placeholder="Contoh: Pemerintah Kota / Kabupaten / Provinsi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Wilayah / Daerah
              </label>
              <input
                type="text"
                value={form.regionName}
                onChange={(e) => setForm({ ...form, regionName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Resmi Instansi
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kepala Perangkat Daerah
              </label>
              <input
                type="text"
                value={form.headOfAgency}
                onChange={(e) => setForm({ ...form, headOfAgency: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Kantor
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ringkasan Mandat / Tugas Pokok Perangkat Daerah
            </label>
            <textarea
              rows={3}
              value={form.missionSummary}
              onChange={(e) => setForm({ ...form, missionSummary: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Identitas OPD'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Responsible Persons Directory for Active Project */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#0F2547]" />
              <span>Daftar Penanggung Jawab & Unit Kerja</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeBundle
                ? `Proyek aktif: ${activeBundle.project.name}. Jabatan tidak dikunci dan dapat disesuaikan dengan struktur SOTK masing-masing OPD.`
                : 'Pilih proyek aktif terlebih dahulu untuk mengelola penanggung jawab.'}
            </p>
          </div>
        </div>

        {activeBundle && (
          <>
            <form
              onSubmit={handleAddResponsible}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200"
            >
              <input
                type="text"
                required
                value={respPosition}
                onChange={(e) => setRespPosition(e.target.value)}
                placeholder="Nama Jabatan / Peran (wajib)"
                className="sm:col-span-4 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={respUnit}
                onChange={(e) => setRespUnit(e.target.value)}
                placeholder="Bidang / Tim Kerja"
                className="sm:col-span-3 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={respCategory}
                onChange={(e) => setRespCategory(e.target.value)}
                placeholder="Kelompok Peran"
                className="sm:col-span-3 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Jabatan / Penanggung Jawab</th>
                    <th className="py-2.5 px-3">Unit / Bidang</th>
                    <th className="py-2.5 px-3">Kategori Peran</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {activeBundle.responsibles.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        Belum ada daftar penanggung jawab pada proyek ini.
                      </td>
                    </tr>
                  ) : (
                    activeBundle.responsibles.map((person) => (
                      <tr key={person.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {person.positionTitle}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{person.unitName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{person.roleCategory}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(person)}
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded"
                            title="Hapus penanggung jawab"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus Penanggung Jawab?"
        description={`Entri jabatan "${deleteTarget?.positionTitle ?? ''}" akan dihapus dari daftar penanggung jawab proyek ini.`}
        confirmLabel="Hapus"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteResponsible(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
