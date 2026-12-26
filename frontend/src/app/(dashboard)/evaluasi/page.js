"use client";

import { useState, useEffect } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import ChartDataLabels from "chartjs-plugin-datalabels";

// Mendaftarkan elemen komputasi Chart.js ke dalam mesin React
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ChartDataLabels,
);

export default function EvaluasiPage() {
  // 1. State untuk menampung data dari FastAPI
  const [stats, setStats] = useState({
    akurasi: { snn: [0, 0, 0, 0], internal: [0, 0, 0, 0] },
    far: { snn: [0, 0, 0, 0], internal: [0, 0, 0, 0] },
    frr: { snn: [0, 0, 0, 0], internal: [0, 0, 0, 0] },
    latensi: { snn: [0, 0, 0, 0], internal: [0, 0, 0, 0] },
  });

  // 2. Efek Samping (Lifecycle) untuk Penarikan Data Real-time
  useEffect(() => {
    const fetchPerformanceStats = async () => {
      try {
        const response = await fetch(
          "http://localhost:8000/api/performance-stats",
        );
        const data = await response.json();
        setStats(data);
      } catch (error) {
        console.error("Gagal menarik data performa:", error);
      }
    };

    // Tarik data seketika saat halaman dibuka
    fetchPerformanceStats();

    // // Jadwalkan penarikan data otomatis setiap 3 detik
    // const intervalId = setInterval(fetchPerformanceStats, 3000);

    // // CLEANUP: Mematikan interval jika pengguna pindah ke tab/halaman lain
    // return () => clearInterval(intervalId);
  }, []);

  // 3. Fungsi Utilitas Kalkulasi
  const hitungRataRata = (arr) => {
    if (!arr || arr.length === 0) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  };

  // 4. Perhitungan Nilai Rata-rata untuk Kartu Atas
  const avgAccSNN = hitungRataRata(stats.akurasi.snn);
  const avgAccInt = hitungRataRata(stats.akurasi.internal);

  const avgFarSNN = hitungRataRata(stats.far.snn);
  const avgFarInt = hitungRataRata(stats.far.internal);

  const avgFrrSNN = hitungRataRata(stats.frr.snn);
  const avgFrrInt = hitungRataRata(stats.frr.internal);

  const avgLatSNN = hitungRataRata(stats.latensi.snn);
  const avgLatInt = hitungRataRata(stats.latensi.internal);

  // 5. Logika Penentuan Warna Kartu (Menggantikan classList.add di HTML lama)
  // Akurasi: SNN harus lebih BESAR
  const isAccBetter = avgAccSNN >= avgAccInt;
  // FAR, FRR, Latensi: SNN harus lebih KECIL
  const isFarBetter = avgFarSNN <= avgFarInt;
  const isFrrBetter = avgFrrSNN <= avgFrrInt;
  const isLatBetter = avgLatSNN <= avgLatInt;

  // 6. Konfigurasi Standar Grafik Chart.js
  const conditions = ["Normal", "Kering", "Basah", "Berminyak"];

  const createChartOptions = (
    yTitle,
    satuan = "%",
    yMax = undefined,
    suggestedMax = undefined,
  ) => ({
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 30 } },
    plugins: {
      legend: {
        position: "bottom",
        labels: {
          boxWidth: 12,
          color: "#000",
          font: { family: "'Inter', sans-serif", weight: "bold", size: 12 },
        },
      },
      datalabels: {
        anchor: "end",
        align: "top",
        color: "#000000",
        font: { weight: "bold", size: 12 },
        formatter: (value) => {
          // Sembunyikan angka jika nilainya persis 0
          // if (value === 0) return "";

          if (satuan === "%") {
            // Jika angka bulat murni (seperti 100), cetak tanpa koma. Jika tidak, cetak 2 desimal.
            return (
              (Number.isInteger(value) ? value : value.toFixed(2)) + satuan
            );
          }

          // Format untuk latensi (ms)
          return Math.round(value) + " " + satuan;
        },
      },
    },
    scales: {
      x: { ticks: { color: "#000000", font: { weight: "bold", size: 14 } } },
      y: {
        title: {
          display: true,
          text: yTitle,
          color: "#000",
          font: { weight: "bold", size: 14 },
        },
        beginAtZero: true,
        max: yMax,
        suggestedMax: suggestedMax,
      },
    },
  });

  const createDatasets = (intData, snnData) => [
    {
      label: "Internal",
      data: intData,
      backgroundColor: "#000000",
      borderRadius: 4,
      barPercentage: 0.4,
      categoryPercentage: 0.8,
    },
    {
      label: "SNN",
      data: snnData,
      backgroundColor: "#1e3a8a",
      borderRadius: 4,
      barPercentage: 0.4,
      categoryPercentage: 0.8,
    },
  ];

  return (
    <div className="space-y-12 animate-[fadeInUp_0.4s_ease-out]">
      {/* GRID 4 KARTU METRIK RATA-RATA */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Kartu Akurasi */}
        <div
          className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-md text-center transition-colors duration-300 border-l-4 ${isAccBetter ? "border-l-green-500" : "border-l-red-500"}`}
        >
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Rata-rata
          </p>
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Akurasi (SNN)
          </p>
          <h3
            className={`text-[42px] font-black tracking-tighter mt-1 transition-colors duration-300 ${isAccBetter ? "text-green-600" : "text-red-600"}`}
          >
            {Number.isInteger(avgAccSNN) ? avgAccSNN : avgAccSNN.toFixed(2)}
            %{" "}
          </h3>
          <p className="text-[15px] text-slate-800 font-bold mt-1 uppercase tracking-tighter">
            Internal:{" "}
            <span>
              {Number.isInteger(avgAccInt) ? avgAccInt : avgAccInt.toFixed(2)}%
            </span>
          </p>
        </div>

        {/* Kartu FAR */}
        <div
          className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-md text-center transition-colors duration-300 border-l-4 ${isFarBetter ? "border-l-green-500" : "border-l-red-500"}`}
        >
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Rata-rata
          </p>
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            FAR (SNN)
          </p>
          <h3
            className={`text-[42px] font-black tracking-tighter mt-1 transition-colors duration-300 ${isFarBetter ? "text-green-600" : "text-red-600"}`}
          >
            {Number.isInteger(avgFarSNN) ? avgFarSNN : avgFarSNN.toFixed(2)}
            %{" "}
          </h3>
          <p className="text-[15px] text-slate-800 font-bold mt-1 uppercase tracking-tighter">
            Internal:{" "}
            <span>
              {Number.isInteger(avgFarInt) ? avgFarInt : avgFarInt.toFixed(2)}%
            </span>{" "}
          </p>
        </div>

        {/* Kartu FRR */}
        <div
          className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-md text-center transition-colors duration-300 border-l-4 ${isFrrBetter ? "border-l-green-500" : "border-l-red-500"}`}
        >
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Rata-rata
          </p>
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            FRR (SNN)
          </p>
          <h3
            className={`text-[42px] font-black tracking-tighter mt-1 transition-colors duration-300 ${isFrrBetter ? "text-green-600" : "text-red-600"}`}
          >
            {Number.isInteger(avgFrrSNN) ? avgFrrSNN : avgFrrSNN.toFixed(2)}
            %{" "}
          </h3>
          <p className="text-[15px] text-slate-800 font-bold mt-1 uppercase tracking-tighter">
            Internal:{" "}
            <span>
              {Number.isInteger(avgFrrInt) ? avgFrrInt : avgFrrInt.toFixed(2)}%
            </span>{" "}
          </p>
        </div>

        {/* Kartu Latensi */}
        <div
          className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-md text-center transition-colors duration-300 border-l-4 ${isLatBetter ? "border-l-green-500" : "border-l-red-500"}`}
        >
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Rata-rata
          </p>
          <p className="text-[14px] font-black text-black uppercase tracking-widest">
            Latensi (SNN)
          </p>
          <h3
            className={`text-[40px] font-black tracking-tighter mt-1 transition-colors duration-300 ${isLatBetter ? "text-green-600" : "text-red-600"}`}
          >
            {Math.round(avgLatSNN)} <span className="text-[25px]">ms</span>
          </h3>
          <p className="text-[15px] text-slate-800 font-bold mt-1 uppercase tracking-tighter">
            Internal:{" "}
            <span className="lowercase">{Math.round(avgLatInt)} ms</span>
          </p>
        </div>
      </div>

      {/* GRID GRAFIK PERFORMA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-center">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-md flex flex-col">
          <h4 className="text-[14px] font-black text-black uppercase tracking-widest mb-6">
            Nilai Akurasi Tiap Kondisi
          </h4>
          <div className="relative h-80 w-full mt-4">
            <Bar
              data={{
                labels: conditions,
                datasets: createDatasets(
                  stats.akurasi.internal,
                  stats.akurasi.snn,
                ),
              }}
              options={createChartOptions("Akurasi (%)", "%", 100)}
            />
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-md flex flex-col">
          <h4 className="text-[14px] font-black text-black uppercase tracking-widest mb-6">
            Nilai FAR Tiap Kondisi
          </h4>
          <div className="relative h-80 w-full mt-4">
            <Bar
              data={{
                labels: conditions,
                datasets: createDatasets(stats.far.internal, stats.far.snn),
              }}
              options={createChartOptions("FAR (%)", "%", undefined, 5)}
            />
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-md flex flex-col">
          <h4 className="text-[14px] font-black text-black uppercase tracking-widest mb-6">
            Nilai FRR Tiap Kondisi
          </h4>
          <div className="relative h-80 w-full mt-4">
            <Bar
              data={{
                labels: conditions,
                datasets: createDatasets(stats.frr.internal, stats.frr.snn),
              }}
              options={createChartOptions("FRR (%)", "%", undefined, 5)}
            />
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-md flex flex-col">
          <h4 className="text-[14px] font-black text-black uppercase tracking-widest mb-6">
            Nilai Latensi Tiap Kondisi
          </h4>
          <div className="relative h-80 w-full mt-4">
            <Bar
              data={{
                labels: conditions,
                datasets: createDatasets(
                  stats.latensi.internal,
                  stats.latensi.snn,
                ),
              }}
              options={createChartOptions(
                "Latensi (ms)",
                "ms",
                undefined,
                1000,
              )}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
