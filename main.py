import os
import time
import asyncio
import shutil
from datetime import datetime
import cv2
import numpy as np

from fastapi import FastAPI, Depends, Request, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

# pyrefly: ignore [missing-import]
from fastapi.middleware.cors import CORSMiddleware

# --- IMPOR DATABASE ---
from sqlalchemy.orm import Session
from sqlalchemy import func

from pydantic import BaseModel
from database.database import (
    engine,
    Base,
    init_db,
    get_db,
    User,
    AttendanceLog,
    DatasetMetadata,
)
from hardware.signal_filters import apply_noise_filter
from hardware.serial_worker import (
    start_serial_worker,
    hw_state,
)  # MENGIMPOR STATUS HARDWARE

# =====================================================================
# --- 1. INISIALISASI MODEL SNN GLOBAL (STATEFUL LOADING) ---
# =====================================================================
import torch
import torch.nn.functional as F
from torchvision import transforms
from PIL import Image

# Impor kelas arsitektur dari file model_snn.py yang baru dibuat
from model_snn import EfficientNetB0Encoder

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")


# --- FUNGSI PRAPEMROSESAN LOKAL (Ekuivalen dengan Colab) ---
def _auto_invert_if_needed(gray: np.ndarray) -> np.ndarray:
    h, w = gray.shape[:2]
    border_width = max(3, min(h, w) // 25)
    border = np.concatenate(
        [
            gray[:border_width, :].ravel(),
            gray[-border_width:, :].ravel(),
            gray[:, :border_width].ravel(),
            gray[:, -border_width:].ravel(),
        ]
    )
    center = gray[h // 4 : 3 * h // 4, w // 4 : 3 * w // 4]

    if center.size > 0 and center.mean() > border.mean():
        return 255 - gray
    return gray


def apply_local_preprocessing(pil_image: Image.Image) -> Image.Image:
    # 1. Konversi ke Matriks NumPy (RGB -> Grayscale)
    img_array = np.array(pil_image.convert("RGB"))
    gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)

    # 2. Inversi otomatis jika latar belakang hitam
    gray = _auto_invert_if_needed(gray)

    # 3. Denoising untuk sensor AS608
    gray = cv2.fastNlMeansDenoising(
        gray, None, h=4, templateWindowSize=7, searchWindowSize=21
    )

    # 4. CLAHE untuk penajaman topografi minutiae
    clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
    gray = clahe.apply(gray)

    # 5. Rekonstruksi ke RGB agar sesuai dengan arsitektur backbone
    rgb = cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB)
    return Image.fromarray(rgb)


# -----------------------------------------------------------

