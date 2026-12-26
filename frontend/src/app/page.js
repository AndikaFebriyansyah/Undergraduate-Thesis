"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const router = useRouter();

  const handleLogin = async () => {
    setErrorMsg("");

    // 1. Cek jika form kosong
    if (!username || !password) {
      setErrorMsg("Username dan Password harus diisi!");
      return;
    }

    setIsLoading(true);

    try {
      // 2. Kirim data ke backend FastAPI
      const response = await fetch("http://localhost:8000/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.status === "success") {
          // Jika berhasil, perintahkan peramban pindah ke halaman dasbor
          router.push("/pengumpulan");
        }
      } else if (response.status === 401) {
        const data = await response.json();
        setErrorMsg(data.detail || "Kredensial salah!");
      } else {
        setErrorMsg("Terjadi kesalahan pada server.");
      }
    } catch (error) {
      setErrorMsg("Tidak dapat terhubung ke server backend.");
      console.error("Login Error:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="flex items-center justify-center h-screen px-4"
      style={{
        backgroundImage: "url('/pictures/Login_Background.jpg')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      <div className="max-w-md w-full bg-white/5 backdrop-blur-md rounded-3xl shadow-2xl overflow-hidden p-10 text-center border border-white/50">
        <div className="mb-10 flex flex-col items-center">
          <img
            src="/pictures/Logo_UPNVJ.png"
            alt="Logo UPNVJ"
            className="w-28 mb-6 drop-shadow-lg"
          />
          <div className="inline-block relative">
            <h2 className="text-slate-300 tracking-tight leading-tight uppercase font-bold text-sm">
              Sistem Pengenalan Sidik Jari dengan{" "}
              <i className="font-serif">SNN</i>
            </h2>
            <div className="h-1 bg-blue-600 w-full mt-3 rounded-full"></div>
          </div>
        </div>

        <div className="space-y-5 text-left">
          <div className="space-y-1">
            <label className="text-[12px] font-bold text-slate-300 uppercase tracking-widest ml-1">
              Nama Admin
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-300">
                <i className="fas fa-user text-sm opacity-70"></i>
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  document.getElementById("password-field").focus()
                }
                className="w-full pl-10 p-3 bg-white/10 border border-white/20 rounded-xl focus:ring-2 focus:ring-blue-400 outline-none font-semibold text-white text-sm backdrop-blur-sm placeholder-white/50 transition-all"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-bold text-slate-300 uppercase tracking-widest ml-1">
              Kata Sandi
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-300">
                <i className="fas fa-lock text-sm opacity-70"></i>
              </span>
              <input
                id="password-field"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                className="w-full pl-10 p-3 bg-white/10 border border-white/20 rounded-xl focus:ring-2 focus:ring-blue-400 outline-none font-semibold text-white text-sm backdrop-blur-sm placeholder-white/50 transition-all"
              />
            </div>
          </div>

          {/* Pesan Eror Reaktif */}
          {errorMsg && (
            <p className="text-[10px] font-bold text-red-400 text-center italic transition-all">
              {errorMsg}
            </p>
          )}

          <button
            onClick={handleLogin}
            disabled={isLoading}
            className={`w-full py-4 text-white rounded-xl font-black text-lg shadow-lg shadow-blue-900/50 transition-all transform tracking-wider uppercase flex justify-center items-center border border-blue-500/50 ${
              isLoading
                ? "bg-blue-800 opacity-75 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-500 active:scale-95"
            }`}
          >
            <span>{isLoading ? "Memproses..." : "Login"}</span>
            {isLoading && <i className="fas fa-spinner fa-spin ml-2"></i>}
          </button>
        </div>

        <div className="mt-10 space-y-1 text-center">
          <p className="text-[12px] text-slate-300 font-bold uppercase tracking-tight">
            UPN Veteran Jakarta
          </p>
          <p className="text-[12px] text-slate-300 font-bold uppercase tracking-widest">
            FAKULTAS TEKNIK - TEKNIK ELEKTRO
          </p>
        </div>
      </div>
    </div>
  );
}
