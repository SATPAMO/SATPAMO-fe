import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radio,
  Calendar as CalendarIcon,
  BarChart2,
  Settings,
  HelpCircle,
  LogOut,
  Plus,
  Search,
  ChevronDown,
  List,
  CalendarDays,
  Edit3,
  Clock,
  MapPin,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Bell,
  X,
  CheckCircle2,
  FileText,
  BookOpen,
  CalendarCheck,
  Save,
  FileSpreadsheet,
  UploadCloud,
  Download,
  Check,
  Trash2,
  Loader2
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { kelasApi, type KelasItem } from "../lib/api";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { getActiveLocationLabel } from "../lib/formatters";

export interface JadwalItem {
  id: number | string;
  sesi: number;
  mataKuliah: string;
  kelas: string;
  hari: string;
  jamMulai: string;
  jamSelesai: string;
  ruangan: string;
  status: "ongoing" | "upcoming" | "unscheduled";
  kelasId?: string;
  jadwalId?: string | number | null;
  totalMahasiswa?: number;
}

const HARI_ORDER = ["SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU", "MINGGU"];

/** Nama hari + jam untuk tanggal yang dipilih dosen (jadwal disimpan per-hari, mingguan). */
function hariFromDate(dateStr: string): string {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return "";
  const idx = new Date(y, m - 1, d).getDay();
  return HARI_ORDER[(idx + 6) % 7] ?? "";
}

/** "08:00" -> "08.00 WIB" untuk tampilan tabel. */
function formatJam(jam?: string | null): string {
  if (!jam) return "-";
  return `${jam.replace(":", ".")} WIB`;
}

function nowJakarta(): { hari: string; jam: string } {
  const shortDayToIndo: Record<string, string> = {
    Mon: "SENIN",
    Tue: "SELASA",
    Wed: "RABU",
    Thu: "KAMIS",
    Fri: "JUMAT",
    Sat: "SABTU",
    Sun: "MINGGU",
  };
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    hari: shortDayToIndo[get("weekday")] ?? get("weekday").toUpperCase(),
    jam: `${get("hour")}:${get("minute")}`,
  };
}

/** Jadwal berulang mingguan: "ongoing" hanya bila hari & jam saat ini cocok. */
function resolveStatus(hari: string, jamMulai: string, jamSelesai: string): JadwalItem["status"] {
  if (!HARI_ORDER.includes(hari)) return "unscheduled";
  const now = nowJakarta();
  if (now.hari === hari && now.jam >= jamMulai && now.jam < jamSelesai) return "ongoing";
  return "upcoming";
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Tanggal terdekat (termasuk hari ini) untuk sebuah hari, dipakai saat modal dibuka. */
function nextDateForHari(hari: string): string {
  const today = new Date();
  const idx = HARI_ORDER.indexOf(hari);
  if (idx < 0) return toDateInputValue(today);
  const diff = (idx - ((today.getDay() + 6) % 7) + 7) % 7;
  return toDateInputValue(new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff));
}


/** Kelas tanpa jadwal tetap ditampilkan, ditandai belum dijadwalkan. */
function mapKelasToJadwal(classes: KelasItem[]): JadwalItem[] {
  const items: JadwalItem[] = [];

  classes.forEach((k) => {
    const jadwals = k.jadwals || k.jadwal || [];
    const totalMahasiswa = k.totalMahasiswa ?? k._count?.mahasiswas ?? 0;

    if (jadwals.length === 0) {
      items.push({
        id: k.id,
        sesi: 1,
        mataKuliah: k.nama,
        kelas: k.kode,
        hari: "",
        jamMulai: "",
        jamSelesai: "",
        ruangan: "",
        status: "unscheduled",
        kelasId: k.id,
        jadwalId: null,
        totalMahasiswa,
      });
      return;
    }

    jadwals.forEach((j, idx) => {
      items.push({
        id: j.id,
        sesi: idx + 1,
        mataKuliah: k.nama,
        kelas: k.kode,
        hari: j.hari,
        jamMulai: j.jamMulai,
        jamSelesai: j.jamSelesai,
        ruangan: j.ruangan ?? "",
        status: resolveStatus(j.hari, j.jamMulai, j.jamSelesai),
        kelasId: k.id,
        jadwalId: j.id,
        totalMahasiswa,
      });
    });
  });

  return items.sort(
    (a, b) =>
      (HARI_ORDER.indexOf(a.hari) + 1 || 99) - (HARI_ORDER.indexOf(b.hari) + 1 || 99) ||
      a.jamMulai.localeCompare(b.jamMulai)
  );
}

