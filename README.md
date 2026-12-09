# Sewa Kereta — Laman Pelanggan & Panel Staf

Laman web statik (HTML, CSS, JavaScript) yang menggunakan **Supabase** sebagai pangkalan data dan log masuk staf. Ia boleh dihos percuma di **GitHub Pages**.

| Halaman | Untuk | Fungsi |
|---|---|---|
| `index.html` | Pelanggan | Landing page, carian kereta tersedia ikut tarikh, tempah via WhatsApp |
| `admin.html` | Staf (perlu log masuk) | Armada, status kereta, rekod jualan, rekod mileage, peringatan servis/cukai jalan/insurans, muat turun CSV |

## Struktur fail

```
index.html          laman pelanggan
admin.html          panel staf
css/style.css       gaya bersama
js/config.js        URL & anon key Supabase  ← ISI INI
js/common.js        fungsi bersama
js/public.js        logik laman pelanggan
js/admin.js         logik panel staf
supabase/schema.sql jadual, keselamatan (RLS) & data contoh
```

## 1. Sediakan Supabase

1. Daftar di https://supabase.com dan cipta projek baharu (pilih region **Singapore** supaya laju di Malaysia).
2. Pergi ke **SQL Editor → New query**, tampal semua isi `supabase/schema.sql`, tekan **Run**.
   Ini mencipta jadual `cars`, `sales`, `mileage`, `settings`, `staff`, peraturan keselamatan, dan 9 kereta contoh.
3. Pergi ke **Project Settings → API**, salin **Project URL** dan **anon public key** ke dalam `js/config.js`.

## 2. Cipta akaun staf

1. **Authentication → Users → Add user** → masukkan emel dan kata laluan staf (tandakan *Auto Confirm User*).
2. Di **SQL Editor**, jalankan (tukar emel):
   ```sql
   insert into public.staff (user_id, name)
   select id, 'Nama Staf' from auth.users where email = 'staf@contoh.com';
   ```
3. Disyorkan: **Authentication → Providers → Email** → matikan *Allow new users to sign up*, supaya orang luar tidak boleh daftar sendiri.

Hanya pengguna dalam jadual `staff` boleh tambah/ubah kereta dan melihat rekod jualan & mileage. Orang awam hanya boleh baca senarai kereta dan maklumat syarikat.

## 3. Muat naik ke GitHub & hos di GitHub Pages

1. Cipta repo baharu di https://github.com/new (contoh: `sewa-kereta`).
2. Muat naik semua fail (butang **Add file → Upload files**), atau guna terminal:
   ```bash
   git init
   git add .
   git commit -m "Laman sewa kereta"
   git branch -M main
   git remote add origin https://github.com/NAMA_ANDA/sewa-kereta.git
   git push -u origin main
   ```
3. Di repo: **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**.
4. Selepas 1–2 minit, laman akan siap di:
   - Pelanggan: `https://NAMA_ANDA.github.io/sewa-kereta/`
   - Staf: `https://NAMA_ANDA.github.io/sewa-kereta/admin.html`
5. Di Supabase **Authentication → URL Configuration**, masukkan alamat GitHub Pages anda sebagai *Site URL*.

> Nota: `anon key` memang dibuat untuk diletak dalam kod laman web. Keselamatan data dijaga oleh peraturan RLS dalam `schema.sql`. **Jangan** sekali-kali letak `service_role` key dalam kod.

## Uji di komputer sendiri

Buka folder ini dengan sebarang pelayan statik, contohnya:
```bash
python3 -m http.server 8000
```
kemudian buka http://localhost:8000.

## Idea penambahbaikan seterusnya

- Borang tempahan dalam laman (jadual `bookings`) dengan kelulusan staf
- Gambar sebenar kereta melalui Supabase Storage
- Rekod kos (minyak, servis, saman) untuk kira untung bersih setiap kereta
- Kalendar tempahan supaya tiada tempahan bertindih
- Resit / invois PDF untuk setiap sewaan
- Domain sendiri (contoh `sewakereta.my`) melalui GitHub Pages → Custom domain
