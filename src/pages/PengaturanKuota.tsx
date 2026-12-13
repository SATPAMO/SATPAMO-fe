import { useState, useEffect, useCallback, useMemo } from "react";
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
  RotateCcw,
  Check,
  ShieldCheck,
  Clock,
  MapPin,
  AlertTriangle,
  Lock,
  Sliders,
  CheckCircle2,
  Compass,
  X,
  Smartphone,
  PhoneCall,
  History,
  FileCheck,
  Loader2,
  ChevronDown,
  Users,
  Inbox
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { findActiveSessionToday, getActiveLocationLabel } from "../lib/formatters";
import {
  kelasApi,
  pengaturanApi,
  type KelasItem,
  type KelasStatistik,
  type LateConversionPolicy,
  type PengaturanKuota as PengaturanKuotaData,
  type PengaturanKuotaAuditItem,
} from "../lib/api";

const POLICY_OPTIONS: {
  value: LateConversionPolicy;
  title: string;
  description: string;
}[] = [
  {
    value: "ALPHA",
    title: "2x Terlambat = 1x Alpha",
    description:
      "Akumulasi dua kali keterlambatan di atas toleransi memotong kuota satu sesi hadir.",
  },
  {
    value: "TOLERANSI",
    title: "Potongan Bertahap (0.5x)",
    description:
      "Keterlambatan dihitung 50% poin kehadiran tanpa langsung mengubah status menjadi alpha.",
  },
  {
    value: "MANUAL",
    title: "Tinjauan Manual Dosen",
    description:
      "Keterlambatan dicatat apa adanya; konversi dilakukan dosen saat evaluasi akhir.",
  },
];

const AUDIT_FIELD_LABELS: Record<string, string> = {
  minAttendancePercent: "Ambang Kehadiran",
  toleranceMinutes: "Toleransi Keterlambatan",
  lateConversionPolicy: "Kebijakan Konversi",
  maxAlphaSessions: "Maksimal Alpha",
  suratDokterMaxDays: "Batas Surat Dokter",
  notifyCritical: "Peringatan Kritis",
  notifyWaliBaak: "Tembusan Wali & BAAK",
  geofenceRadius: "Radius Geofence",
  geofenceLatitude: "Latitude",
  geofenceLongitude: "Longitude",
  qrIntervalSeconds: "Rotasi Token QR",
  deviceFingerprinting: "Device Fingerprinting",
};

