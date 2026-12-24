# Creative Studio — Açık kaynak teknik denetimi ve ilk 10 animasyon planı

Sürüm 1.0 — 23 Aralık 2026 — Taslak, owner onayı bekliyor

Bu belge iki şey sunar: (1) sekiz açık kaynak projenin hangi tekniklerinin bizim Canvas / WebGL render motorumuza
uyarlanabileceği ve dosya bazında lisans durumu; (2) ilk 10 yüksek kaliteli animasyonun geliştirme planı.
Kurulum, kod değişikliği, commit, push ya da deploy yapılmadı. Depolar yalnızca okumak için geçici klasöre sığ
(`--depth 1`) klonlandı; hiçbiri derlenmedi ya da çalıştırılmadı.

Dosya dosya ayrıntı: `.claude/skills/creative-studio-motion/references/technique-sources.md`.
Kurallar: `.claude/skills/creative-studio-motion/SKILL.md`.

---

## 1. Temel ilke

Kütüphane kurmuyoruz, **teknik** alıyoruz. Motorumuzun üç parçası değişmeden kalır:

- `src/lib/fx.ts`: her efekt **zamanın saf fonksiyonu** (`fxFrame`, `glPasses`). Oynatma, scrub, Preview ve export
  aynı kareyi bu sayede üretir.
- `src/lib/gl/stage.ts`: tek paylaşılan WebGL 1 bağlamı, gerektiğinde yüklenen ayrı parça (lazy chunk).
- `src/lib/export/exporter.ts`: 30 fps, her kare için seek, her katmanı canvas'a yeniden çizer.

Bu yüzden rAF saatiyle çalışan hiçbir motor (anime.js, tween.js, framer-motion, lottie-web) export'a giren katmanda
kullanılamaz. Önceki çıktı karesini okuyan teknikler de (afterimage, birikimli bulanıklık) kullanılamaz, çünkü seek
edilen kare geçmişe bağlı olur.

## 2. Denetim özeti

