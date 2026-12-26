"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter(); // Inisialisasi perutean Next.js
  const [isUjiOpen, setIsUjiOpen] = useState(true);

  const isActive = (path) => pathname === path;

  const activeClass =
    "flex items-center w-full p-3 rounded-lg text-left transition-all font-semibold text-sm bg-blue-600 text-white shadow-md";
  const inactiveClass =
    "flex items-center w-full p-3 rounded-lg text-left transition-all font-semibold text-sm hover:bg-slate-800 text-slate-400";

  // 1. Logika Navigasi Keyboard (Pengganti dari script.js lama)
  useEffect(() => {
    const routes = [
      "/pengumpulan",
      "/evaluasi",
      "/registrasi",
      "/identifikasi",
      "/logging",
    ];

    const handleKeyDown = (e) => {
      // Abaikan jika pengguna sedang mengetik di input, textarea, atau select
      const targetTag = e.target.tagName.toLowerCase();
      if (
        targetTag === "input" ||
        targetTag === "textarea" ||
        targetTag === "select"
      ) {
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); // Mencegah layar menggulung

        const currentIndex = routes.indexOf(pathname);
        if (currentIndex === -1) return;

        let nextIndex;
        if (e.key === "ArrowDown") {
          nextIndex = (currentIndex + 1) % routes.length;
        } else {
          nextIndex = (currentIndex - 1 + routes.length) % routes.length;
        }

        // Pindah rute secara otomatis
        router.push(routes[nextIndex]);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pathname, router]);

  // 2. Logika Logout Presisi
  const handleLogout = () => {
    // Arahkan kembali ke halaman Login (Rute Root '/')
    router.push("/");
  };

  return (
    <aside className="w-64 bg-slate-900 text-white flex flex-col h-full shrink-0">
      {/* BAGIAN HEADER LOGO */}
      <div className="p-6 border-b border-slate-800/50 flex items-center space-x-3">
        <div className="w-10 h-10 rounded-xl bg-linear-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/30 shrink-0">
          <i className="fas fa-fingerprint text-white text-xl"></i>
        </div>
        <div>
          <h1 className="text-base font-black tracking-widest text-transparent bg-clip-text bg-linear-to-r from-blue-100 to-blue-400 uppercase">
            SNN
          </h1>
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">
            Sistem Identifikasi
          </p>
        </div>
      </div>

      {/* BAGIAN NAVIGASI */}
      <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
        {/* Menghapus .replace agar warna kembali ke bawaan inactiveClass (text-slate-400) */}
        <Link
          href="/pengumpulan"
          className={isActive("/pengumpulan") ? activeClass : inactiveClass}
        >
          <i className="fas fa-folder-plus mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
          Pengumpulan Dataset
        </Link>

        <div className="space-y-1 mt-4">
          {/* Mengubah text-slate-300 menjadi text-slate-400 agar seragam, dan menambah hover:text-white */}
          <button
            onClick={() => setIsUjiOpen(!isUjiOpen)}
            className="flex items-center justify-between w-full p-3 rounded-lg text-left transition-all font-semibold text-sm hover:bg-slate-800 hover:text-white text-slate-400 cursor-pointer"
          >
            <span className="flex items-center">
              <i className="fas fa-vials mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
              Pengambilan Data Uji
            </span>
            <i
              className={`fas fa-chevron-up text-xs transition-transform duration-300 ${isUjiOpen ? "rotate-0" : "rotate-180"}`}
            ></i>
          </button>

          <div
            className={`pl-4 mt-1 space-y-2 overflow-hidden transition-all duration-300 ease-in-out ${isUjiOpen ? "max-h-125 opacity-100" : "max-h-0 opacity-0"}`}
          >
            <Link
              href="/evaluasi"
              className={isActive("/evaluasi") ? activeClass : inactiveClass}
            >
              <i className="fas fa-chart-pie mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
              Evaluasi Sistem
            </Link>

            <Link
              href="/registrasi"
              className={isActive("/registrasi") ? activeClass : inactiveClass}
            >
              <i className="fas fa-user-plus mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
              Registrasi Pengguna
            </Link>

            <Link
              href="/identifikasi"
              className={
                isActive("/identifikasi") ? activeClass : inactiveClass
              }
            >
              <i className="fas fa-fingerprint mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
              Identifikasi Real-Time
            </Link>

            <Link
              href="/logging"
              className={isActive("/logging") ? activeClass : inactiveClass}
            >
              <i className="fas fa-database mr-3 w-5 opacity-70 text-xs text-center"></i>{" "}
              Data Logging
            </Link>
          </div>
        </div>
      </nav>

      {/* BAGIAN FOOTER LOGOUT */}
      <div className="p-6 border-t border-slate-800">
        <button
          onClick={handleLogout}
          className="w-full py-2 bg-slate-800 text-slate-400 rounded-lg text-[11px] font-bold hover:text-white transition-all flex items-center justify-center mb-6 border border-slate-700 cursor-pointer"
        >
          <i className="fas fa-sign-out-alt mr-2 text-[10px]"></i> LOGOUT
        </button>
        <div className="text-[10px] text-slate-500 text-center leading-relaxed">
          SKRIPSI 2025/2026
          <br />
          <span className="font-bold text-slate-400 uppercase tracking-tighter">
            Andika Febriyansyah
          </span>
        </div>
      </div>
    </aside>
  );
}