export function PengaturanKuota() {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  // Kelas & data backend
  const [classes, setClasses] = useState<KelasItem[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>("");
  const [kelasMenuOpen, setKelasMenuOpen] = useState(false);
  const [statistik, setStatistik] = useState<KelasStatistik | null>(null);
  const [audit, setAudit] = useState<PengaturanKuotaAuditItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Form state (sumbernya dari API)
  const [minAttendancePercent, setMinAttendancePercent] = useState<number>(75);
  const [conversionPolicy, setConversionPolicy] = useState<LateConversionPolicy>("ALPHA");
  const [toleranceMinutes, setToleranceMinutes] = useState<number>(15);
  const [maxAlphaSessions, setMaxAlphaSessions] = useState<number>(3);
  const [suratDokterMaxDays, setSuratDokterMaxDays] = useState<number>(3);
  const [notifyCritical, setNotifyCritical] = useState<boolean>(true);
  const [notifyWaliBaak, setNotifyWaliBaak] = useState<boolean>(false);
  const [scannerRadius, setScannerRadius] = useState<number>(100);
  const [qrInterval, setQrInterval] = useState<number>(30);
  const [deviceFingerprinting, setDeviceFingerprinting] = useState<boolean>(false);
  const [geofenceLat, setGeofenceLat] = useState<number>(-7.9683715);
  const [geofenceLon, setGeofenceLon] = useState<number>(112.5925326);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);

  // Modals & Toasts
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [showCalibrationModal, setShowCalibrationModal] = useState<boolean>(false);
  const [showHelpdeskModal, setShowHelpdeskModal] = useState<boolean>(false);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: false, path: "/" },
    { icon: <Calendar className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: false, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: false, path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", active: false, path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", active: false, path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: true, path: "/pengaturan-kuota" },
  ];

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const applySettingToForm = useCallback((data: PengaturanKuotaData) => {
    setMinAttendancePercent(data.minAttendancePercent);
    setConversionPolicy(data.lateConversionPolicy);
    setToleranceMinutes(data.toleranceMinutes);
    setMaxAlphaSessions(data.maxAlphaSessions);
    setSuratDokterMaxDays(data.suratDokterMaxDays);
    setNotifyCritical(data.notifyCritical);
    setNotifyWaliBaak(data.notifyWaliBaak);
    setScannerRadius(data.geofenceRadius);
    setQrInterval(data.qrIntervalSeconds);
    setDeviceFingerprinting(data.deviceFingerprinting);
    setGeofenceLat(data.geofenceLatitude);
    setGeofenceLon(data.geofenceLongitude);
    setUpdatedAt(data.updatedAt ?? null);
    setUpdatedBy(data.updatedBy ?? null);
  }, []);

  // Muat daftar kelas sekali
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
        } else {
          setIsLoading(false);
        }
      } catch {
        if (!ignore) {
          setIsLoading(false);
          triggerToast("Gagal memuat daftar kelas.");
        }
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, []);

  const loadKelasData = useCallback(
    async (kelasId: string) => {
      if (!kelasId) return;
      setIsLoading(true);
      try {
        const [settingRes, auditRes, statRes] = await Promise.all([
          pengaturanApi.get(kelasId),
          pengaturanApi.getAudit(kelasId, 5).catch(() => ({ data: [] as PengaturanKuotaAuditItem[] })),
          kelasApi.getStatistik(kelasId).catch(() => ({ data: null })),
        ]);
        if (settingRes.data) applySettingToForm(settingRes.data);
        setAudit(auditRes.data || []);
        setStatistik(statRes.data ?? null);
      } catch {
        triggerToast("Gagal memuat pengaturan kuota kelas ini.");
      } finally {
        setIsLoading(false);
      }
    },
    [applySettingToForm]
  );

  useEffect(() => {
    // loadKelasData hanya mengubah state setelah await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadKelasData(selectedKelasId);
  }, [selectedKelasId, loadKelasData]);

  const activeClass = classes.find((k) => k.id === selectedKelasId) || null;

  const locationLabel = getActiveLocationLabel(classes);

  // Simulasi dari data mahasiswa nyata
  const simulation = useMemo(() => {
    const students = (statistik?.students ?? []).filter((s) => s.total > 0);
    const stricterThreshold = Math.min(90, minAttendancePercent + 5);
    const current = students.filter((s) => s.percent < minAttendancePercent);
    const stricter = students.filter((s) => s.percent < stricterThreshold);
    return {
      totalStudents: statistik?.summary.totalStudents ?? 0,
      sessions: statistik?.summary.totalSessions ?? 0,
      currentCount: current.length,
      stricterThreshold,
      stricterCount: stricter.length,
      names: current
        .slice(0, 3)
        .map((s) => `${s.name} (${s.percent}%)`)
        .join(", "),
      maxAlpha: Math.floor(
        ((statistik?.summary.totalSessions ?? 0) * (100 - minAttendancePercent)) / 100
      ),
    };
  }, [statistik, minAttendancePercent]);

  const handleSave = async () => {
    if (!selectedKelasId) return;
    setIsSaving(true);
    try {
      const res = await pengaturanApi.save(selectedKelasId, {
        minAttendancePercent,
        toleranceMinutes,
        lateConversionPolicy: conversionPolicy,
        maxAlphaSessions,
        suratDokterMaxDays,
        notifyCritical,
        notifyWaliBaak,
        geofenceRadius: scannerRadius,
        geofenceLatitude: geofenceLat,
        geofenceLongitude: geofenceLon,
        qrIntervalSeconds: qrInterval,
        deviceFingerprinting,
      });
      if (res.data) applySettingToForm(res.data);
      const auditRes = await pengaturanApi.getAudit(selectedKelasId, 5).catch(() => null);
      if (auditRes?.data) setAudit(auditRes.data);
      triggerToast(res.message || "Pengaturan kuota berhasil disimpan.");
    } catch {
      triggerToast("Gagal menyimpan pengaturan kuota.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    if (!selectedKelasId) {
      setShowResetModal(false);
      return;
    }
    setIsSaving(true);
    try {
      const res = await pengaturanApi.reset(selectedKelasId);
      if (res.data) applySettingToForm(res.data);
      const auditRes = await pengaturanApi.getAudit(selectedKelasId, 5).catch(() => null);
      if (auditRes?.data) setAudit(auditRes.data);
      setShowResetModal(false);
      triggerToast("Pengaturan dikembalikan ke standar default BAAK.");
    } catch {
      triggerToast("Gagal mereset pengaturan.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCalibrate = () => {
    if (!navigator.geolocation) {
      setCalibrationError("Perangkat ini tidak mendukung geolokasi.");
      return;
    }
    setIsCalibrating(true);
    setCalibrationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeofenceLat(Number(position.coords.latitude.toFixed(7)));
        setGeofenceLon(Number(position.coords.longitude.toFixed(7)));
        setIsCalibrating(false);
        setShowCalibrationModal(false);
        triggerToast(
          `Koordinat diperbarui ke ${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}. Tekan Simpan untuk menerapkan.`
        );
      },
      (error) => {
        setIsCalibrating(false);
        setCalibrationError(
          error.code === error.PERMISSION_DENIED
            ? "Izin lokasi ditolak browser. Aktifkan lalu coba lagi."
            : "Gagal membaca koordinat GPS. Pastikan GPS aktif."
        );
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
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
            onClick={() => setShowHelpdeskModal(true)}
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
          isRefreshing={isLoading}
          onRefresh={() => {
            triggerToast("Menyegarkan data pengaturan kuota...");
            loadKelasData(selectedKelasId);
          }}
          refreshTitle="Refresh Data Pengaturan"
        />

        {/* Page Title & Top Actions Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                Pengaturan Kuota & Batas Ambang Presensi
              </h2>
              <span className="bg-sky-950 text-sky-200 text-[11px] font-bold px-3 py-1 rounded-full shadow-sm">
                Semester Ganjil 2026/2027
              </span>
            </div>
            <p className="text-xs text-slate-700 mt-0.5">
              Atur batas minimum kehadiran, toleransi keterlambatan, dan ambang risiko untuk{" "}
              {statistik?.summary.totalStudents ?? 0} mahasiswa di {activeClass?.nama ?? "kelas terpilih"}.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {/* Class selector */}
            <div className="relative" data-dropdown>
              <button
                onClick={() => setKelasMenuOpen((open) => !open)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold glass-pill hover:bg-white/60 text-slate-800 hover:text-slate-950 shadow-xs transition-all flex items-center gap-1.5 max-w-[260px]"
              >
                <span className="truncate">
                  {activeClass ? `${activeClass.kode} — ${activeClass.nama}` : "Pilih Kelas"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              </button>

              {kelasMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-72 glass-panel backdrop-blur-2xl rounded-2xl shadow-xl border border-white/60 py-1.5 z-50 text-xs max-h-72 overflow-y-auto">
                  {classes.length === 0 && (
                    <p className="px-3.5 py-2 text-slate-600">Tidak ada kelas.</p>
                  )}
                  {classes.map((k) => (
                    <button
                      key={k.id}
                      onClick={() => {
                        setSelectedKelasId(k.id);
                        setKelasMenuOpen(false);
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

            <button
              onClick={() => setShowResetModal(true)}
              disabled={isSaving}
              className="px-3.5 py-2 rounded-xl text-xs font-bold glass-pill hover:bg-white/60 text-slate-800 hover:text-slate-950 shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
              Reset ke default BAAK
            </button>

            <button
              onClick={handleSave}
              disabled={isSaving || isLoading || !selectedKelasId}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-sky-500 to-sky-600 hover:from-sky-600 hover:to-sky-700 text-white shadow-md transition-all flex items-center gap-1.5 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              ) : (
                <Check className="w-4 h-4 text-white" />
              )}
              Simpan Perubahan
            </button>
          </div>
        </div>

        {updatedAt && (
          <p className="text-[10px] text-slate-600 font-semibold relative z-10 -mt-2">
            Terakhir diubah {new Date(updatedAt).toLocaleString("id-ID")}
            {updatedBy ? ` oleh ${updatedBy}` : ""}
          </p>
        )}

        {/* 4 Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 relative z-10">
          {/* Card 1: AMBANG BATAS UJIAN */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-600">
                <p className="text-[10px] font-bold tracking-wider uppercase">
                  AMBANG BATAS UJIAN
                </p>
                <div className="w-5 h-5 rounded-md bg-sky-500/20 text-sky-800 flex items-center justify-center">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {minAttendancePercent.toFixed(1)}%
                </span>
                <span className="text-xs font-bold text-sky-900">Regulasi BAAK</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 leading-snug">
              Mahasiswa &lt;{minAttendancePercent}% kehadiran tidak memenuhi syarat Ujian Akhir Semester
            </p>
          </div>

          {/* Card 2: TOLERANSI KETERLAMBATAN */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-600">
                <p className="text-[10px] font-bold tracking-wider uppercase">
                  TOLERANSI KETERLAMBATAN
                </p>
                <div className="w-5 h-5 rounded-md bg-sky-500/20 text-sky-800 flex items-center justify-center">
                  <Clock className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {toleranceMinutes}
                </span>
                <span className="text-xs font-bold text-slate-600">Menit</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 leading-snug">
              0-{toleranceMinutes} menit terhitung hadir, lebih dari itu dicatat terlambat
            </p>
          </div>

          {/* Card 3: RADIUS GEOFENCE VALID */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-600">
                <p className="text-[10px] font-bold tracking-wider uppercase">
                  RADIUS GEOFENCE VALID
                </p>
                <div className="w-5 h-5 rounded-md bg-sky-500/20 text-sky-800 flex items-center justify-center">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {scannerRadius}
                </span>
                <span className="text-xs font-bold text-slate-600">Meter</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 leading-snug">
              Titik pusat {geofenceLat.toFixed(5)}, {geofenceLon.toFixed(5)}
            </p>
          </div>

          {/* Card 4: MAKSIMAL ALPHA */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-rose-700">
                <p className="text-[10px] font-bold tracking-wider uppercase">
                  MAKSIMAL ALPHA
                </p>
                <div className="w-5 h-5 rounded-md bg-rose-500/15 text-rose-700 flex items-center justify-center">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-rose-600 leading-none">
                  {maxAlphaSessions}
                </span>
                <span className="text-xs font-bold text-rose-600">Sesi Perkuliahan</span>
              </div>
            </div>
            <p className="text-[10px] text-rose-700 font-medium mt-3 leading-snug">
              Ambang {minAttendancePercent}% dari {simulation.sessions} sesi setara maksimal{" "}
              {simulation.maxAlpha} sesi alpha
            </p>
          </div>
        </div>

        {/* 2 Column Main Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start relative z-10">
          {/* Left Column (8 cols / 65%) */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* Box 1: Parameter Kuota & Keterlambatan */}
            <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-5">
              {/* Box Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-800 flex items-center justify-center shrink-0">
                    <Sliders className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 leading-snug">
                      Parameter Kuota & Keterlambatan
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Aturan batas minimum kelayakan ujian serta mekanisme akumulasi keterlambatan
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 text-sky-900 border border-sky-400/30 text-[10px] font-bold">
                  <Lock className="w-3 h-3 text-sky-700" />
                  <span>Sinkronisasi BAAK</span>
                </div>
              </div>

              {/* Slider Box: Batas Minimum Kehadiran Mahasiswa Untuk UAS */}
              <div className="glass-inner rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-slate-900">
                        Batas Minimum Kehadiran Mahasiswa Untuk UAS
                      </h4>
                      <span className="bg-amber-300 text-slate-900 text-[9px] font-bold px-2 py-0.5 rounded-full">
                        Standar Akreditasi
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Persentase minimal kehadiran yang diakui dari {simulation.sessions} sesi tercatat
                      kelas ini
                    </p>
                  </div>

                  <span className="text-2xl font-black text-sky-900 leading-none">
                    {minAttendancePercent}%
                  </span>
                </div>

                {/* Slider bar with stops */}
                <div className="pt-2 pb-1">
                  <input
                    type="range"
                    min="60"
                    max="90"
                    step="5"
                    value={minAttendancePercent}
                    onChange={(e) => setMinAttendancePercent(Number(e.target.value))}
                    className="w-full accent-sky-600 h-2 bg-white/50 rounded-lg cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-semibold text-slate-600 mt-1">
                    <span
                      onClick={() => setMinAttendancePercent(60)}
                      className={`cursor-pointer ${minAttendancePercent === 60 ? "text-sky-900 font-bold" : ""}`}
                    >
                      60% (Minimal BAAK)
                    </span>
                    <span
                      onClick={() => setMinAttendancePercent(75)}
                      className={`cursor-pointer ${minAttendancePercent === 75 ? "text-sky-900 font-bold" : ""}`}
                    >
                      75% (Rekomendasi Prodi)
                    </span>
                    <span
                      onClick={() => setMinAttendancePercent(85)}
                      className={`cursor-pointer ${minAttendancePercent === 85 ? "text-sky-900 font-bold" : ""}`}
                    >
                      85% (Kelas Khusus)
                    </span>
                    <span
                      onClick={() => setMinAttendancePercent(90)}
                      className={`cursor-pointer ${minAttendancePercent === 90 ? "text-sky-900 font-bold" : ""}`}
                    >
                      90% (Strict)
                    </span>
                  </div>
                </div>
              </div>

              {/* Kebijakan Konversi Keterlambatan */}
              <div className="flex flex-col gap-2.5">
                <h4 className="text-xs font-bold text-slate-900">
                  Kebijakan Konversi Keterlambatan
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {POLICY_OPTIONS.map((option) => {
                    const active = conversionPolicy === option.value;
                    return (
                      <label
                        key={option.value}
                        onClick={() => setConversionPolicy(option.value)}
                        className={`rounded-2xl p-3.5 border transition-all cursor-pointer flex items-start gap-3 ${
                          active
                            ? "glass-inner border-sky-400/60 bg-sky-500/15 shadow-xs"
                            : "glass-pill hover:bg-white/40 text-slate-700"
                        }`}
                      >
                        <div className="mt-0.5">
                          <div
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              active ? "border-sky-600 bg-sky-600" : "border-slate-400"
                            }`}
                          >
                            {active && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">{option.title}</p>
                          <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                            {option.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Toleransi Menit Menuju Terlambat Dropdown */}
              <div className="flex items-center justify-between p-3 rounded-2xl glass-inner">
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-sky-700" />
                  <span className="text-xs font-bold text-slate-800">
                    Toleransi Menit Menuju Terlambat
                  </span>
                </div>
                <select
                  value={toleranceMinutes}
                  onChange={(e) => setToleranceMinutes(Number(e.target.value))}
                  className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-white/80 bg-white/70 focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-800 cursor-pointer"
                >
                  <option value={0}>0 Menit</option>
                  <option value={10}>10 Menit</option>
                  <option value={15}>15 Menit (Default)</option>
                  <option value={20}>20 Menit</option>
                  <option value={30}>30 Menit</option>
                </select>
              </div>

              {/* Batas Pengajuan Surat Dokter & Dispensasi */}
              <div className="flex flex-col gap-2.5 pt-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <div className="w-4 h-4 rounded bg-sky-600 text-white flex items-center justify-center text-[10px]">
                    +
                  </div>
                  <span>Batas Pengajuan Surat Dokter & Dispensasi</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="glass-inner rounded-2xl p-3 flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-900 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <div className="flex-1">
                      <p className="text-xs font-bold text-slate-900">
                        Batas Upload Bukti (Hari)
                      </p>
                      <p className="text-[10px] text-slate-600 mt-0.5 leading-relaxed">
                        Batas akhir upload bukti sakit/izin adalah {suratDokterMaxDays} x 24 jam sejak sesi berakhir.
                      </p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={suratDokterMaxDays}
                      onChange={(e) => setSuratDokterMaxDays(Number(e.target.value))}
                      className="w-14 text-center text-xs font-bold px-2 py-1 rounded-lg border border-white/80 bg-white/70 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div className="glass-inner rounded-2xl p-3 flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-900 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <div className="flex-1">
                      <p className="text-xs font-bold text-slate-900">
                        Maksimal Sesi Alpha
                      </p>
                      <p className="text-[10px] text-slate-600 mt-0.5 leading-relaxed">
                        Batas alpha sebelum status mahasiswa ditandai kritis oleh sistem.
                      </p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={16}
                      value={maxAlphaSessions}
                      onChange={(e) => setMaxAlphaSessions(Number(e.target.value))}
                      className="w-14 text-center text-xs font-bold px-2 py-1 rounded-lg border border-white/80 bg-white/70 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </div>

              {/* Sistem Notifikasi Peringatan Dini (Early Warning) */}
              <div className="flex flex-col gap-3 pt-2 border-t border-slate-300/40">
                <h4 className="text-xs font-bold text-slate-900">
                  Sistem Notifikasi Peringatan Dini (Early Warning)
                </h4>

                <div className="flex items-center justify-between gap-4 p-3 rounded-2xl glass-inner">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Peringatan Kritis Mahasiswa (Sisa 1x Alpha)
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      Kirim notifikasi in-app ke mahasiswa saat sisa kuota alpha tinggal satu sesi sebelum
                      tidak memenuhi syarat UAS.
                    </p>
                  </div>
                  <button
                    onClick={() => setNotifyCritical(!notifyCritical)}
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${notifyCritical ? "bg-sky-600" : "bg-slate-300"
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${notifyCritical ? "right-1" : "left-1"
                        }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-2xl glass-inner">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Tembusan ke Dosen Wali & BAAK
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      Jika mahasiswa tidak hadir {maxAlphaSessions} sesi tanpa surat izin resmi yang valid.
                    </p>
                  </div>
                  <button
                    onClick={() => setNotifyWaliBaak(!notifyWaliBaak)}
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${notifyWaliBaak ? "bg-sky-600" : "bg-slate-300"
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${notifyWaliBaak ? "right-1" : "left-1"
                        }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Box 2: Keamanan Geofencing & Anti-Titip Absen */}
            <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-800 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 leading-snug">
                      Keamanan Geofencing & Anti-Titip Absen
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Verifikasi koordinat presensi dan perlindungan spoofing perangkat
                    </p>
                  </div>
                </div>

                <span className="bg-amber-300 text-slate-900 text-[10px] font-bold px-2.5 py-1 rounded-full shadow-xs">
                  Shield level 3
                </span>
              </div>

              {/* Sub grid: Titik Koordinat & Radius Scanner */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Titik Koordinat */}
                <div className="glass-inner rounded-2xl p-3.5 flex flex-col justify-between">
                  <p className="text-[10px] font-bold text-slate-600 tracking-wider uppercase">
                    TITIK KOORDINAT RUANG KELAS
                  </p>
                  <div className="flex items-start gap-2.5 my-2">
                    <div className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-800 flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 font-mono">
                        Lat {geofenceLat.toFixed(5)}, Long {geofenceLon.toFixed(5)}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        {activeClass?.jadwals?.[0]?.ruangan ?? "Ruang kelas"} — {activeClass?.nama ?? "-"}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setCalibrationError(null);
                      setShowCalibrationModal(true);
                    }}
                    className="text-[10px] font-bold text-sky-800 hover:text-sky-950 flex items-center gap-1 self-start hover:underline mt-1"
                  >
                    <Compass className="w-3 h-3" />
                    Kalibrasi Ulang GPS
                  </button>
                </div>

                {/* Radius Toleransi Scanner */}
                <div className="glass-inner rounded-2xl p-3.5 flex flex-col justify-between">
                  <p className="text-[10px] font-bold text-slate-600 tracking-wider uppercase">
                    RADIUS TOLERANSI SCANNER
                  </p>
                  <div className="grid grid-cols-3 gap-1.5 my-2">
                    {[25, 50, 100].map((r) => (
                      <button
                        key={r}
                        onClick={() => setScannerRadius(r)}
                        className={`py-1.5 px-2 rounded-xl text-center text-xs font-bold transition-all ${scannerRadius === r
                            ? "bg-sky-500 text-white shadow-sm"
                            : "glass-pill hover:bg-white/60 text-slate-800"
                          }`}
                      >
                        <div>{r} Meter</div>
                        {scannerRadius === r && (
                          <div className="text-[8px] font-normal opacity-90 leading-none mt-0.5">
                            (Aktif)
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-600 leading-snug">
                    Radius ini dipakai server saat memvalidasi lokasi check-in mahasiswa.
                  </p>
                </div>
              </div>

              {/* Rotasi Token QR & Device Fingerprinting */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                {/* Rotasi Token QR */}
                <div className="p-3.5 rounded-2xl glass-inner flex flex-col justify-between">
                  <p className="text-[11px] font-bold text-slate-900 mb-2">
                    Rotasi Token QR Dinamis
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { sec: 10, label: "Ultra Safe" },
                      { sec: 15, label: "Rekomendasi" },
                      { sec: 30, label: "Koneksi Lemah" },
                    ].map((item) => (
                      <button
                        key={item.sec}
                        onClick={() => setQrInterval(item.sec)}
                        className={`py-1.5 px-2 rounded-xl text-center transition-all ${qrInterval === item.sec
                            ? "bg-sky-500 text-white shadow-sm"
                            : "glass-pill hover:bg-white/60 text-slate-800"
                          }`}
                      >
                        <p className="text-xs font-bold leading-tight">{item.sec} Detik</p>
                        <p className={`text-[8px] leading-tight ${qrInterval === item.sec ? "opacity-90" : "text-slate-500"}`}>
                          {item.label}
                        </p>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-600 mt-2 leading-snug">
                    Server menerima token sampai {Math.max(60, qrInterval * 4)} detik setelah dibuat.
                  </p>
                </div>

                {/* Device Fingerprinting */}
                <div className="p-3.5 rounded-2xl glass-inner flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Device Fingerprinting
                    </p>
                    <p className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                      Catat perangkat pemindai. Klien mobile belum mengirim deviceId, jadi belum memblokir otomatis.
                    </p>
                  </div>
                  <button
                    onClick={() => setDeviceFingerprinting(!deviceFingerprinting)}
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${deviceFingerprinting ? "bg-sky-600" : "bg-slate-300"
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform absolute top-1 ${deviceFingerprinting ? "right-1" : "left-1"
                        }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (4 cols / 35%) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Box 1: Simulasi Dampak Regulasi */}
            <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-4">
              <h3 className="text-sm font-black text-slate-900">
                Simulasi Dampak Regulasi
              </h3>

              {/* Skenario Batas Saat Ini */}
              <div className="glass-inner rounded-2xl p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Batas saat ini ({minAttendancePercent}%)
                  </span>
                  <span className="text-xs font-black text-rose-600">
                    {simulation.currentCount} Mahasiswa Terancam
                  </span>
                </div>
                <div className="w-full bg-white/40 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-rose-500 h-1.5 rounded-full"
                    style={{
                      width: `${
                        simulation.totalStudents > 0
                          ? (simulation.currentCount / simulation.totalStudents) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <p className="text-[10px] text-slate-600 mt-0.5">
                  {simulation.names || "Tidak ada mahasiswa di bawah ambang."}
                </p>
              </div>

              {/* Skenario Jika Dinaikkan 80% */}
              <div className="glass-panel border-rose-300/40 bg-rose-500/10 rounded-2xl p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Jika dinaikkan {simulation.stricterThreshold}%
                  </span>
                  <span className="text-xs font-black text-rose-600">
                    {simulation.stricterCount} Mahasiswa
                  </span>
                </div>
                <p className="text-[10px] text-slate-700 leading-snug">
                  {simulation.stricterCount > simulation.currentCount
                    ? `Tambahan ${simulation.stricterCount - simulation.currentCount} mahasiswa tidak memenuhi syarat UAS`
                    : "Tidak ada tambahan mahasiswa yang gugur syarat UAS"}
                </p>
              </div>

              {/* Info rekomendasi */}
              <div className="flex items-center gap-2 text-[11px] text-slate-700 font-semibold pt-1">
                <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
                <span>Basis data: {simulation.sessions} sesi, {simulation.totalStudents} mahasiswa</span>
              </div>
            </div>

            {/* Box 2: Audit Trail Terakhir */}
            <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-3.5">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-black text-slate-900">
                  Audit Trail Terakhir
                </h3>
              </div>

              <div className="flex flex-col gap-3">
                {audit.length === 0 && (
                  <p className="text-[11px] text-slate-600">
                    Belum ada perubahan tercatat untuk kelas ini.
                  </p>
                )}
                {audit.slice(0, 3).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-xl bg-sky-500/20 text-sky-800 flex items-center justify-center shrink-0 mt-0.5">
                      {entry.field === "deviceFingerprinting" ? (
                        <Smartphone className="w-3.5 h-3.5" />
                      ) : entry.field === "toleranceMinutes" ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 leading-tight">
                        {AUDIT_FIELD_LABELS[entry.field] ?? entry.field}:{" "}
                        {entry.oldValue ?? "-"} &gt; {entry.newValue ?? "-"}
                      </p>
                      <p className="text-[10px] text-slate-600 mt-0.5 leading-tight">
                        {entry.actorName ?? "Sistem"} •{" "}
                        {new Date(entry.createdAt).toLocaleString("id-ID")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Box 3: Regulasi Akademik */}
            <div className="glass-panel rounded-3xl p-5 shadow-lg flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-black text-slate-900">
                  Regulasi Akademik
                </h3>
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                Pedoman Standar Operasional Prosedur (SOP) Absensi & Ketentuan Kehadiran Mahasiswa No. 044/BAAK/2024
              </p>

              <button
                onClick={() => setShowHelpdeskModal(true)}
                className="glass-pill hover:bg-white/60 w-full py-2 px-3 rounded-xl text-xs font-bold text-slate-800 flex items-center justify-center gap-1.5 transition-all shadow-xs"
              >
                <HelpCircle className="w-3.5 h-3.5 text-slate-700" />
                Hubungi Helpdesk Akademik
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Modal: Reset ke Default BAAK */}
      <AnimatePresence>
        {showResetModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-800"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-700 flex items-center justify-center mx-auto border border-amber-300/30">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div className="text-center">
                <h3 className="font-bold text-slate-900 text-base">Reset Pengaturan ke Default?</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Semua konfigurasi kuota, radius geofence, dan toleransi keterlambatan kelas{" "}
                  {activeClass?.nama ?? "ini"} dikembalikan ke standar baku BAAK (75% ambang, 15 menit
                  toleransi, 100 m radius).
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowResetModal(false)}
                  className="flex-1 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Batal
                </button>
                <button
                  onClick={handleResetToDefault}
                  disabled={isSaving}
                  className="flex-1 py-2 text-xs bg-sky-600 text-white rounded-xl hover:bg-sky-700 font-bold transition-all shadow-md disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Ya, Reset
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Kalibrasi Ulang GPS */}
      <AnimatePresence>
        {showCalibrationModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4"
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
                    <Compass className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Kalibrasi Titik Koordinat GPS</h3>
                    <p className="text-[11px] text-slate-600">
                      {activeClass ? `${activeClass.nama} (${activeClass.kode})` : "Pilih kelas"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowCalibrationModal(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 glass-inner rounded-2xl text-xs flex flex-col gap-2">
                <p className="font-bold text-slate-900">Koordinat Tersimpan:</p>
                <div className="flex items-center justify-between bg-white/60 p-2.5 rounded-xl border border-white/80 font-mono text-[11px] text-slate-800">
                  <span>Latitude: {geofenceLat.toFixed(7)}</span>
                  <span>Longitude: {geofenceLon.toFixed(7)}</span>
                </div>
                <p className="text-[10px] text-slate-600">
                  Tekan tombol di bawah untuk mengambil koordinat dari GPS perangkat ini. Nilai baru
                  berlaku setelah Anda menekan Simpan Perubahan.
                </p>
                {calibrationError && (
                  <p className="text-[10px] font-bold text-rose-700">{calibrationError}</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowCalibrationModal(false)}
                  className="px-4 py-2 text-xs glass-pill rounded-xl text-slate-700 hover:bg-white/60 font-semibold"
                >
                  Batal
                </button>
                <button
                  onClick={handleCalibrate}
                  disabled={isCalibrating}
                  className="px-4 py-2 text-xs bg-sky-500 text-white rounded-xl hover:bg-sky-600 font-bold transition-all shadow-md flex items-center gap-1.5"
                >
                  {isCalibrating && <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {isCalibrating ? "Mengambil Sinyal GPS..." : "Perbarui Koordinat Sekarang"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal: Helpdesk Akademik */}
      <AnimatePresence>
        {showHelpdeskModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-4"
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
                    <PhoneCall className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Helpdesk Akademik & BAAK</h3>
                    <p className="text-[11px] text-slate-600">Layanan Bantuan Khusus Dosen</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowHelpdeskModal(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-700 space-y-2.5">
                <p>
                  Untuk permohonan perubahan kuota khusus di luar kewenangan fakultas atau pembatalan status alpha mahasiswa yang keliru, hubungi:
                </p>
                <div className="p-3 glass-inner rounded-xl space-y-1 text-slate-800 font-medium">
                  <p>✉️ Email: satpamo@gmail.com</p>
                  <p>🏢 Lokasi: Gedung Rektoratr Lt. 2, Bagian Akademik</p>
                  <p>🕘 Jam layanan: Senin–Jumat, 08.00–15.00</p>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-300/40">
                <button
                  onClick={() => setShowHelpdeskModal(false)}
                  className="px-4 py-2 text-xs bg-sky-500 text-white rounded-xl hover:bg-sky-600 font-bold transition-all shadow-md"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
