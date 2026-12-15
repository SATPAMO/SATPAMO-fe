import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Search,
  LogOut,
  RefreshCw,
  AlertTriangle,
  MapPin,
  X,
  Menu,
  Radio,
  Calendar,
  CalendarDays,
  BarChart2,
  Settings,
  HelpCircle,
  Download,
  FileText,
  CheckCircle2,
  Clock3,
  TrendingUp,
  Users,
  Projector,
  RotateCcw,
  Maximize2,
  Shuffle,
  Copy,
  Camera,
  History,
  Eye,
  ShieldCheck,
  Inbox,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  attendanceApi,
  kelasApi,
  pengajuanIzinApi,
  type AttendanceRecord,
  type AttendanceStats,
  type AttendanceFeedItem,
  type ClassAttendanceStudent,
  type KelasItem,
} from "../lib/api";
import { DynamicQrDisplay } from "../components/DynamicQrDisplay";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { findActiveSessionToday, getActiveLocationLabel, getInitials } from "../lib/formatters";

function safeClipboardCopy(text: string): boolean {
  try {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        fallbackClipboardCopy(text);
      });
      return true;
    }
    return fallbackClipboardCopy(text);
  } catch {
    return fallbackClipboardCopy(text);
  }
}

function fallbackClipboardCopy(text: string): boolean {
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const successful = document.execCommand("copy");
    document.body.removeChild(el);
    return successful;
  } catch {
    return false;
  }
}

// Fallback bila kelas belum punya pengaturan: QR lama tetap 10 menit.
const DEFAULT_QR_REFRESH_SECONDS = 600;

function formatQrCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function formatTime(isoStr: string | null): string {
  if (!isoStr) return "--:--";
  return new Date(isoStr).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** Jam WIB dari sebuah timestamp ISO, tanpa detik. */
function formatClock(isoStr: string | null): string {
  if (!isoStr) return "--:--";
  return new Date(isoStr).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Jarak waktu relatif untuk deskripsi kartu, mis. "2 menit yang lalu". */
function formatRelativeTime(isoStr: string | null): string | null {
  if (!isoStr) return null;
  const timestamp = new Date(isoStr).getTime();
  if (!Number.isFinite(timestamp)) return null;
  const diffMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMinutes < 1) return "baru saja";
  if (diffMinutes < 60) return `${diffMinutes} menit yang lalu`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} jam yang lalu`;
  return `${Math.floor(diffHours / 24)} hari yang lalu`;
}

/** Sisa menit menuju jam selesai jadwal hari ini (null bila jam tidak valid). */
function minutesUntil(timeStr?: string | null, referenceDate: Date = new Date()): number | null {
  if (!timeStr) return null;
  const [hours, minutes] = timeStr.trim().replace(".", ":").split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  const end = new Date(referenceDate);
  end.setHours(hours, minutes, 0, 0);
  return Math.round((end.getTime() - referenceDate.getTime()) / 60000);
}

/** PIN 5 digit acak untuk akses darurat saat kamera atau QR tidak bisa dipakai. */
function generateEmergencyPin(): string {
  const buffer = new Uint32Array(1);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(buffer);
    return String(10000 + (buffer[0] % 90000));
  }
  return String(Math.floor(10000 + Math.random() * 90000));
}

function ActivityItem({
  name,
  nim,
  time,
  accuracy,
  photo,
  onPhotoClick,
}: {
  name: string;
  nim: string;
  time: string;
  accuracy: string;
  photo?: string | null;
  onPhotoClick?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 py-2 border-b border-white/20 last:border-0 hover:bg-white/20 px-2 rounded-xl transition-colors">
      {photo ? (
        <img
          src={photo}
          alt={name}
          onClick={onPhotoClick}
          className="w-8 h-8 rounded-full object-cover border border-white/50 shadow-xs cursor-pointer hover:scale-105 transition-transform shrink-0"
          title="Klik untuk melihat foto presensi"
        />
      ) : (
        <div className="w-8 h-8 rounded-full bg-sky-700 text-white text-[10px] font-black flex items-center justify-center shrink-0 shadow-sm">
          {getInitials(name)}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-slate-900 truncate">{name}</p>
        <p className="text-[10px] text-slate-700 truncate font-semibold">{nim}</p>
        <p className="text-[10px] text-sky-950 font-bold">{accuracy}</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {photo && (
          <button
            onClick={onPhotoClick}
            className="p-1 rounded-md bg-white/40 hover:bg-white text-sky-900 hover:text-black transition-colors"
            title="Lihat foto bukti"
          >
            <Camera className="w-3 h-3" />
          </button>
        )}
        <span className="text-[10px] text-slate-700 font-bold">{time}</span>
      </div>
    </div>
  );
}

type TabFilter = "semua" | "hadir" | "izin" | "belum";

interface QuotaWatchItem {
  name: string;
  percent: number;
}

interface QuotaWatch {
  kelasId: string;
  minPercent: number;
  totalStudents: number;
  hasSessions: boolean;
  avgAttendancePercent: number;
  atRisk: QuotaWatchItem[];
}

type QuotaTone = "danger" | "safe" | "neutral";

// Rekap kuota kumulatif tidak perlu ikut setiap tick polling 3-10 detik.
const QUOTA_WATCH_REFRESH_MS = 60_000;

const QUOTA_TONE_STYLES: Record<
  QuotaTone,
  { card: string; iconWrap: string; title: string; body: string }
> = {
  danger: {
    card: "glass-warning",
    iconWrap: "bg-rose-500/20 border-rose-400/40 text-rose-700",
    title: "text-rose-950",
    body: "text-rose-900",
  },
  safe: {
    card: "glass-panel border border-emerald-300/40 bg-emerald-500/10",
    iconWrap: "bg-emerald-500/20 border-emerald-400/40 text-emerald-700",
    title: "text-emerald-950",
    body: "text-emerald-900",
  },
  neutral: {
    card: "glass-panel border border-white/70",
    iconWrap: "bg-slate-500/10 border-slate-300/50 text-slate-600",
    title: "text-slate-800",
    body: "text-slate-600",
  },
};

export function AttendanceDashboard() {
  const [searchTerm, setSearchTerm] = useState("");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [stats, setStats] = useState<AttendanceStats | null>(null);
  const [quotaWatch, setQuotaWatch] = useState<QuotaWatch | null>(null);
  const [quotaError, setQuotaError] = useState(false);
  const [pendingIzinCount, setPendingIzinCount] = useState<number | null>(null);
  const [pendingIzinError, setPendingIzinError] = useState(false);
  const [classes, setClasses] = useState<KelasItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [activeTab, setActiveTab] = useState<TabFilter>("semua");
  const [qrTimer, setQrTimer] = useState(DEFAULT_QR_REFRESH_SECONDS);
  const [qrRefreshSeconds, setQrRefreshSeconds] = useState<number>(DEFAULT_QR_REFRESH_SECONDS);
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);
  const [selectedPhotoRecord, setSelectedPhotoRecord] = useState<AttendanceRecord | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [historyRecords, setHistoryRecords] = useState<AttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>("");
  const [showProjectorModal, setShowProjectorModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Status edit modal state
  const [editStatus, setEditStatus] = useState<AttendanceRecord["status"]>("PRESENT");
  const [editNotes, setEditNotes] = useState<string>("");
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  // --- Geofence State ---
  const [isGeofenceActive, setIsGeofenceActive] = useState<boolean>(true);
  // Sesi presensi (buka/tutup) terpisah dari radar geofence.
  const [isSessionOpen, setIsSessionOpen] = useState<boolean>(true);
  const [sessionWindowLabel, setSessionWindowLabel] = useState<string | null>(null);
  const [geofenceRadius, setGeofenceRadius] = useState<number>(100);
  const [geofenceLat, setGeofenceLat] = useState<number>(-7.9683715);
  const [geofenceLon, setGeofenceLon] = useState<number>(112.5925326);
  const [isGettingGps, setIsGettingGps] = useState<boolean>(false);
  const [isEditingCoords, setIsEditingCoords] = useState<boolean>(false);
  const [customLatInput, setCustomLatInput] = useState<string>("-7.9683715");
  const [customLonInput, setCustomLonInput] = useState<string>("112.5925326");

  // --- Mobile Drawer State ---
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // --- PIN Generator State ---
  const [currentPin, setCurrentPin] = useState<string>(generateEmergencyPin);
  const [qrNonce, setQrNonce] = useState<string>(() => Math.random().toString(36).substring(2, 7).toUpperCase());
  const [qrTimestamp, setQrTimestamp] = useState<number>(() => Date.now());

  // --- Deteksi Jadwal & Sesi Aktif Hari Ini ---
  const todayDayName = useMemo(() => {
    const HARI_MAP = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"] as const;
    return HARI_MAP[new Date().getDay()];
  }, []);

  const activeSessionInfo = useMemo(() => findActiveSessionToday(classes), [classes]);

  const activeClass = activeSessionInfo?.kelas || null;
  const activeJadwal = activeSessionInfo?.jadwal || null;
  const activeClassName = activeClass?.nama || "";
  const activeClassCode = activeClass?.kode || "";
  const activeRoom = activeJadwal?.ruangan || activeClass?.jadwals?.[0]?.ruangan || "Ruang";

  // --- QR Generator Helper & State ---
  const qrPayload = useMemo(() => {
    return JSON.stringify({
      app: "SATPAMO",
      kelasId: activeClass?.id || undefined,
      kelas: activeClass ? `${activeClass.nama} ${activeClass.kode}`.trim() : "Tidak Ada Sesi Terjadwal",
      ruang: activeRoom,
      pin: currentPin,
      geofence: isGeofenceActive ? "ON" : "OFF",
      lat: geofenceLat,
      lon: geofenceLon,
      radius: isGeofenceActive ? geofenceRadius : 0,
      timestamp: qrTimestamp,
      nonce: qrNonce,
    });
  }, [activeClass, activeRoom, currentPin, isGeofenceActive, geofenceRadius, geofenceLat, geofenceLon, qrTimestamp, qrNonce]);

  const syncQrSessionToBackend = useCallback(
    (pinVal: string, nonceVal: string, tsVal: number) => {
      attendanceApi
        .updateGeofenceSession({
          isActive: isGeofenceActive,
          radius: geofenceRadius,
          latitude: geofenceLat,
          longitude: geofenceLon,
          ruangan: activeRoom,
          kelasId: activeClass?.id,
          kelasNama: activeClass?.nama,
          pin: pinVal,
          qrNonce: nonceVal,
          qrTimestamp: tsVal,
        })
        .catch(() => {});
    },
    [isGeofenceActive, geofenceRadius, geofenceLat, geofenceLon, activeRoom, activeClass?.id, activeClass?.nama]
  );

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleGenerateNewPin = () => {
    const nextPin = generateEmergencyPin();
    const nextNonce = Math.random().toString(36).substring(2, 7).toUpperCase();
    const nextTs = Date.now();
    setCurrentPin(nextPin);
    pinRef.current = nextPin;
    setQrNonce(nextNonce);
    setQrTimestamp(nextTs);
    syncQrSessionToBackend(nextPin, nextNonce, nextTs);
    triggerToast(`Kode PIN Darurat baru (${nextPin}) berhasil dibuat!`);
  };

  const handleRegenerateQr = () => {
    const nextNonce = Math.random().toString(36).substring(2, 7).toUpperCase();
    const nextTs = Date.now();
    setQrTimer(qrRefreshSeconds);
    setQrNonce(nextNonce);
    setQrTimestamp(nextTs);
    syncQrSessionToBackend(currentPin, nextNonce, nextTs);
    triggerToast("Token QR sesi berhasil di-generate ulang!");
  };

  // Muat status geofence dan PIN kelas terpilih. PIN sesi yang sedang terbuka
  // dipakai ulang agar tidak berubah di tengah presensi; selain itu dibuat acak.
  useEffect(() => {
    let cancelled = false;
    let resolvedPin = "";

    attendanceApi
      .getActiveGeofence(activeClass?.id)
      .then((res) => {
        if (cancelled) return;
        const data = res.data;
        if (data) {
          setIsGeofenceActive(data.isActive ?? true);
          setIsSessionOpen(data.sessionOpen ?? true);
          setSessionWindowLabel(
            data.closedAutomatically && data.sessionOpen === false
              ? `Sesi ditutup otomatis${data.closedAt ? ` (${formatClock(data.closedAt)})` : ""}.`
              : null
          );
          if (data.radius) setGeofenceRadius(data.radius);
          if (data.latitude) {
            setGeofenceLat(data.latitude);
            setCustomLatInput(data.latitude.toString());
          }
          if (data.longitude) {
            setGeofenceLon(data.longitude);
            setCustomLonInput(data.longitude.toString());
          }
          if (data.qrIntervalSeconds && data.qrIntervalSeconds > 0) {
            setQrRefreshSeconds(data.qrIntervalSeconds);
            setQrTimer(data.qrIntervalSeconds);
          }
        }

        const savedPin = data?.pin?.trim() ?? "";
        resolvedPin = data?.sessionOpen === true && savedPin ? savedPin : generateEmergencyPin();
        setCurrentPin(resolvedPin);
      })
      .catch(() => {
        if (cancelled) return;
        resolvedPin = generateEmergencyPin();
        setCurrentPin(resolvedPin);
      })
      .finally(() => {
        if (cancelled || !resolvedPin) return;
        attendanceApi
          .updateGeofenceSession({
            kelasId: activeClass?.id,
            pin: resolvedPin,
            qrNonce,
            qrTimestamp,
          })
          .catch(() => {});
      });

    return () => {
      cancelled = true;
    };
  }, [activeClass?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSetCurrentLocation = () => {
    if (!navigator.geolocation) {
      triggerToast("Browser Anda tidak mendukung deteksi lokasi GPS.");
      return;
    }
    setIsGettingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lon = parseFloat(pos.coords.longitude.toFixed(6));
        setGeofenceLat(lat);
        setGeofenceLon(lon);
        setCustomLatInput(lat.toString());
        setCustomLonInput(lon.toString());
        setIsGettingGps(false);
        try {
          await attendanceApi.updateGeofenceSession({
            isActive: isGeofenceActive,
            radius: geofenceRadius,
            ruangan: activeRoom,
            kelasId: activeClass?.id,
            latitude: lat,
            longitude: lon,
          });
          triggerToast(`Koordinat geofence diperbarui (${lat}, ${lon})!`);
        } catch {
          triggerToast("Gagal menyimpan koordinat lokasi ke backend.");
        }
      },
      (err) => {
        setIsGettingGps(false);
        triggerToast("Gagal mengambil GPS: " + err.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveCustomCoords = async () => {
    const lat = parseFloat(customLatInput);
    const lon = parseFloat(customLonInput);
    if (isNaN(lat) || isNaN(lon)) {
      triggerToast("Koordinat tidak valid. Masukkan angka latitude dan longitude.");
      return;
    }
    setGeofenceLat(lat);
    setGeofenceLon(lon);
    setIsEditingCoords(false);
    try {
      await attendanceApi.updateGeofenceSession({
        isActive: isGeofenceActive,
        radius: geofenceRadius,
        ruangan: activeRoom,
        kelasId: activeClass?.id,
        latitude: lat,
        longitude: lon,
      });
      triggerToast(`Titik koordinat geofence berhasil dikalibrasi ke (${lat}, ${lon})!`);
    } catch {
      triggerToast("Gagal menyimpan koordinat lokasi ke backend.");
    }
  };

  const handleToggleGeofence = async () => {
    const nextState = !isGeofenceActive;
    if (nextState) {
      // Dosen menyalakan geofencing -> Otomatis ambil lokasi GPS di mana dosen tersebut berada saat ini!
      setIsGeofenceActive(true);
      triggerToast("Mendeteksi lokasi GPS Dosen saat ini...");
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const lat = parseFloat(pos.coords.latitude.toFixed(6));
            const lon = parseFloat(pos.coords.longitude.toFixed(6));
            setGeofenceLat(lat);
            setGeofenceLon(lon);
            try {
              await attendanceApi.updateGeofenceSession({
                isActive: true,
                radius: geofenceRadius,
                ruangan: activeRoom,
                kelasId: activeClass?.id,
                latitude: lat,
                longitude: lon,
              });
              triggerToast(`Area Geofence DIAKTIFKAN pada posisi Dosen (${lat}, ${lon}) radius ${geofenceRadius}m.`);
            } catch {
              triggerToast("Gagal menyimpan sesi geofence ke server.");
            }
          },
          async (err) => {
            triggerToast(`Peringatan GPS: ${err.message}. Menggunakan titik tersimpan.`);
            try {
              await attendanceApi.updateGeofenceSession({
                isActive: true,
                radius: geofenceRadius,
                ruangan: activeRoom,
                kelasId: activeClass?.id,
                latitude: geofenceLat,
                longitude: geofenceLon,
              });
            } catch (syncErr) {
              console.warn("Gagal menyinkronkan geofence setelah GPS gagal:", syncErr);
            }
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      } else {
        await attendanceApi.updateGeofenceSession({
          isActive: true,
          radius: geofenceRadius,
          ruangan: activeRoom,
          kelasId: activeClass?.id,
          latitude: geofenceLat,
          longitude: geofenceLon,
        });
        triggerToast(`Area Geofence DIAKTIFKAN (${geofenceRadius}m).`);
      }
    } else {
      // Dosen mematikan geofence -> Bebas Lokasi
      setIsGeofenceActive(false);
      try {
        await attendanceApi.updateGeofenceSession({
          isActive: false,
          radius: geofenceRadius,
          ruangan: activeRoom,
          kelasId: activeClass?.id,
          latitude: geofenceLat,
          longitude: geofenceLon,
        });
        triggerToast("Area Geofence DINONAKTIFKAN (Bebas Lokasi). Mahasiswa dapat presensi tanpa batasan jarak.");
      } catch {
        triggerToast("Area Geofence DINONAKTIFKAN (Bebas Lokasi)");
      }
    }
  };

  const handleRadiusChange = async (rad: number) => {
    setGeofenceRadius(rad);
    try {
      await attendanceApi.updateGeofenceSession({
        isActive: isGeofenceActive,
        radius: rad,
        ruangan: activeRoom,
        kelasId: activeClass?.id,
        latitude: geofenceLat,
        longitude: geofenceLon,
      });
      triggerToast(`Radius toleransi geofence diatur ke ${rad} meter`);
    } catch {
      triggerToast(`Radius toleransi geofence diatur ke ${rad} meter`);
    }
  };

  // Buka/tutup sesi presensi. Buka ditolak server bila jadwal hari ini sudah lewat.
  const handleToggleSession = async () => {
    if (!activeClass?.id) {
      triggerToast("Tidak ada sesi perkuliahan terjadwal hari ini.");
      return;
    }

    const nextOpen = !isSessionOpen;
    const nextPin = nextOpen ? generateEmergencyPin() : null;
    const nextNonce = nextOpen ? Math.random().toString(36).substring(2, 7).toUpperCase() : null;
    const nextTs = nextOpen ? Date.now() : null;
    try {
      const res = await attendanceApi.updateGeofenceSession({
        kelasId: activeClass.id,
        kelasNama: activeClass.nama,
        sessionOpen: nextOpen,
        ...(nextPin && nextNonce && nextTs
          ? { pin: nextPin, qrNonce: nextNonce, qrTimestamp: nextTs }
          : {}),
      });

      if (res.success) {
        setIsSessionOpen(nextOpen);
        setSessionWindowLabel(null);
        if (nextPin && nextNonce && nextTs) {
          setCurrentPin(nextPin);
          pinRef.current = nextPin;
          setQrNonce(nextNonce);
          setQrTimestamp(nextTs);
          setQrTimer(qrRefreshSeconds);
        }
        triggerToast(
          nextOpen
            ? "Sesi presensi dibuka. Mahasiswa dapat check-in sesuai jam jadwal."
            : "Sesi presensi ditutup. Mahasiswa tidak dapat check-in lagi."
        );
        return;
      }

      // Server menolak (mis. jadwal sudah berakhir) -> selaraskan state lokal.
      setIsSessionOpen(false);
      triggerToast(res.message || "Sesi presensi tidak dapat dibuka.");
    } catch (err) {
      console.error("Gagal mengubah status sesi:", err);
      triggerToast("Gagal mengubah status sesi presensi.");
    }
  };

  // Jaga status sesi tetap akurat saat dosen membuka/menutup dari tab lain
  // dan saat server menutup sesi otomatis setelah jam selesai.
  const activeClassId = activeClass?.id;
  const refreshSessionState = useCallback(async () => {
    if (!activeClassId) return;
    try {
      const res = await attendanceApi.getActiveGeofence(activeClassId);
      if (!res.data) return;
      setIsSessionOpen(res.data.sessionOpen ?? true);
      setSessionWindowLabel(
        res.data.closedAutomatically && res.data.sessionOpen === false
          ? `Sesi ditutup otomatis${res.data.closedAt ? ` (${formatClock(res.data.closedAt)})` : ""}.`
          : null
      );
    } catch {
      // Diamkan: polling berikutnya akan mencoba lagi.
    }
  }, [activeClassId]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshSessionState();
    }, 30000);
    return () => clearInterval(timer);
  }, [refreshSessionState]);

  const handleOpenHistoryModal = async () => {
    setShowHistoryModal(true);
    setHistoryLoading(true);
    try {
      const res = await attendanceApi.getAll({ all: true, limit: 100 });
      if (res.success && res.data) {
        setHistoryRecords(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat riwayat presensi:", err);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Auto-refresh countdown for QR (durasi mengikuti pengaturan kuota kelas)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncRef = useRef(syncQrSessionToBackend);
  const pinRef = useRef(currentPin);
  const qrRefreshRef = useRef(qrRefreshSeconds);

  // Ref disegarkan lewat effect, bukan saat render, agar tidak mengubah ref di tengah render.
  useEffect(() => {
    syncRef.current = syncQrSessionToBackend;
  }, [syncQrSessionToBackend]);

  useEffect(() => {
    pinRef.current = currentPin;
  }, [currentPin]);

  useEffect(() => {
    qrRefreshRef.current = qrRefreshSeconds;
  }, [qrRefreshSeconds]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setQrTimer((t) => {
        if (t <= 1) {
          const nextNonce = Math.random().toString(36).substring(2, 7).toUpperCase();
          const nextTs = Date.now();
          setQrNonce(nextNonce);
          setQrTimestamp(nextTs);
          syncRef.current(pinRef.current, nextNonce, nextTs);
          return qrRefreshRef.current;
        }
        return t - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // --- Real-Time Polling Interval State ---
  const [pollInterval, setPollInterval] = useState<number>(10); // default 10 seconds
  const [lastSynced, setLastSynced] = useState<Date>(new Date());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [feed, setFeed] = useState<AttendanceFeedItem[]>([]);
  const [feedPhotos, setFeedPhotos] = useState<Record<string, string>>({});
  const prevCountRef = useRef<number>(0);
  const classesRef = useRef<KelasItem[]>([]);
  const inFlightRef = useRef<boolean>(false);
  const quotaFetchRef = useRef<{ kelasId: string; at: number } | null>(null);

  // Foto feed diambil sekali per record, bukan di setiap polling.
  const loadFeedPhotos = useCallback(async (kelasId: string, items: AttendanceFeedItem[]) => {
    const pending = items.filter((item) => item.hasPhoto && item.id);
    if (pending.length === 0) return;
    const results = await Promise.allSettled(
      pending.map((item) => kelasApi.getAttendancePhoto(kelasId, item.id))
    );
    setFeedPhotos((prev) => {
      const next = { ...prev };
      results.forEach((res, index) => {
        const photo = res.status === "fulfilled" ? res.value?.data?.photo : null;
        if (photo) next[pending[index].id] = photo;
      });
      return next;
    });
  }, []);

  const fetchAttendanceFeed = useCallback(
    async (kelasId: string, pertemuanKe?: number) => {
      try {
        const feedRes = await kelasApi.getAttendanceFeed(kelasId, { pertemuanKe, limit: 10 });
        if (feedRes.success && feedRes.data?.feed) {
          setFeed(feedRes.data.feed);
          void loadFeedPhotos(kelasId, feedRes.data.feed);
        }
      } catch {
        // Feed bersifat pelengkap: kegagalan tidak boleh mengganggu statistik utama.
      }
    },
    [loadFeedPhotos]
  );

  const fetchQuotaWatch = useCallback(async (kelasId: string) => {
    try {
      const res = await kelasApi.getStatistik(kelasId);
      const data = res.data;
      if (!data) return;
      const atRisk = data.students
        .filter((s) => s.atRisk && s.total > 0)
        .sort((a, b) => a.percent - b.percent)
        .map((s) => ({ name: s.name, percent: s.percent }));
      setQuotaWatch({
        kelasId,
        minPercent: data.pengaturan.minAttendancePercent,
        totalStudents: data.summary.totalStudents,
        hasSessions: data.summary.totalSessions > 0,
        avgAttendancePercent: data.summary.avgAttendancePercent,
        atRisk,
      });
      setQuotaError(false);
    } catch {
      setQuotaError(true);
    }
  }, []);

  const fetchPendingIzinCount = useCallback(async (kelasId: string) => {
    try {
      const res = await pengajuanIzinApi.list({ status: "PENDING", kelasId });
      setPendingIzinCount(res.counts?.PENDING ?? 0);
      setPendingIzinError(false);
    } catch {
      setPendingIzinCount(null);
      setPendingIzinError(true);
    }
  }, []);

  const fetchAttendanceData = useCallback(async (isSilent = false) => {
    // Polling tidak boleh menumpuk: request sebelumnya yang masih jalan sudah
    // cukup, jadi tick berikutnya dilewati agar UI tidak tersendat.
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!isSilent) setLoadingData(true);
    setIsSyncing(true);
    try {
      // 1. Fetch daftar kelas dosen (hanya jika belum dimuat atau bukan silent background poll)
      let currentClass: KelasItem | null = null;
      let availableClasses = classesRef.current;
      if (availableClasses.length === 0 || !isSilent) {
        const classesRes = await kelasApi.getAll();
        if (classesRes.success && classesRes.data && classesRes.data.length > 0) {
          availableClasses = classesRes.data;
          classesRef.current = classesRes.data;
          setClasses(classesRes.data);
        }
      }

      // Deteksi otomatis kelas yang memiliki jadwal aktif hari ini
      const activeInfo = findActiveSessionToday(availableClasses);
      currentClass = activeInfo?.kelas ?? null;

      // 2. Fetch presensi kelas terkait atau fallback global presensi
      if (currentClass?.id) {
        // Pertemuan aktif (dibuka dosen) dipakai agar statistik per sesi, bukan gabungan semua sesi hari itu.
        let activePertemuan: number | undefined;
        try {
          const sessionRes = await attendanceApi.getActiveGeofence(currentClass.id);
          const session = sessionRes?.data;
          const sessionDay = session?.updatedAt ? String(session.updatedAt).slice(0, 10) : null;
          const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
          if (session?.pertemuanKe && sessionDay === todayStr) {
            activePertemuan = Number(session.pertemuanKe);
          }
        } catch {
          // Abaikan: sesi belum pernah dibuka, backend akan memakai sesi terbaru hari ini.
        }

        const classAttRes = await kelasApi.getClassAttendance(currentClass.id, {
          pertemuanKe: activePertemuan,
        });
        if (classAttRes.success && classAttRes.data) {
          const resData = classAttRes.data;
          const students = resData.students || [];
          const studentRecords: AttendanceRecord[] = students.map((st: ClassAttendanceStudent) => ({
            id: String(st.id || st.mahasiswaId),
            mahasiswaId: String(st.mahasiswaId || st.id),
            nim: st.nim,
            name: st.name,
            jurusan: st.jurusan || "Teknik Informatika",
            semester: st.semester || 1,
            date: resData.date || new Date().toISOString(),
            checkIn: st.checkIn || null,
            checkOut: st.checkOut || null,
            status: (st.status === "NOT_RECORDED" ? "ABSENT" : st.status) as AttendanceRecord["status"],
            notes: st.notes || null,
            // Foto tidak ikut payload polling; diambil dari feed hanya saat dibutuhkan.
            photo: null,
            latitude: st.latitude ?? null,
            longitude: st.longitude ?? null,
            distance: st.distance ?? 14,
            isLocationValid: st.isLocationValid ?? true,
            aiVerification: st.aiVerification || null,
          }));

          const presentCount = studentRecords.filter((s) => s.status === "PRESENT" || s.status === "LATE").length;
          if (prevCountRef.current > 0 && presentCount > prevCountRef.current) {
            const diff = presentCount - prevCountRef.current;
            triggerToast(`${diff} mahasiswa baru berhasil presensi!`);
          }
          prevCountRef.current = presentCount;

          setRecords(studentRecords);
          if (resData.stats) {
            setStats({
              date: resData.date,
              total: resData.stats.total,
              present: resData.stats.present,
              late: resData.stats.late,
              absent: resData.stats.absent,
              izin: resData.stats.izin + (resData.stats.sakit || 0),
              notRecorded: resData.stats.notRecorded,
            });
          }
        }

        void fetchAttendanceFeed(currentClass.id, activePertemuan);

        const lastQuota = quotaFetchRef.current;
        const quotaStale =
          !lastQuota ||
          lastQuota.kelasId !== currentClass.id ||
          Date.now() - lastQuota.at >= QUOTA_WATCH_REFRESH_MS;
        if (!isSilent || quotaStale) {
          quotaFetchRef.current = { kelasId: currentClass.id, at: Date.now() };
          void fetchQuotaWatch(currentClass.id);
          void fetchPendingIzinCount(currentClass.id);
        }
      } else {
        // Tidak ada sesi hari ini: kartu statistik harus kosong, bukan rekap
        // seluruh mahasiswa di database (yang bukan bagian dari kelas ini).
        const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
        setRecords([]);
        setFeed([]);
        setQuotaWatch(null);
        setPendingIzinCount(null);
        setPendingIzinError(false);
        setStats({
          date: todayStr,
          total: 0,
          present: 0,
          late: 0,
          absent: 0,
          izin: 0,
          notRecorded: 0,
        });
      }
      setLastSynced(new Date());
    } catch (err) {
      console.error("Interval polling error:", err);
    } finally {
      inFlightRef.current = false;
      setLoadingData(false);
      setIsSyncing(false);
    }
  }, [fetchAttendanceFeed, fetchQuotaWatch, fetchPendingIzinCount]);

  // Initial load
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchAttendanceData(false);
  }, [fetchAttendanceData]);

  // Real-time interval effect (visibility-aware: hemat baterai & bandwidth saat tab tidak aktif)
  useEffect(() => {
    if (pollInterval <= 0) return;

    const pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchAttendanceData(true);
      }
    }, pollInterval * 1000);

    const onFocus = () => fetchAttendanceData(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchAttendanceData(true);
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(pollTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pollInterval, fetchAttendanceData]);

  const { logout, dosen } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const handleOpenStatusModal = (row: AttendanceRecord) => {
    setSelectedRecord(row);
    setEditStatus(row.status === "ABSENT" ? "ABSENT" : row.status);
    setEditNotes(row.notes || "");
  };

  const handleConfirmStatusChange = async () => {
    if (!selectedRecord) return;
    setIsUpdatingStatus(true);
    try {
      if (activeClass?.id) {
        await kelasApi.recordClassAttendance(activeClass.id, {
          mahasiswaId: selectedRecord.mahasiswaId,
          status: editStatus,
          notes: editNotes,
        });
      } else if (selectedRecord.id) {
        await attendanceApi.update(selectedRecord.id, {
          status: editStatus,
          notes: editNotes,
        });
      }
      triggerToast(`Status presensi ${selectedRecord.name} berhasil diperbarui!`);
      setSelectedRecord(null);
      fetchAttendanceData(true);
    } catch (err) {
      console.error("Gagal update status presensi:", err);
      triggerToast("Gagal memperbarui status presensi.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDownloadBeritaAcara = () => {
    const dateStr = new Date().toISOString().split("T")[0];
    const className = activeClassName;
    const roomName = activeRoom;
    const dosenName = dosen?.username || "Dr. Yurii Kharlistov, M.T.";

    const csvLines = [
      `"BERITA ACARA PRESENSI PERKULIAHAN"`,
      `"Mata Kuliah","${className}"`,
      `"Kelas","${activeClassCode}"`,
      `"Ruangan","${roomName}"`,
      `"Dosen Pengampu","${dosenName}"`,
      `"Tanggal","${dateStr}"`,
      `"Total Mahasiswa","${totalEnrolled}"`,
      `"Sudah Hadir","${hadirCount}"`,
      `"Izin / Sakit","${izinCount}"`,
      `"Belum Hadir","${belumCount}"`,
      `"Persentase Kehadiran","${hadirPct}%"`,
      `""`,
      `"No","NIM","Nama Mahasiswa","Jurusan","Status","Waktu Presensi","Akurasi GPS / Lokasi"`
    ];

    filteredRecords.forEach((r, idx) => {
      const time = r.checkIn ? formatTime(r.checkIn) : "--:--";
      const loc = r.distance ? `Radius ${r.distance}m` : "Radius 14m (Valid)";
      csvLines.push(`"${idx + 1}","${r.nim}","${r.name}","${r.jurusan || 'Teknik Informatika'}","${r.status}","${time}","${loc}"`);
    });

    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Berita_Acara_Presensi_${className.replace(/\s+/g, '_')}_${dateStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerToast(`Berita Acara Presensi (${className}) berhasil diunduh!`);
  };

  const totalEnrolled = stats?.total ?? 0;
  // Mahasiswa LATE tetap sudah hadir, hanya tercatat terlambat.
  const hadirCount = stats ? stats.present + stats.late : 0;
  const izinCount = stats?.izin ?? 0;
  // Belum presensi = belum punya record sama sekali atau sudah ditandai ABSENT.
  const belumCount = stats ? stats.notRecorded + stats.absent : 0;
  const hadirPct = totalEnrolled > 0 ? Math.round((hadirCount / totalEnrolled) * 100) : 0;

  const activeQuota = activeClass && quotaWatch?.kelasId === activeClass.id ? quotaWatch : null;

  // Kumulatif semester mengikuti rekap statistik kelas; tanpa sesi aktif nilainya 0%.
  const kumulatifSmt = activeQuota?.avgAttendancePercent ?? 0;
  const kumulatifHasSessions = Boolean(activeQuota?.hasSessions);
  const kumulatifMinPercent = activeQuota?.minPercent ?? 0;
  const kumulatifAman = kumulatifHasSessions && kumulatifSmt >= kumulatifMinPercent;
  const kumulatifLabel = !activeClass
    ? "Tidak ada sesi"
    : !activeQuota
      ? "Memuat..."
      : !kumulatifHasSessions
        ? "Belum ada data"
        : kumulatifAman
          ? "Aman"
          : "Berisiko";
  const kumulatifDescription = !activeClass
    ? "Tidak ada sesi aktif hari ini"
    : !activeQuota
      ? "Memuat rekap kumulatif semester..."
      : !kumulatifHasSessions
        ? `Belum ada sesi tercatat · target min. ${kumulatifMinPercent}%`
        : `Target min. ${kumulatifMinPercent}% BAAK ${kumulatifAman ? "terpenuhi" : "belum terpenuhi"}`;

  const totalDescription = activeClass
    ? activeClass.semester
      ? `Kelas ${activeClassCode || activeClass.kode} · Semester ${activeClass.semester}`
      : `Kelas ${activeClassCode || activeClass.kode}`
    : "Tidak ada sesi aktif hari ini";

  const lastCheckIn = records.reduce<string | null>((latest, record) => {
    if (!record.checkIn) return latest;
    if (!latest) return record.checkIn;
    return new Date(record.checkIn).getTime() > new Date(latest).getTime() ? record.checkIn : latest;
  }, null);
  const lastCheckInLabel = formatRelativeTime(lastCheckIn);
  const hadirDescription = !activeClass
    ? "Tidak ada sesi aktif hari ini"
    : lastCheckInLabel
      ? `Terakhir masuk: ${lastCheckInLabel}`
      : "Belum ada presensi masuk";

  const izinDescription = !activeClass
    ? "Tidak ada sesi aktif hari ini"
    : pendingIzinError
      ? "Pengajuan izin gagal dimuat"
      : pendingIzinCount === null
        ? "Memuat pengajuan izin..."
        : pendingIzinCount > 0
          ? `${pendingIzinCount} pengajuan menunggu verifikasi`
          : "Tidak ada pengajuan menunggu verifikasi";

  const sessionMinutesLeft = activeJadwal ? minutesUntil(activeJadwal.jamSelesai) : null;
  const belumDescription = !activeClass
    ? "Tidak ada sesi aktif hari ini"
    : !isSessionOpen
      ? sessionWindowLabel ?? "Sesi presensi belum dibuka"
      : sessionMinutesLeft !== null && sessionMinutesLeft > 0
        ? `Batas sesi tersisa ${sessionMinutesLeft} menit`
        : "Waktu sesi presensi sudah berakhir";

  const quotaCard = useMemo<{ tone: QuotaTone; title: string; body: string }>(() => {
    if (!activeClass) {
      return {
        tone: "neutral",
        title: "Peringatan Kuota Kehadiran",
        body: "Tidak ada kelas aktif hari ini. Peringatan kuota muncul saat sesi kelas berjalan.",
      };
    }
    if (!activeQuota) {
      return {
        tone: "neutral",
        title: "Peringatan Kuota Kehadiran",
        body: quotaError
          ? "Data kuota kehadiran belum bisa dimuat. Coba segarkan data."
          : "Memuat data kuota kehadiran...",
      };
    }
    if (!activeQuota.hasSessions) {
      return {
        tone: "neutral",
        title: "Peringatan Kuota Kehadiran",
        body: "Belum ada sesi presensi yang tercatat, ambang kehadiran belum bisa dihitung.",
      };
    }
    if (activeQuota.atRisk.length === 0) {
      return {
        tone: "safe",
        title: "Kuota Kehadiran Aman",
        body: `Semua ${activeQuota.totalStudents} mahasiswa memenuhi ambang kehadiran ${activeQuota.minPercent}%.`,
      };
    }
    const preview = activeQuota.atRisk
      .slice(0, 2)
      .map((s) => `${s.name} (${s.percent}%)`)
      .join(", ");
    const rest = activeQuota.atRisk.length - 2;
    return {
      tone: "danger",
      title: "Peringatan Kuota Kehadiran",
      body: `${activeQuota.atRisk.length} mahasiswa di bawah ambang kehadiran ${activeQuota.minPercent}%: ${preview}${rest > 0 ? `, +${rest} lainnya` : ""}.`,
    };
  }, [activeClass, activeQuota, quotaError]);

  const sorted = useMemo(
    () =>
      [...records].sort((a, b) => {
        const tA = a.checkIn ? new Date(a.checkIn).getTime() : 0;
        const tB = b.checkIn ? new Date(b.checkIn).getTime() : 0;
        return tB - tA;
      }),
    [records]
  );

  const tabFiltered = useMemo(() => {
    if (activeTab === "hadir") return sorted.filter((r) => r.status === "PRESENT" || r.status === "LATE");
    if (activeTab === "izin") return sorted.filter((r) => r.status === "IZIN");
    if (activeTab === "belum") return sorted.filter((r) => r.status === "ABSENT");
    return sorted;
  }, [sorted, activeTab]);

  const filtered = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return {
      list: keyword
        ? tabFiltered.filter(
            (r) => r.name.toLowerCase().includes(keyword) || r.nim.toLowerCase().includes(keyword)
          )
        : tabFiltered,
    };
  }, [tabFiltered, searchTerm]);
  const filteredRecords = filtered.list;

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: true, path: "/" },
    { icon: <Calendar className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: false, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: false, path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", active: false, path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", active: false, path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: false, path: "/pengaturan-kuota" },
  ];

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

      {/* Desktop Sidebar (lg screens and up) - ORIGINAL TRANSLUCENT CYAN */}
      <aside
        className="hidden lg:flex w-60 shrink-0 flex-col py-6 px-4 gap-4 sidebar-glass z-10"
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
              {dosen?.username ?? "Dr. Yurii Kharlistov, M.T."}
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

        {/* MODE RADAR GPS box from reference screenshot */}
        <div className="bg-white/45 backdrop-blur-md border border-white/65 rounded-2xl p-3 flex flex-col gap-2 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-800">
              MODE RADAR GPS
            </span>
            <span className="bg-sky-500/20 border border-sky-400/35 text-sky-900 text-[9px] font-black px-1.5 py-0.5 rounded-full">
              {activeClass && isGeofenceActive ? `AKTIF ${geofenceRadius} METER` : "NONAKTIF"}
            </span>
          </div>
          <p className="text-[11px] text-slate-700 font-medium leading-snug">
            {activeClass
              ? `Presensi hanya sah dalam perimeter ${activeRoom} Kampus Pusat.`
              : `Tidak ada sesi perkuliahan terjadwal hari ini (${todayDayName}).`}
          </p>
          <button
            onClick={handleRegenerateQr}
            className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-bold text-xs py-2 px-3 rounded-xl transition-all shadow-xs flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Generate QR Dinamis
          </button>
        </div>

        {/* Sidebar Footer */}
        <div className="flex flex-col gap-1 border-t border-white/25 pt-3">
          <button
            onClick={() => triggerToast("Pusat Bantuan SATPAMO: satpamo-support@ac.id")}
            className="flex items-center gap-2 text-slate-800 hover:text-black text-xs px-2 py-2 rounded-lg hover:bg-white/20 transition-all font-semibold"
          >
            <HelpCircle className="w-4 h-4" />
            Bantuan SATPAMO
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 text-red-600 hover:text-red-700 text-xs px-2 py-2 rounded-lg hover:bg-red-500/15 transition-all font-bold"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer (screens < lg) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            {/* Drawer Content */}
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="relative w-72 max-w-[85vw] h-full flex flex-col py-6 px-4 gap-4 z-10 sidebar-glass"
              style={{
                background: "linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(224,242,254,0.85) 100%)",
                boxShadow: "4px 0 24px rgba(56,189,248,0.15)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl glass-panel p-1 border border-white/80 shadow-xs flex items-center justify-center shrink-0">
                    <img src="/logo-transparent.png" alt="SATPAMO Logo" className="w-full h-full object-contain" />
                  </div>
                  <div>
                    <h1 className="text-xl font-black text-sky-600 tracking-tight leading-none">SATPAMO</h1>
                    <p className="text-slate-500 text-[10px] font-black tracking-widest mt-0.5 uppercase">ADMIN</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 text-slate-800 hover:text-black rounded-xl hover:bg-white/40"
                  aria-label="Tutup Menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Profile Card */}
              <div className="flex items-center gap-3 bg-white/50 border border-white/60 rounded-2xl px-3 py-2.5">
                <AccountAvatar />
                <div className="min-w-0">
                  <p className="text-slate-900 text-xs font-black leading-tight truncate">
                    {dosen?.username ?? "Dr. Yurii Kharlistov, M.T."}
                  </p>
                </div>
              </div>

              {/* Navigation */}
              <nav className="flex flex-col gap-1.5 flex-1 mt-2 overflow-y-auto">
                {navItems.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate(item.path);
                    }}
                    className={`flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-semibold transition-all text-left ${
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
              <div className="flex flex-col gap-1 border-t border-white/20 pt-3">
                <button
                  onClick={() => triggerToast("Pusat Bantuan SATPAMO: satpamo-support@ac.id")}
                  className="flex items-center gap-2 text-slate-800 hover:text-black text-xs px-2 py-2.5 rounded-lg hover:bg-white/20 transition-all font-semibold"
                >
                  <HelpCircle className="w-4 h-4" />
                  Bantuan SATPAMO
                </button>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-2 text-red-600 hover:text-red-700 text-xs px-2 py-2.5 rounded-lg hover:bg-red-500/15 transition-all font-bold"
                >
                  <LogOut className="w-4 h-4" />
                  Keluar
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>


      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto no-scrollbar px-7 py-5 relative z-10 flex flex-col gap-5 w-full min-w-0">
        {/* Top Header: lokasi + refresh + avatar (sama persis dengan halaman lain) */}
        <TopHeaderBar
          leadingSlot={
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-800 hover:text-black rounded-xl glass-pill hover:bg-white/40 transition-colors shrink-0"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          }
          locationLabel={getActiveLocationLabel(classes)}
          onRefresh={() => fetchAttendanceData(false)}
          isRefreshing={isSyncing}
        />

        {/* Live Sync — di bawah header agar posisi refresh/avatar sama dengan halaman lain */}
        <div className="flex items-center gap-2 glass-pill px-3 py-1.5 rounded-2xl shadow-sm border border-white/40 self-start">
          <span className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                pollInterval > 0 ? "bg-emerald-500 animate-ping" : "bg-amber-400"
              }`}
            />
            <span className="text-[11px] font-bold text-slate-800 whitespace-nowrap">
              {pollInterval > 0 ? `Live Sync (${pollInterval}s)` : "Sync Dijeda"}
            </span>
          </span>

          <div className="flex items-center gap-1 bg-black/10 p-0.5 rounded-xl border border-white/20 text-[10px]">
            {[
              { sec: 3, label: "3s" },
              { sec: 5, label: "5s" },
              { sec: 10, label: "10s" },
              { sec: 0, label: "Jeda" },
            ].map((item) => (
              <button
                key={item.sec}
                type="button"
                onClick={() => {
                  setPollInterval(item.sec);
                  triggerToast(
                    item.sec > 0
                      ? `Interval update real-time diatur ke ${item.sec} detik`
                      : "Interval update real-time dijeda"
                  );
                }}
                className={`px-1.5 py-0.5 rounded-lg font-bold transition-all ${
                  pollInterval === item.sec
                    ? "bg-sky-900 text-white shadow-xs"
                    : "text-slate-700 hover:bg-white/40"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="text-[10px] text-slate-600 font-semibold hidden md:inline">
            Update:{" "}
            {lastSynced.toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        </div>

        {/* Title, Badge Info & Action Buttons */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center flex-wrap gap-2.5 mb-1">
              <span className="bg-sky-500 text-white text-[11px] font-bold px-3 py-1 rounded-full shadow-sm">
                SEMESTER GANJIL 2026/2027
              </span>
              {activeClass ? (
                <span
                  className={`text-[11px] font-bold flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all ${
                    isGeofenceActive
                      ? "text-emerald-950 bg-emerald-200/50 border-emerald-400/40"
                      : "text-amber-950 bg-amber-200/50 border-amber-400/40"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isGeofenceActive ? "bg-emerald-600 animate-pulse" : "bg-amber-600"
                    }`}
                  />
                  {isGeofenceActive
                    ? `Radar Geofence: Aktif ${geofenceRadius}m (${activeRoom})`
                    : "Radar Geofence: Nonaktif (Bebas Lokasi)"}
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/30 border border-white/40">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  Tidak ada sesi aktif hari ini ({todayDayName})
                </span>
              )}
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              Live Monitoring Presensi Kelas
            </h2>
            <p className="text-xs text-slate-700 mt-0.5">
              Pantau kehadiran mahasiswa secara real-time melalui integrasi radar GPS perimeter & deteksi biometrik.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-2.5">
            <button
              onClick={() => setShowProjectorModal(true)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold glass-pill hover:bg-white/45 text-sky-950 shadow-sm transition-all flex items-center gap-2"
            >
              <Projector className="w-3.5 h-3.5 text-sky-800" />
              Mode Proyektor Layar Dosen
            </button>

            <button
              onClick={handleDownloadBeritaAcara}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-600 text-white shadow-md transition-all flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Berita Acara Presensi
            </button>
          </div>
        </div>

        {/* 5 Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Card 1: Total Terdaftar */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-700 mb-1">
                <p className="text-[10px] font-extrabold tracking-wider uppercase text-slate-700">TOTAL TERDAFTAR</p>
                <div className="w-6 h-6 rounded-lg glass-inner text-sky-800 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {loadingData ? "—" : totalEnrolled}
                </span>
                <span className="text-xs font-bold text-slate-700">Mahasiswa</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 font-semibold">{totalDescription}</p>
          </div>

          {/* Card 2: Sudah Hadir */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-700 mb-1">
                <p className="text-[10px] font-extrabold tracking-wider uppercase text-slate-700">SUDAH HADIR</p>
                <div className="w-6 h-6 rounded-lg glass-inner text-emerald-800 flex items-center justify-center">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {loadingData ? "—" : hadirCount}
                </span>
                <span className="text-[11px] font-extrabold text-emerald-800">
                  ({hadirPct}%)
                </span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 font-semibold">{hadirDescription}</p>
          </div>

          {/* Card 3: Izin / Sakit */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-700 mb-1">
                <p className="text-[10px] font-extrabold tracking-wider uppercase text-slate-700">IZIN / SAKIT</p>
                <div className="w-6 h-6 rounded-lg glass-inner text-amber-800 flex items-center justify-center">
                  <Clock3 className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 leading-none">
                  {loadingData ? "—" : izinCount}
                </span>
                <span className="text-xs font-bold text-slate-700">Berkas</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 font-semibold">{izinDescription}</p>
          </div>

          {/* Card 4: Belum Presensi */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 flex flex-col justify-between border-rose-300/40">
            <div>
              <div className="flex items-center justify-between text-rose-700 mb-1">
                <p className="text-[10px] font-extrabold tracking-wider uppercase text-rose-800">BELUM PRESENSI</p>
                <div className="w-6 h-6 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-800 flex items-center justify-center">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-rose-700 leading-none">
                  {loadingData ? "—" : belumCount}
                </span>
                <span className="text-xs font-bold text-rose-800">Mahasiswa</span>
              </div>
            </div>
            <p className="text-[10px] text-rose-800 font-semibold mt-3 leading-snug">
              {belumDescription}
            </p>
          </div>

          {/* Card 5: Kumulatif SMT */}
          <div className="glass-panel glass-card-interactive rounded-2xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-700 mb-1">
                <p className="text-[10px] font-extrabold tracking-wider uppercase text-slate-700">KUMULATIF SMT</p>
                <div className="w-6 h-6 rounded-lg glass-inner text-sky-800 flex items-center justify-center">
                  <TrendingUp className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 leading-none">{kumulatifSmt}%</span>
                <span
                  className={`text-[11px] font-extrabold ${
                    !kumulatifHasSessions
                      ? "text-slate-600"
                      : kumulatifAman
                        ? "text-emerald-800"
                        : "text-rose-700"
                  }`}
                >
                  {kumulatifLabel}
                </span>
              </div>
            </div>
            <p className="text-[10px] text-slate-600 mt-3 font-semibold">{kumulatifDescription}</p>
          </div>
        </div>

        {/* Middle Section: QR Code & Radar + Warning & Activity Feed */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Dynamic QR, PIN & Radar Geofence (7 cols) - REFINED GLASSMORPHISM DESIGN */}
          <div
            className="lg:col-span-7 rounded-3xl p-5 sm:p-6 flex flex-col justify-between relative overflow-hidden glass-feature-zone shadow-lg"
          >
            {/* Subtle gloss highlight on top */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/40 to-transparent" />

            <div className="flex flex-col md:flex-row gap-6 items-center md:items-start relative z-10">
              {/* Left Column: QR Code Container */}
              <div className="flex flex-col items-center gap-2.5 shrink-0 w-full sm:w-auto">
                <DynamicQrDisplay
                  value={qrPayload}
                  pin={currentPin}
                  size={140}
                  onCopyPin={(pinVal) => triggerToast(`Kode PIN ${pinVal} berhasil disalin ke clipboard!`)}
                  showDetails={true}
                />

                {/* Progress bar */}
                <div className="w-44 max-w-full mt-0.5">
                  <div className="flex justify-between text-[11px] text-slate-700 font-bold mb-1">
                    <span>Auto-Refresh QR</span>
                    <span className="text-sky-950 font-black">{formatQrCountdown(qrTimer)}</span>
                  </div>
                  <div className="h-1.5 bg-black/10 rounded-full overflow-hidden border border-white/60">
                    <motion.div
                      className="h-full bg-gradient-to-r from-sky-500 to-blue-600 rounded-full"
                      style={{ width: `${(qrTimer / qrRefreshSeconds) * 100}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap justify-center gap-1.5 mt-1 w-full">
                  <button
                    type="button"
                    onClick={handleRegenerateQr}
                    className="flex items-center gap-1 text-[11px] font-bold bg-white/70 hover:bg-white text-slate-800 px-3 py-1.5 rounded-xl transition-all shadow-xs border border-white/80"
                    title="Generate token QR baru"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-sky-700" />
                    QR Baru
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateNewPin}
                    className="flex items-center gap-1 text-[11px] font-bold bg-white/70 hover:bg-white text-slate-800 px-3 py-1.5 rounded-xl transition-all shadow-xs border border-white/80"
                    title="Generate kode PIN darurat baru"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-sky-700" />
                    Acak PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowProjectorModal(true)}
                    className="flex items-center gap-1 text-[11px] font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white px-3 py-1.5 rounded-xl transition-all shadow-sm"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Layar Penuh
                  </button>
                </div>
              </div>

              {/* Right Column: Title, Description, and the Two Interactive Cards */}
              <div className="flex-1 min-w-0 flex flex-col justify-between w-full gap-4">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 leading-tight tracking-tight">
                    Generator QR, PIN, &amp; Area Geofence
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 mt-1.5 leading-relaxed font-medium">
                    Sistem presensi menghasilkan token QR dinamis dan PIN darurat yang sinkron dengan switch validasi lokasi. Mahasiswa dapat memvalidasi kehadiran secara otomatis via aplikasi mobile.
                  </p>
                </div>

                {/* The Two Interactive Cards - Full Width Stack (No squishing or clipping) */}
                <div className="flex flex-col gap-3 w-full">
                  {/* Card 1: KODE PIN DARURAT */}
                  <div className="bg-white/55 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/75 shadow-xs flex flex-col justify-between overflow-hidden">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                          KODE PIN DARURAT
                        </span>
                        <span className="bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-black px-2 py-0.5 rounded-full shrink-0">
                          5 Digit
                        </span>
                      </div>

                      <div className="flex items-center gap-2 my-1">
                        <span className="text-2xl sm:text-3xl font-black font-mono text-sky-950 tracking-widest">
                          {currentPin}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            safeClipboardCopy(currentPin);
                            triggerToast(`Kode PIN ${currentPin} berhasil disalin!`);
                          }}
                          className="p-1.5 text-slate-600 hover:text-black rounded-lg hover:bg-white/60 transition-colors"
                          title="Salin PIN"
                        >
                          <Copy className="w-4 h-4 text-sky-700" />
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-600 font-medium">
                        Alternatif saat kamera atau sensor QR mahasiswa terkendala.
                      </p>
                    </div>
                  </div>

                  {/* Card 2: AREA GEOFENCE VALID */}
                  <div className="bg-white/55 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/75 shadow-xs flex flex-col justify-between overflow-hidden">
                    <div>
                      {/* Header row */}
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <MapPin className="w-4 h-4 text-sky-600 shrink-0" />
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                          AREA GEOFENCE VALID
                        </span>
                      </div>

                      {/* Status & Switch */}
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 my-1">
                        <div className="flex-1 min-w-[175px] max-w-full">
                          <p className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                            {isGeofenceActive ? `Radius ${geofenceRadius}m (Aktif)` : "Bebas Lokasi (Nonaktif)"}
                          </p>
                          <p className="text-[11px] font-mono text-slate-600 font-bold mt-0.5 truncate">
                            {isGeofenceActive
                              ? `${geofenceLat.toFixed(5)}, ${geofenceLon.toFixed(5)} (${activeRoom})`
                              : "GPS: Bebas Lokasi"}
                          </p>
                        </div>

                        {/* Switch Button & Actions */}
                        <div className="shrink-0 ml-auto flex items-center gap-2 flex-wrap justify-end">
                          {isGeofenceActive && (
                            <>
                              <button
                                type="button"
                                onClick={() => setIsEditingCoords(!isEditingCoords)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold shadow-xs transition-colors flex items-center gap-1 whitespace-nowrap"
                                title="Kalibrasi koordinat latitude & longitude secara manual"
                              >
                                <Settings className="w-3 h-3 shrink-0" />
                                {isEditingCoords ? "Tutup" : "Kalibrasi"}
                              </button>
                              <button
                                type="button"
                                onClick={handleSetCurrentLocation}
                                disabled={isGettingGps}
                                className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold shadow-xs transition-colors flex items-center gap-1 whitespace-nowrap"
                                title="Set titik tengah koordinat geofence ke posisi GPS browser saat ini"
                              >
                                <MapPin className="w-3 h-3 shrink-0" />
                                {isGettingGps ? "Mencari GPS..." : "Set GPS Saya"}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={handleToggleGeofence}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-1 ${
                              isGeofenceActive ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                            role="switch"
                            aria-checked={isGeofenceActive}
                            title={isGeofenceActive ? "Klik untuk mematikan area geofence (Bebas Lokasi)" : "Klik untuk menyalakan area geofence"}
                          >
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                isGeofenceActive ? "translate-x-5" : "translate-x-0"
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Radius Selector Row (when active) */}
                    {isGeofenceActive && (
                      <div className="pt-2 mt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider">
                          Atur Radius:
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {[25, 50, 100, 250, 500, 1500, 2000].map((rad) => (
                            <button
                              key={rad}
                              type="button"
                              onClick={() => handleRadiusChange(rad)}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all ${
                                geofenceRadius === rad
                                  ? "bg-sky-600 text-white shadow-xs"
                                  : "bg-white/70 text-slate-700 hover:bg-white border border-white/60"
                              }`}
                            >
                              {rad >= 1000 ? `${rad / 1000}km` : `${rad}m`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Manual Coordinate Calibration Form (when active & editing) */}
                    {isGeofenceActive && isEditingCoords && (
                      <div className="pt-2 mt-2 border-t border-black/10 flex flex-col gap-2 bg-white/50 p-2.5 rounded-xl border border-white/70">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] font-extrabold text-slate-800 uppercase">
                            Kalibrasi Titik Koordinat Presensi
                          </p>
                          <span className="text-[9px] text-slate-500 font-medium">
                            Tips: Masukkan titik koordinat kelas atau lokasi Anda
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-bold text-slate-700 block mb-0.5">Latitude</label>
                            <input
                              type="text"
                              value={customLatInput}
                              onChange={(e) => setCustomLatInput(e.target.value)}
                              className="w-full text-xs font-mono px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-700"
                              placeholder="-7.96837"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-slate-700 block mb-0.5">Longitude</label>
                            <input
                              type="text"
                              value={customLonInput}
                              onChange={(e) => setCustomLonInput(e.target.value)}
                              className="w-full text-xs font-mono px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-700"
                              placeholder="112.59253"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsEditingCoords(false)}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-slate-600 hover:bg-black/5"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveCustomCoords}
                            className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold shadow-xs transition-colors"
                          >
                            Simpan Koordinat
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card 3: STATUS SESI PRESENSI */}
                  <div className="bg-white/55 backdrop-blur-md rounded-2xl p-3.5 sm:p-4 border border-white/75 shadow-xs flex flex-col justify-between overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <div className="flex-1 min-w-[175px]">
                        <div className="flex items-center gap-1.5 mb-1">
                          <Clock3 className="w-4 h-4 text-sky-600 shrink-0" />
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                            STATUS SESI PRESENSI
                          </span>
                        </div>
                        <p className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                          {isSessionOpen ? "Sesi Dibuka" : "Sesi Ditutup"}
                        </p>
                        <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                          {sessionWindowLabel ||
                            (isSessionOpen
                              ? "Mahasiswa dapat check-in selama jam jadwal berlangsung."
                              : "Mahasiswa tidak dapat check-in sampai sesi dibuka lagi.")}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleToggleSession}
                        disabled={!activeClass}
                        className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-xs transition-colors disabled:opacity-50 ${
                          isSessionOpen
                            ? "bg-rose-500/15 text-rose-800 border border-rose-300/40 hover:bg-rose-500/25"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                        }`}
                      >
                        {isSessionOpen ? "Tutup Sesi" : "Buka Sesi"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Warning Card & Live Activity Feed (5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Warning Card */}
            <div
              className={`rounded-2xl p-4 flex items-start gap-3 ${QUOTA_TONE_STYLES[quotaCard.tone].card}`}
            >
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 shadow-sm ${QUOTA_TONE_STYLES[quotaCard.tone].iconWrap}`}
              >
                {quotaCard.tone === "danger" ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : quotaCard.tone === "safe" ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </div>
              <div>
                <p className={`text-xs font-black ${QUOTA_TONE_STYLES[quotaCard.tone].title}`}>
                  {quotaCard.title}
                </p>
                <p
                  className={`text-[11px] mt-0.5 leading-relaxed font-semibold ${QUOTA_TONE_STYLES[quotaCard.tone].body}`}
                >
                  {quotaCard.body}
                </p>
              </div>
            </div>

            {/* Live Activity Feed */}
            <div className="flex-1 glass-panel rounded-2xl p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2 pb-2 border-b border-white/25">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                    <h4 className="text-xs font-black text-slate-900">Live Activity Feed</h4>
                  </div>
                  <button
                    onClick={() => handleOpenHistoryModal()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/40 hover:bg-white text-[10px] font-extrabold text-sky-950 hover:text-black border border-white/60 transition-all shadow-xs"
                    title="Lihat riwayat lengkap seluruh presensi mahasiswa"
                  >
                    <History className="w-3 h-3 text-sky-700" />
                    <span>Lihat Riwayat</span>
                  </button>
                </div>

                <div className="overflow-y-auto no-scrollbar max-h-48 pr-1">
                  {feed.length > 0 ? (
                    feed.slice(0, 5).map((item) => {
                      const record: AttendanceRecord = {
                        id: item.id,
                        mahasiswaId: item.mahasiswaId,
                        nim: item.nim || "-",
                        name: item.name,
                        jurusan: "",
                        semester: 0,
                        date: item.checkIn || new Date().toISOString(),
                        checkIn: item.checkIn,
                        checkOut: null,
                        status: item.status as AttendanceRecord["status"],
                        notes: null,
                        photo: feedPhotos[item.id] || null,
                        latitude: null,
                        longitude: null,
                        distance: item.distance,
                        isLocationValid: item.isLocationValid,
                        aiVerification: null,
                      };
                      return (
                        <ActivityItem
                          key={item.id}
                          name={item.name}
                          nim={item.nim || "-"}
                          time={formatTime(item.checkIn)}
                          accuracy={
                            item.distance !== null && item.distance !== undefined
                              ? `${item.isLocationValid ? "GPS valid" : "GPS di luar area"} · ${item.distance} meter`
                              : item.status === "LATE"
                                ? "Terlambat"
                                : "Terverifikasi"
                          }
                          photo={record.photo}
                          onPhotoClick={() => setSelectedPhotoRecord(record)}
                        />
                      );
                    })
                  ) : (
                    <p className="text-[11px] text-slate-700 font-semibold py-6 text-center">
                      Belum ada mahasiswa yang presensi pada sesi ini.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 text-right">
                <button
                  onClick={() => navigate("/statistik-kelas")}
                  className="text-[10px] font-bold text-sky-950 hover:text-black hover:underline"
                >
                  Lihat Analisis Statistik Lengkap &rarr;
                </button>
              </div>
            </div>
          </div>
        </div>
        {/* Attendance Table */}
        <div className="glass-panel rounded-3xl overflow-hidden flex flex-col">
          {/* Table Header Filter & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-white/25">
            <div className="flex items-center flex-wrap gap-1.5 bg-white/30 p-1 rounded-2xl backdrop-blur-md border border-white/40">
              {(
                [
                  { key: "semua", label: "Semua Mahasiswa", count: totalEnrolled },
                  { key: "hadir", label: "Hadir", count: hadirCount },
                  { key: "izin", label: "Izin/Sakit", count: izinCount },
                  { key: "belum", label: "Belum Presensi", count: belumCount },
                ] as { key: TabFilter; label: string; count: number }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeTab === tab.key
                      ? "bg-sky-600 text-white shadow-sm"
                      : "text-slate-900 hover:bg-white/25 font-bold"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
                      activeTab === tab.key ? "bg-sky-700 text-white" : "bg-white/40 text-slate-900"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-600" />
              <input
                type="text"
                placeholder="Cari NIM atau nama mahasiswa..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full sm:w-64 text-xs pl-9 pr-4 py-2 rounded-xl border border-white/50 bg-white/40 focus:bg-white/70 focus:outline-none focus:ring-2 focus:ring-sky-600 placeholder:text-slate-600 text-slate-900 font-medium shadow-sm backdrop-blur-md transition-all"
              />
            </div>
          </div>

          {/* Table Columns */}
          <div className="overflow-x-auto no-scrollbar">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/30 glass-table-head text-slate-800 font-extrabold text-[11px]">
                  <th className="py-3.5 px-4">Mahasiswa</th>
                  <th className="py-3.5 px-4">NIM</th>
                  <th className="py-3.5 px-4">Waktu Presensi</th>
                  <th className="py-3.5 px-4">Metode & Akurasi GPS</th>
                  <th className="py-3.5 px-4">Status Kehadiran</th>
                  <th className="py-3.5 px-4">Bukti/Lampiran</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/15 font-medium">
                <AnimatePresence>
                  {loadingData ? (
                    [...Array(5)].map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={7} className="py-3.5 px-4">
                          <div className="h-4 bg-white/30 rounded w-full" />
                        </td>
                      </tr>
                    ))
                  ) : filteredRecords.length > 0 ? (
                    filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-white/25 transition-colors">
                        {/* Mahasiswa */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-sky-700 text-white text-xs font-black flex items-center justify-center shrink-0 shadow-sm">
                              {getInitials(row.name)}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-950">{row.name}</p>
                              <p className="text-[10px] text-sky-950 font-bold">
                                Kehadiran {hadirPct}% (10 sesi)
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* NIM */}
                        <td className="py-3 px-4 text-slate-800 font-mono text-[11px] font-semibold">
                          {row.nim}
                        </td>

                        {/* Waktu Presensi */}
                        <td className="py-3 px-4 text-slate-950 font-black text-xs">
                          {formatTime(row.checkIn)} WIB
                        </td>

                        {/* Metode & Akurasi GPS */}
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-sky-700 shrink-0 mt-0.5" />
                            <div>
                              {row.status === "IZIN" ? (
                                <>
                                  <p className="text-[11px] font-bold text-slate-900">Portal Mandiri Mahasiswa</p>
                                  <p className="text-[10px] text-slate-700 font-semibold">Klinik Kampus Medika</p>
                                </>
                              ) : (
                                <>
                                  <p className="text-[11px] font-bold text-slate-900">QR+ Geolocation</p>
                                  <p className="text-[10px] text-slate-700 font-mono font-semibold">Radius {row.distance ?? 14}m dari Lab 207</p>
                                </>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Status Kehadiran */}
                        <td className="py-3 px-4">
                          {row.status === "PRESENT" || row.status === "LATE" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/20 text-emerald-950 border border-emerald-400/50 font-extrabold px-2.5 py-1 rounded-full backdrop-blur-sm">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              Hadir tepat waktu
                            </span>
                          ) : row.status === "IZIN" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-amber-500/20 text-amber-950 border border-amber-400/50 font-extrabold px-2.5 py-1 rounded-full backdrop-blur-sm">
                              <Clock3 className="w-3 h-3 text-amber-700" />
                              Sakit (Menunggu Validasi)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-rose-500/20 text-rose-950 border border-rose-400/50 font-extrabold px-2.5 py-1 rounded-full backdrop-blur-sm">
                              <X className="w-3 h-3 text-rose-700" />
                              Belum Hadir
                            </span>
                          )}
                        </td>

                        {/* Bukti/Lampiran */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            {row.photo ? (
                              <button
                                onClick={() => setSelectedPhotoRecord(row)}
                                className="inline-flex items-center gap-1.5 text-[11px] bg-sky-500/25 hover:bg-sky-500/40 text-sky-950 font-black px-2.5 py-1 rounded-lg border border-sky-400/50 shadow-xs transition-all"
                                title="Klik untuk verifikasi bukti foto selfie mahasiswa"
                              >
                                <Camera className="w-3.5 h-3.5 text-sky-700" />
                                <span>Bukti Foto</span>
                              </button>
                            ) : null}
                            {row.status === "IZIN" ? (
                              <button
                                onClick={() => triggerToast("Membuka surat_sakit.pdf...")}
                                className="flex items-center gap-1 text-[11px] text-sky-950 hover:text-black font-extrabold hover:underline"
                              >
                                <FileText className="w-3.5 h-3.5 text-sky-700" />
                                surat_sakit.pdf
                              </button>
                            ) : null}
                            {!row.photo && row.status !== "IZIN" && (
                              <span className="text-[11px] text-slate-500 font-mono font-bold">—</span>
                            )}
                          </div>
                        </td>

                        {/* Aksi */}
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {row.photo && (
                              <button
                                onClick={() => setSelectedPhotoRecord(row)}
                                className="p-1.5 text-sky-900 hover:text-black bg-white/40 hover:bg-white/80 rounded-lg border border-white/60 shadow-xs transition-all"
                                title="Lihat bukti foto selfie"
                              >
                                <Eye className="w-3.5 h-3.5 text-sky-700" />
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenStatusModal(row)}
                              className="px-3 py-1 text-[11px] font-bold text-slate-900 hover:text-white bg-white/40 hover:bg-sky-900 rounded-lg border border-white/60 shadow-sm backdrop-blur-md transition-all"
                            >
                              Ubah Status
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-700 font-bold">
                        <Users className="w-10 h-10 mx-auto mb-2 opacity-40 text-slate-700" />
                        <p className="text-xs font-bold text-slate-800">
                          {searchTerm ? `Tidak ada mahasiswa "${searchTerm}"` : "Belum ada rekaman presensi"}
                        </p>
                      </td>
                    </tr>
                  )}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Detail & Ubah Status Modal */}
      <AnimatePresence>
        {selectedRecord && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-md"
            onClick={() => setSelectedRecord(null)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl max-w-md w-full p-6 shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/30">
                <h3 className="font-bold text-slate-900 text-sm">Detail &amp; Verifikasi Presensi</h3>
                <button onClick={() => setSelectedRecord(null)} className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-white/30">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-sky-700 text-white font-black text-sm flex items-center justify-center shadow-md">
                  {getInitials(selectedRecord.name)}
                </div>
                <div>
                  <p className="font-bold text-slate-950 text-sm">{selectedRecord.name}</p>
                  <p className="text-xs text-slate-700 font-mono font-semibold">{selectedRecord.nim}</p>
                  <p className="text-[11px] text-sky-950 font-bold">{selectedRecord.jurusan || "Teknik Informatika"}</p>
                </div>
              </div>

              {selectedRecord.photo && (
                <div className="flex items-center justify-between p-2.5 bg-sky-500/20 border border-sky-400/40 rounded-2xl">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={selectedRecord.photo}
                      alt="Thumbnail Selfie"
                      className="w-10 h-10 rounded-xl object-cover border border-white/60 shadow-xs"
                    />
                    <div>
                      <p className="text-[11px] font-black text-slate-900">Bukti Foto Tersedia</p>
                      <p className="text-[10px] text-slate-600 font-semibold">Tercatat via kamera mobile</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPhotoRecord(selectedRecord);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-extrabold bg-sky-700 hover:bg-sky-800 text-white rounded-xl shadow-xs transition-all"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat Foto</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 glass-inner rounded-2xl p-3.5">
                <div>
                  <p className="text-[10px] text-slate-700 font-extrabold uppercase">Waktu Check-in</p>
                  <p className="text-xs font-black text-slate-950 mt-0.5">{formatTime(selectedRecord.checkIn)} WIB</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-700 font-extrabold uppercase">Status Saat Ini</p>
                  <p className="text-xs font-black text-slate-950 mt-0.5">{selectedRecord.status}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-700 font-extrabold uppercase">Jarak Radar GPS</p>
                  <p className="text-xs font-black text-slate-950 mt-0.5">{selectedRecord.distance ?? 14}m dari {activeRoom}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-700 font-extrabold uppercase">Verifikasi Perimeter</p>
                  <p className="text-xs font-black text-emerald-800 mt-0.5">
                    {selectedRecord.isLocationValid !== false ? "Valid (Dalam Radius)" : "Di Luar Radius"}
                  </p>
                </div>
              </div>

              {/* Status Selector */}
              <div>
                <label className="text-[10px] text-slate-700 font-extrabold uppercase tracking-wider block mb-1.5">
                  PILIH STATUS KEHADIRAN:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {([
                    { label: "Hadir", value: "PRESENT", activeBg: "bg-emerald-600 text-white" },
                    { label: "Terlambat", value: "LATE", activeBg: "bg-amber-600 text-white" },
                    { label: "Izin", value: "IZIN", activeBg: "bg-indigo-600 text-white" },
                    { label: "Belum Hadir", value: "ABSENT", activeBg: "bg-rose-600 text-white" },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEditStatus(opt.value)}
                      className={`py-1.5 px-2 rounded-xl text-xs font-bold transition-all border ${
                        editStatus === opt.value
                          ? `${opt.activeBg} shadow-sm border-transparent`
                          : "bg-white/40 text-slate-800 hover:bg-white/70 border-white/60"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label className="text-[10px] text-slate-700 font-extrabold uppercase tracking-wider block mb-1">
                  Catatan Tambahan (Opsional):
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Keterangan surat izin/alasan perubahan..."
                  className="w-full text-xs px-3 py-1.5 rounded-xl bg-white/60 border border-white/60 text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/30">
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="px-4 py-2 text-xs border border-white/50 rounded-xl text-slate-800 hover:bg-white/30 font-bold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={handleConfirmStatusChange}
                  className="px-4 py-2 text-xs bg-sky-600 text-white rounded-xl hover:bg-sky-700 transition-all font-bold shadow-md flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isUpdatingStatus ? "Menyimpan..." : "Konfirmasi Status"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Projector Fullscreen Modal */}
      <AnimatePresence>
        {showProjectorModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-slate-900/40 backdrop-blur-md"
            onClick={() => setShowProjectorModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl max-w-lg w-full p-8 shadow-2xl flex flex-col items-center gap-4 text-center border border-white/60"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between w-full">
                <div className="text-left">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800 bg-sky-100/60 px-2 py-0.5 rounded-full border border-sky-300/40">
                    MODE LAYAR PROYEKTOR DOSEN
                  </span>
                  <h3 className="text-lg font-black text-slate-900 mt-1">
                    {activeClass
                      ? `${activeRoom}: ${activeClassName} (${activeClassCode.startsWith("Kelas") ? activeClassCode : `Kelas ${activeClassCode}`})`
                      : `Tidak Ada Sesi Terjadwal (${todayDayName})`}
                  </h3>
                </div>
                <button onClick={() => setShowProjectorModal(false)} className="p-2 text-slate-500 hover:text-slate-800 rounded-xl hover:bg-white/30">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="my-2 p-6 glass-inner rounded-3xl shadow-inner flex flex-col items-center">
                <DynamicQrDisplay
                  value={qrPayload}
                  pin={currentPin}
                  size={200}
                  onCopyPin={(p) => triggerToast(`Kode PIN ${p} berhasil disalin!`)}
                />
              </div>

              <div className="flex items-center flex-wrap justify-center gap-2">
                <span
                  className={`text-xs font-bold px-3 py-1 rounded-full border ${
                    isGeofenceActive
                      ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                      : "bg-amber-100 text-amber-800 border-amber-300"
                  }`}
                >
                  {isGeofenceActive ? `Geofence: Aktif (Radius ${geofenceRadius}m)` : "Geofence: Nonaktif (Bebas Lokasi)"}
                </span>
                <button
                  type="button"
                  onClick={handleGenerateNewPin}
                  className="text-xs font-bold text-sky-800 hover:text-sky-950 flex items-center gap-1 bg-white/70 px-2.5 py-1 rounded-xl shadow-xs"
                >
                  <Shuffle className="w-3 h-3" />
                  Acak PIN
                </button>
                <button
                  type="button"
                  onClick={handleRegenerateQr}
                  className="text-xs font-bold text-sky-800 hover:text-sky-950 flex items-center gap-1 bg-white/70 px-2.5 py-1 rounded-xl shadow-xs"
                >
                  <RotateCcw className="w-3 h-3" />
                  QR Baru
                </button>
              </div>

              <div className="w-full max-w-xs">
                <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                  <span>Auto-Refresh Token</span>
                  <span className="text-sky-900 font-extrabold">{formatQrCountdown(qrTimer)} tersisa</span>
                </div>
                <div className="h-2 bg-sky-100 rounded-full overflow-hidden border border-sky-200/60">
                  <motion.div
                    className="h-full bg-sky-600 rounded-full"
                    style={{ width: `${(qrTimer / qrRefreshSeconds) * 100}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>
              </div>

              <p className="text-xs text-slate-600 font-medium leading-relaxed max-w-sm mt-1">
                {isGeofenceActive
                  ? `Scan menggunakan aplikasi SATPAMO Mahasiswa dalam radius perimeter ${geofenceRadius} meter ${activeRoom}.`
                  : "Mode bebas lokasi aktif: Mahasiswa dapat melakukan presensi tanpa batasan perimeter GPS."}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Bukti Foto Presensi Mahasiswa */}
      <AnimatePresence>
        {selectedPhotoRecord && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md"
            onClick={() => setSelectedPhotoRecord(null)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-900 max-h-[90vh] overflow-y-auto no-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/30">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-800 flex items-center justify-center shadow-xs">
                    <Camera className="w-4 h-4 text-sky-700" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-950 text-sm leading-tight">Bukti Foto Presensi Mahasiswa</h3>
                    <p className="text-[11px] text-slate-600 font-semibold">Verifikasi Keaslian Wajah &amp; Lokasi Perimeter</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedPhotoRecord(null)}
                  className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-white/40 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Student Identity */}
              <div className="flex items-center justify-between gap-3 bg-white/30 border border-white/40 rounded-2xl p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-sky-700 text-white font-black text-sm flex items-center justify-center shadow-md shrink-0">
                    {getInitials(selectedPhotoRecord.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-950 text-sm truncate">{selectedPhotoRecord.name}</p>
                    <p className="text-xs text-slate-700 font-mono font-semibold">{selectedPhotoRecord.nim}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-full">
                    {selectedPhotoRecord.jurusan || "Teknik Informatika"}
                  </span>
                  <p className="text-[10px] text-slate-600 mt-1 font-semibold">
                    {formatTime(selectedPhotoRecord.checkIn)} WIB
                  </p>
                </div>
              </div>

              {/* Submitted Photo Display */}
              <div className="relative rounded-2xl overflow-hidden border-2 border-white/60 shadow-md bg-slate-900 flex items-center justify-center min-h-64 max-h-80">
                {selectedPhotoRecord.photo ? (
                  <img
                    src={selectedPhotoRecord.photo}
                    alt={`Bukti selfie ${selectedPhotoRecord.name}`}
                    className="w-full h-full object-cover max-h-80 rounded-2xl"
                  />
                ) : (
                  <div className="py-12 px-4 text-center text-slate-300">
                    <Camera className="w-12 h-12 mx-auto mb-2 opacity-50 text-sky-300" />
                    <p className="text-xs font-bold">Foto selfie tidak tersedia atau dicatat via presensi manual.</p>
                  </div>
                )}
                {selectedPhotoRecord.photo && (
                  <div className="absolute bottom-2 left-2 right-2 px-3 py-1.5 rounded-xl bg-slate-950/70 backdrop-blur-md text-white text-[11px] font-semibold flex items-center justify-between">
                    <span>Terverifikasi Kamera Mobile</span>
                    <span className="font-mono text-[10px] text-sky-300">Lensa Depan HD</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-slate-500 font-medium text-center -mt-1">
                Foto selfie disimpan maksimal 24 jam, lalu dihapus otomatis dari server.
              </p>

              {/* Verification & Geofence Details */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-white/40 border border-white/50 rounded-2xl p-3 flex flex-col justify-between">
                  <p className="text-[10px] font-extrabold text-slate-600 uppercase">Geofence Lokasi</p>
                  <div className="flex items-center gap-1.5 mt-1 text-emerald-800 font-black">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{selectedPhotoRecord.distance ?? 14}m ({selectedPhotoRecord.isLocationValid !== false ? "VALID" : "DI LUAR"})</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1 truncate">
                    {activeRoom} (Radius {geofenceRadius}m)
                  </p>
                </div>

                <div className="bg-white/40 border border-white/50 rounded-2xl p-3 flex flex-col justify-between">
                  <p className="text-[10px] font-extrabold text-slate-600 uppercase">Verifikasi AI Vision</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    <span className="font-black text-sky-950">
                      {selectedPhotoRecord.aiVerification?.verdict ?? "PENDING_REVIEW"}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-600 mt-1 font-semibold">
                    Confidence{" "}
                    {typeof selectedPhotoRecord.aiVerification?.confidence === "number"
                      ? `${Math.round(selectedPhotoRecord.aiVerification.confidence)}%`
                      : "—"}
                  </p>
                </div>
              </div>

              {/* AI Details / Notes */}
              {(selectedPhotoRecord.aiVerification?.reason || selectedPhotoRecord.notes) && (
                <div className="bg-sky-50/70 border border-sky-200/60 rounded-2xl p-3 text-xs text-sky-950 font-medium leading-relaxed">
                  <span className="font-bold text-sky-900 block mb-0.5">Catatan Verifikasi:</span>
                  {selectedPhotoRecord.aiVerification?.reason || selectedPhotoRecord.notes}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/30">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenStatusModal(selectedPhotoRecord);
                    setSelectedPhotoRecord(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-800 hover:text-black bg-white/60 hover:bg-white rounded-xl border border-white/70 shadow-xs transition-all"
                >
                  Ubah Status Presensi
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPhotoRecord(null)}
                  className="px-5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-xl shadow-md transition-all"
                >
                  Tutup
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Riwayat Presensi Lengkap */}
      <AnimatePresence>
        {showHistoryModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md"
            onClick={() => setShowHistoryModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95 }}
              className="glass-panel backdrop-blur-2xl rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-white/60 flex flex-col gap-4 text-slate-900 max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/30">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-800 flex items-center justify-center shadow-xs">
                    <History className="w-4 h-4 text-sky-700" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-950 text-sm">Riwayat Presensi Mahasiswa Terkini</h3>
                    <p className="text-[11px] text-slate-600 font-semibold">Seluruh aktivitas check-in mahasiswa dengan bukti foto dan perimeter GPS</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowHistoryModal(false)}
                  className="p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-white/40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar in Modal */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari berdasarkan nama atau NIM mahasiswa..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl text-xs font-semibold bg-white/50 border border-white/60 focus:outline-none focus:bg-white text-slate-900 placeholder:text-slate-500"
                />
              </div>

              {/* Records List */}
              <div className="overflow-y-auto no-scrollbar flex-1 flex flex-col gap-2 pr-1">
                {historyLoading ? (
                  <div className="py-12 text-center text-slate-600 font-semibold text-xs">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-sky-600" />
                    Memuat riwayat presensi...
                  </div>
                ) : historyRecords.filter((r) => {
                    if (!historySearch.trim()) return true;
                    const q = historySearch.toLowerCase();
                    return r.name.toLowerCase().includes(q) || r.nim.toLowerCase().includes(q);
                  }).length > 0 ? (
                  historyRecords
                    .filter((r) => {
                      if (!historySearch.trim()) return true;
                      const q = historySearch.toLowerCase();
                      return r.name.toLowerCase().includes(q) || r.nim.toLowerCase().includes(q);
                    })
                    .map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex items-center justify-between gap-3 p-3 bg-white/30 hover:bg-white/50 border border-white/40 rounded-2xl transition-all"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.photo ? (
                            <img
                              src={item.photo}
                              alt={item.name}
                              className="w-10 h-10 rounded-xl object-cover border border-white/60 shadow-xs shrink-0 cursor-pointer hover:scale-105 transition-transform"
                              onClick={() => {
                                setSelectedPhotoRecord(item);
                              }}
                              title="Klik untuk melihat bukti foto"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-sky-700 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                              {getInitials(item.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-950 truncate">{item.name}</p>
                            <p className="text-[10px] text-slate-600 font-mono">{item.nim} &bull; {item.jurusan || "Teknik Informatika"}</p>
                            <p className="text-[10px] text-sky-950 font-bold mt-0.5">
                              {item.date ? new Date(item.date).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "Hari Ini"} &bull; {formatTime(item.checkIn)} WIB
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            item.status === "PRESENT"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : item.status === "LATE"
                              ? "bg-amber-100 text-amber-800 border border-amber-200"
                              : item.status === "IZIN"
                              ? "bg-blue-100 text-blue-800 border border-blue-200"
                              : "bg-rose-100 text-rose-800 border border-rose-200"
                          }`}>
                            {item.status === "PRESENT" ? "Hadir" : item.status === "LATE" ? "Terlambat" : item.status === "IZIN" ? "Izin" : "Alpha"}
                          </span>

                          {item.photo ? (
                            <button
                              type="button"
                              onClick={() => setSelectedPhotoRecord(item)}
                              className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold bg-sky-600 text-white hover:bg-sky-700 rounded-lg shadow-xs transition-all"
                            >
                              <Camera className="w-3 h-3" />
                              <span>Lihat Foto</span>
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-semibold italic">Tanpa Foto</span>
                          )}
                        </div>
                      </div>
                    ))
                ) : (
                  <div className="py-12 text-center text-slate-600 font-semibold text-xs">
                    Tidak ditemukan catatan riwayat presensi.
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-white/30">
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  className="px-5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-xl shadow-md transition-all"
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
