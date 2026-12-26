#include <HardwareSerial.h>
#include <FPM.h>

HardwareSerial fserial(2);
FPM finger(&fserial);
FPM_System_Params params;

#define BAUDRATE_PC 115200
#define BAUDRATE_SENSOR 57600

// --- Variabel Waktu koneksi Sensor ---
unsigned long terakhirTersambung = 0;

// --- DEKLARASI FUNGSI ---
void kirim_gambar_ke_python();
void proses_pengumpulan_dataset();
void proses_registrasi_internal(int id_target);
void hapus_id_internal(int id_target);
void proses_identifikasi_internal();
bool set_packet_len_128(void);
bool cek_koneksi_aktif();
bool cek_pembatalan_dari_python();
void cek_id_internal(int id_target);
void cek_seluruh_memori_internal();

void setup()
{

    Serial.begin(BAUDRATE_PC);
    delay(500);

    Serial.println("TERHUBUNG");
    fserial.setRxBufferSize(4096);
    fserial.begin(BAUDRATE_SENSOR, SERIAL_8N1, 16, 17); // UART2: GPIO16 (RX), GPIO17 (TX)

    delay(500);

    if (finger.begin())
    {
        finger.readParams(&params);
        Serial.println("SENSOR TERBACA");
        Serial.print("Capacity: ");
        Serial.println(params.capacity);
        Serial.print("Packet length: ");
        Serial.println(FPM::packet_lengths[params.packet_len]);

        if (!set_packet_len_128())
        {
            Serial.println("Gagal mengatur ukuran paket!");
        }
    }
    else
    {
        Serial.println("SENSOR TIDAK TERBACA");
    }
}

void loop()
{
    cek_koneksi_aktif();

    // --- MENDENGARKAN PERINTAH DARI PYTHON ---
    if (Serial.available() > 0)
    {
        String command = Serial.readStringUntil('\n');
        command.trim();

        // Mode mengumpulkan dataset
        if (command == "MODE:KUMPUL")
        {
            proses_pengumpulan_dataset();
        }
        // Mode registrasi
        else if (command.startsWith("MODE:REGIS:"))
        {
            String id_str = command.substring(11); // Ambil angka setelah "MODE:REG:"
            int target_id = id_str.toInt();

            if (target_id > 0 && target_id <= 200)
            {
                proses_registrasi_internal(target_id); // Lempar ID ke fungsi
            }
            else
            {
                Serial.println("HASIL INTERNAL:ID TIDAK VALID");
            }
        }
        // Mode untuk identifikasi pengguna
        else if (command == "MODE:IDENTIF")
        {
            proses_identifikasi_internal();
        }
        // Mode untuk mengecek 1 ID spesifik
        else if (command.startsWith("MODE:CHECK:"))
        {
            String id_str = command.substring(11);
            int target_id = id_str.toInt();

            if (target_id > 0 && target_id <= 200)
            {
                cek_id_internal(target_id);
            }
            else
            {
                Serial.println("HASILCEK:ID TIDAK VALID");
            }
        }
        // --- MODE PENGHAPUSAN ID ---
        else if (command.startsWith("MODE:DELETE:"))
        {
            String id_str = command.substring(12);
            int target_id = id_str.toInt();

            if (target_id > 0 && target_id <= 200)
            {
                hapus_id_internal(target_id);
            }
        }
        else if (command == "MODE:SCAN_ALL")
        {
            cek_seluruh_memori_internal();
        }
    }
}

// Fungsi transmisi citra dari AS608 ke Python (back end web)
void kirim_gambar_ke_python()
{
    int p = finger.downImage();
    if (p != FPM_OK)
    {
        Serial.println("Tidak bisa mentransfer gambar ke PC");
        return;
    }

    Serial.println("IMAGE_START"); //
    bool finished = false;

    while (!finished)
    {
        bool ok = finger.readRaw(FPM_OUTPUT_TO_STREAM, &Serial, &finished);
        if (!ok)
        {
            Serial.println("\nIMAGE_ERROR");
            return;
        }
        // yield();
    }
    Serial.println("\nIMAGE_END");
}

