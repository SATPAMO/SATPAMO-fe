import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Radio,
  Calendar,
  CalendarDays,
  BarChart2,
  Inbox,
  Users,
  Settings,
  HelpCircle,
  LogOut,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AccountAvatar } from "./AccountAvatar";

export interface AdminSidebarProps {
  /** Optional widget rendered below navigation (e.g. Mode Radar GPS on Live Monitoring). */
  extraSection?: ReactNode;
  /** Custom handler for "Bantuan SATPAMO". When omitted, opens a built-in help modal. */
  onHelpClick?: () => void;
  /** Optional subtitle below username (defaults to dosen email). */
  profileSubtitle?: string;
  /** Controlled mobile drawer visibility (uses hidden lg:flex on desktop when provided). */
  mobileOpen?: boolean;
  /** Callback to close the mobile drawer. */
  onCloseMobile?: () => void;
}

interface SidebarNavItem {
  label: string;
  path: string;
  icon: typeof Radio;
  isActive: (pathname: string) => boolean;
}

const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  {
    label: "Live Monitoring",
    path: "/",
    icon: Radio,
    isActive: (p) => p === "/",
  },
  {
    label: "Jadwal Sesi",
    path: "/jadwal-sesi",
    icon: Calendar,
    isActive: (p) => p === "/jadwal-sesi" || p === "/jadwal",
  },
  {
    label: "Manajemen Jadwal",
    path: "/manajemen-jadwal",
    icon: CalendarDays,
    isActive: (p) =>
      p === "/manajemen-jadwal" ||
      p === "/manajemen" ||
      p === "/kelas" ||
      p.startsWith("/kelas/"),
  },
  {
    label: "Statistik Kelas",
    path: "/statistik-kelas",
    icon: BarChart2,
    isActive: (p) => p === "/statistik-kelas" || p === "/statistik",
  },
  {
    label: "Pengajuan Izin",
    path: "/pengajuan-izin",
    icon: Inbox,
    isActive: (p) => p.startsWith("/pengajuan-izin"),
  },
  {
    label: "Data Mahasiswa",
    path: "/mahasiswa",
    icon: Users,
    isActive: (p) => p === "/mahasiswa" || p === "/data-mahasiswa",
  },
  {
    label: "Pengaturan Kuota",
    path: "/pengaturan-kuota",
    icon: Settings,
    isActive: (p) => p === "/pengaturan-kuota" || p === "/pengaturan",
  },
];

export function AdminSidebar({
  extraSection,
  onHelpClick,
  profileSubtitle,
  mobileOpen,
  onCloseMobile,
}: AdminSidebarProps) {
  const { dosen, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [showDefaultHelp, setShowDefaultHelp] = useState(false);

  const hasMobileDrawer = typeof mobileOpen === "boolean" && Boolean(onCloseMobile);

  const handleNavigate = (path: string) => {
    onCloseMobile?.();
    navigate(path);
  };

  const handleHelp = () => {
    onCloseMobile?.();
    if (onHelpClick) {
      onHelpClick();
    } else {
      setShowDefaultHelp(true);
    }
  };

  const handleLogout = () => {
    onCloseMobile?.();
    logout();
    navigate("/login", { replace: true });
  };

  const renderNavAndFooter = (isMobile: boolean) => (
    <>
      <div className="flex items-center gap-3 bg-white/50 border border-white/60 rounded-2xl px-3 py-2.5">
        <AccountAvatar />
        <div className="min-w-0">
          <p className="text-slate-900 text-xs font-black leading-tight truncate">
            {dosen?.username ?? "Dosen"}
          </p>
          <p className="text-slate-500 text-[10px] font-bold truncate">
            {profileSubtitle ?? dosen?.email ?? "-"}
          </p>
        </div>
      </div>

      <nav className="flex flex-col gap-1.5 flex-1 mt-2 overflow-y-auto no-scrollbar">
        {SIDEBAR_NAV_ITEMS.map((item) => {
          const active = item.isActive(location.pathname);
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNavigate(item.path)}
              className={`flex items-center gap-3 px-3 ${
                isMobile ? "py-3" : "py-2.5"
              } rounded-xl text-sm font-semibold transition-all text-left ${
                active
                  ? "bg-white/85 text-sky-800 font-extrabold shadow-sm border border-white/90"
                  : "text-slate-700 hover:bg-white/40 hover:text-slate-950 font-semibold"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {active && (
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 ring-2 ring-sky-200 shrink-0" />
              )}
            </button>
          );
        })}
      </nav>

      {!isMobile && extraSection}

      <div className="flex flex-col gap-1 border-t border-slate-200/50 pt-3">
        <button
          type="button"
          onClick={handleHelp}
          className={`flex items-center gap-2 text-slate-800 hover:text-black text-xs px-2 ${
            isMobile ? "py-2.5" : "py-2"
          } rounded-lg hover:bg-white/20 transition-all font-semibold`}
        >
          <HelpCircle className="w-4 h-4" />
          Bantuan SATPAMO
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className={`flex items-center gap-2 text-red-500 hover:text-red-700 text-xs px-2 ${
            isMobile ? "py-2.5" : "py-2"
          } rounded-lg hover:bg-red-50/50 transition-all font-bold`}
        >
          <LogOut className="w-4 h-4" />
          Keluar
        </button>
      </div>
    </>
  );

  return (
    <>
      <aside
        className={`${
          hasMobileDrawer ? "hidden lg:flex" : "flex"
        } w-60 shrink-0 flex-col py-6 px-4 gap-4 sidebar-glass z-10`}
      >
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

        {renderNavAndFooter(false)}
      </aside>

      {hasMobileDrawer && (
        <AnimatePresence>
          {mobileOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm"
                onClick={onCloseMobile}
              />
              <motion.aside
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="relative w-72 max-w-[85vw] h-full flex flex-col py-6 px-4 gap-4 z-10 sidebar-glass"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.88) 0%, rgba(224,242,254,0.88) 100%)",
                  boxShadow: "4px 0 24px rgba(56,189,248,0.15)",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl glass-panel p-1 border border-white/80 shadow-xs flex items-center justify-center shrink-0">
                      <img
                        src="/logo-transparent.png"
                        alt="SATPAMO Logo"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div>
                      <h1 className="text-xl font-black text-sky-600 tracking-tight leading-none">
                        SATPAMO
                      </h1>
                      <p className="text-slate-500 text-[10px] font-black tracking-widest mt-0.5 uppercase">
                        ADMIN PANEL
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    className="p-2 text-slate-800 hover:text-black rounded-xl hover:bg-white/40"
                    aria-label="Tutup Menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {renderNavAndFooter(true)}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>
      )}

      <AnimatePresence>
        {showDefaultHelp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-modal rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-white/80 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sky-700 font-black text-base">
                  <HelpCircle className="w-5 h-5" />
                  <span>Pusat Bantuan SATPAMO</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDefaultHelp(false)}
                  className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-white/40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Gunakan menu <strong>Manajemen Jadwal</strong> dan tombol{" "}
                <strong>Tambah Kelas</strong> untuk membuat serta mengelola kelas dan jadwal
                perkuliahan.
              </p>
              <p className="text-xs font-semibold text-sky-800 bg-sky-50/80 border border-sky-200/70 rounded-xl px-3 py-2">
                Dukungan teknis: satpamo-support@ac.id
              </p>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
