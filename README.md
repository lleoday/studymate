# StudyMate — Aplikasi Task Reminder Mahasiswa

**StudyMate** adalah aplikasi web *task reminder* berbasis arsitektur **Client-Server (REST API)** yang dirancang untuk membantu mahasiswa mengelola seluruh tugas kuliah, mata kuliah, dan pengingat tenggat waktu (*deadline*) secara terpusat.

## Masalah yang Diselesaikan

Mahasiswa sering kali kewalahan mengelola banyak tugas dari berbagai mata kuliah dengan tenggat waktu yang berbeda. Informasi tugas yang tersebar di WhatsApp, LMS kampus, maupun catatan pribadi menyebabkan jadwal bertabrakan atau *deadline* terlewat. **StudyMate** menyatukan data mata kuliah, tugas, dan pengingat otomatis (`H-1` dan `H-3_jam`) dalam satu dashboard terpadu.

## Arsitektur & Teknologi

- **Backend**: Python + Flask + `flask-cors` (port `5000`), REST API berformat JSON.
- **Data Persistence**: Hardcoded *in-memory* Python `list of dict` di `backend/data.py` (**tanpa database**).
- **Frontend**: HTML5 + CSS3 + Vanilla JavaScript (`fetch()` API) sebagai file statis terpisah.
- **Container & Load Balancer (Opsional)**: `Dockerfile`, `docker-compose.yml`, dan `nginx-lb.conf` (round-robin load balancer untuk 2 replika backend).

## Struktur Folder

```text
studymate/
├── backend/
│   ├── app.py              # Flask REST API & endpoint multi-entitas
│   ├── data.py             # Struktur data in-memory + data dummy awal
│   ├── requirements.txt    # Dependency Python (Flask, flask-cors, gunicorn)
│   └── Dockerfile          # Image container backend
├── frontend/
│   ├── index.html          # Halaman Login, Register, dan Dashboard
│   ├── style.css           # Styling responsif
│   └── app.js              # Integrasi HTTP fetch() ke API_BASE_URL
├── docker-compose.yml      # Orkestrasi 2 backend + Nginx Load Balancer
├── nginx-lb.conf           # Konfigurasi Nginx round-robin load balancer
├── README.md               # Dokumentasi proyek
└── .gitignore              # Aturan ignore Git untuk Python/IDE/OS
```

---

## Cara Menjalankan Secara Lokal

### 1. Menjalankan Backend (Flask)

```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux / macOS:
# source venv/bin/activate

pip install -r requirements.txt
python app.py
```

Backend akan berjalan di `http://localhost:5000`.

### 2. Menjalankan Frontend

Buka file `frontend/index.html` menggunakan ekstensi **Live Server** (VS Code) atau jalankan static server sederhana di terminal baru:

```bash
cd frontend
python -m http.server 5500
```

Lalu buka browser ke `http://localhost:5500`.
Konstanta `API_BASE_URL` di `frontend/app.js` default-nya mengarah ke `http://localhost:5000/api` dan dapat diubah langsung di kode atau melalui tab **Profil → Konfigurasi REST API**.

### Akun Demo Awal (Dummy Data di `data.py`)

| Nama | Email | Password |
| --- | --- | --- |
| Nurul Muta'Alya | `nurul@mahasiswa.ac.id` | `123456` |
| Fidela Marshallwa | `fidela@mahasiswa.ac.id` | `123456` |

---

## Cara Deploy dengan Docker & Nginx Load Balancer

Pastikan Docker Desktop / Docker Engine sudah berjalan, lalu jalankan dari root folder proyek:

```bash
docker compose up --build
```

- Frontend tersedia di: `http://localhost:8080`
- Backend Load Balancer (Round-Robin `backend-1` & `backend-2`) tersedia di: `http://localhost:5000/api` dan `http://localhost:8080/api`.
- Uji round-robin load balancing:
  ```bash
  curl http://localhost:5000/api/health
  curl http://localhost:5000/api/health
  ```
  Perhatikan field `"instance"` bergantian antara container `backend-1` dan `backend-2`.

> **Catatan Arsitektur Terdistribusi**: Karena penyimpanan masih menggunakan *in-memory list* per proses container (`data.py`), replika `backend-1` dan `backend-2` memiliki state memori terpisah. Pada tahap pengembangan lanjut (Minggu 12–13), state ini dapat disatukan menggunakan *shared memory store* (Redis) atau mengaktifkan `ip_hash` di Nginx.

---

## Daftar Endpoint API

Base URL: `http://localhost:5000/api`

### Health Check
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/health` | Cek status layanan & hostname instance backend |

### Auth
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `POST` | `/api/register` | Registrasi akun mahasiswa baru |
| `POST` | `/api/login` | Login mahasiswa |

```bash
curl -X POST http://localhost:5000/api/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Siti Rahma","email":"siti@mahasiswa.ac.id","password":"123456"}'

curl -X POST http://localhost:5000/api/login \
  -H "Content-Type: application/json" \
  -d '{"email":"nurul@mahasiswa.ac.id","password":"123456"}'