void proses_pengumpulan_dataset()
{
    int p = -1;
    Serial.println("STATUS:MENUNGGU_JARI_DATASET");

    int kaca_bersih = 0;
    while (kaca_bersih < 3)
    {
        p = finger.getImage();
        if (p == FPM_NOFINGER)
        {
            kaca_bersih++;
        }
        else if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        else
        {
            kaca_bersih = 0;
        }

        // Beri tahu Python jika dibatalkan
        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
        delay(100);
    }

    p = -1;
    while (p != FPM_OK)
    {
        p = finger.getImage();
        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }

        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
    }

    // Jeda Stabilisasi
    unsigned long start_settle = millis();
    while (millis() - start_settle < 700)
    {
        int temp = finger.getImage();
        if (temp == FPM_OK)
            p = temp;
        if (temp == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }

        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
    }

    if (p != FPM_OK)
        return;

    Serial.println("STATUS:MENGIRIM_GAMBAR");
    kirim_gambar_ke_python();

    int konfirmasi_kosong = 0;
    while (konfirmasi_kosong < 3)
    {
        p = finger.getImage();
        if (p == FPM_NOFINGER)
        {
            konfirmasi_kosong++;
        }
        else if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        else
        {
            konfirmasi_kosong = 0;
        }

        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
        delay(100);
    }
}

