/**
 * api.ts - Centralized API client untuk sama-fe
 * Semua request ke backend disalurkan melalui sini.
 * JWT token otomatis disertakan dari localStorage.
 */

const BASE_URL = "/api";

// --- Types ------------------------------------------------------------------

export interface AttendanceVerification {
  location: {
    isSessionActive: boolean;
    isGeofenceActive: boolean;
    isValid: boolean;
    distance: number;
    centerLat: number;
    centerLon: number;
    maxRadius: number;
    ruangan: string | null;
    reason: string;
  };
  ai: AiVerificationResult;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: { msg: string; path: string }[];
  verification?: AttendanceVerification;
  /** Kode kesalahan mesin, mis. INVALID_REGISTRATION_CODE. */
  code?: string;
}

export interface DosenUser {
  id: string;
  username: string;
  email: string;
  role: "ADMIN" | "DOSEN";
  createdAt: string;
}

export interface MahasiswaSimple {
  id: string;
  nim: string;
  name: string;
  jurusan: string;
  semester: number;
}

/** Baris tabel manajemen mahasiswa (GET /mahasiswa). */
export interface MahasiswaListRow extends MahasiswaSimple {
  email: string | null;
  createdAt: string;
  /** Diaktivasi = password sudah dibuat. Email saja tidak cukup. */
  isActivated: boolean;
  emailVerifiedAt: string | null;
}

/** Satu baris yang gagal diproses saat import data mahasiswa. */
export interface ImportRowError {
  nim: string;
  reason: string;
}

export interface AiVerificationResult {
  verdict: "VERIFIED" | "SUSPICIOUS" | "REJECTED" | "PENDING_REVIEW";
  isRealPerson: boolean;
  isFaceClear: boolean;
  spoofDetected: boolean;
  confidence: number;
  environment: string;
  reason: string;
}

export interface AttendanceRecord {
  id: string;
  mahasiswaId: string;
  kelasId?: string | null;
  kelas?: { id: string; kode: string; nama: string } | null;
  nim: string;
  name: string;
  jurusan: string;
  semester: number;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: "PRESENT" | "LATE" | "ABSENT" | "IZIN" | "SAKIT";
  pertemuanKe?: number | null;
  notes: string | null;
  photo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  isLocationValid?: boolean;
  aiVerification?: AiVerificationResult | null;
}

export interface AttendanceStats {
  date: string;
  total: number;
  present: number;
  late: number;
  absent: number;
  izin: number;
  notRecorded: number;
}

export interface GeofenceSessionWindow {
  status: "NO_SCHEDULE" | "BEFORE" | "OPEN" | "CLOSED";
  hari: string;
  nowMinutes: number;
  startMinutes: number | null;
  endMinutes: number | null;
}

export interface GeofenceSession {
  isActive: boolean;
  sessionOpen: boolean;
  latitude: number;
  longitude: number;
  radius: number;
  ruangan: string;
  kelasId: string;
  pertemuanKe?: number;
  updatedAt: string;
  pin?: string | null;
  qrNonce?: string | null;
  qrTimestamp?: number | null;
  qrIntervalSeconds?: number;
  closedAutomatically?: boolean;
  closedAt?: string | null;
  sessionWindow?: GeofenceSessionWindow | null;
}

export interface AiInsight {
  summary: string;
  overallRate: number;
  insights: {
    type: "warning" | "info" | "critical" | "positive";
    title: string;
    description: string;
  }[];
  recommendations: string[];
  riskStudents: {
    count: number;
    threshold: string;
    anonIds: string[];
  };
  generatedAt: string;
}

// --- Core fetch wrapper ------------------------------------------------------

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = localStorage.getItem("sama_token");
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data: ApiResponse<T> = await response.json();

  if (response.status === 401) {
    localStorage.removeItem("sama_token");
    localStorage.removeItem("sama_user");
    if (window.location.pathname !== "/login") {
      window.location.href = "/login";
    }
  }

  return data;
}

// --- Auth API ----------------------------------------------------------------

export const authApi = {
  login: (email: string, password: string) =>
    request<{ dosen: DosenUser; token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  register: (username: string, email: string, password: string, registrationCode: string) =>
    request<{ dosen: DosenUser; token: string }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password, registrationCode }),
    }),

  /** Verifikasi kepemilikan email lewat token dari tautan aktivasi. */
  verifyEmail: (token: string) =>
    request<{ email: string; verified?: boolean }>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),

  /** Kirim ulang tautan verifikasi untuk akun yang sudah aktivasi tapi belum verifikasi. */
  resendVerification: (nim: string, password: string) =>
    request<{ email: string; emailVerification: string; devVerificationUrl?: string }>(
      "/auth/resend-verification",
      { method: "POST", body: JSON.stringify({ nim, password }) }
    ),

  me: () => request<{ dosen: DosenUser }>("/auth/me"),
};