| Proje | Depo lisansı | Ne alınır (teknik) | Ne alınmaz / dikkat |
|---|---|---|---|
| **Motion AI Kit** | Kök dizinde LICENSE yok; yalnız `package.json` içinde MIT | Performans ve tasarım ilkeleri (kendi cümlelerimizle, skill'e işlendi) | Kurulmaz, ayrıntı §3 |
| **gl-transitions** | MIT; her dosyanın başlığında kendi lisansı | Spec v1 (iki doku + progress); `WhipPan`, `LightStreaks`, `LensFlare`, `SpeedLines`, `ParallaxPush` (gre, MIT, üst kaynak yok) | 501 dosyadan 2'si BSD (`InvertedPageCurl`, `StereoViewer`) → hariç. Kaynağı Shadertoy / gist / blog olanlar (`BurnThrough`, `PerlinDissolve`, `TangentMotionBlur`, `GlitchMemories`, `LuminanceMelt` …) doğrulanmadan alınmaz |
| **pixi-filters** | MIT (mevcut 5 port aynı commit'ten) | old-film, kawase-blur, rgb-split, glitch dilimleri, color-map (LUT), tilt-shift (glfx.js, MIT) | `simplex-noise` (Shadertoy kaynaklı); godray'in `perlin.frag` dosyası MIT başlığı silinmiş webgl-noise → kendi gürültümüzü yazarız |
| **anime.js** | MIT | Metni harf / kelime / satıra bölme, scramble, tohumlu "irregular" adımlar, stagger sıraları | `eases/parser.js` Penner'den uyarlama (BSD-3), `spring` WebKit'ten (BSD) → kopyalanmaz, kendimiz yazarız |
| **motion-canvas** | MIT | "Her şey sahne zamanının fonksiyonu" modeli (bizimkiyle aynı), `map` / `remap`, sahne geçişleri | `timingFunctions.ts` "easings.net'ten alındı" diyor; easings.net deposu **GPL-3.0** → kopyalanmaz. Spring adım adım simülasyon → seek için uygun değil |
| **tween.js** | MIT | In / Out / InOut grupları, Catmull-Rom ve Bézier yol enterpolasyonu (ders kitabı matematiği) | Easing kodu Penner tabanlı (BSD-3) → kopyalanmaz |
| **three.js** | MIT | Yalnız GLSL tekniği: `FilmShader`, `HalftoneShader`, `LuminosityHighPassShader`, `ColorCorrectionShader`, `HueSaturation`, tilt-shift | three import edilmez. FXAA (NVIDIA), BleachBypass (NVIDIA kütüphanesi), Bokeh (blog), DigitalGlitch (unity), Vignette (lisansı doğrulanmadı) alınmaz. `AfterimageShader` bir önceki kareyi okur → yasak |
| **lottie-web** | MIT (son commit Kasım 2024) | Bézier teğetli keyframe + "hold" key modeli, BezierEaser çözücü (MIT, gre), trim path, track matte, tohumlu rastgelelik | Oynatıcı paketlenmez (~250 KB+, After Effects ifadeleri için `eval`). Lottie JSON içe aktarma ayrı bir ürün kararı |

**Kaynak zinciri kuralı:** Depo MIT olsa bile alınacak dosyanın başlık lisansı ve belirttiği üst kaynak ("ported
from", "based on", Shadertoy, gist) da MIT / ISC olmalı. Easing ve spring matematiği her zaman sıfırdan yazılır.

## 3. Motion AI Kit'in ücretsiz Claude Code skill'i

- **Ne olduğu:** `plugins/motion/skills/motion/SKILL.md` bir yönlendiricidir. Gerçek skill'leri barındırılan MCP
  sunucusundan (`https://mcp.motion.dev`) okutur. `npx motion-ai` bu MCP ayarını ajanın yapılandırmasına yazar.
  Ücretsiz skill'lerin kaynağı `skills/` klasöründe (animate, css-spring, docs, transition-preview,
  performance-audit, upgrade, add-component).
- **Öneri: kurulmasın.**
  1. Her oturuma harici bir ağ hizmeti ekler.
  2. `upgrade/SKILL.md` adım 4, `framer-motion` importlarını `motion/react` ile değiştirip `framer-motion`'ı
     kaldırmayı söylüyor. Bu CLAUDE.md'ye aykırı.
  3. Performans denetimi (MotionScore), görsel geçiş editörü ve örnek kaynak kodları Motion+ (ücretli).
  4. DOM / React arayüz animasyonu için yazılmış; kare kare video render'ı onun konusu değil.
  5. Skill metinlerinin kendi lisans dosyası yok. Metin kopyalanmaz, yalnız fikir alınır.
- **Değerli kısımlar** skill'e kendi cümlelerimizle işlendi: transform / opacity / clip-path / filter tercih edilir;
  kare başına çalışan kodda nesne oluşturulmaz, `Object.entries` kullanılmaz, döngü olarak `for` yazılır; arayüz
  hareketi 150–300 ms sürer; her animasyon bir durum değişimini, ilişkiyi ya da geri bildirimi gösterir; ciddi
  bağlamda overshoot kullanılmaz.
- Projede zaten secondsky kaynaklı `motion` skill'i var (yalnız framer-motion API başvurusu). Bu yeterli.

## 4. Onay gerektiren mimari kararlar

| # | Karar | Neden | Etki |
|---|---|---|---|
| K-1 | **Bilinmeyen efekt türü koruması.** Yüklemede `FX_LIBRARY`'de olmayan `fx.kind` atlanır (proje verisinde korunur, çizilmez, Inspector'da "Unavailable effect" görünür) | Bugün `FX_LIBRARY[e.kind]` korumasız okunuyor. Yeni bir efekt türüyle kaydedilen v10 projeyi açan eski sürüm çöker | Küçük; ilk yeni efekt türünden önce |
| K-2 | **`src/lib/ease.ts`**: cubic-Bézier çözücü, kapalı form spring, outExpo / outBack ve diğerleri. Kendi kodumuz, birim testli | fx.ts, sequence.ts ve exporter'daki dağınık `easeInOut` / `smoothstep` tek kaynağa iner | Küçük; render sonucu değişmez (mevcut eğriler aynen korunur) |
| K-3 | **T-8 parite testi**: sabit bir test projesinde 5 zaman noktası; monitörün hesapladığı kare ile export MP4'ünden çözülen kare karşılaştırılır (PSNR). Smoke testine eklenir, bağımlılık yok | V3.0 §7 kalite kapısı, Faz 1 plan §9 | Orta; her animasyonun kabulü buna dayanır |
| K-4 | **Overlay animasyon hattı**: `Overlay.animation?: { in, out, duration }` isteğe bağlı alanı (v10 kalır, `offsetX` örneğindeki gibi). Tek saf `overlayFrame(o, t)` fonksiyonunu hem `OverlayLayer` hem `exporter.drawOverlays` kullanır | Bugün overlay'ler statik; export'a girecek metin animasyonu ancak bu yolla eşit kalır | Orta |
| K-5 | **Shader geçiş katmanı**: `stage.ts` içine iki dokulu `renderTransition()`; monitör ve exporter aynı GLSL'i çalıştırır; WebGL yoksa CSS karşılığı kullanılır | gl-transitions tekniği iki kareyi tek shader'da ister. Bugünkü geçişler iki `<video>` üzerinde CSS | Orta–büyük; Faz 0'daki "render motorunu değiştirme" kuralına ek, açık onay gerekir |

## 5. İlk 10 animasyon

Dağılım V3.0 §7 hedefiyle uyumlu (12 metin / 6 hareket / 6 geçiş / 6 görünüm): **3 kamera hareketi, 3 sinematik
görünüm, 2 geçiş, 2 metin animasyonu.** UI adları İngilizce (CLAUDE.md §2).

| # | Ad | Tür | Teknik | Kaynak ve lisans | Motor | Efor | Tarz paketi |
|---|---|---|---|---|---|---|---|
| 1 | **Slow Push** | Kamera | `fxFrame` transform: scale 1 → 1,08 (In) ya da 1,08 → 1 (Out), cubic-Bézier (0.45, 0, 0.2, 1) | Kendi kodumuz | Değişmez | S | Luxury, Documentary |
| 2 | **Ken Burns** | Kamera | scale 1,04 → 1,12 + 8 yönlü kaydırma (%0–6), easeInOut; kenar boşluğu otomatik kapanır | Kendi kodumuz | Değişmez | S | Romantic, Vintage |
| 3 | **Crash Zoom** | Kamera | İlk %22'de outExpo ile scale 1 → 1,35, ardından küçük spring oturması (bounce 0,15); ilk %30'da zoom-blur geçişi (bell) | Kendi kodumuz + mevcut pixi zoom-blur portu (MIT, bildirimde kayıtlı) | Küçük: bir efekt hem CSS transform hem GL pass üretebilmeli (`FxDef` bayrağı) | M | Dynamic |
| 4 | **Vintage Film** | Görünüm (GL) | Sıcak sepya tonu, 24 adım/s gate weave (dikey titreme), parlaklık flicker'ı, çizik ve toz, vinyet | pixi `old-film.frag` (MIT, üst kaynak yok) + kendi gate weave'imiz | Değişmez (tek dokulu pass) | M | Vintage |
| 5 | **Light Leak** | Görünüm (GL) | Kenarlardan süzülen, tohumlu, sıcak renkli ışık sızıntıları; screen karışımı; yoğunluk ve renk ayarı | Kendi GLSL'imiz (FilmBurn'ün sigmoid fikrinden esinli, kod alınmaz) | Değişmez | M | Romantic, Vintage, Luxury |
| 6 | **Split Tone** | Görünüm (GL) | Luma'ya göre gölgelere bir renk, parlak alanlara başka bir renk (ör. teal / amber), denge ve yumuşak vinyet | Kendi kodumuz (ders kitabı renk matematiği) | Değişmez | S–M | Cinema, Cyberpunk, Luxury |
| 7 | **Mask Reveal** | Metin (overlay) | Her satır taban çizgisi maskesinin arkasından yükselir (outCubic 600 ms, satır arası 80 ms); çıkış ters yönde (inCubic) | Kendi kodumuz | K-4 | M | Documentary, Luxury |
| 8 | **Word Slam** | Metin (overlay) | Her kelime scale 1,6 → 1 (spring bounce 0,25), blur 6 px → 0, opaklık; satırda kısa geri tepme; kelime arası 90 ms | Kendi kodumuz (mevcut seçim Slam animasyonunun overlay'deki karşılığı) | K-4 | M | Dynamic, Cyberpunk |
| 9 | **Whip Pan** | Geçiş (GL) | Hıza bağlı 24 örnekli hareket bulanıklığı, dikiş çizgisinde kesme, 4 yön | gl-transitions `WhipPan.glsl` (Author: gre, License: MIT, üst kaynak yok), commit 938f483 | K-5 | M | Dynamic, Social |
| 10 | **Light Streaks** | Geçiş (GL) | Parlak alanlar yatay / dikey lens çizgilerine uzar, tepe noktasında gelen görüntüye geçilir, çizgiler geri çekilir | gl-transitions `LightStreaks.glsl` (Author: gre, License: MIT), commit 938f483 | K-5 | M | Cyberpunk, Luxury |

Bu listeye girmeyen ama denetimden geçen adaylar: `LensFlare`, `SpeedLines`, `ParallaxPush` (gl-transitions, gre,
MIT), pixi `kawase-blur` tabanlı Defocus, pixi `color-map` ile prosedürel LUT görünümleri, three `HalftoneShader`.

### 5.1 Her animasyonun ortak paketi

V3.0 §7'deki efekt kartı standardına göre her animasyon şunlarla gelir:

- `FxDef` (ya da `TransitionKind` / overlay animasyonu): ad, ipucu, varsayılan süre, parametre şeması. Varsayılan
  değerler ayar yapmadan bitmiş görünmeli.
- Kütüphane kartında gerçek, döngülü önizleme (hover / focus). Thumbnail'da ve reduced motion açıkken döngü yok.
- Inspector: Intensity, Start, Duration ve en fazla 2–3 kendi ayarı (Basic). Gerisi Advanced'e.
- Teknik kayıt: sürüm, katman türü, render altyapısı (css / gl), giriş / çıkış süresi, lisans satırı.

### 5.2 Kabul ölçütleri (her animasyon için)

1. **Saflık:** aynı `u` aynı sonucu verir. Aralık dışında görüntüye dokunulmaz. Intensity 0 orijinal görüntüdür.
   Başta ve sonda sıçrama olmaz (`fx.test.ts` / `sequence.test.ts`).
2. **Parite (T-8):** 5 referans karede monitör ile export arasındaki PSNR eşiğin üstünde. *Öneri:* önce mevcut
   efektlerle bir taban ölçümü yapılır; eşik bu tabana göre konur (başlangıç önerisi ≥ 35 dB, H.264 10 Mbps).
3. **Oranlar:** 16:9 ve 9:16 kontrol edilir; önemli bir öğe kadrajdan ya da güvenli alandan çıkmaz.
4. **Performans (öneri, M-2 ölçümüyle kalibre edilir):** referans makinede 1080p kaynakla monitör ≥ 50 fps; GL pass
   1280 px'te ≤ 4 ms/kare; efekt süresince export süresi ≤ %25 artar; export'ta kare başına sızıntı yok
   (`VideoFrame.close()`).
5. **Geri alma:** uygulama ve ayar değişikliği tek undo adımıdır.
6. **Eski projeler:** mevcut 75 birim testi ve 15 smoke senaryosu geçer. Yeni alanlar isteğe bağlıdır, persist v10
   kalır.
7. **Lisans:** port edilen her dosya `THIRD_PARTY_NOTICES.md` dosyasında commit ile kayıtlı ve kodda `/*!` başlığı
   var. `npm run licenses` geçer.

## 6. Sıra

| Dalga | İçerik | Ön koşul |
|---|---|---|
| 0 — Temel | K-1 koruma, K-2 `ease.ts`, K-3 T-8 parite testi (mevcut efektlerle taban ölçümü) | K-1 için owner kararı |
| 1 — Motor değişmeden | 1 Slow Push, 2 Ken Burns, 6 Split Tone, 4 Vintage Film, 5 Light Leak, 3 Crash Zoom | Dalga 0 |
| 2 — Overlay metni | K-4 hattı, 7 Mask Reveal, 8 Word Slam | K-4 onayı |
| 3 — Shader geçişleri | K-5 katmanı, 9 Whip Pan, 10 Light Streaks | K-5 onayı |

Her dalga ayrı dalda yapılır ve ayrı onaylanır. Bir dalga kabul ölçütlerini geçmeden katalog büyütülmez.

### 6.1 Dalga 0 — T-8 taban ölçümü (23 Aralık 2026, owner onaylı kayıt)

**Durum:** taban ölçümü yapıldı. **Eşik kilitlenmedi:** 35 dB önerisi, kare zamanlaması düzeltmesinden sonra
değerlendirilecek.

**Betik:** `node scripts/t8-baseline.mjs [url] [çıktı klasörü]`. Paketsiz; smoke testiyle aynı CDP yöntemini
kullanıyor ve `npm run dev` gerektiriyor. Çıktılar varsayılan olarak sistemin geçici klasörüne yazılıyor:
`baseline.json` ve kare çiftleri.

**Sabit test projesi:**
- İki ayrıntılı üretilmiş klip (gradyan, ızgara, hareketli disk, metin): 1280×720, 30 fps, H.264 8 Mbps, 5 s.
- 1. klipte zoomIn (0–4.5 s) ve Cinematic renk.
- 1 s crossfade.
- 2. klipte bloom (WebGL, 1.5–4 s).
- Bir başlık overlay'i (0.5–7 s).
- Toplam 9 s.

**Export:** uygulamanın `exportMp4` fonksiyonu, 1920×1080, 270 kare.

**Karşılaştırma:**
- Editör monitörünün ekran görüntüsü, MP4'ten çözülen kareyle karşılaştırılıyor.
- Boyut 848×477; RGB PSNR; köşelerdeki 8 px yuvarlatma hariç.
- İki taraf da karenin ortasından örnekleniyor (`f/30 + 1/60`).

| Nokta | Kare | HEAD `9ff40b6` (dB) | Çalışma ağacı (dB) |
|---|---|---|---|
| zoom başı + başlık | 15 | 24.9–27.7 | 27.7–28.1 |
| zoom ortası + renk | 75 | 24.7 | 24.7–27.7 |
| crossfade ortası | 135 | 28.1–30.4 | 28.4–29.3 |
| bloom ortası (WebGL) | 203 | 30.2 | 30.2–30.7 |
| efektsiz son | 260 | 30.2 | 30.2 |
| **en düşük / ortalama** | | **24.7 / 28.1–29.0** | **24.7–27.7 / 28.4–29.0** |

Aralıklar, aynı noktanın ayrı çalıştırmalarda verdiği değerler. Ölçüm deterministik değil; nedeni aşağıdaki teşhis.
Çalışma ağacı ölçümü, commit edilmemiş K-1 / `ease.ts` / Dalga 1 değişikliklerini içeriyor; ölçüm sırasında K-4
üzerinde de çalışılıyordu. Tekrarlanabilir referans HEAD sütunudur.

**Teşhis: sapmanın ana nedeni codec değil, export'un kare zamanlaması.**
- **Yöntemin tabanı.** Kaynak klip aynı yöntemle çözülüp monitörle karşılaştırıldığında 52.3 dB veriyor. Ekran
  görüntüsü ve ölçekleme kaynaklı kayıp ihmal edilebilir.
- **Kayma.** Efektsiz son karede monitör kaynak kare 140'ı, export 139'u gösteriyor. Export'u 2 kare ileriden
  çözünce uyum 45.9 dB'e çıkıyor.
- **Tekrarlanan kareler.** Export'un 270 karesinden 21–25'i bir önceki kareyle aynı, yaklaşık her 3 karede bir.
- **Neden (testle doğrulandı).** `exporter.ts` kaynağı tam kare sınırına (`f/30`) seek ediyor. Kaynak kare zaman
  damgaları mikrosaniyeye yuvarlanmış durumda (`round(f · 10⁶ / 30)`). Yukarı yuvarlanan karelerde (`f mod 3 = 2`,
  ör. 4.666667 s) seek bir önceki kareyi getiriyor.
  - Ölçüm: 59 karenin 18–34'ünde yanlış kare; her çalıştırmada `f mod 3 = 2` olan 16 kare (≈ 20 karenin 16'sı)
    sabit, gerisi çalıştırmaya göre değişiyor (başsız tarayıcıda seek gürültüsü).
  - Seek sonrası bazen eski kare çizildiği de görülüyor; bu kısım doğrulanmadı.
