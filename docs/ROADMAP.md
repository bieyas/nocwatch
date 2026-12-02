# NOCWatch — Development Roadmap & Architecture Plan

Dokumen ini menjadi acuan terstruktur untuk pengembangan **NOCWatch** (Interactive NOC Topology & Monitoring Dashboard) di branch `develop` sebelum dirilis ke `main` (Production).

## Git & Deployment Workflow
- **`main`**: Branch production stabil. Server production men-track `origin/main` dan melakukan update mandiri melalui `deploy.sh` (`git pull --ff-only`, `pnpm install --frozen-lockfile`, `pnpm build`, restart service).
- **`develop`**: Branch pengembangan aktif. Semua fitur dikerjakan dan diverifikasi di sini sebelum di-merge ke `main`.
- **File yang di-ignore & dipertahankan per environment**: `backend/.env` dan `backend/data/` (`topologies.json` + state per topologi).

---

## Fase 1 — Stabilitas, KPI Summary Bar, Smart Auto-Layout & Drag UX Polish
**Tujuan:** Mengubah tampilan kanvas menjadi dashboard operasional yang langsung memberi ringkasan kesehatan topologi aktif serta memperbaiki ergonomi penyusunan layout dan pembuatan link manual.

1. **Interactive KPI Summary Bar (`KpiSummaryBar.jsx`)**
   - Strip ringkas (bisa di-*collapse*) di bawah `Navbar.jsx` yang menghitung metrik real-time dari topologi aktif (`visibleNodes` & `visibleEdges`):
     - **Devices**: `UP` vs `DOWN` (membedakan *Root-Cause Down* dan *Downstream Isolated* via `analyzeDeviceDependencies`).
     - **Links**: `Online` / `Degraded` / `Offline`.
     - **Optik (SFP DOM)**: Port dengan redaman tinggi (`< -20 dBm`), kritis (`< -24 dBm`), atau LOS (`<= -32 dBm`).
     - **Peak Utilization**: Link dengan utilisasi tertinggi (termasuk rasio terhadap `committedMbps` untuk Metro-E).
   - Setiap kartu KPI bersifat interaktif (klik untuk filter/fokus ke node atau link bermasalah).
2. **Smart Auto-Layout & Anti-Overlap (`hierarchicalLayout.js`)**
   - Menghitung spacing horizontal & vertikal berdasarkan dimensi aktual node pada mode `Ringkas` vs `Detail Port` agar node tidak bertumpuk.
   - Memastikan hasil auto-layout langsung tersimpan ke topologi aktif (`?topoId=...`) dan melakukan `fitView`.
3. **Drag Port-to-Port Tahap 3 (UX Polish)**
   - Visual highlight pada port tujuan saat pengguna menarik koneksi (`onConnectStart` / `onConnectEnd`).
   - Petunjuk singkat (*helper hint*) pada mode `Detail Port` bahwa port dapat di-drag antar perangkat.

---

## Fase 2 — SFP/DOM Watchlist & Live Traffic / Port Graph Dashboard
**Tujuan:** Menyediakan pemantauan proaktif redaman optik dan analisis trafik/kapasitas langsung di dalam aplikasi tanpa harus membuka tab LibreNMS terpisah.

1. **SFP / DOM Optical Watchlist Drawer (`OpticalWatchlistDrawer.jsx`)**
   - Mengumpulkan seluruh port optik pada topologi aktif dan mengurutkannya dari kondisi terburuk (`LOS` → `Kritis` → `Tinggi` → `Drop >= 3.5 dBm` → `Normal`).
   - Filter cepat (*Bermasalah Saja* / *Semua SFP*), pencarian device/port, dan tombol **Fokus di Peta**.
2. **Upgrade Live Traffic Overlay (`NetworkEdge.jsx`)**
   - Opsi menampilkan label laju `Rx / Tx` (Mbps/Gbps) meskipun utilisasi `< 5%` (penting untuk link 10G atau Metro-E dengan CIR tertentu).
3. **Proxy Grafik Port LibreNMS (`librenms.js`, `topology.js`, `LinkInspectorHUD.jsx`)**
   - Endpoint backend `GET /api/topology/ports/:portId/graph?range=6h|24h|7d` untuk mengambil grafik `port_bits` LibreNMS secara aman menggunakan `LIBRENMS_TOKEN` di server.
   - Menampilkan grafik trafik dan persentase utilisasi terhadap `ifSpeed` / `committedMbps` di `LinkInspectorHUD.jsx`.
4. **Top Utilized Links Tab**
   - Peringkat link dengan utilisasi tertinggi pada topologi aktif untuk *capacity planning*.

---

## Fase 3 — Interactive Diagnostics & POP/Area Grouping
**Tujuan:** Mempercepat isolasi gangguan dan mengorganisir topologi besar berdasarkan lokasi POP/Area.

1. **POP / Area Grouping (Container Node)**
   - Mengelompokkan node berdasarkan POP/Area (misal `POP Taras`, `POP Mojoagung`, `POP Pule`) dengan container visual yang dapat digeser bersama atau di-*collapse*.
2. **Enhanced Impact & Hop-by-Hop Inspector**
   - Mengembangkan `Trace Packet` dan `Simulate Blast` menjadi panel tabel hop-by-hop beserta daftar perangkat/OLT hilir yang terdampak.
3. **Maintenance Notes & Incident Tagging**
   - Catatan operasional dan status *Under Maintenance* pada node/link agar tim NOC tahu progres penanganan di lapangan.

---

## Fase 4 — NOC TV Wallboard Mode & Integrasi Ekosistem
**Tujuan:** Mendukung layar monitor NOC 24/7 dan notifikasi otomatis.

1. **NOC TV Wallboard Mode**
   - Mode layar penuh (*read-only*, menyembunyikan toolbar edit) dengan opsi *auto-cycle* berpindah antar topologi penting (misal `CORE-AUFA` ↔ `Topologi Utama`).
2. **Webhook Alerting (Telegram / WhatsApp / Discord)**
   - Notifikasi otomatis saat link kritis atau redaman SFP melewati ambang batas per topologi.
3. **Korelasi Layanan / BRAS (Opsional)**
   - Integrasi metrik sesi PPPoE / status layanan pada node distribusi/OLT bila dibutuhkan.
