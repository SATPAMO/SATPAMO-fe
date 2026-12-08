import { useState, useEffect } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mail,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  UserCheck,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { authApi } from "../lib/api";

export function AktivasiAkun() {
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get("token");
  const navigate = useNavigate();

  // Mode: 'verify-token' bila URL membawa token, 'request-link' bila tanpa token
  // atau dosen/mahasiswa memilih minta tautan baru.
  const [forceRequestLink, setForceRequestLink] = useState(false);
  const mode: "verify-token" | "request-link" =
    tokenParam && !forceRequestLink ? "verify-token" : "request-link";

  // --- State Request Link (Input NIM) ---
  const [nimInput, setNimInput] = useState("");
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [requestSuccess, setRequestSuccess] = useState<{
    nim: string;
    email: string;
    devActivationUrl?: string;
  } | null>(null);

  // --- State Token Verification ---
  // Hasil verifikasi disimpan bersama token asalnya, sehingga status "loading"
  // bisa diturunkan saat render tanpa setState sinkron di dalam effect.
  const [verified, setVerified] = useState<{
    token: string;
    student: {
      id: string;
      nim: string;
      name: string;
      email: string | null;
      jurusan: string;
      semester: number;
    };
  } | null>(null);
  const [verifyError, setVerifyError] = useState<{
    token: string;
    message: string;
  } | null>(null);

  const verifying =
    !!tokenParam &&
    verified?.token !== tokenParam &&
    verifyError?.token !== tokenParam;
  const verifiedStudent =
    verified && verified.token === tokenParam ? verified.student : null;
  const tokenError =
    verifyError && verifyError.token === tokenParam ? verifyError.message : "";

  // --- State Password Creation ---
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [activateLoading, setActivateLoading] = useState(false);
  const [activateError, setActivateError] = useState("");
  const [activationDone, setActivationDone] = useState(false);

  // Verifikasi token jika terdapat token di query URL
  useEffect(() => {
    if (!tokenParam) return;

    let cancelled = false;

    authApi
      .verifyActivationToken(tokenParam)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data) {
          setVerified({ token: tokenParam, student: res.data });
        } else {
          setVerifyError({
            token: tokenParam,
            message:
              res.message ||
              "Tautan aktivasi tidak valid atau telah kedaluwarsa.",
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setVerifyError({
          token: tokenParam,
          message:
            err instanceof Error
              ? err.message
              : "Gagal memverifikasi token aktivasi. Periksa koneksi backend.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [tokenParam]);

  // Handle pengiriman link aktivasi via NIM
  const handleRequestActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nimInput.trim()) {
      setRequestError("Silakan masukkan NIM Anda.");
      return;
    }

    setRequestError("");
    setRequestLoading(true);

    try {
      const res = await authApi.requestActivation(nimInput.trim());
      if (res.success && res.data) {
        setRequestSuccess({
          nim: res.data.nim,
          email: res.data.email,
          devActivationUrl: res.data.devActivationUrl,
        });
      } else {
        setRequestError(
          res.message || "Gagal memproses permintaan aktivasi akun."
        );
      }
    } catch (err: unknown) {
      setRequestError(
        err instanceof Error ? err.message : "Tidak dapat terhubung ke server akademik."
      );
    } finally {
      setRequestLoading(false);
    }
  };

  // Handle simpan password baru
  const handleActivateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivateError("");

    if (!tokenParam) {
      setActivateError("Token aktivasi tidak ditemukan.");
      return;
    }

    if (newPassword.length < 6) {
      setActivateError("Password minimal harus 6 karakter.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setActivateError("Konfirmasi password tidak cocok.");
      return;
    }

    setActivateLoading(true);

    try {
      const res = await authApi.activate(tokenParam, newPassword);
      if (res.success) {
        setActivationDone(true);
      } else {
        setActivateError(
          res.message || "Gagal mengaktifkan akun. Silakan coba kembali."
        );
      }
    } catch (err: unknown) {
      setActivateError(
        err instanceof Error ? err.message : "Terjadi kendala saat menghubungi server."
      );
    } finally {
      setActivateLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-slate-800 relative overflow-hidden satpamo-page-bg flex items-center justify-center p-4">
      {/* Decorative ambient blobs */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="w-full max-w-lg relative z-10"
      >
        {/* Header Logo */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-18 h-18 rounded-3xl glass-panel p-2 border border-white/80 shadow-lg shadow-sky-500/15 mb-3">
            <img
              src="/logo-transparent.png"
              alt="SATPAMO Logo"
              className="w-full h-full object-contain drop-shadow-md"
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            SATPAMO
          </h1>
          <p className="text-sm text-slate-600 mt-1 font-medium">
            Sistem Absensi Mahasiswa &bull; Aktivasi Akun
          </p>
        </div>

        {/* Card Kontainer Utama */}
        <div className="auth-card-glass rounded-3xl p-6 sm:p-8">
          <AnimatePresence mode="wait">
            {/* 1. SUKSES AKTIVASI */}
            {activationDone ? (
              <motion.div
                key="done"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="text-center py-4 space-y-4"
              >
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Akun Berhasil Diaktifkan!
                  </h2>
                  <p className="text-sm text-gray-600 mt-2 leading-relaxed">
                    Password Anda telah berhasil disimpan. Anda kini dapat login ke
                    portal dan aplikasi presensi SAMA menggunakan NIM atau Email
                    Anda.
                  </p>
                </div>

                <div className="pt-4">
                  <Button
                    onClick={() => navigate("/login")}
                    className="w-full gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-md shadow-sky-500/20 rounded-xl font-bold py-2.5"
                  >
                    Masuk ke Akun Sekarang
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              </motion.div>
            ) : mode === "verify-token" ? (
              /* 2. MODE FORM PASSWORD (TOKEN DARI EMAIL) */
              <motion.div
                key="verify"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-5"
              >
                {verifying ? (
                  <div className="py-12 text-center space-y-3">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent" />
                    <p className="text-sm text-gray-600 font-medium">
                      Memverifikasi tautan aktivasi Anda...
                    </p>
                  </div>
                ) : tokenError ? (
                  <div className="space-y-4">
                    <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-700">
                      <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                      <div className="text-sm leading-relaxed">
                        <p className="font-semibold">Tautan Tidak Valid</p>
                        <p className="mt-1">{tokenError}</p>
                      </div>
                    </div>

                    <p className="text-xs text-gray-500 text-center">
                      Tautan aktivasi berlaku selama 24 jam. Jika sudah kedaluwarsa,
                      Anda dapat meminta tautan baru dengan NIM Anda.
                    </p>

                    <Button
                      variant="outline"
                      onClick={() => setForceRequestLink(true)}
                      className="w-full"
                    >
                      Minta Tautan Aktivasi Baru
                    </Button>
                  </div>
                ) : verifiedStudent ? (
                  <form onSubmit={handleActivateAccount} className="space-y-5">
                    {/* Badge Info Mahasiswa */}
                    <div className="p-4 bg-blue-50/70 border border-blue-100 rounded-xl">
                      <div className="flex items-center gap-2 text-blue-800 font-semibold text-sm mb-1">
                        <UserCheck className="w-4 h-4" />
                        Data Mahasiswa Terverifikasi
                      </div>
                      <div className="text-xs text-gray-600 space-y-0.5 mt-2">
                        <p>
                          <span className="font-medium text-gray-700">Nama:</span>{" "}
                          {verifiedStudent.name}
                        </p>
                        <p>
                          <span className="font-medium text-gray-700">NIM:</span>{" "}
                          {verifiedStudent.nim}
                        </p>
                        <p>
                          <span className="font-medium text-gray-700">Jurusan:</span>{" "}
                          {verifiedStudent.jurusan} (Sem {verifiedStudent.semester})
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-gray-900">
                        Buat Password Baru
                      </h3>
                      <p className="text-xs text-gray-500">
                        Tentukan password yang aman untuk mengakses akun perkuliahan Anda.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="new-pass" className="text-gray-700 text-sm">
                        Password Baru
                      </Label>
                      <div className="relative">
                        <Input
                          id="new-pass"
                          type={showPassword ? "text" : "password"}
                          placeholder="Minimal 6 karakter"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          required
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="confirm-pass" className="text-gray-700 text-sm">
                        Ulangi Password
                      </Label>
                      <Input
                        id="confirm-pass"
                        type={showPassword ? "text" : "password"}
                        placeholder="Ketik ulang password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                      />
                    </div>

                    {activateError && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3"
                      >
                        {activateError}
                      </motion.div>
                    )}

                    <Button
                      type="submit"
                      disabled={activateLoading}
                      className="w-full gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-md shadow-sky-500/20 rounded-xl font-bold py-2.5"
                    >
                      {activateLoading ? (
                        <span className="flex items-center gap-2">
                          <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                          Menyimpan...
                        </span>
                      ) : (
                        <>
                          <KeyRound className="w-4 h-4" />
                          Aktifkan Akun Saya
                        </>
                      )}
                    </Button>
                  </form>
                ) : null}
              </motion.div>
            ) : (
              /* 3. MODE MINTA TAUTAN AKTIVASI (INPUT NIM) */
              <motion.div
                key="request"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-5"
              >
                {requestSuccess ? (
                  <div className="space-y-4 py-2">
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 text-emerald-800">
                      <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5 text-emerald-600" />
                      <div className="text-sm leading-relaxed">
                        <p className="font-semibold text-emerald-900">
                          Tautan Telah Dikirim!
                        </p>
                        <p className="mt-1">
                          Kami telah mengirimkan tautan aktivasi ke email terdaftar{" "}
                          <strong className="font-semibold text-emerald-950">
                            {requestSuccess.email}
                          </strong>
                          .
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-gray-500 leading-relaxed">
                      Silakan buka Gmail Anda, lalu periksa kotak masuk atau folder{" "}
                      <strong>Spam</strong>. Klik tautan di dalam email tersebut untuk
                      membuat password.
                    </p>

                    {/* Jika running mode simulasi lokal */}
                    {requestSuccess.devActivationUrl && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 space-y-2">
                        <p className="font-semibold flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" /> Mode Simulasi Lokal
                        </p>
                        <p>
                          Karena SMTP berjalan dalam mode simulasi, Anda dapat langsung
                          membuka tautan berikut:
                        </p>
                        <a
                          href={requestSuccess.devActivationUrl}
                          className="inline-flex items-center gap-1 text-blue-600 font-semibold underline break-all"
                        >
                          Buka Tautan Aktivasi Sekarang
                          <ExternalLink className="w-3 h-3 flex-shrink-0" />
                        </a>
                      </div>
                    )}

                    <div className="pt-2 flex flex-col gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setRequestSuccess(null);
                          setNimInput("");
                        }}
                        className="w-full text-xs"
                      >
                        Kirim Ulang ke NIM Lain
                      </Button>
                      <Link
                        to="/login"
                        className="text-center text-xs text-gray-500 hover:text-gray-800 transition-colors"
                      >
                        Kembali ke Halaman Login
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleRequestActivation} className="space-y-5">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-gray-900">
                        Kirim Tautan Aktivasi ke Gmail
                      </h3>
                      <p className="text-xs text-gray-500 leading-relaxed">
                        Data mahasiswa yang diimpor oleh dosen melalui jadwal belum
                        memiliki password. Masukkan NIM Anda untuk mengaktifkan akun.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="nim-req" className="text-gray-700 text-sm">
                        Nomor Induk Mahasiswa (NIM)
                      </Label>
                      <Input
                        id="nim-req"
                        type="text"
                        placeholder="Contoh: 202401001"
                        value={nimInput}
                        onChange={(e) => setNimInput(e.target.value)}
                        required
                        className="focus-visible:ring-blue-500"
                      />
                    </div>

                    {requestError && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3"
                      >
                        {requestError}
                      </motion.div>
                    )}

                    <Button
                      type="submit"
                      disabled={requestLoading}
                      className="w-full gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-md shadow-sky-500/20 rounded-xl font-bold py-2.5"
                    >
                      {requestLoading ? (
                        <span className="flex items-center gap-2">
                          <span className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                          Memproses...
                        </span>
                      ) : (
                        <>
                          <Mail className="w-4 h-4" />
                          Kirim Tautan ke Gmail
                        </>
                      )}
                    </Button>

                    <div className="text-center pt-2">
                      <Link
                        to="/login"
                        className="text-xs text-gray-500 hover:text-blue-600 transition-colors"
                      >
                        Sudah punya password? <strong>Masuk di sini</strong>
                      </Link>
                    </div>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer info */}
        <p className="text-center text-xs text-gray-400 mt-6">
          © {new Date().getFullYear()} SAMA Kampus — Sistem Absensi & Akademik
        </p>
      </motion.div>
    </div>
  );
}