- **Etki.** Gerçek telefon görüntülerinde zaman damgası ölçeği farklı olabileceği için aynı sınır sorunu orada da
  beklenir.

**Owner kararları (23 Aralık 2026):**
1. Kare zamanlaması düzeltmesi (yarım kare ofsetiyle örnekleme ya da `requestVideoFrameCallback`), 35 dB eşiği
   kilitlenmeden önce **ayrı bir paket olarak (Stage 6 kapsamında)** yapılacak.
   - Render motoruna dokunduğu için ayrı onay gerekiyor.
   - `src/` üzerindeki K-4 (overlay animasyonu) çalışması çakışmadan bitene kadar bekleyecek.
   - Düzeltmeden sonra T-8 yeniden ölçülecek ve eşik ona göre konacak. Tarama ölçümüne göre efektsiz karelerde
     ≈ 45 dB bekleniyor (tahmin).
   - **Stage 6 planı onaylandı (23 Aralık 2026):**
     - Ortak saf fonksiyon `sampleTime(item, t)` = `localTime + 1 ms`, sınırlar In / Out − 1 ms (`sequence.ts`).
     - Hem exporter hem durdurulmuş monitör seek'i (`SequenceVideo.tsx`) bunu kullanacak. Oynatma yolu
       değişmeyecek.
     - `requestVideoFrameCallback` yalnızca DOM'a bağlı olmayan `<video>`'da tetikleniyorsa ve export süresini
       en fazla %10 uzatıyorsa kalacak; yoksa yalnızca +1 ms ofset kalacak.
     - Başlama koşulu: Stage 5 (K-5) bitip onaylanmış olmalı.
     - Kabul: 3× T-8; `repeats` 0; `scan`'de en iyi eşleşme k = 0.
