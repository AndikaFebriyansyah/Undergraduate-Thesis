"use client";

import { useState, useEffect, useRef } from "react";

export default function IdentifikasiPage() {
  // 1. Deklarasi State Input
  const [condition, setCondition] = useState("");
  const [scenario, setScenario] = useState("");

  // 2. Deklarasi State Status
  const [scanStatus, setScanStatus] = useState("idle");
  const [statusMessage, setStatusMessage] = useState("");

  // 3. Deklarasi State Hasil Komputasi dari Python
  const [resultData, setResultData] = useState({
    image_url: null,
    reg_image_url: null,
    snn_result_text: "--%",
    match_status: "MENUNGGU",
    internal_result_text: "--%",
    internal_status: "MENUNGGU",
    id_text: "-",
  });

  // ====================================================================
  // REFERENSI HARDWARE & AUDIO
  // ====================================================================
  const abortControllerRef = useRef(null);
  const seqTimeoutRef = useRef(null);
  const successAudioRef = useRef(null);
  const errorAudioRef = useRef(null);

  // Inisialisasi Audio Objek di sisi Klien (Mencegah SSR Error)
  // Inisialisasi Audio Objek di sisi Klien
  useEffect(() => {
    successAudioRef.current = new Audio("/sounds/success.mp3");
    errorAudioRef.current = new Audio("/sounds/Error.mp3");
  }, []);

  // Helper Pemutar Suara Paksa (Force Play)
  const playAudio = (type) => {
    if (type === "success" && successAudioRef.current) {
      successAudioRef.current.currentTime = 0;
      successAudioRef.current.play().catch(() => {});
    } else if (type === "error" && errorAudioRef.current) {
      errorAudioRef.current.currentTime = 0;
      errorAudioRef.current.play().catch(() => {});
    }
  };

  // ====================================================================
  // LISTENER: Memicu audio TEPAT pada saat antarmuka dirender
  // ====================================================================
  // Pemicu Suara SNN (T=0)
  useEffect(() => {
    if (resultData.match_status === "Diterima") {
      playAudio("success");
    } else if (resultData.match_status === "Ditolak") {
      playAudio("error");
    }
  }, [resultData.match_status]);

  // Pemicu Suara Internal AS608 (T=1.5s)
  useEffect(() => {
    if (resultData.internal_status === "Diterima") {
      playAudio("success");
    } else if (resultData.internal_status === "Ditolak") {
      playAudio("error");
    }
  }, [resultData.internal_status]);

  // Membersihkan memori (garbage collection) jika pengguna pindah halaman
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (seqTimeoutRef.current) clearTimeout(seqTimeoutRef.current);
      fetch("http://localhost:8000/api/cancel-scan", { method: "POST" }).catch(
        () => {},
      );
    };
  }, []);

  const handleIdentificationScan = async () => {
    // FASE 0: Validasi Input dengan Audio Error
    if (!condition || !scenario) {
      setScanStatus("error");
      setStatusMessage("MOHON PILIH KONDISI DAN SKENARIO TERLEBIH DAHULU!");
      playAudio("error");
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    // Reset UI ke mode Loading
    setScanStatus("scanning");
    setStatusMessage("MEMINDAI...");
    setResultData({
      image_url: null,
      reg_image_url: null,
      snn_result_text: "--%",
      match_status: "MEMPROSES",
      internal_result_text: "--%",
      internal_status: "MEMPROSES",
      id_text: "-",
    });

    try {
      const response = await fetch("http://localhost:8000/api/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condition: condition,
          scenario: scenario,
        }),
        signal: abortControllerRef.current.signal,
      });

      const data = await response.json();

      if (data.status === "success") {
        setScanStatus("success");
        setStatusMessage("");

        // ====================================================================
        // FASE 1: Menampilkan Hasil SNN (T=0)
        // Saat blok ini tereksekusi, useEffect [match_status] akan otomatis memicu audio
        // ====================================================================
        setResultData({
          image_url: data.image_url ? data.image_url : null,
          reg_image_url: data.reg_image_url
            ? `http://localhost:8000${data.reg_image_url}`
            : null,
          snn_result_text: data.snn_result_text || "--%",
          match_status: data.match_status,
          internal_result_text: "--%", // Internal tetap dalam state tunggu
          internal_status: "MEMPROSES", // Internal tetap dalam state tunggu
          id_text: data.id_text || "-",
        });

        // ====================================================================
        // FASE 2: Menampilkan Hasil Internal AS608 (T=1.5s)
        // Saat blok ini tereksekusi, useEffect [internal_status] akan otomatis memicu audio
        // ====================================================================
        seqTimeoutRef.current = setTimeout(() => {
          setResultData((prev) => ({
            ...prev,
            internal_result_text: data.internal_result_text || "--%",
            internal_status: data.internal_status,
          }));
        }, 500);
      } else {
        throw new Error(
          data.message || "Timeout. Tidak ada data masuk dari AS608.",
        );
      }
    } catch (error) {
      if (error.name === "AbortError") {
        console.log(
          "[SISTEM] Proses Identifikasi dibatalkan oleh pengguna (pindah halaman).",
        );
      } else {
        console.error("Identification Error:", error);
        setScanStatus("error");
        setStatusMessage(
          error.message
            ? error.message.toUpperCase()
            : "KONEKSI TERPUTUS / TIMEOUT",
        );
        setResultData((prev) => ({
          ...prev,
          match_status: "TIMEOUT",
          internal_status: "TIMEOUT",
        }));
        playAudio("error");
      }
    }
  };

  const getBadgeStyle = (status) => {
    if (status === "Diterima") return "border-green-500 text-green-600";
    if (status === "Ditolak" || status === "TIMEOUT")
      return "border-red-500 text-red-600";
    return "border-slate-200 text-slate-400";
  };

  const getDotStyle = (status) => {
    if (status === "Diterima") return "bg-green-500 animate-pulse";
    if (status === "Ditolak" || status === "TIMEOUT") return "bg-red-500";
    return "bg-slate-300";
  };

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-6 animate-[fadeInUp_0.4s_ease-out] h-full">
      {/* PANEL KONTROL ATAS */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm mb-8">
        <div className="flex flex-col md:flex-row gap-8 items-end justify-between">
          <div className="w-full md:flex-1 space-y-8 text-left">
            <label className="text-[12px] font-black uppercase tracking-widest text-slate-900">
              Kondisi Sidik Jari
            </label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-slate-700 text-sm focus:ring-4 focus:ring-blue-100 transition-all cursor-pointer"
            >
              <option value="">-- Pilih Kondisi --</option>
              <option value="Normal">Normal</option>
              <option value="Kering">Kering</option>
              <option value="Basah">Basah</option>
              <option value="Berminyak">Berminyak</option>
            </select>
          </div>

          <div className="w-full md:flex-1 space-y-2 text-left">
            <label className="text-[12px] font-black uppercase tracking-widest text-slate-900">
              Skenario Pengujian
            </label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-slate-700 text-sm focus:ring-4 focus:ring-blue-100 transition-all cursor-pointer"
            >
              <option value="">-- Pilih Skenario --</option>
              <option value="Genuine">Pengguna Terdaftar</option>
              <option value="Imposter">Pengguna Tidak Terdaftar</option>
            </select>
          </div>

          <div className="w-full md:w-auto">
            <p
              className={`text-[11px] font-black uppercase tracking-widest text-center px-4 w-full transition-all duration-300 mb-2 ${
                scanStatus === "error"
                  ? "text-rose-500 opacity-100"
                  : "text-slate-400 opacity-50"
              }`}
            >
              {statusMessage}
            </p>
            <button
              onClick={handleIdentificationScan}
              disabled={scanStatus === "scanning"}
              className={`w-full md:w-auto px-8 py-3.5 text-white rounded-xl font-black text-[13px] shadow-lg transition-all transform flex items-center justify-center tracking-widest uppercase ${
                scanStatus === "scanning"
                  ? "bg-slate-400 cursor-not-allowed"
                  : "bg-blue-600 shadow-blue-200 hover:bg-blue-700 active:scale-95"
              }`}
            >
              {scanStatus === "scanning" ? (
                <>
                  <i className="fas fa-sync fa-spin mr-3"></i> Letakkan Jari
                  Pada Sensor
                </>
              ) : (
                <>
                  <i className="fas fa-camera mr-3"></i> Identifikasi Sidik Jari
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* GRID KARTU HASIL (3 KOLOM) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {/* KARTU 1: DATA REGISTRASI */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col h-full relative">
          <div>
            <div className="mb-6 h-6 flex items-center justify-center">
              <p className="text-[12px] font-black text-slate-800 uppercase tracking-widest text-center">
                Data Registrasi Pengguna
              </p>
            </div>
            <div className="w-full aspect-square bg-slate-900 rounded-3xl border-8 border-black shadow-inner flex flex-col items-center justify-center text-slate-600 overflow-hidden relative transition-all">
              <i
                className={`fas fa-fingerprint text-9xl text-white transition-all ${
                  scanStatus === "scanning"
                    ? "animate-pulse opacity-50"
                    : "opacity-10"
                } ${resultData.reg_image_url ? "hidden" : ""}`}
              ></i>
              {resultData.reg_image_url && (
                <img
                  src={resultData.reg_image_url}
                  className="absolute inset-0 w-full h-full object-contain rounded-2xl"
                  alt="Registrasi"
                />
              )}
            </div>
          </div>
          <div className="flex-1 flex flex-col justify-end">
            <div
              className={`text-white px-6 py-3 mt-4 rounded-xl text-[12px] font-black uppercase tracking-widest text-center shadow-md transition-colors ${
                scanStatus === "error" ? "bg-red-600" : "bg-slate-800"
              }`}
            >
              {scanStatus === "idle"
                ? "BELUM ADA DATA"
                : scanStatus === "error"
                  ? "GAGAL / TIMEOUT"
                  : resultData.id_text}
            </div>
          </div>
        </div>

        {/* KARTU 2: ALGORITMA SNN */}
        <div className="bg-white p-6 rounded-3xl border-2 border-blue-500 shadow-lg shadow-blue-100 flex flex-col h-full relative">
          <div>
            <div className="mb-6 h-6 flex items-center justify-center">
              <p className="text-[12px] font-black text-blue-600 uppercase tracking-widest text-center">
                Algoritma A: SNN
              </p>
            </div>
            <div
              className={`w-full aspect-square bg-slate-900 rounded-3xl border-8 border-black shadow-inner flex flex-col items-center justify-center text-slate-600 overflow-hidden relative transition-all ${
                scanStatus === "scanning" ? "animate-pulse" : ""
              }`}
            >
              {!resultData.image_url && (
                <i
                  className={`text-9xl transition-all ${
                    scanStatus === "error"
                      ? "fas fa-exclamation-triangle text-red-500 opacity-100"
                      : "fas fa-fingerprint text-white opacity-10"
                  }`}
                ></i>
              )}

              {resultData.image_url && (
                <img
                  src={resultData.image_url}
                  className="absolute inset-0 w-full h-full object-contain grayscale contrast-125 rounded-2xl"
                  alt="SNN"
                />
              )}
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-end text-center mt-4">
            <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-4 italic truncate">
              {resultData.id_text}
            </p>

            <div
              className={`w-full py-2.5 border-2 rounded-xl flex items-center justify-center space-x-2 font-black text-[14px] uppercase tracking-widest mb-4 transition-colors ${getBadgeStyle(
                resultData.match_status,
              )}`}
            >
              <div
                className={`w-2 h-2 rounded-full ${getDotStyle(resultData.match_status)}`}
              ></div>
              <span>{resultData.match_status}</span>
            </div>

            <div className="w-full bg-blue-50 py-3 rounded-xl flex justify-between items-center px-4 border border-blue-100">
              <span className="text-[12px] font-black text-blue-600 uppercase tracking-widest">
                Akurasi Kemiripan
              </span>
              <span className="font-black text-blue-800 text-[16px]">
                {resultData.snn_result_text}
              </span>
            </div>
          </div>
        </div>

        {/* KARTU 3: INTERNAL AS608 */}
        <div className="bg-white p-6 rounded-3xl border-2 border-slate-800 shadow-lg flex flex-col h-full relative">
          <div>
            <div className="mb-6 h-6 flex items-center justify-center">
              <p className="text-[12px] font-black text-black uppercase tracking-widest text-center">
                Algoritma B: Internal AS608
              </p>
            </div>
            <div
              className={`w-full aspect-square bg-slate-900 rounded-3xl border-8 border-black shadow-inner flex flex-col items-center justify-center text-slate-600 overflow-hidden relative transition-all ${
                scanStatus === "scanning" ||
                resultData.internal_status === "MEMPROSES"
                  ? "animate-pulse"
                  : ""
              }`}
            >
              <i
                className={`text-9xl transition-all duration-500 ${
                  scanStatus === "error"
                    ? "fas fa-exclamation-triangle text-red-500 opacity-100"
                    : resultData.internal_status === "Diterima"
                      ? "fas fa-check-circle text-green-400 opacity-100 transform scale-110 shadow-lg"
                      : resultData.internal_status === "Ditolak"
                        ? "fas fa-times-circle text-red-500 opacity-100 shadow-lg"
                        : "fas fa-fingerprint text-white opacity-10"
                }`}
              ></i>
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-end text-center mt-4">
            <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-4 italic truncate">
              {resultData.id_text}
            </p>

            <div
              className={`w-full py-2.5 border-2 rounded-xl flex items-center justify-center space-x-2 font-black text-[14px] uppercase tracking-widest mb-4 transition-colors ${getBadgeStyle(
                resultData.internal_status,
              )}`}
            >
              <div
                className={`w-2 h-2 rounded-full ${getDotStyle(resultData.internal_status)}`}
              ></div>
              <span>{resultData.internal_status}</span>
            </div>

            <div className="w-full bg-slate-50 py-3 rounded-xl flex justify-between items-center px-4 border border-slate-200">
              <span className="text-[12px] font-black text-black uppercase tracking-widest">
                Akurasi Kemiripan
              </span>
              <span className="font-black text-black text-[16px]">
                {resultData.internal_result_text}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
