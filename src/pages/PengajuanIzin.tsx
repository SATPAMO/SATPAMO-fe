import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radio, Calendar, CalendarDays, BarChart2, Users, Settings, Inbox,
  HelpCircle, LogOut, RefreshCw, Search, Clock3, CheckCircle2, XCircle,
  FileText, Paperclip, X, Check, AlertCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { AccountAvatar } from "../components/AccountAvatar";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "../components/ui/table";
import {
  pengajuanIzinApi,
  type PengajuanIzinCounts,
  type PengajuanIzinItem,
  type StatusPengajuanIzin,
} from "../lib/api";

const JENIS_LABEL: Record<PengajuanIzinItem["jenis"], string> = {
  IZIN: "Izin",
  SAKIT: "Sakit",
  CUTI: "Cuti",
};

const STATUS_LABEL: Record<StatusPengajuanIzin, string> = {
  PENDING: "Menunggu",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
};

const STATUS_BADGE: Record<StatusPengajuanIzin, string> = {
  PENDING: "bg-amber-500/15 text-amber-800 border-amber-400/30",
  APPROVED: "bg-emerald-500/15 text-emerald-800 border-emerald-400/30",
  REJECTED: "bg-rose-500/15 text-rose-800 border-rose-400/30",
};

const BULAN = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function formatTanggal(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return `${String(date.getDate()).padStart(2, "0")} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
}

function formatRentang(item: PengajuanIzinItem): string {
  if (item.tanggalMulai === item.tanggalSelesai) return formatTanggal(item.tanggalMulai);
  return `${formatTanggal(item.tanggalMulai)} – ${formatTanggal(item.tanggalSelesai)}`;
}

function formatWaktu(value: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export function PengajuanIzin() {
  const navigate = useNavigate();
  const { dosen, logout } = useAuth();

  const [items, setItems] = useState<PengajuanIzinItem[]>([]);
  const [counts, setCounts] = useState<PengajuanIzinCounts>({
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
  });
  const [statusFilter, setStatusFilter] = useState<"ALL" | StatusPengajuanIzin>("PENDING");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [selected, setSelected] = useState<PengajuanIzinItem | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileMime, setFileMime] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const navItems = [
    { icon: <Radio className="w-4 h-4" />, label: "Live Monitoring", active: false, path: "/" },
    { icon: <Calendar className="w-4 h-4" />, label: "Jadwal Sesi", active: false, path: "/jadwal-sesi" },
    { icon: <CalendarDays className="w-4 h-4" />, label: "Manajemen Jadwal", active: false, path: "/manajemen-jadwal" },
    { icon: <BarChart2 className="w-4 h-4" />, label: "Statistik Kelas", active: false, path: "/statistik-kelas" },
    { icon: <Inbox className="w-4 h-4" />, label: "Pengajuan Izin", active: true, path: "/pengajuan-izin" },
    { icon: <Users className="w-4 h-4" />, label: "Data Mahasiswa", active: false, path: "/mahasiswa" },
    { icon: <Settings className="w-4 h-4" />, label: "Pengaturan Kuota", active: false, path: "/pengaturan-kuota" },
  ];

  const triggerToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pengajuanIzinApi.list({
        status: statusFilter === "ALL" ? undefined : statusFilter,
        search: search.trim() || undefined,
      });
      if (res.success) {
        setItems(res.data ?? []);
        if (res.counts) setCounts(res.counts);
      } else {
        setError(res.message || "Gagal memuat pengajuan izin.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat pengajuan izin.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(fetchData, search.trim() ? 350 : 0);
    return () => clearTimeout(timer);
  }, [fetchData, search]);

  useEffect(() => {
    return () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [fileUrl]);

  const openDetail = async (item: PengajuanIzinItem) => {
    setSelected(item);
    setNote(item.catatanDosen ?? "");
    setReviewError(null);
    setFileError(null);
    setFileUrl(null);
    setFileMime(null);

    if (!item.hasFile) return;
    setFileLoading(true);
    try {
      const blob = await pengajuanIzinApi.getFile(item.id);
      setFileMime(blob.type || item.fileMime);
      setFileUrl(URL.createObjectURL(blob));
    } catch (err: unknown) {
      setFileError(err instanceof Error ? err.message : "Lampiran tidak dapat dimuat.");
    } finally {
      setFileLoading(false);
    }
  };

  const closeDetail = () => {
    if (reviewing) return;
    setSelected(null);
    setFileUrl(null);
    setFileMime(null);
    setFileError(null);
    setReviewError(null);
    setNote("");
  };

  const handleReview = async (status: "APPROVED" | "REJECTED") => {
    if (!selected) return;
    if (status === "REJECTED" && !note.trim()) {
      setReviewError("Tuliskan alasan penolakan agar mahasiswa tahu penyebabnya.");
      return;
    }

    setReviewing(true);
    setReviewError(null);
    try {
      const res = await pengajuanIzinApi.review(selected.id, {
        status,
        catatanDosen: note.trim() || undefined,
      });
      if (res.success) {
        triggerToast(res.message || "Pengajuan berhasil diproses.");
        closeDetail();
        fetchData();
      } else {
        setReviewError(res.message || "Pengajuan gagal diproses.");
      }
    } catch (err: unknown) {
      setReviewError(err instanceof Error ? err.message : "Pengajuan gagal diproses.");
    } finally {
      setReviewing(false);
    }
  };

  const statusOptions = useMemo(
    () => [
      { value: "PENDING" as const, label: "Menunggu", count: counts.PENDING },
      { value: "APPROVED" as const, label: "Disetujui", count: counts.APPROVED },
      { value: "REJECTED" as const, label: "Ditolak", count: counts.REJECTED },
    ],
    [counts]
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
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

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

        <div className="flex flex-col gap-1 border-t border-slate-200/50 pt-3">
          <button
            onClick={() => navigate("/pengaturan-kuota")}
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

      <main className="flex-1 overflow-y-auto no-scrollbar px-7 py-5 relative z-10 flex flex-col gap-5 w-full min-w-0">
        <TopHeaderBar
          onRefresh={fetchData}
          isRefreshing={loading}
          refreshTitle="Perbarui Pengajuan Izin"
        />

        <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
          <button
            onClick={() => navigate("/")}
            className="hover:text-slate-800 transition-colors flex items-center gap-1"
          >
            <span>Beranda</span>
          </button>
          <span>&gt;</span>
          <span className="text-slate-800 font-bold">Pengajuan Izin</span>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-sky-950 tracking-tight">Pengajuan Izin</h1>
            <p className="text-sky-900/85 text-sm font-medium mt-0.5">
              Validasi izin, sakit, dan cuti mahasiswa. Persetujuan otomatis mencatat presensi.
            </p>
          </div>
          <Button
            onClick={fetchData}
            variant="outline"
            className="self-start md:self-auto gap-2 rounded-xl bg-white/60 border-white/80"
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Muat Ulang
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {statusOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => setStatusFilter(option.value)}
              className={`glass-panel rounded-2xl border p-4 text-left transition-all ${
                statusFilter === option.value
                  ? "border-sky-400/70 ring-2 ring-sky-300/50 bg-white/75"
                  : "border-white/70 hover:bg-white/55"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {option.label}
                </span>
                {option.value === "PENDING" ? (
                  <Clock3 className="w-4 h-4 text-amber-600" />
                ) : option.value === "APPROVED" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600" />
                )}
              </div>
              <p className="text-2xl font-black text-slate-900 mt-1.5">{option.count}</p>
            </button>
          ))}
        </div>

        <div className="glass-panel rounded-2xl border border-white/70 p-3.5 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setStatusFilter("ALL")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === "ALL"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "bg-white/60 text-slate-600 hover:bg-white/85"
              }`}
            >
              Semua
            </button>
            {statusOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => setStatusFilter(option.value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFilter === option.value
                    ? "bg-sky-600 text-white shadow-sm"
                    : "bg-white/60 text-slate-600 hover:bg-white/85"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama, NIM, atau kelas..."
              className="pl-9 bg-white/70 border-white/80 rounded-xl"
            />
          </div>
        </div>

        <div className="glass-panel rounded-2xl border border-white/70 overflow-hidden">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-9 h-9 rounded-full border-3 border-sky-500 border-t-transparent animate-spin" />
              <span className="text-xs font-semibold">Memuat pengajuan...</span>
            </div>
          ) : error ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-center px-6">
              <AlertCircle className="w-8 h-8 text-rose-500" />
              <p className="text-sm font-semibold text-slate-700">{error}</p>
              <Button onClick={fetchData} size="sm" className="rounded-xl">
                Coba Lagi
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-center px-6">
              <Inbox className="w-10 h-10 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">Belum ada pengajuan</p>
              <p className="text-xs text-slate-500 max-w-md">
                {statusFilter === "PENDING"
                  ? "Tidak ada pengajuan yang menunggu validasi saat ini."
                  : "Pengajuan dari mahasiswa akan muncul di sini."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-white/45 hover:bg-white/45">
                    <TableHead className="font-black text-slate-600">Mahasiswa</TableHead>
                    <TableHead className="font-black text-slate-600">Kelas</TableHead>
                    <TableHead className="font-black text-slate-600">Jenis</TableHead>
                    <TableHead className="font-black text-slate-600">Tanggal</TableHead>
                    <TableHead className="font-black text-slate-600">Lampiran</TableHead>
                    <TableHead className="font-black text-slate-600">Status</TableHead>
                    <TableHead className="font-black text-slate-600 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id} className="hover:bg-white/40">
                      <TableCell>
                        <p className="font-bold text-slate-900 text-sm">
                          {item.mahasiswa?.name ?? "-"}
                        </p>
                        <p className="text-[11px] text-slate-500 font-semibold">
                          {item.mahasiswa?.nim ?? "-"}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-semibold text-slate-800">
                          {item.kelas?.nama ?? "-"}
                        </p>
                        <p className="text-[11px] text-slate-500 font-semibold">
                          {item.kelas?.kode ?? "-"}
                        </p>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-bold text-slate-700">
                          {JENIS_LABEL[item.jenis]}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-semibold text-slate-700">
                          {formatRentang(item)}
                        </span>
                      </TableCell>
                      <TableCell>
                        {item.hasFile ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-800">
                            <Paperclip className="w-3.5 h-3.5" />
                            Ada
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">-</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${STATUS_BADGE[item.status]}`}
                        >
                          {STATUS_LABEL[item.status]}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openDetail(item)}
                          className="rounded-xl bg-white/70 border-white/80"
                        >
                          {item.status === "PENDING" ? "Review" : "Detail"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </main>

      <AnimatePresence>
        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="glass-modal rounded-3xl shadow-2xl border border-white/80 w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-white/60 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 text-base truncate">
                      {selected.mahasiswa?.name ?? "Pengajuan Izin"}
                    </h3>
                    <p className="text-slate-500 text-xs font-semibold">
                      {selected.mahasiswa?.nim ?? "-"} • {selected.kelas?.nama ?? "-"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={closeDetail}
                  className="text-slate-400 hover:text-slate-600 transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${STATUS_BADGE[selected.status]}`}
                    >
                      {STATUS_LABEL[selected.status]}
                    </span>
                    <span className="inline-flex items-center text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-800 border border-sky-400/30">
                      {JENIS_LABEL[selected.jenis]}
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Tanggal Pengajuan
                    </p>
                    <p className="text-sm font-bold text-slate-900 mt-1">
                      {formatRentang(selected)}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Alasan
                    </p>
                    <p className="text-sm text-slate-700 mt-1 leading-relaxed whitespace-pre-wrap">
                      {selected.alasan}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Diajukan
                    </p>
                    <p className="text-sm font-semibold text-slate-700 mt-1">
                      {formatWaktu(selected.createdAt)}
                    </p>
                  </div>

                  {selected.status === "PENDING" && (
                    <div>
                      <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                        Catatan untuk Mahasiswa
                      </label>
                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        rows={3}
                        placeholder="Contoh: Surat dokter kurang jelas, mohon unggah ulang."
                        className="mt-1.5 w-full rounded-xl border border-white/80 bg-white/70 px-3 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-sky-300 resize-none"
                      />
                    </div>
                  )}

                  {selected.status !== "PENDING" && (
                    <div className="rounded-xl bg-white/55 border border-white/70 p-3">
                      <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                        Diproses oleh
                      </p>
                      <p className="text-sm font-bold text-slate-800 mt-0.5">
                        {selected.reviewedBy ?? "-"}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {formatWaktu(selected.reviewedAt)}
                      </p>
                      {selected.catatanDosen && (
                        <p className="text-xs text-slate-700 mt-2 italic">
                          “{selected.catatanDosen}”
                        </p>
                      )}
                    </div>
                  )}

                  {reviewError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50/80 border border-rose-200 px-3 py-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <p className="text-xs font-semibold text-rose-800">{reviewError}</p>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Lampiran
                  </p>
                  <div className="rounded-2xl bg-white/55 border border-white/70 min-h-52 flex items-center justify-center overflow-hidden">
                    {!selected.hasFile ? (
                      <div className="text-center px-6 py-10">
                        <Paperclip className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-500 mt-2">
                          Tidak ada lampiran.
                        </p>
                      </div>
                    ) : fileLoading ? (
                      <div className="text-center py-10">
                        <div className="w-8 h-8 rounded-full border-3 border-sky-500 border-t-transparent animate-spin mx-auto" />
                        <p className="text-xs font-semibold text-slate-500 mt-2">
                          Memuat lampiran...
                        </p>
                      </div>
                    ) : fileError ? (
                      <div className="text-center px-6 py-10">
                        <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                        <p className="text-xs font-semibold text-rose-700 mt-2">{fileError}</p>
                      </div>
                    ) : fileUrl && fileMime?.startsWith("image/") ? (
                      <img
                        src={fileUrl}
                        alt={selected.fileName ?? "Lampiran"}
                        className="w-full h-full max-h-[420px] object-contain"
                      />
                    ) : fileUrl ? (
                      <iframe
                        src={fileUrl}
                        title={selected.fileName ?? "Lampiran"}
                        className="w-full h-[420px]"
                      />
                    ) : null}
                  </div>
                  {selected.fileName && (
                    <p className="text-[11px] font-semibold text-slate-500 mt-1.5 truncate">
                      {selected.fileName}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-white/60 bg-white/25 flex flex-col sm:flex-row gap-2 sm:justify-end shrink-0">
                <Button
                  variant="outline"
                  onClick={closeDetail}
                  disabled={reviewing}
                  className="rounded-xl bg-white/60 border-white/80"
                >
                  Tutup
                </Button>
                {selected.status === "PENDING" && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => handleReview("REJECTED")}
                      disabled={reviewing}
                      className="rounded-xl bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 gap-2"
                    >
                      <X className="w-4 h-4" />
                      Tolak
                    </Button>
                    <Button
                      onClick={() => handleReview("APPROVED")}
                      disabled={reviewing}
                      className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white gap-2"
                    >
                      <Check className="w-4 h-4" />
                      {reviewing ? "Memproses..." : "Setujui"}
                    </Button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
