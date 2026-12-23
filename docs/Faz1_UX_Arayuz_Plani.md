# Faz 1 — Core UX ve Quick Tools: Ekran Yapısı, Akışlar, Teknik Keşif ve Uygulama Planı

Sürüm 2.0 · 23 Aralık 2026 · Esas belge: **Product Master Plan V3.0** · Durum: **owner onayladı (23 Aralık 2026)**; geliştirmeden önce tıklanabilir görsel prototipler onaya sunulacak.
Bu belge kod değişikliği içermez. Sürüm 1.0'ın yerini alır; 1.0'daki 7 karar sorusu V3.0'a göre yeniden düzenlenip §11'de toplandı.

---

## 0. Başlangıç durumu (V3.0 §12: "main durumu doğrulansın")

`main` = `f4ec65f` üzerinde 23 Aralık 2026'da çalıştırıldı:

| Kontrol | Sonuç |
|---|---|
| Birim testleri | 75/75 |
| Tarayıcı smoke testi (Edge headless) | 15/15 |
| Production build | ✓ |
| Lisans kapısı | 21 MIT · 9 ISC · 1 BSD-3 (onaylı `d3-ease`) |

Henüz yapılmamış ölçümler: gerçek medyayla performans (M-2), export sonrası bellek (M-3), preview ↔ export referans kare eşitliği (T-8). Bunların planı §9'da.

V3.0'ın getirdiği yön değişiklikleri:

- Ürün **Creative Studio** çatısına dönüşüyor. Yeni giriş noktaları: Quick Tools, Video, Presentation ve Interactive Studio.
- Hepsi tek proje / medya / render çekirdeğini kullanıyor.
- Faz 1 iki parçaya ayrılıyor: **1A** Home, modlar ve sade Inspector · **1B** ilk basit Quick Tools.
- Presentation Studio Faz 1'de yalnızca giriş noktası ve keşif. Pilotu **2C**'de.

---

## 1. Mevcut özelliklerin V3.0 karşısındaki durumu

| V3.0 öğesi | Durum | Not |
|---|---|---|
| Timeline, kopya başına trim, split, hız, ses, renk, efektler, overlay'ler, crossfade ve 5 geçiş türü | **Var** | Korunacak çekirdek |
| Story Flow, Choice Design (26 stil, 7 kategori), branching Preview | **Var** | Korunacak; Story Flow yalnızca Interactive'de görünür olacak (§3.6) |
| MP4 export (1080p, 30 fps, H.264 + AAC) | **Var** | Çözünürlük, bit hızı ve fps sabit; Quick Tools için seçenek gerekiyor (§5.2) |
| Proje kütüphanesi, otomatik kayıt, kurtarma noktaları, dosyaya kaydet / aç | **Var** | Faz 0 Paket 3. Arayüzü Home / My Projects'e taşınacak |
| Medya bağlantıları (handle + kopya) | **Var** | Quick Tools sonuçları da aynı yolla saklanacak |
| Efekt kartı canlı önizleme | **Kısmen** | Monitörde hover önizleme var; kart üstünde gerçek animasyon yok |
| Metin animasyonu | **Kısmen** | 13 animasyon (Instant hariç) yalnızca seçim düğmelerinde. Başlık / altyazı overlay'lerinde yok |
| Hareket (motion) | **Kısmen** | Zoom In ve Camera Shake var; pop / bounce / slide / pan yok |
| Fotoğraf medyası | **Yok** | Klipler yalnızca video (`.mp4` / `.webm`). Kişisel, reklam ve sunum akışları için şart |
| Ayrı ses izi (müzik, ses kaydı) | **Yok** | Ses yalnızca klibe bağlı |
| Şablon / yer tutucu medya | **Yok** | Çevrimdışı klip mekanizması (Locate file) yer tutucu olarak kullanılabilir (§5.4) |
| Altyazı | **Kısmen** | Elle yazılan altyazı overlay'i var; SRT içe aktarma ve otomatik altyazı yok |
| Quick Tools | **Yok** | Çekirdek yeniden kullanılabilir (§5) |
| PDF sayfa render'ı | **Yok** | Lisansı uygun kütüphane gerekiyor (§8.3) |
| Free / Pro ayrımı, ödeme | **Yok** | Faz 1'de ödeme yok; yalnızca rozet yeri ayrılır (§11, karar 8) |

---

## 2. Bilgi mimarisi

