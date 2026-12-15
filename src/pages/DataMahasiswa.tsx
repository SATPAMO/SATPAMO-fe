import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users, Upload, Download, RefreshCw, AlertCircle, X,
  CheckCircle2, MailCheck, Search, UserPlus, HelpCircle, LogOut,
  Radio, Calendar, CalendarDays, BarChart2, Settings,
  FileSpreadsheet, FileText, Check, UploadCloud, History, Clock,
  Inbox,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { getActiveLocationLabel } from "../lib/formatters";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "../components/ui/table";
import {
  mahasiswaApi,
  attendanceApi,
  kelasApi,
  type KelasItem,
  type MahasiswaListRow,
  type ImportRowError,
  type AttendanceRecord,
} from "../lib/api";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_EXT = [".xlsx", ".xls", ".csv"];
const PAGE_SIZE = 20;

const STATUS_LABEL: Record<AttendanceRecord["status"], string> = {
  PRESENT: "Hadir",
  LATE: "Terlambat",
  IZIN: "Izin",
  SAKIT: "Sakit",
  ABSENT: "Alpa",
};

const STATUS_BADGE: Record<AttendanceRecord["status"], string> = {
  PRESENT: "bg-emerald-500/15 text-emerald-800 border-emerald-400/30",
  LATE: "bg-amber-500/15 text-amber-800 border-amber-400/30",
  IZIN: "bg-sky-500/15 text-sky-800 border-sky-400/30",
  SAKIT: "bg-violet-500/15 text-violet-800 border-violet-400/30",
  ABSENT: "bg-rose-500/15 text-rose-800 border-rose-400/30",
};

function formatClock(isoStr: string | null): string {
  if (!isoStr) return "--:--";
  return new Date(isoStr).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatDay(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

interface ImportSummary {
  inserted: number;
  updated: number;
  errors: ImportRowError[];
}

interface StudentFormState {
  nim: string;
  name: string;
  jurusan: string;
  semester: string;
}

const emptyStudentForm: StudentFormState = {
  nim: "",
  name: "",
  jurusan: "",
  semester: "1",
};

/**
 * Nomor halaman yang ditampilkan: selalu halaman pertama & terakhir,
 * plus tetangga halaman aktif, dengan elipsis di antara celah.
 */
function getPageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);

  const result: (number | "...")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) result.push("...");
    result.push(p);
    prev = p;
  }
  return result;
}