2. `stage.ts` kare başına bellek ayırma düzeltmesi (`[...passes]`, `Object.entries(pass.u)`) çalışma ağacında
   doğrulandı. Uniform konumları program başına önbellekte.
3. Light Streaks'teki noktalı / gürültülü görünüm Dalga 3'te (K-5) Pack-02'deki lens flare / ışık çizgisi
   varlıklarıyla birlikte yeniden incelenecek.

### 6.2 Stage 6 — Export kare zamanlaması düzeltmesi ve parite ölçümü (23 Aralık 2026, owner onaylı, commit `24275fb`)

**Değişiklik:**
- `sequence.ts`: `SAMPLE_EPSILON = 0.001` ve `sampleTime(item, t)` eklendi. Değer `localTime + 1 ms`, sınırlar
  In / Out − 1 ms.
- Exporter'ın iki seek'i (normal yol ve shader geçişi) bunu kullanıyor.
- `SequenceVideo` durdurulmuşken de bunu kullanıyor; tolerans 0.03 s'den 0.004 s'ye indi (bir kaynak karesinin
  altı). Oynatma yolu değişmedi.
- 3 yeni birim testi eklendi (toplam 253).
- `requestVideoFrameCallback` eklenmedi. DOM'a bağlı olmayan `<video>`'da seek sonrası 88 denemenin yalnızca
  31'inde tetiklendi ve seek başına süreyi 6.3 ms'den 81.6 ms'ye çıkardı. İki koşul da sağlanmadı.

