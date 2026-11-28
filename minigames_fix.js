/* =========================================================
   PERBAIKAN MINI-GAME — Pesawat Pemburu & Tetris Pythagoras
   Dimuat paling akhir (lewat js/lomba.js) sehingga menggantikan
   versi lama yang ada di index.html.

   Yang diperbaiki:
   PESAWAT
   - Soal salah: [5,10,11], [8,10,13], [6,9,11], [4,7,9] BUKAN tripel Pythagoras.
     Sekarang semua soal dibuat dari tripel yang diperiksa a²+b²=c².
   - Game macet setelah jawaban benar lolos ke bawah (musuh salah tidak pernah
     dihapus, soal baru tidak muncul).
   - Soal baru dipanggil dua kali (setTimeout + timer) sehingga soal terlewat.
   - Kecepatan game tidak lagi tergantung refresh-rate layar (pakai delta waktu).
   - Loop & pendengar tombol dibersihkan saat pindah halaman (unmount).
   TETRIS
   - Blok 9-40-41 tidak ada di daftar tripel, 20-21-29 dan 10-24-26 tidak punya blok.
   - Pemilihan blok pintar tidak pernah aktif (grid tidak dikirim).
   - Reaksi berantai setelah gravitasi tidak diperiksa.
   - Pendengar keyboard bocor setelah pindah halaman.
   - Gaya tombol putar rusak (teks nyasar di atribut style).
   ========================================================= */
