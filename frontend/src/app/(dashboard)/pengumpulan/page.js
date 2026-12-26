"use client";

import { useState, useEffect, useRef } from "react";
export default function PengumpulanDatasetPage() {
  // 1. Deklarasi State Form
  const [usedIds, setUsedIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [name, setName] = useState("");
  const [finger, setFinger] = useState("");
  const [condition, setCondition] = useState("");

  // 2. Deklarasi State Status Pemindaian
  const [scanStatus, setScanStatus] = useState("idle"); // idle, scanning, success, error
  const [statusMessage, setStatusMessage] = useState("");
  const [imageUrl, setImageUrl] = useState(null);

  // ... (state form dan status pemindaian tetap sama)
  const [isAutoScanning, setIsAutoScanning] = useState(false);
  const isAutoScanningRef = useRef(false);

  // --- SINTAKS PERBAIKAN 1: PENCEGAH MEMORY LEAK AUDIO ---
  // Deklarasikan audio hanya 1x di memori, bukan setiap kali gambar sukses
  const successAudioRef = useRef(null);
  const errorAudioRef = useRef(null);

  useEffect(() => {
    successAudioRef.current = new Audio("/sounds/success.mp3");
    errorAudioRef.current = new Audio("/sounds/Error.mp3");
  }, []);
  // -------------------------------------------------------

  // 3. Menarik Data ID yang Sudah Terpakai Saat Halaman Dimuat
  useEffect(() => {
    // --- SINTAKS PERBAIKAN 2: MEMATIKAN CACHE (ANTI SHIFT+F5) ---
    fetch("http://localhost:8000/api/dataset-used-ids", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setUsedIds(data.used_ids || []))
      .catch((err) => console.error("Gagal memuat ID:", err));
  }, []);

  // 4. Logika Eksekusi Pemindaian ke FastAPI
  // 4A. Fungsi Sakelar (Start/Stop)
  const toggleAutoScan = () => {
    if (isAutoScanning) {
      // --- SINTAKS PERBAIKAN: RESET UI SECARA MUTLAK ---
      setIsAutoScanning(false);
      isAutoScanningRef.current = false;

      // Kembalikan kotak hitam ke kondisi default (idle)
      setScanStatus("idle");
      setStatusMessage(""); // Kosongkan teks sepenuhnya
      setImageUrl(null); // Hapus sisa gambar di layar
      // ------------------------------------------------

      // Tembakkan perintah pembatalan paksa ke ESP32
      fetch("http://localhost:8000/api/cancel-scan", { method: "POST" }).catch(
        console.error,
      );
    } else {
      // PROSES MULAI
      if (!selectedId || !name || !finger || !condition) {
        setScanStatus("error");
        setStatusMessage("LENGKAPI SEMUA FORM (ID, NAMA, JARI, DAN KONDISI)!");
        // SINTAKS PERUBAHAN: Putar audio dari memori
        if (errorAudioRef.current) {
          errorAudioRef.current.currentTime = 0;
          errorAudioRef.current.play().catch(() => {});
        }
        return;
      }
      setIsAutoScanning(true);
      isAutoScanningRef.current = true;
      runContinuousScan();
    }
  };

  // 4B. Fungsi Siklus Otomatis (Rekursif)
  const runContinuousScan = async () => {
    if (!isAutoScanningRef.current) return;

    // --- SINTAKS PERBAIKAN 3: JEDA SINKRONISASI HARDWARE ---
    setScanStatus("scanning");
    setStatusMessage("MEMPERSIAPKAN SENSOR..."); // Teks penahan
    setImageUrl(null);

    // Tunda teks instruksi utama selama 800ms agar hardware ESP32 siap
    setTimeout(() => {
      if (isAutoScanningRef.current) {
        setStatusMessage("LETAKKAN JARI PADA SENSOR");
      }
    }, 800);
    // --------------------------------------------------------

    try {
      const response = await fetch("http://localhost:8000/api/training/snn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fingerprint_id: parseInt(selectedId),
          name: name,
          finger_type: finger,
          condition: condition,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        if (!isAutoScanningRef.current) return;

        setImageUrl(
          `http://localhost:8000${data.image_url}?t=${new Date().getTime()}`,
        );
        setScanStatus("success");
        setStatusMessage("SAMPEL TERSIMPAN, ANGKAT JARI...");

        // --- SINTAKS PERBAIKAN 4: EKSEKUSI AUDIO SUKSES TANPA LEAK ---
        if (successAudioRef.current) {
          successAudioRef.current.currentTime = 0;
          successAudioRef.current.play().catch(() => {});
        }
        // -------------------------------------------------------------

        // SINTAKS BARU: REFRESH WARNA ID ABU-ABU SECARA OTOMATIS
        fetch("http://localhost:8000/api/dataset-used-ids", {
          cache: "no-store",
        })
          .then((res) => res.json())
          .then((d) => setUsedIds(d.used_ids || []))
          .catch(() => {});

        await new Promise((resolve) => setTimeout(resolve, 2000));

        if (isAutoScanningRef.current) {
          runContinuousScan();
        }
      } else {
        throw new Error(data.detail || "Gagal memindai sensor");
      }
    } catch (error) {
      if (!isAutoScanningRef.current) return;

      setScanStatus("error");
      setStatusMessage(error.message.toUpperCase());
      setIsAutoScanning(false);
      isAutoScanningRef.current = false;

      // --- SINTAKS PERBAIKAN 5: EKSEKUSI AUDIO ERROR TANPA LEAK ---
      if (errorAudioRef.current) {
        errorAudioRef.current.currentTime = 0;
        errorAudioRef.current.play().catch((e) => console.error(e));
      }
      // ------------------------------------------------------------
    }
  };

  // 5. Cleanup saat pengguna berpindah halaman secara paksa
  useEffect(() => {
    return () => {
      if (isAutoScanningRef.current) {
        fetch("http://localhost:8000/api/cancel-scan", {
          method: "POST",
        }).catch(console.error);
      }
    };
  }, []);

  // --- FUNGSI BARU: Logika Pemilihan ID dan Auto-Fill ---
  const handleIdClick = async (clickedId, isUsed) => {
    setSelectedId(clickedId);

    if (isUsed) {
      // Jika ID sudah terpakai (abu-abu), minta data masa lalu ke backend
      try {
        const response = await fetch(
          `http://localhost:8000/api/dataset-user-metadata/${clickedId}`,
        );
        if (response.ok) {
          const data = await response.json();
          // Eksekusi pengisian otomatis ke form
          setName(data.name || "");
          setFinger(data.finger_type || "");
          setCondition(data.condition || "");
          // setStatusMessage("DATA PENGGUNA LAMA BERHASIL DIMUAT.");
        }
      } catch (error) {
        console.error("Gagal menarik data masa lalu:", error);
      }
    } else {
      // Jika ID masih putih (baru), pastikan form kosong
      setName("");
      setFinger("");
      setCondition("");
      setStatusMessage("");
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-6 animate-[fadeInUp_0.4s_ease-out] h-full">
      <div className="bg-white p-10 rounded-3xl border border-slate-200 shadow-md w-7xl h-190">
        {/* Judul */}
        <div className="text-center mb-14">
          <h3 className="text-2xl font-heading font-black text-black uppercase tracking-tight">
            Pengumpulan Dataset
          </h3>
          <div className="h-1 bg-blue-600 w-80 mx-auto mt-2 rounded-full"></div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20">
          {/* KOLOM KIRI: FORMULIR INPUT */}
          <div className="space-y-4 text-left">
            {/* Selector ID (Otomatis dibuat 200 kotak) */}
            <div className="space-y-2">
              <label className="text-[12px] font-black uppercase tracking-widest text-slate-900">
                ID Identitas (1-200)
              </label>
              <div className="grid grid-cols-5 gap-4 h-55 overflow-y-auto p-4 bg-slate-50 border rounded-2xl font-bold custom-scrollbar">
                {Array.from({ length: 200 }, (_, i) => i + 1).map((id) => {
                  const isUsed = usedIds.includes(id);
                  const isSelected = selectedId === id;

                  // SINTAKS PERBAIKAN: Hierarki Warna Tombol Dinamis
                  let btnClass =
                    "p-2 rounded-lg text-[11px] font-black border transition-all ";

                  if (isSelected) {
                    // Prioritas 1: Jika Sedang Diklik (Biru Terang)
                    btnClass += "bg-blue-600 text-white border-blue-600 ";
                  } else if (isUsed) {
                    // Prioritas 2: Jika Sudah Terpakai (Abu-abu Pucat)
                    btnClass +=
                      "bg-slate-100 text-slate-400 border-slate-200 shadow-inner ";
                  } else {
                    // Prioritas 3: Belum Terpakai (Putih Standar)
                    btnClass +=
                      "bg-white hover:bg-blue-500 hover:text-white border-slate-400 text-slate-800 ";
                  }

                  // Kunci Kursor Jika Sedang Mode Otomatis
                  if (isAutoScanning) {
                    btnClass += "cursor-not-allowed opacity-50";
                  } else {
                    btnClass += "cursor-pointer";
                  }

                  return (
                    <button
                      key={id}
                      onClick={() => handleIdClick(id, isUsed)} // Berubah menggunakan fungsi baru
                      disabled={isAutoScanning}
                      className={btnClass}
                    >
                      {id}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between items-center mt-1 h-6">
                <p
                  className={`text-[12px] font-bold italic transition-colors ${selectedId ? "text-green-600" : "text-blue-600"}`}
                >
                  {selectedId
                    ? `ID Terpilih: ${selectedId}`
                    : "Pilih nomor ID di atas"}
                </p>
              </div>
            </div>

            {/* Input Nama */}
            <div className="space-y-3">
              <label className="text-[11px] font-black uppercase tracking-widest text-slate-900">
                Nama Lengkap
              </label>
              <input
                type="text"
                placeholder="Masukkan nama..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isAutoScanning} // SINTAKS MUTLAK
                className={`w-full p-3.5 border border-slate-200 rounded-2xl outline-none font-bold text-sm focus:ring-4 focus:ring-blue-100 transition-all ${
                  isAutoScanning
                    ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                    : "bg-slate-50 text-slate-700"
                }`}
              />
            </div>

            {/* Dropdown Jari & Kondisi */}
            <div className="grid grid-cols-2 gap-8">
              <div className="space-y-3">
                <label className="text-[11px] font-black uppercase tracking-widest text-slate-800">
                  Pilih Jari
                </label>
                <select
                  value={finger}
                  onChange={(e) => setFinger(e.target.value)}
                  disabled={isAutoScanning} // SINTAKS MUTLAK
                  className={`w-full p-3.5 border border-slate-200 rounded-xl outline-none font-bold text-xs focus:ring-4 focus:ring-blue-50 transition-all ${
                    isAutoScanning
                      ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                      : "bg-slate-50 text-slate-700"
                  }`}
                >
                  <option value="">-- Pilih Jari --</option>
                  <option value="Telunjuk Kanan">Jari Telunjuk Kanan</option>
                  <option value="Ibu Jari Kanan">Ibu Jari Kanan</option>
                  <option value="Ibu Jari Kiri">Ibu Jari Kiri</option>
                  <option value="Telunjuk Kiri">Jari Telunjuk Kiri</option>
                </select>
              </div>
              <div className="space-y-3">
                <label className="text-[11px] font-black uppercase tracking-widest text-slate-800">
                  Kondisi Sidik Jari
                </label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  disabled={isAutoScanning} // SINTAKS MUTLAK
                  className={`w-full p-3.5 border border-slate-200 rounded-xl outline-none font-bold text-xs focus:ring-4 focus:ring-blue-50 transition-all ${
                    isAutoScanning
                      ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                      : "bg-slate-50 text-slate-700"
                  }`}
                >
                  <option value="">-- Pilih Kondisi --</option>
                  <option value="Normal">Normal</option>
                  <option value="Kering">Kering</option>
                  <option value="Basah">Basah</option>
                  <option value="Berminyak">Berminyak</option>
                </select>
              </div>
            </div>
          </div>

          {/* KOLOM KANAN: PREVIEW GAMBAR & TOMBOL */}
          <div className="flex flex-col items-center justify-center space-y-5">
            {/* Kotak Hitam Preview */}
            <div className="w-70 h-70 bg-slate-900 rounded-3xl border-8 border-black shadow-inner flex flex-col items-center justify-center text-slate-600 overflow-hidden relative">
              {/* Ikon Default atau Animasi Pindai */}
              {scanStatus === "error" ? (
                <i className="fas fa-exclamation-triangle text-8xl text-rose-500"></i>
              ) : (
                <i
                  className={`fas fa-fingerprint text-8xl text-white transition-all duration-300 ${scanStatus === "scanning" ? "animate-pulse text-blue-400 opacity-100" : "opacity-20"} ${imageUrl ? "hidden" : ""}`}
                ></i>
              )}

              {/* Gambar Hasil (Hanya muncul jika sukses) */}
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Hasil Scan"
                  className="absolute inset-0 w-full h-full object-contain grayscale contrast-125"
                />
              )}
            </div>

            {/* Teks Status */}
            <div className="h-6 w-full">
              <p
                className={`text-[11px] font-black uppercase tracking-widest text-center px-4 transition-colors
                                ${
                                  scanStatus === "error"
                                    ? "text-rose-600 opacity-100 animate-bounce "
                                    : scanStatus === "scanning"
                                      ? "text-blue-600 opacity-100 animate-pulse"
                                      : scanStatus === "success"
                                        ? "text-emerald-600 opacity-100"
                                        : "text-slate-500 opacity-50"
                                }`}
              >
                {statusMessage}
              </p>
            </div>

            {/* Tombol Pindai Dinamis */}
            <button
              onClick={toggleAutoScan}
              className={`w-full py-4 text-white rounded-2xl font-black text-sm tracking-widest transition-all shadow-xl flex items-center justify-center uppercase 
                            ${isAutoScanning ? "bg-rose-600 hover:bg-rose-700" : "bg-slate-900 hover:bg-black"}`}
            >
              {isAutoScanning ? (
                <>
                  <i className="fas fa-stop-circle mr-3"></i> Hentikan
                  Pemindaian
                </>
              ) : (
                <>
                  <i className="fas fa-play-circle mr-3"></i> Pindai Sidik Jari
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