```

### User CRUD
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/users` | Daftar seluruh user (tanpa password) |
| `GET` | `/api/users/<id>` | Detail user berdasarkan ID |
| `POST` | `/api/users` | Tambah user baru |
| `PUT` | `/api/users/<id>` | Perbarui profil user |
| `DELETE` | `/api/users/<id>` | Hapus user beserta data terkait |

### Course CRUD (`id, user_id, name, code, lecturer`)
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/courses` | Daftar mata kuliah (opsional `?user_id=1`) |
| `GET` | `/api/courses/<id>` | Detail mata kuliah |
| `POST` | `/api/courses` | Tambah mata kuliah baru |
| `PUT` | `/api/courses/<id>` | Ubah data mata kuliah |
| `DELETE` | `/api/courses/<id>` | Hapus mata kuliah & tugas di dalamnya |

```bash
curl -X POST http://localhost:5000/api/courses \
  -H "Content-Type: application/json" \
  -d '{"user_id":1,"name":"Sistem Terdistribusi","code":"IF305","lecturer":"Dr. Eko Prasetyo"}'
```

### Task CRUD (`id, user_id, course_id, title, deadline, status`)
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/tasks` | Daftar tugas (opsional `?user_id=1&course_id=1&status=Baru`) |
| `GET` | `/api/tasks/<id>` | Detail tugas |
| `POST` | `/api/tasks` | Tambah tugas baru |
| `PUT` | `/api/tasks/<id>` | Ubah data/status tugas |
| `DELETE` | `/api/tasks/<id>` | Hapus tugas & pengingatnya |

```bash
curl -X POST http://localhost:5000/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"user_id":1,"course_id":1,"title":"Presentasi Cloud","deadline":"2026-12-01T23:59","status":"Baru"}'
```

### Reminder CRUD (`id, task_id, type [H-1 / H-3_jam], active`)
| Method | Endpoint | Deskripsi |
| --- | --- | --- |
| `GET` | `/api/reminders` | Daftar pengingat (opsional `?task_id=1&active=true`) |
| `GET` | `/api/reminders/<id>` | Detail pengingat |
| `POST` | `/api/reminders` | Tambah pengingat baru (`H-1` atau `H-3_jam`) |
| `PUT` | `/api/reminders/<id>` | Ubah tipe atau status aktif pengingat |
| `DELETE` | `/api/reminders/<id>` | Hapus pengingat |

```bash
curl -X POST http://localhost:5000/api/reminders \
  -H "Content-Type: application/json" \
  -d '{"task_id":1,"type":"H-3_jam","active":true}'
```

### Fitur Multi-Entitas
| Method | Endpoint | Entitas Terlibat | Deskripsi |
| --- | --- | --- | --- |
| `GET` | `/api/users/<uid>/tasks-by-course` | User + Course + Task | Mengelompokkan tugas mahasiswa per mata kuliah |
| `GET` | `/api/users/<uid>/reminders` | User + Task + Reminder | Daftar pengingat mahasiswa beserta status urgensi deadline |
| `GET` | `/api/users/<uid>/dashboard` | User + Task | Statistik dashboard (`total_tasks`, `pending_tasks`, `completed_tasks`, `due_within_24h`, `overdue_tasks`) |
| `PATCH` | `/api/tasks/<tid>/complete` | Task + Reminder | Menandai tugas selesai dan otomatis menonaktifkan semua pengingat terkait |

```bash
curl http://localhost:5000/api/users/1/dashboard
curl http://localhost:5000/api/users/1/tasks-by-course
curl http://localhost:5000/api/users/1/reminders
curl -X PATCH http://localhost:5000/api/tasks/1/complete
```

---

## Rencana Cicilan Fitur sampai Minggu ke-13

| Minggu | Target Pengembangan |
| --- | --- |
| **Minggu 1–4** | Perancangan arsitektur, Use Case Diagram, struktur data `data.py`, dan setup REST API Flask (`Auth` + `User` + `Course`). |
| **Minggu 5–7** | Implementasi CRUD penuh untuk `Task` dan `Reminder`, serta endpoint multi-entitas (`/dashboard`, `/tasks-by-course`, `/reminders`, `/complete`). |
| **Minggu 8–9** | Pembuatan UI Frontend (Login, Register, Dashboard, Tugas, Mata Kuliah, Pengingat, Profil) dan integrasi HTTP `fetch()`. |
| **Minggu 10–11** | Containerisasi backend (`Dockerfile`), orkestrasi `docker-compose.yml`, serta pengujian Nginx Round-Robin Load Balancer (`nginx-lb.conf`). |
| **Minggu 12** | Penambahan notifikasi browser (*Web Notifications API*) untuk pengingat `H-3_jam` & `H-1`, serta pengujian beban/latency API. |
| **Minggu 13** | Finalisasi dokumentasi, sinkronisasi state replika / sticky session, pengujian end-to-end, dan persiapan presentasi proyek akhir. |