(function () {
  'use strict';
  if (!window.PP || !PP.screens) return;

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function simpanSkor(nama, a, b) { try { PPStore.recordMiniGame(nama, a, b); } catch (e) { } }
  function kembali() { PP.go('games'); }

  function layarSelesai(ui, o) {
    ui.style.pointerEvents = 'auto';
    ui.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.72)">' +
      '<div style="background:' + o.bg + ';border:3px solid ' + o.border + ';border-radius:16px;padding:28px 36px;text-align:center;color:#fff;max-width:300px">' +
      '<div style="font-size:48px">' + o.icon + '</div>' +
      '<h2 style="color:#ffe066;font-family:Nunito,sans-serif;margin:8px 0">Game Over!</h2>' +
      '<p style="font-size:18px;margin:4px 0">Skor: <b style="color:#ffd34d">' + o.skor + '</b></p>' +
      '<p style="font-size:14px;color:' + o.sub + '">' + o.info + '</p>' +
      '<div style="margin-top:16px;display:flex;gap:10px;justify-content:center">' +
      '<button data-a="ulang" style="background:' + o.border + ';color:#fff;border:none;border-radius:8px;padding:10px 20px;font:bold 15px Nunito,sans-serif;cursor:pointer">Main Lagi</button>' +
      '<button data-a="kembali" style="background:#334155;color:#fff;border:none;border-radius:8px;padding:10px 20px;font:bold 15px Nunito,sans-serif;cursor:pointer">Kembali</button>' +
      '</div></div></div>';
    ui.querySelector('[data-a=ulang]').onclick = function () { PP.go(o.layar); };
    ui.querySelector('[data-a=kembali]').onclick = kembali;
  }

  /* =========================================================
     PESAWAT PEMBURU
     ========================================================= */
  const TRIPEL_P = [
    [3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10],
    [9, 12, 15], [10, 24, 26], [20, 21, 29], [9, 40, 41], [12, 35, 37],
    [15, 20, 25], [12, 16, 20], [15, 36, 39], [16, 30, 34], [18, 24, 30]
  ].filter(function (t) { return t[0] * t[0] + t[1] * t[1] === t[2] * t[2]; });   // jaga-jaga: hanya yang benar
  const PALSU_P = [[3, 4, 6], [5, 12, 14], [6, 8, 11], [8, 15, 18], [7, 24, 26]]
    .filter(function (t) { return t[0] * t[0] + t[1] * t[1] !== t[2] * t[2]; });

  const SOAL_P = [];
  TRIPEL_P.forEach(function (t) {
    const a = t[0], b = t[1], c = t[2];
    SOAL_P.push({ teks: 'a=' + a + ', b=' + b + ', c=?', jawab: c, salah: [c + 1, c - 1, c + 2, c - 2, c + 3] });
    SOAL_P.push({ teks: 'b=' + b + ', c=' + c + ', a=?', jawab: a, salah: [a + 1, a - 1, a + 2, a + 3, a - 2] });
    SOAL_P.push({ teks: a + '²+' + b + '²=' + c + '²?', jawab: 'Ya', salah: ['Tidak', 'Mungkin'], tf: true });
  });
  PALSU_P.forEach(function (t) {
    SOAL_P.push({ teks: t[0] + '²+' + t[1] + '²=' + t[2] + '²?', jawab: 'Tidak', salah: ['Ya', 'Mungkin'], tf: true });
  });

  function opsiP(jawab, salah) {
    const uniq = [];
    salah.forEach(function (s) {
      if (typeof s === 'number' && s <= 0) return;
      if (String(s) === String(jawab)) return;
      if (uniq.indexOf(s) < 0) uniq.push(s);
    });
    return shuffle([jawab].concat(shuffle(uniq).slice(0, 3)));
  }

  PP.screens.game_pesawat = function () {
    const inst = {
      html: '<div class="gp-wrap" id="gpWrap">' +
        '<canvas id="gpCanvas" style="display:block;width:100%;height:100%;touch-action:none"></canvas>' +
        '<div id="gpUI" style="position:absolute;top:0;left:0;right:0;bottom:0;pointer-events:none"></div>' +
        '</div>',
      mount: function (root) { inst.stop = mulaiPesawat(root); },
      unmount: function () { if (inst.stop) { inst.stop(); inst.stop = null; } }
    };
    return inst;
  };

  function mulaiPesawat(root) {
    const wrap = root.querySelector('#gpWrap');
    const canvas = root.querySelector('#gpCanvas');
    const ui = root.querySelector('#gpUI');
    const ctx = canvas.getContext('2d');
    wrap.style.cssText = 'position:relative;width:100%;height:100%;min-height:420px;background:#0a0e2e;overflow:hidden';

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 360, H = 560;
    function resize() {
      W = canvas.clientWidth || 360; H = canvas.clientHeight || 560;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const obs = new ResizeObserver(resize); obs.observe(canvas);

    let poin = 0, nyawa = 3, combo = 0, maxCombo = 0;
    let running = true, gameOver = false, frames = 0;
    const pesawat = { x: 0.5, y: 0.85 };
    let peluru = [], musuh = [], ledakan = [];
    const bintang = [];
    let curSoal = null, urutan = [], urutanIdx = 0;
    let tick = 0, tembakTimer = 0, jeda = 0;
    const tombol = { kiri: false, kanan: false };
    for (let i = 0; i < 60; i++) bintang.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.5 + 0.5, s: Math.random() * 0.5 + 0.3 });

    function soalBaru() {
      if (urutanIdx >= urutan.length) { urutan = shuffle(SOAL_P.map(function (_, i) { return i; })); urutanIdx = 0; }
      curSoal = SOAL_P[urutan[urutanIdx++]];
      const opts = opsiP(curSoal.jawab, curSoal.salah);
      const slot = shuffle([0.14, 0.38, 0.62, 0.86]).slice(0, opts.length);
      musuh = opts.map(function (label, i) {
        return {
          x: slot[i] + (Math.random() - 0.5) * 0.04,
          y: -0.08 - Math.random() * 0.04,
          label: label,
          benar: String(label) === String(curSoal.jawab),
          w: Math.min(70, W * 0.2), h: 36,
          speed: 0.0010 + Math.random() * 0.0004
        };
      });
    }

    function tembak() { peluru.push({ x: pesawat.x, y: pesawat.y - 0.04, speed: 0.018 }); }
    function gerak(nx) { pesawat.x = Math.max(0.05, Math.min(0.95, nx)); }

    function selesai() {
      if (gameOver) return;
      gameOver = true; running = false;
      draw();
      obs.disconnect();
      layarSelesai(ui, {
        bg: '#1e1b4b', border: '#7c3aed', sub: '#a5b4fc', icon: '🚀',
        skor: poin, info: 'Combo tertinggi: ' + maxCombo, layar: 'game_pesawat'
      });
      simpanSkor('pesawat', poin, maxCombo);
    }

    function cekTumbukan() {
      for (let pi = 0; pi < peluru.length; pi++) {
        const p = peluru[pi];
        if (p.dead) continue;
        for (let mi = 0; mi < musuh.length; mi++) {
          const m = musuh[mi];
          if (m.dead) continue;
          if (Math.abs(p.x * W - m.x * W) < m.w / 2 + 4 && Math.abs(p.y * H - m.y * H) < m.h / 2 + 6) {
            p.dead = true;
            if (m.benar) {
              const dapat = 1 + combo;
              poin += dapat; combo++;
              if (combo > maxCombo) maxCombo = combo;
              ledakan.push({ x: m.x, y: m.y, t: 1, benar: true, label: '+' + dapat });
              musuh.forEach(function (z) { z.dead = true; });
              jeda = 25;
            } else {
              m.dead = true; combo = 0; nyawa--;
              ledakan.push({ x: m.x, y: m.y, t: 1, benar: false, label: '✗' });
            }
            break;
          }
        }
      }
      // musuh yang lolos ke bawah: semua yang lewat dibuang; jawaban benar lolos = nyawa berkurang
      let lolosBenar = false;
      musuh.forEach(function (m) {
        if (!m.dead && m.y > 1.1) { m.dead = true; if (m.benar) lolosBenar = true; }
      });
      if (lolosBenar) {
        combo = 0; nyawa--;
        musuh.forEach(function (z) { z.dead = true; });   // soal ini berakhir, lanjut soal berikutnya
        jeda = 25;
      }
      peluru = peluru.filter(function (p) { return !p.dead && p.y > -0.05; });
      musuh = musuh.filter(function (m) { return !m.dead; });
      if (nyawa <= 0) selesai();
    }

    function update(step) {
      tick += step;
      bintang.forEach(function (b) { b.y += b.s * 0.0008 * step; if (b.y > 1) b.y = 0; });
      peluru.forEach(function (p) { p.y -= p.speed * step; });
      const tambah = Math.min(0.0010, poin * 0.00003);   // makin tinggi skor, makin cepat
      musuh.forEach(function (m) { m.y += (m.speed + tambah) * step; });
      ledakan.forEach(function (l) { l.t -= 0.04 * step; });
      ledakan = ledakan.filter(function (l) { return l.t > 0; });
      if (tombol.kiri) gerak(pesawat.x - 0.012 * step);
      if (tombol.kanan) gerak(pesawat.x + 0.012 * step);
      tembakTimer += step;
      if (tembakTimer >= 18) { tembakTimer = 0; tembak(); }
      if (jeda > 0) { jeda -= step; if (jeda <= 0) { jeda = 0; soalBaru(); } }
      cekTumbukan();
      if (!gameOver && musuh.length === 0 && jeda === 0) jeda = 25;
    }

    function rr(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    }

    function drawPesawat(x, y) {
      ctx.save();
      ctx.translate(x * W, y * H);
      ctx.fillStyle = '#7ec8f7';
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(14, 10); ctx.lineTo(0, 4); ctx.lineTo(-14, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2a5f8a'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#b6eaff';
      ctx.beginPath(); ctx.ellipse(0, -6, 5, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a9fd0';
      ctx.beginPath(); ctx.moveTo(-14, 10); ctx.lineTo(-22, 18); ctx.lineTo(-10, 14); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(14, 10); ctx.lineTo(22, 18); ctx.lineTo(10, 14); ctx.closePath(); ctx.fill();
      if (Math.floor(tick / 4) % 2 === 0) {
        ctx.fillStyle = '#ff9933';
        ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(4, 10); ctx.lineTo(0, 20 + Math.random() * 6); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    function drawMusuh(m) {
      ctx.save();
      ctx.translate(m.x * W, m.y * H);
      ctx.fillStyle = m.benar ? '#ff5252' : '#8b5cf6';
      ctx.beginPath(); ctx.ellipse(0, 0, m.w / 2, m.h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = m.benar ? '#ff1744' : '#6d28d9'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = m.benar ? '#ff867c' : '#a78bfa';
      ctx.beginPath(); ctx.ellipse(0, -4, m.w / 3, m.h / 2.5, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold ' + Math.min(16, m.w / 4.5) + 'px Nunito,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(m.label), 0, 2);
      ctx.restore();
    }

    function drawPeluru(p) {
      ctx.save();
      ctx.fillStyle = '#ffe066';
      ctx.shadowColor = '#ffd700'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.ellipse(p.x * W, p.y * H, 3, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function drawLedakan(l) {
      const lx = l.x * W, ly = l.y * H, r = (1 - l.t) * 50;
      ctx.save(); ctx.globalAlpha = Math.max(0, l.t);
      ctx.fillStyle = l.benar ? '#4ade80' : '#f87171';
      ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px Nunito,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(l.label, lx, ly - 20);
      ctx.restore();
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#0a0e2e'); grad.addColorStop(1, '#1a1050');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
      bintang.forEach(function (b) {
        ctx.fillStyle = 'rgba(255,255,255,' + b.s + ')';
        ctx.beginPath(); ctx.arc(b.x * W, b.y * H, b.r, 0, Math.PI * 2); ctx.fill();
      });
      if (curSoal) {
        const bw = Math.min(320, W - 20);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        rr(W / 2 - bw / 2, 8, bw, 44, 10); ctx.fill();
        ctx.fillStyle = '#ffe066';
        ctx.font = 'bold 15px Nunito,sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText((curSoal.tf ? '' : 'Jika ') + curSoal.teks, W / 2, 30);
      }
      ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Nunito,sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText('⭐ ' + poin, 10, 60);
      ctx.textAlign = 'right';
      ctx.fillText('❤'.repeat(Math.max(0, nyawa)) + '🖤'.repeat(Math.max(0, 3 - nyawa)), W - 10, 60);
      if (combo > 1) {
        ctx.fillStyle = '#ffd34d'; ctx.textAlign = 'center';
        ctx.font = 'bold 13px Nunito,sans-serif';
        ctx.fillText('COMBO x' + combo + '!', W / 2, 60);
      }
      musuh.forEach(drawMusuh);
      peluru.forEach(drawPeluru);
      drawPesawat(pesawat.x, pesawat.y);
      ledakan.forEach(drawLedakan);
    }

    // Input
    canvas.style.cursor = 'none';
    canvas.addEventListener('pointermove', function (e) {
      const r = canvas.getBoundingClientRect();
      gerak((e.clientX - r.left) / r.width);
    });
    canvas.addEventListener('pointerdown', function (e) {
      const r = canvas.getBoundingClientRect();
      gerak((e.clientX - r.left) / r.width);
      tembak();
    });
    function onKey(e) {
      if (!running) return;
      const down = e.type === 'keydown';
      if (e.key === 'ArrowLeft') { tombol.kiri = down; e.preventDefault(); }
      if (e.key === 'ArrowRight') { tombol.kanan = down; e.preventDefault(); }
      if (e.key === ' ' && down) { tembak(); e.preventDefault(); }
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);

    let raf = 0, last = performance.now();
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      obs.disconnect();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKey);
    }
    function loop(now) {
      if (!running) return;
      if (frames > 5 && !root.isConnected) { stop(); return; }   // halaman sudah ditinggalkan
      const dt = Math.min(50, now - last); last = now;
      update(dt / 16.667);
      draw();
      frames++;
      raf = requestAnimationFrame(loop);
    }
    soalBaru();
    raf = requestAnimationFrame(loop);
    return stop;
  }

  /* =========================================================
     TETRIS PYTHAGORAS
     ========================================================= */
  const COLS = 7, ROWS = 14;
  const PIECES = [
    { sides: [3, 4, 5], color: '#ff6b6b', dark: '#c0392b' },
    { sides: [5, 12, 13], color: '#ffd34d', dark: '#c0a000' },
    { sides: [6, 8, 10], color: '#4ade80', dark: '#1a7a3a' },
    { sides: [8, 15, 17], color: '#60a5fa', dark: '#1a4a9a' },
    { sides: [9, 12, 15], color: '#c084fc', dark: '#6b21a8' },
    { sides: [7, 24, 25], color: '#fb923c', dark: '#a0400a' },
    { sides: [9, 40, 41], color: '#2dd4bf', dark: '#0f6b60' },
    { sides: [12, 16, 20], color: '#f472b6', dark: '#9d174d' }
  ];
  // daftar tripel diambil dari blok yang memang ada, jadi tidak ada tripel yang mustahil
  const TRIPEL_T = PIECES.map(function (p) { return p.sides; });
  function isTripel(x, y, z) {
    const s = [x, y, z].sort(function (p, q) { return p - q; });
    return s[0] > 0 && s[0] * s[0] + s[1] * s[1] === s[2] * s[2];
  }
  function pieceUntuk(target) {
    for (let i = 0; i < PIECES.length; i++) {
      const idx = PIECES[i].sides.indexOf(target);
      if (idx >= 0) return Object.assign({}, PIECES[i], { rot: idx });
    }
    return null;
  }
  function acakPiece(grid) {
    const acak = function () { return Object.assign({}, PIECES[Math.floor(Math.random() * PIECES.length)], { rot: 0 }); };
    if (!grid) return acak();
    const vals = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c]) vals.push(grid[r][c].val);
    const lengkap = [], sebagian = [];
    TRIPEL_T.forEach(function (t) {
      for (let i = 0; i < t.length; i++) {
        const lain = t.filter(function (_, j) { return j !== i; });
        const ada = lain.filter(function (v) { return vals.indexOf(v) >= 0; }).length;
        if (ada === 2) lengkap.push(t[i]);
        else if (ada === 1) sebagian.push(t[i]);
      }
    });
    let target = null;
    if (lengkap.length && Math.random() < 0.70) target = lengkap[Math.floor(Math.random() * lengkap.length)];
    else if (sebagian.length && Math.random() < 0.50) target = sebagian[Math.floor(Math.random() * sebagian.length)];
    return (target !== null && pieceUntuk(target)) || acak();
  }

  const BTN = 'background:rgba(255,255,255,0.15);color:#fff;border:2px solid rgba(255,255,255,0.3);border-radius:12px;padding:12px 22px;font:bold 18px Nunito,sans-serif;cursor:pointer;touch-action:manipulation;';

  PP.screens.game_tetris = function () {
    const inst = {
      html: '<div id="gtWrap" style="position:relative;width:100%;height:100%;min-height:420px;background:#0d1117;display:flex;align-items:center;justify-content:center;overflow:hidden">' +
        '<canvas id="gtCanvas" style="display:block;image-rendering:pixelated;touch-action:none"></canvas>' +
        '<div id="gtUI" style="position:absolute;top:0;left:0;right:0;bottom:0;pointer-events:none"></div>' +
        '<div id="gtBtns" style="position:absolute;bottom:16px;left:0;right:0;display:flex;justify-content:center;gap:12px;pointer-events:auto">' +
        '<button id="gtBL" style="' + BTN + '" aria-label="Geser kiri">◀</button>' +
        '<button id="gtBD" style="' + BTN + '" aria-label="Turun">▼</button>' +
        '<button id="gtBR" style="' + BTN + '" aria-label="Geser kanan">▶</button>' +
        '<button id="gtBU" style="' + BTN + '" aria-label="Putar angka">🔄</button>' +
        '</div></div>',
      mount: function (root) { inst.stop = mulaiTetris(root); },
      unmount: function () { if (inst.stop) { inst.stop(); inst.stop = null; } }
    };
    return inst;
  };

  function mulaiTetris(root) {
    const canvas = root.querySelector('#gtCanvas');
    const ui = root.querySelector('#gtUI');
    const wrap = root.querySelector('#gtWrap');
    const ctx = canvas.getContext('2d');

    let CW = 0, CH = 0, SZ = 20;
    function resize() {
      const maxH = wrap.clientHeight - 100, maxW = wrap.clientWidth - 20;
      SZ = Math.max(16, Math.floor(Math.min(maxW / COLS, maxH / ROWS)));
      CW = SZ * COLS; CH = SZ * ROWS;
      canvas.width = CW; canvas.height = CH;
      canvas.style.width = CW + 'px'; canvas.style.height = CH + 'px';
    }
    resize();
    const obs = new ResizeObserver(resize); obs.observe(wrap);

    const grid = Array.from({ length: ROWS }, function () { return Array(COLS).fill(null); });
    let cur = null, curX = 0, curY = 0;
    let next = acakPiece(null);
    let poin = 0, level = 1, tripelCount = 0;
    let running = true, frames = 0, dropTimer = 0, dropMs = 1000;
    let flash = [];

    const labelOf = function (p) { return p.sides[p.rot % p.sides.length]; };
    function bebas(x, y) { return x >= 0 && x < COLS && y >= 0 && y < ROWS && !grid[y][x]; }

    function selesai() {
      running = false;
      draw();
      stop();
      layarSelesai(ui, {
        bg: '#0f172a', border: '#22c55e', sub: '#86efac', icon: '🧩',
        skor: poin, info: 'Level: ' + level + ' · Tripel: ' + tripelCount, layar: 'game_tetris'
      });
      simpanSkor('tetris', poin, null);
    }

    function newPiece() {
      cur = next;
      next = acakPiece(grid);          // <- sekarang grid dikirim, blok pintar aktif
      curX = Math.floor(COLS / 2); curY = 0;
      if (!bebas(curX, curY)) selesai();
    }

    function gravitasi() {
      for (let c = 0; c < COLS; c++) {
        const kol = [];
        for (let r = ROWS - 1; r >= 0; r--) if (grid[r][c]) kol.push(grid[r][c]);
        for (let r = ROWS - 1, i = 0; r >= 0; r--, i++) grid[r][c] = kol[i] || null;
      }
    }

    function cekTripel(kombo) {
      const hapus = new Map();
      let grup = 0;
      function coba(sel) {
        for (let i = 0; i < 3; i++) if (!grid[sel[i][0]][sel[i][1]]) return;
        if (isTripel(grid[sel[0][0]][sel[0][1]].val, grid[sel[1][0]][sel[1][1]].val, grid[sel[2][0]][sel[2][1]].val)) {
          grup++;
          sel.forEach(function (s) { hapus.set(s[0] + ',' + s[1], s); });
        }
      }
      for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS - 3; c++) coba([[r, c], [r, c + 1], [r, c + 2]]);
      for (let r = 0; r <= ROWS - 3; r++) for (let c = 0; c < COLS; c++) coba([[r, c], [r + 1, c], [r + 2, c]]);
      if (!grup) return false;
      hapus.forEach(function (s) { flash.push({ r: s[0], c: s[1], t: 1 }); grid[s[0]][s[1]] = null; });
      tripelCount += grup;
      poin += 10 * level * grup * kombo;
      level = Math.floor(tripelCount / 5) + 1;
      dropMs = Math.max(160, 1000 - (level - 1) * 100);
      gravitasi();
      return true;
    }

    function placePiece() {
      if (!cur) return;
      grid[curY][curX] = { color: cur.color, dark: cur.dark, val: labelOf(cur) };
      cur = null;
      let kombo = 1;
      while (cekTripel(kombo)) kombo++;   // reaksi berantai setelah gravitasi
      newPiece();
    }

    function kiri() { if (running && cur && bebas(curX - 1, curY)) curX--; }
    function kanan() { if (running && cur && bebas(curX + 1, curY)) curX++; }
    function putar() { if (running && cur) cur = Object.assign({}, cur, { rot: (cur.rot + 1) % cur.sides.length }); }
    function turun() {
      if (!running || !cur) return;
      dropTimer = 0;
      if (bebas(curX, curY + 1)) curY++; else placePiece();
    }
    function jatuhCepat() {
      if (!running || !cur) return;
      while (bebas(curX, curY + 1)) curY++;
      placePiece();
    }

    function update(dt) {
      dropTimer += dt;
      if (dropTimer >= dropMs) { dropTimer = 0; turun(); }
      flash.forEach(function (f) { f.t -= dt * 0.004; });
      flash = flash.filter(function (f) { return f.t > 0; });
    }

    function drawCell(r, c, cell, alpha) {
      const x = c * SZ, y = r * SZ;
      ctx.save(); ctx.globalAlpha = alpha === undefined ? 1 : alpha;
      ctx.fillStyle = cell.color; ctx.fillRect(x + 1, y + 1, SZ - 2, SZ - 2);
      ctx.fillStyle = cell.dark;
      ctx.fillRect(x + 1, y + 1, SZ - 2, 4);
      ctx.fillRect(x + 1, y + 1, 4, SZ - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x + SZ - 5, y + 1, 4, SZ - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = 'bold ' + Math.max(10, SZ * 0.38) + 'px Nunito,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(cell.val), x + SZ / 2, y + SZ / 2);
      ctx.restore();
    }

    function draw() {
      ctx.clearRect(0, 0, CW, CH);
      ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 0.5;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) ctx.strokeRect(c * SZ, r * SZ, SZ, SZ);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c]) drawCell(r, c, grid[r][c]);
      flash.forEach(function (f) {
        ctx.save(); ctx.globalAlpha = Math.max(0, f.t * 0.7);
        ctx.fillStyle = '#fff'; ctx.fillRect(f.c * SZ, f.r * SZ, SZ, SZ);
        ctx.restore();
      });
      if (cur) {
        let gy = curY;
        while (bebas(curX, gy + 1)) gy++;
        if (gy !== curY) drawCell(gy, curX, { color: 'rgba(255,255,255,0.25)', dark: 'rgba(0,0,0,0)', val: labelOf(cur) }, 0.4);
        drawCell(curY, curX, { color: cur.color, dark: cur.dark, val: labelOf(cur) });
      }
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, CW, 28);
      ctx.fillStyle = '#ffe066'; ctx.font = 'bold 13px Nunito,sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('⭐ ' + poin, 6, 14);
      ctx.textAlign = 'center'; ctx.fillStyle = '#a5f3fc';
      ctx.fillText('Level ' + level, CW / 2, 14);
      ctx.textAlign = 'right'; ctx.fillStyle = '#86efac';
      ctx.fillText('Berikut: ' + labelOf(next), CW - 6, 14);
    }

    // Keyboard
    function onKey(e) {
      if (!running) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); kiri(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); kanan(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); turun(); }
      else if (e.key === 'ArrowUp' || e.key === ' ') { e.preventDefault(); putar(); }
      else if (e.key === 'Enter') { e.preventDefault(); jatuhCepat(); }
    }
    document.addEventListener('keydown', onKey);

    // Tombol layar (pointerdown: jalan di mouse & layar sentuh, tanpa aksi ganda)
    function ikat(id, fn) {
      const el = root.querySelector(id);
      if (el) el.addEventListener('pointerdown', function (e) { e.preventDefault(); fn(); });
    }
    ikat('#gtBL', kiri); ikat('#gtBR', kanan); ikat('#gtBD', turun); ikat('#gtBU', putar);

    // Geser di kanvas
    let tx0 = 0, ty0 = 0;
    canvas.addEventListener('touchstart', function (e) { tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; }, { passive: true });
    canvas.addEventListener('touchend', function (e) {
      const dx = e.changedTouches[0].clientX - tx0, dy = e.changedTouches[0].clientY - ty0;
      if (Math.abs(dx) > Math.abs(dy)) { if (dx < -20) kiri(); else if (dx > 20) kanan(); }
      else { if (dy > 20) turun(); else putar(); }
    }, { passive: true });

    let raf = 0, last = performance.now();
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      obs.disconnect();
      document.removeEventListener('keydown', onKey);
    }
    function loop(now) {
      if (!running) return;
      if (frames > 5 && !root.isConnected) { stop(); return; }
      const dt = Math.min(100, now - last); last = now;
      update(dt);
      draw();
      frames++;
      raf = requestAnimationFrame(loop);
    }
    newPiece();
    if (running) raf = requestAnimationFrame(loop);
    return stop;
  }
})();