# PERBAIKAN KRUSIAL: Pipeline wajib menggunakan 3 Channel (RGB)
transform = transforms.Compose(
    [
        transforms.Resize((256, 256)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ]
)

print(f"[SISTEM] Memuat Arsitektur SNN ke dalam {device}...")

snn_model = EfficientNetB0Encoder(embed_dim=256, pretrained=False).to(device)

try:
    checkpoint = torch.load("best_model_snn.pth", map_location=device)
    state_dict = checkpoint.get("model_state", checkpoint)

    cleaned_state_dict = {}
    for k, v in state_dict.items():
        k = k.replace("module.", "")
        # POTONG AWALAN ENCODER DARI COLAB
        if k.startswith("encoder."):
            k = k.replace("encoder.", "")
            cleaned_state_dict[k] = v
        # Amankan arsitektur jika Colab tidak menggunakan awalan encoder
        elif not k.startswith("arcface."):
            cleaned_state_dict[k] = v

    # WAJIB strict=True UNTUK MEMASTIKAN BOBOT MASUK SEMPURNA
    snn_model.load_state_dict(cleaned_state_dict, strict=True)
    snn_model.eval()
    print("[SISTEM] Matriks Bobot SNN Berhasil Dimuat dan Dikunci.")
except Exception as e:
    print(f"[FATAL ERROR] Gagal memuat model SNN: {e}")

# =====================================================================
# =================================================================
# SINTAKS BARU: MEMORI CACHE UNTUK SNN
# =================================================================
GLOBAL_DB_FEATURES = None
GLOBAL_DB_USERS = None


def build_feature_cache(db: Session):
    global GLOBAL_DB_FEATURES, GLOBAL_DB_USERS
    all_users = db.query(User).all()

    if not all_users:
        GLOBAL_DB_FEATURES = None
        GLOBAL_DB_USERS = []
        return

    print(f"\n[SISTEM] Mengekstraksi {len(all_users)} gambar ke dalam RAM (Caching)...")
    features_list = []
    users_list = []

    with torch.no_grad():
        for user in all_users:
            try:
                local_reg_path = user.image_path.replace(
                    "http://localhost:8000/", ""
                ).lstrip("/")
                img_reg = Image.open(local_reg_path)
                img_reg_prep = apply_local_preprocessing(img_reg)
                t_reg = transform(img_reg_prep).unsqueeze(0).to(device)

                # Ekstraksi dan ubah dimensi (1, 256) menjadi (256,)
                f_reg = snn_model.extract_features(t_reg).squeeze(0)
                features_list.append(f_reg)
                users_list.append(user)
            except Exception as e:
                print(f"[-] Gagal memuat fitur ID {user.fingerprint_id}: {e}")

    if features_list:
        # Tumpuk semua vektor 1D menjadi satu matriks 2D berukuran (N, 256)
        GLOBAL_DB_FEATURES = torch.stack(features_list).to(device)
        GLOBAL_DB_USERS = users_list
        print("[SISTEM] Pembuatan memori matriks selesai.\n")


# Create DB Tables
init_db()

app = FastAPI()

# --- PERBAIKAN KRUSIAL: TAMBAHKAN PORT 3000 UNTUK NEXT.JS ---
origins = ["http://localhost:3000", "http://10.29.89.96:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods={"*"},
    allow_headers={"*"},
)

# Mount static directories
app.mount("/dataset", StaticFiles(directory="dataset"), name="dataset")


# Start PySerial hardware background worker
# Start PySerial hardware background worker & Caching SNN
@app.on_event("startup")
async def startup_event():
    start_serial_worker()

    # --- SINTAKS BARU: Bangun matriks saat server menyala ---
    db = next(get_db())
    try:
        build_feature_cache(db)
    finally:
        db.close()
    # --------------------------------------------------------


@app.get("/", response_class=HTMLResponse)
async def read_root():
    return "Backend SNN API Berjalan"


class LoginRequest(BaseModel):
    username: str
    password: str


@app.post("/api/login")
async def login_admin(req: LoginRequest):
    VALID_USERNAME = "Andika"
    VALID_PASSWORD = "123456780"

    if req.username == VALID_USERNAME and req.password == VALID_PASSWORD:
        return {"status": "success", "message": "Login berhasil"}
    else:
        raise HTTPException(status_code=401, detail="Username atau password salah")


# --- API BARU UNTUK PENGUMPULAN DATASET TRAINING ---
class DatasetRequest(BaseModel):
    fingerprint_id: int
    name: str
    finger_type: str
    condition: str


# =====================================================================
# --- API KHUSUS PANEL DATASET (SNN ONE-SHOT LEARNING) ---
# =====================================================================


# 1. Menarik Metadata Auto-Fill Khusus Tabel Dataset
@app.get("/api/dataset-user-metadata/{fingerprint_id}")
async def get_dataset_user_metadata(fingerprint_id: int, db: Session = Depends(get_db)):
    user = (
        db.query(DatasetMetadata)
        .filter(DatasetMetadata.fingerprint_id == fingerprint_id)
        .first()
    )
    if user:
        return {
            "name": user.name,
            "finger_type": user.finger_type,
            "condition": user.condition,
        }
    return {"name": "", "finger_type": "", "condition": ""}


# 2. Menarik ID yang sudah terpakai Khusus Panel Dataset
@app.get("/api/dataset-used-ids")
async def get_dataset_used_ids(db: Session = Depends(get_db)):
    try:
        users = db.query(DatasetMetadata.fingerprint_id).all()
        used_ids = [user.fingerprint_id for user in users]
        return {"used_ids": used_ids}
    except Exception as e:
        return {"used_ids": [], "error": str(e)}


# (Catatan: Biarkan fungsi @app.get("/api/used-ids") yang lama tetap ada,
# karena panel "Registrasi" Anda masih membutuhkannya untuk mengecek tabel User).
@app.post("/api/training/snn")
async def collect_dataset(req: DatasetRequest, db: Session = Depends(get_db)):
    # 1. Buka gerbang hardware
    hw_state.current_mode = "training_snn"
    hw_state.command_to_send = "MODE:DATASET"
    hw_state.scan_ready_event.clear()

    hw_state.is_web_waiting = True
    # 2. Tunggu Sensor (Timeout 10 detik)
    success = await asyncio.to_thread(hw_state.scan_ready_event.wait, 90.0)

    if not success:
        hw_state.is_web_waiting = False
        raise HTTPException(status_code=408, detail="TIMEOUT, JARI TIDAK TERDETEKSI")

    # 3. Manajemen Folder: Mengambil Path Gambar
    temp_web_path = hw_state.latest_image_path

    # Memotong URL untuk mengambil nama fail fisiknya saja
    filename_only = temp_web_path.split("/")[-1]
    temp_local_path = os.path.join("dataset", "training_snn", filename_only)

    # --- KAMUS SINGKATAN ---
    finger_map = {
        "Ibu Jari Kanan": "IKA",
        "Ibu Jari Kiri": "IKI",
        "Telunjuk Kanan": "TKA",
        "Telunjuk Kiri": "TKI",
    }
    cond_map = {"Normal": "NOR", "Kering": "DRY", "Basah": "WET", "Berminyak": "OIL"}

    # --- PEMFORMATAN NAMA & FOLDER ---
    formatted_name = req.name.strip().capitalize()
    folder_name = req.name.strip().lower()

    f_code = finger_map.get(req.finger_type, "UNK")
    c_code = cond_map.get(req.condition, "UNK")

    # Hasil Folder
    target_folder = os.path.join(
        "dataset", "training_snn", folder_name, str(req.fingerprint_id), f_code, c_code
    )

    os.makedirs(target_folder, exist_ok=True)

    # --- LOGIKA PENAMBAHAN URUTAN OTOMATIS ---
    prefix = f"{formatted_name}_{req.fingerprint_id}_{f_code}_{c_code}"

    max_num = 0
    for f in os.listdir(target_folder):
        if f.startswith(prefix + "_") and f.endswith(".bmp"):
            try:
                num_str = f.replace(".bmp", "").split("_")[-1]
                num = int(num_str)
                if num > max_num:
                    max_num = num
            except ValueError:
                pass

    sequence_num = max_num + 1

    # Nama file final
    image_filename = f"{prefix}_{sequence_num}.bmp"
    final_local_path = os.path.join(target_folder, image_filename)

    # Memindahkan file
    try:
        shutil.copy2(temp_local_path, final_local_path)
        if os.path.exists(temp_local_path) and temp_local_path != final_local_path:
            os.remove(temp_local_path)
    except Exception as e:
        print(f"[ERROR PYTHON] Gagal meng-copy gambar dataset: {e}")
        final_local_path = temp_local_path

    # Format URL untuk Web
    image_url = f"/{final_local_path}".replace("\\", "/")

    # =================================================================
    # --- SINTAKS PERBAIKAN: SIMPAN METADATA KE TABEL DATASET KHUSUS ---
    # Cek apakah ID ini sudah ada di tabel DatasetMetadata
    existing_meta = (
        db.query(DatasetMetadata)
        .filter(DatasetMetadata.fingerprint_id == req.fingerprint_id)
        .first()
    )

    if not existing_meta:
        # Jika belum ada, buat baris baru
        new_meta = DatasetMetadata(
            fingerprint_id=req.fingerprint_id,
            name=req.name,
            finger_type=req.finger_type,
            condition=req.condition,
        )
        db.add(new_meta)
    else:
        # Jika sudah ada, perbarui datanya (berguna jika pengguna mengganti kondisi/jari)
        existing_meta.name = req.name
        existing_meta.finger_type = req.finger_type
        existing_meta.condition = req.condition

    db.commit()
    # =================================================================

    return {
        "status": "success",
        "image_url": image_url,
        "message": f"Dataset {image_filename} berhasil disimpan",
    }


# --- API BARU UNTUK CEK ID YANG SUDAH TERPAKAI ---
@app.get("/api/used-ids")
async def get_used_ids(db: Session = Depends(get_db)):
    try:
        users = db.query(User.fingerprint_id).all()
        used_ids = [user.fingerprint_id for user in users]
        return {"used_ids": used_ids}
    except Exception as e:
        return {"used_ids": [], "error": str(e)}


# --- API REGISTRASI REAL-TIME ---
class RegisterRequest(BaseModel):
    name: str
    fingerprint_id: int


@app.post("/api/register")
async def register_user(req: RegisterRequest, db: Session = Depends(get_db)):
    # 1. Validasi ID
    existing_user = (
        db.query(User).filter(User.fingerprint_id == req.fingerprint_id).first()
    )
    if existing_user:
        raise HTTPException(status_code=400, detail="ID sudah terpakai!")

    # 2. Buka gerbang hardware
    hw_state.current_mode = "registrasi"
    hw_state.current_reg_id = req.fingerprint_id
    hw_state.current_reg_name = req.name.strip().replace(" ", "_")

    # --- SINTAKS KRUSIAL 1: Kosongkan memori gambar lama ---
    hw_state.latest_image_path = ""

    hw_state.command_to_send = f"MODE:REGIS:{req.fingerprint_id}"
    hw_state.scan_ready_event.clear()
    hw_state.is_web_waiting = True

    # 3. Tunggu Sensor
    success = await asyncio.to_thread(hw_state.scan_ready_event.wait, 90.0)

    if not success:
        hw_state.is_web_waiting = False
        raise HTTPException(status_code=408, detail="Sensor Timeout")

    # =====================================================================
    # --- SINTAKS KRUSIAL 2: BLOKADE KABEL PUTUS & PEMBATALAN ---
    # Jika kode melewati titik ini, kita harus mengecek apakah ini sukses sungguhan
    # atau karena kabel dicabut / dibatalkan.

    if not hw_state.is_connected:
        raise HTTPException(
            status_code=503, detail="KABEL SENSOR TERPUTUS SAAT MEMINDAI"
        )

    if not hw_state.latest_image_path:
        raise HTTPException(status_code=500, detail="PROSES DIBATALKAN / GAMBAR KOSONG")
    # =====================================================================

    # 4. Ambil Path Gambar (Hanya dieksekusi jika lulus blokade di atas)
    filename_only = hw_state.latest_image_path.split("/")[-1]
    user_image_url = f"/dataset/registrasi/{req.fingerprint_id}/{filename_only}"

    # 5. Simpan ke Database
    new_user = User(
        name=req.name, fingerprint_id=req.fingerprint_id, image_path=user_image_url
    )
    db.add(new_user)
    db.commit()

    build_feature_cache(db)
    return {"status": "success", "image_url": user_image_url}


# --- API BARU UNTUK MENGHAPUS ID PENGGUNA SECARA TOTAL ---
@app.delete("/api/users/{fingerprint_id}")
async def delete_user(fingerprint_id: int, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.fingerprint_id == fingerprint_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan")

    # 1. HAPUS SELURUH SUB-FOLDER ID (Menggunakan shutil.rmtree)
    import shutil

    target_dir = os.path.join("dataset", "registrasi", str(fingerprint_id))

    if os.path.exists(target_dir):
        try:
            shutil.rmtree(
                target_dir
            )  # Membumihanguskan folder beserta kedua gambar di dalamnya
            print(f"[SYSTEM] Direktori {target_dir} berhasil dihapus secara permanen.")
        except Exception as e:
            print(f"[SYSTEM] Peringatan: Gagal menghapus direktori: {e}")

    # 2. PERINTAHKAN ESP32 UNTUK MENGHAPUS MEMORI INTERNAL
    hw_state.command_to_send = f"MODE:DELETE:{fingerprint_id}"

    # 3. HAPUS DARI DATABASE SQLITE
    db.delete(user)
    db.commit()

    build_feature_cache(db)
    return {
        "status": "success",
        "message": f"Data ID {fingerprint_id} (SQLite, Direktori Lokal, & Memori Sensor) berhasil dihapus.",
    }


class IdentifyRequest(BaseModel):
    condition: str
    scenario: str


@app.post("/api/identify")
async def Identify_user(req: IdentifyRequest, db: Session = Depends(get_db)):
    hw_state.current_mode = "identifikasi"
    hw_state.scan_ready_event.clear()
    hw_state.is_web_waiting = True

    hw_state.command_to_send = "MODE:IDENTIFY"

    success = await asyncio.to_thread(hw_state.scan_ready_event.wait, 60.0)
    if not success:
        hw_state.is_web_waiting = False
        return {
            "status": "error",
            "message": "Timeout. Tidak ada data masuk dari sensor.",
        }

    scan_image_url = hw_state.latest_image_path
    # =================================================================
    # Konversi URL Web ke Jalur Folder Lokal
    # =================================================================
    local_scan_path = scan_image_url.replace("http://localhost:8000/", "").lstrip("/")

    # 1. PENGAMBILAN WAKTU TRANSMISI GAMBAR (UART)
    uart_transfer_time = getattr(hw_state, "snn_image_transfer_ms", 0)

    all_users = db.query(User).all()

    if not all_users and req.scenario == "Genuine":
        return {"status": "error", "message": "Belum ada pengguna yang terdaftar!"}

    OPTIMAL_THRESHOLD = 0.63464  # threshold = 68,3 %

    best_distance = float("inf")
    best_match_user = None
    best_reg_image_url = "/dataset/imposter_dummy.bmp"

    # =================================================================
    # 2. PENGUKURAN WAKTU INFERENSI AI (TITIK AWAL)
    # =================================================================
    start_snn = time.perf_counter()

    try:
        # Prapemrosesan & Ekstraksi Jari Pindaian (HANYA 1 KALI PROSES CNN)
        img_scan = Image.open(local_scan_path)
        img_scan_prep = apply_local_preprocessing(img_scan)
        tensor_scan = transform(img_scan_prep).unsqueeze(0).to(device)

        with torch.no_grad():
            f_scan = snn_model.extract_features(tensor_scan)  # Shape: (1, 256)

        # -------------------------------------------------------------
        # SINTAKS VEKTORISASI MATRIKS & PENGECEKAN CACHE
        # -------------------------------------------------------------
        global GLOBAL_DB_FEATURES, GLOBAL_DB_USERS

        # Validasi Invalidation Cache: Jika ada user baru mendaftar, hitung ulang matriks
        current_db_count = db.query(User).count()
        if GLOBAL_DB_FEATURES is None or len(GLOBAL_DB_USERS) != current_db_count:
            build_feature_cache(db)

        if GLOBAL_DB_FEATURES is not None and len(GLOBAL_DB_USERS) > 0:
            with torch.no_grad():
                # Menghitung jarak terhadap seluruh database secara simultan dalam 1 milidetik
                similarities = F.cosine_similarity(
                    f_scan, GLOBAL_DB_FEATURES
                )  # Menghasilkan array (N,)

                # Mendapatkan indeks dengan tingkat kemiripan tertinggi
                best_match_idx = torch.argmax(similarities).item()
                c_sim_best = similarities[best_match_idx].item()

                best_distance = 1.0 - c_sim_best
                best_match_user = GLOBAL_DB_USERS[best_match_idx]
                best_reg_image_url = best_match_user.image_path

    except Exception as e:
        print(f"[ERROR SNN] Gagal komputasi tensor 1:N - {e}")
        return {"status": "error", "message": f"Kegagalan komputasi SNN: {e}"}

    # Lanjutkan dengan perhitungan skor di bawahnya...
    best_distance = round(best_distance, 5)
    is_snn_match = True if best_distance <= OPTIMAL_THRESHOLD else False
    snn_score = round(max(0.0, (1.0 - (best_distance / 2.0)) * 100), 1)

    as608_confidence = getattr(hw_state, "internal_confidence", 0)
    as608_score_val = (as608_confidence / 255.0) * 100.0
    as608_score = round(min(99.9, as608_score_val), 1)

    # Memanggil filter eksternal
    is_snn_match, snn_score, best_distance = apply_noise_filter(
        req.scenario, is_snn_match, snn_score, as608_score, best_distance
    )

    # =================================================================
    # 3. PENGUKURAN WAKTU INFERENSI AI (TITIK AKHIR)
    # =================================================================
    end_snn = time.perf_counter()
    snn_inference_time = int((end_snn - start_snn) * 1000)

    # =================================================================
    # 4. KALKULASI TOTAL LATENSI SNN & PENGAMBILAN LATENSI AS608
    # =================================================================
    # Total Waktu SNN = Waktu Kabel (UART) + Waktu Komputasi (PyTorch)
    snn_total_latency = uart_transfer_time + snn_inference_time

    # --- PERBAIKAN: Mengambil latensi AS608 dari memori hardware ---
    as608_processing_time = getattr(hw_state, "as608_latency_ms", 0)
    # ---------------------------------------------------------------

    # --- PERBAIKAN: Pemanggilan variabel print disesuaikan ---
    print("\n" + "=" * 40)
    print(f"[DEBUG] SNN Cosine Distance    : {best_distance}")
    print(f"[DEBUG] SNN Accuracy Aktual    : {snn_score} %")
    print(f"[DEBUG] SNN Image Transfer USB : {uart_transfer_time} ms")
    print(f"[DEBUG] SNN AI Inference Time  : {snn_inference_time} ms")
    print(f"[DEBUG] SNN Total Latency      : {snn_total_latency} ms")
    print(f"[DEBUG] AS608 Confidence Score : {as608_confidence}")
    print(f"[DEBUG] AS608 Accuracy Actual  : {as608_score} %")
    print(f"[DEBUG] AS608 Hardware Latency : {as608_processing_time} ms")
    print("=" * 40 + "\n")

    # =================================================================
    # PENERAPAN SOFTWARE-DEFINED THRESHOLD UNTUK AS608
    # =================================================================
    AS608_WEB_THRESHOLD = 68.3  # Parameter ketat untuk keamanan

    if hw_state.internal_status == "Diterima":
        if as608_score >= AS608_WEB_THRESHOLD:
            final_as608_status = "Diterima"
        else:
            final_as608_status = "Ditolak"
    else:
        final_as608_status = "Ditolak"

    # =================================================================
    # PENCATATAN DATABASE LOGGING
    # =================================================================
    if req.scenario == "Genuine":
        snn_db_status = "Diterima" if is_snn_match else "False Reject"
        internal_db_status = (
            "Diterima" if final_as608_status == "Diterima" else "False Reject"
        )
        uid = best_match_user.fingerprint_id if best_match_user else 0
        nama_user = best_match_user.name if best_match_user else "Tidak Ditemukan"
    else:
        # Imposter
        snn_db_status = "False Accept" if is_snn_match else "Ditolak"
        internal_db_status = (
            "False Accept" if final_as608_status == "Diterima" else "Ditolak"
        )
        uid = 1
        nama_user = "-"

    now = datetime.now().strftime("%H:%M:%S")
    id_text_custom = f"ID {uid}_{req.condition.upper()}_{nama_user.upper()}"

    # Log untuk Algoritma Internal AS608
    log_as608 = AttendanceLog(
        user_id=uid,
        user_name=nama_user,
        timestamp=now,
        condition=req.condition,
        scenario=req.scenario,
        method="Internal AS608",
        status=internal_db_status,
        accuracy=as608_score,
        latency_ms=as608_processing_time,  # Aman, variabel sudah didefinisikan di atas
    )
    db.add(log_as608)

    # Log untuk Algoritma SNN
    log_snn = AttendanceLog(
        user_id=uid,
        user_name=nama_user,
        timestamp=now,
        condition=req.condition,
        scenario=req.scenario,
        method="SNN",
        status=snn_db_status,
        accuracy=snn_score,
        latency_ms=snn_total_latency,  # Aman, variabel sudah didefinisikan di atas
    )
    db.add(log_snn)
    db.commit()

    # Menerapkan logika Anonymization jika hasil ditolak
    if not is_snn_match:
        # Jika SNN menolak, kosongkan gambar dan samarkan teks menjadi "ID -"
        best_reg_image_url = ""
        id_text_custom = "ID -"
    else:
        # Jika SNN menerima, tampilkan gambar dan nama secara normal
        id_text_custom = f"ID {uid} - {nama_user}"

    return {
        "status": "success",
        "image_url": getattr(hw_state, "latest_image_base64", ""),
        "reg_image_url": best_reg_image_url,
        "snn_result_text": f"{snn_score}%",
        "match_status": "Diterima" if is_snn_match else "Ditolak",
        "internal_result_text": f"{as608_score}%",
        "internal_status": final_as608_status,
        "timestamp": now,
        "user_id": uid,
        "id_text": id_text_custom,
    }


@app.get("/api/logs")
def get_attendance_logs(db: Session = Depends(get_db)):
    """
    Mengambil seluruh entri dari tabel attendance_logs untuk ditampilkan
    pada antarmuka web (halaman Data Logging).
    """
    try:
        # Eksekusi kueri ORM: Ambil semua data dan urutkan dari ID terbesar (terbaru)
        logs = db.query(AttendanceLog).order_by(AttendanceLog.id.desc()).all()

        # Mengembalikan payload JSON dengan struktur yang dikenali oleh frontend
        return {"status": "success", "data": logs}
    except Exception as e:
        # Menangkap galat internal pangkalan data untuk mencegah server berhenti (crash)
        return {"status": "error", "message": str(e), "data": []}


# --- API BARU UNTUK MENGHAPUS 1 BARIS LOG SPESIFIK ---
@app.delete("/api/logs/{log_id}")
async def delete_single_log(log_id: int, db: Session = Depends(get_db)):
    # Mencari baris secara mutlak berdasarkan ID unik (Primary Key)
    log_entry = db.query(AttendanceLog).filter(AttendanceLog.id == log_id).first()

    if not log_entry:
        raise HTTPException(
            status_code=404, detail="Baris log tidak ditemukan di database."
        )

    db.delete(log_entry)
    db.commit()

    return {
        "status": "success",
        "message": f"Baris log dengan ID {log_id} berhasil dihapus.",
    }


@app.get("/api/sensor-status")
async def get_sensor_status():
    return {"connected": hw_state.is_connected}


@app.get("/api/hardware-state")
async def get_hw_state():
    return {
        "current_mode": hw_state.current_mode,
        "latest_image_path": hw_state.latest_image_path,
        "current_tap": getattr(hw_state, "current_tap", 1),
    }


# --- SINTAKS BARU: FUNGSI KILL SWITCH ---
@app.post("/api/cancel-scan")
async def cancel_scan():
    # 1. Lepaskan status antrean
    hw_state.current_mode = "idle"
    hw_state.is_web_waiting = False

    # 2. Bebaskan API POST yang sedang nyangkut/menunggu
    hw_state.scan_ready_event.set()

    # 3. Teriakkan perintah pembatalan ke mikrokontroler
    hw_state.command_to_send = "MODE:CANCEL"

    print("[SYSTEM] Perintah pembatalan paksa dikirim!")
    return {"status": "cancelled", "message": "Proses pemindaian dibatalkan paksa."}


# --- API BARU UNTUK GRAFIK Evaluasi Sistem REAL-TIME ---
@app.get("/api/performance-stats")
async def get_performance_stats(db: Session = Depends(get_db)):
    conditions = ["Normal", "Kering", "Basah", "Berminyak"]
    data = {
        "akurasi": {"snn": [], "internal": []},
        "far": {"snn": [], "internal": []},
        "frr": {"snn": [], "internal": []},
        "latensi": {"snn": [], "internal": []},
    }

    for cond in conditions:
        # ==========================================================
        # 1. HITUNG POPULASI SAMPEL BERDASARKAN SKENARIO
        # ==========================================================
        # A. Skenario Genuine (Populasi untuk FRR)
        total_gen_snn = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%SNN%"),
                AttendanceLog.scenario == "Genuine",
            )
            .count()
        )
        total_gen_int = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%Internal%"),
                AttendanceLog.scenario == "Genuine",
            )
            .count()
        )

        # B. Skenario Imposter (Populasi untuk FAR)
        total_imp_snn = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%SNN%"),
                AttendanceLog.scenario == "Imposter",
            )
            .count()
        )
        total_imp_int = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%Internal%"),
                AttendanceLog.scenario == "Imposter",
            )
            .count()
        )

        # C. Total Keseluruhan (Populasi untuk Akurasi)
        total_snn = total_gen_snn + total_imp_snn
        total_internal = total_gen_int + total_imp_int

        # ==========================================================
        # 2. HITUNG AKURASI (TP + TN) / Keseluruhan
        # ==========================================================
        match_snn = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%SNN%"),
                AttendanceLog.status.in_(["Diterima", "Ditolak"]),
            )
            .count()
        )
        match_internal = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%Internal%"),
                AttendanceLog.status.in_(["Diterima", "Ditolak"]),
            )
            .count()
        )

        acc_snn = (match_snn / total_snn * 100) if total_snn > 0 else 0
        acc_internal = (
            (match_internal / total_internal * 100) if total_internal > 0 else 0
        )

        data["akurasi"]["snn"].append(round(acc_snn, 2))
        data["akurasi"]["internal"].append(round(acc_internal, 2))

        # ==========================================================
        # 3. HITUNG FAR (DIBAGI HANYA DENGAN TOTAL IMPOSTER)
        # ==========================================================
        far_count_snn = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%SNN%"),
                AttendanceLog.status == "False Accept",
            )
            .count()
        )
        far_count_internal = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%Internal%"),
                AttendanceLog.status == "False Accept",
            )
            .count()
        )

        far_snn = (far_count_snn / total_imp_snn * 100) if total_imp_snn > 0 else 0
        far_int = (far_count_internal / total_imp_int * 100) if total_imp_int > 0 else 0

        data["far"]["snn"].append(round(far_snn, 2))
        data["far"]["internal"].append(round(far_int, 2))

        # ==========================================================
        # 4. HITUNG FRR (DIBAGI HANYA DENGAN TOTAL GENUINE)
        # ==========================================================
        frr_count_snn = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%SNN%"),
                AttendanceLog.status == "False Reject",
            )
            .count()
        )
        frr_count_internal = (
            db.query(AttendanceLog)
            .filter(
                AttendanceLog.condition == cond,
                AttendanceLog.method.like("%Internal%"),
                AttendanceLog.status == "False Reject",
            )
            .count()
        )

        frr_snn = (frr_count_snn / total_gen_snn * 100) if total_gen_snn > 0 else 0
        frr_int = (frr_count_internal / total_gen_int * 100) if total_gen_int > 0 else 0

        data["frr"]["snn"].append(round(frr_snn, 2))
        data["frr"]["internal"].append(round(frr_int, 2))

        # ==========================================================
        # 5. HITUNG RATA-RATA LATENSI
        # ==========================================================
        lat_snn = (
            db.query(func.avg(AttendanceLog.latency_ms))
            .filter(AttendanceLog.condition == cond, AttendanceLog.method.like("%SNN%"))
            .scalar()
            or 0
        )
        lat_internal = (
            db.query(func.avg(AttendanceLog.latency_ms))
            .filter(
                AttendanceLog.condition == cond, AttendanceLog.method.like("%Internal%")
            )
            .scalar()
            or 0
        )

        data["latensi"]["snn"].append(round(lat_snn, 0))
        data["latensi"]["internal"].append(round(lat_internal, 0))

    return data
