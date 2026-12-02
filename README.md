# NOC Topology Visualizer (MikroTik & LibreNMS)

Aplikasi visualisasi topologi jaringan port-to-port berbasis web untuk tim Network Operations Center (NOC). Mengintegrasikan data inventaris dan discovery LLDP/MNDP secara otomatis dari **LibreNMS** tanpa membebani router secara langsung.

---

## 🌟 Fitur Utama

1. **Port-Level Connection (Port-to-Port Wiring):**
   * Garis koneksi ditarik secara spesifik dari port fisik/VLAN asal ke port fisik/VLAN tujuan (bukan sekadar antar-kotak perangkat).
   * Mendukung koneksi SFP, Ethernet, dan Trunk VLAN.

2. **Auto Discovery via LibreNMS REST API:**
   * Otomatis membaca protokol tetangga (LLDP / MNDP) dari LibreNMS.
   * Port yang memiliki link aktif (*active link/trunk*) otomatis diprioritaskan di bagian atas kartu perangkat dengan badge `[LINK]` dan lampu LED status.

3. **Indikator Port Real-Time:**
   * Lampu indikator hijau (*Link Up*) atau abu-abu (*Link Down*).
   * Menampilkan speed link (10G, 1G, 100M) dan port alias/komentar dari router.
   * Filter cepat: **Physical Ports** vs **All Ports**, serta kotak pencarian port.

4. **Solusi Converter FO (Media Converter):**
   * Tombol **"Add Converter FO"** untuk menambahkan box Media Converter 10/100/1000M (RJ45 $\leftrightarrow$ Optical SC/LC) langsung di canvas.
   * Tim NOC dapat menarik kabel manual (*manual wiring*) dari port MikroTik ke Converter FO dan menyimpannya.

5. **Layout Persistence (Drag & Save):**
   * Posisi letak perangkat yang sudah dirapikan oleh NOC dapat disimpan permanen (*Save Layout*) ke file `data/storage.json`.

---

## 🚀 Cara Menjalankan

### Cara Cepat (Satu Perintah dengan `pnpm`)
Pastikan berada di folder root `topology`:
```bash
cd D:\Coding\PROXMOX\topology
pnpm dev
```
Perintah ini otomatis menjalankan **Backend** (`http://localhost:3001`) dan **Frontend** (`http://localhost:5173`) secara paralel dalam satu terminal.

### Menjalankan Secara Terpisah (Opsional)

#### 1. Backend (Port 3001)
```bash
cd D:\Coding\PROXMOX\topology\backend
npm install
npm start
```
* Backend berjalan di: `http://localhost:3001`
* Konfigurasi LibreNMS disimpan di `backend/.env` atau melalui halaman **Pengaturan** di UI.

#### 2. Frontend (Port 5173)
```bash
cd D:\Coding\PROXMOX\topology\frontend
npm install
npm run dev
```
* Akses aplikasi di browser: **`http://localhost:5173`**
* Atau dari jaringan lokal/LAN: `http://<IP-Host>:5173`

---

## 🛠️ Tech Stack
* **Backend:** Node.js (v24), Express, CORS, Dotenv, Native Fetch.
* **Frontend:** React, Vite, Tailwind CSS v4, `@xyflow/react` (React Flow), Lucide Icons.
* **Data Source:** LibreNMS REST API v0.