```
Home ─ arama · New Project
├── Quick Tools      araç merkezi: Video · Audio · Image · PDF; 6 kısayol, favoriler, son kullanılanlar
├── Templates        amaç ve tarz filtreleri, örnek kartları, Use Template
├── My Projects      proje kütüphanesi, kurtarma noktaları, Open from file…
└── Create           Video Studio · Presentation Studio · Interactive Studio

Workspace: ortak editör (Video / Presentation / Interactive aynı proje şeması)
├── Header       Home · proje adı + kayıt durumu · format · workspace · mod · undo/redo · Preview · Export
├── Sol ray      Media · Templates · Text · Effects · Motion · Audio · Color · Captions · Interactive
├── Orta         büyük canvas (preview) + bağlama duyarlı araç çubuğu + timeline (Easy: sahne kartları)
└── Sağ          Inspector: seçilen nesne ve aktif araç · Basic / Advanced
```

Kurallar (V3.0 §5–6):

- Modlar ve workspace'ler **ayrı editör değildir**. Aynı proje, clip id, seçim ve timeline verisini kullanırlar.
- Mod ya da workspace değiştirmek ileri ayarları ve sahne bağlantılarını silmez.
- Quick Tools proje açmayı zorunlu kılmaz ve orijinal dosyaya dokunmaz.

---

## 3. Ekran taslakları

### 3.1 Home

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ▶ Creative Studio   Home  Quick Tools  Templates  My Projects  [🔍 Search…] [+ New] ⚙│ 48
├──────────────────────────────────────────────────────────────────────────────────┤
│  What do you want to do?                                                         │
│  Quick Tools                                                       All tools ›   │
│  [✂ Trim] [⧉ Merge] [⇄ Convert] [⇲ Compress] [▭ Resize] [PDF to Video · soon]    │
│                                                                                  │
│  Create                                                                          │
│  ┌ Video Studio ─────────┐ ┌ Presentation Studio ─┐ ┌ Interactive Studio ───┐    │
│  │ Edit clips and photos │ │ PDF, photos, video   │ │ Branching stories     │    │
│  │ into a film           │ │ as scenes (pilot)    │ │ with choices          │    │
│  └───────────────────────┘ └──────────────────────┘ └───────────────────────┘    │
│                                                                                  │
│  Start from a purpose                                          Templates ›       │
│  (Personal & Memories)(Commercial & Ads)(Animation & Cartoon)(Cinema & Film)     │
│  (Social Media)(Education & Interactive)                                         │
│                                                                                  │
│  Recent projects                                               My Projects ›     │
│  [thumb · title · 4 clips · 0:42 · Edited today] ×4                              │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Home'da sabit sayıda kart var: 6 araç kısayolu, 3 stüdyo, 6 amaç, en fazla 4 son proje. Araç sayısı büyüse de
  Home uzamaz (V3.0 §3).
- Henüz desteklenmeyen bir araç gizlenmez. Kartta "soon" etiketi ve kısa bir açıklama olur (V3.0 §3).
- Uygulama açılırken: ilk açılışta ve hiç proje yokken Home açılır; aksi halde son proje doğrudan açılır. Bu bir
  öneri, karar 1'de.

### 3.2 Quick Tools: araç merkezi ve araç sayfası

```
Quick Tools   [🔍 Search tools]   (Video)(Audio)(Image)(PDF)    ★ Favorites · Recent
┌ Trim ────┐ ┌ Merge ───┐ ┌ Speed ───┐ ┌ Remove ──┐ ┌ Compress ┐ ┌ Frame to ┐
│ Cut start│ │ Join     │ │ 0.5–2×   │ │ audio    │ │ Smaller  │ │ image    │
│ and end  │ │ clips    │ │          │ │          │ │ file     │ │          │
└──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘
```

Her aracın tek sayfası, dört adım (V3.0 §3: seç → ayarla → önizle → indir):

```
┌ ← Quick Tools   Trim video ────────────────────────────────────────────────────┐
│ ① Choose file      ② Adjust              ③ Preview           ④ Save            │
│ ┌────────────────────────────────────────────┐  ┌ Settings ──────────────────┐ │
│ │               büyük önizleme               │  │ Start 00:02.0  End 00:09.5 │ │
│ │                                            │  │ Output: MP4 · H.264 + AAC  │ │
│ ├────────────────────────────────────────────┤  │ 1920×1080 · 30 fps         │ │
│ │ [▶] ─────[■■■■■■■■■■■■■■■]──── tutamaklar  │  │ ≈ 9 MB (estimate)          │ │
│ └────────────────────────────────────────────┘  │ Takes about as long as the │ │
│                                                 │ clip (re-encoded)          │ │
│                                                 │ [Save MP4]  Open in Editor │ │
│                                                 └────────────────────────────┘ │
│  İşlem sırasında: ilerleme çubuğu · Cancel · hata olursa açık mesaj            │
│  Original file is never changed.                                               │
└────────────────────────────────────────────────────────────────────────────────┘
```

