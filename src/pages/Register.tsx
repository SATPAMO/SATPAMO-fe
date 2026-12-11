import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, BookOpen, CheckCircle2, KeyRound, Info } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { authApi } from "../lib/api";

export function Register() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [registrationCode, setRegistrationCode] = useState("");

  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await authApi.register(username, email, password, registrationCode.trim());
      if (res.success) {
        setSuccess(true);
        setTimeout(() => navigate("/login"), 2000);
      } else {
        const firstError = res.errors?.[0]?.msg;
        setError(firstError || res.message || "Pendaftaran gagal. Coba lagi.");
      }
    } catch {
      setError("Tidak dapat terhubung ke server. Pastikan backend berjalan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-slate-800 relative overflow-hidden satpamo-page-bg flex items-center justify-center p-4">
      {/* Decorative ambient blobs */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md relative z-10"
      >
        {/* Branding */}
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 15 }}
            className="inline-flex items-center justify-center w-20 h-20 rounded-3xl glass-panel p-2 border border-white/80 shadow-lg shadow-sky-500/15 mb-3"
          >
            <img
              src="/logo-transparent.png"
              alt="SATPAMO Logo"
              className="w-full h-full object-contain drop-shadow-md"
            />
          </motion.div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Buat Akun</h1>
          <p className="text-sm text-slate-600 mt-1 font-medium">SATPAMO &bull; Registrasi akun dosen</p>
        </div>

        {/* Card */}
        <div className="auth-card-glass rounded-3xl p-8">
          {success ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-6"
            >
              <div className="w-14 h-14 bg-emerald-100/80 rounded-full flex items-center justify-center mx-auto mb-4 border border-emerald-200">
                <CheckCircle2 className="w-7 h-7 text-emerald-600" />
              </div>
              <p className="font-bold text-slate-900 text-lg">Pendaftaran berhasil!</p>
              <p className="text-sm text-slate-600 mt-1 font-medium">Mengarahkan ke halaman login...</p>
            </motion.div>
          ) : (
            <motion.form
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
              onSubmit={handleSubmit}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="dosen-username" className="text-slate-700 font-semibold text-xs">Username</Label>
                <Input
                  id="dosen-username"
                  type="text"
                  placeholder="Pilih username (min. 3 karakter)"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="glass-input rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dosen-email" className="text-slate-700 font-semibold text-xs">Email</Label>
                <Input
                  id="dosen-email"
                  type="email"
                  placeholder="Masukkan email Anda"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="glass-input rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dosen-password" className="text-slate-700 font-semibold text-xs">Password</Label>
                <div className="relative">
                  <Input
                    id="dosen-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Buat password (min. 6 karakter)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="glass-input rounded-xl pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dosen-code" className="text-slate-700 font-semibold text-xs">Kode Akses Dosen</Label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    id="dosen-code"
                    type="text"
                    placeholder="Masukkan kode dari admin"
                    value={registrationCode}
                    onChange={(e) => setRegistrationCode(e.target.value)}
                    autoComplete="off"
                    required
                    className="glass-input rounded-xl pl-9"
                  />
                </div>
                <p className="flex gap-1.5 text-[11px] text-slate-500 font-medium leading-snug">
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-slate-400" />
                  <span>Kode diberikan admin atau dosen lain secara langsung. Tanpa kode, akun dosen tidak bisa dibuat.</span>
                </p>
              </div>

              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-sm text-rose-700 glass-warning rounded-xl px-3 py-2 font-medium"
                >
                  {error}
                </motion.p>
              )}

              <Button
                type="submit"
                className="w-full gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-md shadow-sky-500/20 rounded-xl font-bold py-2.5"
                disabled={loading}
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Mendaftarkan...
                  </span>
                ) : (
                  <>
                    <BookOpen className="w-4 h-4" />
                    Daftar sebagai Dosen
                  </>
                )}
              </Button>
            </motion.form>
          )}

          {!success && (
            <p className="text-center text-sm text-slate-600 mt-6 font-medium">
              Sudah punya akun?{" "}
              <Link to="/login" className="text-sky-600 font-bold hover:underline">
                Masuk
              </Link>
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
