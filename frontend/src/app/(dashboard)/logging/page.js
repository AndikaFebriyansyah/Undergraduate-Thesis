"use client";

import { useState, useEffect } from "react";

export default function LoggingPage() {
  // 1. Deklarasi State
  const [logs, setLogs] = useState([]);
  const [filterId, setFilterId] = useState("");
  const [filterCondition, setFilterCondition] = useState("");
  const [filterMethod, setFilterMethod] = useState("");
  const [filterScenario, setFilterScenario] = useState("");

  // Fungsi Evaluasi Confusion Matrix
  const getMatrixResult = (status) => {
    const s = status ? status.toLowerCase() : "";
    if (s === "diterima")
      return { text: "DITERIMA (TP)", color: "text-green-600" };
    if (s === "false reject")
      return { text: "DITOLAK (FN)", color: "text-red-600" };
    if (s === "ditolak")
      return { text: "DITOLAK (TN)", color: "text-green-600" };
    if (s === "false accept")
      return { text: "DITERIMA (FP)", color: "text-red-600" };
    return {
      text: status,
      color: s.includes("diterima") ? "text-green-600" : "text-red-600",
    };
  };

  // ====================================================================
  // PERBAIKAN 1: Memisahkan fungsi fetchLogs agar bisa dipanggil ulang
  // ====================================================================
  const fetchLogs = () => {
    const timeStamp = new Date().getTime();
    fetch(`http://localhost:8000/api/logs?t=${timeStamp}`, {
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLogs(data);
        } else if (data && Array.isArray(data.data)) {
          setLogs(data.data);
        } else if (data && Array.isArray(data.logs)) {
          setLogs(data.logs);
        } else {
          setLogs([]);
        }
      })
      .catch((err) => console.error("Gagal menarik data log:", err));
  };

  // Tarik Data Log saat Halaman Pertama Kali Dibuka
  useEffect(() => {
    fetchLogs();
  }, []);

  // 3. Logika Penyaringan (Data-Level Filtering)
  const safeLogs = Array.isArray(logs) ? logs : [];
  const filteredLogs = safeLogs.filter((log) => {
    const displayIdentity =
      `ID ${log.user_id} - ${log.user_name}`.toLowerCase();
    const searchInput = filterId.toLowerCase();

    const isIdMatch = displayIdentity.includes(searchInput);
    const isConditionMatch =
      filterCondition === "" || log.condition === filterCondition;
    const isMethodMatch =
      filterMethod === "" || log.method.includes(filterMethod);
    const isScenarioMatch =
      filterScenario === "" || log.scenario === filterScenario;

    return isIdMatch && isConditionMatch && isMethodMatch && isScenarioMatch;
  });

  // ====================================================================
  // PERBAIKAN 2: Meletakkan handleDeleteLog DI LUAR exportToCSV
  // ====================================================================
  const handleDeleteLog = async (logId) => {
    if (
      !window.confirm(
        "Apakah Anda yakin ingin menghapus baris log ini? Data akan hilang permanen.",
      )
    )
      return;

    try {
      const response = await fetch(`http://localhost:8000/api/logs/${logId}`, {
        method: "DELETE",
      });

      const data = await response.json();
      if (data.status === "success") {
        // Tarik ulang data terbaru dari server
        fetchLogs();
      } else {
        alert("Gagal menghapus log: " + data.message);
      }
    } catch (error) {
      console.error("Kesalahan jaringan saat menghapus:", error);
      alert("Koneksi terputus saat mencoba menghapus data.");
    }
  };

  // 4. Logika Ekspor CSV
  const exportToCSV = () => {
    const headers = [
      "ID Identitas",
      "Kondisi",
      "Skenario",
      "Metode",
      "Hasil Identifikasi",
      "Akurasi Kemiripan",
      "Latensi (ms)",
    ];
    const rows = filteredLogs.map((log) => {
      const matrix = getMatrixResult(log.status);

      // Deteksi apakah status log mengandung kata penolakan
      const isRejected =
        log.status.toLowerCase().includes("ditolak") ||
        log.status.toLowerCase().includes("reject");

      // Terapkan penyamaran identitas jika ditolak
      const displayIdentity = isRejected
        ? "ID -"
        : `ID ${log.user_id} - ${log.user_name}`;

      return [
        displayIdentity,
        log.condition,
        log.scenario || "-",
        log.method,
        matrix.text,
        log.accuracy ? `${log.accuracy}%` : "-",
        typeof log.latency_ms === "number" ? `${log.latency_ms} ms` : "0 ms",
      ];
    });

    const csvContent = [
      headers.join(";"),
      ...rows.map((r) => r.join(";")),
    ].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("hidden", "");
    link.setAttribute("href", url);
    link.setAttribute("download", "log_identifikasi_sidikjari.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Fungsi utilitas untuk mencetak warna label kondisi
  const getConditionBadge = (condition) => {
    if (condition === "Normal")
      return (
        <span className="px-3 py-1 text-black font-bold text-[12px]">
          Normal
        </span>
      );
    if (condition === "Basah")
      return (
        <span className="px-3 py-1 text-blue-700 font-bold text-[12px]">
          Basah
        </span>
      );
    if (condition === "Kering")
      return (
        <span className="px-3 py-1 text-red-500 font-bold text-[12px]">
          Kering
        </span>
      );
    if (condition === "Berminyak")
      return (
        <span className="px-3 py-1 text-green-600 font-bold text-[12px]">
          Berminyak
        </span>
      );
    return (
      <span className="px-3 py-1 text-gray-600 font-bold text-[12px]">
        {condition}
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-[fadeInUp_0.4s_ease-out]">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        {/* BAGIAN HEADER (Pencarian & Ekspor) */}
        <div className="p-6 border-b bg-slate-50 flex flex-col items-center justify-center space-y-16 text-center">
          <h3 className="text-2xl font-heading font-black text-black uppercase tracking-tight">
            Log Percobaan Terakhir
          </h3>
          <div className="w-full flex flex-wrap items-center justify-between gap-4">
            {/* Area Filter */}
            <div className="flex items-center space-x-2">
              <input
                type="text"
                value={filterId}
                onChange={(e) => setFilterId(e.target.value)}
                placeholder="Cari ID..."
                className="text-xs p-2.5 border rounded-lg outline-none focus:ring-1 focus:ring-blue-500"
              />
              <select
                value={filterCondition}
                onChange={(e) => setFilterCondition(e.target.value)}
                className="text-xs p-2.5 border rounded-lg outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Semua Kondisi</option>
                <option value="Normal">Normal</option>
                <option value="Kering">Kering</option>
                <option value="Basah">Basah</option>
                <option value="Berminyak">Berminyak</option>
              </select>

              <select
                value={filterMethod}
                onChange={(e) => setFilterMethod(e.target.value)}
                className="text-xs p-2.5 border rounded-lg outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Semua Metode</option>
                <option value="SNN">SNN</option>
                <option value="Internal">Internal AS608</option>
              </select>

              <select
                value={filterScenario}
                onChange={(e) => setFilterScenario(e.target.value)}
                className="text-xs p-2.5 border rounded-lg outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">Semua Skenario</option>
                <option value="Genuine">Pengguna Terdaftar</option>
                <option value="Imposter">Pengguna Tidak Terdaftar</option>
              </select>
            </div>

            {/* Area Tombol Ekspor */}
            <div className="flex items-center space-x-2">
              <button
                onClick={exportToCSV}
                className="text-[12px] font-bold bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 uppercase tracking-tighter cursor-pointer shadow-sm"
              >
                <i className="fas fa-file-excel mr-1"></i> Simpan Excel
              </button>
              <button
                onClick={() => window.print()}
                className="text-[12px] font-bold bg-red-600 text-white px-6 py-2 rounded-lg hover:bg-red-700 uppercase tracking-tighter cursor-pointer shadow-sm"
              >
                <i className="fas fa-file-pdf mr-1"></i> Simpan PDF
              </button>
            </div>
          </div>
        </div>

        {/* BAGIAN TABEL LOG */}
        <div className="p-6">
          <div className="overflow-x-auto">
            <table className="log-table-custom w-full border-2 border-black border-collapse text-center">
              <thead className="bg-slate-100 text-black uppercase tracking-widest text-[12px] font-black">
                <tr>
                  <th className="border border-black p-3">ID Identitas</th>
                  <th className="border border-black p-3">Kondisi</th>
                  <th className="border border-black p-3">Metode</th>
                  <th className="border border-black p-3">
                    Hasil Identifikasi
                  </th>
                  <th className="border border-black p-3">Akurasi Kemiripan</th>
                  <th className="border border-black p-3">Latensi</th>
                  <th className="border border-black p-4 text-center font-black"></th>
                </tr>
              </thead>
              <tbody className="text-slate-600 text-[11px] font-semibold">
                {filteredLogs.length > 0 ? (
                  filteredLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="border border-black p-3 font-bold whitespace-nowrap">
                        {log.status.toLowerCase().includes("ditolak") ||
                        log.status.toLowerCase().includes("reject")
                          ? "ID -"
                          : `ID ${log.user_id} - ${log.user_name}`}
                      </td>
                      <td className="border border-black p-3">
                        {getConditionBadge(log.condition)}
                      </td>
                      <td
                        className={`border border-black p-3 font-bold ${log.method === "SNN" ? "text-blue-600" : "text-black"}`}
                      >
                        {log.method}
                      </td>
                      <td className="border border-black p-4">
                        <span
                          className={`font-bold tracking-widest uppercase text-[10px] ${getMatrixResult(log.status).color}`}
                        >
                          {getMatrixResult(log.status).text}
                        </span>
                      </td>
                      <td className="border border-black p-3 font-mono font-bold">
                        {typeof log.accuracy === "number"
                          ? `${log.accuracy}%`
                          : "-"}
                      </td>
                      <td className="border border-black p-3 font-mono">
                        {typeof log.latency_ms === "number"
                          ? `${log.latency_ms} ms`
                          : "0 ms"}
                      </td>
                      <td className="border border-black p-3 text-center">
                        <button
                          onClick={() => handleDeleteLog(log.id)}
                          className="bg-red-500 hover:bg-red-600 text-white font-bold py-1 px-3 rounded text-xs transition-colors"
                        >
                          HAPUS
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    {/* PERBAIKAN 3: colSpan disesuaikan dengan jumlah 7 kolom yang ada */}
                    <td
                      colSpan="7"
                      className="border border-black p-4 text-center text-slate-700 italic text-[12px]"
                    >
                      TIDAK ADA DATA LOG YANG DITEMUKAN
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