**T-8 (temel proje, 3 çalıştırma, öncesi = Stage 5 sonu):**

| Nokta | Öncesi (dB) | Sonrası (dB) | Sonrası psnrY / psnrLow |
|---|---|---|---|
| zoom başı + başlık | 25.0–28.1 | 28.06 | 28.2 / 34.0 |
| zoom ortası + renk | 24.9–28.1 | 28.05 | 28.1 / 32.9 |
| crossfade ortası | 29.6 | 31.10 | 31.3 / 36.3 |
| bloom ortası (WebGL) | 30.7 | 32.30 | 32.9 / 37.1 |
| efektsiz son | 30.15 | **45.89** | 47.8 / 45.9 |
| `repeats` (270 kare) | 22 / 25 / 23 | **0 / 0 / 0** | |
| `scan` en iyi k | +1 / +2 | **0 (tüm noktalar)** | |

- **Kararlılık:** 3 çalıştırmanın sonuçları birebir aynı. Öncesinde çalıştırmadan çalıştırmaya değişiyordu.
- **Export süresi:** bu projede yaklaşık 9.0 s'den yaklaşık 4.8 s'ye indi.
- **Monitör tam kare sınırında (`f/30`):** düzeltmeden sonra tüm noktalarda en iyi eşleşme k = 0 (29.4 / 29.4 /
  31.2 / 32.3 / 45.9 dB). Öncesinde bloom noktası 19.4 dB'e düşüyordu.