export const ManajemenJadwal = () => {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  // Schedule data state
  const [jadwalList, setJadwalList] = useState<JadwalItem[]>([]);
  const [rawClasses, setRawClasses] = useState<KelasItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters & Views
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedKelas, setSelectedKelas] = useState("Semua Kelas");
  const [selectedStatus, setSelectedStatus] = useState("Semua Status");
  const [viewMode, setViewMode] = useState<"daftar" | "kalender">("daftar");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals
  const [editingJadwal, setEditingJadwal] = useState<JadwalItem | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState<JadwalItem | null>(null);
  const [showBapGuideModal, setShowBapGuideModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Import Modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    totalRows: number;
    classesProcessed: number;
    classesCreated: number;
    classesUpdated: number;
    schedulesCreated: number;
    studentsCreated: number;
    studentsUpdated: number;
    studentsEnrolled: number;
    alreadyEnrolled: number;
    emailsSent?: number;
    errors: { kode?: string; jadwal?: string; reason: string; type?: string }[];
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [sendActivationEmail, setSendActivationEmail] = useState(true);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const fetchJadwal = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await kelasApi.getAll();
      if (res.success && Array.isArray(res.data)) {
        setRawClasses(res.data);
        setJadwalList(mapKelasToJadwal(res.data));
      } else {
        showToast(res.message || "Gagal memuat jadwal dari server.");
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Gagal memuat jadwal dari server.");
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    // Dimuat sekali saat mount; state hanya berubah setelah await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchJadwal();
  }, [fetchJadwal]);

  const handleDownloadTemplate = () => {
    const csvHeader = "kode_kelas,nama_kelas,hari,jam_mulai,jam_selesai,ruangan,nim,nama_mahasiswa,jurusan,email\n";
    const sampleRows = [
      "IF101,Algoritma Pemrograman,SENIN,08:00,10:30,Lab Komputer 1,202401001,Budi Santoso,Teknik Informatika,budi@kampus.ac.id",
      "IF101,Algoritma Pemrograman,SENIN,08:00,10:30,Lab Komputer 1,202401002,Siti Aminah,Teknik Informatika,siti@kampus.ac.id",
      "IF201,Basis Data,RABU,13:00,15:30,Ruang Teori 302,202401001,Budi Santoso,Teknik Informatika,budi@kampus.ac.id",
    ].join("\n");
    const blob = new Blob([csvHeader + sampleRows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "template_import_jadwal.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Template CSV berhasil diunduh!");
  };

  const handleExecuteImport = async () => {
    if (!importFile) {
      showToast("Pilih file .xlsx atau .csv terlebih dahulu!");
      return;
    }

    setIsImporting(true);
    setImportSummary(null);

    try {
      const res = await kelasApi.importFile(importFile, sendActivationEmail);
      if (res.success && res.data) {
        setImportSummary(res.data);
        showToast("Import data berhasil diproses!");
        await fetchJadwal();
      } else {
        showToast(res.message || "Import selesai dengan catatan.");
      }
    } catch (err: unknown) {
      showToast((err as Error).message || "Gagal mengimpor file.");
    } finally {
      setIsImporting(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchJadwal();
    setIsRefreshing(false);
    showToast("Data jadwal perkuliahan berhasil diperbarui!");
  };

  // Edit form state
  const [editForm, setEditForm] = useState({
    tanggal: "",
    jamMulai: "08:00",
    jamSelesai: "10:30",
    ruangan: "",
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // New Schedule form state
  const [newForm, setNewForm] = useState({
    kelasId: "",
    tanggal: "",
    jamMulai: "08:00",
    jamSelesai: "10:30",
    ruangan: "",
  });
  const [isSavingNew, setIsSavingNew] = useState(false);

  const locationLabel = getActiveLocationLabel(rawClasses);

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: false, path: "/" },
    { icon: <CalendarIcon className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: true, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: false, path: "/statistik-kelas" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: false, path: "/pengaturan-kuota" },
  ];

  const openEditModal = (item: JadwalItem) => {
    setEditingJadwal(item);
    setEditForm({
      tanggal: nextDateForHari(item.hari),
      jamMulai: item.jamMulai || "08:00",
      jamSelesai: item.jamSelesai || "10:30",
      ruangan: item.ruangan,
    });
  };

  // Backend belum punya PUT jadwal: perubahan = hapus jadwal lama lalu buat ulang.
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJadwal?.kelasId) return;

    const hari = hariFromDate(editForm.tanggal);
    if (!hari) {
      showToast("Pilih tanggal jadwal terlebih dahulu.");
      return;
    }
    if (editForm.jamMulai >= editForm.jamSelesai) {
      showToast("Jam selesai harus lebih besar dari jam mulai.");
      return;
    }

    setIsSavingEdit(true);
    try {
      // Simpan jadwal baru dulu; jadwal lama baru dihapus kalau penyimpanan berhasil
      // supaya jadwal tidak hilang saat server menolak (bentrok dosen/ruangan).
      const res = await kelasApi.addJadwal(editingJadwal.kelasId, {
        hari,
        jamMulai: editForm.jamMulai,
        jamSelesai: editForm.jamSelesai,
        ruangan: editForm.ruangan.trim() || undefined,
      });

      if (!res.success) {
        showToast(res.message || "Gagal menyimpan jadwal.");
        await fetchJadwal();
        return;
      }

      if (editingJadwal.jadwalId) {
        await kelasApi.deleteJadwal(editingJadwal.kelasId, editingJadwal.jadwalId);
      }

      setEditingJadwal(null);
      await fetchJadwal();
      showToast(`Jadwal ${hari} ${editForm.jamMulai}-${editForm.jamSelesai} berhasil disimpan.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan jadwal.");
      await fetchJadwal();
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCreateJadwal = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!newForm.kelasId) {
      showToast("Pilih kelas terlebih dahulu.");
      return;
    }
    const hari = hariFromDate(newForm.tanggal);
    if (!hari) {
      showToast("Pilih tanggal jadwal terlebih dahulu.");
      return;
    }
    if (newForm.jamMulai >= newForm.jamSelesai) {
      showToast("Jam selesai harus lebih besar dari jam mulai.");
      return;
    }

    setIsSavingNew(true);
    try {
      const res = await kelasApi.addJadwal(newForm.kelasId, {
        hari,
        jamMulai: newForm.jamMulai,
        jamSelesai: newForm.jamSelesai,
        ruangan: newForm.ruangan.trim() || undefined,
      });

      if (!res.success) {
        showToast(res.message || "Gagal menyimpan jadwal.");
        return;
      }

      setShowAddModal(false);
      await fetchJadwal();
      showToast(`Jadwal ${hari} ${newForm.jamMulai}-${newForm.jamSelesai} berhasil ditambahkan.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan jadwal.");
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleDeleteJadwal = async (item: JadwalItem) => {
    if (!item.kelasId || !item.jadwalId) return;
    if (!window.confirm(`Hapus jadwal ${item.hari} ${item.jamMulai}-${item.jamSelesai} dari kelas ${item.kelas}?`)) {
      return;
    }
    try {
      const res = await kelasApi.deleteJadwal(item.kelasId, item.jadwalId);
      if (!res.success) {
        showToast(res.message || "Gagal menghapus jadwal.");
        return;
      }
      await fetchJadwal();
      showToast("Jadwal berhasil dihapus.");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus jadwal.");
    }
  };

  const handleOpenAddModal = () => {
    setNewForm({
      kelasId: rawClasses[0]?.id ?? "",
      tanggal: toDateInputValue(new Date()),
      jamMulai: "08:00",
      jamSelesai: "10:30",
      ruangan: "",
    });
    setShowAddModal(true);
  };

  // Filtered jadwal list
  const filteredJadwal = jadwalList.filter((item) => {
    const term = searchTerm.toLowerCase();
    const matchSearch =
      item.mataKuliah.toLowerCase().includes(term) ||
      item.ruangan.toLowerCase().includes(term) ||
      item.kelas.toLowerCase().includes(term) ||
      item.hari.toLowerCase().includes(term) ||
      String(item.sesi).includes(term);

    const matchKelas = selectedKelas === "Semua Kelas" || item.kelas === selectedKelas;

    let matchStatus = true;
    if (selectedStatus === "Sedang Berlangsung") matchStatus = item.status === "ongoing";
    else if (selectedStatus === "Akan Datang") matchStatus = item.status === "upcoming";
    else if (selectedStatus === "Belum Dijadwalkan") matchStatus = item.status === "unscheduled";

    return matchSearch && matchKelas && matchStatus;
  });

  const getStatusBadge = (status: JadwalItem["status"]) => {
    switch (status) {
      case "ongoing":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Sedang Berlangsung
          </span>
        );
      case "upcoming":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-100 text-sky-700 border border-sky-200">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
            Terjadwal
          </span>
        );
      case "unscheduled":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Belum Dijadwalkan
          </span>
        );
    }
  };

  const jadwalHariIni = (() => {
    const now = nowJakarta();
    const scheduled = jadwalList.filter((j) => j.status !== "unscheduled");
    if (scheduled.length === 0) return null;

    const todayIdx = HARI_ORDER.indexOf(now.hari);
    const byDistance = scheduled
      .map((j) => {
        const idx = HARI_ORDER.indexOf(j.hari);
        const dayGap = idx < 0 ? 99 : (idx - todayIdx + 7) % 7;
        return { j, dayGap };
      })
      .filter(({ j, dayGap }) => dayGap !== 0 || j.jamSelesai > now.jam)
      .sort(
        (a, b) =>
          a.dayGap - b.dayGap ||
          a.j.jamMulai.localeCompare(b.j.jamMulai)
      );

    return byDistance[0]?.j ?? scheduled[0];
  })();

  return (
    <div
      className="min-h-screen flex text-slate-800 relative overflow-hidden"
      style={{
        background: "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 25%, #cfe9f8 50%, #e0ecf8 75%, #f0f7ff 100%)",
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
            className="fixed top-5 right-5 z-50 bg-white/95 backdrop-blur-md text-slate-800 text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-sky-200 flex items-center gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        className="w-60 shrink-0 flex flex-col py-6 px-4 gap-4 sidebar-glass z-10"
      >
        <div className="flex items-center gap-3 mb-2">
          <div className="w-11 h-11 rounded-2xl glass-panel p-1 border border-white/80 shadow-sm flex items-center justify-center shrink-0">
            <img src="/logo-transparent.png" alt="SATPAMO Logo" className="w-full h-full object-contain drop-shadow-sm" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-sky-600 tracking-tight leading-none drop-shadow-xs">SATPAMO</h1>
            <p className="text-slate-500 font-black text-[10px] tracking-widest mt-1 uppercase">ADMIN PANEL</p>
          </div>
        </div>

        {/* Profile Card */}
        <div className="flex items-center gap-3 bg-white/50 border border-white/60 rounded-2xl px-3 py-2.5">
          <AccountAvatar />
          <div className="min-w-0">
            <p className="text-slate-900 text-xs font-black leading-tight truncate">
              {dosen?.username ?? "-"}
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
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing || isLoading}
          refreshTitle="Perbarui Data"
        />

        <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
          <button
            onClick={() => navigate("/")}
            className="hover:text-slate-800 transition-colors flex items-center gap-1"
          >
            <span>Beranda</span>
          </button>
          <span>&gt;</span>
          <span className="text-slate-800 font-bold">Manajemen Jadwal</span>
        </div>

        {/* Page Title & Action Button */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-sky-950 tracking-tight">Manajemen Jadwal</h1>
            <p className="text-sky-900/85 text-sm font-medium mt-0.5">
              Atur hari, jam, dan ruangan tiap kelas. Perubahan langsung tersimpan ke server.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto">
            <button
              onClick={() => {
                setShowImportModal(true);
                setImportSummary(null);
                setImportFile(null);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/30 hover:bg-white/45 text-sky-950 font-bold text-sm backdrop-blur-md border border-white/50 shadow-xs transition-all hover:shadow-sm active:scale-95"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
              <span>Import Excel / CSV</span>
            </button>

            <button
              onClick={handleOpenAddModal}
              disabled={rawClasses.length === 0}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold text-sm shadow-xs transition-all hover:shadow-sm active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Jadwalkan Kelas</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Total Sesi Jadwal */}
          <div
            onClick={() => {
              setSelectedStatus("Semua Status");
              showToast("Menampilkan seluruh jadwal aktif perkuliahan");
            }}
            className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm cursor-pointer flex flex-col justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-200/60 flex items-center justify-center text-sky-900 shrink-0">
                <CalendarIcon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sky-900/80 text-xs font-semibold">Total Sesi Jadwal</p>
                <p className="text-2xl font-black text-sky-950">{jadwalList.length}</p>
              </div>
            </div>
            <div className="flex justify-end mt-2">
              <span className="text-sky-800 text-sm group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>

          {/* Card 2: Terjadwal */}
          <div
            onClick={() => {
              setSelectedStatus("Akan Datang");
              showToast("Filter jadwal yang sudah terjadwal");
            }}
            className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm cursor-pointer flex flex-col justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-200/60 flex items-center justify-center text-sky-900 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sky-900/80 text-xs font-semibold">Jadwal Terdaftar</p>
                <p className="text-2xl font-black text-sky-950">
                  {jadwalList.filter((j) => j.status !== "unscheduled").length}
                </p>
              </div>
            </div>
            <div className="flex justify-end mt-2">
              <span className="text-sky-800 text-sm group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>

          {/* Card 3: Belum Dijadwalkan */}
          <div
            onClick={() => {
              setSelectedStatus("Belum Dijadwalkan");
              showToast("Menampilkan kelas yang belum punya jadwal");
            }}
            className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm cursor-pointer flex flex-col justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-200/60 flex items-center justify-center text-sky-900 shrink-0">
                <RefreshCw className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sky-900/80 text-xs font-semibold">Belum Dijadwalkan</p>
                <p className="text-2xl font-black text-sky-950">
                  {jadwalList.filter((j) => j.status === "unscheduled").length}
                </p>
              </div>
            </div>
            <div className="flex justify-end mt-2">
              <span className="text-sky-800 text-sm group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>

          {/* Card 4: Total Kelas Unik */}
          <div
            onClick={() => {
              showToast(`Total ${rawClasses.length} kelas terdaftar`);
            }}
            className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm cursor-pointer flex flex-col justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-200/60 flex items-center justify-center text-emerald-900 shrink-0">
                <BookOpen className="w-5 h-5 text-emerald-800" />
              </div>
              <div>
                <p className="text-sky-900/80 text-xs font-semibold">Kelas Terdaftar</p>
                <p className="text-2xl font-black text-sky-950">{rawClasses.length}</p>
              </div>
            </div>
            <div className="flex justify-end mt-2">
              <span className="text-sky-800 text-sm group-hover:translate-x-1 transition-transform">→</span>
            </div>
          </div>
        </div>

        {/* Filter and Control Bar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Search Box */}
            <div className="relative min-w-[260px] flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-900/60 pointer-events-none" />
              <input
                type="text"
                placeholder="Cari mata kuliah, kelas, atau ruangan..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-white/40 hover:bg-white/50 focus:bg-white/70 text-sky-950 placeholder:text-sky-900/60 rounded-xl border border-white/50 text-xs font-medium outline-none focus:ring-2 focus:ring-sky-400 backdrop-blur-md transition-all"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-sky-800 hover:text-sky-950"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Kelas Filter */}
            <div className="relative">
              <select
                value={selectedKelas}
                onChange={(e) => setSelectedKelas(e.target.value)}
                className="appearance-none pl-3.5 pr-8 py-2 bg-white/40 hover:bg-white/50 text-sky-950 rounded-xl border border-white/50 text-xs font-semibold outline-none focus:ring-2 focus:ring-sky-400 backdrop-blur-md cursor-pointer transition-all"
              >
                <option value="Semua Kelas">Semua Kelas</option>
                {Array.from(new Set(jadwalList.map((j) => j.kelas)))
                  .filter(Boolean)
                  .map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-sky-900/70 pointer-events-none" />
            </div>

            {/* Status Filter */}
            <div className="relative">
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="appearance-none pl-3.5 pr-8 py-2 bg-white/40 hover:bg-white/50 text-sky-950 rounded-xl border border-white/50 text-xs font-semibold outline-none focus:ring-2 focus:ring-sky-400 backdrop-blur-md cursor-pointer transition-all"
              >
                <option value="Semua Status">Semua Status</option>
                <option value="Sedang Berlangsung">Sedang Berlangsung</option>
                <option value="Akan Datang">Terjadwal</option>
                <option value="Belum Dijadwalkan">Belum Dijadwalkan</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-sky-900/70 pointer-events-none" />
            </div>
          </div>

          {/* View Switcher: Daftar vs Kalender */}
          <div className="flex items-center bg-white/30 backdrop-blur-md p-1 rounded-xl border border-white/40 self-end lg:self-auto">
            <button
              onClick={() => setViewMode("daftar")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "daftar"
                  ? "bg-sky-500 text-white shadow-sm"
                  : "text-sky-950 hover:bg-white/30"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Daftar</span>
            </button>
            <button
              onClick={() => setViewMode("kalender")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "kalender"
                  ? "bg-sky-500 text-white shadow-sm"
                  : "text-sky-950 hover:bg-white/30"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Kalender</span>
            </button>
          </div>
        </div>

        {/* View Mode: DAFTAR (Table) / Loading State */}
        {isLoading ? (
          <div className="glass-panel rounded-3xl p-12 flex flex-col items-center justify-center text-sky-950 gap-2.5 shadow-lg">
            <Loader2 className="w-8 h-8 animate-spin text-sky-800" />
            <p className="text-xs font-bold text-sky-950">Memuat data jadwal perkuliahan dari server...</p>
          </div>
        ) : viewMode === "daftar" ? (
          <div className="glass-panel rounded-3xl overflow-hidden flex flex-col shadow-lg">
            {/* Table Header Section */}
            <div className="px-5 py-4 border-b border-sky-200/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sky-950">
                <CalendarIcon className="w-4 h-4 text-sky-900" />
                <h3 className="font-extrabold text-sm tracking-tight">Daftar Jadwal Perkuliahan</h3>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs text-sky-900/75 font-semibold">
                  Menampilkan {filteredJadwal.length} sesi perkuliahan
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/kelas")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 text-white font-bold text-xs shadow-xs transition-all active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Kelas</span>
                </button>
              </div>
            </div>

            {/* Responsive Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-sky-200/40 text-sky-900/70 uppercase font-black text-[10px] tracking-wider bg-white/20">
                    <th className="py-3 px-5 w-16">Sesi</th>
                    <th className="py-3 px-5">Mata Kuliah</th>
                    <th className="py-3 px-5">Jadwal</th>
                    <th className="py-3 px-5">Ruangan</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right w-32">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-200/30">
                  {filteredJadwal.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sky-900/70 font-medium">
                        {rawClasses.length === 0
                          ? "Belum ada kelas. Buat kelas lebih dulu di halaman Manajemen Kelas."
                          : "Tidak ada jadwal yang sesuai dengan filter pencarian."}
                      </td>
                    </tr>
                  ) : (
                    filteredJadwal.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-white/40 transition-colors group"
                      >
                        {/* Sesi */}
                        <td className="py-3.5 px-5 font-bold text-sky-950 text-sm">
                          {item.sesi}
                        </td>

                        {/* Mata Kuliah */}
                        <td className="py-3.5 px-5">
                          <p className="font-bold text-sky-950 text-xs">{item.mataKuliah}</p>
                          <p className="text-[11px] text-sky-900/70 mt-0.5 font-medium">
                            Kelas {item.kelas} • {item.totalMahasiswa ?? 0} mahasiswa
                          </p>
                        </td>

                        {/* Jadwal */}
                        <td className="py-3.5 px-5 font-semibold text-sky-900">
                          {item.hari ? (
                            <>
                              <p className="font-bold">{item.hari}</p>
                              <p className="text-[11px] text-sky-900/70 font-medium">
                                {formatJam(item.jamMulai)} - {formatJam(item.jamSelesai)}
                              </p>
                            </>
                          ) : (
                            <span className="text-amber-700 font-semibold">Belum diatur</span>
                          )}
                        </td>

                        {/* Ruangan */}
                        <td className="py-3.5 px-5 font-semibold text-sky-900">
                          {item.ruangan || "-"}
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-5">
                          {getStatusBadge(item.status)}
                        </td>

                        {/* Aksi */}
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            onClick={() => openEditModal(item)}
                            title={item.jadwalId ? "Ubah jadwal" : "Tambah jadwal kelas ini"}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/70 hover:bg-white text-sky-900 border border-sky-300/80 font-bold text-xs shadow-2xs hover:shadow-xs transition-all active:scale-95"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-sky-700" />
                            <span>{item.jadwalId ? "Ubah" : "Atur"}</span>
                          </button>
                          {item.jadwalId && (
                            <button
                              onClick={() => handleDeleteJadwal(item)}
                              title="Hapus jadwal"
                              className="ml-1.5 inline-flex items-center p-1.5 rounded-xl bg-white/70 hover:bg-red-50 text-red-600 border border-red-200 font-bold shadow-2xs transition-all active:scale-95"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* View Mode: KALENDER */
          <div className="glass-panel rounded-3xl p-5 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-extrabold text-sm text-sky-950 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-sky-900" />
                Jadwal Mingguan Semua Kelas
              </h3>
              <span className="text-xs font-semibold text-sky-900/80">
                {filteredJadwal.length} jadwal
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredJadwal.map((item) => (
                <div
                  key={item.id}
                  onClick={() => openEditModal(item)}
                  className="glass-panel glass-card-interactive rounded-xl p-3.5 shadow-sm cursor-pointer flex flex-col justify-between gap-3 group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-sky-500 text-white font-extrabold text-[10px]">
                        {item.kelas} • {item.hari || "BELUM DIATUR"}
                      </span>
                      {getStatusBadge(item.status)}
                    </div>
                    <h4 className="font-bold text-sky-950 text-xs group-hover:text-sky-700 transition-colors">
                      {item.mataKuliah}
                    </h4>
                  </div>

                  <div className="text-[11px] text-sky-900/80 space-y-1 border-t border-sky-100 pt-2 font-medium">
                    <p className="flex items-center gap-1.5">
                      <Clock className="w-3 h-3 text-sky-700 shrink-0" />
                      <span>
                        {item.hari
                          ? `${formatJam(item.jamMulai)} - ${formatJam(item.jamSelesai)}`
                          : "Belum ada jam"}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-sky-700 shrink-0" />
                      <span>{item.ruangan || "Ruangan belum diisi"}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bottom Section: 2 Cards (Sesi Mendatang & Pengingat Regulasi BAAK) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-1">
          {/* Sesi Perkuliahan Mendatang (Col 7) */}
          <div className="lg:col-span-7 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sky-950 font-bold text-xs tracking-tight">
              <CalendarIcon className="w-3.5 h-3.5 text-sky-900" />
              <span>Jadwal Terdekat</span>
            </div>

            <div className="glass-panel rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {jadwalHariIni ? (
                <>
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-sky-500 text-white font-black flex flex-col items-center justify-center shrink-0 shadow-sm">
                      <span className="text-[10px] tracking-widest text-sky-100">SESI</span>
                      <span className="text-xl leading-none">{jadwalHariIni.sesi}</span>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {getStatusBadge(jadwalHariIni.status)}
                        <span className="text-[11px] font-semibold text-sky-900/80">
                          {jadwalHariIni.hari} • {formatJam(jadwalHariIni.jamMulai)} - {formatJam(jadwalHariIni.jamSelesai)}
                        </span>
                      </div>

                      <h4 className="font-extrabold text-sky-950 text-xs sm:text-sm mt-1">
                        {jadwalHariIni.mataKuliah}
                      </h4>

                      <p className="text-[11px] text-sky-900/70 font-medium mt-0.5">
                        Kelas {jadwalHariIni.kelas}
                        {jadwalHariIni.ruangan ? ` • ${jadwalHariIni.ruangan}` : ""}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setShowDetailModal(jadwalHariIni)}
                    className="self-end sm:self-center px-4 py-2 rounded-xl bg-white/75 hover:bg-white text-sky-950 border border-sky-300/80 font-bold text-xs shadow-2xs hover:shadow-xs transition-all active:scale-95 shrink-0"
                  >
                    Lihat Detail
                  </button>
                </>
              ) : (
                <p className="text-xs font-semibold text-sky-900/70">
                  Belum ada jadwal. Tekan "Jadwalkan Kelas" untuk menambahkan.
                </p>
              )}
            </div>
          </div>

          {/* Pengingat Regulasi BAAK (Col 5) */}
          <div className="lg:col-span-5 flex flex-col justify-end">
            <div className="glass-warning rounded-2xl p-4 shadow-sm text-amber-950 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 font-black text-xs text-amber-900 tracking-wider">
                  <Bell className="w-3.5 h-3.5 text-amber-800" />
                  <span>PENGINGAT REGULASI BAAK</span>
                </div>

                <p className="text-[11px] text-amber-900/90 leading-relaxed font-medium mt-1.5">
                  Pengisian <strong className="font-bold text-amber-950">Berita Acara Perkuliahan (BAP)</strong> wajib ditandatangani digital paling lambat <strong className="font-bold text-amber-950">H+1 (24 jam)</strong> setelah sesi berakhir agar hak presensi mahasiswa terverifikasi di portal SIM-Akademik.
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-amber-300/60 pt-2 text-[11px]">
                <span className="font-bold text-amber-900">
                  {jadwalHariIni
                    ? `Jadwal terdekat: ${jadwalHariIni.hari}, ${jadwalHariIni.jamSelesai}`
                    : "Belum ada sesi terjadwal"}
                </span>
                <button
                  onClick={() => setShowBapGuideModal(true)}
                  className="font-bold text-amber-950 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>Panduan BAP</span>
                  <span>→</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* =========================================================================
          MODAL: Ubah Jadwal Perkuliahan (Exact Match from User's Screenshot)
      ========================================================================= */}
      <AnimatePresence>
        {editingJadwal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.15 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-white/60 bg-white/40 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <CalendarCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm leading-tight">
                      {editingJadwal.jadwalId ? "Ubah Jadwal Perkuliahan" : "Atur Jadwal Perkuliahan"}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Kelas {editingJadwal.kelas} - {editingJadwal.mataKuliah}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {getStatusBadge(editingJadwal.status)}
                  <button
                    onClick={() => setEditingJadwal(null)}
                    className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Modal Form */}
              <form onSubmit={handleSaveEdit} className="flex-1 flex flex-col min-h-0">
                <div className="p-6 overflow-y-auto space-y-3.5 text-xs">
                  {/* Tanggal & Hari */}
                  <div>
                    <label htmlFor="edit-tanggal" className="block text-slate-700 font-semibold mb-1">
                      Tanggal
                    </label>
                    <div className="relative">
                      <CalendarIcon className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        id="edit-tanggal"
                        type="date"
                        required
                        value={editForm.tanggal}
                        onChange={(e) => setEditForm({ ...editForm, tanggal: e.target.value })}
                        className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {hariFromDate(editForm.tanggal)
                        ? `Jadwal berlaku setiap hari ${hariFromDate(editForm.tanggal)}.`
                        : "Pilih tanggal untuk menentukan hari jadwal."}
                    </p>
                  </div>

                  {/* Jam Mulai & Jam Selesai */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="edit-jam-mulai" className="block text-slate-700 font-semibold mb-1">
                        Jam Mulai
                      </label>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          id="edit-jam-mulai"
                          type="time"
                          required
                          value={editForm.jamMulai}
                          onChange={(e) => setEditForm({ ...editForm, jamMulai: e.target.value })}
                          className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="edit-jam-selesai" className="block text-slate-700 font-semibold mb-1">
                        Jam Selesai
                      </label>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          id="edit-jam-selesai"
                          type="time"
                          required
                          value={editForm.jamSelesai}
                          onChange={(e) => setEditForm({ ...editForm, jamSelesai: e.target.value })}
                          className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Ruangan */}
                  <div>
                    <label htmlFor="edit-ruangan" className="block text-slate-700 font-semibold mb-1">
                      Ruangan
                    </label>
                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        id="edit-ruangan"
                        type="text"
                        value={editForm.ruangan}
                        onChange={(e) => setEditForm({ ...editForm, ruangan: e.target.value })}
                        placeholder="Contoh: Ruang 305 / Lab Komputer 1"
                        className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>
                  </div>

                  <div className="bg-sky-50/80 border border-sky-100 rounded-2xl p-3 flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Bell className="w-3.5 h-3.5" />
                    </div>
                    <p className="text-[11px] text-sky-800/80 leading-relaxed">
                      Jadwal bersifat mingguan (hari + jam), bukan satu tanggal. Sistem menolak jadwal yang bentrok
                      dengan kelas lain milik Anda atau ruangan yang sudah dipakai.
                    </p>
                  </div>
                </div>

                {/* Modal Pinned Footer Buttons */}
                <div className="px-6 py-4 bg-slate-50/50 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingJadwal(null)}
                    className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 font-bold text-xs transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:bg-slate-300 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
                  >
                    {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{isSavingEdit ? "Menyimpan..." : "Simpan Perubahan"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: Jadwalkan Kelas Baru (+ Jadwalkan Kelas)
      ========================================================================= */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="px-6 py-4 border-b border-white/60 bg-white/40 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Plus className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Jadwalkan Sesi Perkuliahan Baru</h3>
                    <p className="text-[11px] text-slate-500 font-medium">Pilih kelas, lalu tentukan hari, jam, dan ruangan.</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateJadwal} className="p-6 overflow-y-auto space-y-4 text-xs">
                <div>
                  <label htmlFor="new-kelas" className="block text-slate-700 font-semibold mb-1">Kelas</label>
                  <select
                    id="new-kelas"
                    required
                    value={newForm.kelasId}
                    onChange={(e) => setNewForm({ ...newForm, kelasId: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                  >
                    {rawClasses.length === 0 && <option value="">Belum ada kelas</option>}
                    {rawClasses.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.kode} - {k.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="new-tanggal" className="block text-slate-700 font-semibold mb-1">Tanggal</label>
                  <input
                    id="new-tanggal"
                    type="date"
                    required
                    value={newForm.tanggal}
                    onChange={(e) => setNewForm({ ...newForm, tanggal: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    {hariFromDate(newForm.tanggal)
                      ? `Jadwal tersimpan sebagai hari ${hariFromDate(newForm.tanggal)}, berulang tiap minggu.`
                      : "Pilih tanggal dari kalender."}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="new-jam-mulai" className="block text-slate-700 font-semibold mb-1">Jam Mulai</label>
                    <input
                      id="new-jam-mulai"
                      type="time"
                      required
                      value={newForm.jamMulai}
                      onChange={(e) => setNewForm({ ...newForm, jamMulai: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="new-jam-selesai" className="block text-slate-700 font-semibold mb-1">Jam Selesai</label>
                    <input
                      id="new-jam-selesai"
                      type="time"
                      required
                      value={newForm.jamSelesai}
                      onChange={(e) => setNewForm({ ...newForm, jamSelesai: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="new-ruangan" className="block text-slate-700 font-semibold mb-1">Ruangan</label>
                  <input
                    id="new-ruangan"
                    type="text"
                    value={newForm.ruangan}
                    onChange={(e) => setNewForm({ ...newForm, ruangan: e.target.value })}
                    placeholder="Contoh: Ruang 207 / Lab Komputer 1"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Sistem menolak jadwal yang bentrok dengan jam mengajar Anda atau ruangan yang sudah dipakai kelas lain.
                </p>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingNew || rawClasses.length === 0}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white font-bold text-xs shadow-sm flex items-center gap-1.5"
                  >
                    {isSavingNew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{isSavingNew ? "Menyimpan..." : "Jadwalkan Kelas"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: Lihat Detail Sesi
      ========================================================================= */}
      <AnimatePresence>
        {showDetailModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-md overflow-hidden p-6"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/60">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-sky-500 text-white font-extrabold text-xs">
                    {showDetailModal.hari || "BELUM DIATUR"}
                  </span>
                  <span className="font-bold text-slate-800 text-sm">{showDetailModal.kelas}</span>
                </div>
                <button
                  onClick={() => setShowDetailModal(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-4 space-y-3 text-xs text-slate-700">
                <div>
                  <p className="text-slate-400 font-semibold text-[10px] uppercase">Mata Kuliah</p>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{showDetailModal.mataKuliah}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <div>
                    <p className="text-slate-400 text-[10px] uppercase">Waktu</p>
                    <p className="font-bold text-slate-800 mt-0.5">{showDetailModal.hari || "-"}</p>
                    <p className="text-[11px] text-slate-600">
                      {formatJam(showDetailModal.jamMulai)} - {formatJam(showDetailModal.jamSelesai)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400 text-[10px] uppercase">Ruangan</p>
                    <p className="font-bold text-slate-800 mt-0.5">{showDetailModal.ruangan || "-"}</p>
                    <p className="text-[11px] text-slate-600">
                      {showDetailModal.totalMahasiswa ?? 0} mahasiswa terdaftar
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-slate-400 font-semibold text-[10px] uppercase">Status Jadwal</p>
                  <div className="mt-1">{getStatusBadge(showDetailModal.status)}</div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  onClick={() => {
                    const item = showDetailModal;
                    setShowDetailModal(null);
                    openEditModal(item);
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs"
                >
                  Ubah Jadwal Ini
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: Panduan BAP (Berita Acara Perkuliahan)
      ========================================================================= */}
      <AnimatePresence>
        {showBapGuideModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-lg overflow-hidden p-6"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/60">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Panduan Regulasi BAP & Presensi BAAK</h3>
                    <p className="text-[11px] text-slate-500 font-medium">Biro Administrasi Akademik & Kemahasiswaan</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowBapGuideModal(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-4 space-y-3 text-xs text-slate-700 leading-relaxed">
                <div className="bg-amber-50/70 border border-amber-200/80 p-3 rounded-xl">
                  <p className="font-bold text-amber-950 text-xs">Aturan Pengesahan H+1 (24 Jam)</p>
                  <p className="text-[11px] text-amber-900/90 mt-1">
                    Setiap sesi perkuliahan yang telah selesai dilaksanakan harus divalidasi dengan tanda tangan digital BAP oleh dosen pengampu dalam jangka waktu maksimal 24 jam setelah jam selesai.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="font-bold text-slate-900">Konsekuensi Keterlambatan:</p>
                  <ul className="list-disc pl-5 space-y-1 text-slate-600 text-[11px]">
                    <li>Hak presensi kehadiran mahasiswa tertahan di portal SIM-Akademik.</li>
                    <li>Sistem SATPAMO tidak dapat menghitung kuota kehadiran 75% secara otomatis untuk sesi tersebut.</li>
                    <li>Perlu surat pengantar pembukaan BAP susulan ke Bagian Akademik Fakultas.</li>
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setShowBapGuideModal(false)}
                  className="px-4 py-2 rounded-xl bg-sky-100 text-sky-800 border border-sky-200 font-bold text-xs hover:bg-sky-200 transition-all"
                >
                  Mengerti
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: Import Jadwal & Mahasiswa (.xlsx / .csv)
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
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">Import Jadwal & Mahasiswa</h3>
                    <p className="text-slate-500 text-xs mt-0.5">Mendukung format file Excel (.xlsx, .xls) dan .csv</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    if (!isImporting) {
                      setShowImportModal(false);
                      setImportFile(null);
                      setImportSummary(null);
                    }
                  }}
                  className="text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="py-4 space-y-4">
                {/* Download Template Banner */}
                <div className="flex items-center justify-between bg-sky-50 border border-sky-200/70 p-3.5 rounded-2xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-5 h-5 text-sky-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-sky-950">Gunakan Format Template</p>
                      <p className="text-[11px] text-sky-800/80 truncate">
                        Kolom: kode_kelas, nama_kelas, hari, jam_mulai, jam_selesai, ruangan, nim, nama_mahasiswa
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
                      if (file) setImportFile(file);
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
                      type="file"
                      id="excel-file-input"
                      accept=".xlsx, .xls, .csv"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setImportFile(file);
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
                          onClick={() => setImportFile(null)}
                          className="mt-3 text-xs text-rose-600 hover:underline font-semibold"
                        >
                          Ganti file lain
                        </button>
                      </div>
                    ) : (
                      <label htmlFor="excel-file-input" className="cursor-pointer block">
                        <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 mx-auto flex items-center justify-center mb-2">
                          <UploadCloud className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-bold text-slate-800">
                          Tarik file ke sini, atau <span className="text-sky-600 hover:underline">pilih file</span>
                        </p>
                        <p className="text-xs text-slate-400 mt-1">Mendukung format .xlsx, .xls, dan .csv (Maksimal 10MB)</p>
                      </label>
                    )}
                  </div>
                )}

                {/* Blast Email Activation Option */}
                {!importSummary && (
                  <div className="flex items-center gap-3 p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-950">
                    <input
                      id="blast-email-toggle"
                      type="checkbox"
                      checked={sendActivationEmail}
                      onChange={(e) => setSendActivationEmail(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-gray-300 cursor-pointer"
                    />
                    <label htmlFor="blast-email-toggle" className="cursor-pointer select-none">
                      <span className="font-bold block text-blue-900">Kirim Email Aktivasi Otomatis</span>
                      <span className="text-[11px] text-blue-700/80">
                        Kirim tautan aktivasi langsung ke Gmail mahasiswa baru yang terdaftar di file.
                      </span>
                    </label>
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
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Kelas Dibuat</p>
                          <p className="font-extrabold text-base text-slate-800">{importSummary.classesCreated}</p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Kelas Diupdate</p>
                          <p className="font-extrabold text-base text-slate-800">{importSummary.classesUpdated}</p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Jadwal Baru</p>
                          <p className="font-extrabold text-base text-slate-800">{importSummary.schedulesCreated}</p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200">
                          <p className="text-slate-500 text-[10px]">Mhs Terdaftar</p>
                          <p className="font-extrabold text-base text-slate-800">{importSummary.studentsEnrolled}</p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-200 col-span-2 sm:col-span-1">
                          <p className="text-slate-500 text-[10px]">Email Aktivasi</p>
                          <p className="font-extrabold text-base text-blue-700">{importSummary.emailsSent || 0}</p>
                        </div>
                      </div>
                    </div>

                    {/* Conflict / Warning Section if any */}
                    {importSummary.errors && importSummary.errors.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 text-xs">
                        <div className="flex items-center gap-2 font-bold text-amber-900 mb-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Catatan / Bentrok Jadwal Terdeteksi ({importSummary.errors.length}):</span>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1 pl-6 text-amber-800/90 list-disc">
                          {importSummary.errors.map((err, idx: number) => (
                            <p key={idx} className="text-[11px] leading-relaxed">
                              • <strong>{err.kode || "Umum"}:</strong> {err.reason}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                {importSummary ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowImportModal(false);
                      setImportSummary(null);
                      setImportFile(null);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-xs transition-colors"
                  >
                    Selesai & Tutup
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => {
                        setShowImportModal(false);
                        setImportFile(null);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={!importFile || isImporting}
                      onClick={handleExecuteImport}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs shadow-xs transition-all"
                    >
                      {isImporting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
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
          MODAL: Bantuan SATPAMO
      ========================================================================= */}
      <AnimatePresence>
        {showHelpModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-md overflow-hidden p-6"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/60">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-sky-600" />
                  <h3 className="font-bold text-slate-900 text-sm">Bantuan Manajemen Jadwal</h3>
                </div>
                <button
                  onClick={() => setShowHelpModal(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="py-4 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <p>
                  Halaman <strong>Manajemen Jadwal</strong> menampilkan seluruh jadwal mingguan dari semua kelas Anda.
                  Ubah hari, jam, atau ruangan lewat tombol Ubah; tambahkan jadwal baru lewat tombol Jadwalkan Kelas.
                </p>
                <p>
                  Jadwal disimpan per hari (bukan satu tanggal) dan backend menolak jadwal yang bentrok dengan jam
                  mengajar Anda atau ruangan yang sudah dipakai kelas lain.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setShowHelpModal(false)}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