function buildQueryString(params?: Record<string, unknown>): string {
  if (!params) return "";
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "" && v !== "undefined"
  );
  if (entries.length === 0) return "";
  return "?" + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

// --- Attendance API ----------------------------------------------------------

export const attendanceApi = {
  getAll: (params?: {
    date?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    search?: string;
    kelasId?: string;
    /** Filter riwayat satu mahasiswa. */
    mahasiswaId?: string;
    all?: boolean | string;
    page?: number;
    limit?: number;
  }) => {
    return request<AttendanceRecord[]>(`/attendance${buildQueryString(params)}`);
  },

  getStats: (date?: string) => {
    const qs = date && date !== "undefined" ? `?date=${date}` : "";
    return request<AttendanceStats>(`/attendance/stats${qs}`);
  },

  checkIn: (data: {
    mahasiswaId: string;
    photo: string;
    latitude: number;
    longitude: number;
    kelasId?: string;
    pertemuanKe?: number;
    notes?: string;
    accuracy?: number;
    deviceTimestamp?: string;
    isMocked?: boolean;
  }) =>
    request<AttendanceRecord>("/attendance/check-in", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  create: (data: {
    mahasiswaId: string;
    date: string;
    status: string;
    kelasId?: string;
    pertemuanKe?: number;
    checkIn?: string;
    checkOut?: string;
    notes?: string;
  }) =>
    request<AttendanceRecord>("/attendance", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  update: (id: string, data: Partial<AttendanceRecord>) =>
    request<AttendanceRecord>(`/attendance/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  getActiveGeofence: (kelasId?: string) =>
    request<GeofenceSession>(`/attendance/session/geofence${kelasId ? `?kelasId=${kelasId}` : ""}`),

  updateGeofenceSession: (data: {
    isActive?: boolean;
    sessionOpen?: boolean;
    radius?: number;
    latitude?: number;
    longitude?: number;
    ruangan?: string;
    kelasId?: string;
    pin?: string;
    qrNonce?: string;
    qrTimestamp?: number;
    kelasNama?: string;
    pertemuanKe?: number;
  }) =>
    request<GeofenceSession>("/attendance/session/geofence", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};

// --- Mahasiswa API -----------------------------------------------------------

export const mahasiswaApi = {  getPublicList: () =>
    request<MahasiswaSimple[]>("/mahasiswa/public"),

  /** Tambah satu mahasiswa ke database master tanpa import file. */
  create: (data: { nim: string; name: string; jurusan: string; semester: number }) =>
    request<MahasiswaSimple>("/mahasiswa", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  /**
   * Import mahasiswa ke database master tanpa mendaftarkan ke kelas.
   * Kolom `email` sengaja tidak dikirim: email pribadi hanya diisi
   * mahasiswa sendiri di aplikasi mobile.
   */
  importCsv: (students: { nim: string; name: string; jurusan: string; semester: number }[]) =>
    request<{ inserted: number; updated: number; errors: ImportRowError[] }>('/mahasiswa/import-csv', {
      method: 'POST',
      body: JSON.stringify({ students }),
    }),

  /** Import mahasiswa dari file .xlsx / .xls / .csv (multipart field 'file'). */
  importFile: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ inserted: number; updated: number; errors: ImportRowError[] }>(
      "/mahasiswa/import-file",
      { method: "POST", body: formData }
    );
  },

  getAll: (params?: { search?: string; jurusan?: string; semester?: string }) => {
    return request<MahasiswaListRow[]>(`/mahasiswa${buildQueryString(params)}`);
  },
};

// --- Notification API --------------------------------------------------------

export interface NotificationItem {
  id: string;
  mahasiswaId: string;
  kelasId?: string | null;
  sender: string;
  title: string;
  categoryTag: string;
  body: string;
  type: "SISTEM" | "DOSEN";
  timeSchedule?: string | null;
  classMode?: string | null;
  roomLocation?: string | null;
  actionLabel?: string | null;
  actionUrl?: string | null;
  avatarInitials?: string | null;
  isRead: boolean;
  createdAt: string;
}

export const notificationApi = {
  getAll: (params?: { kelasId?: string; mahasiswaId?: string }) =>
    request<NotificationItem[]>(`/notifications${buildQueryString(params)}`),

  markAllRead: (mahasiswaId: string) =>
    request<{ updatedCount: number }>("/notifications/read-all", {
      method: "PATCH",
      body: JSON.stringify({ mahasiswaId }),
    }),

  send: (data: {
    kelasId?: string;
    mahasiswaId?: string;
    title: string;
    body: string;
    categoryTag?: string;
    type?: "SISTEM" | "DOSEN";
    timeSchedule?: string;
    classMode?: string;
    roomLocation?: string;
    actionLabel?: string;
    actionUrl?: string;
  }) =>
    request<{ sentCount?: number }>("/notifications", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};

// --- AI API ------------------------------------------------------------------

export const aiApi = {
  analyze: (startDate: string, endDate: string, reportType = "weekly") =>
    request<{
      analysis: AiInsight;
      period: { startDate: string; endDate: string };
      totalRecords: number;
    }>("/ai/analyze", {
      method: "POST",
      body: JSON.stringify({ startDate, endDate, reportType }),
    }),

  dailySummary: (date?: string) =>
    request<{ date: string; stats: AttendanceStats; summary: string }>(
      "/ai/summary",
      { method: "POST", body: JSON.stringify({ date }) }
    ),
};


export type HariType = "SENIN" | "SELASA" | "RABU" | "KAMIS" | "JUMAT" | "SABTU" | "MINGGU";

export interface JadwalItem {
  id: string | number;
  kelasId?: string;
  hari: HariType;
  jamMulai: string;
  jamSelesai: string;
  ruangan?: string | null;
  isActive?: boolean;
}

export interface JadwalInput {
  hari: string;
  jamMulai: string;
  jamSelesai: string;
  ruangan?: string;
}

export interface MataKuliahItem {
  id: string;
  kode: string;
  nama: string;
  sks: number;
  jurusan?: string | null;
  semester?: number | null;
  totalKelas?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MataKuliahPayload {
  kode: string;
  nama: string;
  sks?: number;
  jurusan?: string;
  semester?: number | null;
}

export interface KelasCreatePayload {
  kode: string;
  nama?: string;
  deskripsi?: string;
  dosenId?: string;
  mataKuliahId?: string;
  jadwals?: JadwalInput[];
}

export interface KelasUpdatePayload {
  kode?: string;
  nama?: string;
  deskripsi?: string;
  mataKuliahId?: string | null;
}

export interface KelasItem {
  id: string;
  dosenId: string;
  kode: string;
  nama: string;
  deskripsi?: string | null;
  semester?: string;
  tahunAjaran?: string;
  isActive?: boolean;
  mataKuliah?: MataKuliahItem | null;
  createdAt: string;
  updatedAt?: string;
  jadwal?: JadwalItem[];
  jadwals?: JadwalItem[];
  dosen?: {
    id: string;
    username: string;
    email: string;
  };
  totalMahasiswa?: number;
  totalPresensi?: number;
  _count?: {
    mahasiswas?: number;
    attendances?: number;
    mahasiswa?: number;
    jadwal?: number;
    presensi?: number;
  };
}

export interface EnrolledMahasiswa {
  id: string;
  nim: string;
  name: string;
  email?: string | null;
  jurusan: string;
  semester: number;
  enrolledAt: string;
  hadirCount?: number;
  latestStatus?: string;
  attendanceStats?: {
    present: number;
    late: number;
    absent: number;
    izin: number;
    sakit: number;
    total: number;
  };
}

export interface LatestAttendanceRecord {
  id?: string | null;
  mahasiswaId: string;
  nim: string;
  name: string;
  jurusan: string;
  semester: number;
  attendanceId: string | null;
  status: string;
  checkIn: string | null;
  photo: string | null;
  notes: string | null;
  isLocationValid?: boolean;
  pertemuanKe?: number;
}

export interface LatestAttendanceData {
  date: string;
  pertemuanKe: number;
  stats: {
    total: number;
    present: number;
    late: number;
    absent: number;
    izin: number;
    sakit: number;
    notRecorded: number;
  };
  records: LatestAttendanceRecord[];
}

export interface KelasDetail extends KelasItem {
  mahasiswa: EnrolledMahasiswa[];
  mahasiswaList?: EnrolledMahasiswa[];
  jadwal: JadwalItem[];
  jadwals: JadwalItem[];
  totalMahasiswa: number;
  totalPresensi: number;
  latestAttendance?: LatestAttendanceData | null;
}

export type NilaiHuruf = "A" | "A-" | "B+" | "B" | "B-" | "C+" | "C" | "D" | "E";

export interface KelasNilaiRow {
  mahasiswaId: string;
  nim: string;
  name: string;
  nilai: NilaiHuruf | null;
  catatan: string | null;
  updatedAt: string | null;
}

export interface ClassAttendanceStudent {
  id?: string | number;
  mahasiswaId?: string;
  nim: string;
  name: string;
  jurusan?: string;
  semester?: number;
  time?: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: string;
  photo?: string | null;
  hasPhoto?: boolean;
  notes?: string | null;
  location?: { lat: number; lng: number };
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  isLocationValid?: boolean;
  verification?: AttendanceVerification;
  aiVerification?: AiVerificationResult | null;
  pertemuanKe?: number;
}

export interface ClassAttendanceResponse {
  date: string;
  kelas: KelasItem;
  jadwal?: JadwalItem | null;
  pertemuanKe: number;
  stats?: {
    total: number;
    present: number;
    late: number;
    absent: number;
    izin: number;
    sakit: number;
    notRecorded: number;
  };
  students: ClassAttendanceStudent[];
  data?: ClassAttendanceStudent[];
}

export interface AttendanceFeedItem {
  id: string;
  mahasiswaId: string;
  nim: string | null;
  name: string;
  checkIn: string | null;
  status: string;
  distance: number | null;
  isLocationValid: boolean;
  hasPhoto: boolean;
}

export interface AttendanceFeedResponse {
  date: string;
  pertemuanKe: number | null;
  feed: AttendanceFeedItem[];
}

export const matakuliahApi = {
  getAll: async (params?: { search?: string; jurusan?: string; semester?: number }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.jurusan) qs.set("jurusan", params.jurusan);
    if (params?.semester) qs.set("semester", String(params.semester));
    return request<MataKuliahItem[]>(`/matakuliah${qs.toString() ? "?" + qs.toString() : ""}`);
  },
  create: async (data: MataKuliahPayload) =>
    request<MataKuliahItem>("/matakuliah", { method: "POST", body: JSON.stringify(data) }),
  update: async (id: number | string, data: MataKuliahPayload) =>
    request<MataKuliahItem>(`/matakuliah/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: async (id: number | string) =>
    request(`/matakuliah/${id}`, { method: "DELETE" }),
};

export const kelasApi = {
  getAll: async () => request<KelasItem[]>("/kelas"),
  getById: async (id: number | string) => request<KelasDetail>(`/kelas/${id}`),
  create: async (data: KelasCreatePayload) => request<KelasItem>("/kelas", { method: "POST", body: JSON.stringify(data) }),
  update: async (id: number | string, data: KelasUpdatePayload) => request<KelasItem>(`/kelas/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: async (id: number | string) => request(`/kelas/${id}`, { method: "DELETE" }),
  
  // Jadwal
  addJadwal: async (kelasId: number | string, data: JadwalInput) =>
    request<JadwalItem>(`/kelas/${kelasId}/jadwal`, { method: "POST", body: JSON.stringify(data) }),
  deleteJadwal: async (kelasId: number | string, jadwalId: number | string) => request(`/kelas/${kelasId}/jadwal/${jadwalId}`, { method: "DELETE" }),
  
  // Mahasiswa
  addMahasiswa: async (kelasId: number | string, data: { nim: string; name?: string; mahasiswaId?: string }) => 
    request(`/kelas/${kelasId}/mahasiswa`, { method: "POST", body: JSON.stringify(data) }),
  
  addMahasiswaBulk: async (kelasId: number | string, nims: string[]) =>
    request<{
      totalAdded: number;
      added: { nim: string; name: string }[];
      alreadyEnrolled: { nim: string; name: string }[];
      notFound: string[];
    }>(`/kelas/${kelasId}/mahasiswa/bulk`, {
      method: "POST",
      body: JSON.stringify({ nims }),
    }),

  removeMahasiswa: async (kelasId: number | string, mahasiswaIdOrNim: string) => 
    request(`/kelas/${kelasId}/mahasiswa/${mahasiswaIdOrNim}`, { method: "DELETE" }),
  
  // Kehadiran (Attendance)
  getClassAttendance: async (kelasId: number | string, params?: { date?: string; pertemuanKe?: number; jadwalId?: number }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.pertemuanKe) qs.set("pertemuanKe", String(params.pertemuanKe));
    if (params?.jadwalId) qs.set("jadwalId", String(params.jadwalId));
    return request<ClassAttendanceResponse>(`/kelas/${kelasId}/attendance${qs.toString() ? "?" + qs.toString() : ""}`);
  },

  /** Feed aktivitas presensi sesi berjalan (hanya yang sudah check-in, tanpa base64 foto). */
  getAttendanceFeed: async (
    kelasId: number | string,
    params?: { date?: string; pertemuanKe?: number; limit?: number }
  ) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set("date", params.date);
    if (params?.pertemuanKe) qs.set("pertemuanKe", String(params.pertemuanKe));
    if (params?.limit) qs.set("limit", String(params.limit));
    return request<AttendanceFeedResponse>(`/kelas/${kelasId}/attendance/feed${qs.toString() ? "?" + qs.toString() : ""}`);
  },

  /** Foto bukti presensi diambil on-demand agar payload polling tetap ringan. */
  getAttendancePhoto: async (kelasId: number | string, attendanceId: string) =>
    request<{ photo: string | null }>(`/kelas/${kelasId}/attendance/${attendanceId}/photo`),
  
  importMahasiswaCsv: async (kelasId: number | string, students: { nim: string; name: string; jurusan: string; semester: number }[]) =>
    request<{ imported: number; updated: number; enrolled: number; alreadyEnrolled: number; errors: ImportRowError[] }>(`/kelas/${kelasId}/mahasiswa/import-csv`, {
      method: 'POST',
      body: JSON.stringify({ students }),
    }),

  /**
   * Import kelas + jadwal + mahasiswa dari file .xlsx/.xls/.csv.
   * Email aktivasi tidak pernah dikirim dari sini: mahasiswa mengaktifkan
   * akunnya sendiri lewat aplikasi mobile.
   */
  importFile: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{
      totalRows: number;
      classesProcessed: number;
      classesCreated: number;
      classesUpdated: number;
      schedulesCreated: number;
      studentsCreated: number;
      studentsUpdated: number;
      studentsEnrolled: number;
      alreadyEnrolled: number;
      errors: { kode?: string; jadwal?: string; reason: string; type?: string }[];
    }>("/kelas/import-file", {
      method: "POST",
      body: formData,
    });
  },

  recordClassAttendance: async (kelasId: number | string, data: {
    date?: string;
    pertemuanKe?: number;
    records?: { mahasiswaId?: string; nim?: string; status: string; notes?: string }[];
    mahasiswaId?: string;
    status?: string;
    notes?: string;
  }) => 
    request(`/kelas/${kelasId}/attendance`, { method: "POST", body: JSON.stringify(data) }),

  getStatistik: async (kelasId: number | string) =>
    request<KelasStatistik>(`/kelas/${kelasId}/statistik`),

  /** Daftar nilai huruf seluruh mahasiswa di kelas (khusus dosen pengampu). */
  getNilai: async (kelasId: number | string) =>
    request<KelasNilaiRow[]>(`/kelas/${kelasId}/nilai`),

  /** Simpan/perbarui nilai huruf. `nilai: null` menghapus nilai mahasiswa tersebut. */
  saveNilai: async (
    kelasId: number | string,
    records: { mahasiswaId?: string; nim?: string; nilai: string | null; catatan?: string }[]
  ) =>
    request<{ saved: unknown[]; skipped: unknown[] }>(`/kelas/${kelasId}/nilai`, {
      method: "POST",
      body: JSON.stringify({ records }),
    }),
};

// --- Statistik Kelas ---------------------------------------------------------

export type LateConversionPolicy = "ALPHA" | "TOLERANSI" | "MANUAL";

export interface PengaturanKuota {
  kelasId: string;
  minAttendancePercent: number;
  toleranceMinutes: number;
  lateConversionPolicy: LateConversionPolicy;
  maxAlphaSessions: number;
  suratDokterMaxDays: number;
  notifyCritical: boolean;
  notifyWaliBaak: boolean;
  geofenceRadius: number;
  geofenceLatitude: number;
  geofenceLongitude: number;
  qrIntervalSeconds: number;
  deviceFingerprinting: boolean;
  updatedBy?: string | null;
  updatedAt?: string;
}

export type PengaturanKuotaInput = Partial<Omit<PengaturanKuota, "kelasId" | "updatedBy" | "updatedAt">>;

export interface PengaturanKuotaAuditItem {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface StatistikSession {
  key: string;
  urutan: number;
  date: string;
  pertemuanKe: number | null;
  present: number;
  late: number;
  absent: number;
  izin: number;
  sakit: number;
  total: number;
  percent: number;
}

export interface StatistikDistributionItem {
  status: "PRESENT" | "LATE" | "IZIN" | "SAKIT" | "ABSENT";
  label: string;
  count: number;
  percent: number;
}

export interface StatistikStudent {
  id: string;
  nim: string;
  name: string;
  total: number;
  present: number;
  late: number;
  absent: number;
  izin: number;
  sakit: number;
  attended: number;
  percent: number;
  onTimePercent: number;
  atRisk: boolean;
  absentRecordIds: string[];
}

export interface KelasStatistik {
  kelas: {
    id: string;
    kode: string;
    nama: string;
    dosen?: { id: string; username: string; email: string } | null;
    jadwals: JadwalItem[];
  };
  pengaturan: {
    minAttendancePercent: number;
    toleranceMinutes: number;
    lateConversionPolicy: LateConversionPolicy;
    geofenceRadius: number;
    geofenceLatitude: number;
    geofenceLongitude: number;
    maxAlphaSessions: number;
    qrIntervalSeconds: number;
  };
  summary: {
    totalStudents: number;
    studentsWithData: number;
    totalSessions: number;
    totalRecords: number;
    present: number;
    late: number;
    izin: number;
    sakit: number;
    absent: number;
    avgAttendancePercent: number;
    avgOnTimePercent: number;
    atRiskCount: number;
    criticalCount: number;
    perfectCount: number;
    locationCompliancePercent: number;
    locationValidCount: number;
    locationTotalCount: number;
  };
  sessions: StatistikSession[];
  distribution: StatistikDistributionItem[];
  students: StatistikStudent[];
}

// --- Pengaturan Kuota API ----------------------------------------------------

export const pengaturanApi = {
  get: async (kelasId: string) =>
    request<PengaturanKuota>(`/pengaturan/kuota?kelasId=${encodeURIComponent(kelasId)}`),

  save: async (kelasId: string, data: PengaturanKuotaInput) =>
    request<PengaturanKuota>(`/pengaturan/kuota?kelasId=${encodeURIComponent(kelasId)}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  reset: async (kelasId: string) =>
    request<PengaturanKuota>(`/pengaturan/kuota/reset?kelasId=${encodeURIComponent(kelasId)}`, {
      method: "POST",
    }),

  getAudit: async (kelasId: string, limit = 5) =>
    request<PengaturanKuotaAuditItem[]>(
      `/pengaturan/kuota/audit?kelasId=${encodeURIComponent(kelasId)}&limit=${limit}`
    ),
};




// --- Pengajuan Izin API ------------------------------------------------------

export type JenisPengajuanIzin = "IZIN" | "SAKIT" | "CUTI";
export type StatusPengajuanIzin = "PENDING" | "APPROVED" | "REJECTED";

export interface PengajuanIzinItem {
  id: string;
  mahasiswaId: string;
  kelasId: string;
  jenis: JenisPengajuanIzin;
  status: StatusPengajuanIzin;
  tanggalMulai: string;
  tanggalSelesai: string;
  alasan: string;
  catatanDosen: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  fileName: string | null;
  fileMime: string | null;
  hasFile: boolean;
  createdAt: string;
  updatedAt: string;
  mahasiswa?: {
    id: string;
    nim: string;
    name: string;
    jurusan: string;
    semester: number;
  };
  kelas?: {
    id: string;
    kode: string;
    nama: string;
  };
}

export interface PengajuanIzinCounts {
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
}

export const pengajuanIzinApi = {
  list: (params?: { status?: string; search?: string; kelasId?: string }) =>
    request<PengajuanIzinItem[]>(`/pengajuan-izin${buildQueryString(params)}`) as Promise<
      ApiResponse<PengajuanIzinItem[]> & { counts?: PengajuanIzinCounts }
    >,

  review: (
    id: string,
    data: { status: "APPROVED" | "REJECTED"; catatanDosen?: string }
  ) =>
    request<PengajuanIzinItem>(`/pengajuan-izin/${id}/review`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  /** Ambil lampiran sebagai blob karena endpoint file membutuhkan Bearer token. */
  getFile: async (id: string): Promise<Blob> => {
    const token = localStorage.getItem("sama_token");
    const response = await fetch(`${BASE_URL}/pengajuan-izin/${id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error("Lampiran tidak dapat dimuat.");
    }
    return response.blob();
  },
};