**Ek vakalar** (`T8_CASE`; aynı 5 kare, değişen nokta efekt noktası):

| Vaka | Efekt noktası psnr / psnrY / psnrLow | Not |
|---|---|---|
| `vintage` (Vintage Film, WebGL) | 27.3 / 27.5 / 34.5 | En iyi k = 0. Shader'ın kendi grain'i piksel düzeyinde codec'te kayboluyor |
| `grain` (Film Grain) | **14.4 / 14.6 / 19.6** | **Önceden var olan parite hatası** (aşağıda) |
| `chroma` (doygun kırmızı başlık) | 31.8–32.4 / **39.5–42.8** / 35.1–35.9 | Kayıp yalnızca renkte: H.264 4:2:0 renk alt örneklemesi |

**Bulunan, Stage 6 kapsamı dışında kalan iki sorun:**
1. **Film Grain monitör ↔ export uyumsuz (HEAD'de de var).**
   - `FxLayers.tsx`, grain dokusunu ekran pikseliyle boyutluyor (`128 × size px`, konum da ölçeksiz).
   - `compositor.ts` ise kareye göre ölçekliyor (`× W/1280`).
   - Monitörde grain yaklaşık 1.5× iri ve çok daha sert görünüyor.
   - Düzeltme: monitör tarafını kare genişliğine göre ölçeklemek (`× frameW/1280`). Ayrı paket olarak önerildi.
2. **Telefonda dikey shader tuvali çok büyük.**
   - `GlTransitionCanvas` ve `GlCanvas` yalnızca genişliği 1280 ile sınırlıyor.
   - 9:16 bir Preview, DPR 3'lük bir telefonda 1170×2080 (2.43 Mpx) çiziliyor.
   - Ölçülen süreler (Intel Iris Xe, ANGLE/D3D11):

     | Boyut | Ortalama | p95 | CPU 4× yavaşlatılmış (ort.) |
     |---|---|---|---|
     | 1280×720 / 720×1280 | 5.2–6.7 ms | ≤ 7.2 ms | ≤ 8.2 ms |
     | 1170×2080 | 12.8–15.9 ms | 15.1–24.6 ms | 15.6–17.6 ms |

   - Düzeltme önerisi: uzun kenarı (ya da piksel sayısını, ≤ 0.92 Mpx) sınırlamak.
   - Ölçüm başsız tarayıcıda yapıldı; gerçek telefonda doğrulanmadı.

**Eşikler** (owner tarafından kabul edildi, 23 Aralık 2026; ölçülen en düşük değerin ~1–3 dB altı):
- Efektsiz kare: `psnr ≥ 40`.
- Kamera / geçiş / WebGL efektli kare: `psnrLow ≥ 32` (ölçülen 32.9–37.1). Tam PSNR, ince ayrıntılı yeniden
  örnekleme farkı yüzünden 28–32 dB'de kalıyor; bu bir zamanlama hatası değil.
- Doygun renkli metin içeren kare: `psnr` yerine `psnrY` ile aynı kademe.
- Grain içeren kare: Film Grain düzeltilene kadar PSNR kapısı yok, yalnızca `repeats` ve `scan`. Vintage Film:
  `psnrLow ≥ 32`.
- Her vakada: `repeats = 0` ve `scan` en iyi k = 0.
- 35 dB tek eşik olarak efektli karelerde tam PSNR için tutmuyor. `psnrLow` için ise vintage ve zoom'da tutuyor.

### 6.3 Stage 6 takip paketi — Film Grain paritesi ve telefon tuval sınırı (23 Aralık 2026, commit edilmedi)

**Film Grain:** iki ayrı hata vardı; ikisi de HEAD'de de mevcuttu.
1. **Boyut:** `fxFrame` artık grain dokusunun boyutunu ve kaymasını, kendisine verilen kare genişliğinin pikselleri
   cinsinden veriyor (1280 px'lik karede `128 × size`). `FxLayers` ve `compositor` aynı sayıları kullanıyor;
   compositor'daki ayrı `× W/1280` ölçeği kaldırıldı.
2. **Karışım (asıl neden):** `FxOverlay`, grain'i stil verilmiş bir sarmalayıcının (opacity / transform / z-index)
   içinde çiziyordu. Bu sarmalayıcı ayrı bir yığın bağlamı (stacking context) oluşturduğu için `mix-blend-mode:
   overlay` boş sarmalayıcıyla karışıyor, grain resmin üstüne düz boyanıyordu: siyahlar griye dönüyor, renkler
   soluyordu. Artık grain ve flash, stili kendileri taşıyan kardeş öğeler (`FxLeak` gibi).

| Film Grain noktası | psnr | psnrLow | meanAbs | scan en iyi k |
|---|---|---|---|---|
| Öncesi | 14.4 | 19.6 | 40.1 | belirsiz (düz) |
| Yalnız boyut düzeltmesi | 17.5 | 20.3 | 26.4 | 0 |
| Boyut + karışım (3 çalıştırma) | 22.8–22.9 | **32.09–32.22** | 13.9 | **0** |

- `psnrLow ≥ 32` eşiği sağlanıyor, ama pay yalnızca 0.1–0.2 dB.
- Tam PSNR'ın düşük kalması beklenen bir durum: piksel düzeyindeki rastgele gürültü H.264'te birebir korunamaz.
- Temel vaka değişmedi (45.89 dB efektsiz son, repeats 0).

**Telefon dikey tuval sınırı:**
- `fx.ts`'e `GL_MAX_SIDE = 1280` ve `glScale(w, h)` eklendi: uzun kenar ≤ 1280.
- Kullanıldığı yerler: `GlCanvas` (monitör shader efektleri), `GlTransitionCanvas` (shader geçişleri) ve
  `compositor`'ın shader pass'leri (export ile aynı kural, parite için).
- 16:9 boyutlar değişmedi.
- Emüle edilmiş telefonda (390×844, DPR 3, 9:16, 1080×1920 kaynak) efekt tuvali 1080×1920 yerine 720×1280
  (0.92 Mpx). Tam ekran Preview'da geçiş tuvali 1170×2080 yerine 720×1280. Bu boyutta ölçülen süre 5.4–6.7 ms.
- Gerçek telefonda doğrulanmadı.

**Testler:** 2 yeni birim testi (grain ölçeği, `glScale`); 255/255. Typecheck, build, licenses ve smoke 15/15
geçiyor.

## 7. Riskler

- **Kaynak zinciri:** MIT başlıklı bir shader bile Shadertoy ya da blogdan gelmiş olabilir. Yalnız üst kaynağı
  olmayan ya da üst kaynağı doğrulanmış dosyalar alınır.
- **İleri uyumluluk:** K-1 yapılmadan eklenen her yeni efekt türü eski sürümleri çökertebilir.
- **GPU farkları:** aynı GLSL farklı GPU'larda küçük sayısal farklar verebilir. Parite eşiği bunu tolere etmeli.
  Shader'larda `highp` ve sabit örnek sayısı kullanılır.
- **Export süresi:** iki dokulu geçişler ve çok örnekli bulanıklık süreyi artırır. 1280 px tavanı korunur.
- **WebGL olmayan cihazlar:** her GL animasyonun monitörde ve export'ta aynı olan bir CSS / canvas karşılığı
  bulunur ya da kart "Not available on this device" der.

## 8. Owner'dan istenen kararlar

1. K-1 bilinmeyen efekt türü koruması: onay?
2. K-4 `Overlay.animation` isteğe bağlı alanı (persist v10 kalır): onay?
3. K-5 iki dokulu shader geçiş katmanı (render motoruna ek): onay?
4. İlk 10 listesi ve dalga sırası: onay ya da değişiklik?
5. PSNR eşiği: taban ölçümünden sonra belirlensin mi? → Taban ölçüldü (§6.1). Eşik, kare zamanlaması
   düzeltmesinden sonra konacak.
6. Free / Pro ayrımı: bu 10 animasyondan hangileri Pro? (Bu belge karar vermiyor.)
