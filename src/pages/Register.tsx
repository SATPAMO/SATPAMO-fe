import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, UserPlus, BookOpen, CheckCircle2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { authApi } from "../lib/api";

export function Register() {
  // Dosen fields
  const [username, setUsername] = useState("");
  const [dosenEmail, setDosenEmail] = useState("");
  const [dosenPassword, setDosenPassword] = useState("");
  const [showDosenPass, setShowDosenPass] = useState(false);

  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  const handleSubmitDosen = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await authApi.register(username, dosenEmail, dosenPassword);
      if (res.success) {
        setSuccess(true);
        setTimeout(() => navigate("/login"), 2000);
      } else {
        const firstError = (res as any).errors?.[0]?.msg;
        setError(firstError || res.message || "Pendaftaran gagal. Coba lagi.");
      }
    } catch {
      setError("Tidak dapat terhubung ke server. Pastikan backend berjalan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md"
      >
        {/* Branding */}
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 15 }}
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 mb-4"
          >
            <UserPlus className="w-8 h-8 text-primary" />
          </motion.div>
          <h1 className="text-2xl font-bold text-gray-900">Daftar Akun Dosen</h1>
          <p className="text-sm text-gray-500 mt-1">Daftarkan akun dosen baru untuk mengelola kelas & presensi</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-[0_8px_30px_rgb(0,0,0,0.06)] p-8">
          {success ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-6"
            >
              <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7 text-green-600" />
              </div>
              <p className="font-semibold text-gray-900">Pendaftaran berhasil!</p>
              <p className="text-sm text-gray-500 mt-1">Mengarahkan ke halaman login...</p>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmitDosen} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="dosen-username" className="text-gray-700">Username</Label>
                <Input
                  id="dosen-username"
                  type="text"
                  placeholder="Pilih username (min. 3 karakter)"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="border-gray-300 focus-visible:ring-primary"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dosen-email" className="text-gray-700">Email</Label>
                <Input
                  id="dosen-email"
                  type="email"
                  placeholder="Masukkan email Anda"
                  value={dosenEmail}
                  onChange={(e) => setDosenEmail(e.target.value)}
                  required
                  className="border-gray-300 focus-visible:ring-primary"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dosen-password" className="text-gray-700">Password</Label>
                <div className="relative">
                  <Input
                    id="dosen-password"
                    type={showDosenPass ? "text" : "password"}
                    placeholder="Buat password (min. 6 karakter)"
                    value={dosenPassword}
                    onChange={(e) => setDosenPassword(e.target.value)}
                    required
                    className="border-gray-300 focus-visible:ring-primary pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDosenPass(!showDosenPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {showDosenPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                >
                  {error}
                </motion.p>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full gap-2 shadow-lg shadow-primary/20"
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
                    Daftar Sebagai Dosen
                  </>
                )}
              </Button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-gray-100 text-center">
            <p className="text-sm text-gray-500">
              Sudah punya akun?{" "}
              <Link to="/login" className="text-primary font-medium hover:underline">
                Masuk
              </Link>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}