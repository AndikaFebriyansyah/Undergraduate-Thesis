import threading
import time
import serial
import os
import numpy as np
from PIL import Image


# Membuat "Shared Memory" antara Hardware dan Web
class HardwareState:
    def __init__(self):
        self.latest_image_path = ""
        self.internal_status = "Menunggu"  # Ubah default agar web tahu status awal
        self.internal_confidence = 0
        self.scan_ready_event = threading.Event()
        self.is_web_waiting = False  # GERBANG BARU
        self.current_mode = ""  # <--- PENANDA BARU: "registrasi" atau "identifikasi"
        self.is_connected = False
        self.command_to_send = ""
        self.current_reg_id = ""  # Menampung angka ID (misal: 4)
        self.current_reg_name = ""  # Menampung nama (misal: andika)
        self.current_tap = 1  # Menampung urutan ketukan jari (1 atau 2)
        self.t_image_end = 0.0
        self.snn_image_transfer_ms = 0
        self.as608_latency_ms = 0

        # --- TAMBAHKAN BARIS INI ---
        self.latest_image_base64 = ""
        # ---------------------------


hw_state = HardwareState()


def serial_worker_loop():
    global hw_state
    port_name = "COM4"
    baud_rate = 115200  # Pastikan di ESP32 juga sudah 115200
    expected_bytes = 36864
    # SINTAKS BARU: Pelacak waktu pesan terakhir dari ESP32

    print(f"Membuka jalur Hardware di latar belakang ({port_name})...")

    # --- OUTER LOOP: Bertugas untuk terus mencoba menyambung ulang ---
    while True:
        try:
            ser = serial.Serial(port_name, baud_rate, timeout=1)
            hw_state.is_connected = True
            print(f"SUKSES: Terhubung ke ESP32 di {port_name}")

            # --- INNER LOOP: Bertugas membaca data selama kabel tersambung ---
            while True:
                # --- SINTAKS BARU: PENULISAN PERINTAH KE ESP32 ---
                if hw_state.command_to_send != "":
                    hw_state.hw_start_time = time.perf_counter()
                    # Mengirim perintah ke ESP32 diakhiri dengan enter (\n)
                    ser.write((hw_state.command_to_send + "\n").encode("utf-8"))
                    print(
                        f"[PYTHON] Mengirim perintah ke ESP32: {hw_state.command_to_send}"
                    )
                    hw_state.command_to_send = ""  # Kosongkan setelah terkirim
                # -------------------------------------------------

                if ser.in_waiting > 0:
                    try:
                        # Membaca baris teks biasa untuk status
                        line = ser.readline().decode("utf-8", errors="ignore").strip()

                        if line:
                            # --- MEMBACA HEARTBEAT SENSOR ---
                            if line == "STATUS:SENSOR_READY":
                                hw_state.is_connected = True

                            elif line == "STATUS:SENSOR_ERROR":
                                hw_state.is_connected = False
                                print(
                                    "[-] Peringatan: Kabel AS608 terputus dari ESP32!"
                                )

                            elif line.startswith("HASIL_INTERNAL:"):
                                # 1. Skenario Identifikasi Berhasil
                                if "COCOK" in line:
                                    hw_state.internal_status = "Diterima"

                                # 2. Skenario Registrasi Berhasil
                                elif "REGISTRASI_SUKSES" in line:
                                    hw_state.internal_status = "Registrasi Berhasil"
                                    print(f"[PYTHON] Konfirmasi Sensor: {line}")

                                    # --- SINTAKS PERBAIKAN 3: BUKA GERBANG DI SINI ---
                                    if (
                                        hw_state.current_mode == "registrasi"
                                        and hw_state.is_web_waiting
                                    ):
                                        hw_state.is_web_waiting = False
                                        hw_state.scan_ready_event.set()  # Web baru akan "Selesai" di titik ini!

                                # Jika kabel putus saat ESP32 sedang diam
                                elif line == "STATUS:SENSOR_ERROR":
                                    hw_state.is_connected = False
                                    print(
                                        "[-] Peringatan: Kabel AS608 terputus dari ESP32!"
                                    )

                                    # SINTAKS WAJIB: Lepaskan API yang tertahan
                                    if hw_state.is_web_waiting:
                                        hw_state.is_web_waiting = False
                                        hw_state.scan_ready_event.set()

                                # 3. Skenario Kegagalan (Jari miring, memori penuh, dll)
                                elif line == "HASIL_INTERNAL:GAGAL_KONEKSI":
                                    print(
                                        "[-] ESP32 melaporkan kegagalan koneksi ke sensor!"
                                    )
                                    hw_state.is_connected = False
                                    if hw_state.is_web_waiting:
                                        hw_state.is_web_waiting = False
                                        hw_state.scan_ready_event.set()  # Lepaskan agar ditangkap oleh blokade main.py

                                # --- SINTAKS MUTLAK YANG HILANG: TANGKAP KEGAGALAN EKSTRAKSI ---
                                elif "GAGAL" in line:
                                    print(f"[-] Kegagalan Internal Sensor: {line}")
                                    hw_state.latest_image_path = ""  # Kosongkan agar ditolak secara paksa oleh main.py

                                    if hw_state.is_web_waiting:
                                        hw_state.is_web_waiting = False
                                        hw_state.scan_ready_event.set()

                                # 4. Skenario Identifikasi Gagal / Ditolak
                                else:
                                    hw_state.internal_status = "Ditolak"

                            elif line == "STATUS:MENGIRIM_GAMBAR_1":
                                hw_state.current_tap = 1
                                print("[PYTHON] Bersiap menerima gambar Ketukan 1...")

                            elif line == "STATUS:MENGIRIM_GAMBAR_2":
                                hw_state.current_tap = 2
                                print("[PYTHON] Bersiap menerima gambar Ketukan 2...")
                            # =========================================================

                            # =========================================================
                            # 2. SINTAKS BARU: PENANGKAP HASIL IDENTIFIKASI AS608
                            # =========================================================
                            elif line.startswith("HASIL_IDENTIFY:"):
                                parts = line.split(":")
                                if (
                                    len(parts) >= 5
                                ):  # Pastikan panjang array minimal 5 kolom
                                    status_match = parts[1]  # "MATCH" atau "NOMATCH"
                                    matched_id = int(parts[2])
                                    confidence = int(parts[3])

                                    # --- MEMBACA LATENSI AKTUAL DARI ESP32 ---
                                    # Mengambil kolom ke-4 langsung dari kalkulasi hardware sensor
                                    hw_state.as608_latency_ms = int(parts[4])
                                    if status_match == "MATCH":
                                        hw_state.internal_status = "Diterima"
                                        hw_state.internal_confidence = confidence
                                        print(
                                            f"[PYTHON] AS608 COCOK! ID: {matched_id}, Skor: {confidence}"
                                        )
                                    else:
                                        hw_state.internal_status = "Ditolak"
                                        hw_state.internal_confidence = 0
                                        print(
                                            "[PYTHON] AS608 DITOLAK! Tidak ada kecocokan di memori."
                                        )

                                # SEKARANG BUKA GERBANGNYA (Karena gambar dan hasil sudah lengkap)
                                if (
                                    hw_state.current_mode == "identifikasi"
                                    and hw_state.is_web_waiting
                                ):
                                    hw_state.is_web_waiting = False
                                    hw_state.scan_ready_event.set()
                            # =========================================================

                            # --- MODE PEMBACAAN BINER KETAT ---
                            elif line == "IMAGE_START":
                                t_transfer_start = time.perf_counter()
                                print("[PYTHON] Memulai Mode Biner... Menerima gambar!")
                                image_bytes = bytearray()
                                start_time = time.time()

                                # Hanya berhenti jika 36864 byte terkumpul atau timeout
                                while len(image_bytes) < expected_bytes:
                                    sisa_kebutuhan = expected_bytes - len(image_bytes)
                                    chunk = ser.read(min(4096, sisa_kebutuhan))

                                    if chunk:
                                        image_bytes.extend(chunk)

                                    if time.time() - start_time > 15:
                                        print(
                                            f"[TIMEOUT] Gagal! Hanya menerima {len(image_bytes)}/{expected_bytes} byte."
                                        )
                                        break

                                # Pengecekan Pasca-Akuisisi
                                if len(image_bytes) == expected_bytes:
                                    t_transfer_end = time.perf_counter()

                                    # Kalkulasi total waktu transfer serial (USB Baud Rate) dan simpan ke memori
                                    hw_state.snn_image_transfer_ms = int(
                                        (t_transfer_end - t_transfer_start) * 1000
                                    )

                                    print(
                                        f"[PYTHON] 36864 Byte utuh ditangkap dalam {hw_state.snn_image_transfer_ms} ms!"
                                    )

                                    clean_bytes = bytes(image_bytes)

                                    # --- PROSES MATRIKS GAMBAR ---
                                    img_array_1d = np.frombuffer(
                                        clean_bytes, dtype=np.uint8
                                    )
                                    img_array_8bit = np.empty(
                                        (36864 * 2,), dtype=np.uint8
                                    )
                                    img_array_8bit[0::2] = img_array_1d & 0xF0
                                    img_array_8bit[1::2] = (img_array_1d & 0x0F) << 4
                                    img_matrix = img_array_8bit.reshape((288, 256))

                                    img_matrix = np.flipud(img_matrix)
                                    img_matrix = np.fliplr(img_matrix)

                                    # --- LOGIKA PENYIMPANAN & GERBANG WEB ---
                                    if hw_state.is_web_waiting:
                                        filename = f"scan_{int(time.time())}.bmp"

                                        # --- LOGIKA PENAMAAN & PEMBUATAN SUB-FOLDER ---
                                        if hw_state.current_mode == "registrasi":
                                            # Menargetkan folder spesifik berdasarkan ID (contoh: dataset/registrasi/58)
                                            target_dir = os.path.join(
                                                "dataset",
                                                "registrasi",
                                                str(hw_state.current_reg_id),
                                            )
                                            folder_url = (
                                                f"registrasi/{hw_state.current_reg_id}"
                                            )
                                            filename = f"{hw_state.current_reg_id}_{hw_state.current_reg_name}_registrasi{hw_state.current_tap}.bmp"

                                        elif hw_state.current_mode == "training_snn":
                                            # (Untuk training_snn sementara biarkan di folder utama, akan kita pisah nanti jika perlu)
                                            target_dir = os.path.join(
                                                "dataset", "training_snn"
                                            )
                                            folder_url = "training_snn"
                                            filename = f"scan_{int(time.time())}.bmp"

                                        else:
                                            target_dir = os.path.join(
                                                "dataset", "identifikasi"
                                            )
                                            folder_url = "identifikasi"
                                            filename = f"scan_{int(time.time())}.bmp"

                                        os.makedirs(target_dir, exist_ok=True)
                                        filepath = os.path.join(target_dir, filename)

                                        img = Image.fromarray(img_matrix, "L")
                                        img.save(filepath)

                                        # =========================================================
                                        # IMPLEMENTASI ENCODING BASE64 (OPSI 2)
                                        # =========================================================
                                        import io
                                        import base64

                                        # 1. Sediakan buffer memori RAM, jangan tulis ke disk
                                        ram_buffer = io.BytesIO()

                                        # 2. Kompres citra sidik jari ke format JPEG agar payload ringan
                                        img.save(ram_buffer, format="JPEG", quality=85)

                                        # 3. Ambil data biner dari RAM dan konversi ke string Base64
                                        raw_binary_data = ram_buffer.getvalue()
                                        encoded_string = base64.b64encode(
                                            raw_binary_data
                                        ).decode("utf-8")

                                        # 4. Satukan dengan header Data URI scheme untuk HTML5
                                        hw_state.latest_image_base64 = (
                                            f"data:image/jpeg;base64,{encoded_string}"
                                        )
                                        # =================================

                                        if hw_state.current_mode == "registrasi":
                                            hw_state.latest_image_path = (
                                                f"/dataset/{folder_url}/{filename}"
                                            )
                                            print(
                                                f"[PYTHON] {filename} tersimpan di folder {target_dir}."
                                            )
                                            # JANGAN buka gerbang di sini. Tunggu hingga ESP32 mengirim "REGISTRASI_SUKSES"

                                        elif hw_state.current_mode == "training_snn":
                                            hw_state.latest_image_path = (
                                                f"/dataset/{folder_url}/{filename}"
                                            )
                                            print(
                                                f"[PYTHON] {filename} tersimpan untuk training SNN di {target_dir}."
                                            )

                                            # BUKA GERBANG HANYA UNTUK TRAINING SNN (Karena API hanya butuh gambar)
                                            hw_state.is_web_waiting = False
                                            hw_state.scan_ready_event.set()

                                        elif hw_state.current_mode == "identifikasi":
                                            hw_state.latest_image_path = (
                                                f"/dataset/{folder_url}/{filename}"
                                            )
                                            print(
                                                f"[PYTHON] Sukses: Gambar disimpan di folder '{folder_url}' ({filename})"
                                            )
                                            # JANGAN buka gerbang di sini. Tunggu hingga ESP32 mengirim "HASIL_IDENTIFY:..."

                                        else:
                                            hw_state.latest_image_path = (
                                                f"/dataset/{folder_url}/{filename}"
                                            )
                                            print(
                                                f"[PYTHON] Mode tidak spesifik. Gambar disimpan."
                                            )
                                        # =================================

                                    else:
                                        # Pasangan dari 'if hw_state.is_web_waiting:'
                                        print(
                                            "[PYTHON] Abaikan: Web tidak sedang meminta gambar."
                                        )

                                else:
                                    # Pasangan dari 'if len(image_bytes) == expected_bytes:'
                                    print(
                                        "[REJECT] Integritas gambar gagal. Ukuran byte tidak sesuai."
                                    )

                                # Selesai mode biner, otomatis kembali ke outer while untuk menunggu perintah ESP32 selanjutnya
                                # (Tidak ada break di sini agar siklus terus berjalan)

                    except serial.SerialException as e:
                        print(f"[-] KONEKSI TERPUTUS saat membaca data: {e}")
                        break
                    except Exception as e:
                        print(f"Serial Interrupted: {e}")
                        break

                time.sleep(0.01)

        except serial.SerialException:
            if hw_state.is_connected:
                print(
                    f"[-] ESP32 tidak ditemukan di {port_name}. Mencoba menyambung ulang..."
                )
            hw_state.is_connected = False
        except Exception as e:
            print(f"[ERROR HARDWARE] Tidak dapat membuka {port_name}: {e}")
            hw_state.is_connected = False
        finally:
            if "ser" in locals() and ser.is_open:
                ser.close()

        time.sleep(2)


def start_serial_worker():
    thread = threading.Thread(target=serial_worker_loop, daemon=True)
    thread.start()
