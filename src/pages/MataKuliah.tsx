import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookMarked,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  AlertCircle,
  X,
  Search,
  Layers,
  GraduationCap,
  Hash,
} from "lucide-react";
import { Navbar } from "../components/Navbar";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { matakuliahApi, type MataKuliahItem } from "../lib/api";

interface FormState {
  kode: string;
  nama: string;
  sks: string;
  jurusan: string;
  semester: string;
}

const emptyForm: FormState = {
  kode: "",
  nama: "",
  sks: "3",
  jurusan: "",
  semester: "",
};

export function MataKuliah() {
  const [list, setList] = useState<MataKuliahItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<MataKuliahItem | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await matakuliahApi.getAll();
      if (res.success && res.data) {
        setList(res.data);
      } else {
        setError(res.message || "Gagal memuat mata kuliah.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchList();
  }, [fetchList]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (item: MataKuliahItem) => {
    setEditing(item);
    setForm({
      kode: item.kode,
      nama: item.nama,
      sks: String(item.sks ?? 3),
      jurusan: item.jurusan || "",
      semester: item.semester ? String(item.semester) : "",
    });
    setFormError(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.kode.trim() || !form.nama.trim()) {
      setFormError("Kode dan nama mata kuliah wajib diisi.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        kode: form.kode.trim().toUpperCase(),
        nama: form.nama.trim(),
        sks: Number(form.sks) || 3,
        jurusan: form.jurusan.trim() || undefined,
        semester: form.semester ? Number(form.semester) : null,
      };

      const res = editing
        ? await matakuliahApi.update(editing.id, payload)
        : await matakuliahApi.create(payload);

      if (res.success) {
        setShowModal(false);
        setEditing(null);
        setForm(emptyForm);
        fetchList();
      } else {
        setFormError(res.message || "Gagal menyimpan mata kuliah.");
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: MataKuliahItem) => {
    if (
      !window.confirm(
        `Hapus mata kuliah "${item.nama}" (${item.kode})? Tindakan ini tidak bisa dibatalkan.`
      )
    ) {
      return;
    }
    try {
      const res = await matakuliahApi.delete(item.id);
      if (res.success) {
        fetchList();
      } else {
        alert(res.message || "Gagal menghapus mata kuliah.");
      }
    } catch (err: unknown) {
      alert("Error: " + (err instanceof Error ? err.message : "Gagal menghapus mata kuliah."));
    }
  };

  const filtered = list.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.nama.toLowerCase().includes(q) ||
      item.kode.toLowerCase().includes(q) ||
      (item.jurusan || "").toLowerCase().includes(q)
    );
  });

  const totalSks = list.reduce((sum, item) => sum + (item.sks || 0), 0);
  const totalKelas = list.reduce((sum, item) => sum + (item.totalKelas || 0), 0);

  return (
    <div className="min-h-screen text-slate-800 relative overflow-hidden satpamo-page-bg font-sans">
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 relative">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-100/70 border border-sky-200/70 text-sky-800 text-[11px] font-bold uppercase tracking-wider mb-3">
              <BookMarked className="w-3.5 h-3.5" />
              Master Data
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Mata Kuliah
            </h1>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              Katalog mata kuliah kampus. Kelas perkuliahan dibuat di Manajemen Kelas dan
              dapat ditautkan ke salah satu mata kuliah di sini.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={fetchList}
              variant="outline"
              className="glass-pill rounded-xl text-xs font-semibold gap-1.5"
              disabled={loading}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Muat Ulang
            </Button>
            <Button
              onClick={openCreate}
              className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl text-xs font-bold gap-1.5 shadow-md shadow-sky-500/20"
            >
              <Plus className="w-4 h-4" />
              Tambah Mata Kuliah
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Mata Kuliah
              </p>
              <p className="text-xl font-black text-slate-900">{list.length}</p>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Hash className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total SKS
              </p>
              <p className="text-xl font-black text-slate-900">{totalSks}</p>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Terpakai di Kelas
              </p>
              <p className="text-xl font-black text-slate-900">{totalKelas}</p>
            </div>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Cari berdasarkan kode, nama, atau jurusan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 text-sm bg-white shadow-xs"
          />
        </div>

        <div className="glass-panel rounded-3xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 text-xs text-slate-600">
                  <th className="text-left px-4 py-3 font-bold w-32">Kode</th>
                  <th className="text-left px-4 py-3 font-bold">Nama Mata Kuliah</th>
                  <th className="text-center px-4 py-3 font-bold w-20">SKS</th>
                  <th className="text-left px-4 py-3 font-bold hidden md:table-cell">
                    Jurusan / Semester
                  </th>
                  <th className="text-center px-4 py-3 font-bold w-24">Kelas</th>
                  <th className="text-center px-4 py-3 font-bold w-24">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400 text-xs">
                      Memuat mata kuliah...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-14">
                      <div className="space-y-3">
                        <GraduationCap className="w-10 h-10 text-slate-300 mx-auto" />
                        <p className="font-semibold text-slate-700">
                          {search
                            ? `Tidak ada mata kuliah yang cocok dengan "${search}".`
                            : "Belum ada mata kuliah."}
                        </p>
                        {!search && (
                          <Button
                            size="sm"
                            onClick={openCreate}
                            className="bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Tambah Mata Kuliah
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr
                      key={item.id}
                      className="border-t border-slate-100 hover:bg-slate-50/60 transition-colors text-xs"
                    >
                      <td className="px-4 py-3">
                        <span className="inline-flex px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 font-mono font-bold">
                          {item.kode}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 text-sm">{item.nama}</div>
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-slate-700">
                        {item.sks}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-slate-600">
                        {item.jurusan || <span className="text-slate-400">Semua jurusan</span>}
                        {item.semester ? (
                          <span className="text-slate-400"> · Smtr {item.semester}</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                          {item.totalKelas || 0}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => openEdit(item)}
                            className="text-slate-400 hover:text-sky-700 p-1.5 rounded-md hover:bg-sky-50 transition-colors"
                            title="Edit mata kuliah"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(item)}
                            className="text-slate-300 hover:text-red-600 p-1.5 rounded-md hover:bg-red-50 transition-colors"
                            title="Hapus mata kuliah"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-white/80"
            >
              <div className="flex items-center justify-between p-5 border-b border-white/60 bg-white/40">
                <div className="flex items-center gap-2">
                  <BookMarked className="w-5 h-5 text-sky-600" />
                  <h3 className="font-bold text-slate-900 text-base">
                    {editing ? "Edit Mata Kuliah" : "Tambah Mata Kuliah"}
                  </h3>
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {formError && (
                  <div className="p-3 bg-red-500/10 border border-red-400/30 text-red-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5 sm:col-span-1">
                    <Label htmlFor="mk-kode" className="text-xs font-bold text-slate-700">
                      Kode *
                    </Label>
                    <Input
                      id="mk-kode"
                      value={form.kode}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, kode: e.target.value.toUpperCase() }))
                      }
                      placeholder="TIF-301"
                      className="font-mono glass-input rounded-xl"
                      required
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="mk-nama" className="text-xs font-bold text-slate-700">
                      Nama Mata Kuliah *
                    </Label>
                    <Input
                      id="mk-nama"
                      value={form.nama}
                      onChange={(e) => setForm((prev) => ({ ...prev, nama: e.target.value }))}
                      placeholder="Pemrograman Web Lanjut"
                      className="glass-input rounded-xl"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="mk-sks" className="text-xs font-bold text-slate-700">
                      SKS
                    </Label>
                    <Input
                      id="mk-sks"
                      type="number"
                      min={1}
                      max={12}
                      value={form.sks}
                      onChange={(e) => setForm((prev) => ({ ...prev, sks: e.target.value }))}
                      className="glass-input rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mk-jurusan" className="text-xs font-bold text-slate-700">
                      Jurusan (opsional)
                    </Label>
                    <Input
                      id="mk-jurusan"
                      value={form.jurusan}
                      onChange={(e) => setForm((prev) => ({ ...prev, jurusan: e.target.value }))}
                      placeholder="Teknik Informatika"
                      className="glass-input rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mk-semester" className="text-xs font-bold text-slate-700">
                      Semester (opsional)
                    </Label>
                    <Input
                      id="mk-semester"
                      type="number"
                      min={1}
                      max={14}
                      value={form.semester}
                      onChange={(e) => setForm((prev) => ({ ...prev, semester: e.target.value }))}
                      placeholder="3"
                      className="glass-input rounded-xl"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowModal(false)}
                    className="glass-pill rounded-xl"
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={saving}
                    className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl font-bold shadow-md shadow-sky-500/20"
                  >
                    {saving ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Tambah"}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