- Merge'de birden fazla dosya sürüklenip sıralanabilir.
- **Open in Editor** orijinal dosyayı değil, sonucu içeren **yeni bir proje** açar (V3.0 §6).
- Her araç sayfasında küçük bir "What works" bağlantısı olur. Bu, giriş / çıkış formatı matrisini (§5.3) açar.

### 3.3 Templates

Amaç ve tarz filtreleri (V3.0 §2 ve §8) kullanılır. Kartlarda örnek, süre, format ve **Use Template** bulunur.
Bir şablon gerçek, düzenlenebilir bir proje olarak açılır; videolar yer tutucu olarak gelir (§5.4). Oynatılabilir
örnek çıktı lisanslı örnek medya gerektirir (karar 6).

### 3.4 Workspace (Creator modu)

```
┌ Header 48 ───────────────────────────────────────────────────────────────────────┐
├──┬ Library 260 ─────┬ Canvas (esnek, mümkün olduğunca büyük) ──┬ Inspector 300 ──┤
│▣ │ [🔍 Search]       │                                          │ smoke-1 · Copy 2│
│T │ (Effects)(Looks)  │        preview  +  güvenli alan rehberi  │ [Basic|Advanced]│
│✦ │ ┌────┐ ┌────┐     │        seç / sürükle / yerinde yazı      │ Clip Audio Color│
│◎ │ │canlı│ │canlı│    │                                          │ FX   Choices    │
│♪ │ └────┘ └────┘     ├──────────────────────────────────────────┤                 │
│◐ │                   │ bağlama duyarlı araç çubuğu              │                 │
│CC│                   │ Text · FX · V1 · A1 (timeline)           │                 │
│⑂ │                   │                                          │                 │
└──┴───────────────────┴──────────────────────────────────────────┴─────────────────┘
 ray 56
```

- **Sol ray** (V3.0 §6): Media, Templates, Text, Effects, Motion, Audio, Color, Captions, Interactive. Bir simgeye
  tıklanınca yalnızca o kütüphane açılır; aktif simgeye yeniden tıklamak paneli kapatır ve preview büyür. Ray
  CLAUDE.md §4'teki 260 px'e eklenir. Önerilen ölçü 56 + 260 px (karar 2).
- **Inspector**: seçili nesne için tek konu, sekmeler, **Basic / Advanced** (V3.0 §6: uzun tek panel yok).

| Seçim | Inspector |
|---|---|
| Hiçbir şey | Project: format, workspace, start scene, story summary |
| Klip kopyası | Clip · Audio · Color · Effects · Choices |
| Geçiş | Type (canlı kartlar) · Settings |
| Efekt şeridi | Intensity · Timing · Parameters |
| Overlay | Content · Style · Position · Timing |
| Sol raydaki aktif araç (ör. Color) | Seçili kopya için o aracın parametreleri |

- **Araç çubuğu** seçime göre değişir. Çift tık menüsü 4 komut + More ▸ düzenine iner (Split, Speed, Effects,
  Delete; More altında Trim, Color, Download Last Frame).

### 3.5 Modlar (V3.0 §5)

| | Easy | Creator | Professional |
|---|---|---|---|
| Orta alan | Büyük preview + **sahne kartları** (sıralanabilir şerit; aynı `sequence` verisi) | Sade timeline (V1, A1; Text / FX izleri içerik varsa) | Tam timeline, tüm izler, sayısal girişler |
| İşlemler | Medya değiştir, metin / müzik ekle (müzik 2A), tarz seç, sırala, export | Kesme / bölme, katmanlar, geçiş, altyazı, motion, efekt | Hassas zamanlama, renk, ses, animasyon, Story Flow, Choice Design Studio |
| Inspector | Yalnızca Basic | Basic, Advanced açılabilir | Varsayılan Advanced |

