/* =========================================================
   PRESENTASI KELAS PRO
   Menggantikan layar "presentasi" dan PP.bukaSlideshow yang ada di index.html
   (dimuat paling akhir lewat js/lomba.js).

   LAYAR (ringkas, semua langsung terlihat)
   - Satu baris judul + tombol Mulai, satu baris tombol tambah, lalu kisi thumbnail.
   - Seluruh panel BISA DIGULIR (scroll) ke bawah; judul + tombol Mulai tetap menempel di atas.
   - Tambah foto sebanyak-banyaknya sekaligus (otomatis dikompres, tanpa batas 3 MB).
   - Tambah banyak link sekaligus: YouTube, Google Drive, Google Slides/Docs/Sheets, MP4.
   - Seret & lepas foto ke halaman. Edit judul/keterangan, hapus.
   - Sinkron real-time memakai Firebase streaming (hemat data, tidak polling terus).

   MODE PRESENTASI (layar penuh)
   - Slide otomatis disusun: sampul, daftar penyaji, pembatas tiap penyaji,
     slide materi, lalu penutup.
   - Latar bergerak (gradasi + simbol matematika), tiap penyaji punya tema warna.
   - Foto dibingkai, latar diburamkan dari foto itu sendiri, warna aksen
     diambil dari warna dominan foto.
   - Judul dirapikan (nama file seperti "WhatsApp Image 2026-..." jadi "Materi 3").
   - Kontrol: panah/spasi, geser di layar sentuh, mode otomatis, layar penuh.
   ========================================================= */
