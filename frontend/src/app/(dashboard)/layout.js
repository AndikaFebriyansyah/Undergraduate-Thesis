"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar"; // Mengimpor komponen navigasi samping

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const [sensorConnected, setSensorConnected] = useState(false);

  // 1. Logika Dinamis Judul Halaman
  // 1. Logika Dinamis Judul Halaman (Format Istilah Asing)
  let pageTitle = <span className="italic">Dashboard</span>;

  if (pathname === "/pengumpulan") {
    pageTitle = (
      <>
        Pengumpulan <span className="italic">Dataset</span>
      </>
    );
  }
  if (pathname === "/evaluasi") {
    pageTitle = "Evaluasi Sistem";
  }
  if (pathname === "/registrasi") {
    pageTitle = "Registrasi Pengguna";
  }
  if (pathname === "/identifikasi") {
    pageTitle = (
      <>
        Identifikasi <span className="italic">Real-Time</span>
      </>
    );
  }
  if (pathname === "/logging") {
    pageTitle = <span className="italic">Data Logging</span>;
  }
  // 2. Logika Pengecekan Status Sensor (Berjalan di latar belakang)
  useEffect(() => {
    const checkSensor = async () => {
      try {
        const res = await fetch("http://localhost:8000/api/sensor-status");
        const data = await res.json();
        setSensorConnected(data.connected);
      } catch (err) {
        setSensorConnected(false); // Jika FastAPI mati, status menjadi terputus
      }
    };

    checkSensor();
    const intervalId = setInterval(checkSensor, 2000); // Cek setiap 2 detik
    return () => clearInterval(intervalId);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden">
      {/* SISI KIRI: Komponen Sidebar */}
      <Sidebar />

      {/* SISI KANAN: Header dan Konten Halaman */}
      <main className="flex-1 flex flex-col overflow-hidden bg-slate-50">
        {/* BAGIAN ATAS: Header Biru */}
        <header className="bg-[#1e3a8a] border-b border-blue-900 p-4 flex justify-between items-center px-8 shadow-md z-10 text-white">
          <h2 className="text-[18px] font-heading font-black uppercase tracking-widest text-white leading-relaxed">
            {pageTitle}
          </h2>

          <div className="flex items-center space-x-6">
            {/* Indikator Status Sensor */}
            <div className="flex items-center space-x-2 border-r pr-6 border-blue-800">
              {sensorConnected ? (
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 text-[10px] font-black rounded-lg flex items-center border border-emerald-500/30 shadow-sm transition-colors duration-300">
                  <i className="fas fa-link mr-2 animate-pulse text-[14px]"></i>{" "}
                  SENSOR TERSAMBUNG
                </span>
              ) : (
                <span className="px-3 py-1 bg-rose-500/20 text-rose-400 text-[10px] font-black rounded-lg flex items-center border border-rose-500/30 shadow-sm transition-colors duration-300">
                  <i className="fas fa-unlink mr-2 text-[14px]"></i> SENSOR
                  TERPUTUS
                </span>
              )}
            </div>

            {/* Profil Administrator */}
            <div className="flex items-center space-x-3">
              <div className="text-right">
                <p className="text-[10px] font-black text-blue-200 uppercase tracking-widest italic leading-none mb-1">
                  Administrator
                </p>
                <p className="text-xs font-black text-white leading-none">
                  Andika Febriyansyah
                </p>
              </div>
              <div className="w-9 h-9 rounded-xl bg-blue-700 border border-blue-600 flex items-center justify-center text-blue-100 shadow-sm">
                <i className="fas fa-user-tie text-sm"></i>
              </div>
            </div>
          </div>
        </header>

        {/* BAGIAN BAWAH: Area Konten Dinamis */}
        <div className="flex-1 overflow-y-auto p-6 lg:p-8">
          {/* Variabel {children} ini akan digantikan otomatis oleh isi file page.js (evaluasi/registrasi/dll) yang sedang dibuka */}
          {children}
        </div>
      </main>
    </div>
  );
}