Mod bir tarayıcı tercihidir (localStorage'da ayrı anahtar). Easy'de kullanılmış ama görünmeyen bir ayar, panelde
"Advanced: 1 setting · Show" satırıyla görünür kalır. Kısayollar her modda çalışır.

### 3.6 Workspace'ler

| Workspace | Faz 1'de |
|---|---|
| Video | Bugünkü editör; Story Flow sekmesi gizli |
| Interactive | Story Flow + Choice Design görünür (V3.0 §6: "normal film düzenleyene dayatılmaz") |
| Presentation | Home'da "pilot" kartı; açınca ne geleceğini anlatan ekran. Gerçek iş akışı 2C'de |

Güvenlik kuralı: projede **en az bir seçim varsa** Story Flow sekmesi her workspace'te görünür. Var olan dallanma
hiçbir zaman gizlenmez.

### 3.7 Presentation Studio (2C ekran taslağı, keşif için)

```
├ Pages 260 ───────┬ Canvas ─────────────────────────────┬ Inspector ─────┤
│ ☑ 1 [sayfa]  6 s │  seçili sayfa (sahne) + üst katman  │ Page: duration │
│ ☑ 2 [sayfa]  6 s │  metin / medya / grafik             │ Crop · Fit     │
│ ☐ 3 [sayfa]      │                                     │ Animation      │
│ + Add PDF/photo  │  [◀ Prev] [Present ▶] [Next ▶]      │ Voice-over ●   │
└──────────────────┴─────────────────────────────────────┴────────────────┘
```

Sayfalar ortak sahne modeline eşlenir: her sayfa bir görsel sahne olur. Çıktılar: MP4, canlı sunum (tam ekran,
ileri / geri) ve seçimli sunum (mevcut Preview oynatıcısı). Seçim içeren bir sunum MP4'e aktarılırken rota açıkça
seçilir (V3.0 §4).

---

## 4. Kullanıcı akışları

| # | Akış | Adımlar | Kabul |
|---|---|---|---|
| A | Quick Trim | Home → Trim → dosya sürükle → tutamaklar → Preview → Save MP4 | Editör açılmaz; dosya kaydedilir; orijinal değişmez; Cancel çalışır |
| B | Merge | Quick Tools → Merge → 3 dosya → sürükleyerek sırala → Save | Çıktı süresi = toplam süre (±1 kare); ses senkronu korunur |
| C | Quick → Editor | Herhangi bir araç sonucu → Open in Editor | Sonucu içeren yeni proje açılır; reload sonrası medya geri gelir |
| D | Şablondan reklam (V3.0 §5) | Home → Commercial & Ads → şablon → Use Template → format seç → yer tutuculara medya → logo / metin → Export | Yer tutucular değişince kopya trimleri korunur; undo çalışır; export uzunluğu doğru |
| E | Easy → Pro | Easy'de sahne kartları → ince ayar gerekince mod değiştir | Seçim, oynatma kafası ve veri aynı kalır |
| F | Interactive | Create → Interactive Studio → import → Story Flow'da bağla → Choice Design → Preview | Bugünkü akış aynen çalışır (smoke senaryoları) |
| G | Efekt deneme | Klip seç → Effects → karta gel (geçici önizleme) → tıkla ya da sürükle → Ctrl+Z | Önizleme veriyi değiştirmez; uygulama tek undo adımı (V3.0 §6) |
| H | Sunum (2C) | Create → Presentation → PDF seç → sayfa seç / sırala / süre → metin / ses → Present ya da MP4 | 2C kabul testleri (§8.3) |

---

## 5. Quick Tools teknik keşfi

### 5.1 Ortak işlem servisi (`lib/jobs/`, V3.0 §10)

Quick Tools ve editör aynı servisi kullanır:
`runJob({ op, inputs, params, signal, onProgress }) → { blob, meta }`

- Aynı anda tek iş çalışır (bellek). İlerleme, iptal (`AbortSignal`) ve açık hata mesajları vardır.
- Sonuç bir Blob'dur: indirilir, ya da Open in Editor ile yeni projeye konur. Proje medyası `store/keep.ts` kopyası
  olarak saklanır.
- **Video işlemleri** mevcut render hattını kullanır. Proje store'una dokunmadan geçici bir `TimelineLayout`
  kurulur ve `exportMp4` çağrılır. Böylece Trim, Merge, Speed ve Story Merge bugünkü motorla, aynı kare
  hesaplarıyla çalışır.
- **Görsel işlemleri** Canvas 2D kullanır (`drawImage`, `toBlob`).
- **Ses işlemleri** `decodeAudioData` ile çözer. WAV kendi küçük kodlayıcımızla yazılır; M4A (AAC) WebCodecs
  `AudioEncoder` + `mp4-muxer` ile yazılır. Yalnızca ses içeren MP4'ün bu kütüphaneyle yazılabildiği keşifte test
  edilecek.

### 5.2 Mevcut export'a gereken ekler (render motoru değişmez; owner onayı gerekir)

Bugün `exportMp4` 1920×1080 ya da 1080×1920, 30 fps, 10 Mbit/s ve her zaman ses ile çalışıyor. Quick Tools için
**isteğe bağlı** seçenekler eklenir. Verilmedikleri sürece bugünkü sonuç birebir aynı kalır; bu, mevcut smoke testi
ve bir referans export karşılaştırmasıyla doğrulanır.

| Seçenek | Hangi araç |
|---|---|
| `size` (genişlik × yükseklik) | Resize, Rotate (90°'de boyutlar yer değiştirir), kaynağın kendi boyutunda çıktı |
| `videoBitrate` | Compress (yaklaşık boyut = bit hızı × süre; garanti verilmez) |
| `fps` | Convert |
| `audio: false` | Remove Audio |
| Kopya başına `transform` (crop, rotate, flip) | Crop, Rotate / Flip. Aynı alan V3.0 §10'daki ortak modelin "transform"u olur |

Kare çizimi (`computeFrame`, `transitionStyle`, `fxFrame`, GL geçişleri, overlay'ler) değişmez.

### 5.3 Araç tablosu (var / kısmen / yok)

Zorluk: S küçük, M orta, L büyük.

| Araç | Durum | Nasıl | Zorluk | Risk | Faz |
|---|---|---|---|---|---|
| Trim | Kısmen (editörde var) | Geçici layout + export | S | Yeniden kodlama süresi ≈ klip süresi | 1B |
| Split | Kısmen | İki ayrı export, ya da tek dosyada iki parça | S | — | 1B |
| Merge | Kısmen | Çok klipli layout | S | Farklı en-boy oranları letterbox ile | 1B |
| Story Merge (sahneleri düzleştir) | **Var** (Export) | Projeden: timeline sırası ya da seçilen rota | S–M | Rota seçimi yeni arayüz | 1B |
| Change Speed | Kısmen | Kopya hızı (0.5× / 1× / 2×) | S | Dosyada ses perdesi değişiyor (bilinen kısıt) | 1B |
| Remove Audio | Yok | `audio: false` | S | — | 1B |
| Crop, Rotate / Flip | Yok | `transform` | M | Export ve preview eşitliği testi | 1B (onayla) |
| Compress, Resize | Yok | `size`, `videoBitrate` | S–M | Sonuç boyutu tahmindir | 1B (onayla) |
| Convert Video → MP4 | Kısmen | WebM → MP4 export | S | — | 1B |
| Convert → WebM | Yok | WebM muxer gerekir (yeni bağımlılık) ya da `MediaRecorder` (gerçek zamanlı, kalite kontrolü zayıf) | M | Bağımlılık / lisans kararı | 2B |
| Video to GIF | Yok | Kendi GIF (LZW) kodlayıcımız, yaklaşık 200 satır; bağımlılık yok | M | Dosya boyutu, renk paleti | 2B |
| Video Frame to Image | **Var** (Download Last Frame) | `lib/frameGrab.ts` herhangi bir zamana genelleştirilir | S | — | 1B |
| Image Resize / Crop / Rotate / Compress / Convert | Yok | Canvas; PNG / JPEG / WebP çıktı (Edge / Chrome'da test) | S | Diğer tarayıcılarda WebP çıktısı test edilmeli | 1B |
| Extract Audio | Yok | WAV (kendi kodlayıcımız) / M4A | S–M | Yalnızca ses içeren M4A testi | 2B |
| Trim / Merge Audio, Volume, Fade | Yok | OfflineAudioContext (export'taki karıştırma mantığı) | M | — | 2B |
| MP3 çıktı | Yok | Bilinen JS kodlayıcıların lisansı (LAME tabanlı, LGPL) MIT/ISC politikasına uymaz | — | Önerilmez | — |
| PDF to Images / Video | Yok | PDF render kütüphanesi gerekir (§8.3) | L | Lisans + güvenlik | 2C |
| Slides to Video (PPTX) | Yok | MVP dışı (V3.0 §11). Öneri: önce PDF'e aktarılsın | — | — | sonrası |
| Toplu işlemler | Yok | İş kuyruğu + bellek kontrolü | M | Bellek | ileri faz |

### 5.4 Şablonlar için yer tutucu medya

Bugün medyası bulunamayan bir klip "offline" olur ve **Locate file** ile bağlanır. `relinkClip` farklı bir dosyada
kopya trimlerini yeniden sığdırıyor. Şablon yer tutucusu bu mekanizmayla kurulur:

- Klibe isteğe bağlı `placeholder: { label, suggestedDuration }` alanı eklenir. Kartta "Replace media" ve çizilmiş
  bir küçük resim gösterilir.
- Persist sürümü v10 kalır (isteğe bağlı alan); fikstür ve göç testi eklenir.
- Şablon tanımı sürümlü bir JSON olarak tutulur (V3.0 §10 "preset ve template engine"). Bundled örnek video yoktur.

### 5.5 Format matrisi (ilk sürüm; Edge / Chrome'da test edilerek yayınlanır)

| | Giriş | Çıkış |
|---|---|---|
| Video | MP4 (H.264 / AAC) ✓ test edildi · WebM (VP8 / VP9, Opus) — kabul ediliyor, test eklenecek · MOV / MKV / AVI / HEVC — **söz verilmez**, açıklanır | MP4 H.264 + AAC ✓ · WebM, GIF → 2B |
| Ses | Videodaki ses ✓ · MP3 / WAV / M4A dosyaları → tarayıcının çözebildiği ölçüde, test edilecek | WAV, M4A (AAC) → 2B |
| Görsel | PNG, JPEG, WebP, GIF (ilk kare) — test edilecek · HEIC desteklenmez, açıklanır | PNG, JPEG, WebP |
| PDF | 2C | Sayfa görseli (PNG), MP4 |

Desteklenmeyen bir format gizlenmez: araç sayfasında "This file type isn't supported yet" mesajı ve desteklenen
listesi gösterilir.

---

## 6. Faz 1A — teslimatlar, öncelik ve kabul testleri

| # | Teslimat | Öncelik | Zorluk | Kabul testi |
|---|---|---|---|---|
| 1A-0 | Temel bileşenler: Tabs, Card, Chip, SearchField, Popover menu, Badge; tercih store'u (mod, favoriler, son kullanılanlar; localStorage ayrı anahtar) | P0 | S | Birim: tercih okuma / yazma; smoke 15/15 değişmez |
| 1A-1 | **Home + My Projects** (Projects penceresinin işlevleri), arama, New Project, Create kartları, ilk açılış kuralı | P0 | M | Smoke: ilk açılışta Home; son proje açılır; rename / duplicate / delete / recovery / dosya işlemleri Home'dan çalışır; eski proje içe aktarma testi geçer |
| 1A-2 | Workspace'ler (Video / Interactive) + Story Flow görünürlük kuralı | P0 | S | Smoke: seçimi olan proje her workspace'te Story Flow'u gösterir; seçimsiz Video projesinde sekme yok |
| 1A-3 | **Bağlama duyarlı Inspector**: sekmeler, Basic / Advanced, `focusInspector` → sekme | P0 | M–L | Smoke: her seçim türünde doğru panel; In/Out ↔ tutamak iki yönlü bağ; mevcut testid'ler |
| 1A-4 | Bağlama duyarlı araç çubuğu, 4 + More menü | P1 | M | Smoke: Split / Delete / Download Last Frame / kısayollar |
| 1A-5 | **Sol ray** + kütüphane panelleri (mevcut özelliklerin yeni yerleri: Effects, Color presetleri, Text = overlay ekleme, Interactive = Choice styles + Studio); henüz içeriği olmayan kategoriler ne geleceğini açıklar | P1 | M | Smoke: her ray öğesi doğru paneli açar; aktif simgeye tıklamak paneli kapatır; preview büyür |
| 1A-6 | **Modlar**: Easy sahne kartları, Creator, Professional; "Advanced" satırı | P1 | M–L | Birim: özellik matrisi. Smoke: Easy'de sırala / sil / export; mod değişince veri baytı baytına aynı |
| 1A-7 | **Templates v1**: yer tutucu klipler, Replace media, 6 başlangıç şablonu (Personal, Commercial, Cinema, Social 9:16, Education & Interactive, Blank), Use Template | P1 | M | Birim: yer tutucu göçü / fikstür. Smoke: şablon → 2 yer tutucuyu değiştir → Preview → export kare sayısı |
| 1A-8 | Efekt kartlarında gerçek animasyon: seçili klibin karesi; aynı anda tek canlı kart; geçici önizleme | P2 | M | Smoke: hover veriyi değiştirmez; tek WebGL bağlamı; reduced motion'da statik kare |

Sıra: 1A-0 → 1A-1 → 1A-2 → 1A-3 → 1A-4 → 1A-5 → 1A-6 → 1A-7 → 1A-8.

## 7. Faz 1B — teslimatlar, öncelik ve kabul testleri

| # | Teslimat | Öncelik | Zorluk | Kabul testi |
|---|---|---|---|---|
| 1B-0 | İşlem servisi (`lib/jobs`), araç merkezi ve 4 adımlı araç sayfası kabuğu, ilerleme / iptal / hata, Open in Editor, format matrisi sayfası | P0 | M | Smoke: sahte bir iş iptal edilir, bellek bırakılır; Open in Editor yeni proje açar ve reload'da medya geri gelir |
| 1B-1 | Trim, Split, Merge, Change Speed, Convert to MP4, Story Merge | P0 | S–M | Smoke: üretilen klip test medyasında süre ±1 kare, çözünürlük, ses var / yok, orijinal Blob değişmedi |
| 1B-2 | Image Resize / Crop / Rotate / Compress / Convert + Video Frame to Image | P1 | S | Smoke: çıktı boyutu ve formatı (PNG / JPEG / WebP imzası) |
| 1B-3 | Export seçenekleri (`size`, `videoBitrate`, `fps`, `audio`) → Remove Audio, Compress, Resize | P1 (§5.2 onayıyla) | S–M | Referans export bugünküyle aynı (kare sayısı, boyut, codec); yeni seçeneklerde boyut / süre doğru |
| 1B-4 | `transform` → Crop, Rotate / Flip (editörde de kullanılabilir) | P2 (onayla) | M | Preview ↔ export referans kare karşılaştırması (T-8 ile) |

---

## 8. Faz 2A–2C keşif planı (geliştirme değil)

### 8.1 2A — özgün motion ve efekt kütüphanesi

- Hedef yaklaşık 30 parça (V3.0 §7):
  - 12 metin animasyonu: 13 mevcut seçim animasyonundan seçilir ve overlay'lere taşınır.
  - 6 hareket: Zoom In ve Shake var; Pop, Bounce, Slide, Pan eklenir.
  - 6 geçiş: 5 var + 1.
  - 6 sinematik görünüm: renk + grain + vignette + ışık birleşimleri.
- Keşif işleri:
  - Overlay metin animasyonlarının **canvas export'ta aynı kareyi** üretmesi. Bugün yalnızca DOM'da (seçim
    düğmeleri) çiziliyor; export için canvas karşılığı gerekiyor.
  - Efekt paketi meta şeması: sürüm, parametre şeması, katman türü, giriş / çıkış, render altyapısı, lisans.
  - Tarz paketleri (Luxury, Vintage, Cyberpunk, Documentary, Romantic, Dynamic): Apply to clip / selected scenes /
    project, parça parça seçim, elle yapılan ayarı ezmeme.
  - **Ses izi modeli** (müzik, ses kaydı): A2 izi, `getUserMedia` + `MediaRecorder` ile kayıt.
- Çıkış ölçütü: her efekt için preview ↔ export referans karesi testi.

### 8.2 2B — ek medya araçları

Keşif konuları: WebM çıktı (muxer bağımlılığı mı, `MediaRecorder` mı), GIF kodlayıcı, ses araçları, giriş format
matrisinin test medyasıyla doldurulması, büyük dosyada bellek davranışı.

### 8.3 2C — PDF sunum pilotu (ayrı küçük prototip)

- **Fotoğraf / görsel sahne modeli** gerekir: klip türü `image`, süre, pan / zoom. Bu persist v11 demektir ve
  fikstür + göç testi ister. Fotoğraf desteği Personal ve Commercial şablonları için de gerektiğinden, 2C'den önce
  ayrı bir paket olarak önerilir.
- **PDF render kütüphanesi:** tarayıcıda PDF sayfasını görsele çevirmenin gerçekçi yolu `pdf.js` (Mozilla,
  **Apache-2.0**). Çalışma zamanı bağımlılığı olacağı için §3 lisans politikasının dışında kalıyor ve **owner
  kararı gerektiriyor**. Seçenek karşılaştırması:

  | Seçenek | Lisans | Değerlendirme |
  |---|---|---|
  | pdf.js | Apache-2.0 | Olgun ve yaygın; NOTICE ile dağıtılabilir; lazy chunk |
  | MuPDF (WASM) | AGPL | Yasak |
  | PDFium (WASM) | BSD / Apache | Derleme ve boyut maliyeti yüksek |
  | Kendi render'ımız | — | Gerçekçi değil |

- **Güvenlik:**
  - PDF içi JavaScript ve form betikleri çalıştırılmaz; `pdf.js`'in font işleme yolunda `isEvalSupported`
    kapatılır.
  - Kütüphanenin güncel sürümü kullanılır; `pdf.js`'te 2024'te düzeltilmiş bir kod çalıştırma açığı vardı.
  - Sayfa ve boyut sınırı uygulanır; render bir Worker'da yapılır.
- **Prototip kabulü:** 3 örnek PDF (metin, görsel ağırlıklı, büyük) için sayfa sadakati, render süresi ve bellek;
  10 sayfalık sunumdan MP4 (sahne süreleri doğru).

---

## 9. Kalan Faz 0 ölçümleri

| Ölçüm | Plan | İhtiyaç |
|---|---|---|
| M-2 gerçek medya | Reklam, sinematik ve kişisel örneklerle import, oynatma (düşen kare), scrub, 30 s ve 2 dk export süresi | Owner'dan örnek dosyalar |
| M-3 bellek | Smoke'a ek: `--js-flags=--expose-gc` ile 3 ardışık export sonrası heap; büyüme eşiği | — |
| T-8 preview ↔ export | Aynı zamanlardaki 5 referans kare: monitör hesabı ve export dosyasından çözülen kare; piksel farkı (PSNR) eşiği | — |

M-3 ve T-8, 1A-0 ile birlikte yapılabilir; 1B-3 ve 1B-4'ün kabulü bunlara dayanıyor.

---

## 10. Korunan çekirdek ve regresyon kuralları

- Timeline, preview / export, Story Flow, Choice Design, medya bağlantıları, proje listesi, kurtarma, eski proje
  uyumluluğu ve testler korunur (V3.0 §12).
- Persist v10 Faz 1 boyunca değişmez. Yalnızca isteğe bağlı alanlar eklenir (`category`, `placeholder`). Fotoğraf
  sahnesi (v11) ayrı onayla.
- Mevcut 75 birim testi ve 15 smoke senaryosu her teslimatta geçer. Yeni akışların her biri ayrı test edilir
  (V3.0 §12).
- Faz 1'de yeni çalışma zamanı bağımlılığı yoktur. `pdf.js` ya da bir WebM muxer ancak owner kararıyla, 2B / 2C'de
  gelir.
- AI çağrısı, bulut hizmeti, ödeme ve deploy yoktur.
- Her teslimat ayrı dalda yapılır, ayrı onaylanır ve onaysız commit yapılmaz.

---

## 11. Owner kararları — onaylandı (23 Aralık 2026)

Owner 11 kararı önerilen yönde onayladı. Karar 6'da öneri olarak ilk sürüm yalnızca yer tutuculu şablonlarla başlar;
owner özgün örnek medya sağlarsa oynatılabilir örnek ve örnek çıktı eklenir. Ek talep: üretim arayüzünden önce Home,
Quick Tools, Video Editor, Presentation Studio, Inspector ve Library için tıklanabilir görsel prototip; Home'da son
projeye dönüş, editörde hızlı proje erişimi.


1. **Açılış ekranı.** CLAUDE.md §5.1 "Editor'de boş durumla açılır" diyor. Öneri: ilk açılışta ve proje yokken
   Home, aksi halde son proje.
2. **Sol ray yerleşimi.** CLAUDE.md §4 sol paneli 260 px olarak sabitliyor. Öneri: 56 px ray + kapatılabilen
   260 px panel. CLAUDE.md §4 buna göre güncellenir.
3. **Ürün adı ve kapsam.** Arayüzde "Creative Studio" adı ve fotoğraf / PDF / ses kapsamı CLAUDE.md'ye işlensin mi?
   Bugün CLAUDE.md ürünü yalnızca `.mp4` / `.webm` video editörü olarak tanımlıyor.
4. **Export ekleri (§5.2).** İsteğe bağlı boyut, bit hızı, fps, ses kapama ve kopya `transform`u. Kare çizimi
   değişmiyor, ama Faz 0'da konan "render motorunu değiştirme" kuralının bu ekleri kapsamadığı açıkça onaylanmalı.
5. **Faz 1B araç listesi.** Öneri: Trim, Split, Merge, Speed, Convert to MP4, Story Merge, görsel araçları,
   Frame to Image (P0 / P1); Compress, Resize, Remove Audio, Crop, Rotate karar 4'e bağlı.
6. **Şablon örnek medyası.** Oynatılabilir örnek ve örnek çıktı için lisanslı medya gerekiyor. Seçenekler: owner'ın
   sağladığı özgün medya · uygulamanın kendi ürettiği soyut hareketli örnekler · ilk sürümde yalnızca yer tutuculu
   şablon.
7. **Fotoğraf sahnesi (persist v11).** Personal / Commercial şablonları ve 2C için gerekli. 1A sonrasında ayrı paket
   olarak planlansın mı?
8. **Free / Pro rozetleri.** Ödeme altyapısı yokken öneri: rozet bileşeni hazır olsun ama gösterilmesin; fiyat
   kararıyla açılsın.
9. **Varsayılan mod.** Öneri: Creator, ilk açılışta seçim sorulsun.
10. **PDF kütüphanesi (2C keşfi).** `pdf.js` (Apache-2.0) için yalnızca prototip dalında deneme izni.
11. **Belge temizliği.** `docs/` içindeki V2.0 belgesi silinmiş; V3.0 henüz git'te değil. Bu iki değişiklik bir
    sonraki onaylı commit'e alınsın mı?

Onaydan sonra 1A-0 ile başlanır. İstenirse geliştirmeden önce Home, Quick Tools araç sayfası ve workspace için
tıklanabilir statik tasarımlar ayrı bir dosyada hazırlanabilir.
