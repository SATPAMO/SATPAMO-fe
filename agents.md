# AGENTS.md

Web dashboard Dosen & Admin SATPAMO Presensi (React 19 + TypeScript + Vite + Tailwind CSS v4). Backend Express :3001.

## Stack
- Framework: React 19 (`react`, `react-dom`), Vite 8.x (`vite`).
- Language: TypeScript (Strict mode enabled, `~6.0.2`).
- Routing: React Router 7 (`react-router-dom`).
- Styling: Tailwind CSS v4 (`@tailwindcss/postcss`, `clsx`, `tailwind-merge`).
- UI & Motion: `lucide-react` (icons), `framer-motion` (animations).
- Scripts: `npm run dev` (vite), `npm run build` (tsc -b && vite build), `npm run lint` (eslint .).
- Jangan tambah package baru tanpa konfirmasi eksplisit.

## Struktur
- `src/pages/`: Halaman dashboard web dosen (`AttendanceDashboard`, `KelasList`, `KelasDetail`, `Login`, dll).
- `src/components/`: Komponen UI modular (`DynamicQrDisplay`, card, modal dialog).
- `src/context/`: Global state (`AuthContext.tsx`).
- `src/lib/`: API client REST (`api.ts`), helper utility, types.

## Aturan Kerja
- Portal web KHUSUS Dosen/Admin. Registrasi/aktivasi akun mahasiswa ditangani di aplikasi mobile.
- TypeScript strict: sediakan interface/type eksplisit, hindari tipe `any`.
- Komponen fungsional dengan hooks (`useCallback`, `useMemo` saat optimasi re-render/interval).
- Endpoint HTTP terpusat di `src/lib/api.ts`, jangan panggil `fetch` sembarangan di komponen.
- Fix hanya yang diminta, dilarang refactor file lain tanpa instruksi.
- Respons: 1-2 kalimat padat, direct to the point, tanpa penjelasan bertele-tele.

## Verifikasi
- Jalankan `npm run build` atau `npm run lint` untuk memastikan zero type/lint errors sebelum selesai.

## antislop
- Gunakan skill `antislop` (+ `-ui`, `-code`) untuk UI/copy/komentar. Langsung pakai tanpa tanya.