export function DataMahasiswa() {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  const [rows, setRows] = useState<MahasiswaListRow[]>([]);
  const [classes, setClasses] = useState<KelasItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal tambah/import mahasiswa
  const [showImportModal, setShowImportModal] = useState(false);
  const [modalMode, setModalMode] = useState<"manual" | "import">("manual");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [studentForm, setStudentForm] = useState<StudentFormState>(emptyStudentForm);
  const [studentFormError, setStudentFormError] = useState<string | null>(null);
  const [addingStudent, setAddingStudent] = useState(false);

  // Modal bantuan
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Modal riwayat absensi per mahasiswa
  const [historyStudent, setHistoryStudent] = useState<MahasiswaListRow | null>(null);
  const [historyRecords, setHistoryRecords] = useState<AttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: false, path: "/" },
    { icon: <Calendar className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: false, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: false, path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", active: false, path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", active: true, path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: false, path: "/pengaturan-kuota" },
  ];

  const locationLabel = getActiveLocationLabel(classes);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchMahasiswa = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await mahasiswaApi.getAll();
      if (res.success && res.data) {
        setRows(res.data);
      } else {
        setError(res.message || "Gagal memuat data mahasiswa.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // fetchMahasiswa hanya mengubah state setelah await, bukan saat render sinkron.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMahasiswa();
  }, [fetchMahasiswa]);

  useEffect(() => {
    let ignore = false;
    kelasApi
      .getAll()
      .then((res) => {
        if (!ignore && res.success && res.data) setClasses(res.data);
      })
      .catch(() => {
        /* label lokasi bersifat opsional; biarkan kosong saat gagal. */
      });
    return () => {
      ignore = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (m) =>
        m.nim.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.jurusan.toLowerCase().includes(q)
    );
  }, [rows, search]);

  // Pagination: 20 baris per halaman, mengikuti hasil filter.
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const goToPage = (target: number) => {
    setPage(Math.min(Math.max(target, 1), totalPages));
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const belumAktivasi = rows.filter((m) => !m.isActivated).length;
  const sudahAktivasi = rows.length - belumAktivasi;
  const belumVerifikasi = rows.filter((m) => m.isActivated && !m.emailVerifiedAt).length;

  const openHistory = async (student: MahasiswaListRow) => {
    setHistoryStudent(student);
    setHistoryRecords([]);
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const res = await attendanceApi.getAll({
        mahasiswaId: student.id,
        all: true,
        limit: 500,
      });
      if (res.success && res.data) {
        setHistoryRecords(res.data);
      } else {
        setHistoryError(res.message || "Gagal memuat riwayat absensi.");
      }
    } catch (err: unknown) {
      setHistoryError(
        err instanceof Error ? err.message : "Terjadi kesalahan jaringan."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeHistory = () => {
    setHistoryStudent(null);
    setHistoryRecords([]);
    setHistoryError(null);
  };

  const historySummary = useMemo(() => {
    const base = { PRESENT: 0, LATE: 0, IZIN: 0, SAKIT: 0, ABSENT: 0 };
    for (const r of historyRecords) {
      if (r.status in base) base[r.status] += 1;
    }
    return base;
  }, [historyRecords]);

  const resetImportState = () => {
    setImportFile(null);
    setIsDragOver(false);
    setCsvError(null);
    setImportSummary(null);
    setStudentForm(emptyStudentForm);
    setStudentFormError(null);
  };

  const openImportModal = () => {
    resetImportState();
    setModalMode("import");
    setShowImportModal(true);
  };

  const openManualModal = () => {
    resetImportState();
    setModalMode("manual");
    setShowImportModal(true);
  };

  const switchModalMode = (mode: "manual" | "import") => {
    setModalMode(mode);
    setCsvError(null);
    setStudentFormError(null);
  };

  const closeImportModal = () => {
    if (importing || addingStudent) return;
    setShowImportModal(false);
    resetImportState();
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const nim = studentForm.nim.trim();
    const name = studentForm.name.trim();
    const jurusan = studentForm.jurusan.trim();
    const semester = Number(studentForm.semester);

    if (!nim || !name || !jurusan) {
      setStudentFormError("NIM, nama, dan jurusan wajib diisi.");
      return;
    }
    if (name.length < 2) {
      setStudentFormError("Nama minimal 2 karakter.");
      return;
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 14) {
      setStudentFormError("Semester harus antara 1-14.");
      return;
    }

    setAddingStudent(true);
    setStudentFormError(null);
    try {
      const res = await mahasiswaApi.create({ nim, name, jurusan, semester });
      if (res.success) {
        triggerToast(`Mahasiswa ${name} berhasil ditambahkan.`);
        setShowImportModal(false);
        resetImportState();
        fetchMahasiswa();
      } else {
        setStudentFormError(
          res.message || res.errors?.[0]?.msg || "Gagal menambahkan mahasiswa."
        );
      }
    } catch (err: unknown) {
      setStudentFormError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat menambahkan mahasiswa."
      );
    } finally {
      setAddingStudent(false);
    }
  };

  const handleDownloadTemplate = () => {
    const header = "nim,nama,jurusan,semester";
    const sample = "253140701111001,Ahmad Pratama,Informatika,3";
    const blob = new Blob([header + "\n" + sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template_mahasiswa_sama.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const acceptFile = (file: File) => {
    setCsvError(null);
    setImportSummary(null);

    const lower = file.name.toLowerCase();
    const isAccepted = ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
    if (!isAccepted) {
      setImportFile(null);
      setCsvError("Format file tidak didukung. Gunakan .xlsx, .xls, atau .csv.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setImportFile(null);
      setCsvError("Ukuran file melebihi 10MB. Pecah file menjadi beberapa bagian.");
      return;
    }

    setImportFile(file);
  };

  const handleImport = async () => {
    if (!importFile) return;
    setImporting(true);
    setCsvError(null);
    try {
      const res = await mahasiswaApi.importFile(importFile);
      if (res.success && res.data) {
        setImportSummary(res.data);
        setImportFile(null);
        triggerToast(
          `Import selesai: ${res.data.inserted} data baru, ${res.data.updated} diperbarui.`
        );
        fetchMahasiswa();
      } else {
        setCsvError(res.message || "Import data mahasiswa gagal.");
      }
    } catch (err: unknown) {
      setCsvError(err instanceof Error ? err.message : "Terjadi kesalahan saat import.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex text-slate-800 relative overflow-hidden"
      style={{
        background:
          "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 25%, #cfe9f8 50%, #e0ecf8 75%, #f0f7ff 100%)",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* Decorative ambient blobs */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-5 right-5 z-50 bg-white/95 backdrop-blur-md text-slate-800 text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-sky-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className="w-60 shrink-0 flex flex-col py-6 px-4 gap-4 sidebar-glass z-10">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-11 h-11 rounded-2xl glass-panel p-1 border border-white/80 shadow-sm flex items-center justify-center shrink-0">
            <img
              src="/logo-transparent.png"
              alt="SATPAMO Logo"
              className="w-full h-full object-contain drop-shadow-sm"
            />
          </div>
          <div>
            <h1 className="text-2xl font-black text-sky-600 tracking-tight leading-none drop-shadow-xs">
              SATPAMO
            </h1>
            <p className="text-slate-500 font-black text-[10px] tracking-widest mt-1 uppercase">
              ADMIN PANEL
            </p>
          </div>
        </div>

        {/* Profile Card */}
        <div className="flex items-center gap-3 bg-white/50 border border-white/60 rounded-2xl px-3 py-2.5">
          <AccountAvatar />
          <div className="min-w-0">
            <p className="text-slate-900 text-xs font-black leading-tight truncate">
              {dosen?.username ?? "Dosen"}
            </p>
            <p className="text-slate-500 text-[10px] font-bold truncate">
              {dosen?.email ?? "-"}
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex flex-col gap-1.5 flex-1 mt-2">
          {navItems.map((item) => (
            <button
              key={item.label}
              onClick={() => navigate(item.path)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all text-left ${
                item.active
                  ? "bg-white/85 text-sky-800 font-extrabold shadow-sm border border-white/90"
                  : "text-slate-700 hover:bg-white/40 hover:text-slate-950 font-semibold"
              }`}
            >
              {item.icon}
              <span className="flex-1">{item.label}</span>
              {item.active && (
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-sky-200 shrink-0" />
              )}
            </button>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div className="flex flex-col gap-1 border-t border-slate-200/50 pt-3">
          <button
            onClick={() => setShowHelpModal(true)}
            className="flex items-center gap-2 text-slate-800 hover:text-black text-xs px-2 py-2 rounded-lg hover:bg-white/20 transition-all font-semibold"
          >
            <HelpCircle className="w-4 h-4" />
            Bantuan SATPAMO
          </button>
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="flex items-center gap-2 text-red-500 hover:text-red-700 text-xs px-2 py-2 rounded-lg hover:bg-red-50/50 transition-all font-bold"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto no-scrollbar px-7 py-5 relative z-10 flex flex-col gap-5 w-full min-w-0">
        <TopHeaderBar
          locationLabel={locationLabel}
          onRefresh={fetchMahasiswa}
          isRefreshing={loading}
          refreshTitle="Perbarui Data Mahasiswa"
        />

        <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
          <button
            onClick={() => navigate("/")}
            className="hover:text-slate-800 transition-colors flex items-center gap-1"
          >
            <span>Beranda</span>
          </button>
          <span>&gt;</span>
          <span className="text-slate-800 font-bold">Data Mahasiswa</span>
        </div>

        {/* Page Title & Action Button */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-sky-950 tracking-tight">Data Mahasiswa</h1>
            <p className="text-sky-900/85 text-sm font-medium mt-0.5">
              Database master mahasiswa. Email &amp; password diisi sendiri oleh mahasiswa di aplikasi mobile.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <button
              onClick={fetchMahasiswa}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/70 hover:bg-white/90 border border-white/80 text-slate-800 text-xs font-bold shadow-sm transition-all disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-600" : ""}`} />
              Refresh
            </button>
            <button
              onClick={openManualModal}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/70 hover:bg-white/90 border border-white/80 text-slate-800 text-xs font-bold shadow-sm transition-all"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Mahasiswa
            </button>
            <button
              onClick={openImportModal}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white text-xs font-bold shadow-md shadow-sky-500/20 transition-all"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Mahasiswa
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-2xl glass-warning text-red-700 text-sm flex items-center gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {/* Ringkasan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-600 border border-sky-200/70 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Total Mahasiswa
              </span>
              <strong className="text-xl font-extrabold text-slate-900">{rows.length}</strong>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Sudah Aktivasi
              </span>
              <strong className="text-xl font-extrabold text-slate-900">{sudahAktivasi}</strong>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 border border-blue-200/70 flex items-center justify-center shrink-0">
              <MailCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Belum Verifikasi Email
              </span>
              <strong className="text-xl font-extrabold text-slate-900">{belumVerifikasi}</strong>
            </div>
          </div>
          <div className="glass-panel rounded-2xl p-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 border border-amber-200/70 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Belum Aktivasi
              </span>
              <strong className="text-xl font-extrabold text-slate-900">{belumAktivasi}</strong>
            </div>
          </div>
        </div>

        {/* Tabel */}
        <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">
              Daftar Mahasiswa{" "}
              <span className="text-slate-400 font-medium text-sm">({filtered.length})</span>
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Cari NIM, nama, atau jurusan..."
                className="pl-9 text-sm glass-input rounded-xl"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-white/40 animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-14 px-4">
              <div className="w-14 h-14 rounded-2xl bg-sky-100/80 text-sky-600 border border-sky-200/70 flex items-center justify-center mx-auto mb-4 shadow-xs">
                <Users className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">
                {search ? "Tidak ada mahasiswa yang cocok" : "Belum ada data mahasiswa"}
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto mt-1 mb-6">
                {search
                  ? `Kata kunci "${search}" tidak menemukan hasil. Coba kata kunci lain.`
                  : "Tambahkan mahasiswa satu per satu, atau import file CSV/Excel berisi kolom nim, nama, dan jurusan untuk mengisi database master."}
              </p>
              {!search && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Button
                    onClick={openManualModal}
                    className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white gap-2 rounded-xl font-bold shadow-md shadow-sky-500/20"
                  >
                    <UserPlus className="w-4 h-4" /> Tambah Mahasiswa
                  </Button>
                  <Button
                    variant="outline"
                    onClick={openImportModal}
                    className="glass-pill text-slate-700 gap-2 rounded-xl font-bold"
                  >
                    <Upload className="w-4 h-4" /> Import Mahasiswa
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 text-center">No</TableHead>
                  <TableHead className="w-40">NIM</TableHead>
                  <TableHead>Nama Mahasiswa</TableHead>
                  <TableHead className="hidden sm:table-cell">Jurusan</TableHead>
                  <TableHead className="text-center w-24">Semester</TableHead>
                  <TableHead className="text-center w-36">Status Akun</TableHead>
                  <TableHead className="text-center w-24">Riwayat</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((m, idx) => (
                  <TableRow key={m.id} className="text-xs hover:bg-slate-50/60 transition-colors">
                    <TableCell className="text-center font-medium text-slate-400">
                      {(safePage - 1) * PAGE_SIZE + idx + 1}
                    </TableCell>
                    <TableCell className="font-mono font-bold text-slate-900">{m.nim}</TableCell>
                    <TableCell>
                      <div className="font-semibold text-slate-900">{m.name}</div>
                      {m.email && <div className="text-[11px] text-slate-400">{m.email}</div>}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-slate-600">
                      {m.jurusan}
                    </TableCell>
                    <TableCell className="text-center text-slate-600">{m.semester}</TableCell>
                    <TableCell className="text-center">
                      {m.isActivated && m.emailVerifiedAt ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-800 border border-emerald-400/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Email Terverifikasi
                        </span>
                      ) : m.isActivated ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-blue-500/15 text-blue-800 border border-blue-400/30">
                          <MailCheck className="w-3 h-3" />
                          Menunggu Verifikasi
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-800 border border-amber-400/30">
                          Belum Aktivasi
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <button
                        type="button"
                        onClick={() => openHistory(m)}
                        title={`Lihat riwayat absensi ${m.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/70 hover:bg-white border border-white/80 text-sky-700 hover:text-sky-800 text-[11px] font-bold shadow-2xs transition-all"
                      >
                        <History className="w-3 h-3" />
                        Riwayat
                      </button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {/* Pagination */}
          {!loading && filtered.length > PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500 font-medium">
                Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} dari {filtered.length} mahasiswa
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => goToPage(safePage - 1)}
                  disabled={safePage === 1}
                  className="px-3 py-1.5 rounded-xl bg-white/70 hover:bg-white/90 border border-white/80 text-slate-700 text-xs font-bold shadow-2xs transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Sebelumnya
                </button>

                {getPageNumbers(safePage, totalPages).map((p) =>
                  p === "..." ? (
                    <span key={`gap-${p}`} className="px-1.5 text-slate-400 text-xs select-none">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      className={`w-8 h-8 rounded-xl text-xs font-bold transition-all ${
                        p === safePage
                          ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/20"
                          : "bg-white/70 hover:bg-white/90 border border-white/80 text-slate-700 shadow-2xs"
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => goToPage(safePage + 1)}
                  disabled={safePage === totalPages}
                  className="px-3 py-1.5 rounded-xl bg-white/70 hover:bg-white/90 border border-white/80 text-slate-700 text-xs font-bold shadow-2xs transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* =========================================================================
          MODAL: Import Data Mahasiswa (.xlsx / .xls / .csv)
      ========================================================================= */}
      <AnimatePresence>
        {showImportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-xl overflow-hidden p-6"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 border-b border-white/60">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      modalMode === "manual"
                        ? "bg-sky-100 text-sky-700"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {modalMode === "manual" ? (
                      <UserPlus className="w-5 h-5" />
                    ) : (
                      <FileSpreadsheet className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      {modalMode === "manual" ? "Tambah Mahasiswa" : "Import Data Mahasiswa"}
                    </h3>
                    <p className="text-slate-500 text-xs mt-0.5">
                      {modalMode === "manual"
                        ? "Isi data satu mahasiswa secara manual"
                        : "Mendukung format file Excel (.xlsx, .xls) dan .csv"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={closeImportModal}
                  disabled={importing || addingStudent}
                  aria-label="Tutup modal"
                  className="text-slate-400 hover:text-slate-600 transition-colors disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="py-4 space-y-4">
                {/* Mode Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100/80 border border-white/70">
                  <button
                    type="button"
                    onClick={() => switchModalMode("manual")}
                    aria-pressed={modalMode === "manual"}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                      modalMode === "manual"
                        ? "bg-white text-sky-800 shadow-sm border border-white/90"
                        : "text-slate-600 hover:bg-white/50"
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Tambah Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => switchModalMode("import")}
                    aria-pressed={modalMode === "import"}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                      modalMode === "import"
                        ? "bg-white text-sky-800 shadow-sm border border-white/90"
                        : "text-slate-600 hover:bg-white/50"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import File
                  </button>
                </div>

                {modalMode === "manual" ? (
                  <form
                    id="mhs-add-student-form"
                    onSubmit={handleAddStudent}
                    className="space-y-4"
                  >
                    {studentFormError && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{studentFormError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="mhs-add-nim" className="text-xs font-bold text-slate-700">
                          NIM *
                        </Label>
                        <Input
                          id="mhs-add-nim"
                          value={studentForm.nim}
                          onChange={(e) =>
                            setStudentForm((prev) => ({ ...prev, nim: e.target.value }))
                          }
                          placeholder="253140701111001"
                          className="font-mono glass-input rounded-xl"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="mhs-add-nama" className="text-xs font-bold text-slate-700">
                          Nama Lengkap *
                        </Label>
                        <Input
                          id="mhs-add-nama"
                          value={studentForm.name}
                          onChange={(e) =>
                            setStudentForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          placeholder="Nama lengkap mahasiswa"
                          className="glass-input rounded-xl"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="mhs-add-jurusan" className="text-xs font-bold text-slate-700">
                          Jurusan *
                        </Label>
                        <Input
                          id="mhs-add-jurusan"
                          value={studentForm.jurusan}
                          onChange={(e) =>
                            setStudentForm((prev) => ({ ...prev, jurusan: e.target.value }))
                          }
                          placeholder="Teknologi Informasi"
                          className="glass-input rounded-xl"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="mhs-add-semester" className="text-xs font-bold text-slate-700">
                          Semester *
                        </Label>
                        <Input
                          id="mhs-add-semester"
                          type="number"
                          min={1}
                          max={14}
                          value={studentForm.semester}
                          onChange={(e) =>
                            setStudentForm((prev) => ({ ...prev, semester: e.target.value }))
                          }
                          className="glass-input rounded-xl"
                          required
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Email dan password tidak perlu diisi sekarang — mahasiswa mengaktifkan akunnya
                      sendiri lewat aplikasi mobile.
                    </p>
                  </form>
                ) : (
                  <>
                {/* Download Template Banner */}
                <div className="flex items-center justify-between gap-3 bg-sky-50 border border-sky-200/70 p-3.5 rounded-2xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-5 h-5 text-sky-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-sky-950">Gunakan Format Template</p>
                      <p className="text-[11px] text-sky-800/80 truncate">
                        Kolom: nim, nama, jurusan, semester (semester opsional)
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleDownloadTemplate}
                    type="button"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-sky-100 text-sky-700 text-xs font-bold border border-sky-200 shadow-2xs shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Template</span>
                  </button>
                </div>

                {/* Dropzone */}
                {!importSummary && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) acceptFile(file);
                    }}
                    className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
                      isDragOver
                        ? "border-sky-500 bg-sky-50/60"
                        : importFile
                          ? "border-emerald-400 bg-emerald-50/30"
                          : "border-slate-200 hover:border-sky-400 bg-slate-50/50"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      id="mhs-import-file-input"
                      accept=".xlsx,.xls,.csv"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) acceptFile(file);
                      }}
                      className="hidden"
                    />

                    {importFile ? (
                      <div className="flex flex-col items-center">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-2 shadow-2xs">
                          <FileSpreadsheet className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-bold text-slate-800">{importFile.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {(importFile.size / 1024).toFixed(1)} KB • Siap diproses
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setImportFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = "";
                          }}
                          className="mt-3 text-xs text-rose-600 hover:underline font-semibold"
                        >
                          Ganti file lain
                        </button>
                      </div>
                    ) : (
                      <label htmlFor="mhs-import-file-input" className="cursor-pointer block">
                        <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 mx-auto flex items-center justify-center mb-2">
                          <UploadCloud className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-bold text-slate-800">
                          Tarik file ke sini, atau{" "}
                          <span className="text-sky-600 hover:underline">pilih file</span>
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Mendukung format .xlsx, .xls, dan .csv (Maksimal 10MB)
                        </p>
                      </label>
                    )}
                  </div>
                )}

                {csvError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{csvError}</span>
                  </div>
                )}

                {/* Import Summary Result Banner */}
                {importSummary && (
                  <div className="space-y-3">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-emerald-950">
                      <div className="flex items-center gap-2 font-bold text-sm mb-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>Import Berhasil Diselesaikan!</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Data Baru</p>
                          <p className="font-extrabold text-base text-slate-800">
                            {importSummary.inserted}
                          </p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Diperbarui</p>
                          <p className="font-extrabold text-base text-slate-800">
                            {importSummary.updated}
                          </p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Gagal</p>
                          <p className="font-extrabold text-base text-slate-800">
                            {importSummary.errors.length}
                          </p>
                        </div>
                      </div>
                    </div>

                    {importSummary.errors.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 text-xs">
                        <div className="flex items-center gap-2 font-bold text-amber-900 mb-1.5">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Baris Gagal Diproses ({importSummary.errors.length}):</span>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1 pl-1">
                          {importSummary.errors.map((err, idx) => (
                            <p key={idx} className="text-[11px] leading-relaxed text-amber-800/90">
                              • <strong className="font-mono">{err.nim || "(tanpa NIM)"}</strong>:{" "}
                              {err.reason}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Mahasiswa belum terdaftar ke kelas mana pun. Email aktivasi tidak dikirim
                      otomatis — mahasiswa mengaktifkan akunnya sendiri lewat aplikasi mobile.
                    </p>
                  </div>
                )}
                  </>
                )}
              </div>

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                {modalMode === "manual" ? (
                  <>
                    <button
                      type="button"
                      disabled={addingStudent}
                      onClick={closeImportModal}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors disabled:opacity-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      form="mhs-add-student-form"
                      disabled={addingStudent}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all"
                    >
                      {addingStudent ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Tambah Mahasiswa</span>
                        </>
                      )}
                    </button>
                  </>
                ) : importSummary ? (
                  <button
                    type="button"
                    onClick={closeImportModal}
                    className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-xs transition-colors"
                  >
                    Selesai &amp; Tutup
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={closeImportModal}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={!importFile || importing}
                      onClick={handleImport}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all"
                    >
                      {importing ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Memproses Import...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Mulai Import Data</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: Riwayat Absensi per Mahasiswa
      ========================================================================= */}
      <AnimatePresence>
        {historyStudent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in"
            onClick={closeHistory}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-3xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 p-5 border-b border-white/60 bg-white/40">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 border border-sky-200/70 flex items-center justify-center shrink-0">
                    <History className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 text-base truncate">
                      Riwayat Absensi — {historyStudent.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5 truncate">
                      {historyStudent.nim} • {historyStudent.jurusan} • Semester{" "}
                      {historyStudent.semester}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeHistory}
                  className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/40 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Ringkasan */}
              <div className="grid grid-cols-5 gap-2 px-5 pt-4">
                {(["PRESENT", "LATE", "IZIN", "SAKIT", "ABSENT"] as const).map((s) => (
                  <div
                    key={s}
                    className={`rounded-2xl border px-2 py-2.5 text-center ${STATUS_BADGE[s]}`}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                      {STATUS_LABEL[s]}
                    </p>
                    <p className="text-base font-extrabold leading-tight">
                      {historySummary[s]}
                    </p>
                  </div>
                ))}
              </div>

              {/* Isi */}
              <div className="p-5 overflow-y-auto no-scrollbar">
                {historyLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-11 rounded-xl bg-white/40 animate-pulse" />
                    ))}
                  </div>
                ) : historyError ? (
                  <div className="p-4 rounded-2xl glass-warning text-red-700 text-sm flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 shrink-0 text-red-500" />
                    <span>{historyError}</span>
                  </div>
                ) : historyRecords.length === 0 ? (
                  <div className="text-center py-10">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 border border-slate-200 flex items-center justify-center mx-auto mb-3">
                      <Clock className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">
                      Belum ada catatan absensi
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Mahasiswa ini belum pernah tercatat pada sesi presensi mana pun.
                    </p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-28">Tanggal</TableHead>
                        <TableHead>Kelas</TableHead>
                        <TableHead className="text-center w-16">Pert.</TableHead>
                        <TableHead className="text-center w-20">Masuk</TableHead>
                        <TableHead className="text-center w-24">Status</TableHead>
                        <TableHead>Catatan</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyRecords.map((r) => (
                        <TableRow key={r.id} className="text-xs">
                          <TableCell className="font-semibold text-slate-800 whitespace-nowrap">
                            {formatDay(r.date)}
                          </TableCell>
                          <TableCell className="text-slate-600">
                            {r.kelas ? r.kelas.nama : "—"}
                          </TableCell>
                          <TableCell className="text-center text-slate-600">
                            {r.pertemuanKe ?? "—"}
                          </TableCell>
                          <TableCell className="text-center font-mono text-slate-700">
                            {formatClock(r.checkIn)}
                          </TableCell>
                          <TableCell className="text-center">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${STATUS_BADGE[r.status]}`}
                            >
                              {STATUS_LABEL[r.status]}
                            </span>
                          </TableCell>
                          <TableCell className="text-slate-500 max-w-[180px] truncate">
                            {r.notes || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-white/60 bg-white/40">
                <p className="text-[11px] text-slate-500 font-medium">
                  {historyLoading
                    ? "Memuat riwayat…"
                    : `${historyRecords.length} catatan absensi`}
                </p>
                <Button
                  type="button"
                  onClick={closeHistory}
                  className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl font-bold text-xs h-9"
                >
                  Tutup
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Bantuan */}
      <AnimatePresence>
        {showHelpModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-white/80"
            >
              <div className="flex items-center justify-between p-5 border-b border-white/60 bg-white/40">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-sky-600" />
                  <h3 className="font-bold text-slate-900 text-base">Bantuan Data Mahasiswa</h3>
                </div>
                <button
                  onClick={() => setShowHelpModal(false)}
                  className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-3 text-xs text-slate-700 leading-relaxed">
                <p>
                  <strong>Menambah mahasiswa:</strong> siapkan file .xlsx, .xls, atau .csv dengan
                  header{" "}
                  <code className="font-mono text-[11px] bg-white/60 px-1 rounded">nim</code>,{" "}
                  <code className="font-mono text-[11px] bg-white/60 px-1 rounded">nama</code>,{" "}
                  <code className="font-mono text-[11px] bg-white/60 px-1 rounded">jurusan</code>, dan
                  opsional{" "}
                  <code className="font-mono text-[11px] bg-white/60 px-1 rounded">semester</code>.
                </p>
                <p>
                  <strong>Import bersifat upsert:</strong> NIM yang sudah ada akan diperbarui
                  nama/jurusan/semesternya. Password dan email milik mahasiswa tidak pernah ditimpa.
                </p>
                <p>
                  <strong>Aktivasi mandiri:</strong> mahasiswa memasukkan NIM dan nama di aplikasi mobile,
                  membuat email serta password sendiri. Sistem kemudian mengirim tautan verifikasi ke email
                  itu — login baru bisa dipakai setelah email diverifikasi.
                </p>
                <p>
                  <strong>Import tidak mendaftarkan ke kelas.</strong> Untuk memasukkan mahasiswa ke
                  kelas, buka detail kelas lalu gunakan tab Mahasiswa atau import Excel di Manajemen
                  Jadwal.
                </p>
              </div>
              <div className="flex justify-end p-5 border-t border-white/60 bg-white/40">
                <Button
                  type="button"
                  onClick={() => setShowHelpModal(false)}
                  className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl font-bold"
                >
                  Mengerti
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
