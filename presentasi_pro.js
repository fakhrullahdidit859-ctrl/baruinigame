/* =========================================================
   PRESENTASI KELAS PRO v2
   Menggantikan layar "presentasi" dan PP.bukaSlideshow di index.html
   (dimuat lewat js/lomba.js).

   SISWA
   - Profil penyaji (kelompok, anggota, kelas) wajib diisi sebelum upload;
     ikut tersimpan di setiap materi bersama jam unggah.
   - Filter: semua penyaji / milik saya / per kelompok.
   - Tambah banyak foto sekaligus (otomatis dikompres) dan banyak link.
   - Siswa bisa menayangkan presentasinya sendiri (hasil filter).

   GURU (akun dengan avatar guru)
   - Tab "Panel Guru": status tiap kelompok (sudah / belum mengumpulkan),
     anggota, jam unggah terakhir, durasi tampil (menit) yang bisa diedit,
     nilai, tombol tayangkan per kelompok atau semua berurutan, unduh nilai (CSV).
   - Data ditarik real-time: upload siswa langsung muncul di layar guru.
   - Saat menayangkan: kartu biodata penyaji, timer hitung mundur per kelompok,
     panel penilaian (4 kriteria + catatan), rekap nilai di akhir.
   ========================================================= */
(function () {
  'use strict';
  if (!window.PP || !PP.screens) return;

  /* ---------- Firebase (REST, tanpa SDK) ---------- */
  const FB = window.PP_FIREBASE || {};
  const FB_URL = (FB.databaseURL || '').replace(/\/+$/, '');
  const FB_ROOT = FB.root || 'pythagoras';
  const ROOT = FB_URL + '/' + FB_ROOT + '/';
  const P_ITEM = 'presentasi_kelas', P_CFG = 'presentasi_cfg', P_NILAI = 'presentasi_nilai';
  const MAKS_FILE_MB = 15;

  async function fbReq(metode, rel, val) {
    const r = await fetch(ROOT + rel + '.json', {
      method: metode,
      headers: { 'Content-Type': 'application/json' },
      body: val === undefined ? undefined : JSON.stringify(val),
      cache: 'no-store'
    });
    if (!r.ok) {
      let t = ''; try { t = await r.text(); } catch (e) { }
      throw new Error('HTTP ' + r.status + (t ? ': ' + t : ''));
    }
    return metode === 'GET' ? await r.json() : true;
  }
  const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function ramah(e) {
    const m = (e && e.message) || String(e);
    if (/HTTP (401|403)|Permission/i.test(m)) return 'ditolak aturan Firebase (Rules terbaru belum di-Publish)';
    return m;
  }

  /* ---------- util ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => (n < 10 ? '0' + n : '' + n);
  function myName() { try { return PPStore.data.name || 'Siswa'; } catch (e) { return 'Siswa'; } }
  function isGuru() {
    try {
      if (typeof PPStore.isGuru === 'function') return !!PPStore.isGuru();
      return (PPStore.data.avatar || '').startsWith('guru');
    } catch (e) { return false; }
  }
  function inisial(n) {
    const k = String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('');
    return (k || '?').toUpperCase();
  }
  function tanggal(ts) {
    try { return new Date(ts || Date.now()).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; }
  }
  function jam(ts) {
    try { return new Date(ts || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  const tanggalJam = ts => tanggal(ts) + ', pukul ' + jam(ts);

  /* kunci penyaji (aman untuk kunci Firebase) */
  const kunci = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'tanpa_nama';
  function normKelompok(v) {
    v = String(v || '').trim();
    if (!v) return '';
    const m = v.match(/^(?:kel(?:ompok)?\.?\s*)?(\d{1,3})$/i);
    if (m) return 'Kelompok ' + parseInt(m[1], 10);
    return v.slice(0, 40);
  }
  const penyajiNama = it => (it.kelompok || it.uploader || 'Siswa');
  const penyajiKunci = it => kunci(penyajiNama(it));
  const daftarAnggota = s => String(s || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);

  /* kelompokkan materi per penyaji (kelompok jika ada, kalau tidak nama pengunggah) */
  function kelompokkan(sorted) {
    const m = new Map();
    sorted.forEach(function (p) {
      const id = p[0], it = p[1], k = penyajiKunci(it);
      let g = m.get(k);
      if (!g) {
        g = { key: k, nama: penyajiNama(it), anggota: '', kelas: '', sekolah: '', items: [], pertama: Infinity, terakhir: 0, pengunggah: new Set() };
        m.set(k, g);
      }
      g.items.push({ id: id, it: it });
      if (it.anggota && !g.anggota) g.anggota = it.anggota;
      if (it.kelas && !g.kelas) g.kelas = it.kelas;
      if (it.sekolah && !g.sekolah) g.sekolah = it.sekolah;
      const t = it.ts || 0;
      if (t < g.pertama) g.pertama = t;
      if (t > g.terakhir) g.terakhir = t;
      g.pengunggah.add(it.uploader || '?');
    });
    const arr = Array.from(m.values());
    arr.forEach(function (g) { const mm = String(g.nama).match(/(\d+)/); g.no = mm ? parseInt(mm[1], 10) : null; });
    arr.sort(function (a, b) {
      if (a.no != null && b.no != null && a.no !== b.no) return a.no - b.no;
      if (a.no != null && b.no == null) return -1;
      if (a.no == null && b.no != null) return 1;
      return a.pertama - b.pertama;
    });
    return arr;
  }

  /* pengaturan guru */
  function cfgDefault(c) {
    c = c || {};
    return {
      daftar: typeof c.daftar === 'string' ? c.daftar : '',
      detik: +c.detik > 0 ? +c.detik : 9,
      menit: +c.menit > 0 ? +c.menit : 5,
      timer: c.timer !== false,
      otoLanjut: c.otoLanjut === true,
      durasi: (c.durasi && typeof c.durasi === 'object') ? c.durasi : {}
    };
  }
  const menitUntuk = (cfg, key) => { const d = +cfg.durasi[key]; return d > 0 ? d : cfg.menit; };
  function daftarHarapan(cfg) {
    const out = [], seen = new Set();
    String(cfg.daftar || '').split(/\n+/).forEach(function (s) {
      const n = normKelompok(s);
      if (n && !seen.has(kunci(n))) { seen.add(kunci(n)); out.push(n); }
    });
    return out;
  }

  /* penilaian */
  const KRITERIA = [['k1', 'Isi & ketepatan materi'], ['k2', 'Kreativitas & tampilan'], ['k3', 'Penyampaian & percaya diri'], ['k4', 'Kerja sama & ketepatan waktu']];
  function hitungTotal(n) {
    const v = KRITERIA.map(function (k) { return +n[k[0]] || 0; });
    return Math.round(v.reduce(function (a, b) { return a + b; }, 0) / KRITERIA.length);
  }

  /* profil penyaji (tersimpan di perangkat) */
  const KEY_PROFIL = 'ppx_profil_v1';
  function bacaProfil() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(KEY_PROFIL) || '{}') || {}; } catch (e) { }
    let kelas = '', sekolah = '';
    try { kelas = PPStore.data.kelas || ''; sekolah = PPStore.data.sekolah || ''; } catch (e) { }
    return { kelompok: p.kelompok || '', anggota: p.anggota || '', kelas: p.kelas || kelas, sekolah: p.sekolah || sekolah };
  }
  function simpanProfil(p) { try { localStorage.setItem(KEY_PROFIL, JSON.stringify(p)); } catch (e) { } }

  /* link -> info tampilan */
  function parseLink(raw) {
    const url = String(raw || '').trim();
    if (!/^https?:\/\//i.test(url)) return null;
    let m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return { kind: 'youtube', embed: 'https://www.youtube.com/embed/' + m[1] + '?rel=0', thumb: 'https://img.youtube.com/vi/' + m[1] + '/hqdefault.jpg', label: 'VIDEO' };
    m = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
    if (m) return { kind: 'gdrive', embed: 'https://drive.google.com/file/d/' + m[1] + '/preview', thumb: '', label: 'VIDEO' };
    m = url.match(/docs\.google\.com\/(presentation|document|spreadsheets)\/d\/([^/?#]+)/);
    if (m) {
      const j = m[1];
      return {
        kind: 'gdocs',
        embed: 'https://docs.google.com/' + j + '/d/' + m[2] + (j === 'presentation' ? '/embed?start=false&loop=false&delayms=5000' : '/preview'),
        thumb: '', label: j === 'presentation' ? 'SLIDE' : (j === 'document' ? 'DOKUMEN' : 'TABEL')
      };
    }
    if (/\.(mp4|webm|ogg|mov)(\?|#|$)/i.test(url)) return { kind: 'direct', embed: url, thumb: '', label: 'VIDEO' };
    return null;
  }
  const IKON = { VIDEO: '🎬', SLIDE: '📑', DOKUMEN: '📄', TABEL: '📊' };

  function judulRapi(nama, no) {
    let n = String(nama || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    const generik = !n || /^[\d\s\-.:()]+$/.test(n) || /\d{4}-\d{2}-\d{2}/.test(n) ||
      (/^(whatsapp|wa|img|dsc|dcim|pxl|screenshot|screen shot|image|photo|foto|vid|video|gambar)\b/i.test(n) && /\d/.test(n));
    if (generik) return 'Materi ' + no;
    n = n.charAt(0).toUpperCase() + n.slice(1);
    return n.length > 90 ? n.slice(0, 88) + '…' : n;
  }
  const bersihNama = f => String(f).replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 200) || 'Foto';

  /* foto: baca & kompres */
  function bacaFile(file) {
    return new Promise(function (ok, gagal) {
      const fr = new FileReader();
      fr.onload = function (e) { ok(e.target.result); };
      fr.onerror = function () { gagal(new Error('File tidak bisa dibaca')); };
      fr.readAsDataURL(file);
    });
  }
  function kompresSekali(file, maks, mutu) {
    return new Promise(function (ok, gagal) {
      const u = URL.createObjectURL(file);
      const im = new Image();
      im.onload = function () {
        const s = Math.min(1, maks / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * s));
        c.height = Math.max(1, Math.round(im.naturalHeight * s));
        const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        ok(c.toDataURL('image/jpeg', mutu));
      };
      im.onerror = function () { URL.revokeObjectURL(u); gagal(new Error('Gambar tidak bisa dibaca (format tidak didukung browser)')); };
      im.src = u;
    });
  }
  async function kompres(file) {
    if (file.type === 'image/gif' && file.size <= 1.5 * 1024 * 1024) return bacaFile(file);
    let url = await kompresSekali(file, 1600, 0.82);
    if (url.length > 2500000) url = await kompresSekali(file, 1200, 0.7);
    if (url.length > 4500000) throw new Error('foto terlalu besar setelah dikompres');
    return url;
  }

  /* warna dominan foto */
  const cacheWarna = new Map();
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function warnaDominan(src) {
    if (cacheWarna.has(src)) return cacheWarna.get(src);
    const p = new Promise(function (res) {
      const im = new Image();
      im.onload = function () {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 24;
          const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
          const d = x.getImageData(0, 0, 24, 24).data;
          let r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < d.length; i += 4) {
            const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
            const sat = mx ? (mx - mn) / mx : 0;
            const w = 0.05 + sat * sat;
            r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w;
          }
          const hsl = rgb2hsl(r / n, g / n, b / n);
          if (hsl[1] < 0.12) return res(null);
          res('hsl(' + Math.round(hsl[0]) + ' ' + Math.round(Math.max(60, Math.min(92, hsl[1] * 100 + 25))) + '% 68%)');
        } catch (e) { res(null); }
      };
      im.onerror = function () { res(null); };
      im.src = src;
    });
    cacheWarna.set(src, p);
    return p;
  }

  /* ---------- sinkron real-time (streaming) + cadangan polling ---------- */
  function mulaiSinkron(rel, onData, onError) {
    const URL_ = ROOT + rel + '.json';
    let data = {}, es = null, poll = null, mati = false;
    function terapkan(path, val) {
      const seg = String(path || '/').split('/').filter(Boolean);
      if (seg.length === 0) { data = (val && typeof val === 'object') ? val : {}; return; }
      const id = seg[0];
      if (seg.length === 1) { if (val === null) delete data[id]; else data[id] = val; return; }
      if (!data[id] || typeof data[id] !== 'object') data[id] = {};
      if (seg.length === 2) { if (val === null) delete data[id][seg[1]]; else data[id][seg[1]] = val; }
    }
    function pakaiPolling() {
      if (poll || mati) return;
      const tick = async function () {
        try { const r = await fetch(URL_, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); data = (await r.json()) || {}; onData(data); }
        catch (e) { if (onError) onError(e); }
      };
      tick();
      poll = setInterval(function () { if (!document.hidden) tick(); }, 8000);
    }
    try {
      es = new EventSource(URL_);
      es.addEventListener('put', function (e) { try { const d = JSON.parse(e.data); terapkan(d.path, d.data); onData(data); } catch (x) { } });
      es.addEventListener('patch', function (e) {
        try {
          const d = JSON.parse(e.data), b = (d.path && d.path !== '/') ? d.path : '';
          Object.keys(d.data || {}).forEach(function (k) { terapkan(b + '/' + k, d.data[k]); });
          onData(data);
        } catch (x) { }
      });
      es.addEventListener('cancel', function () { es.close(); pakaiPolling(); });
      es.onerror = function () { if (es.readyState === 2) pakaiPolling(); };
    } catch (e) { pakaiPolling(); }
    return function () { mati = true; if (es) es.close(); if (poll) clearInterval(poll); };
  }

  /* =========================================================
     CSS
     ========================================================= */
  const CSS = `
.ppx-wrap{max-width:1000px;margin:0 auto 6px;padding:0 12px 14px;background:rgba(255,255,255,.95);border-radius:18px;box-shadow:0 6px 24px rgba(0,0,0,.2);color:#1e293b;font-family:inherit;box-sizing:border-box;max-height:calc(100vh - 125px);max-height:calc(100dvh - 125px);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y}
.ppx-wrap [hidden]{display:none!important}
.ppx-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;position:sticky;top:0;z-index:3;background:#fff;padding:12px 0 8px;margin-bottom:2px;border-bottom:1px solid #f1f5f9}
.ppx-ttl{flex:1;min-width:150px;display:flex;align-items:center;gap:8px}
.ppx-ttl b{font-size:17px}
.ppx-cnt{background:#ede9fe;color:#6d28d9;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:800;white-space:nowrap}
.ppx-go{background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;border:0;border-radius:12px;padding:9px 16px;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}
.ppx-go:disabled{opacity:.45;cursor:not-allowed}
.ppx-tabs{display:flex;gap:6px;margin:8px 0 4px}
.ppx-tabs button{flex:1;border:2px solid #c4b5fd;background:#fff;color:#6d28d9;border-radius:10px;padding:7px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit}
.ppx-tabs button.on{background:#7c3aed;border-color:#7c3aed;color:#fff}
.ppx-flt{display:flex;gap:8px;margin:8px 0;align-items:center}
.ppx-flt select{flex:1;min-width:0;border:2px solid #ddd6fe;border-radius:10px;padding:7px 8px;font:inherit;font-size:13px;font-weight:700;color:#4c1d95;background:#fff}
.ppx-chip{border:2px solid #ddd6fe;background:#faf5ff;color:#6d28d9;border-radius:10px;padding:7px 10px;font-weight:800;font-size:12.5px;cursor:pointer;font-family:inherit;white-space:nowrap}
.ppx-nb{background:#ecfdf5;border:2px solid #6ee7b7;color:#065f46;border-radius:10px;padding:8px 12px;margin-bottom:8px;font-size:13px;font-weight:700}
.ppx-bar{display:flex;gap:8px;margin:8px 0}
.ppx-btn{flex:1;background:#f5f3ff;border:2px dashed #a78bfa;color:#6d28d9;border-radius:12px;padding:9px 8px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit}
.ppx-btn small{font-weight:600;opacity:.75}
.ppx-btn:hover{background:#ede9fe}
.ppx-drag{outline:3px dashed #7c3aed;outline-offset:-6px}
.ppx-vid{background:#f0fdf4;border:2px solid #86efac;border-radius:12px;padding:10px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px}
.ppx-vid textarea{width:100%;box-sizing:border-box;border:2px solid #86efac;border-radius:8px;padding:8px 10px;font:inherit;font-size:13px;resize:vertical;min-height:54px}
.ppx-vid .r{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ppx-vid .r small{color:#166534;flex:1;min-width:160px}
.ppx-vid button{border:0;border-radius:8px;padding:8px 14px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit}
.ppx-vid .ok{background:#16a34a;color:#fff}
.ppx-vid .no{background:#e2e8f0;color:#334155}
.ppx-prog{background:#ede9fe;border-radius:10px;padding:8px 12px;margin-bottom:10px}
.ppx-prog b{font-size:12px;color:#6d28d9;display:block;margin-bottom:4px}
.ppx-prog div{height:5px;background:#ddd6fe;border-radius:4px;overflow:hidden}
.ppx-prog i{display:block;height:100%;width:0;background:#7c3aed;transition:width .3s}
.ppx-msg{border-radius:10px;padding:7px 12px;margin-bottom:10px;font-size:12.5px;font-weight:700;background:#fef9c3;color:#854d0e}
.ppx-msg.err{background:#fee2e2;color:#991b1b}
.ppx-msg.ok{background:#dcfce7;color:#166534}
.ppx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px;padding:2px}
.ppx-empty{text-align:center;padding:26px 10px;color:#94a3b8;font-size:13px}
.ppx-empty div{font-size:40px}
.ppx-card{position:relative;background:#fff;border:2px solid #e9e5ff;border-radius:12px;overflow:hidden;cursor:pointer;transition:transform .15s,box-shadow .15s}
.ppx-card:hover{transform:translateY(-2px);box-shadow:0 6px 16px rgba(124,58,237,.25)}
.ppx-th{aspect-ratio:4/3;background:linear-gradient(135deg,#312e81,#7c3aed);display:flex;align-items:center;justify-content:center;overflow:hidden}
.ppx-th img{width:100%;height:100%;object-fit:cover;display:block}
.ppx-ic{font-size:34px}
.ppx-no{position:absolute;top:6px;left:6px;background:#7c3aed;color:#fff;border-radius:99px;min-width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;padding:0 6px}
.ppx-bd{position:absolute;top:6px;right:6px;background:rgba(0,0,0,.6);color:#fff;border-radius:6px;padding:1px 6px;font-size:10px;font-weight:800}
.ppx-meta{padding:6px 62px 7px 8px;display:flex;flex-direction:column;gap:1px;min-width:0}
.ppx-meta b{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ppx-meta small{font-size:10.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ppx-act{position:absolute;right:4px;bottom:4px;display:flex;gap:4px}
.ppx-act button{border:0;border-radius:7px;background:#f1f5f9;padding:3px 6px;font-size:12px;cursor:pointer}
.ppx-act button[data-d]{background:#fee2e2}
.ppx-modal{position:fixed;inset:0;z-index:99990;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:16px}
.ppx-box{background:#fff;border-radius:16px;padding:16px;width:min(440px,100%);max-height:92vh;overflow:auto;display:flex;flex-direction:column;gap:8px;color:#1e293b}
.ppx-box h3{margin:0 0 2px;font-size:16px}
.ppx-box p{margin:0;font-size:12.5px;color:#64748b}
.ppx-box label{font-size:12px;font-weight:800;color:#475569;display:flex;flex-direction:column;gap:3px}
.ppx-box input,.ppx-box textarea{width:100%;box-sizing:border-box;border:2px solid #e2e8f0;border-radius:8px;padding:8px 10px;font:inherit;font-size:14px;font-weight:600}
.ppx-box input:disabled{background:#f1f5f9;color:#64748b}
.ppx-box textarea{min-height:70px;resize:vertical}
.ppx-box .r{display:flex;gap:8px;justify-content:flex-end}
.ppx-box .er{color:#b91c1c;font-size:12px;font-weight:700}
.ppx-box button{border:0;border-radius:8px;padding:8px 16px;font-weight:800;cursor:pointer;font-family:inherit}
.ppx-box .ok{background:#7c3aed;color:#fff}
.ppx-box .no{background:#e2e8f0;color:#334155}
/* panel guru */
.ppx-gsum{font-size:13px;font-weight:800;margin:8px 0;display:flex;gap:8px;flex-wrap:wrap}
.ppx-gsum span{background:#f1f5f9;border-radius:99px;padding:3px 12px}
.ppx-gsum .ok{background:#dcfce7;color:#166534}.ppx-gsum .no{background:#fef3c7;color:#92400e}
.ppx-gtools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.ppx-gtools button,.ppx-gset button{border:0;border-radius:10px;padding:8px 12px;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;background:#ede9fe;color:#5b21b6}
.ppx-gtools .pr,.ppx-gset .pr{background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff}
.ppx-gset{background:#faf5ff;border:2px solid #ddd6fe;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;margin:8px 0}
.ppx-gset summary{font-weight:800;font-size:13px;cursor:pointer;color:#5b21b6}
.ppx-gset .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px}
.ppx-gset label{font-size:12.5px;font-weight:700;display:flex;align-items:center;gap:6px}
.ppx-gset input[type=number]{width:64px;border:2px solid #ddd6fe;border-radius:8px;padding:5px 6px;font:inherit;font-weight:700}
.ppx-gset textarea{width:100%;box-sizing:border-box;border:2px solid #ddd6fe;border-radius:8px;padding:8px;font:inherit;font-size:13px;min-height:70px;resize:vertical;margin-top:6px}
.ppx-gr{border:2px solid #e9e5ff;border-radius:12px;padding:9px 11px;margin-bottom:8px;background:#fff}
.ppx-gr.belum{background:#f8fafc;border-style:dashed}
.ppx-gm{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ppx-gm b{font-size:14px}
.ppx-gm .st{font-size:11.5px;font-weight:800;border-radius:99px;padding:2px 10px}
.ppx-gm .st.ok{background:#dcfce7;color:#166534}.ppx-gm .st.no{background:#fef3c7;color:#92400e}
.ppx-gs{font-size:12px;color:#64748b;margin:3px 0 6px;line-height:1.4}
.ppx-ga{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ppx-ga label{font-size:12px;font-weight:800;display:flex;align-items:center;gap:5px}
.ppx-ga input{width:56px;border:2px solid #ddd6fe;border-radius:8px;padding:4px 6px;font:inherit;font-weight:700}
.ppx-ga .nl{font-size:12px;font-weight:800;color:#065f46;background:#d1fae5;border-radius:99px;padding:2px 10px}
.ppx-ga .nl.k{color:#64748b;background:#f1f5f9}
.ppx-ga button{border:0;border-radius:8px;padding:6px 12px;font-weight:800;font-size:12.5px;cursor:pointer;background:#7c3aed;color:#fff;font-family:inherit;margin-left:auto}
.ppx-ga button:disabled{opacity:.4;cursor:not-allowed}

/* ===== mode presentasi ===== */
.ppp{position:fixed;inset:0;z-index:99999;background:#050816;color:#fff;overflow:hidden;font-family:Nunito,'Segoe UI',system-ui,sans-serif;--acc:#c4b5fd}
.ppp.idle{cursor:none}
.ppp-stage{position:absolute;inset:0;z-index:1}
.ppp-sl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:clamp(54px,8vh,88px) clamp(14px,4vw,64px) clamp(22px,4.5vh,50px);overflow:hidden}
.ppp-sl.in-next{animation:pppInR .65s cubic-bezier(.2,.8,.2,1) both}
.ppp-sl.in-prev{animation:pppInL .65s cubic-bezier(.2,.8,.2,1) both}
.ppp-sl.out{animation:pppOut .45s ease both;pointer-events:none}
.ppp-bg{position:absolute;inset:0;background:radial-gradient(circle at 18% 14%,var(--g1) 0,transparent 55%),radial-gradient(circle at 86% 82%,var(--g2) 0,transparent 52%),linear-gradient(135deg,var(--g3),#050816)}
.ppp-blur{position:absolute;left:-10%;top:-10%;width:120%;height:120%;object-fit:cover;filter:blur(42px) brightness(.5) saturate(1.5);opacity:.55}
.ppp-orb{position:absolute;border-radius:50%;filter:blur(60px);opacity:.42;animation:pppFloat 14s ease-in-out infinite alternate}
.ppp-dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.09) 1px,transparent 1px);background-size:28px 28px;-webkit-mask-image:radial-gradient(circle at 50% 50%,#000 25%,transparent 80%);mask-image:radial-gradient(circle at 50% 50%,#000 25%,transparent 80%)}
.ppp-sym{position:absolute;font-weight:800;color:#fff;opacity:.075;user-select:none;pointer-events:none;animation:pppDrift 22s ease-in-out infinite}
.ppp-ct{position:relative;z-index:2;width:100%;max-width:1280px;height:100%;display:flex;align-items:center;justify-content:center;min-height:0}
.ppp-a{opacity:0;animation:pppUp .7s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(.15s + var(--i,0) * .12s)}
.ppp-center{display:flex;flex-direction:column;align-items:center;text-align:center;gap:clamp(8px,1.8vh,18px);max-width:100%}
.ppp-kicker{letter-spacing:.35em;font-size:clamp(11px,1.3vw,16px);font-weight:800;color:var(--acc);text-transform:uppercase}
.ppp-big{margin:0;font-size:clamp(34px,8vw,104px);line-height:1.05;font-weight:900;background:linear-gradient(180deg,#fff,var(--acc));-webkit-background-clip:text;background-clip:text;color:transparent;text-wrap:balance;max-width:100%;overflow-wrap:anywhere;filter:drop-shadow(0 6px 24px rgba(0,0,0,.35))}
.ppp-h2{margin:0;font-size:clamp(24px,4vw,50px);font-weight:900}
.ppp-sub{margin:0;font-size:clamp(14px,2vw,26px);opacity:.88}
.ppp-chips{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.ppp-chips span{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-radius:99px;padding:6px 16px;font-weight:800;font-size:clamp(12px,1.4vw,18px)}
.ppp-pills{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:min(900px,92vw)}
.ppp-pills span{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);border-radius:99px;padding:6px 14px;font-weight:800;font-size:clamp(13px,1.6vw,20px)}
.ppp-formula{font-size:clamp(18px,3vw,38px);font-weight:900;color:var(--acc);letter-spacing:.06em;text-shadow:0 0 28px var(--acc)}
.ppp-emoji{font-size:clamp(50px,9vw,120px);animation:pppPop 1.2s ease both}
.ppp-tri{width:clamp(110px,19vmin,210px);height:auto;overflow:visible}
.ppp-tri .t1{fill:rgba(255,255,255,.07);stroke:url(#pppGr);stroke-width:4;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:pppDraw 2.2s ease forwards .3s}
.ppp-tri .t2{fill:none;stroke:var(--acc);stroke-width:3;stroke-dasharray:1;stroke-dashoffset:1;animation:pppDraw 1s ease forwards 1.7s}
.ppp-tri text{fill:var(--acc);font:900 20px Nunito,sans-serif;opacity:0;animation:pppUp .6s 1.9s both}
.ppp-avbig{width:clamp(90px,17vmin,170px);height:clamp(90px,17vmin,170px);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:clamp(38px,8vmin,80px);font-weight:900;color:#0b1020;background:linear-gradient(135deg,var(--acc),#fff);box-shadow:0 0 0 10px rgba(255,255,255,.1),0 0 70px var(--acc)}
.ppp-ag{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:16px;width:100%;max-height:68vh;overflow:auto;padding:4px}
.ppp-card{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:20px;padding:16px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
.ppp-card b{font-size:clamp(15px,1.8vw,22px)}
.ppp-card span{opacity:.8;font-size:13px}
.ppp-av{width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900;color:#0b1020;background:linear-gradient(135deg,var(--acc),#fff);flex:none}
.ppp-ths{display:flex;gap:6px;margin-top:4px}
.ppp-ths img{width:56px;height:42px;object-fit:cover;border-radius:8px;border:2px solid rgba(255,255,255,.35)}
.ppp-mat{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:clamp(16px,3vw,48px);align-items:center;width:100%;height:100%;min-height:0}
.ppp-mat.rev .ppp-fr{order:2}
.ppp-fr{position:relative;height:100%;min-height:0;display:flex;align-items:center;justify-content:center}
.ppp-ph{max-width:100%;max-height:100%;object-fit:contain;border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 6px rgba(255,255,255,.1),0 0 70px -10px var(--acc);animation:pppZoom 16s ease-out both}
.ppp-vb{width:min(100%,calc((100vh - 190px) * 16 / 9));aspect-ratio:16/9;border-radius:20px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 6px rgba(255,255,255,.1),0 0 70px -10px var(--acc)}
.ppp-vb iframe,.ppp-vb video{width:100%;height:100%;border:0;display:block}
.ppp-info{display:flex;flex-direction:column;gap:clamp(8px,1.6vh,16px);min-width:0;max-height:100%;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.2);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:26px;padding:clamp(16px,2.4vw,34px)}
.ppp-chip{align-self:flex-start;background:var(--acc);color:#0b1020;font-weight:900;border-radius:99px;padding:4px 14px;font-size:clamp(11px,1.2vw,14px);letter-spacing:.04em}
.ppp-h{margin:0;font-size:clamp(22px,3.3vw,46px);line-height:1.12;font-weight:900;text-wrap:balance;overflow-wrap:anywhere}
.ppp-bar{height:5px;width:72px;border-radius:9px;background:var(--acc)}
.ppp-p{margin:0;font-size:clamp(14px,1.55vw,22px);line-height:1.5;opacity:.93;white-space:pre-wrap;overflow:auto;max-height:34vh}
.ppp-who{display:flex;align-items:center;gap:12px;margin-top:4px}
.ppp-who .ppp-av{width:44px;height:44px;font-size:18px}
.ppp-who b{display:block;font-size:clamp(14px,1.5vw,19px)}
.ppp-who small{opacity:.75;font-size:clamp(11px,1.1vw,14px);display:block}
.ppp-link{color:var(--acc);font-weight:800}
.ppp-rk{display:flex;flex-direction:column;gap:10px;width:min(780px,100%);max-height:62vh;overflow:auto;padding:4px}
.ppp-rkr{display:flex;align-items:center;gap:14px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:10px 18px;text-align:left}
.ppp-rkr b{flex:1;font-size:clamp(14px,1.8vw,22px)}
.ppp-rkr .n{font-size:clamp(20px,2.6vw,34px);font-weight:900;color:var(--acc);min-width:64px;text-align:right}
.ppp-top{position:absolute;top:0;left:0;right:0;z-index:10;display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 22px;background:linear-gradient(rgba(0,0,0,.6),transparent);transition:opacity .4s;flex-wrap:wrap}
.ppp.idle .ppp-top{opacity:0;pointer-events:none}
.ppp-brand{font-weight:900;font-size:14px;opacity:.9;white-space:nowrap}
.ppp-ctr{font-weight:800;font-size:13px;opacity:.8;white-space:nowrap}
.ppp-sp{flex:1}
.ppp-b{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);color:#fff;border-radius:10px;padding:6px 11px;font-weight:800;font-size:13px;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-family:inherit}
.ppp-b:hover{background:rgba(255,255,255,.26)}
.ppp-b.x{background:#ef4444;border-color:#ef4444}
.ppp-tmr{font-weight:900;font-size:15px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);border-radius:10px;padding:5px 11px;font-variant-numeric:tabular-nums;white-space:nowrap;color:#fff;cursor:pointer;font-family:inherit}
.ppp-tmr.warn{background:#f59e0b;color:#111;border-color:#f59e0b}
.ppp-tmr.habis{background:#ef4444;border-color:#ef4444;animation:pppBlink .8s steps(2) infinite}
.ppp-habis{position:absolute;left:50%;top:76px;transform:translateX(-50%);z-index:30;background:#ef4444;color:#fff;font-weight:900;font-size:clamp(16px,2.4vw,28px);padding:12px 26px;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.5);animation:pppUp .5s both;white-space:nowrap}
.ppp-toast{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);z-index:30;background:rgba(15,23,42,.92);border:1px solid rgba(255,255,255,.25);color:#fff;font-weight:800;padding:8px 18px;border-radius:12px;font-size:14px}
.ppp-zone{position:absolute;top:72px;bottom:42px;width:9%;z-index:5;cursor:pointer}
.ppp-zone.l{left:0}.ppp-zone.r{right:0}
.ppp-prog{position:absolute;left:0;right:0;bottom:0;height:5px;background:rgba(255,255,255,.12);z-index:10}
.ppp-prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--acc),#60a5fa);transition:width .5s ease}
.ppp-nl{position:absolute;top:0;right:0;bottom:0;width:min(400px,100%);z-index:25;background:rgba(15,23,42,.96);border-left:1px solid rgba(255,255,255,.2);padding:calc(14px + env(safe-area-inset-top,0px)) 16px 18px;overflow:auto;display:flex;flex-direction:column;gap:10px}
.ppp-nl[hidden]{display:none}
.ppp-nl .h{display:flex;justify-content:space-between;align-items:center;font-size:17px}
.ppp-nl .h button{background:rgba(255,255,255,.14);border:0;color:#fff;border-radius:8px;padding:4px 10px;cursor:pointer;font-weight:800}
.ppp-nl .who{font-weight:900;font-size:19px;color:var(--acc)}
.ppp-nl label.r{display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:13px;font-weight:700}
.ppp-nl label.r input{grid-column:1/3;width:100%;accent-color:var(--acc)}
.ppp-nl output{font-weight:900;color:var(--acc)}
.ppp-nl .tot{display:flex;justify-content:space-between;align-items:baseline;font-weight:800;border-top:1px solid rgba(255,255,255,.2);padding-top:8px}
.ppp-nl .tot b{font-size:36px;color:var(--acc)}
.ppp-nl textarea{width:100%;box-sizing:border-box;min-height:80px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;padding:8px 10px;font:inherit;font-size:14px;resize:vertical}
.ppp-nl .sv{background:var(--acc);color:#0b1020;border:0;border-radius:10px;padding:10px;font-weight:900;font-size:15px;cursor:pointer}
.ppp-nl .st{font-size:13px;font-weight:800;min-height:18px}
@media (max-width:820px),(max-aspect-ratio:1/1){
  .ppp-mat{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1.6fr) minmax(0,1fr)}
  .ppp-mat.rev .ppp-fr{order:0}
  .ppp-vb{width:min(100%,calc((100vh - 360px) * 16 / 9))}
  .ppp-p{max-height:18vh}
  .ppp-brand{display:none}
}
@keyframes pppInR{from{opacity:0;transform:translateX(5%) scale(.985)}to{opacity:1;transform:none}}
@keyframes pppInL{from{opacity:0;transform:translateX(-5%) scale(.985)}to{opacity:1;transform:none}}
@keyframes pppOut{to{opacity:0;transform:scale(1.03)}}
@keyframes pppUp{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
@keyframes pppFloat{from{transform:translate(0,0) scale(1)}to{transform:translate(4vmax,3vmax) scale(1.18)}}
@keyframes pppDrift{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-44px) rotate(8deg)}}
@keyframes pppZoom{from{transform:scale(1)}to{transform:scale(1.035)}}
@keyframes pppDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes pppPop{0%{transform:scale(.3) rotate(-20deg);opacity:0}60%{transform:scale(1.15) rotate(6deg);opacity:1}100%{transform:scale(1) rotate(0)}}
@keyframes pppBlink{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.ppp *{animation-duration:.01s!important;animation-delay:0s!important}}
`;
  function pasangCSS() {
    let st = document.getElementById('ppx-style');
    if (!st) { st = document.createElement('style'); st.id = 'ppx-style'; document.head.appendChild(st); }
    if (st.textContent !== CSS) st.textContent = CSS;
  }

  /* =========================================================
     MODE PRESENTASI
     ========================================================= */
  const TEMA = [
    { g1: '#2563eb', g2: '#06b6d4', g3: '#0b1b4a', acc: '#7dd3fc' },
    { g1: '#9333ea', g2: '#ec4899', g3: '#2a0f4a', acc: '#f9a8d4' },
    { g1: '#059669', g2: '#14b8a6', g3: '#062e2a', acc: '#6ee7b7' },
    { g1: '#ea580c', g2: '#e11d48', g3: '#3b0f1d', acc: '#fdba74' },
    { g1: '#4f46e5', g2: '#7c3aed', g3: '#12103a', acc: '#c4b5fd' }
  ];
  const SIM = ['a²', 'b²', 'c²', '√', 'π', '△', '∠', '90°', 'a²+b²=c²', 'x²', '∑', '≈'];

  function dekor() {
    let h = '<div class="ppp-bg"></div>';
    h += '<i class="ppp-orb" style="width:42vmax;height:42vmax;left:-12vmax;top:-14vmax;background:var(--g1)"></i>';
    h += '<i class="ppp-orb" style="width:38vmax;height:38vmax;right:-10vmax;bottom:-14vmax;background:var(--g2);animation-delay:-5s"></i>';
    h += '<i class="ppp-orb" style="width:20vmax;height:20vmax;left:46%;top:38%;background:var(--acc);opacity:.16;animation-delay:-9s"></i>';
    h += '<div class="ppp-dots"></div>';
    for (let i = 0; i < 10; i++) {
      const x = Math.random() * 92, y = Math.random() * 88, fs = 26 + Math.random() * 58;
      const dur = 18 + Math.random() * 20, dl = -Math.random() * 20;
      h += '<span class="ppp-sym" style="left:' + x.toFixed(1) + '%;top:' + y.toFixed(1) + '%;font-size:' + fs.toFixed(0) + 'px;animation-duration:' + dur.toFixed(1) + 's;animation-delay:' + dl.toFixed(1) + 's">' + SIM[i % SIM.length] + '</span>';
    }
    return h;
  }

  function bip() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = new AC(), o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.15;
      o.connect(g); g.connect(ac.destination); o.start();
      setTimeout(function () { o.stop(); ac.close(); }, 600);
    } catch (e) { }
  }

  /* ctx = { cfg: () => pengaturan, nilai: () => peta nilai, catat: (key, data) => void } */
  function bukaPresentasi(sorted, mulaiIdx, ctx) {
    if (!sorted || !sorted.length) { alert('Belum ada konten untuk dipresentasikan.'); return; }
    ctx = ctx || {};
    const getCfg = function () { return cfgDefault(ctx.cfg ? ctx.cfg() : {}); };
    const getNilai = function () { return ctx.nilai ? (ctx.nilai() || {}) : {}; };
    const guru = isGuru();
    pasangCSS();
    const lama = document.getElementById('ppp'); if (lama) lama.remove();

    const grupArr = kelompokkan(sorted);
    const slides = [{ t: 'judul' }];
    if (grupArr.length > 1) slides.push({ t: 'agenda' });
    let no = 0;
    grupArr.forEach(function (g, gi) {
      slides.push({ t: 'bagian', g: g, gi: gi });
      g.items.forEach(function (x) { no++; slides.push({ t: 'materi', id: x.id, it: x.it, no: no, g: g, gi: gi }); });
    });
    if (guru && grupArr.length > 1) slides.push({ t: 'rekap' });
    slides.push({ t: 'penutup' });
    const totalMateri = no;

    let kelas = '', sekolah = '';
    try { kelas = PPStore.data.kelas || ''; sekolah = PPStore.data.sekolah || ''; } catch (e) { }

    function isiTema(el, tm) {
      el.style.setProperty('--g1', tm.g1); el.style.setProperty('--g2', tm.g2);
      el.style.setProperty('--g3', tm.g3); el.style.setProperty('--acc', tm.acc);
    }

    function buatSlide(s) {
      const cfg = getCfg();
      const el = document.createElement('div');
      el.className = 'ppp-sl';
      const tm = TEMA[s.g ? (s.gi % 4) : 4];
      isiTema(el, tm);
      let h = '';

      if (s.t === 'judul') {
        const sub = [sekolah, kelas ? 'Kelas ' + kelas : ''].filter(Boolean).join(' · ');
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center">' +
          '<svg class="ppp-tri" viewBox="0 0 240 170" aria-hidden="true"><defs><linearGradient id="pppGr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--acc)"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>' +
          '<path class="t1" pathLength="1" d="M30 142 L30 28 L206 142 Z"/><path class="t2" pathLength="1" d="M30 118 L54 118 L54 142"/>' +
          '<text x="10" y="92">b</text><text x="112" y="164">a</text><text x="128" y="76">c</text></svg>' +
          '<div class="ppp-kicker ppp-a" style="--i:1">Pythagoras · Presentasi</div>' +
          '<h1 class="ppp-big ppp-a" style="--i:2">Presentasi Kelas</h1>' +
          '<p class="ppp-sub ppp-a" style="--i:3">' + esc(sub ? sub + ' · ' : '') + esc(tanggal(Date.now())) + '</p>' +
          '<div class="ppp-chips ppp-a" style="--i:4"><span>👥 ' + grupArr.length + ' penyaji</span><span>🗂 ' + totalMateri + ' materi</span></div>' +
          '<div class="ppp-formula ppp-a" style="--i:5">a² + b² = c²</div></div></div>';
      } else if (s.t === 'agenda') {
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center" style="width:100%"><div class="ppp-kicker ppp-a">Urutan Tampil</div><h2 class="ppp-h2 ppp-a" style="--i:1">Daftar Penyaji</h2><div class="ppp-ag">' +
          grupArr.map(function (g, i) {
            const th = g.items.filter(function (x) { return x.it.type !== 'video'; }).slice(0, 3).map(function (x) { return '<img src="' + esc(x.it.url) + '" alt="">'; }).join('');
            const mnt = cfg.timer ? ' · ⏱ ' + menitUntuk(cfg, g.key) + ' mnt' : '';
            return '<div class="ppp-card ppp-a" style="--i:' + (i + 2) + ';--acc:' + TEMA[i % 4].acc + '"><div class="ppp-av">' + esc(g.no != null ? g.no : inisial(g.nama)) + '</div><b>' + esc(g.nama) + '</b><span>' + g.items.length + ' materi' + esc(mnt) + '</span><span>🕒 ' + esc(jam(g.pertama)) + '</span><div class="ppp-ths">' + th + '</div></div>';
          }).join('') + '</div></div></div>';
      } else if (s.t === 'bagian') {
        const g = s.g, ang = daftarAnggota(g.anggota);
        const mnt = menitUntuk(cfg, g.key);
        const waktu = g.terakhir && g.terakhir - g.pertama > 60000
          ? tanggalJam(g.pertama) + ' (terakhir ' + jam(g.terakhir) + ')' : tanggalJam(g.pertama);
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center">' +
          '<div class="ppp-kicker ppp-a">Penyaji ' + (s.gi + 1) + ' dari ' + grupArr.length + '</div>' +
          '<div class="ppp-avbig ppp-a" style="--i:1">' + esc(g.no != null ? g.no : inisial(g.nama)) + '</div>' +
          '<h2 class="ppp-big ppp-a" style="--i:2">' + esc(g.nama) + '</h2>' +
          (ang.length
            ? '<div class="ppp-pills ppp-a" style="--i:3">' + ang.map(function (a) { return '<span>👤 ' + esc(a) + '</span>'; }).join('') + '</div>'
            : '<p class="ppp-sub ppp-a" style="--i:3">Diunggah oleh ' + esc(Array.from(g.pengunggah).join(', ')) + '</p>') +
          '<div class="ppp-chips ppp-a" style="--i:4">' +
          (g.kelas ? '<span>🏫 Kelas ' + esc(g.kelas) + (g.sekolah ? ' · ' + esc(g.sekolah) : '') + '</span>' : '') +
          '<span>🗂 ' + g.items.length + ' materi</span><span>🕒 Diunggah ' + esc(waktu) + '</span>' +
          (cfg.timer ? '<span>⏱ Waktu ' + mnt + ' menit</span>' : '') + '</div></div></div>';
      } else if (s.t === 'rekap') {
        const nl = getNilai();
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center" style="width:100%"><div class="ppp-kicker ppp-a">Hasil Penilaian</div><h2 class="ppp-h2 ppp-a" style="--i:1">Rekap Nilai</h2><div class="ppp-rk">' +
          grupArr.map(function (g, i) {
            const n = nl[g.key];
            return '<div class="ppp-rkr ppp-a" style="--i:' + (i + 2) + '"><div class="ppp-av">' + esc(g.no != null ? g.no : inisial(g.nama)) + '</div><b>' + esc(g.nama) + '</b><span class="n">' + (n ? esc(n.total) : '—') + '</span></div>';
          }).join('') + '</div></div></div>';
      } else if (s.t === 'penutup') {
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center"><div class="ppp-emoji">🎉</div>' +
          '<h1 class="ppp-big ppp-a" style="--i:1">Terima Kasih!</h1>' +
          '<p class="ppp-sub ppp-a" style="--i:2">Ada pertanyaan atau tanggapan?</p>' +
          '<div class="ppp-chips ppp-a" style="--i:3"><span>👥 ' + grupArr.length + ' penyaji</span><span>🗂 ' + totalMateri + ' materi</span></div></div></div>';
      } else {
        const it = s.it, foto = it.type !== 'video';
        const info = foto ? null : parseLink(it.url || '');
        const judul = judulRapi(it.name, s.no);
        let media = '', latar = '';
        if (foto) {
          latar = '<img class="ppp-blur" src="' + esc(it.url) + '" alt="">';
          media = '<div class="ppp-fr ppp-a" style="--i:0"><img class="ppp-ph" src="' + esc(it.url) + '" alt="' + esc(judul) + '"></div>';
        } else if (info && info.kind === 'direct') {
          media = '<div class="ppp-fr ppp-a" style="--i:0"><div class="ppp-vb"><video src="' + esc(info.embed) + '" controls playsinline preload="metadata"></video></div></div>';
        } else if (info) {
          if (info.thumb) latar = '<img class="ppp-blur" src="' + esc(info.thumb) + '" alt="">';
          media = '<div class="ppp-fr ppp-a" style="--i:0"><div class="ppp-vb"><iframe src="' + esc(info.embed) + '" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture;fullscreen" allowfullscreen loading="lazy"></iframe></div></div>';
        } else {
          media = '<div class="ppp-fr ppp-a"><a class="ppp-link" href="' + esc(it.url) + '" target="_blank" rel="noopener">🔗 Buka tautan</a></div>';
        }
        const label = foto ? 'FOTO' : (info ? info.label : 'LINK');
        const siapa = [it.kelompok ? it.kelompok : '', tanggalJam(it.ts)].filter(Boolean).join(' · ');
        h = '<div class="ppp-bg"></div>' + latar +
          '<i class="ppp-orb" style="width:36vmax;height:36vmax;left:-10vmax;top:-12vmax;background:var(--g1)"></i>' +
          '<i class="ppp-orb" style="width:34vmax;height:34vmax;right:-10vmax;bottom:-12vmax;background:var(--g2);animation-delay:-5s"></i>' +
          '<div class="ppp-dots"></div>' +
          '<div class="ppp-ct"><div class="ppp-mat' + (s.no % 2 === 0 ? ' rev' : '') + '">' + media +
          '<div class="ppp-info">' +
          '<span class="ppp-chip ppp-a" style="--i:1">' + (IKON[label] || '🖼️') + ' MATERI ' + s.no + ' · ' + label + '</span>' +
          '<h2 class="ppp-h ppp-a" style="--i:2">' + esc(judul) + '</h2>' +
          '<div class="ppp-bar ppp-a" style="--i:3"></div>' +
          (it.ket ? '<p class="ppp-p ppp-a" style="--i:4">' + esc(it.ket) + '</p>' : '') +
          '<div class="ppp-who ppp-a" style="--i:5"><div class="ppp-av">' + esc(inisial(it.uploader || s.g.nama)) + '</div><div><b>' + esc(it.uploader || s.g.nama) + '</b><small>' + esc(siapa) + '</small></div></div>' +
          '</div></div></div>';
      }
      el.innerHTML = h;
      return el;
    }

    /* ---- kerangka ---- */
    const ov = document.createElement('div');
    ov.className = 'ppp'; ov.id = 'ppp';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Presentasi kelas');
    ov.innerHTML = '<div class="ppp-stage"></div><div class="ppp-zone l"></div><div class="ppp-zone r"></div>' +
      '<div class="ppp-top"><span class="ppp-brand">🎤 Presentasi Kelas</span><span class="ppp-ctr"></span>' +
      '<button class="ppp-tmr" data-a="timer" hidden title="Klik: jeda / lanjut (tambah 1 menit bila waktu habis)"></button>' +
      '<span class="ppp-sp"></span>' +
      '<button class="ppp-b" data-a="awal" title="Ke awal">⏮</button><button class="ppp-b" data-a="mundur" title="Sebelumnya">◀</button>' +
      '<button class="ppp-b" data-a="auto" title="Putar otomatis (P)">▶ Otomatis</button>' +
      '<button class="ppp-b" data-a="maju" title="Berikutnya">▶</button>' +
      (guru ? '<button class="ppp-b" data-a="nilai" title="Beri penilaian (N)">📝 Nilai</button>' : '') +
      '<button class="ppp-b" data-a="penuh" title="Layar penuh (F)">⛶</button>' +
      '<button class="ppp-b x" data-a="tutup" title="Tutup (Esc)">✕</button></div>' +
      '<div class="ppp-prog"><i></i></div>';
    const stage = ov.querySelector('.ppp-stage');
    const ctr = ov.querySelector('.ppp-ctr');
    const fill = ov.querySelector('.ppp-prog i');
    const btnAuto = ov.querySelector('[data-a=auto]');
    const tmr = ov.querySelector('.ppp-tmr');
    const nl = document.createElement('div');
    nl.className = 'ppp-nl'; nl.hidden = true;
    ov.appendChild(nl);

    let aktif = null, idx = 0, otomatis = false, timerOto = null, idleT = null, tick = null;

    function toast(t) {
      const d = document.createElement('div'); d.className = 'ppp-toast'; d.textContent = t;
      ov.appendChild(d); setTimeout(function () { d.remove(); }, 2600);
    }

    /* ---- timer per penyaji ---- */
    const TS = {}; let aktifKey = null;
    function stateGrup(g) {
      let st = TS[g.key];
      if (!st) st = TS[g.key] = { sisa: menitUntuk(getCfg(), g.key) * 60, jalan: false, manual: false, habis: false };
      return st;
    }
    function perbaruiTimer() {
      if (!aktifKey || !TS[aktifKey]) { tmr.hidden = true; return; }
      const st = TS[aktifKey]; tmr.hidden = false;
      tmr.textContent = (st.habis ? '⏰ ' : (st.jalan ? '⏱ ' : '⏸ ')) + pad(Math.floor(st.sisa / 60)) + ':' + pad(st.sisa % 60);
      tmr.className = 'ppp-tmr' + (st.habis ? ' habis' : (st.sisa <= 60 ? ' warn' : ''));
    }
    function aturTimer(s) {
      if (aktifKey && TS[aktifKey]) TS[aktifKey].jalan = false;
      aktifKey = null;
      if (getCfg().timer && s.g) {
        const st = stateGrup(s.g); aktifKey = s.g.key;
        if (s.t === 'materi' && !st.manual && !st.habis) st.jalan = true;
      }
      perbaruiTimer();
    }
    function pindahPenyajiBerikut() {
      const j = slides.findIndex(function (s, i) { return i > idx && (s.t === 'bagian' || s.t === 'rekap' || s.t === 'penutup'); });
      if (j >= 0) tampil(j, 1);
    }
    function waktuHabis(key) {
      bip();
      const b = document.createElement('div'); b.className = 'ppp-habis'; b.textContent = '⏰ Waktu habis!';
      ov.appendChild(b); setTimeout(function () { b.remove(); }, 5000);
      if (getCfg().otoLanjut) setTimeout(function () { if (ov.isConnected && aktifKey === key) pindahPenyajiBerikut(); }, 3500);
    }
    tick = setInterval(function () {
      if (!aktifKey) return;
      const st = TS[aktifKey];
      if (st && st.jalan && st.sisa > 0) {
        st.sisa--;
        if (st.sisa === 0) { st.jalan = false; st.habis = true; waktuHabis(aktifKey); }
        perbaruiTimer();
      }
    }, 1000);
    function klikTimer() {
      if (!aktifKey || !TS[aktifKey]) return;
      const st = TS[aktifKey];
      if (st.habis) { st.sisa += 60; st.habis = false; st.manual = false; st.jalan = true; toast('+1 menit'); }
      else { st.jalan = !st.jalan; st.manual = !st.jalan; }
      perbaruiTimer();
    }

    /* ---- penilaian (guru) ---- */
    function renderNilai(g) {
      const tersimpan = getNilai()[g.key] || {};
      const n = Object.assign({ k1: 80, k2: 80, k3: 80, k4: 80, catatan: '' }, tersimpan);
      nl.innerHTML = '<div class="h"><b>📝 Penilaian</b><button data-x type="button">✕</button></div>' +
        '<div class="who">' + esc(g.nama) + '</div>' +
        KRITERIA.map(function (k) {
          return '<label class="r"><span>' + k[1] + '</span><output>' + n[k[0]] + '</output><input type="range" min="0" max="100" step="5" value="' + n[k[0]] + '" data-k="' + k[0] + '"></label>';
        }).join('') +
        '<div class="tot"><span>Nilai akhir (rata-rata)</span><b>' + hitungTotal(n) + '</b></div>' +
        '<textarea maxlength="1000" placeholder="Catatan guru untuk penyaji…">' + esc(n.catatan || '') + '</textarea>' +
        '<button class="sv" type="button" data-save>💾 Simpan nilai</button><div class="st">' + (tersimpan.ts ? 'Tersimpan ' + esc(jam(tersimpan.ts)) + ' ✓' : 'Belum disimpan') + '</div>';
      const tot = nl.querySelector('.tot b'), st = nl.querySelector('.st');
      function baca() {
        const o = {};
        nl.querySelectorAll('input[data-k]').forEach(function (i) { o[i.dataset.k] = parseInt(i.value, 10) || 0; });
        return o;
      }
      nl.querySelectorAll('input[data-k]').forEach(function (i) {
        i.addEventListener('input', function () { i.parentNode.querySelector('output').textContent = i.value; tot.textContent = hitungTotal(baca()); st.textContent = 'Belum disimpan'; });
      });
      nl.querySelector('[data-x]').onclick = function () { nl.hidden = true; };
      nl.querySelector('[data-save]').onclick = async function () {
        const o = baca();
        const data = { nama: String(g.nama).slice(0, 80), k1: o.k1, k2: o.k2, k3: o.k3, k4: o.k4, total: hitungTotal(o), catatan: nl.querySelector('textarea').value.trim().slice(0, 1000), ts: Date.now(), oleh: myName().slice(0, 60) };
        st.textContent = 'Menyimpan…';
        try {
          await fbReq('PUT', P_NILAI + '/' + g.key, data);
          if (ctx.catat) ctx.catat(g.key, data);
          st.textContent = 'Tersimpan ' + jam(data.ts) + ' ✓';
        } catch (e) { st.textContent = 'Gagal: ' + ramah(e); }
      };
    }
    function bukaNilai() {
      if (!guru) return;
      const s = slides[idx];
      if (!s.g) { toast('Buka slide milik penyaji dulu untuk memberi nilai'); return; }
      renderNilai(s.g); nl.hidden = false;
    }

    /* ---- navigasi ---- */
    function jadwalkan() {
      clearTimeout(timerOto);
      if (!otomatis) return;
      if (idx >= slides.length - 1) { otomatis = false; updAuto(); return; }
      const s = slides[idx];
      if (s.t === 'materi' && s.it.type === 'video') return;
      const tunda = s.t === 'materi' ? getCfg().detik * 1000 : (s.t === 'judul' ? 5000 : 5500);
      timerOto = setTimeout(function () { maju(1); }, tunda);
    }
    function updAuto() { btnAuto.textContent = otomatis ? '⏸ Jeda' : '▶ Otomatis'; }

    function tampil(i, arah) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      if (aktif && i === idx) return;
      const s = slides[i];
      const baru = buatSlide(s);
      baru.classList.add(arah < 0 ? 'in-prev' : 'in-next');
      stage.appendChild(baru);
      if (aktif) { const lamaEl = aktif; lamaEl.classList.add('out'); setTimeout(function () { lamaEl.remove(); }, 520); }
      aktif = baru; idx = i;
      ctr.textContent = (i + 1) + ' / ' + slides.length;
      fill.style.width = ((i + 1) / slides.length * 100) + '%';
      ov.style.setProperty('--acc', baru.style.getPropertyValue('--acc'));
      aturTimer(s);
      if (!nl.hidden) { if (s.g) renderNilai(s.g); else nl.hidden = true; }
      if (s.t === 'materi' && s.it.type !== 'video') {
        warnaDominan(s.it.url).then(function (c) {
          if (c && aktif === baru) { baru.style.setProperty('--acc', c); ov.style.setProperty('--acc', c); }
        });
      }
      const nx = slides[i + 1];
      if (nx && nx.t === 'materi' && nx.it.type !== 'video') { const im = new Image(); im.src = nx.it.url; }
      jadwalkan();
    }
    function maju(n) { tampil(idx + n, n); }
    function layarPenuh() {
      if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen().catch(function () { }); }
      else if (ov.requestFullscreen) ov.requestFullscreen().catch(function () { });
    }
    function tutup() {
      clearTimeout(timerOto); clearTimeout(idleT); clearInterval(tick);
      document.removeEventListener('keydown', onKey, true);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () { });
      ov.remove();
    }
    function toggleOto() { otomatis = !otomatis; updAuto(); jadwalkan(); }
    function bangun() {
      ov.classList.remove('idle'); clearTimeout(idleT);
      idleT = setTimeout(function () { if (nl.hidden) ov.classList.add('idle'); }, 3500);
    }
    function onKey(e) {
      const tg = e.target;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) {
        if (e.key === 'Escape') { nl.hidden = true; e.stopPropagation(); }
        return;
      }
      const k = e.key; let dipakai = true;
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') maju(1);
      else if (k === 'ArrowLeft' || k === 'PageUp') maju(-1);
      else if (k === 'Home') tampil(0, -1);
      else if (k === 'End') tampil(slides.length - 1, 1);
      else if (k === 'Escape') { if (!nl.hidden) nl.hidden = true; else tutup(); }
      else if (k === 'f' || k === 'F') layarPenuh();
      else if (k === 'p' || k === 'P') toggleOto();
      else if (k === 'n' || k === 'N') bukaNilai();
      else dipakai = false;
      if (dipakai) { e.preventDefault(); e.stopPropagation(); }
      if (ov.isConnected) bangun();
    }

    ov.addEventListener('click', function (e) {
      const b = e.target.closest('[data-a]');
      if (b) {
        const a = b.dataset.a;
        if (a === 'maju') maju(1); else if (a === 'mundur') maju(-1);
        else if (a === 'awal') tampil(0, -1); else if (a === 'auto') toggleOto();
        else if (a === 'penuh') layarPenuh(); else if (a === 'tutup') tutup();
        else if (a === 'nilai') bukaNilai(); else if (a === 'timer') klikTimer();
        return;
      }
      if (e.target.closest('.ppp-zone.l')) maju(-1);
      else if (e.target.closest('.ppp-zone.r')) maju(1);
    });
    ov.addEventListener('mousemove', bangun);
    let tx = 0, ty = 0;
    ov.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; bangun(); }, { passive: true });
    ov.addEventListener('touchend', function (e) {
      if (e.target.closest && e.target.closest('.ppp-nl')) return;
      const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) maju(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('keydown', onKey, true);

    document.body.appendChild(ov);
    try { if (ov.requestFullscreen) ov.requestFullscreen().catch(function () { }); } catch (e) { }

    let mulai = 0;
    if (typeof mulaiIdx === 'number' && sorted[mulaiIdx]) {
      const target = sorted[mulaiIdx][0];
      const f = slides.findIndex(function (s) { return s.id === target; });
      if (f >= 0) mulai = f;
    }
    tampil(mulai, 1);
    bangun();
  }

  /* =========================================================
     LAYAR "PRESENTASI KELAS"
     ========================================================= */
  PP.screens.presentasi = function () {
    const inst = {
      html:
        '<div class="ppx-wrap" id="ppxWrap">' +
        '<div class="ppx-top"><div class="ppx-ttl"><b>🎤 Presentasi Kelas</b><span class="ppx-cnt" id="ppxCnt">Memuat…</span></div>' +
        '<button class="ppx-go" id="ppxGo" type="button" disabled>▶ Tayangkan</button></div>' +
        '<div class="ppx-tabs" id="ppxTabs" hidden><button type="button" data-tab="materi" class="on">📚 Materi</button><button type="button" data-tab="guru">👩‍🏫 Panel Guru</button></div>' +

        '<div id="ppxV1">' +
        '<div class="ppx-flt"><select id="ppxSel" aria-label="Filter penyaji"><option value="">Semua penyaji</option></select>' +
        '<button class="ppx-chip" id="ppxProf" type="button">👤 Profil</button></div>' +
        '<div class="ppx-nb" id="ppxNb" hidden></div>' +
        '<div class="ppx-bar"><button class="ppx-btn" id="ppxFotoBtn" type="button">📷 Tambah Foto <small>(boleh banyak)</small></button>' +
        '<button class="ppx-btn" id="ppxVidBtn" type="button">🎬 Video / Slide / Link</button></div>' +
        '<input type="file" id="ppxFile" accept="image/*" multiple hidden>' +
        '<div class="ppx-vid" id="ppxVid" hidden>' +
        '<textarea id="ppxVidUrl" placeholder="Tempel link: YouTube, Google Drive, Google Slides/Docs/Sheets, atau MP4.&#10;Banyak link? Satu baris satu link. Judul opsional: link | judul"></textarea>' +
        '<div class="r"><small>Tip: link Google Slides harus dibagikan "Siapa saja yang memiliki link".</small><button class="ok" id="ppxVidAdd" type="button">➕ Tambahkan</button><button class="no" id="ppxVidClose" type="button">Tutup</button></div></div>' +
        '<div class="ppx-prog" id="ppxProg" hidden><b id="ppxProgLbl">Memproses…</b><div><i id="ppxProgFill"></i></div></div>' +
        '<div class="ppx-msg" id="ppxMsg" hidden></div>' +
        '<div class="ppx-grid" id="ppxGrid"></div>' +
        '<div class="ppx-empty" id="ppxEmpty" hidden><div>📭</div><b>Belum ada materi</b><br>Tambah foto atau link video untuk mulai.</div>' +
        '</div>' +

        '<div id="ppxV2" hidden>' +
        '<div class="ppx-gsum" id="ppxGSum"></div>' +
        '<div class="ppx-gtools"><button class="pr" id="ppxGAll" type="button">▶ Tayangkan Semua (berurutan)</button><button id="ppxGCsv" type="button">⬇ Unduh Nilai (CSV)</button></div>' +
        '<details class="ppx-gset" id="ppxGSet"><summary>⚙️ Pengaturan presentasi</summary>' +
        '<div class="row"><label><input type="checkbox" id="gTimer"> Aktifkan timer</label>' +
        '<label>Waktu default <input type="number" id="gMenit" min="1" max="120"> menit</label>' +
        '<label>Ganti slide otomatis <input type="number" id="gDetik" min="3" max="120"> detik</label>' +
        '<label><input type="checkbox" id="gOto"> Lanjut ke penyaji berikut saat waktu habis</label></div>' +
        '<label style="display:block;margin-top:8px;font-size:12.5px;font-weight:700">Daftar penyaji yang diharapkan (satu per baris) — dipakai untuk melihat siapa yang belum mengumpulkan</label>' +
        '<textarea id="gDaftar" placeholder="Kelompok 1&#10;Kelompok 2&#10;Kelompok 3"></textarea>' +
        '<div class="row"><button type="button" id="gBuat">Buat Kelompok 1–N</button><button class="pr" type="button" id="gSimpan">💾 Simpan pengaturan</button></div></details>' +
        '<div id="ppxGRows"></div>' +
        '</div>' +
        '</div>',

      mount: function (root) {
        pasangCSS();
        const q = function (s) { return root.querySelector(s); };
        const guru = isGuru();
        const grid = q('#ppxGrid'), empty = q('#ppxEmpty'), cnt = q('#ppxCnt'), goBtn = q('#ppxGo');
        const msg = q('#ppxMsg'), prog = q('#ppxProg'), progLbl = q('#ppxProgLbl'), progFill = q('#ppxProgFill');
        const fileIn = q('#ppxFile'), vidBox = q('#ppxVid'), vidUrl = q('#ppxVidUrl');
        const sel = q('#ppxSel'), nb = q('#ppxNb');

        if (!FB_URL) {
          grid.innerHTML = '<div class="ppx-empty">⚠️ Firebase belum dikonfigurasi.</div>';
          cnt.textContent = '—';
          return;
        }

        let items = {}, cfgRaw = {}, cfg = cfgDefault({}), nilai = {};
        let sorted = [], tampilList = [], filter = '', msgT = null, dirty = false, selSig = '', sudahBuka = false, tertunda = false;
        const kartu = new Map(), modals = new Set();
        const barisCache = new Map();
        const ctx = { cfg: function () { return cfgRaw; }, nilai: function () { return nilai; }, catat: function (k, v) { nilai[k] = v; } };

        function info(teks, jenis) {
          msg.textContent = teks; msg.className = 'ppx-msg' + (jenis ? ' ' + jenis : ''); msg.hidden = false;
          clearTimeout(msgT);
          if (jenis !== 'err') msgT = setTimeout(function () { msg.hidden = true; }, 6000);
        }
        const boleh = function (it) { return guru || it.uploader === myName(); };
        function milikSaya(it) {
          if (it.uploader === myName()) return true;
          const p = bacaProfil();
          return !!(p.kelompok && penyajiKunci(it) === kunci(normKelompok(p.kelompok)));
        }
        function dasarItem() {
          const p = bacaProfil(), o = { uploader: myName().slice(0, 60) };
          if (p.kelompok) o.kelompok = normKelompok(p.kelompok);
          if (p.anggota) o.anggota = String(p.anggota).slice(0, 500);
          if (p.kelas) o.kelas = String(p.kelas).slice(0, 20);
          if (p.sekolah) o.sekolah = String(p.sekolah).slice(0, 80);
          return o;
        }
        function tampilModal(m) {
          document.body.appendChild(m); modals.add(m);
          m.addEventListener('click', function (e) { if (e.target === m) { m.remove(); modals.delete(m); } });
        }
        function tutupModal(m) { m.remove(); modals.delete(m); }

        /* ---------- kartu materi ---------- */
        function buatKartu(id) {
          const el = document.createElement('div');
          el.className = 'ppx-card'; el.dataset.id = id;
          el.innerHTML = '<div class="ppx-th"></div><span class="ppx-no"></span><span class="ppx-bd"></span>' +
            '<div class="ppx-meta"><b class="ppx-nm"></b><small class="ppx-up"></small><small class="ppx-jm"></small></div><div class="ppx-act"></div>';
          return el;
        }
        function isiKartu(el, it, no) {
          el.querySelector('.ppx-no').textContent = no;
          el.querySelector('.ppx-nm').textContent = it.name || 'Tanpa judul';
          el.querySelector('.ppx-up').textContent = '👤 ' + (it.uploader || '?') + (it.kelompok ? ' · ' + it.kelompok : '');
          el.querySelector('.ppx-jm').textContent = '🕒 ' + jam(it.ts);
          const th = el.querySelector('.ppx-th'), bd = el.querySelector('.ppx-bd');
          if (th.dataset.url !== it.url) {
            th.dataset.url = it.url; th.innerHTML = '';
            const lk = it.type === 'video' ? parseLink(it.url || '') : null;
            const gambar = it.type === 'video' ? (lk && lk.thumb) : it.url;
            if (gambar) {
              const im = new Image(); im.loading = 'lazy'; im.decoding = 'async'; im.alt = ''; im.src = gambar;
              th.appendChild(im);
            } else {
              th.innerHTML = '<div class="ppx-ic">' + (IKON[lk ? lk.label : 'VIDEO'] || '🔗') + '</div>';
            }
            bd.textContent = it.type === 'video' ? (lk ? lk.label : 'LINK') : 'FOTO';
          }
          el.querySelector('.ppx-act').innerHTML = boleh(it)
            ? '<button data-e title="Edit" type="button">✏️</button><button data-d title="Hapus" type="button">🗑</button>' : '';
        }

        function isiSelect() {
          const grup = kelompokkan(sorted);
          const sig = JSON.stringify(grup.map(function (g) { return [g.key, g.items.length]; })) + (guru ? 'g' : 's');
          if (sig === selSig) return;
          selSig = sig;
          let h = '<option value="">Semua penyaji (' + sorted.length + ')</option>';
          if (!guru) h += '<option value="__saya">🙋 Milik saya / kelompok saya</option>';
          grup.forEach(function (g) { h += '<option value="' + esc(g.key) + '">' + esc(g.nama) + ' (' + g.items.length + ')</option>'; });
          sel.innerHTML = h;
          const ada = filter === '' || filter === '__saya' || grup.some(function (g) { return g.key === filter; });
          if (!ada) filter = '';
          sel.value = filter;
        }

        function nilaiBanner() {
          if (guru) { nb.hidden = true; return; }
          const saya = sorted.find(function (p) { return milikSaya(p[1]); });
          const n = saya ? nilai[penyajiKunci(saya[1])] : null;
          if (!n) { nb.hidden = true; return; }
          nb.hidden = false;
          nb.textContent = '⭐ Nilai presentasi kamu: ' + n.total + (n.catatan ? ' — Catatan guru: ' + n.catatan : '');
        }

        function render() {
          sorted = Object.entries(items)
            .filter(function (p) { return p[1] && typeof p[1] === 'object' && p[1].url; })
            .sort(function (a, b) { return (a[1].order || a[1].ts || 0) - (b[1].order || b[1].ts || 0); });
          isiSelect();
          tampilList = sorted.filter(function (p) {
            if (!filter) return true;
            if (filter === '__saya') return milikSaya(p[1]);
            return penyajiKunci(p[1]) === filter;
          });
          cnt.textContent = filter ? tampilList.length + ' dari ' + sorted.length + ' materi' : sorted.length + ' materi';
          goBtn.disabled = !tampilList.length;
          goBtn.textContent = '▶ Tayangkan' + (tampilList.length ? ' (' + tampilList.length + ')' : '');
          empty.hidden = tampilList.length > 0;
          const ada = new Set(tampilList.map(function (p) { return p[0]; }));
          kartu.forEach(function (el, id) { if (!ada.has(id)) { el.remove(); kartu.delete(id); } });
          tampilList.forEach(function (p, i) {
            let el = kartu.get(p[0]);
            if (!el) { el = buatKartu(p[0]); kartu.set(p[0], el); }
            isiKartu(el, p[1], i + 1);
            if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null);
          });
          nilaiBanner();
          if (guru) renderGuru();
        }

        /* ---------- profil & edit ---------- */
        function bukaProfil(lanjut) {
          const p = bacaProfil();
          const m = document.createElement('div');
          m.className = 'ppx-modal';
          m.innerHTML = '<div class="ppx-box"><h3>👤 Profil Penyaji</h3><p>Data ini tampil di slide presentasi dan dilihat guru, supaya jelas ini presentasi kelompok siapa.</p>' +
            '<label>Nama<input id="pfN" disabled></label>' +
            '<label>Kelas<input id="pfK" maxlength="20" placeholder="Contoh: 8A"></label>' +
            '<label>Kelompok<input id="pfG" maxlength="40" placeholder="Contoh: 3 atau Kelompok 3"></label>' +
            '<label>Anggota kelompok<textarea id="pfA" maxlength="500" placeholder="Tulis nama semua anggota, pisahkan dengan koma"></textarea></label>' +
            '<div class="er" id="pfE"></div><div class="r"><button class="no" type="button">Batal</button><button class="ok" type="button">💾 Simpan</button></div></div>';
          tampilModal(m);
          m.querySelector('#pfN').value = myName();
          m.querySelector('#pfK').value = p.kelas || '';
          m.querySelector('#pfG').value = p.kelompok || '';
          m.querySelector('#pfA').value = p.anggota || '';
          m.querySelector('.no').onclick = function () { tutupModal(m); };
          m.querySelector('.ok').onclick = async function () {
            const k = m.querySelector('#pfK').value.trim(), g = normKelompok(m.querySelector('#pfG').value), a = m.querySelector('#pfA').value.trim();
            if (!g || !a) { m.querySelector('#pfE').textContent = 'Kelompok dan anggota wajib diisi.'; return; }
            simpanProfil({ kelompok: g, anggota: a, kelas: k, sekolah: p.sekolah });
            tutupModal(m);
            // perbarui materi lama milik sendiri agar ikut bertanda kelompok
            const milik = sorted.filter(function (x) { return x[1].uploader === myName() && (x[1].kelompok !== g || x[1].anggota !== a || (x[1].kelas || '') !== k); });
            for (let i = 0; i < milik.length; i++) {
              try { await fbReq('PATCH', P_ITEM + '/' + milik[i][0], { kelompok: g, anggota: a.slice(0, 500), kelas: k.slice(0, 20) }); } catch (e) { }
            }
            info('Profil tersimpan.', 'ok');
            render();
            if (lanjut) lanjut();
          };
        }
        function pastikanProfil(lanjut) {
          if (guru) { lanjut(); return; }
          const p = bacaProfil();
          if (p.kelompok && p.anggota) { lanjut(); return; }
          info('Isi profil kelompok dulu supaya guru tahu ini presentasi siapa.');
          bukaProfil(lanjut);
        }

        function bukaEdit(id) {
          const it = items[id]; if (!it) return;
          const m = document.createElement('div');
          m.className = 'ppx-modal';
          m.innerHTML = '<div class="ppx-box"><h3>✏️ Edit materi</h3>' +
            '<label>Judul<input id="edN" maxlength="200"></label>' +
            '<label>Keterangan (tampil di slide)<textarea id="edK" maxlength="1000"></textarea></label>' +
            '<label>Kelompok<input id="edG" maxlength="40" placeholder="Contoh: Kelompok 3"></label>' +
            '<label>Anggota<textarea id="edA" maxlength="500" placeholder="Nama anggota, pisahkan dengan koma"></textarea></label>' +
            '<div class="r"><button class="no" type="button">Batal</button><button class="ok" type="button">💾 Simpan</button></div></div>';
          tampilModal(m);
          m.querySelector('#edN').value = it.name || ''; m.querySelector('#edK').value = it.ket || '';
          m.querySelector('#edG').value = it.kelompok || ''; m.querySelector('#edA').value = it.anggota || '';
          m.querySelector('.no').onclick = function () { tutupModal(m); };
          m.querySelector('.ok').onclick = async function () {
            const g = normKelompok(m.querySelector('#edG').value), a = m.querySelector('#edA').value.trim();
            try {
              await fbReq('PATCH', P_ITEM + '/' + id, {
                name: m.querySelector('#edN').value.trim() || 'Tanpa judul',
                ket: m.querySelector('#edK').value.trim(),
                kelompok: g || null, anggota: a || null
              });
              info('Perubahan tersimpan.', 'ok');
            } catch (e) { info('Gagal menyimpan: ' + ramah(e), 'err'); }
            tutupModal(m);
          };
        }

        grid.addEventListener('click', async function (e) {
          const card = e.target.closest('.ppx-card'); if (!card) return;
          const id = card.dataset.id;
          if (e.target.closest('[data-e]')) { bukaEdit(id); return; }
          if (e.target.closest('[data-d]')) {
            const it = items[id];
            if (!confirm('Hapus "' + ((it && it.name) || 'materi ini') + '"?')) return;
            try { await fbReq('DELETE', P_ITEM + '/' + id); } catch (x) { info('Gagal menghapus: ' + ramah(x), 'err'); }
            return;
          }
          const i = tampilList.findIndex(function (p) { return p[0] === id; });
          if (i >= 0) bukaPresentasi(tampilList, i, ctx);
        });
        goBtn.onclick = function () { bukaPresentasi(tampilList, undefined, ctx); };
        sel.onchange = function () { filter = sel.value; render(); };
        q('#ppxProf').onclick = function () { bukaProfil(null); };
        if (guru) q('#ppxProf').hidden = true;

        /* ---------- unggah ---------- */
        function tampilProg(ya) { prog.hidden = !ya; if (!ya) progFill.style.width = '0%'; }
        async function tambahFoto(files) {
          const daftar = Array.from(files).filter(function (f) {
            if (!f.type.startsWith('image/')) { info('"' + f.name + '" bukan foto, dilewati. Untuk video pakai tombol Video / Slide / Link.'); return false; }
            if (f.size > MAKS_FILE_MB * 1024 * 1024) { info('"' + f.name + '" lebih dari ' + MAKS_FILE_MB + ' MB, dilewati.'); return false; }
            return true;
          });
          if (!daftar.length) return;
          tampilProg(true);
          let ok = 0; const gagal = [];
          for (let i = 0; i < daftar.length; i++) {
            const f = daftar[i];
            progLbl.textContent = 'Mengunggah ' + (i + 1) + ' dari ' + daftar.length + ': ' + f.name;
            progFill.style.width = Math.round(i / daftar.length * 100) + '%';
            try {
              const url = await kompres(f);
              const id = uid();
              await fbReq('PUT', P_ITEM + '/' + id, Object.assign({
                id: id, type: 'foto', name: bersihNama(f.name), ket: '',
                mime: url.indexOf('data:image/gif') === 0 ? 'image/gif' : 'image/jpeg',
                ts: Date.now(), order: Date.now() + i, url: url
              }, dasarItem()));
              ok++;
            } catch (e) { gagal.push(f.name + ' (' + ramah(e) + ')'); }
          }
          progFill.style.width = '100%';
          setTimeout(function () { tampilProg(false); }, 700);
          if (gagal.length) info(ok + ' foto tersimpan. Gagal: ' + gagal.join('; '), 'err');
          else info('✅ ' + ok + ' foto tersimpan.', 'ok');
        }
        async function tambahLink() {
          const baris = vidUrl.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
          if (!baris.length) { info('Tempel minimal satu link.'); return; }
          const tombol = q('#ppxVidAdd'); tombol.disabled = true;
          let ok = 0; const gagal = [];
          for (let i = 0; i < baris.length; i++) {
            const bagian = baris[i].split('|');
            const link = bagian[0].trim(), judul = bagian.slice(1).join('|').trim();
            const inf = parseLink(link);
            if (!inf) { gagal.push(link.slice(0, 40) + ' (link tidak dikenali)'); continue; }
            try {
              const id = uid();
              await fbReq('PUT', P_ITEM + '/' + id, Object.assign({
                id: id, type: 'video',
                name: (judul || (inf.label.charAt(0) + inf.label.slice(1).toLowerCase() + ' ' + tanggal(Date.now()))).slice(0, 200),
                ket: '', mime: 'video/embed', ts: Date.now(), order: Date.now() + i, url: link
              }, dasarItem()));
              ok++;
            } catch (e) { gagal.push(link.slice(0, 40) + ' (' + ramah(e) + ')'); }
          }
          tombol.disabled = false;
          if (gagal.length) info(ok + ' link ditambahkan. Gagal: ' + gagal.join('; '), 'err');
          else { info('✅ ' + ok + ' link ditambahkan.', 'ok'); vidBox.hidden = true; vidUrl.value = ''; }
        }

        q('#ppxFotoBtn').onclick = function () { fileIn.click(); };
        fileIn.addEventListener('change', function () {
          const f = Array.from(fileIn.files); fileIn.value = '';
          if (f.length) pastikanProfil(function () { tambahFoto(f); });
        });
        q('#ppxVidBtn').onclick = function () { vidBox.hidden = !vidBox.hidden; if (!vidBox.hidden) vidUrl.focus(); };
        q('#ppxVidClose').onclick = function () { vidBox.hidden = true; };
        q('#ppxVidAdd').onclick = function () { pastikanProfil(tambahLink); };

        const wrap = q('#ppxWrap');
        wrap.addEventListener('dragover', function (e) { e.preventDefault(); wrap.classList.add('ppx-drag'); });
        wrap.addEventListener('dragleave', function (e) { if (e.target === wrap) wrap.classList.remove('ppx-drag'); });
        wrap.addEventListener('drop', function (e) {
          e.preventDefault(); wrap.classList.remove('ppx-drag');
          const f = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
          if (f.length) pastikanProfil(function () { tambahFoto(f); });
        });

        /* ---------- panel guru ---------- */
        const gRows = q('#ppxGRows'), gSum = q('#ppxGSum');
        const gTimer = q('#gTimer'), gMenit = q('#gMenit'), gDetik = q('#gDetik'), gOto = q('#gOto'), gDaftar = q('#gDaftar'), gSet = q('#ppxGSet');

        function isiPengaturan(force) {
          if (!guru) return;
          if (dirty && !force) return;
          gTimer.checked = cfg.timer; gMenit.value = cfg.menit; gDetik.value = cfg.detik;
          gOto.checked = cfg.otoLanjut; gDaftar.value = cfg.daftar;
          if (!sudahBuka) { sudahBuka = true; if (!cfg.daftar) gSet.open = true; }
        }

        function hitungBaris() {
          const grup = kelompokkan(sorted), map = new Map(grup.map(function (g) { return [g.key, g]; }));
          const harapan = daftarHarapan(cfg), baris = [], pakai = new Set();
          harapan.forEach(function (nm) { const k = kunci(nm); pakai.add(k); baris.push({ key: k, nama: nm, g: map.get(k) || null }); });
          grup.forEach(function (g) { if (!pakai.has(g.key)) baris.push({ key: g.key, nama: g.nama, g: g }); });
          return baris;
        }

        function renderGuru() {
          if (gRows.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { tertunda = true; return; }
          tertunda = false;
          const baris = hitungBaris();
          barisCache.clear();
          baris.forEach(function (b) { barisCache.set(b.key, b); });
          const sudah = baris.filter(function (b) { return b.g; }).length, belum = baris.length - sudah;
          const dinilai = baris.filter(function (b) { return nilai[b.key]; }).length;
          gSum.innerHTML = '<span class="ok">✅ ' + sudah + ' sudah mengumpulkan</span>' +
            (belum ? '<span class="no">⏳ ' + belum + ' belum</span>' : '') +
            '<span>🗂 ' + sorted.length + ' materi</span><span>⭐ ' + dinilai + ' dinilai</span>';
          if (!baris.length) {
            gRows.innerHTML = '<div class="ppx-empty"><div>📭</div>Belum ada penyaji.<br>Isi daftar penyaji di Pengaturan atau tunggu siswa mengunggah.</div>';
            return;
          }
          gRows.innerHTML = baris.map(function (b) {
            const g = b.g, n = nilai[b.key];
            const ang = g ? g.anggota : '';
            const sub = g
              ? (ang ? '👥 ' + esc(ang) + '<br>' : '') + '🕒 Diunggah ' + esc(tanggalJam(g.pertama)) + (g.terakhir - g.pertama > 60000 ? ' · terakhir ' + esc(jam(g.terakhir)) : '') + (g.kelas ? ' · Kelas ' + esc(g.kelas) : '') + ' · oleh ' + esc(Array.from(g.pengunggah).join(', '))
              : 'Belum ada unggahan.';
            return '<div class="ppx-gr' + (g ? '' : ' belum') + '" data-key="' + esc(b.key) + '">' +
              '<div class="ppx-gm"><b>' + esc(b.nama) + '</b><span class="st ' + (g ? 'ok' : 'no') + '">' + (g ? '✅ Sudah · ' + g.items.length + ' materi' : '⏳ Belum mengumpulkan') + '</span></div>' +
              '<div class="ppx-gs">' + sub + '</div>' +
              '<div class="ppx-ga"><label>⏱ <input type="number" min="1" max="180" value="' + menitUntuk(cfg, b.key) + '" data-dur> menit</label>' +
              '<span class="nl' + (n ? '' : ' k') + '">' + (n ? '⭐ ' + esc(n.total) : 'Belum dinilai') + '</span>' +
              '<button type="button" data-play' + (g ? '' : ' disabled') + '>▶ Tayangkan</button></div></div>';
          }).join('');
        }

        gRows.addEventListener('change', async function (e) {
          const inp = e.target.closest('[data-dur]'); if (!inp) return;
          const key = inp.closest('.ppx-gr').dataset.key, v = parseInt(inp.value, 10);
          try {
            if (v >= 1 && v <= 180) {
              await fbReq('PUT', P_CFG + '/durasi/' + key, v);
              cfgRaw.durasi = cfgRaw.durasi || {}; cfgRaw.durasi[key] = v; cfg = cfgDefault(cfgRaw);
              info('Durasi tersimpan: ' + v + ' menit.', 'ok');
            } else {
              await fbReq('DELETE', P_CFG + '/durasi/' + key);
              if (cfgRaw.durasi) delete cfgRaw.durasi[key];
              cfg = cfgDefault(cfgRaw);
              info('Durasi dikembalikan ke default.', 'ok');
            }
          } catch (x) { info('Gagal menyimpan durasi: ' + ramah(x), 'err'); }
        });
        gRows.addEventListener('focusout', function () { setTimeout(function () { if (tertunda) renderGuru(); }, 50); });
        gRows.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-play]'); if (!btn) return;
          const b = barisCache.get(btn.closest('.ppx-gr').dataset.key);
          if (b && b.g) bukaPresentasi(b.g.items.map(function (x) { return [x.id, x.it]; }), undefined, ctx);
        });
        q('#ppxGAll').onclick = function () {
          if (!sorted.length) { info('Belum ada materi untuk ditayangkan.'); return; }
          bukaPresentasi(sorted, undefined, ctx);
        };

        [gTimer, gMenit, gDetik, gOto, gDaftar].forEach(function (el) { el.addEventListener('input', function () { dirty = true; }); el.addEventListener('change', function () { dirty = true; }); });
        q('#gBuat').onclick = function () {
          const n = parseInt(prompt('Berapa jumlah kelompok?', '8'), 10);
          if (n >= 1 && n <= 60) { gDaftar.value = Array.from({ length: n }, function (_, i) { return 'Kelompok ' + (i + 1); }).join('\n'); dirty = true; }
        };
        q('#gSimpan').onclick = async function () {
          const o = {
            daftar: gDaftar.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean).join('\n').slice(0, 3000),
            detik: Math.max(3, Math.min(120, parseInt(gDetik.value, 10) || 9)),
            menit: Math.max(1, Math.min(120, parseInt(gMenit.value, 10) || 5)),
            timer: gTimer.checked, otoLanjut: gOto.checked, upd: Date.now()
          };
          try {
            await fbReq('PATCH', P_CFG, o);
            cfgRaw = Object.assign({}, cfgRaw, o); cfg = cfgDefault(cfgRaw);
            dirty = false; isiPengaturan(true); renderGuru();
            gSet.open = false;
            info('✅ Pengaturan tersimpan.', 'ok');
          } catch (e) { info('Gagal menyimpan pengaturan: ' + ramah(e), 'err'); }
        };

        q('#ppxGCsv').onclick = function () {
          const baris = hitungBaris();
          const q_ = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
          const kepala = ['Penyaji', 'Anggota', 'Kelas', 'Jumlah Materi', 'Pertama Diunggah', 'Terakhir Diunggah', 'Durasi (menit)']
            .concat(KRITERIA.map(function (k) { return k[1]; }), ['Nilai Akhir', 'Catatan', 'Dinilai Pada', 'Dinilai Oleh']);
          const lines = [kepala.map(q_).join(';')];
          baris.forEach(function (b) {
            const g = b.g, n = nilai[b.key] || {};
            lines.push([b.nama, g ? g.anggota : '', g ? g.kelas : '', g ? g.items.length : 0,
              g ? tanggalJam(g.pertama) : '', g ? tanggalJam(g.terakhir) : '', menitUntuk(cfg, b.key)]
              .concat(KRITERIA.map(function (k) { return n[k[0]] != null ? n[k[0]] : ''; }),
                [n.total != null ? n.total : '', n.catatan || '', n.ts ? tanggalJam(n.ts) : '', n.oleh || '']).map(q_).join(';'));
          });
          const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'nilai_presentasi_' + new Date().toISOString().slice(0, 10) + '.csv';
          document.body.appendChild(a); a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        };

        /* tab (guru) */
        if (guru) {
          q('#ppxTabs').hidden = false;
          q('#ppxTabs').addEventListener('click', function (e) {
            const b = e.target.closest('[data-tab]'); if (!b) return;
            const t = b.dataset.tab;
            q('#ppxV1').hidden = t !== 'materi'; q('#ppxV2').hidden = t !== 'guru';
            q('#ppxTabs').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            if (t === 'guru') renderGuru();
          });
        }

        /* ---------- sinkron real-time ---------- */
        const berhenti = [
          mulaiSinkron(P_ITEM, function (d) { items = d || {}; render(); }, function (e) { cnt.textContent = '—'; info('Gagal memuat: ' + ramah(e), 'err'); }),
          mulaiSinkron(P_CFG, function (d) { cfgRaw = d || {}; cfg = cfgDefault(cfgRaw); isiPengaturan(false); render(); }, function () { }),
          mulaiSinkron(P_NILAI, function (d) { nilai = d || {}; render(); }, function () { })
        ];
        inst.stop = function () {
          berhenti.forEach(function (f) { f(); });
          clearTimeout(msgT);
          modals.forEach(function (m) { m.remove(); }); modals.clear();
        };
        root.addEventListener('pp-unmount', function () { if (inst.stop) { inst.stop(); inst.stop = null; } });
      },

      unmount: function () { if (inst.stop) { inst.stop(); inst.stop = null; } }
    };
    return inst;
  };

  PP.bukaSlideshow = function (sorted, i) { bukaPresentasi(sorted, i, {}); };
})();
