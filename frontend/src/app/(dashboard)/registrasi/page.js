"use client";

import { useState, useEffect, useRef } from "react";

export default function RegistrasiPage() {
  // 1. Deklarasi State
  const [usedIds, setUsedIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [name, setName] = useState("");

  // Status UI
  const [scanStatus, setScanStatus] = useState("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [imageUrl, setImageUrl] = useState(null);
  const [tap1Shown, setTap1Shown] = useState(false);

  // --- SINTAKS BARU: PENCEGAH MEMORY LEAK AUDIO ---
  const successAudioRef = useRef(null);
  const errorAudioRef = useRef(null);

  useEffect(() => {
    successAudioRef.current = new Audio("/sounds/success.mp3");
    errorAudioRef.current = new Audio("/sounds/Error.mp3");
  }, []);
  // ------------------------------------------------

  // 2. Menarik Data ID Terpakai dari Database
  const fetchUsedIds = async () => {
    try {
      const res = await fetch("http://localhost:8000/api/used-ids", {
        cache: "no-store",
      });
      const data = await res.json();
      setUsedIds(data.used_ids || []);
    } catch (err) {
      console.error("Gagal memuat ID:", err);
    }
  };

  useEffect(() => {
    fetchUsedIds();
  }, []);

  // Polling Status Hardware
  useEffect(() => {
    let pollingInterval;

    if (scanStatus === "scanning") {
      pollingInterval = setInterval(async () => {
        try {
          const res = await fetch("http://localhost:8000/api/hardware-state", {
            cache: "no-store",
          });
          const data = await res.json();

          // Skenario 1: Python baru saja menerima Gambar 1
          if (
            data.latest_image_path &&
            data.latest_image_path.includes("registrasi1") &&
            !tap1Shown
          ) {
            setTap1Shown(true);
            setStatusMessage(
              "GAMBAR 1 TERSIMPAN. ANGKAT JARI LALU TEMPELKAN LAGI!",
            );

            // --- PERBAIKAN KRUSIAL: Penambahan URL Host Lokal ---
            setImageUrl(
              `http://localhost:8000${data.latest_image_path}?t=${new Date().getTime()}`,
            );

            // Mainkan suara sukses untuk tap pertama
            if (successAudioRef.current) {
              successAudioRef.current.currentTime = 0;
              successAudioRef.current.play().catch(() => {});
            }
            // ----------------------------------------------------

            setTimeout(() => {
              setImageUrl(null);
            }, 1500);
          }

          // Skenario 2: ESP32 memproses template kedua internal
          else if (
            data.latest_image_path &&
            data.latest_image_path.includes("registrasi2")
          ) {
            setStatusMessage("REGISTRASI SUKSES");
          }
        } catch (error) {
          console.error("Gagal memantau hardware:", error);
        }
      }, 1000);
    }

    return () => {
      if (pollingInterval) clearInterval(pollingInterval);
    };
  }, [scanStatus, tap1Shown]);

  const isIdUsed = selectedId ? usedIds.includes(selectedId) : false;

  // 3. Logika Pemindaian Registrasi
  const handleRegistrationScan = async () => {
    if (!name || !selectedId) {
      setScanStatus("error");
      setStatusMessage("LENGKAPI ID DAN NAMA TERLEBIH DAHULU!");
      if (errorAudioRef.current) {
        errorAudioRef.current.currentTime = 0;
        errorAudioRef.current.play().catch(() => {});
      }
      return;
    }

    setScanStatus("scanning");
    setStatusMessage("LETAKKAN JARI PADA SENSOR");
    setImageUrl(null);
    setTap1Shown(false);

    try {
      const response = await fetch("http://localhost:8000/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name,
          fingerprint_id: parseInt(selectedId),
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setImageUrl(
          `http://localhost:8000${data.image_url}?t=${new Date().getTime()}`,
        );
        setScanStatus("success");
        setStatusMessage("REGISTRASI SELESAI!");
        setName("");
        fetchUsedIds();

        // --- SINTAKS BARU: EKSEKUSI AUDIO SUKSES ---
        if (successAudioRef.current) {
          successAudioRef.current.currentTime = 0;
          successAudioRef.current.play().catch(() => {});
        }
        // -------------------------------------------
      } else {
        throw new Error(data.detail || "Gagal merekam sidik jari");
      }
    } catch (error) {
      setScanStatus("error");
      setStatusMessage(error.message.toUpperCase());

      // --- SINTAKS BARU: EKSEKUSI AUDIO ERROR ---
      if (errorAudioRef.current) {
        errorAudioRef.current.currentTime = 0;
        errorAudioRef.current.play().catch((e) => console.error(e));
      }
      // ------------------------------------------
    }
  };

  // 4. Logika Penghapusan ID
  const handleDeleteId = async () => {
    if (!selectedId) return;

    const isConfirmed = window.confirm(
      `Peringatan: ID ${selectedId} sudah terpakai.\n\nApakah Anda yakin ingin MENGHAPUS data pengguna ini dari sistem?`,
    );

    if (isConfirmed) {
      try {
        const response = await fetch(
          `http://localhost:8000/api/users/${selectedId}`,
          {
            method: "DELETE",
          },
        );
        const data = await response.json();

        if (response.ok) {
          alert(`Sukses: ${data.message}`);
          fetchUsedIds();
          setSelectedId(null);
          setImageUrl(null);
          setStatusMessage("");
        } else {
          alert(`Gagal menghapus: ${data.detail}`);
        }
      } catch (error) {
        console.error("Gagal menghapus ID:", error);
        alert("Terjadi kesalahan jaringan saat menghapus ID.");
      }
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-6 animate-[fadeInUp_0.4s_ease-out] h-full">
      <div className="bg-white p-10 rounded-3xl border border-slate-200 shadow-md w-7xl h-175">
        <div className="text-center mb-14">
          <h3 className="text-2xl font-heading font-black text-black uppercase tracking-tight">
            Pendaftaran Sidik Jari
          </h3>
          <div className="h-1 bg-blue-600 w-82 mx-auto mt-2 rounded-full"></div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20">
          <div className="space-y-4 text-left">
            <div className="space-y-2">
              <label className="text-[12px] font-black uppercase tracking-widest text-slate-900">
                ID Identitas (1-200)
              </label>
              <div className="grid grid-cols-5 gap-4 h-55 overflow-y-auto p-4 bg-slate-50 border rounded-2xl font-bold custom-scrollbar">
                {Array.from({ length: 200 }, (_, i) => i + 1).map((id) => {
                  const isUsed = usedIds.includes(id);
                  const isSelected = selectedId === id;

                  let btnClass =
                    "p-2 rounded-lg text-[11px] font-black border transition-all cursor-pointer ";
                  if (isSelected) {
                    btnClass += isUsed
                      ? "bg-red-500 text-white border-red-500"
                      : "bg-blue-600 text-white border-blue-600";
                  } else if (isUsed) {
                    btnClass +=
                      "bg-slate-200 text-slate-500 hover:bg-slate-300 border-slate-300";
                  } else {
                    btnClass +=
                      "bg-white hover:bg-blue-500 hover:text-white border-slate-500 text-black";
                  }

                  return (
                    <button
                      key={id}
                      onClick={() => {
                        setSelectedId(id);
                        setStatusMessage("");
                        setImageUrl(null);
                      }}
                      className={btnClass}
                    >
                      {id}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-between items-center mt-2 h-6">
                <p
                  className={`text-[12px] font-bold italic transition-colors ${
                    !selectedId
                      ? "text-blue-600"
                      : isIdUsed
                        ? "text-red-500"
                        : "text-green-600"
                  }`}
                >
                  {!selectedId
                    ? "Pilih nomor ID di atas"
                    : isIdUsed
                      ? `ID Identitas ${selectedId} sudah terdaftar.`
                      : `ID Identitas terpilih: ${selectedId}`}
                </p>

                {isIdUsed && (
                  <button
                    onClick={handleDeleteId}
                    className="px-3 py-1.5 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white border border-red-200 rounded-md text-[9px] font-black uppercase tracking-widest transition-all"
                  >
                    <i className="fas fa-trash-alt mr-1"></i> Hapus ID
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-[11px] font-black uppercase tracking-widest text-slate-900">
                Nama Lengkap
              </label>
              <input
                type="text"
                placeholder="Masukkan nama..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isIdUsed}
                className={`w-full p-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition-all outline-none font-bold text-sm ${
                  isIdUsed
                    ? "text-slate-400 cursor-not-allowed opacity-70"
                    : "text-slate-700"
                }`}
              />
            </div>
          </div>

          <div className="flex flex-col items-center justify-center space-y-5">
            <div className="w-70 h-70 bg-slate-900 rounded-3xl border-8 border-black shadow-inner flex flex-col items-center justify-center text-slate-600 overflow-hidden relative">
              {scanStatus === "error" ? (
                <i className="fas fa-exclamation-triangle text-8xl text-rose-500"></i>
              ) : (
                <i
                  className={`fas fa-fingerprint text-8xl text-white transition-all duration-300 ${scanStatus === "scanning" ? "animate-pulse text-blue-400 opacity-100" : "opacity-20"} ${imageUrl ? "hidden" : ""}`}
                ></i>
              )}

              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Hasil Registrasi"
                  className="absolute inset-0 w-full h-full object-contain grayscale contrast-125"
                />
              )}
            </div>

            <div className="h-6 w-full">
              <p
                className={`text-[11px] font-black uppercase tracking-widest text-center px-4 transition-colors
                                ${
                                  scanStatus === "error"
                                    ? "text-rose-600 opacity-100"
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

            <button
              onClick={handleRegistrationScan}
              disabled={isIdUsed || scanStatus === "scanning"}
              className={`w-full py-4 text-white rounded-2xl font-black text-sm tracking-widest transition-all shadow-xl flex items-center justify-center uppercase ${
                isIdUsed
                  ? "bg-slate-400 cursor-not-allowed"
                  : scanStatus === "scanning"
                    ? "bg-slate-700 cursor-not-allowed"
                    : "bg-slate-900 hover:bg-black cursor-pointer"
              }`}
            >
              {scanStatus === "scanning" ? (
                <>
                  <i className="fas fa-sync fa-spin mr-3"></i> Pindai Sidik Jari
                </>
              ) : (
                <>
                  <i className="fas fa-camera mr-3 text-white"></i> Pindai Sidik
                  Jari
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
