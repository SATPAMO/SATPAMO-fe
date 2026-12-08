import type { JadwalItem, KelasItem } from "./api";

const HARI_MAP = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"] as const;

function timeToMinutes(timeStr?: string | null): number {
  if (!timeStr) return 0;
  const parts = timeStr.trim().replace(".", ":").split(":");
  return parseInt(parts[0] || "0", 10) * 60 + parseInt(parts[1] || "0", 10);
}

/** Initials for circular account avatar (matches Live Monitoring). */
export function getInitials(name?: string | null): string {
  if (!name?.trim()) return "YK";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Location pill text: "Ruang X: Nama Kelas (Kelas KODE)" */
export function formatLocationLabel(
  room?: string | null,
  className?: string | null,
  classCode?: string | null
): string | null {
  if (!className && !room) return null;
  const roomPart = room?.trim() || "Ruang";
  const namePart = className?.trim() || "Kelas";
  const code = classCode?.trim();
  if (!code) return `${roomPart}: ${namePart}`;
  const codePart = code.startsWith("Kelas") ? code : `Kelas ${code}`;
  return `${roomPart}: ${namePart} (${codePart})`;
}

/**
 * Deteksi sesi perkuliahan yang terjadwal pada hari ini (prioritas: sedang berlangsung -> akan datang -> pertama hari ini).
 * Mengembalikan null jika tidak ada jadwal sama sekali hari ini.
 */
export function findActiveSessionToday(
  classes: KelasItem[],
  referenceDate: Date = new Date()
): { kelas: KelasItem; jadwal: JadwalItem } | null {
  if (classes.length === 0) return null;

  const todayDayName = HARI_MAP[referenceDate.getDay()];
  const currentMinutes = referenceDate.getHours() * 60 + referenceDate.getMinutes();

  const todaySessions: { kelas: KelasItem; jadwal: JadwalItem }[] = [];
  for (const kelas of classes) {
    for (const jadwal of kelas.jadwals || kelas.jadwal || []) {
      if (jadwal.hari?.toUpperCase() === todayDayName) {
        todaySessions.push({ kelas, jadwal });
      }
    }
  }

  if (todaySessions.length === 0) return null;

  todaySessions.sort(
    (a, b) => timeToMinutes(a.jadwal.jamMulai) - timeToMinutes(b.jadwal.jamMulai)
  );

  // 1. Sesi yang sedang berlangsung tepat pada jamnya
  const exactOngoing = todaySessions.find((s) => {
    const startMin = timeToMinutes(s.jadwal.jamMulai);
    const endMin = timeToMinutes(s.jadwal.jamSelesai);
    return startMin > 0 && endMin > 0 && currentMinutes >= startMin && currentMinutes <= endMin;
  });
  if (exactOngoing) return exactOngoing;

  // 2. Sesi dalam rentang toleransi +/- 30 menit
  const nearOngoing = todaySessions.find((s) => {
    const startMin = timeToMinutes(s.jadwal.jamMulai);
    const endMin = timeToMinutes(s.jadwal.jamSelesai);
    return (
      startMin > 0 &&
      endMin > 0 &&
      currentMinutes >= startMin - 30 &&
      currentMinutes <= endMin + 30
    );
  });
  if (nearOngoing) return nearOngoing;

  // 3. Sesi berikutnya hari ini
  const upcoming = todaySessions.find((s) => timeToMinutes(s.jadwal.jamMulai) > currentMinutes);
  if (upcoming) return upcoming;

  // 4. Sesi pertama hari ini
  return todaySessions[0];
}

export const NO_ACTIVE_SESSION_LABEL = "Tidak ada sesi hari ini";

/** Label lokasi konsisten untuk TopHeaderBar di seluruh halaman berdasarkan sesi aktif hari ini. */
export function getActiveLocationLabel(
  classes: KelasItem[],
  referenceDate: Date = new Date()
): string {
  const session = findActiveSessionToday(classes, referenceDate);
  if (!session) return NO_ACTIVE_SESSION_LABEL;
  return (
    formatLocationLabel(session.jadwal.ruangan, session.kelas.nama, session.kelas.kode) ||
    NO_ACTIVE_SESSION_LABEL
  );
}