(function () {
  'use strict';
  if (!window.PP || !PP.screens) return;

  /* ---------- Firebase (REST, tanpa SDK) ---------- */
  const FB = window.PP_FIREBASE || {};
  const FB_URL = (FB.databaseURL || '').replace(/\/+$/, '');
  const FB_ROOT = FB.root || 'pythagoras';
  const FB_PATH = FB_URL + '/' + FB_ROOT + '/presentasi_kelas.json';
  const BASE = FB_PATH.replace('.json', '');
  const MAKS_FILE_MB = 15;

  async function fbGet() {
    const r = await fetch(FB_PATH, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  }
  async function fbKirim(metode, id, val) {
    const r = await fetch(BASE + '/' + id + '.json', {
      method: metode,
      headers: { 'Content-Type': 'application/json' },
      body: val === undefined ? undefined : JSON.stringify(val)
    });
    if (!r.ok) {
      let t = ''; try { t = await r.text(); } catch (e) { }
      throw new Error('HTTP ' + r.status + (t ? ': ' + t : ''));
    }
    return true;
  }
  const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function ramah(e) {
    const m = (e && e.message) || String(e);
    if (/HTTP (401|403)|Permission/i.test(m)) return 'ditolak aturan Firebase (pastikan Rules sudah di-Publish)';
    return m;
  }

  /* ---------- util ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function myName() { try { return PPStore.data.name || 'Siswa'; } catch (e) { return 'Siswa'; } }
  function isGuru() { try { return (PPStore.data.avatar || '').startsWith('guru'); } catch (e) { return false; } }
  function inisial(n) {
    const k = String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('');
    return (k || '?').toUpperCase();
  }
  function tanggal(ts) {
    try { return new Date(ts || Date.now()).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; }
  }

  /* Nama file -> judul yang enak dibaca */
  function judulRapi(nama, no) {
    let n = String(nama || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    const generik = !n ||
      /^[\d\s\-.:()]+$/.test(n) ||
      /\d{4}-\d{2}-\d{2}/.test(n) ||
      (/^(whatsapp|wa|img|dsc|dcim|pxl|screenshot|screen shot|image|photo|foto|vid|video|gambar)\b/i.test(n) && /\d/.test(n));
    if (generik) return 'Materi ' + no;
    n = n.charAt(0).toUpperCase() + n.slice(1);
    return n.length > 90 ? n.slice(0, 88) + '…' : n;
  }
  function bersihNama(f) {
    return String(f).replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 200) || 'Foto';
  }

  /* Link -> info tampilan */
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

  /* Baca & kompres foto agar ringan di database */
  function bacaFile(file) {
    return new Promise((ok, gagal) => {
      const fr = new FileReader();
      fr.onload = e => ok(e.target.result);
      fr.onerror = () => gagal(new Error('File tidak bisa dibaca'));
      fr.readAsDataURL(file);
    });
  }
  function kompresSekali(file, maks, mutu) {
    return new Promise((ok, gagal) => {
      const u = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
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
      im.onerror = () => { URL.revokeObjectURL(u); gagal(new Error('Gambar tidak bisa dibaca (format tidak didukung browser)')); };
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

  /* Warna dominan foto (untuk aksen slide) */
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
    const p = new Promise(res => {
      const im = new Image();
      im.onload = () => {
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
          if (hsl[1] < 0.12) return res(null);   // foto hampir abu-abu: pakai warna tema
          res('hsl(' + Math.round(hsl[0]) + ' ' + Math.round(Math.max(60, Math.min(92, hsl[1] * 100 + 25))) + '% 68%)');
        } catch (e) { res(null); }
      };
      im.onerror = () => res(null);
      im.src = src;
    });
    cacheWarna.set(src, p);
    return p;
  }

  /* ---------- sinkron real-time (streaming) + cadangan polling ---------- */
  function mulaiSinkron(onData, onError) {
    let items = {}, es = null, poll = null, mati = false;
    function terapkan(path, data) {
      const seg = String(path || '/').split('/').filter(Boolean);
      if (seg.length === 0) { items = (data && typeof data === 'object') ? data : {}; return; }
      const id = seg[0];
      if (seg.length === 1) { if (data === null) delete items[id]; else items[id] = data; return; }
      if (!items[id] || typeof items[id] !== 'object') items[id] = {};
      if (seg.length === 2) { if (data === null) delete items[id][seg[1]]; else items[id][seg[1]] = data; }
    }
    function pakaiPolling() {
      if (poll || mati) return;
      const tick = async () => {
        try { items = (await fbGet()) || {}; onData(items); }
        catch (e) { onError && onError(e); }
      };
      tick();
      poll = setInterval(() => { if (!document.hidden) tick(); }, 8000);
    }
    try {
      es = new EventSource(FB_PATH);
      es.addEventListener('put', e => {
        try { const d = JSON.parse(e.data); terapkan(d.path, d.data); onData(items); } catch (x) { }
      });
      es.addEventListener('patch', e => {
        try {
          const d = JSON.parse(e.data), b = (d.path && d.path !== '/') ? d.path : '';
          Object.keys(d.data || {}).forEach(k => terapkan(b + '/' + k, d.data[k]));
          onData(items);
        } catch (x) { }
      });
      es.addEventListener('cancel', () => { es.close(); pakaiPolling(); });
      es.onerror = () => { if (es.readyState === 2) pakaiPolling(); };
    } catch (e) { pakaiPolling(); }
    return () => { mati = true; if (es) es.close(); if (poll) clearInterval(poll); };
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
.ppx-bar{display:flex;gap:8px;margin:10px 0}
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
.ppx-box{background:#fff;border-radius:16px;padding:16px;width:min(420px,100%);display:flex;flex-direction:column;gap:8px;color:#1e293b}
.ppx-box h3{margin:0 0 2px;font-size:16px}
.ppx-box input,.ppx-box textarea{width:100%;box-sizing:border-box;border:2px solid #e2e8f0;border-radius:8px;padding:8px 10px;font:inherit;font-size:14px}
.ppx-box textarea{min-height:80px;resize:vertical}
.ppx-box .r{display:flex;gap:8px;justify-content:flex-end}
.ppx-box button{border:0;border-radius:8px;padding:8px 16px;font-weight:800;cursor:pointer;font-family:inherit}
.ppx-box .ok{background:#7c3aed;color:#fff}
.ppx-box .no{background:#e2e8f0;color:#334155}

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
.ppp-formula{font-size:clamp(18px,3vw,38px);font-weight:900;color:var(--acc);letter-spacing:.06em;text-shadow:0 0 28px var(--acc)}
.ppp-emoji{font-size:clamp(50px,9vw,120px);animation:pppPop 1.2s ease both}
.ppp-tri{width:clamp(110px,19vmin,210px);height:auto;overflow:visible}
.ppp-tri .t1{fill:rgba(255,255,255,.07);stroke:url(#pppGr);stroke-width:4;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:pppDraw 2.2s ease forwards .3s}
.ppp-tri .t2{fill:none;stroke:var(--acc);stroke-width:3;stroke-dasharray:1;stroke-dashoffset:1;animation:pppDraw 1s ease forwards 1.7s}
.ppp-tri text{fill:var(--acc);font:900 20px Nunito,sans-serif;opacity:0;animation:pppUp .6s 1.9s both}

.ppp-avbig{width:clamp(90px,17vmin,170px);height:clamp(90px,17vmin,170px);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:clamp(38px,8vmin,80px);font-weight:900;color:#0b1020;background:linear-gradient(135deg,var(--acc),#fff);box-shadow:0 0 0 10px rgba(255,255,255,.1),0 0 70px var(--acc)}
.ppp-ag{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:16px;width:100%;max-height:68vh;overflow:auto;padding:4px}
.ppp-card{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:20px;padding:16px;display:flex;flex-direction:column;align-items:center;gap:6px}
.ppp-card b{font-size:clamp(15px,1.8vw,22px)}
.ppp-card span{opacity:.8;font-size:13px}
.ppp-av{width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900;color:#0b1020;background:linear-gradient(135deg,var(--acc),#fff)}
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
.ppp-who .ppp-av{width:44px;height:44px;font-size:18px;flex:none}
.ppp-who b{display:block;font-size:clamp(14px,1.5vw,19px)}
.ppp-who small{opacity:.7;font-size:clamp(11px,1.1vw,14px)}
.ppp-link{color:var(--acc);font-weight:800}

.ppp-top{position:absolute;top:0;left:0;right:0;z-index:10;display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 22px;background:linear-gradient(rgba(0,0,0,.6),transparent);transition:opacity .4s}
.ppp.idle .ppp-top{opacity:0;pointer-events:none}
.ppp-brand{font-weight:900;font-size:14px;opacity:.9;white-space:nowrap}
.ppp-ctr{font-weight:800;font-size:13px;opacity:.8;white-space:nowrap}
.ppp-sp{flex:1}
.ppp-b{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);color:#fff;border-radius:10px;padding:6px 11px;font-weight:800;font-size:13px;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-family:inherit}
.ppp-b:hover{background:rgba(255,255,255,.26)}
.ppp-b.x{background:#ef4444;border-color:#ef4444}
.ppp-zone{position:absolute;top:72px;bottom:42px;width:9%;z-index:5;cursor:pointer}
.ppp-zone.l{left:0}.ppp-zone.r{right:0}
.ppp-prog{position:absolute;left:0;right:0;bottom:0;height:5px;background:rgba(255,255,255,.12);z-index:10}
.ppp-prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--acc),#60a5fa);transition:width .5s ease}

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
@media (prefers-reduced-motion:reduce){.ppp *{animation-duration:.01s!important;animation-delay:0s!important}}
`;
  function pasangCSS() {
    if (document.getElementById('ppx-style')) return;
    const st = document.createElement('style');
    st.id = 'ppx-style';
    st.textContent = CSS;
    document.head.appendChild(st);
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

  function bukaPresentasi(sorted, mulaiIdx) {
    if (!sorted || !sorted.length) { alert('Belum ada konten untuk dipresentasikan.'); return; }
    pasangCSS();
    const lama = document.getElementById('ppp'); if (lama) lama.remove();

    // kelompokkan per penyaji (urutan kemunculan pertama)
    const grup = new Map();
    sorted.forEach(function (p) {
      const u = (p[1].uploader || 'Siswa');
      if (!grup.has(u)) grup.set(u, []);
      grup.get(u).push({ id: p[0], it: p[1] });
    });
    const penyaji = Array.from(grup.keys());
    const slides = [{ t: 'judul' }];
    if (penyaji.length > 1) slides.push({ t: 'agenda' });
    let no = 0;
    penyaji.forEach(function (u, ui) {
      if (penyaji.length > 1) slides.push({ t: 'bagian', u: u, ui: ui, n: grup.get(u).length });
      grup.get(u).forEach(function (x) { no++; slides.push({ t: 'materi', id: x.id, it: x.it, no: no, u: u, ui: ui }); });
    });
    slides.push({ t: 'penutup' });
    const totalMateri = no;

    let kelas = '', sekolah = '';
    try { kelas = PPStore.data.kelas || ''; sekolah = PPStore.data.sekolah || ''; } catch (e) { }

    function isiTema(el, tm) {
      el.style.setProperty('--g1', tm.g1); el.style.setProperty('--g2', tm.g2);
      el.style.setProperty('--g3', tm.g3); el.style.setProperty('--acc', tm.acc);
    }

    function buatSlide(s) {
      const el = document.createElement('div');
      el.className = 'ppp-sl';
      const tm = TEMA[(s.t === 'materi' || s.t === 'bagian') ? (s.ui % 4) : 4];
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
          '<div class="ppp-chips ppp-a" style="--i:4"><span>👥 ' + penyaji.length + ' penyaji</span><span>🗂 ' + totalMateri + ' materi</span></div>' +
          '<div class="ppp-formula ppp-a" style="--i:5">a² + b² = c²</div></div></div>';
      } else if (s.t === 'agenda') {
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center" style="width:100%"><div class="ppp-kicker ppp-a">Agenda</div><h2 class="ppp-h2 ppp-a" style="--i:1">Daftar Penyaji</h2><div class="ppp-ag">' +
          penyaji.map(function (u, i) {
            const arr = grup.get(u);
            const th = arr.filter(function (x) { return x.it.type !== 'video'; }).slice(0, 3).map(function (x) { return '<img src="' + esc(x.it.url) + '" alt="">'; }).join('');
            return '<div class="ppp-card ppp-a" style="--i:' + (i + 2) + ';--acc:' + TEMA[i % 4].acc + '"><div class="ppp-av">' + esc(inisial(u)) + '</div><b>' + esc(u) + '</b><span>' + arr.length + ' materi</span><div class="ppp-ths">' + th + '</div></div>';
          }).join('') + '</div></div></div>';
      } else if (s.t === 'bagian') {
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center">' +
          '<div class="ppp-kicker ppp-a">Penyaji ' + (s.ui + 1) + ' dari ' + penyaji.length + '</div>' +
          '<div class="ppp-avbig ppp-a" style="--i:1">' + esc(inisial(s.u)) + '</div>' +
          '<h2 class="ppp-big ppp-a" style="--i:2">' + esc(s.u) + '</h2>' +
          '<div class="ppp-chips ppp-a" style="--i:3"><span>🗂 ' + s.n + ' materi</span></div></div></div>';
      } else if (s.t === 'penutup') {
        h = dekor() + '<div class="ppp-ct"><div class="ppp-center"><div class="ppp-emoji">🎉</div>' +
          '<h1 class="ppp-big ppp-a" style="--i:1">Terima Kasih!</h1>' +
          '<p class="ppp-sub ppp-a" style="--i:2">Ada pertanyaan atau tanggapan?</p>' +
          '<div class="ppp-chips ppp-a" style="--i:3"><span>👥 ' + penyaji.length + ' penyaji</span><span>🗂 ' + totalMateri + ' materi</span></div></div></div>';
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
          '<div class="ppp-who ppp-a" style="--i:5"><div class="ppp-av">' + esc(inisial(s.u)) + '</div><div><b>' + esc(s.u) + '</b><small>' + esc(tanggal(it.ts)) + '</small></div></div>' +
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
      '<div class="ppp-top"><span class="ppp-brand">🎤 Presentasi Kelas</span><span class="ppp-ctr"></span><span class="ppp-sp"></span>' +
      '<button class="ppp-b" data-a="awal" title="Ke awal">⏮</button><button class="ppp-b" data-a="mundur" title="Sebelumnya">◀</button>' +
      '<button class="ppp-b" data-a="auto" title="Putar otomatis (P)">▶ Otomatis</button>' +
      '<button class="ppp-b" data-a="maju" title="Berikutnya">▶</button>' +
      '<button class="ppp-b" data-a="penuh" title="Layar penuh (F)">⛶</button>' +
      '<button class="ppp-b x" data-a="tutup" title="Tutup (Esc)">✕</button></div>' +
      '<div class="ppp-prog"><i></i></div>';
    const stage = ov.querySelector('.ppp-stage');
    const ctr = ov.querySelector('.ppp-ctr');
    const fill = ov.querySelector('.ppp-prog i');
    const btnAuto = ov.querySelector('[data-a=auto]');

    let aktif = null, idx = 0, otomatis = false, timerOto = null, idleT = null;

    function jadwalkan() {
      clearTimeout(timerOto);
      if (!otomatis) return;
      if (idx >= slides.length - 1) { otomatis = false; updAuto(); return; }
      const s = slides[idx];
      if (s.t === 'materi' && s.it.type === 'video') return;     // berhenti di video, lanjut manual
      const tunda = s.t === 'materi' ? 9000 : (s.t === 'judul' ? 5000 : 4500);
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
      clearTimeout(timerOto); clearTimeout(idleT);
      document.removeEventListener('keydown', onKey, true);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () { });
      ov.remove();
    }
    function toggleOto() { otomatis = !otomatis; updAuto(); jadwalkan(); }
    function bangun() {
      ov.classList.remove('idle'); clearTimeout(idleT);
      idleT = setTimeout(function () { ov.classList.add('idle'); }, 3500);
    }
    function onKey(e) {
      const k = e.key; let dipakai = true;
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') maju(1);
      else if (k === 'ArrowLeft' || k === 'PageUp') maju(-1);
      else if (k === 'Home') tampil(0, -1);
      else if (k === 'End') tampil(slides.length - 1, 1);
      else if (k === 'Escape') tutup();
      else if (k === 'f' || k === 'F') layarPenuh();
      else if (k === 'p' || k === 'P') toggleOto();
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
        return;
      }
      if (e.target.closest('.ppp-zone.l')) maju(-1);
      else if (e.target.closest('.ppp-zone.r')) maju(1);
    });
    ov.addEventListener('mousemove', bangun);
    let tx = 0, ty = 0;
    ov.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; bangun(); }, { passive: true });
    ov.addEventListener('touchend', function (e) {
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
     LAYAR "PRESENTASI KELAS" (ringkas)
     ========================================================= */
  PP.screens.presentasi = function () {
    const inst = {
      html:
        '<div class="ppx-wrap" id="ppxWrap">' +
        '<div class="ppx-top"><div class="ppx-ttl"><b>🎤 Presentasi Kelas</b><span class="ppx-cnt" id="ppxCnt">Memuat…</span></div>' +
        '<button class="ppx-go" id="ppxGo" type="button" disabled>▶ Mulai Presentasi</button></div>' +
        '<div class="ppx-bar"><button class="ppx-btn" id="ppxFotoBtn" type="button">📷 Tambah Foto <small>(boleh banyak)</small></button>' +
        '<button class="ppx-btn" id="ppxVidBtn" type="button">🎬 Video / Slide / Link</button></div>' +
        '<input type="file" id="ppxFile" accept="image/*" multiple hidden>' +
        '<div class="ppx-vid" id="ppxVid" hidden>' +
        '<textarea id="ppxVidUrl" placeholder="Tempel link: YouTube, Google Drive, Google Slides/Docs/Sheets, atau MP4.&#10;Banyak link? Satu baris satu link. Judul opsional: link | judul"></textarea>' +
        '<div class="r"><small>Tip: link Google Slides harus dibagikan \"Siapa saja yang memiliki link\".</small><button class="ok" id="ppxVidAdd" type="button">➕ Tambahkan</button><button class="no" id="ppxVidClose" type="button">Tutup</button></div></div>' +
        '<div class="ppx-prog" id="ppxProg" hidden><b id="ppxProgLbl">Memproses…</b><div><i id="ppxProgFill"></i></div></div>' +
        '<div class="ppx-msg" id="ppxMsg" hidden></div>' +
        '<div class="ppx-grid" id="ppxGrid"></div>' +
        '<div class="ppx-empty" id="ppxEmpty" hidden><div>📭</div><b>Belum ada materi</b><br>Tambah foto atau link video untuk mulai.</div>' +
        '</div>',

      mount: function (root) {
        pasangCSS();
        const q = function (s) { return root.querySelector(s); };
        const grid = q('#ppxGrid'), empty = q('#ppxEmpty'), cnt = q('#ppxCnt'), goBtn = q('#ppxGo');
        const msg = q('#ppxMsg'), prog = q('#ppxProg'), progLbl = q('#ppxProgLbl'), progFill = q('#ppxProgFill');
        const fileIn = q('#ppxFile'), vidBox = q('#ppxVid'), vidUrl = q('#ppxVidUrl');

        if (!FB_URL) {
          grid.innerHTML = '<div class="ppx-empty">⚠️ Firebase belum dikonfigurasi.</div>';
          cnt.textContent = '—';
          return;
        }

        let items = {}, sorted = [], msgT = null;
        const kartu = new Map();

        function info(teks, jenis) {
          msg.textContent = teks; msg.className = 'ppx-msg' + (jenis ? ' ' + jenis : ''); msg.hidden = false;
          clearTimeout(msgT);
          if (jenis !== 'err') msgT = setTimeout(function () { msg.hidden = true; }, 6000);
        }
        const boleh = function (it) { return it.uploader === myName() || isGuru(); };

        function buatKartu(id) {
          const el = document.createElement('div');
          el.className = 'ppx-card'; el.dataset.id = id;
          el.innerHTML = '<div class="ppx-th"></div><span class="ppx-no"></span><span class="ppx-bd"></span>' +
            '<div class="ppx-meta"><b class="ppx-nm"></b><small class="ppx-up"></small></div><div class="ppx-act"></div>';
          return el;
        }
        function isiKartu(el, it, no) {
          el.querySelector('.ppx-no').textContent = no;
          el.querySelector('.ppx-nm').textContent = it.name || 'Tanpa judul';
          el.querySelector('.ppx-up').textContent = '👤 ' + (it.uploader || '?');
          const th = el.querySelector('.ppx-th');
          const bd = el.querySelector('.ppx-bd');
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

        function render() {
          sorted = Object.entries(items)
            .filter(function (p) { return p[1] && typeof p[1] === 'object' && p[1].url; })
            .sort(function (a, b) { return (a[1].order || a[1].ts || 0) - (b[1].order || b[1].ts || 0); });
          cnt.textContent = sorted.length + ' materi';
          goBtn.disabled = !sorted.length;
          empty.hidden = sorted.length > 0;
          const ada = new Set(sorted.map(function (p) { return p[0]; }));
          kartu.forEach(function (el, id) { if (!ada.has(id)) { el.remove(); kartu.delete(id); } });
          sorted.forEach(function (p, i) {
            let el = kartu.get(p[0]);
            if (!el) { el = buatKartu(p[0]); kartu.set(p[0], el); }
            isiKartu(el, p[1], i + 1);
            if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null);
          });
        }

        /* edit */
        function bukaEdit(id) {
          const it = items[id]; if (!it) return;
          const m = document.createElement('div');
          m.className = 'ppx-modal';
          m.innerHTML = '<div class="ppx-box"><h3>✏️ Edit materi</h3><input id="ppxEn" maxlength="200" placeholder="Judul"><textarea id="ppxEk" maxlength="1000" placeholder="Keterangan (tampil di slide)"></textarea><div class="r"><button class="no" type="button">Batal</button><button class="ok" type="button">💾 Simpan</button></div></div>';
          document.body.appendChild(m);
          const n = m.querySelector('#ppxEn'), k = m.querySelector('#ppxEk');
          n.value = it.name || ''; k.value = it.ket || '';
          m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
          m.querySelector('.no').onclick = function () { m.remove(); };
          m.querySelector('.ok').onclick = async function () {
            try { await fbKirim('PATCH', id, { name: n.value.trim() || 'Tanpa judul', ket: k.value.trim() }); m.remove(); info('Perubahan tersimpan.', 'ok'); }
            catch (e) { info('Gagal menyimpan: ' + ramah(e), 'err'); m.remove(); }
          };
          n.focus();
        }

        grid.addEventListener('click', async function (e) {
          const card = e.target.closest('.ppx-card'); if (!card) return;
          const id = card.dataset.id;
          if (e.target.closest('[data-e]')) { bukaEdit(id); return; }
          if (e.target.closest('[data-d]')) {
            const it = items[id];
            if (!confirm('Hapus "' + ((it && it.name) || 'materi ini') + '"?')) return;
            try { await fbKirim('DELETE', id); } catch (x) { info('Gagal menghapus: ' + ramah(x), 'err'); }
            return;
          }
          const i = sorted.findIndex(function (p) { return p[0] === id; });
          if (i >= 0) bukaPresentasi(sorted, i);
        });
        goBtn.onclick = function () { bukaPresentasi(sorted); };

        /* tambah foto (banyak) */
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
              await fbKirim('PUT', id, {
                id: id, type: 'foto', name: bersihNama(f.name), ket: '',
                mime: url.indexOf('data:image/gif') === 0 ? 'image/gif' : 'image/jpeg',
                uploader: myName().slice(0, 60), ts: Date.now(), order: Date.now() + i, url: url
              });
              ok++;
            } catch (e) { gagal.push(f.name + ' (' + ramah(e) + ')'); }
          }
          progFill.style.width = '100%';
          setTimeout(function () { tampilProg(false); }, 700);
          if (gagal.length) info(ok + ' foto tersimpan. Gagal: ' + gagal.join('; '), 'err');
          else info('✅ ' + ok + ' foto tersimpan.', 'ok');
        }

        /* tambah link (banyak) */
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
              await fbKirim('PUT', id, {
                id: id, type: 'video',
                name: (judul || (inf.label.charAt(0) + inf.label.slice(1).toLowerCase() + ' ' + tanggal(Date.now()))).slice(0, 200),
                ket: '', mime: 'video/embed', uploader: myName().slice(0, 60),
                ts: Date.now(), order: Date.now() + i, url: link
              });
              ok++;
            } catch (e) { gagal.push(link.slice(0, 40) + ' (' + ramah(e) + ')'); }
          }
          tombol.disabled = false;
          if (ok) { vidUrl.value = gagal.length ? '' : ''; }
          if (gagal.length) info(ok + ' link ditambahkan. Gagal: ' + gagal.join('; '), 'err');
          else { info('✅ ' + ok + ' link ditambahkan.', 'ok'); vidBox.hidden = true; }
        }

        q('#ppxFotoBtn').onclick = function () { fileIn.click(); };
        fileIn.addEventListener('change', function () { if (fileIn.files.length) tambahFoto(fileIn.files); fileIn.value = ''; });
        q('#ppxVidBtn').onclick = function () { vidBox.hidden = !vidBox.hidden; if (!vidBox.hidden) vidUrl.focus(); };
        q('#ppxVidClose').onclick = function () { vidBox.hidden = true; };
        q('#ppxVidAdd').onclick = tambahLink;

        /* seret & lepas */
        const wrap = q('#ppxWrap');
        wrap.addEventListener('dragover', function (e) { e.preventDefault(); wrap.classList.add('ppx-drag'); });
        wrap.addEventListener('dragleave', function (e) { if (e.target === wrap) wrap.classList.remove('ppx-drag'); });
        wrap.addEventListener('drop', function (e) {
          e.preventDefault(); wrap.classList.remove('ppx-drag');
          if (e.dataTransfer && e.dataTransfer.files.length) tambahFoto(e.dataTransfer.files);
        });

        /* sinkron real-time */
        inst.stop = mulaiSinkron(function (d) { items = d || {}; render(); }, function (e) {
          cnt.textContent = '—';
          info('Gagal memuat: ' + ramah(e), 'err');
        });
        root.addEventListener('pp-unmount', function () { if (inst.stop) { inst.stop(); inst.stop = null; } });
      },

      unmount: function () { if (inst.stop) { inst.stop(); inst.stop = null; } }
    };
    return inst;
  };

  PP.bukaSlideshow = bukaPresentasi;
})();
