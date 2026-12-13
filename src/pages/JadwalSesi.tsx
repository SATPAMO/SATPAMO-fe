import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radio,
  Calendar as CalendarIcon,
  CalendarDays,
  BarChart2,
  Settings,
  HelpCircle,
  LogOut,
  RefreshCw,
  Download,
  Plus,
  ChevronLeft,
  ChevronRight,
  Bell,
  ArrowRight,
  Users,
  Upload,
  Square,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  LayoutList,
  LayoutGrid,
  X,
  FileCheck,
  Inbox,
  Trash2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  attendanceApi,
  kelasApi,
  notificationApi,
  type AttendanceRecord,
  type GeofenceSession,
  type KelasItem,
} from "../lib/api";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { findActiveSessionToday, getActiveLocationLabel } from "../lib/formatters";

interface SessionItem {
  id: string;
  // Hanya sesi hasil proyeksi jadwal yang punya jadwalId (bisa dihapus).
  jadwalId?: string;
  kelasId: string;
  sessionNumber: string;
  relativeTime: string;
  dateStr: string;
  date: string;
  title: string;
  status: "ongoing" | "upcoming" | "completed";
  timeRange: string;
  room: string;
  present: number;
  total: number;
}

const HARI = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"] as const;

const pad = (value: number) => String(value).padStart(2, "0");

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const asDate = (value: string) => {
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

const formatDate = (value: Date) =>
  new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(value);

const formatTime = (value: string) => value.replace(":", ".");

/** 600 -> "10.00" untuk label jam dari backend (menit sejak 00:00 WIB). */
const formatMinutesWib = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}.${pad(minutes % 60)}`;

const timeMinutes = (value: string) => {
  const [hour = "0", minute = "0"] = value.split(":");
  return Number(hour) * 60 + Number(minute);
};

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";

function ModalShell({
  onClose,
  children,
  width = "max-w-md",
}: {
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        role="dialog"
        aria-modal="true"
        className={`glass-panel rounded-3xl p-6 w-full ${width} max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col gap-4`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

export function JadwalSesi() {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  const [filterTab, setFilterTab] = useState<"semua" | "hariIni" | "akanDatang" | "selesai">("semua");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Jam berjalan: status jadwal dihitung ulang tiap 30 detik agar sesi
  // otomatis "selesai" tepat saat jam jadwal berakhir, tanpa perlu refresh.
  const [now, setNow] = useState(() => new Date());

  const [classes, setClasses] = useState<KelasItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState("");
  // Status sesi dari backend: sumber kebenaran kapan sesi dianggap mati.
  const [classSession, setClassSession] = useState<GeofenceSession | null>(null);
  // Pemicu muat ulang status sesi setelah dosen menutup/membuka sesi.
  const [sessionRefreshKey, setSessionRefreshKey] = useState(0);

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState<SessionItem | null>(null);
  const [showCloseSessionModal, setShowCloseSessionModal] = useState(false);
  const [showBapModal, setShowBapModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SessionItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [newSesi, setNewSesi] = useState({
    dateStr: dateKey(new Date()),
    timeRange: "08:00 - 11:30",
    room: "",
  });
  const [calendarDate, setCalendarDate] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setIsSyncing(true);
    try {
      const [classRes, attendanceRes] = await Promise.all([
        kelasApi.getAll(),
        attendanceApi.getAll({ all: true, limit: 1000 }),
      ]);

      if (!classRes.success) throw new Error(classRes.message || "Gagal memuat data kelas.");

      const loadedClasses = Array.isArray(classRes.data) ? classRes.data : [];
      const classIds = new Set(loadedClasses.map((item) => item.id));
      setClasses(loadedClasses);
      const defaultKelasId =
        findActiveSessionToday(loadedClasses)?.kelas.id || loadedClasses[0]?.id || "";
      setSelectedKelasId((current) =>
        loadedClasses.some((item) => item.id === current) ? current : defaultKelasId
      );
      setAttendance(
        attendanceRes.success && Array.isArray(attendanceRes.data)
          ? attendanceRes.data.filter((record) => record.kelasId && classIds.has(record.kelasId))
          : []
      );
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, [showToast]);

  useEffect(() => {
    // fetchData hanya memperbarui state setelah await, bukan render sinkron.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData();
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [fetchData]);

  // Detak jam: status jadwal (ongoing/completed) ikut bergerak tanpa refresh.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const todayKey = dateKey(now);
  const selectedKelas = classes.find((item) => item.id === selectedKelasId) || classes[0] || null;
  const activeKelasId = selectedKelas?.id ?? "";

  // Ambil status sesi nyata dari backend tiap kali kelas aktif berubah, dan
  // ulangi berkala supaya penutupan otomatis di server langsung terlihat.
  useEffect(() => {
    if (!activeKelasId) return;

    let ignore = false;
    const load = () => {
      attendanceApi
        .getActiveGeofence(activeKelasId)
        .then((res) => {
          if (!ignore && res.success && res.data) setClassSession(res.data);
        })
        .catch(() => {
          /* status sesi opsional; biarkan nilai terakhir saat gagal. */
        });
    };

    load();
    const timer = setInterval(load, 30000);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [activeKelasId, sessionRefreshKey]);

  // Hanya percaya status milik kelas yang sedang dipilih.
  const liveSession =
    classSession && classSession.kelasId === activeKelasId ? classSession : null;

  const selectedAttendance = useMemo(
    () => attendance.filter((record) => record.kelasId === selectedKelas?.id),
    [attendance, selectedKelas?.id]
  );

  const latestSession = useMemo(() => {
    const latestDate = selectedAttendance
      .map((record) => record.date.slice(0, 10))
      .sort()
      .at(-1);
    if (!latestDate) return null;
    const records = selectedAttendance.filter((record) => record.date.slice(0, 10) === latestDate);
    const pertemuanKe = records.reduce((max, record) => Math.max(max, record.pertemuanKe || 0), 0);
    const sessionRecords = pertemuanKe
      ? records.filter((record) => record.pertemuanKe === pertemuanKe)
      : records;
    return {
      date: latestDate,
      pertemuanKe,
      total: sessionRecords.length,
      present: sessionRecords.filter((record) => ["PRESENT", "LATE"].includes(record.status)).length,
    };
  }, [selectedAttendance]);

  const sessions = useMemo(() => {
    const today = dateKey(now);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const items: SessionItem[] = [];

    for (const kelas of classes) {
      for (const jadwal of kelas.jadwals || kelas.jadwal || []) {
        const dayIndex = HARI.indexOf(jadwal.hari);
        const offset = (dayIndex - now.getDay() + 7) % 7;
        const sessionDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
        const key = dateKey(sessionDate);
        const records = attendance.filter(
          (record) => record.kelasId === kelas.id && record.date.slice(0, 10) === key
        );
        const pertemuanKe = records.reduce(
          (max, record) => Math.max(max, record.pertemuanKe || 0),
          0
        );
        const isToday = key === today;
        const starts = timeMinutes(jadwal.jamMulai);
        const ends = timeMinutes(jadwal.jamSelesai);
        // Status sesi hari ini diikuti dari backend: begitu server menutup sesi
        // (otomatis di jam selesai atau manual oleh dosen), kartu ikut selesai.
        const serverOpen = kelas.id === activeKelasId ? liveSession?.sessionOpen : undefined;
        const withinSchedule = isToday && currentMinutes >= starts && currentMinutes <= ends;
        const ongoing = withinSchedule && serverOpen !== false;
        const completed = isToday && (currentMinutes > ends || serverOpen === false);

        items.push({
          id: String(jadwal.id),
          jadwalId: String(jadwal.id),
          kelasId: kelas.id,
          sessionNumber: String(
            pertemuanKe || items.filter((item) => item.kelasId === kelas.id).length + 1
          ),
          relativeTime: isToday ? "Hari ini" : offset === 1 ? "Besok" : "Akan datang",
          dateStr: formatDate(sessionDate),
          date: key,
          title: `${kelas.nama} (${kelas.kode})`,
          status: completed ? "completed" : ongoing ? "ongoing" : "upcoming",
          timeRange: `${formatTime(jadwal.jamMulai)} - ${formatTime(jadwal.jamSelesai)} WIB`,
          room: jadwal.ruangan || "Belum ditentukan",
          present: records.filter((record) => ["PRESENT", "LATE"].includes(record.status)).length,
          total: kelas.totalMahasiswa ?? kelas._count?.mahasiswas ?? 0,
        });
      }
    }

    return items.sort(
      (a, b) => a.date.localeCompare(b.date) || a.timeRange.localeCompare(b.timeRange)
    );
  }, [attendance, classes, now, activeKelasId, liveSession]);

  // Sesi lampau diambil dari catatan presensi agar riwayat tetap terlihat.
  const pastSessions = useMemo(() => {
    const grouped = new Map<string, AttendanceRecord[]>();
    for (const record of attendance) {
      const key = `${record.kelasId}-${record.date.slice(0, 10)}`;
      const bucket = grouped.get(key) ?? [];
      bucket.push(record);
      grouped.set(key, bucket);
    }

    const items: SessionItem[] = [];
    for (const [key, records] of grouped.entries()) {
      const date = records[0].date.slice(0, 10);
      if (date >= todayKey) continue;

      const kelas = classes.find((item) => item.id === records[0].kelasId);
      const pertemuanKe = records.reduce((max, record) => Math.max(max, record.pertemuanKe || 0), 0);
      const jadwal = (kelas?.jadwals || kelas?.jadwal || [])[0];

      items.push({
        id: `presensi-${key}`,
        kelasId: records[0].kelasId ?? "",
        sessionNumber: String(pertemuanKe || 1),
        relativeTime: "Selesai",
        dateStr: formatDate(asDate(date)),
        date,
        title: kelas ? `${kelas.nama} (${kelas.kode})` : "Kelas",
        status: "completed",
        timeRange: jadwal
          ? `${formatTime(jadwal.jamMulai)} - ${formatTime(jadwal.jamSelesai)} WIB`
          : "Waktu tidak tercatat",
        room: jadwal?.ruangan ?? "Belum ditentukan",
        present: records.filter((record) => ["PRESENT", "LATE"].includes(record.status)).length,
        total: records.length,
      });
    }

    return items;
  }, [attendance, classes, todayKey]);

  const classSessions = sessions.filter((session) => session.kelasId === activeKelasId);
  const classPastSessions = pastSessions.filter((session) => session.kelasId === activeKelasId);
  const todaySessions = classSessions.filter((session) => session.date === todayKey);
  const futureSessions = classSessions.filter((session) => session.status !== "completed");
  const finishedSessions = classPastSessions;
  const attendanceRate = selectedAttendance.length
    ? Math.round(
        (selectedAttendance.filter((record) => ["PRESENT", "LATE"].includes(record.status))
          .length /
          selectedAttendance.length) *
          100
      )
    : 0;
  const rosterCount =
    selectedKelas?.totalMahasiswa ?? selectedKelas?._count?.mahasiswas ?? 0;

  // Ringkasan status sesi live dari backend: frontend tidak menghitung sendiri
  // kapan sesi mati, cukup menampilkan apa yang dilaporkan server.
  const sessionStatus = (() => {
    if (!liveSession) return null;
    const window = liveSession.sessionWindow;

    if (liveSession.sessionOpen !== false) {
      if (window?.status === "NO_SCHEDULE") {
        return {
          label: "Tidak ada jadwal hari ini",
          tone: "idle" as const,
          detail: "Kelas tanpa jadwal hari ini",
        };
      }
      if (window?.status === "BEFORE" && window.startMinutes !== null) {
        return {
          label: `Sesi dibuka, jadwal ${formatMinutesWib(window.startMinutes)} WIB`,
          tone: "open" as const,
          detail: "Belum masuk jam kuliah",
        };
      }
      return {
        label: "Sesi dibuka",
        tone: "open" as const,
        detail: "Presensi menerima check-in",
      };
    }

    const closedAt = liveSession.closedAt ? new Date(liveSession.closedAt) : null;
    const jam =
      closedAt && !Number.isNaN(closedAt.getTime())
        ? new Intl.DateTimeFormat("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Jakarta",
          }).format(closedAt)
        : null;
    if (liveSession.closedAutomatically) {
      return {
        label: jam ? `Ditutup otomatis ${jam} WIB` : "Ditutup otomatis",
        tone: "closed" as const,
        detail: "Sesi berakhir mengikuti jam jadwal",
      };
    }
    return {
      label: jam ? `Ditutup ${jam} WIB` : "Sesi ditutup",
      tone: "closed" as const,
      detail: "Ditutup manual oleh dosen",
    };
  })();

  const displayedSessions = (
    filterTab === "selesai"
      ? classPastSessions
      : filterTab === "semua"
        ? [...classSessions, ...classPastSessions].sort((a, b) => a.date.localeCompare(b.date))
        : classSessions
  ).filter((session) => {
    if (filterTab === "hariIni") return session.date === todayKey;
    if (filterTab === "akanDatang") return session.status !== "completed";
    return true;
  });

  const locationLabel = getActiveLocationLabel(classes);

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", path: "/" },
    { icon: <CalendarIcon className="w-4 h-4" />, label: "Jadwal Sesi", path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", path: "/pengaturan-kuota" },
  ];

  const handleAddSessionSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const targetClass = classes.find((item) => item.id === selectedKelasId);
    if (!targetClass) {
      showToast("Buat atau pilih kelas terlebih dahulu di Manajemen Jadwal.");
      return;
    }

    const times = newSesi.timeRange.match(/\d{1,2}[:.]\d{2}/g) || [];
    const [startTime, endTime] = times;
    if (!startTime || !endTime) {
      showToast("Isi jam dengan format 08:00 - 11:30.");
      return;
    }

    const [year, month, day] = newSesi.dateStr.split("-").map(Number);
    if (!year || !month || !day) {
      showToast("Tanggal tidak valid.");
      return;
    }

    const hari = HARI[new Date(year, month - 1, day).getDay()];
    const normalize = (value: string) => value.replace(".", ":").padStart(5, "0");

    try {
      const result = await kelasApi.addJadwal(targetClass.id, {
        hari,
        jamMulai: normalize(startTime),
        jamSelesai: normalize(endTime),
        ruangan: newSesi.room.trim() || undefined,
      });
      if (!result.success) throw new Error(result.message || "Gagal menyimpan jadwal.");

      setShowScheduleModal(false);
      setNewSesi({ dateStr: dateKey(new Date()), timeRange: "08:00 - 11:30", room: "" });
      await fetchData();
      showToast(`Jadwal ${hari}, ${normalize(startTime)}-${normalize(endTime)} tersimpan.`);
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const handleUpload = async () => {
    if (!uploadFile) {
      showToast("Pilih berkas terlebih dahulu.");
      return;
    }
    if (uploadFile.size > 10 * 1024 * 1024) {
      showToast("Ukuran berkas maksimal 10 MB.");
      return;
    }
    if (!selectedKelas) {
      showToast("Pilih kelas terlebih dahulu.");
      return;
    }

    setIsUploading(true);
    try {
      const result = await notificationApi.send({
        kelasId: selectedKelas.id,
        title: `Materi baru: ${uploadFile.name}`,
        body: `Materi ${uploadFile.name} telah ditambahkan untuk kelas ${selectedKelas.nama}. Silakan hubungi dosen untuk memperoleh berkasnya.`,
        categoryTag: "MATERI PERKULIAHAN",
        type: "DOSEN",
      });
      if (!result.success) throw new Error(result.message || "Gagal mengirim pemberitahuan.");

      setShowUploadModal(false);
      setUploadFile(null);
      showToast("Pemberitahuan materi terkirim ke mahasiswa kelas.");
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteJadwal = async () => {
    if (!deleteTarget?.jadwalId) return;

    setIsDeleting(true);
    try {
      const result = await kelasApi.deleteJadwal(deleteTarget.kelasId, deleteTarget.jadwalId);
      if (!result.success) throw new Error(result.message || "Gagal menghapus jadwal.");

      setDeleteTarget(null);
      setShowDetailModal((current) =>
        current && current.jadwalId === deleteTarget.jadwalId ? null : current
      );
      await fetchData();
      showToast("Jadwal berhasil dihapus.");
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCloseSession = async () => {
    setIsClosingSession(true);
    try {
      const result = await attendanceApi.updateGeofenceSession({
        kelasId: selectedKelas?.id,
        sessionOpen: false,
        kelasNama: selectedKelas?.nama,
      });
      if (!result.success) throw new Error(result.message || "Gagal menutup sesi.");
      setShowCloseSessionModal(false);
      setClassSession(result.data ?? null);
      setSessionRefreshKey((key) => key + 1);
      showToast("Sesi presensi ditutup. Mahasiswa tidak dapat check-in lagi.");
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setIsClosingSession(false);
    }
  };

  // Backend belum menyediakan berkas RPS, jadi rekap nyata diunduh sebagai CSV.
  const handleDownloadRps = () => {
    if (!selectedKelas) {
      showToast("Pilih kelas terlebih dahulu.");
      return;
    }

    const rows = [
      ["Kelas", selectedKelas.nama],
      ["Kode", selectedKelas.kode],
      ["Dosen", dosen?.username ?? "-"],
      [],
      ["Hari", "Jam Mulai", "Jam Selesai", "Ruangan"],
      ...(selectedKelas.jadwals || selectedKelas.jadwal || []).map((jadwal) => [
        jadwal.hari,
        jadwal.jamMulai,
        jadwal.jamSelesai,
        jadwal.ruangan ?? "-",
      ]),
      [],
      ["Tanggal", "Pertemuan", "Hadir", "Total Catatan"],
      ...classPastSessions.map((session) => [
        session.date,
        session.sessionNumber,
        String(session.present),
        String(session.total),
      ]),
    ];

    const csv = rows.map((row) => row.map((cell) => `"${cell}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `RPS_${selectedKelas.kode}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Rekap silabus dan presensi diunduh sebagai CSV.");
  };

  const changeCalendar = (delta: number) =>
    setCalendarDate((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));

  const firstWeekday = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1).getDay();
  const daysInMonth = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 0).getDate();
  const calendarCells = Array.from(
    { length: Math.ceil((firstWeekday + daysInMonth) / 7) * 7 },
    (_, index) => {
      const day = index - firstWeekday + 1;
      return day >= 1 && day <= daysInMonth ? day : null;
    }
  );
  const sessionDates = new Set([...classSessions, ...classPastSessions].map((session) => session.date));
  const monthTitle = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(
    calendarDate
  );

  return (
    <div
      className="min-h-screen flex text-slate-800 relative overflow-hidden"
      style={{
        background:
          "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 25%, #cfe9f8 50%, #e0ecf8 75%, #f0f7ff 100%)",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-5 right-5 z-[70] max-w-sm bg-white text-slate-800 text-sm font-semibold px-4 py-3 rounded-2xl shadow-xl border border-sky-200 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <aside className="w-60 shrink-0 flex flex-col py-6 px-4 gap-4 sidebar-glass z-10">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-11 h-11 rounded-2xl glass-panel p-1 border border-white/80 shadow-sm flex items-center justify-center shrink-0">
            <img src="/logo-transparent.png" alt="SATPAMO Logo" className="w-full h-full object-contain" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-sky-600 tracking-tight leading-none">SATPAMO</h1>
            <p className="text-slate-500 font-black text-[10px] tracking-widest mt-1 uppercase">
              ADMIN PANEL
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-white/50 border border-white/60 rounded-2xl px-3 py-2.5">
          <AccountAvatar />
          <div className="min-w-0">
            <p className="text-slate-900 text-xs font-black leading-tight truncate">
              {dosen?.username ?? "Dosen"}
            </p>
            <p className="text-slate-500 text-[10px] font-bold truncate">{dosen?.email ?? ""}</p>
          </div>
        </div>

        <nav className="flex flex-col gap-1.5 flex-1 mt-2">
          {navItems.map((item) => {
            const active = item.path === "/jadwal-sesi";
            return (
              <button
                key={item.label}
                onClick={() => navigate(item.path)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-left transition-all ${
                  active
                    ? "bg-white/85 text-sky-800 font-extrabold shadow-sm"
                    : "text-slate-700 hover:bg-white/40"
                }`}
              >
                {item.icon}
                <span className="flex-1">{item.label}</span>
                {active && <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col gap-1 border-t border-slate-200/50 pt-3">
          <button
            onClick={() => setShowBapModal(true)}
            className="flex items-center gap-2 text-slate-800 text-xs px-2 py-2 rounded-lg hover:bg-white/40"
          >
            <HelpCircle className="w-4 h-4" />
            Bantuan SATPAMO
          </button>
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="flex items-center gap-2 text-red-600 text-xs px-2 py-2 rounded-lg hover:bg-red-50/60"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-7 py-5 flex flex-col gap-5 w-full min-w-0">
        <TopHeaderBar
          locationLabel={locationLabel}
          onRefresh={() => void fetchData()}
          isRefreshing={isSyncing}
          refreshTitle="Muat ulang data jadwal"
        />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold text-slate-800 mb-1">
              Beranda &gt; {selectedKelas?.nama ?? "Kelas"} &gt; Jadwal Sesi
            </p>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              Jadwal Sesi Perkuliahan
            </h2>
            <p className="text-xs text-slate-700 mt-0.5">
              Jadwal, kelas, dan rekap presensi diambil langsung dari server.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-2.5">
            <button
              onClick={() => void fetchData()}
              disabled={isSyncing}
              className="px-3.5 py-2 rounded-xl text-xs font-bold glass-pill flex items-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              Segarkan Data
            </button>
            <button
              onClick={handleDownloadRps}
              className="px-3.5 py-2 rounded-xl text-xs font-bold glass-pill flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Silabus &amp; RPS
            </button>
            <button
              onClick={() => setShowScheduleModal(true)}
              disabled={!classes.length}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-600 text-white flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Jadwalkan sesi
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="kelas-aktif" className="text-xs font-bold">
            Kelas aktif
          </label>
          <select
            id="kelas-aktif"
            value={selectedKelasId}
            onChange={(event) => setSelectedKelasId(event.target.value)}
            className="max-w-full text-xs px-3 py-2 bg-white/70 border border-white/80 rounded-xl font-semibold"
          >
            {classes.length ? (
              classes.map((kelas) => (
                <option key={kelas.id} value={kelas.id}>
                  {kelas.nama} ({kelas.kode})
                </option>
              ))
            ) : (
              <option value="">Belum ada kelas</option>
            )}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-[10px] font-extrabold tracking-wider text-slate-700 uppercase">
              Jadwal Terdaftar
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900">{classSessions.length}</span>
              <span className="text-xs font-bold text-slate-700">sesi</span>
            </div>
            <p className="text-[10px] text-slate-700 mt-3 font-semibold">
              {selectedAttendance.length} catatan presensi kelas aktif
            </p>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <p className="text-[10px] font-extrabold tracking-wider text-slate-700 uppercase">
              Kelas Hari Ini
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900">{todaySessions.length}</span>
              <span className="text-xs font-bold text-slate-700">sesi</span>
            </div>
            <p className="text-[10px] text-slate-700 mt-3 font-semibold">{formatDate(now)}</p>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <p className="text-[10px] font-extrabold tracking-wider text-slate-700 uppercase">
              Rata-rata Kehadiran
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900">{attendanceRate}%</span>
            </div>
            <div className="mt-3 w-full bg-sky-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-gradient-to-r from-sky-400 to-sky-600 h-1.5 rounded-full"
                style={{ width: `${attendanceRate}%` }}
              />
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-4">
            <p className="text-[10px] font-extrabold tracking-wider text-slate-700 uppercase">
              Mahasiswa Terdaftar
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black text-slate-900">{rosterCount}</span>
              <span className="text-xs font-bold text-slate-700">mahasiswa</span>
            </div>
            <p className="text-[10px] text-slate-700 mt-3 font-semibold">
              {selectedKelas?.kode ?? "Pilih kelas terlebih dahulu"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 bg-white/60 p-1 rounded-2xl border border-sky-100">
            {(
              [
                ["semua", "Semua sesi", classSessions.length + classPastSessions.length],
                ["hariIni", "Hari ini", todaySessions.length],
                ["akanDatang", "Akan datang", futureSessions.length],
                ["selesai", "Selesai", finishedSessions.length],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                onClick={() => setFilterTab(value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  filterTab === value ? "bg-sky-500 text-white" : "text-slate-800 hover:bg-white/60"
                }`}
              >
                {label}
                <span
                  className={`ml-1.5 px-1.5 rounded-md text-[10px] ${
                    filterTab === value ? "bg-sky-600/30" : "bg-sky-50 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-white/60 p-1 rounded-xl border border-sky-100">
            <button
              onClick={() => setViewMode("list")}
              aria-label="Tampilan daftar"
              className={`p-1.5 rounded-lg ${viewMode === "list" ? "bg-white text-sky-800 shadow-sm" : "text-slate-800"}`}
            >
              <LayoutList className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              aria-label="Tampilan grid"
              className={`p-1.5 rounded-lg ${viewMode === "grid" ? "bg-white text-sky-800 shadow-sm" : "text-slate-800"}`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex flex-col gap-5">
            {filterTab !== "akanDatang" && filterTab !== "selesai" && (
              <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-4">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-600 to-sky-700 text-white flex flex-col items-center justify-center shrink-0">
                    <span className="text-[10px] uppercase leading-none opacity-90">Sesi</span>
                    <span className="text-xl font-black leading-none mt-1">
                      {latestSession?.pertemuanKe || "—"}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 mb-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border ${
                          sessionStatus?.tone === "open"
                            ? "bg-emerald-500/15 text-emerald-800 border-emerald-400/30"
                            : sessionStatus?.tone === "closed"
                              ? "bg-rose-500/15 text-rose-800 border-rose-400/30"
                              : "bg-slate-500/10 text-slate-700 border-slate-400/30"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            sessionStatus?.tone === "open"
                              ? "bg-emerald-500 animate-pulse"
                              : sessionStatus?.tone === "closed"
                                ? "bg-rose-500"
                                : "bg-slate-400"
                          }`}
                        />
                        {sessionStatus
                          ? sessionStatus.label
                          : latestSession
                            ? `Presensi ${formatDate(asDate(latestSession.date))}`
                            : "Belum ada presensi tercatat"}
                      </span>
                      {sessionStatus && <span>{sessionStatus.detail}</span>}
                      {!sessionStatus && latestSession && (
                        <span>{latestSession.total} catatan</span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {selectedKelas?.nama ?? "Pilih kelas"}
                    </h3>
                    <p className="text-xs text-slate-600">{selectedKelas?.deskripsi ?? ""}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-300/40">
                  <div className="glass-inner rounded-2xl p-3.5">
                    <p className="text-[11px] font-bold text-slate-700">Presensi terbaru</p>
                    <div className="flex items-baseline gap-2 my-1">
                      <span className="text-2xl font-black text-slate-900">
                        {latestSession?.present ?? 0}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        / {rosterCount} mahasiswa
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {Math.max(0, rosterCount - (latestSession?.present ?? 0))} belum tercatat hadir
                    </p>
                  </div>

                  <div className="glass-inner rounded-2xl p-3.5">
                    <p className="text-[11px] font-bold text-slate-700">Jadwal kelas</p>
                    <p className="text-xs text-slate-700 mt-2">
                      {selectedKelas?.jadwals?.[0]
                        ? `${selectedKelas.jadwals[0].hari} ${formatTime(selectedKelas.jadwals[0].jamMulai)} - ${formatTime(selectedKelas.jadwals[0].jamSelesai)} WIB`
                        : "Jadwal belum diatur"}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      {selectedKelas?.jadwals?.[0]?.ruangan ?? "Ruangan belum ditentukan"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    onClick={() => navigate("/")}
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-2"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Live monitoring presensi
                  </button>
                  <button
                    onClick={() => setShowUploadModal(true)}
                    className="px-4 py-2.5 rounded-xl glass-pill hover:bg-white/60 font-bold text-xs flex items-center gap-2"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Bagikan info materi
                  </button>
                  <button
                    onClick={() => setShowCloseSessionModal(true)}
                    disabled={!todaySessions.length || liveSession?.sessionOpen === false}
                    title={
                      liveSession?.sessionOpen === false
                        ? sessionStatus?.label
                        : !todaySessions.length
                          ? "Tidak ada sesi terjadwal hari ini"
                          : "Tutup sesi presensi"
                    }
                    className="ml-auto px-3.5 py-2.5 rounded-xl bg-rose-500/15 text-rose-800 border border-rose-300/40 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    {liveSession?.sessionOpen === false ? "Sesi sudah ditutup" : "Tutup sesi"}
                  </button>
                </div>
              </div>
            )}

            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-slate-800" />
                  <h3 className="text-base font-bold text-slate-900">Jadwal Perkuliahan</h3>
                </div>
                <span className="text-xs font-semibold text-slate-700">
                  {selectedKelas ? `${selectedKelas.nama} (${selectedKelas.kode})` : "Belum ada kelas"}
                </span>
              </div>

              {isLoading ? (
                <div className="glass-panel rounded-2xl p-6 text-sm text-slate-600">
                  Memuat jadwal…
                </div>
              ) : displayedSessions.length === 0 ? (
                <div className="glass-panel rounded-2xl p-6 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    {filterTab === "hariIni"
                      ? `Tidak ada jadwal hari ini (${formatDate(now)}).`
                      : filterTab === "selesai"
                        ? "Tidak ada sesi yang sudah selesai."
                        : "Belum ada jadwal tersimpan."}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Tambahkan jadwal melalui tombol Jadwalkan sesi.
                  </p>
                </div>
              ) : (
                <div
                  className={
                    viewMode === "grid"
                      ? "grid grid-cols-1 md:grid-cols-2 gap-3"
                      : "flex flex-col gap-2.5"
                  }
                >
                  {displayedSessions.map((item) => (
                    <article
                      key={`${item.kelasId}-${item.id}`}
                      className="glass-panel rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-700 to-sky-800 text-white flex flex-col items-center justify-center shrink-0">
                          <span className="text-[9px] uppercase leading-none opacity-90">Sesi</span>
                          <span className="text-sm font-black leading-none mt-1">
                            {item.sessionNumber}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1">
                            <span className="bg-sky-500/15 text-sky-900 font-bold px-2 py-0.5 rounded-full border border-sky-400/20">
                              {item.relativeTime}
                            </span>
                            <span
                              className={`font-bold px-2 py-0.5 rounded-full border ${
                                item.status === "ongoing"
                                  ? "bg-emerald-500/15 text-emerald-800 border-emerald-400/30"
                                  : item.status === "completed"
                                    ? "bg-slate-500/10 text-slate-700 border-slate-400/30"
                                    : "bg-amber-500/15 text-amber-900 border-amber-400/30"
                              }`}
                            >
                              {item.status === "ongoing"
                                ? "Berlangsung"
                                : item.status === "completed"
                                  ? "Selesai"
                                  : "Akan datang"}
                            </span>
                            <span className="text-slate-600 font-medium">
                              {item.dateStr} · {item.timeRange}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 leading-snug">
                            {item.title}
                          </h4>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {item.room} · {item.present}/{item.total} hadir
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end md:self-center">
                        <button
                          onClick={() => setShowDetailModal(item)}
                          className="px-3.5 py-1.5 rounded-xl glass-pill hover:bg-white/60 text-xs font-bold"
                        >
                          Lihat Detail
                        </button>
                        {item.jadwalId && (
                          <button
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Hapus jadwal ${item.title}`}
                            title="Hapus jadwal"
                            className="p-1.5 rounded-xl text-rose-700 hover:bg-rose-500/15 border border-transparent hover:border-rose-300/50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="glass-panel rounded-3xl p-5 shadow-lg">
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-slate-800" />
                  <span className="text-xs font-black tracking-wider uppercase text-slate-900">
                    {monthTitle}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-slate-600">
                  <button
                    onClick={() => changeCalendar(-1)}
                    aria-label="Bulan sebelumnya"
                    className="p-1 hover:bg-white/40 rounded-lg"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => changeCalendar(1)}
                    aria-label="Bulan berikutnya"
                    className="p-1 hover:bg-white/40 rounded-lg"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 text-center text-[11px] font-bold text-slate-700 mb-2">
                {["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 text-center text-xs font-semibold gap-y-1.5 text-slate-700">
                {calendarCells.map((day, index) => {
                  const key = day
                    ? dateKey(new Date(calendarDate.getFullYear(), calendarDate.getMonth(), day))
                    : "";
                  const isToday = key === todayKey;
                  const hasSession = sessionDates.has(key);
                  return (
                    <span
                      key={`${key}-${index}`}
                      className="py-1 inline-flex flex-col items-center gap-0.5"
                      title={[
                        isToday ? "Hari ini" : null,
                        hasSession ? "Ada sesi presensi" : null,
                      ].filter(Boolean).join(" • ") || undefined}
                    >
                      <span
                        className={`inline-flex w-7 h-7 rounded-lg items-center justify-center ${
                          isToday
                            ? "bg-sky-500 text-white font-bold shadow-xs ring-2 ring-amber-400 ring-inset"
                            : hasSession
                              ? "bg-amber-400 text-slate-900 font-bold"
                              : ""
                        }`}
                      >
                        {day ?? ""}
                      </span>
                      <span
                        aria-hidden
                        className={`w-1 h-1 rounded-full ${
                          hasSession ? "bg-amber-500" : "bg-transparent"
                        }`}
                      />
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mt-3 pt-2.5 border-t border-slate-300/40 text-[10px] font-semibold text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <span>Hari ini</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Ada sesi</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500 ring-2 ring-amber-400 ring-inset" />
                  <span>Hari ini & ada sesi</span>
                </div>
              </div>
            </div>

            <div className="glass-panel border-amber-300/40 bg-amber-500/10 rounded-2xl p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-amber-950 font-black text-xs tracking-wider uppercase">
                <Bell className="w-3.5 h-3.5 text-amber-600" />
                <span>Pengingat BAP</span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed font-medium">
                Rekap kehadiran diambil dari catatan presensi yang tersimpan. Finalisasi Berita Acara
                dilakukan melalui sistem akademik.
              </p>
              <button
                onClick={() => setShowBapModal(true)}
                className="self-end text-sky-900 hover:text-sky-950 font-bold text-[10px] flex items-center gap-1 hover:underline"
              >
                Panduan BAP <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="glass-panel rounded-2xl p-4 shadow-sm flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-slate-900">Kelas Hari Ini</h4>
                <span className="text-[10px] font-semibold text-slate-600">
                  {formatDate(new Date())}
                </span>
              </div>

              {todaySessions.length ? (
                todaySessions.map((session) => (
                  <div
                    key={session.id}
                    className="glass-inner hover:bg-white/40 rounded-xl p-2.5 flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex flex-col items-center justify-center shrink-0">
                      <span className="text-[7px] font-bold uppercase leading-none opacity-90">
                        Sesi
                      </span>
                      <span className="text-xs font-black leading-none mt-0.5">
                        {session.sessionNumber}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 truncate">{session.title}</p>
                        <span className="text-[10px] font-semibold text-slate-600 shrink-0">
                          {session.timeRange}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-600 mt-0.5">{session.room}</p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-600">Tidak ada kelas terjadwal hari ini.</p>
              )}
            </div>

            <div className="glass-panel rounded-2xl p-3.5 shadow-sm flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AccountAvatar />
                <div>
                  <p className="text-[10px] font-semibold text-slate-600 leading-tight">Dosen</p>
                  <p className="text-xs font-bold text-slate-900 leading-tight mt-0.5">
                    {dosen?.username ?? "Dosen"}
                  </p>
                  <p className="text-[10px] text-slate-600 leading-tight">{dosen?.email ?? ""}</p>
                </div>
              </div>
              <button
                onClick={() => setShowUploadModal(true)}
                className="w-8 h-8 rounded-xl glass-pill hover:bg-white/60 text-slate-700 flex items-center justify-center"
                title="Kirim pengumuman ke kelas"
              >
                <MessageSquare className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </main>

      <AnimatePresence>
        {showScheduleModal && (
          <ModalShell onClose={() => setShowScheduleModal(false)}>
            <div className="flex items-start justify-between pb-2 border-b border-slate-300/40">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Jadwalkan Sesi Perkuliahan</h3>
                <p className="text-[11px] text-slate-600">
                  Jadwal disimpan sebagai jadwal mingguan kelas.
                </p>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                aria-label="Tutup"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSessionSubmit} className="flex flex-col gap-3">
              <div>
                <label htmlFor="jadwal-kelas" className="text-[11px] font-bold text-slate-700 block mb-1">
                  Mata kuliah / kelas
                </label>
                <select
                  id="jadwal-kelas"
                  required
                  value={selectedKelasId}
                  onChange={(event) => setSelectedKelasId(event.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white/60 border border-white/70 rounded-xl font-semibold"
                >
                  {classes.map((kelas) => (
                    <option key={kelas.id} value={kelas.id}>
                      {kelas.nama} ({kelas.kode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="jadwal-tanggal" className="text-[11px] font-bold text-slate-700 block mb-1">
                    Tanggal
                  </label>
                  <input
                    id="jadwal-tanggal"
                    type="date"
                    required
                    value={newSesi.dateStr}
                    onChange={(event) => setNewSesi({ ...newSesi, dateStr: event.target.value })}
                    className="w-full text-xs px-3 py-2 bg-white/60 border border-white/70 rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="jadwal-jam" className="text-[11px] font-bold text-slate-700 block mb-1">
                    Jam kuliah
                  </label>
                  <input
                    id="jadwal-jam"
                    required
                    value={newSesi.timeRange}
                    onChange={(event) => setNewSesi({ ...newSesi, timeRange: event.target.value })}
                    placeholder="08:00 - 11:30"
                    className="w-full text-xs px-3 py-2 bg-white/60 border border-white/70 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="jadwal-ruang" className="text-[11px] font-bold text-slate-700 block mb-1">
                  Ruangan
                </label>
                <input
                  id="jadwal-ruang"
                  value={newSesi.room}
                  onChange={(event) => setNewSesi({ ...newSesi, room: event.target.value })}
                  placeholder="Ruang 207, Gedung B"
                  className="w-full text-xs px-3 py-2 bg-white/60 border border-white/70 rounded-xl"
                />
              </div>

              <p className="text-[11px] text-amber-800 leading-relaxed">
                Server menyimpan jadwal berulang per hari, sehingga tanggal dipakai untuk menentukan
                hari perkuliahan.
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-sky-600 text-white rounded-xl font-bold"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showUploadModal && (
          <ModalShell onClose={() => setShowUploadModal(false)}>
            <div className="flex items-start justify-between pb-2 border-b border-slate-300/40">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Bagikan Info Materi</h3>
                <p className="text-[11px] text-slate-600">
                  Nama berkas dikirim sebagai pengumuman kelas.
                </p>
              </div>
              <button
                onClick={() => setShowUploadModal(false)}
                aria-label="Tutup"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="border-2 border-dashed border-sky-300/60 bg-sky-50/40 rounded-2xl p-6 text-center hover:bg-sky-50/60 transition-all cursor-pointer block">
              <Upload className="w-8 h-8 text-sky-600 mx-auto mb-2" />
              <span className="text-xs font-bold text-slate-800 block">
                {uploadFile ? uploadFile.name : "Pilih berkas dari komputer"}
              </span>
              <span className="text-[10px] text-slate-500 mt-1 block">
                PDF, PPTX, ZIP, RAR hingga 10 MB
              </span>
              <input
                type="file"
                accept=".pdf,.ppt,.pptx,.zip,.rar"
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>

            <p className="text-[11px] text-amber-800 leading-relaxed">
              Backend belum menyediakan penyimpanan berkas. Berkas tidak diunggah; mahasiswa menerima
              pengumuman berisi nama berkas.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
              <button
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 text-xs glass-pill rounded-xl font-semibold"
              >
                Batal
              </button>
              <button
                disabled={isUploading || !uploadFile}
                onClick={() => void handleUpload()}
                className="px-4 py-2 text-xs bg-sky-600 text-white rounded-xl font-bold disabled:opacity-50"
              >
                {isUploading ? "Mengirim…" : "Kirim Pengumuman"}
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDetailModal && (
          <ModalShell onClose={() => setShowDetailModal(null)}>
            <div className="flex items-start justify-between pb-2 border-b border-slate-300/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-600 to-sky-700 text-white flex flex-col items-center justify-center font-black shrink-0">
                  <span className="text-[9px] uppercase leading-none opacity-90">Sesi</span>
                  <span className="text-sm">{showDetailModal.sessionNumber}</span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-sm truncate">
                    {showDetailModal.title}
                  </h3>
                  <p className="text-[11px] text-slate-600">{showDetailModal.relativeTime}</p>
                </div>
              </div>
              <button
                onClick={() => setShowDetailModal(null)}
                aria-label="Tutup"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <CalendarIcon className="w-4 h-4 text-sky-700 shrink-0" />
                <span>{showDetailModal.dateStr}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <Clock className="w-4 h-4 text-sky-700 shrink-0" />
                <span>{showDetailModal.timeRange}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <MapPin className="w-4 h-4 text-sky-700 shrink-0" />
                <span>{showDetailModal.room}</span>
              </div>
              <div className="glass-inner p-3.5 rounded-2xl">
                <p className="text-[11px] font-bold text-sky-950 mb-1">Rekap presensi sesi ini</p>
                <p className="text-[11px] text-slate-700 leading-relaxed">
                  {showDetailModal.present} dari {showDetailModal.total} mahasiswa tercatat hadir,
                  sisanya belum tercatat atau berstatus lain.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
              <button
                onClick={() => setShowDetailModal(null)}
                className="px-4 py-2 text-xs glass-pill rounded-xl font-semibold"
              >
                Tutup
              </button>
              {showDetailModal.jadwalId && (
                <button
                  onClick={() => {
                    const target = showDetailModal;
                    setShowDetailModal(null);
                    setDeleteTarget(target);
                  }}
                  className="px-4 py-2 text-xs bg-rose-600 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Jadwal
                </button>
              )}
              <button
                onClick={() => {
                  setShowDetailModal(null);
                  setShowUploadModal(true);
                }}
                className="px-4 py-2 text-xs bg-sky-600 text-white rounded-xl font-bold"
              >
                Bagikan Materi
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deleteTarget && (
          <ModalShell onClose={() => setDeleteTarget(null)} width="max-w-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-700 flex items-center justify-center mx-auto border border-rose-300/30">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center">
              <h3 className="font-bold text-slate-900 text-base">Hapus Jadwal?</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Jadwal {deleteTarget.title} pada {deleteTarget.dateStr}, {deleteTarget.timeRange}{" "}
                akan dihapus permanen. Catatan presensi yang sudah ada tidak terhapus.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 text-xs glass-pill rounded-xl font-semibold"
              >
                Batal
              </button>
              <button
                onClick={() => void handleDeleteJadwal()}
                disabled={isDeleting}
                className="flex-1 py-2.5 text-xs bg-rose-600 text-white rounded-xl font-bold disabled:opacity-60"
              >
                {isDeleting ? "Menghapus…" : "Ya, Hapus"}
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showCloseSessionModal && (
          <ModalShell onClose={() => setShowCloseSessionModal(false)} width="max-w-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-700 flex items-center justify-center mx-auto border border-rose-300/30">
              <Square className="w-6 h-6 fill-current" />
            </div>
            <div className="text-center">
              <h3 className="font-bold text-slate-900 text-base">Tutup Sesi Presensi?</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Sesi presensi {selectedKelas?.nama ?? "kelas ini"} akan dinonaktifkan sehingga
                mahasiswa tidak dapat melakukan check-in lagi.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowCloseSessionModal(false)}
                className="flex-1 py-2.5 text-xs glass-pill rounded-xl font-semibold"
              >
                Batal
              </button>
              <button
                onClick={() => void handleCloseSession()}
                disabled={isClosingSession}
                className="flex-1 py-2.5 text-xs bg-rose-600 text-white rounded-xl font-bold disabled:opacity-60"
              >
                {isClosingSession ? "Menutup…" : "Ya, Tutup Sesi"}
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBapModal && (
          <ModalShell onClose={() => setShowBapModal(false)}>
            <div className="flex items-start justify-between pb-2 border-b border-slate-300/40">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-sky-700" />
                <h3 className="font-bold text-slate-900 text-sm">Panduan Regulasi BAP</h3>
              </div>
              <button
                onClick={() => setShowBapModal(false)}
                aria-label="Tutup"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-700 space-y-2.5 leading-relaxed">
              <p>1. Periksa rekap presensi setiap sesi pada halaman Jadwal Sesi atau Live Monitoring.</p>
              <p>2. Pastikan status mahasiswa sudah benar sebelum sesi ditutup.</p>
              <p>3. Penandatanganan Berita Acara dilakukan pada sistem akademik resmi kampus.</p>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-300/40">
              <button
                onClick={() => setShowBapModal(false)}
                className="px-4 py-2 text-xs bg-sky-600 text-white rounded-xl font-bold"
              >
                Mengerti
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>
    </div>
  );
}
