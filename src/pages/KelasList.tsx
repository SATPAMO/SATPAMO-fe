import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";
import { AdminSidebar } from "../components/AdminSidebar";
import { TopHeaderBar } from "../components/TopHeaderBar";
import { ManajemenKelasSection } from "../components/ManajemenKelasSection";
import { getActiveLocationLabel } from "../lib/formatters";
import type { KelasItem } from "../lib/api";

export function KelasList() {
  const [kelasList, setKelasList] = useState<KelasItem[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const navigate = useNavigate();

  return (
    <div
      className="min-h-screen flex text-slate-800 relative overflow-hidden satpamo-page-bg font-sans"
      style={{
        background:
          "linear-gradient(160deg, #e0f2fe 0%, #bae6fd 25%, #cfe9f8 50%, #e0ecf8 75%, #f0f7ff 100%)",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* Decorative ambient blobs */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/3 w-72 h-72 bg-blue-100/30 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-sky-200/20 rounded-full blur-3xl" />

      <AdminSidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 overflow-y-auto no-scrollbar px-7 py-5 relative z-10 flex flex-col gap-5 w-full min-w-0">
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
          locationLabel={getActiveLocationLabel(kelasList)}
          isRefreshing={isRefreshing}
          onRefresh={() => setRefreshKey((k) => k + 1)}
          refreshTitle="Perbarui Daftar Kelas"
        />

        <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="hover:text-slate-800 transition-colors flex items-center gap-1"
          >
            <span>Beranda</span>
          </button>
          <span>&gt;</span>
          <span className="text-slate-800 font-bold">Manajemen Kelas</span>
        </div>

        <ManajemenKelasSection
          key={refreshKey}
          onClassesLoaded={setKelasList}
          onLoadingChange={setIsRefreshing}
        />
      </main>
    </div>
  );
}