void proses_registrasi_internal(int id_target)
{
    int p = -1;
    Serial.print("STATUS:MENUNGGU_JARI_REG_1_UNTUK_ID_");
    Serial.println(id_target);

    while (p != FPM_OK)
    {
        p = finger.getImage();

        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    unsigned long start_settle = millis();
    while (millis() - start_settle < 700)
    {
        int temp = finger.getImage();
        if (temp == FPM_OK)
            p = temp;
        if (temp == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    Serial.println("STATUS:MENGIRIM_GAMBAR_1");
    kirim_gambar_ke_python();

    p = finger.image2Tz(1);
    if (p != FPM_OK)
    {
        Serial.println("HASIL_INTERNAL:GAGAL_EKSTRAKSI");
        return;
    }

    Serial.println("STATUS:ANGKAT_JARI");

    unsigned long jeda_asli = millis();
    while (millis() - jeda_asli < 2000)
    {
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    p = FPM_OK;
    while (p != FPM_NOFINGER)
    {
        p = finger.getImage();

        // Pengecekan mutlak kabel putus / pembatalan di tengah jalan
        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    Serial.println("STATUS:MENUNGGU_JARI_REG_2");
    p = -1;
    while (p != FPM_OK)
    {
        p = finger.getImage();
        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    start_settle = millis();
    while (millis() - start_settle < 700)
    {
        int temp = finger.getImage();
        if (temp == FPM_OK)
            p = temp;
        if (temp == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
            return;
        yield();
    }

    Serial.println("STATUS:MENGIRIM_GAMBAR_2");
    kirim_gambar_ke_python();

    p = finger.image2Tz(2);
    if (p != FPM_OK)
    {
        Serial.println("HASIL_INTERNAL:GAGAL_EKSTRAKSI");
        return;
    }

    p = finger.createModel();
    if (p != FPM_OK)
    {
        Serial.println("HASIL_INTERNAL:GAGAL_COCOK_REGISTRASI");
        return;
    }

    p = finger.storeModel(id_target);
    if (p == FPM_OK)
    {
        Serial.print("HASIL_INTERNAL:REGISTRASI_SUKSES_ID_");
        Serial.println(id_target);
    }
    else
    {
        Serial.println("HASIL_INTERNAL:GAGAL_SIMPAN");
    }
}

// Fungsi khusus untuk mengosongkan slot memori internal AS608
void hapus_id_internal(int id_target)
{
    Serial.print("STATUS:MENGHAPUS_MEMORI_ID_");
    Serial.println(id_target);

    // Perintah untuk menghapus template
    int p = finger.deleteModel(id_target);

    if (p == FPM_OK)
    {
        Serial.print("HASIL_INTERNAL:HAPUS_SUKSES_ID_");
        Serial.println(id_target);
    }
    else
    {
        Serial.println("HASIL_INTERNAL:GAGAL_HAPUS");
    }
}

void proses_identifikasi_internal()
{
    int p = -1;
    Serial.println("STATUS:MENUNGGU_JARI_identifikasi");

    int kaca_bersih = 0;
    while (kaca_bersih < 3)
    {
        p = finger.getImage();
        if (p == FPM_NOFINGER)
            kaca_bersih++;
        else if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        else
            kaca_bersih = 0;

        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
        delay(100);
    }

    // Tunggu jari menempel
    p = -1;
    while (p != FPM_OK)
    {
        p = finger.getImage();
        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
    }

    // Jeda stabilisasi pindaian
    unsigned long start_settle = millis();
    while (millis() - start_settle < 700)
    {
        int temp = finger.getImage();
        if (temp == FPM_OK)
            p = temp;
        if (temp == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
    }

    // Kirim Gambar Mentah ke Python (Untuk diproses SNN)
    Serial.println("STATUS:MENGIRIM_GAMBAR");
    kirim_gambar_ke_python();

    unsigned long start_as608_hardware = millis();
    // 5. Ekstraksi dan Pencarian Internal AS608
    p = finger.image2Tz(1);
    if (p != FPM_OK)
    {
        Serial.println("HASIL_VERIFY:NOMATCH:0:0");
        return;
    }

    // Deklarasi variabel penampung ID dan Skor untuk dilempar sebagai pointer
    uint16_t match_id = 0;
    uint16_t match_score = 0;

    // FPM.h menggunakan searchDatabase yang membutuhkan alamat memori (&)
    p = finger.searchDatabase(&match_id, &match_score);

    // TITIK AKHIR: Tepat setelah keputusan "MATCH" atau "NOMATCH" didapatkan dari sensor
    unsigned long total_as608_latency = millis() - start_as608_hardware;
    if (p == FPM_OK)
    {
        // Ditemukan kecocokan (Format Baru: HASIL_VERIFY:MATCH:ID:CONFIDENCE:LATENSI)
        Serial.print("HASIL_VERIFY:MATCH:");
        Serial.print(match_id);
        Serial.print(":");
        Serial.print(match_score);
        Serial.print(":");
        Serial.println(total_as608_latency); // Mengirim data latensi murni hardware ke Python
    }
    else
    {
        // Tidak ditemukan kecocokan (FPM_NOTFOUND)
        Serial.print("HASIL_VERIFY:NOMATCH:0:0:");
        Serial.println(total_as608_latency);
    }

    // Tunggu jari diangkat agar siap untuk pemindaian berikutnya
    p = FPM_OK;
    while (p != FPM_NOFINGER)
    {
        p = finger.getImage();
        if (p == FPM_PACKETRECIEVEERR)
        {
            Serial.println("HASIL_INTERNAL:GAGAL_KONEKSI");
            return;
        }
        if (cek_pembatalan_dari_python())
        {
            Serial.println("DIBATALKAN_OLEH_WEB");
            return;
        }
        yield();
    }
}

// Mengatur Ukuran Packet
bool set_packet_len_128(void)
{
    int16_t p = finger.setParam(FPM_SETPARAM_PACKET_LEN, FPM_PLEN_128);

    if (p == FPM_OK)
    {
        Serial.println("PLEN_OK");
        return true;
    }
    else
    {
        Serial.println("PLEN_FAIL");
        return false;
    }
}

bool cek_koneksi_aktif()
{
    if (millis() - terakhirTersambung >= 5000)
    {
        terakhirTersambung = millis();

        if (finger.readParams(&params) == FPM_OK)
        {
            Serial.println("STATUS:SENSOR_READY");
            return true;
        }
        else
        {
            Serial.println("STATUS:SENSOR_ERROR");
            return false;
        }
    }
    return true;
}

// Fungsi untuk memantau perintah pembatalan di tengah-tengah proses
bool cek_pembatalan_dari_python()
{
    // Cek apakah ada data biner yang masuk di port serial
    if (Serial.available())
    {

        char karakter_pertama = Serial.peek();

        if (karakter_pertama != 'C' && karakter_pertama != 'c')
        {
            return false;
        }

        String cmd = Serial.readStringUntil('\n');
        if (cmd.indexOf("CANCEL") >= 0)
        {
            return true; // Picu fungsi pembatalan
        }
    }
    return false;
}

// Fungsi khusus untuk mengecek ketersediaan ID di dalam EEPROM AS608
void cek_id_internal(int id_target)
{
    Serial.print("STATUS:MENGECEK_MEMORI_ID_");
    Serial.println(id_target);

    int p = finger.loadModel(id_target);

    if (p == FPM_OK)
    {
        Serial.print("HASIL_CEK:ID_");
        Serial.print(id_target);
        Serial.println("_TERISI_DAN_VALID");
    }
    else
    {
        Serial.print("HASIL_CEK:ID_");
        Serial.print(id_target);
        Serial.println("_KOSONG_ATAU_RUSAK");
    }
}

// Fungsi khusus untuk memindai seluruh blok memori sensor secara berurutan
void cek_seluruh_memori_internal()
{
    Serial.println("\n==================================");
    Serial.println("MEMULAI PEMINDAIAN MEMORI AS608...");
    Serial.println("==================================");

    int total_terisi = 0;

    for (int i = 1; i <= params.capacity; i++)
    {
        int p = finger.loadModel(i);

        if (p == FPM_OK)
        {
            Serial.print("-> SLOT TERISI: ID ");
            Serial.println(i);
            total_terisi++;
        }
        yield();
    }

    Serial.println("----------------------------------");
    Serial.print("TOTAL ID TERSIMPAN DI SENSOR: ");
    Serial.println(total_terisi);
    Serial.println("==================================\n");
}