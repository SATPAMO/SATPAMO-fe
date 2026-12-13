import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radio,
  Calendar,
  CalendarDays,
  BarChart2,
  Settings,
  HelpCircle,
  LogOut,
  ChevronDown,
  Download,
  AlertTriangle,
  TrendingUp,
  ShieldCheck,
  Mail,
  FileCheck,
  Send,
  Star,
  Award,
  CheckCircle2,
  X,
  FileSpreadsheet,
  Loader2,
  Users,
  Inbox
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  kelasApi,
  attendanceApi,
  notificationApi,
  type KelasItem,
  type KelasStatistik,
  type StatistikSession,
} from "../lib/api";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { findActiveSessionToday, getActiveLocationLabel, getInitials } from "../lib/formatters";

type SessionRange = "all" | "first" | "second" | "atRisk";

interface AtRiskRow {
  id: string;
  name: string;
  nim: string;
  attendanceSession: string;
  alphaInfo: string;
  percentage: number;
  riskStatus: "kritis" | "waspada";
  riskLabel: string;
  absentRecordIds: string[];
}

const RANGE_OPTIONS: { value: SessionRange; label: string }[] = [
  { value: "all", label: "Semua Sesi (Kumulatif)" },
  { value: "first", label: "5 Sesi Pertama" },
  { value: "second", label: "5 Sesi Berikutnya" },
  { value: "atRisk", label: "Sesi di Bawah Ambang" },
];

const STATUS_COLORS: Record<string, string> = {
  PRESENT: "bg-sky-500",
  LATE: "bg-amber-400",
  IZIN: "bg-slate-700",
  SAKIT: "bg-violet-500",
  ABSENT: "bg-rose-500",
};

function buildCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? "");
          return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(",")
    )
    .join("\r\n");
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const blob = new Blob([`\ufeff${buildCsv(rows)}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function StatistikKelas() {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  // Backend data
  const [classes, setClasses] = useState<KelasItem[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>("");
  const [statistik, setStatistik] = useState<KelasStatistik | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // State
  const [selectedRange, setSelectedRange] = useState<SessionRange>("all");
  const [activeDropdown, setActiveDropdown] = useState<"filter" | "download" | "kelas" | null>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-dropdown]")) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals
  const [showWarningBaakModal, setShowWarningBaakModal] = useState(false);
  const [showSp1Modal, setShowSp1Modal] = useState<AtRiskRow | null>(null);
  const [showDispensasiModal, setShowDispensasiModal] = useState<AtRiskRow | null>(null);
  const [dispensasiReason, setDispensasiReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showBapModal, setShowBapModal] = useState(false);
  const [showGuidanceModal, setShowGuidanceModal] = useState(false);

  // Kelas milik dosen; default ke kelas yang punya jadwal hari ini.
  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        const res = await kelasApi.getAll();
        if (ignore) return;
        const list = res.data || [];
        setClasses(list);
        if (list.length > 0) {
          const todayClass = findActiveSessionToday(list)?.kelas ?? list[0];
          setSelectedKelasId((prev) => (prev && list.some((k) => k.id === prev) ? prev : todayClass.id));
        }
      } catch {
        if (!ignore) setLoadError("Gagal memuat daftar kelas.");
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, []);

  const loadStatistik = useCallback(async (kelasId: string, silent = false) => {
    if (!kelasId) return;
    if (!silent) setIsLoading(true);
    try {
      const res = await kelasApi.getStatistik(kelasId);
      if (res.data) {
        setStatistik(res.data);
        setLoadError(null);
        setLastSyncedAt(new Date());
      }
    } catch {
      setStatistik(null);
      setLoadError("Gagal memuat statistik kelas. Coba segarkan data.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // loadStatistik baru mengubah state setelah await, bukan saat render sinkron.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadStatistik(selectedKelasId);
  }, [selectedKelasId, loadStatistik]);

  const activeClass = classes.find((k) => k.id === selectedKelasId) || null;
  const minPercent = statistik?.pengaturan.minAttendancePercent ?? 75;
  const toleranceMinutes = statistik?.pengaturan.toleranceMinutes ?? 15;
  const geofenceRadius = statistik?.pengaturan.geofenceRadius ?? 0;
  const totalMahasiswa = statistik?.summary.totalStudents ?? activeClass?._count?.mahasiswas ?? 0;

  const sessions = useMemo(() => statistik?.sessions ?? [], [statistik]);

  // Bobot sesi terlambat mengikuti kebijakan konversi kelas (ALPHA = 2x telat menghanguskan 1 sesi).
  const lateCredit = useMemo(() => {
    const policy = statistik?.pengaturan.lateConversionPolicy ?? "MANUAL";
    return (late: number): number => {
      if (policy === "ALPHA") return Math.ceil(late / 2);
      if (policy === "TOLERANSI") return late * 0.5;
      return late;
    };
  }, [statistik]);

  const visibleSessions = useMemo<StatistikSession[]>(() => {
    if (selectedRange === "first") return sessions.slice(0, 5);
    if (selectedRange === "second") return sessions.slice(5, 10);
    if (selectedRange === "atRisk") return sessions.filter((s) => s.percent < minPercent);
    return sessions;
  }, [sessions, selectedRange, minPercent]);

  const rangeStats = useMemo(() => {
    const total = visibleSessions.reduce((sum, s) => sum + s.total, 0);
    const present = visibleSessions.reduce((sum, s) => sum + s.present, 0);
    const izin = visibleSessions.reduce((sum, s) => sum + s.izin, 0);
    const sakit = visibleSessions.reduce((sum, s) => sum + s.sakit, 0);
    const absent = visibleSessions.reduce((sum, s) => sum + s.absent, 0);
    const late = visibleSessions.reduce((sum, s) => sum + s.late, 0);
    const attended = present + lateCredit(late);
    const first = visibleSessions[0];
    const last = visibleSessions[visibleSessions.length - 1];

    return {
      total,
      attended,
      present,
      late,
      izin,
      sakit,
      absent,
      rate: total > 0 ? Math.round((attended / total) * 1000) / 10 : 0,
      onTimeRate: total > 0 ? Math.round((present / total) * 1000) / 10 : 0,
      delta: first && last ? Math.round((last.percent - first.percent) * 10) / 10 : 0,
    };
  }, [visibleSessions, lateCredit]);

  const distributionRows = useMemo(() => {
    const counts: Record<string, number> = {
      PRESENT: rangeStats.present,
      LATE: rangeStats.late,
      IZIN: rangeStats.izin,
      SAKIT: rangeStats.sakit,
      ABSENT: rangeStats.absent,
    };
    const labels: Record<string, string> = {
      PRESENT: "Hadir Tepat Waktu",
      LATE: "Terlambat",
      IZIN: "Izin",
      SAKIT: "Sakit",
      ABSENT: "Tanpa Keterangan",
    };
    return (["PRESENT", "LATE", "IZIN", "SAKIT", "ABSENT"] as const).map((status) => ({
      status,
      label: labels[status],
      count: counts[status],
      percent: rangeStats.total > 0 ? Math.round((counts[status] / rangeStats.total) * 1000) / 10 : 0,
    }));
  }, [rangeStats]);

  const atRiskRows = useMemo<AtRiskRow[]>(() => {
    const students = statistik?.students ?? [];
    return students
      .filter((s) => s.atRisk && s.total > 0)
      .map((s) => {
        const details: string[] = [];
        if (s.absent > 0) details.push(`${s.absent} Alpa`);
        if (s.izin > 0) details.push(`${s.izin} Izin`);
        if (s.sakit > 0) details.push(`${s.sakit} Sakit`);
        if (s.late > 0) details.push(`${s.late} Telat`);

        const critical = s.percent < minPercent - 10;
        return {
          id: s.id,
          name: s.name,
          nim: s.nim,
          attendanceSession: `${s.attended}/${s.total} Sesi`,
          alphaInfo: details.join(", ") || "-",
          percentage: s.percent,
          riskStatus: critical ? ("kritis" as const) : ("waspada" as const),
          riskLabel: critical ? "Kritis (Wajib Konseling)" : "Waspada (Di Bawah Ambang)",
          absentRecordIds: s.absentRecordIds,
        };
      })
      .sort((a, b) => a.percentage - b.percentage);
  }, [statistik, minPercent]);

  const perfectStudents = useMemo(
    () => (statistik?.students ?? []).filter((s) => s.total > 0 && s.absent === 0 && s.percent === 100),
    [statistik]
  );

  const insight = useMemo(() => {
    const students = (statistik?.students ?? []).filter((s) => s.total > 0);
    const above = students.filter((s) => s.percent >= minPercent);
    const below = students.filter((s) => s.percent < minPercent);
    const avg = (rows: typeof students, key: "percent" | "onTimePercent") =>
      rows.length > 0
        ? Math.round((rows.reduce((sum, row) => sum + row[key], 0) / rows.length) * 10) / 10
        : 0;

    return {
      aboveCount: above.length,
      belowCount: below.length,
      aboveAvg: avg(above, "percent"),
      belowAvg: avg(below, "percent"),
      aboveOnTime: avg(above, "onTimePercent"),
      belowOnTime: avg(below, "onTimePercent"),
    };
  }, [statistik, minPercent]);

  const locationLabel = getActiveLocationLabel(classes);

  const syncedLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : "--:--";

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: false, path: "/" },
    { icon: <Calendar className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: false, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: true, path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", active: false, path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", active: false, path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: false, path: "/pengaturan-kuota" },
  ];

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleExportRekap = () => {
    const rows: (string | number)[][] = [
      ["NIM", "Nama", "Total Sesi", "Hadir", "Terlambat", "Izin", "Sakit", "Alpa", "Persentase Kehadiran", "Status"],
    ];
    for (const student of statistik?.students ?? []) {
      rows.push([
        student.nim,
        student.name,
        student.total,
        student.present,
        student.late,
        student.izin,
        student.sakit,
        student.absent,
        `${student.percent}%`,
        student.total === 0 ? "BELUM ADA DATA" : student.atRisk ? "AT-RISK" : "AMAN",
      ]);
    }
    downloadCsv(
      `Rekap_Presensi_${activeClass?.kode ?? "Kelas"}_${new Date().toISOString().slice(0, 10)}.csv`,
      rows
    );
    triggerToast("Rekap per mahasiswa diunduh (CSV).");
  };

  const handleExportSesi = () => {
    const rows: (string | number)[][] = [
      ["Sesi", "Tanggal", "Pertemuan", "Hadir", "Terlambat", "Izin", "Sakit", "Alpa", "Total", "Persentase"],
    ];
    for (const session of sessions) {
      rows.push([
        `S${session.urutan}`,
        session.date,
        session.pertemuanKe ?? "-",
        session.present,
        session.late,
        session.izin,
        session.sakit,
        session.absent,
        session.total,
        `${session.percent}%`,
      ]);
    }
    downloadCsv(
      `Rekap_Sesi_${activeClass?.kode ?? "Kelas"}_${new Date().toISOString().slice(0, 10)}.csv`,
      rows
    );
    triggerToast("Rekap per sesi diunduh (CSV).");
  };

  const sendNotification = async (
    student: AtRiskRow,
    kind: "SP1" | "WARNING"
  ): Promise<void> => {
    if (!activeClass) return;
    const title =
      kind === "SP1"
        ? `Surat Peringatan 1 (SP-1) — ${activeClass.nama}`
        : `Peringatan Kehadiran — ${activeClass.nama}`;
    const body =
      kind === "SP1"
        ? `Kehadiran Anda ${student.percentage}% (${student.attendanceSession}) di kelas ${activeClass.nama} berada di bawah ambang ${minPercent}%. SP-1 diterbitkan; segera hubungi dosen pembimbing akademik.`
        : `Kehadiran Anda ${student.percentage}% (${student.attendanceSession}) di kelas ${activeClass.nama} berada di bawah ambang ${minPercent}%. Mohon tingkatkan kehadiran pada sesi berikutnya.`;

    await notificationApi.send({
      mahasiswaId: student.id,
      kelasId: activeClass.id,
      title,
      body,
      categoryTag: kind === "SP1" ? "SURAT PERINGATAN" : "PERINGATAN KEHADIRAN",
      type: "DOSEN",
      roomLocation: activeClass.jadwals?.[0]?.ruangan ?? undefined,
    });
  };

  const handleSendSp1 = async () => {
    if (!showSp1Modal) return;
    setIsSubmitting(true);
    try {
      await sendNotification(showSp1Modal, "SP1");
      triggerToast(`SP-1 terkirim ke ${showSp1Modal.name}.`);
      setShowSp1Modal(null);
    } catch {
      triggerToast("Gagal mengirim SP-1. Coba lagi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendBaakWarning = async () => {
    if (!activeClass) return;
    setIsSubmitting(true);
    try {
      if (atRiskRows.length === 0) {
        triggerToast("Tidak ada mahasiswa at-risk untuk diperingatkan.");
        setShowWarningBaakModal(false);
        return;
      }
      const results = await Promise.allSettled(
        atRiskRows.map((student) => sendNotification(student, "WARNING"))
      );
      const sent = results.filter((r) => r.status === "fulfilled").length;
      triggerToast(`${sent} peringatan terkirim ke mahasiswa at-risk.`);
      setShowWarningBaakModal(false);
    } catch {
      triggerToast("Gagal mengirim peringatan massal.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyDispensasi = async () => {
    if (!showDispensasiModal) return;
    const student = showDispensasiModal;
    if (student.absentRecordIds.length === 0) {
      triggerToast("Mahasiswa ini tidak punya catatan alpa untuk didispensasi.");
      return;
    }

    setIsSubmitting(true);
    try {
      const reason = dispensasiReason.trim() || "Dispensasi dosen";
      await Promise.all(
        student.absentRecordIds.map((recordId) =>
          attendanceApi.update(recordId, {
            status: "IZIN",
            notes: `[DISPENSASI] ${reason}`,
          })
        )
      );
      await loadStatistik(selectedKelasId, true);
      triggerToast(
        `${student.absentRecordIds.length} catatan alpa ${student.name} diubah menjadi izin.`
      );
      setShowDispensasiModal(null);
      setDispensasiReason("");
    } catch {
      triggerToast("Gagal menyimpan dispensasi.");
    } finally {
      setIsSubmitting(false);
    }
  };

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
            className="fixed top-5 right-5 z-50 bg-white/95 backdrop-blur-md text-slate-800 text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-sky-200 flex items-center gap-2"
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
            onClick={() => triggerToast("Pusat Bantuan SATPAMO: satpamo-support@ac.id")}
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
      <main className="flex-1 overflow-y-auto no-scrollbar px-7 py-5 flex flex-col gap-5 relative w-full min-w-0">
        {/* Ambient light spots for glass refraction */}
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-cyan-300/35 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 bg-sky-200/40 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 left-1/3 w-96 h-96 bg-blue-300/30 rounded-full blur-3xl pointer-events-none" />

        <TopHeaderBar
          className="relative z-10"
          locationLabel={locationLabel}
          isRefreshing={isRefreshing}
          onRefresh={() => {
            setIsRefreshing(true);
            triggerToast("Menyegarkan data statistik kelas...");
            loadStatistik(selectedKelasId, true);
          }}
          refreshTitle="Refresh Data Statistik"
        />

        {/* Top Info Bar & Filter Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 relative z-[100]">
          {/* Left Info Badges */}
          <div className="flex items-center flex-wrap gap-2.5">
            <span className="bg-sky-500 text-white text-[11px] font-bold px-3 py-1 rounded-full shadow-sm">
              SEMESTER GANJIL 2026/2027
            </span>
            <span className="text-slate-800 text-[11px] font-semibold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Sinkronisasi BAAK: {lastSyncedAt ? `Hari ini, ${syncedLabel} WIB` : "Belum tersinkron"}
            </span>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center flex-wrap gap-2.5 relative">
            {/* Class Dropdown */}
            <div className="relative" data-dropdown>
              <button
                onClick={() => setActiveDropdown(activeDropdown === "kelas" ? null : "kelas")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold glass-pill hover:bg-white/60 text-slate-800 hover:text-slate-950 shadow-xs transition-all flex items-center gap-1.5 max-w-[240px]"
              >
                <span className="truncate">
                  {activeClass ? `${activeClass.kode} — ${activeClass.nama}` : "Pilih Kelas"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              </button>

              {activeDropdown === "kelas" && (
                <div className="absolute right-0 mt-1.5 w-72 glass-panel backdrop-blur-2xl rounded-2xl shadow-xl border border-white/60 py-1.5 z-50 text-xs max-h-72 overflow-y-auto">
                  {classes.length === 0 && (
                    <p className="px-3.5 py-2 text-slate-600">Tidak ada kelas.</p>
                  )}
                  {classes.map((k) => (
                    <button
                      key={k.id}
                      onClick={() => {
                        setSelectedKelasId(k.id);
                        setActiveDropdown(null);
                      }}
                      className={`w-full text-left px-3.5 py-2 hover:bg-white/40 font-medium transition-colors ${
                        k.id === selectedKelasId ? "text-sky-900 font-bold bg-white/30" : "text-slate-700"
                      }`}
                    >
                      <span className="font-bold">{k.kode}</span> — {k.nama}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Dropdown */}
            <div className="relative" data-dropdown>
              <button
                onClick={() => setActiveDropdown(activeDropdown === "filter" ? null : "filter")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold glass-pill hover:bg-white/60 text-slate-800 hover:text-slate-950 shadow-xs transition-all flex items-center gap-1.5"
              >
                <span>{RANGE_OPTIONS.find((o) => o.value === selectedRange)?.label}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600" />
              </button>

              {activeDropdown === "filter" && (
                <div className="absolute right-0 mt-1.5 w-60 glass-panel backdrop-blur-2xl rounded-2xl shadow-xl border border-white/60 py-1.5 z-50 text-xs">
                  {RANGE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      onClick={() => {
                        setSelectedRange(option.value);
                        setActiveDropdown(null);
                      }}
                      className={`w-full text-left px-3.5 py-2 hover:bg-white/40 font-medium transition-colors ${
                        selectedRange === option.value ? "text-sky-900 font-bold bg-white/30" : "text-slate-700"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Download Dropdown */}
            <div className="relative" data-dropdown>
              <button
                onClick={() => setActiveDropdown(activeDropdown === "download" ? null : "download")}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold glass-pill hover:bg-white/60 text-slate-800 hover:text-slate-950 shadow-xs transition-all flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-slate-700" />
                <span>Unduh Laporan</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600" />
              </button>

              {activeDropdown === "download" && (
                <div className="absolute right-0 mt-1.5 w-56 glass-panel backdrop-blur-2xl rounded-2xl shadow-xl border border-white/60 py-1.5 z-50 text-xs">
                  <button
                    onClick={() => {
                      setActiveDropdown(null);
                      handleExportRekap();
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-white/40 font-medium text-slate-800 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Rekap per Mahasiswa (CSV)
                  </button>
                  <button
                    onClick={() => {
                      setActiveDropdown(null);
                      handleExportSesi();
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-white/40 font-medium text-slate-800 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-600" />
                    Rekap per Sesi (CSV)
                  </button>
                </div>
              )}
            </div>

            {/* Kirim Peringatan BAAK button */}
            <button
              onClick={() => setShowWarningBaakModal(true)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-900 shadow-md transition-all flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-slate-900" />
              <span>Kirim Peringatan BAAK</span>
            </button>
          </div>
        </div>

        {/* Page Title & Subtitle */}
        <div className="relative z-10">
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            Statistik & Evaluasi Presensi Kelas
          </h2>
          <p className="text-xs text-slate-700 mt-0.5 max-w-4xl">
            {sessions.length} sesi tercatat untuk {activeClass?.nama ?? "kelas terpilih"}. Deteksi dini mahasiswa
            at-risk memakai ambang kehadiran {minPercent}% dari Pengaturan Kuota kelas ini.
          </p>
        </div>

        {loadError && (
          <div className="glass-panel rounded-2xl px-4 py-3 text-xs font-semibold text-rose-800 border border-rose-300/40 flex items-center gap-2 relative z-10">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {loadError}
          </div>
        )}

        {/* 4 Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 relative z-10">
          {/* Card 1: Rata-Rata Kehadiran */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                RATA-RATA KEHADIRAN
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {statistik?.summary.avgAttendancePercent ?? 0}%
                </span>
                <span
                  className={`text-[10px] font-bold ${
                    (statistik?.summary.avgAttendancePercent ?? 0) >= minPercent
                      ? "text-emerald-700"
                      : "text-rose-600"
                  }`}
                >
                  {rangeStats.delta >= 0 ? "+" : ""}
                  {rangeStats.delta}% tren sesi
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 mt-3 text-[10px] text-slate-600 font-semibold">
              <span className={`w-2 h-2 rounded-full ${(statistik?.summary.avgAttendancePercent ?? 0) >= minPercent ? "bg-emerald-500" : "bg-rose-500"}`} />
              <span>Ambang minimal kelas {minPercent}%</span>
            </div>
          </div>

          {/* Card 2: Kehadiran Tepat Waktu */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                KEHADIRAN TEPAT WAKTU
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {statistik?.summary.avgOnTimePercent ?? 0}%
                </span>
                <span className="text-xs font-semibold text-slate-600">dari {totalMahasiswa} Mahasiswa</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 font-medium">
              Toleransi {toleranceMinutes} menit pertama kuliah
            </p>
          </div>

          {/* Card 3: Total Pengajuan Izin */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                TOTAL IZIN & SAKIT
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {(statistik?.summary.izin ?? 0) + (statistik?.summary.sakit ?? 0)}
                </span>
                <span className="text-xs font-semibold text-slate-600">Catatan</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 mt-3 flex-wrap">
              <span className="bg-sky-500/20 text-sky-900 border border-sky-400/30 text-[10px] font-bold px-2 py-0.5 rounded-md">
                {statistik?.summary.izin ?? 0} Izin
              </span>
              <span className="bg-violet-500/15 text-violet-900 border border-violet-300/30 text-[10px] font-bold px-2 py-0.5 rounded-md">
                {statistik?.summary.sakit ?? 0} Sakit
              </span>
            </div>
          </div>

          {/* Card 4: Mahasiswa At-Risk */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-rose-700 uppercase">
                MAHASISWA AT-RISK
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-rose-600 leading-none">
                  {statistik?.summary.atRiskCount ?? 0}
                </span>
                <span className="text-xs font-bold text-rose-600">Mahasiswa</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] mt-3">
              <span className="text-slate-600 font-medium">Ambang &lt;{minPercent}%</span>
              <span className="text-rose-700 font-bold">
                {statistik?.summary.criticalCount ?? 0} kritis
              </span>
            </div>
          </div>
        </div>

        {/* Charts & Distribution Section */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch relative z-10">
          {/* Left: Tren Kehadiran Kumulatif (8 cols) */}
          <div className="lg:col-span-8 glass-panel rounded-3xl p-5 shadow-lg flex flex-col justify-between">
            <div>
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-sky-700" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Tren Kehadiran ({visibleSessions.length} Sesi)
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Garis putus-putus merah menandai ambang minimum {minPercent}% dari Pengaturan Kuota kelas ini
                  </p>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-3 text-[10px] font-bold text-slate-600 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                    <span>Hadir</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-rose-500" />
                    <span className="text-rose-600">Batas {minPercent}%</span>
                  </div>
                </div>
              </div>

              {/* Bar Chart Container */}
              <div className="relative pt-6 pb-2">
                <div
                  className="absolute left-0 right-0 z-10 flex items-center pointer-events-none"
                  style={{ top: `${100 - minPercent}%` }}
                >
                  <div className="w-full border-b border-dashed border-rose-500/80" />
                </div>

                {visibleSessions.length === 0 ? (
                  <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                    {isLoading ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" /> Memuat data sesi...
                      </span>
                    ) : (
                      "Belum ada sesi presensi tercatat untuk kelas ini."
                    )}
                  </div>
                ) : (
                  <div
                    className="grid gap-2 sm:gap-3 items-end h-44 px-2"
                    style={{ gridTemplateColumns: `repeat(${visibleSessions.length}, minmax(0, 1fr))` }}
                  >
                    {visibleSessions.map((session) => (
                      <div key={session.key} className="flex flex-col items-center h-full justify-end group">
                        <span className="text-[9px] font-bold text-slate-600 mb-1 group-hover:text-slate-900 transition-colors">
                          {session.percent}%
                        </span>
                        <div
                          className="w-full max-w-[32px] rounded-t-xl transition-all shadow-sm"
                          style={{
                            height: `${Math.max(session.percent, 2)}%`,
                            background:
                              session.percent < minPercent
                                ? "linear-gradient(180deg, #fb7185 0%, #e11d48 100%)"
                                : "linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)",
                          }}
                          title={`${session.date} — ${session.present + session.late}/${session.total} hadir`}
                        />
                        <span className="text-[10px] font-bold text-slate-600 mt-2">
                          S{session.urutan}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 mt-2 border-t border-slate-300/40 text-[10px]">
              <span className="text-slate-600 italic">
                {visibleSessions.length > 0
                  ? `Sesi terakhir ${visibleSessions[visibleSessions.length - 1].date} — rata-rata ${rangeStats.rate}% hadir`
                  : "*Belum ada data sesi untuk rentang yang dipilih"}
              </span>
              <button
                onClick={() => {
                  setSelectedRange("all");
                  triggerToast("Menampilkan seluruh sesi kumulatif.");
                }}
                className="text-sky-800 hover:text-sky-950 font-bold hover:underline self-start sm:self-auto"
              >
                Tampilkan semua sesi &rarr;
              </button>
            </div>
          </div>

          {/* Right: Distribusi Kehadiran (4 cols) */}
          <div className="lg:col-span-4 glass-panel rounded-3xl p-5 shadow-lg flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-bold text-slate-900">Distribusi Kehadiran</h3>
                <span className="bg-sky-500/20 text-sky-900 border border-sky-400/30 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {totalMahasiswa} Mahasiswa
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mb-4">
                Akumulasi {rangeStats.total} catatan presensi pada rentang terpilih
              </p>

              {rangeStats.total === 0 ? (
                <p className="text-xs text-slate-500">Belum ada catatan presensi.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {distributionRows.map((row) => (
                    <div key={row.status}>
                      <div className="flex items-center justify-between text-xs font-semibold mb-1">
                        <span className="flex items-center gap-1.5 text-slate-700">
                          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[row.status]}`} />
                          {row.label}
                        </span>
                        <span className="text-slate-900 font-bold">
                          {row.percent}%{" "}
                          <span className="text-[10px] text-slate-500 font-normal">({row.count})</span>
                        </span>
                      </div>
                      <div className="w-full bg-white/40 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`${STATUS_COLORS[row.status]} h-1.5 rounded-full`}
                          style={{ width: `${row.percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom Card: Kepatuhan Geolokasi */}
            <div className="glass-inner rounded-2xl p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-800 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 leading-tight">
                  {statistik?.summary.locationCompliancePercent ?? 0}% Kepatuhan Geolokasi
                </p>
                <p className="text-[10px] text-slate-600 mt-0.5 leading-tight">
                  {statistik?.summary.locationValidCount ?? 0} dari{" "}
                  {statistik?.summary.locationTotalCount ?? 0} check-in dalam radius {geofenceRadius} m
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Deteksi Dini Mahasiswa Beresiko (Early Warning System BAAK) */}
        <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-4 relative z-10">
          {/* Header */}
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-700 border border-rose-300/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Deteksi Dini Mahasiswa Beresiko (Early Warning System BAAK)
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Mahasiswa berikut berada di bawah ambang {minPercent}% kehadiran kelas {activeClass?.nama ?? "-"}
              </p>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto no-scrollbar rounded-2xl border border-white/40">
            <table className="w-full text-left text-xs">
              <thead className="glass-table-head text-slate-700 font-bold text-[11px]">
                <tr className="border-b border-white/40">
                  <th className="py-2.5 px-3">Mahasiswa</th>
                  <th className="py-2.5 px-3">NIM</th>
                  <th className="py-2.5 px-3">Kehadiran Sesi</th>
                  <th className="py-2.5 px-3">Persentase</th>
                  <th className="py-2.5 px-3">Status Resiko</th>
                  <th className="py-2.5 px-3 text-right">Aksi Rekomendasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/20 font-medium">
                {(() => {
                  const rows = atRiskRows;
                  if (rows.length === 0) {
                    return (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          {isLoading ? (
                            <span className="flex items-center justify-center gap-2">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Memuat data...
                            </span>
                          ) : (
                            <span className="flex items-center justify-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                              Tidak ada mahasiswa beresiko saat ini
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  }

                  return rows.map((st) => (
                    <tr key={st.id} className="hover:bg-white/30 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-900">{st.name}</td>

                      <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">{st.nim}</td>

                      <td className="py-3 px-3">
                        <span className="text-slate-900 font-bold">{st.attendanceSession}</span>{" "}
                        <span
                          className={
                            st.riskStatus === "kritis"
                              ? "text-rose-700 font-bold"
                              : "text-amber-700 font-bold"
                          }
                        >
                          ({st.alphaInfo})
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`text-base font-black ${
                            st.riskStatus === "kritis" ? "text-rose-600" : "text-amber-600"
                          }`}
                        >
                          {st.percentage.toFixed(1)}%
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            st.riskStatus === "kritis"
                              ? "bg-rose-500/15 text-rose-800 border border-rose-300/30"
                              : "bg-amber-500/15 text-amber-800 border border-amber-300/30"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              st.riskStatus === "kritis" ? "bg-rose-600" : "bg-amber-500"
                            }`}
                          />
                          {st.riskLabel}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setDispensasiReason("");
                              setShowDispensasiModal(st);
                            }}
                            className="px-2.5 py-1 text-[11px] font-bold glass-pill hover:bg-white/60 text-slate-800 shadow-xs transition-all"
                          >
                            Beri Dispensasi
                          </button>
                          <button
                            onClick={() => setShowSp1Modal(st)}
                            className="px-2.5 py-1 text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg shadow-sm transition-all flex items-center gap-1"
                          >
                            <Mail className="w-3 h-3" />
                            Kirim SP-1
                          </button>
                        </div>
                      </td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Section: Insight & Perfect Attendance Club */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch relative z-10">
          {/* Left: Insight terhitung */}
          <div className="lg:col-span-8 glass-panel border-amber-300/40 bg-amber-500/10 rounded-3xl p-5 shadow-lg flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-xl bg-amber-400 text-slate-900 flex items-center justify-center font-bold shadow-xs">
                  <Star className="w-4 h-4 fill-current" />
                </div>
                <span className="text-xs font-black tracking-wider uppercase text-amber-950">
                  RINGKASAN EVALUASI OTOMATIS
                </span>
              </div>

              <h3 className="text-base font-black text-slate-900 leading-snug">
                {insight.aboveCount} mahasiswa memenuhi ambang {minPercent}%, {insight.belowCount} mahasiswa di bawah ambang
              </h3>

              <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                Rata-rata kehadiran kelompok memenuhi ambang <strong className="text-slate-900">{insight.aboveAvg}%</strong>
                {" "}dengan ketepatan waktu <strong className="text-slate-900">{insight.aboveOnTime}%</strong>, sedangkan
                kelompok di bawah ambang rata-rata <strong className="text-slate-900">{insight.belowAvg}%</strong> dan
                tepat waktu <strong className="text-slate-900">{insight.belowOnTime}%</strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-amber-300/30">
              <div className="flex items-center gap-3 text-[11px] text-slate-700 font-semibold flex-wrap">
                <span className="flex items-center gap-1 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {statistik?.summary.studentsWithData ?? 0} Mahasiswa Berdata
                </span>
                <span>•</span>
                <span>{statistik?.summary.totalRecords ?? 0} Catatan Presensi</span>
              </div>

              <button
                onClick={() => setShowGuidanceModal(true)}
                className="px-4 py-2 rounded-xl glass-pill hover:bg-white/60 text-sky-950 font-bold text-xs shadow-xs transition-all self-start sm:self-auto"
              >
                Lihat Rekomendasi Bimbingan
              </button>
            </div>
          </div>

          {/* Right: 100% Attendance Club (4 cols) */}
          <div className="lg:col-span-4 glass-panel rounded-3xl p-5 shadow-lg flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-black text-slate-900">100% Attendance Club</h3>
                </div>
                <span className="bg-sky-500/20 text-sky-900 border border-sky-400/30 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {perfectStudents.length} Mahasiswa
                </span>
              </div>

              <p className="text-[11px] text-slate-600 mb-3">
                {perfectStudents.length > 0
                  ? `${perfectStudents.length} mahasiswa tidak pernah alpa selama ${sessions.length} sesi tercatat.`
                  : "Belum ada mahasiswa dengan kehadiran penuh tanpa alpa."}
              </p>

              {/* Avatar inisial asli */}
              <div className="flex items-center -space-x-2 mb-4">
                {perfectStudents.slice(0, 4).map((student) => (
                  <div
                    key={student.id}
                    title={`${student.name} (${student.nim})`}
                    className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-600 to-sky-700 text-white border-2 border-white text-[10px] font-black flex items-center justify-center shadow-xs"
                  >
                    {getInitials(student.name)}
                  </div>
                ))}
                {perfectStudents.length > 4 && (
                  <div className="w-8 h-8 rounded-full bg-sky-800 text-white border-2 border-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    +{perfectStudents.length - 4}
                  </div>
                )}
                {perfectStudents.length === 0 && (
                  <span className="text-[11px] text-slate-500">—</span>
                )}
              </div>
            </div>

            {/* Action Links */}
            <div className="flex flex-col gap-2 pt-2 border-t border-slate-300/40">
              <button
                onClick={() => setShowBapModal(true)}
                className="w-full text-left py-2 px-3 rounded-xl text-xs font-bold text-sky-950 hover:text-sky-900 glass-inner hover:bg-white/40 flex items-center justify-between transition-all"
              >
                <span className="flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-sky-700" />
                  Lihat BAP Perkuliahan
                </span>
                <span className="text-slate-500">&gt;</span>
              </button>

              <button
                onClick={() => handleExportSesi()}
                className="w-full text-left py-2 px-3 rounded-xl text-xs font-bold text-sky-950 hover:text-sky-900 glass-inner hover:bg-white/40 flex items-center justify-between transition-all"
              >
                <span className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-700" />
                  Unduh Rekap Sesi (CSV)
                </span>
                <span className="text-slate-500">&gt;</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Modal: Peringatan BAAK */}
      <AnimatePresence>
        {showWarningBaakModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-md shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-300/40">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Kirim Laporan Peringatan BAAK</h3>
                    <p className="text-[11px] text-slate-600">Notifikasi Otomatis ke Biro Akademik</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowWarningBaakModal(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700 leading-relaxed">
                Sistem akan mengirim notifikasi in-app ke{" "}
                <strong>{atRiskRows.length} mahasiswa</strong> dengan kehadiran di bawah ambang{" "}
                <strong>{minPercent}%</strong> di kelas {activeClass?.nama ?? "-"}.
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowWarningBaakModal(false)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Batal
                </button>
                <button
                  onClick={handleSendBaakWarning}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs bg-amber-400 text-slate-900 rounded-xl hover:bg-amber-300 font-bold transition-all shadow-md disabled:opacity-60 flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Kirim Sekarang
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Kirim SP-1 */}
      <AnimatePresence>
        {showSp1Modal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-md shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-300/40">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-700 flex items-center justify-center">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Penerbitan Surat Peringatan (SP-1)</h3>
                    <p className="text-[11px] text-slate-600">{showSp1Modal.name} - {showSp1Modal.nim}</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowSp1Modal(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">
                Kehadiran <strong>{showSp1Modal.name}</strong> saat ini{" "}
                <strong>{showSp1Modal.percentage.toFixed(1)}%</strong> ({showSp1Modal.attendanceSession},
                rincian: {showSp1Modal.alphaInfo}) — di bawah ambang {minPercent}%. SP-1 dikirim
                sebagai notifikasi in-app ke mahasiswa.
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowSp1Modal(null)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Batal
                </button>
                <button
                  onClick={handleSendSp1}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs bg-rose-600 text-white rounded-xl hover:bg-rose-700 font-bold transition-all shadow-md disabled:opacity-60 flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Kirim SP-1
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Beri Dispensasi */}
      <AnimatePresence>
        {showDispensasiModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-md shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-300/40">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Pemberian Dispensasi / Tugas Tambahan</h3>
                  <p className="text-[11px] text-slate-600">{showDispensasiModal.name} ({showDispensasiModal.nim})</p>
                </div>
                <button
                  onClick={() => setShowDispensasiModal(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  Alasan Dispensasi / Bentuk Tugas Pengganti
                </label>
                <textarea
                  rows={3}
                  value={dispensasiReason}
                  onChange={(e) => setDispensasiReason(e.target.value)}
                  placeholder="Contoh: Mengikuti lomba resmi universitas / penyelesaian modul praktikum ekstra..."
                  className="w-full text-xs px-3 py-2 bg-white/60 border border-white/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[10px] text-slate-600 mt-1.5">
                  {showDispensasiModal.absentRecordIds.length} catatan alpa akan diubah menjadi izin.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowDispensasiModal(null)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Batal
                </button>
                <button
                  onClick={handleApplyDispensasi}
                  disabled={isSubmitting || showDispensasiModal.absentRecordIds.length === 0}
                  className="px-4 py-2 text-xs bg-sky-500 text-white rounded-xl hover:bg-sky-600 font-bold transition-all shadow-md disabled:opacity-60 flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan Dispensasi
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Rekap BAP Perkuliahan */}
      <AnimatePresence>
        {showBapModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-md shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-300/40">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-800 flex items-center justify-center">
                    <FileCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Berita Acara Perkuliahan</h3>
                    <p className="text-[11px] text-slate-600">{sessions.length} Sesi Tercatat</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowBapModal(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700 space-y-2">
                <p>
                  BAP disusun dari catatan presensi sebenarnya kelas{" "}
                  {activeClass?.nama ?? "-"} ({activeClass?.kode ?? "-"}).
                </p>
                <div className="p-3 glass-inner rounded-xl">
                  <p className="font-bold text-slate-900">Status Verifikasi:</p>
                  <p className="text-[11px] text-emerald-800 font-semibold mt-0.5">
                    {sessions.length} sesi, {statistik?.summary.totalRecords ?? 0} catatan presensi
                  </p>
                  <p className="text-[11px] text-slate-700 mt-1">
                    Kepatuhan lokasi {statistik?.summary.locationCompliancePercent ?? 0}% (
                    {statistik?.summary.locationValidCount ?? 0}/
                    {statistik?.summary.locationTotalCount ?? 0} catatan berkoordinat valid)
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowBapModal(false)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Tutup
                </button>
                <button
                  onClick={() => {
                    setShowBapModal(false);
                    handleExportSesi();
                  }}
                  className="px-4 py-2 text-xs bg-sky-500 text-white rounded-xl hover:bg-sky-600 font-bold transition-all shadow-md"
                >
                  Unduh Rekap Sesi
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Terapkan Rekomendasi Bimbingan */}
      <AnimatePresence>
        {showGuidanceModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-md shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-300/40">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center">
                    <Star className="w-4 h-4 fill-current" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Rekomendasi Bimbingan</h3>
                    <p className="text-[11px] text-slate-600">Berdasarkan data presensi kelas ini</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowGuidanceModal(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700 space-y-2.5 leading-relaxed">
                <p>
                  1. {atRiskRows.length > 0
                    ? `Jadwalkan asistensi tambahan untuk ${atRiskRows.length} mahasiswa di bawah ambang ${minPercent}%.`
                    : `Seluruh mahasiswa sudah memenuhi ambang ${minPercent}%.`}
                </p>
                <p>
                  2. Rata-rata ketepatan waktu kelas {statistik?.summary.avgOnTimePercent ?? 0}% dengan
                  toleransi {toleranceMinutes} menit — fokus perbaikan pada keterlambatan.
                </p>
                <p>
                  3. {perfectStudents.length} mahasiswa berkehadiran penuh dapat dijadikan tutor sebaya
                  untuk sesi berikutnya.
                </p>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => {
                    setSelectedRange("atRisk");
                    setShowGuidanceModal(false);
                  }}
                  className="px-4 py-2 text-xs bg-sky-500 text-white rounded-xl hover:bg-sky-600 font-bold transition-all shadow-md"
                >
                  Lihat Sesi Di Bawah Ambang
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
