import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { MailCheck, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { Button } from "../components/ui/button";
import { authApi } from "../lib/api";

type Status = "loading" | "success" | "error";

export function VerifikasiEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();

  const [status, setStatus] = useState<Status>(token ? "loading" : "error");
  const [message, setMessage] = useState(
    token ? "" : "Tautan verifikasi tidak memuat token. Buka kembali tautan dari email Anda."
  );

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    authApi
      .verifyEmail(token)
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setStatus("success");
          setMessage(res.message || "Email berhasil diverifikasi. Silakan login.");
        } else {
          setStatus("error");
          setMessage(res.message || "Tautan verifikasi tidak valid.");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatus("error");
        setMessage("Tidak dapat terhubung ke server. Coba lagi beberapa saat.");
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="min-h-screen text-slate-800 relative overflow-hidden satpamo-page-bg flex items-center justify-center p-4">
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="w-full max-w-md relative z-10"
      >
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl glass-panel p-2 border border-white/80 shadow-lg shadow-sky-500/15 mb-3">
            <img src="/logo-transparent.png" alt="SATPAMO Logo" className="w-full h-full object-contain drop-shadow-md" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Verifikasi Email</h1>
          <p className="text-sm text-slate-600 mt-1 font-medium">Konfirmasi kepemilikan email akun aktivasi Anda</p>
        </div>

        <div className="auth-card-glass rounded-3xl p-8 space-y-5">
          {status === "loading" && (
            <div className="flex flex-col items-center gap-3 py-4 text-slate-600">
              <Loader2 className="w-8 h-8 animate-spin text-sky-600" />
              <p className="text-sm font-medium">Memverifikasi tautan Anda...</p>
            </div>
          )}

          {status === "success" && (
            <>
              <div className="flex flex-col items-center gap-2 text-center">
                <MailCheck className="w-10 h-10 text-emerald-600" />
                <p className="text-sm font-semibold text-slate-800">{message}</p>
              </div>
              <Button
                onClick={() => navigate("/login")}
                className="w-full gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl font-bold py-2.5"
              >
                Ke Halaman Login
                <ArrowRight className="w-4 h-4" />
              </Button>
            </>
          )}

          {status === "error" && (
            <>
              <div className="flex items-start gap-2 glass-warning rounded-xl px-3 py-2.5">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <p className="text-sm text-rose-700 font-medium">{message}</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Jika tautan sudah kedaluwarsa, buka aplikasi SAMA, masuk dengan NIM dan password Anda, lalu minta
                tautan verifikasi baru. Anda juga bisa menghubungi dosen/admin.
              </p>
              <Button
                variant="outline"
                onClick={() => navigate("/login")}
                className="w-full rounded-xl font-semibold"
              >
                Kembali ke Login
              </Button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
