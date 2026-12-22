# Teknik Karşılanabilirlik Denetimi — V1.0

**Kapsam:** Product Master Plan V2.0 + İhtiyaç ve Karşılanabilirlik Analizi V1.0, mevcut `interactive-studio` kod tabanına karşı.
**Tarih:** 22 Aralık 2026 · **Yöntem:** Kodu değiştirmeden statik inceleme (`src/` ≈ 16 000 satır TypeScript), `npm run build` ve `node_modules` lisans alanlarının okunması.
**Yapılmayanlar:** Kod değişikliği, paket kurulumu/kaldırma, commit, push, deploy ve ücretli API çağrısı yapılmadı. Uygulama tarayıcıda çalıştırılarak test edilmedi, performans ölçülmedi.

Durum kodları: **Çalışıyor** = kodda tam akış var ve build geçiyor · **Kısmen** = bir bölümü var · **Yok** · **Doğrulanmadı** = koddan kanıtlanamadı, çalıştırma veya log gerekiyor.

---

## 1. Yönetici özeti

1. **Çekirdek editör, planın istediğinden daha olgun.** Timeline, trim/split/ripple, 5 geçiş türü, 11 animasyonlu efekt (5'i WebGL), renk, ses, overlay, undo/redo, WebCodecs ile 1080p MP4 export, Story Flow ve Choice Design çalışıyor. Önizleme ve export aynı çizim fonksiyonlarını kullanıyor; bu planın "ortak rendering" hedefini büyük ölçüde zaten karşılıyor.
2. **Render motorunu değiştirmeye gerek yok.** Konva, PixiJS, Remotion, FFmpeg ve Mediabunny eklemek gereksiz, birkaçı da lisans kuralına aykırı. Motion zaten projede (`framer-motion`, MIT).
3. **En büyük P0 açığı proje güvenliği.** Tek proje `localStorage` içinde duruyor. Kotaya takılınca hata yalnızca konsola yazılıyor (sessiz veri kaybı riski). "My Projects", proje dosyası kaydet/aç ve kurtarma yok.
4. **Lisans ihlali (düşük efor, P0):** `@webav/av-cliper` `package.json` içinde duruyor ama hiçbir yerde import edilmiyor. Beraberinde **BSD-3-Clause** lisanslı `@webav/mp4box.js` paketini kuruyor. Bu, CLAUDE.md §3'teki "yalnızca MIT/ISC" kuralını ve CLAUDE.md'deki "kullanılmadı" notunu çiğniyor.
5. **Test altyapısı yok, klasör bir git deposu değil.** Planın regresyon kabul ölçütleri (eski projeler, routing, export) şu an kanıtlanamıyor. Vercel yapılandırması ve logları da yok, bu yüzden deployment **doğrulanmadı**.
6. **Planın kişisel anı ve reklam senaryoları için iki model eklemesi şart:** (a) fotoğraf ve ayrı müzik/ses kanalı (şu an yalnızca `.mp4`/`.webm` video), (b) klip başına transform (kadraj, ölçek, pan). Geri kalan hedeflerin çoğu (modlar, tarz paketleri, tipografi, şablonlar) mevcut yapının üstüne eklenebiliyor.

---

## 2. Mevcut sistem envanteri (kanıtlarla)

| Alan | Durum | Kanıt |
|---|---|---|
| Timeline (V1 + A1, overlay ve efekt şeritleri, zoom ≤8×, ripple, reorder, crossfade sürükleme) | Çalışıyor | `components/editor/Timeline.tsx`, `lib/sequence.ts` |
| Snapping | Yok | Timeline'da snap mantığı yok (`project.ts` içindeki `snapSpeed` yalnızca hız değerini yuvarlıyor) |
| Proje şeması | Çalışıyor, sürümlü (persist v10, v1→v10 migrasyonu) | `store/project.ts` |
| Kaydet/aç | Kısmen | `localStorage` ile otomatik kalıcılık var. Proje listesi, dosyaya kaydet/aç, kurtarma ve görünür kayıt durumu yok |
| Medya katmanı | Çalışıyor (yalnızca video) | `lib/importer.ts` (`.mp4`/`.webm`), IndexedDB ile handle/kopya saklama (`store/links.ts`, `store/keep.ts`) |
| Önizleme renderer | Çalışıyor | `SequenceVideo.tsx` (iki `<video>` slotu), `FxLayers.tsx`, `GlCanvas.tsx`, `lib/gl/stage.ts` |
| Export | Çalışıyor | `lib/export/exporter.ts`: H.264 + AAC/Opus, `mp4-muxer`, 1080p/30 fps, iptal, codec ön kontrolü |
| Önizleme ↔ export uyumu | Kısmen | Aynı fonksiyonlar kullanılıyor. Bilinen sapmalar: export'ta 0.5×/2× hızda ses perdesi değişiyor; dallanan Preview efekt ve overlay çizmiyor. Referans kare testi yok |
| Performans | Doğrulanmadı | Worker, proxy ve timeline virtualization yok. Export her kare için seek yapıyor (yavaş olabilir). Bundle: index 270 KB, vendor 380 KB, Story Flow lazy 252 KB |
| Ses | Kısmen | Klip başına ses düzeyi, mute ve fade, waveform peak'leri var. Ayrı müzik kanalı ve beat marker yok |
| Efektler | Çalışıyor | `lib/fx.ts`, `EffectsLibrary.tsx` (hover ile canlı önizleme), `FxPanel.tsx` |
| Renk | Kısmen | Yalnızca parlaklık, kontrast ve doygunluk ile 2 preset |
| Tipografi (video overlay) | Kısmen | Başlık/altyazı metni, boyut, renk ve konum var. Font, animasyon ve stil yok (`OverlayLayer.tsx`) |
| Tipografi (Choice Design) | Çalışıyor, zengin | 6 font, metin efekti tarifleri, 14 metin animasyonu (`lib/choiceDesign.ts`, `ChoiceButtons.tsx`) |
| Choice Design / Story Flow | Çalışıyor | `components/choiceStudio/*`, `components/flow/*` |
| Undo/redo | Çalışıyor | `store/history.ts` (sequence, overlay ve choice). Medya işlemleri kapsam dışı |
| Dosya doğrulama | Kısmen | Tür kontrolü var, boyut sınırı yok |
| Küçük ekran | Yok | `App.tsx`: `min-w-[1100px]` |
| Easy/Creator/Pro modları, Home, Examples, şablonlar, tarz paketleri | Yok | — |
| Free/Pro, hesap, ödeme | Yok | Backend yok (tamamen istemci tarafı) |
| Altyazı (SRT/VTT, ASR) | Yok | Yalnızca elle yazılan subtitle overlay'leri |
| Test / CI / git | Yok | Test dosyası, CI ve `.git` yok |
| Deployment (Vercel) | Doğrulanmadı | `vercel.json` ve `.vercel` yok, loglara erişim yok. `npm run build` ✓ (yalnızca uyarılar: iki etkisiz dynamic import, `react-compiler-runtime` directive) |

---

## 3. Karşılanabilirlik matrisi

Zorluk: D = düşük · O = orta · Y = yüksek. İşletme gideri: yerel çalışan bir özelliğin API gideri yoktur; varsa barındırma ve CDN gideri ayrıca belirtilir.

| # | Özellik (belge) | Mevcut durum | Mevcut altyapıyla yapılabilirlik | Önerilen yaklaşım | Kütüphane / lisans | Zorluk | İşletme gideri | Risk | Test | Sıra |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Lisans uyumu (MP §8) | İhlal: kullanılmayan `@webav/av-cliper` → `mp4box.js` BSD-3 | Tam | Bağımlılığı kaldır, `THIRD_PARTY_NOTICES` kontrolü | — | D | 0 | Yok (import edilmiyor) | build + `npm ls` | **P0-1** |
| 2 | Regresyon güvencesi (MP §10) | Yok | Tam | `git init`; saf fonksiyonlar için birim testleri (`sequence`, `fx`, `normalizeTransitions`, persist migrasyonu, `normalizeDesign`); e2e için mevcut Playwright MCP | **Vitest / MIT** (dev). Playwright Apache-2.0 → paket eklemeden MCP ile | D–O | 0 | Düşük | — | **P0-2** |
| 3 | Deployment doğrulaması (MP Faz 0) | Doğrulanmadı | — | Vercel log erişimi ya da proje bağlantısı owner'dan alınmalı. Statik Vite SPA ek yapılandırma gerektirmez | — | D | Vercel planına bağlı | Bilinmeyen hata | build + preview URL | **P0-3** |
| 4 | Proje kaybı / kaydet-aç / kurtarma (Analiz §1, ihtiyaç 6) | Kısmen | Yüksek: `mediaDb.ts` (IndexedDB) zaten var | Zustand `persist` deposunu IndexedDB'ye taşı (aynı API, `createJSONStorage` yerine async storage); görünür "Saved / Not saved"; `.json` proje dosyası kaydet/aç; çoklu proje listesi; kota hatasında kullanıcıya uyarı | Ek paket gerekmez | O | 0 (yerel) | Migrasyon hatası → eski projeyi bozma. Önce `localStorage`'dan oku, sonra kopyala | migrasyon birim testi, yenile/aç senaryosu | **P0-4** |
| 5 | Önizleme ↔ export uyumu (MP §8, Analiz §7) | Kısmen | Yüksek | Sabit referans projede önizleme ve export karesini karşılaştıran ölçüm; ses perdesi açığını belgele (ya da sonra düzelt) | — | O | 0 | Kare farkı ölçümü tarayıcıya bağlı | referans kare | **P0-5** |
| 6 | Performans ölçümü (ihtiyaç 6) | Doğrulanmadı | — | Analiz §7'deki üç benchmark. Hedefler ölçümden sonra konur. İlk iyileştirme adayı: export'ta seek yerine `requestVideoFrameCallback` ile sıralı okuma | Ek paket gerekmez | O–Y | 0 | Seek tabanlı export uzun projede yavaş olabilir | benchmark | **P0-6** |
| 7 | Gizli maliyet / Free-Pro etiketi (ihtiyaç 9) | Yok | Yüksek (UI) | P0'da yalnızca **veri etiketi**: preset ve şablonlarda `tier` alanı ve export ön kontrol ekranı. Ödeme ve hesap Faz 4'e | — | D–O | 0 (etiket). Ödeme: komisyon + backend | Ödeme altyapısı mimari karar ister | UI | **P0-7** (etiket) |
| 8 | Easy / Creator / Professional (ihtiyaç 1, MP §3) | Yok | Yüksek | Tek bir `workspaceMode` ayarı ve panel/araç görünürlüğü. **Veri modeli değişmez**, gizlenen ayar silinmez. Story Flow yalnızca Interactive/Pro modda görünür | — | O | 0 | §4 tasarım sisteminde (CLAUDE.md) güncelleme gerekir | mod değişince veri korunuyor mu | **P1** (Easy temel görünüm P0 sonrası ilk iş) |
| 9 | Bağlamsal Inspector, Basic/Advanced (MP §4) | Kısmen (bölümler açılıp kapanıyor) | Yüksek | Mevcut `Inspector.tsx` bölümlerini Basic/Advanced olarak grupla | — | D–O | 0 | Düşük | UI | P1 |
| 10 | Fotoğraf medyası (MP §2 kişisel, Analiz 60 sn senaryo) | Yok | Orta | `Clip.kind: 'video' \| 'image'`, görsele süre ver; çizim tarafında `<img>`/canvas slotu; export'ta `drawImage` | Ek paket gerekmez | O–Y | 0 | `SequenceVideo` ve export'a dokunur: dikkatli regresyon gerekir | persist migrasyonu + export | **P1** |
| 11 | Ayrı müzik/ses kanalı (Sound Studio, ihtiyaç 5) | Yok | Orta | `audioTracks[]` (A2), mevcut `OfflineAudioContext` miksine yeni kaynak olarak eklenir; mevcut peak çıkarımı yeniden kullanılır | wavesurfer.js **gereksiz** (ayrıca BSD-3 → kurala aykırı) | O | 0 | Senkron | ses senkron testi | **P1** |
| 12 | Manuel beat marker (ihtiyaç 5) | Yok | Yüksek | Timeline'a işaretçi + snap. Otomatik algılama P2'de, kendi basit onset analizimizle (waveform verisi zaten var) | Essentia.js **AGPL, kullanılmaz** | D–O | 0 | Düşük | — | P2 |
| 13 | Timeline snapping | Yok | Yüksek | Klip kenarı, playhead ve marker'lara mıknatıs | — | D | 0 | Düşük | — | P1 |
| 14 | Typography Studio (ihtiyaç 3, MP §5) | Kısmen | **Çok yüksek**: Choice Design'ın font, metin efekti ve metin animasyonu motoru mevcut | Overlay'e `style` alanı ekle; `ChoiceButtons` içindeki metin animasyonu ve efekt tariflerini paylaşılan bir modüle çıkar. Export için canvas karşılığı gerekir (önizleme framer-motion kullanıyor, export deterministik olmalı) | framer-motion (mevcut, MIT) | O–Y | 0 (Google Fonts OFL, ilk kullanımda indirilir) | **Önizleme/export sapması**: animasyon `fxFrame` gibi zamanın saf fonksiyonu olmalı | referans kare | **P1** |
| 15 | Motion Studio (giriş/çıkış, easing) | Kısmen (11 efekt, yoğunluk) | Yüksek: `fxFrame` deterministik ve export'ta çalışıyor | Yeni `FxKind`'lar (pop, bounce, slide, pan) + easing parametresi; overlay'lere giriş/çıkış | — | O | 0 | Düşük | referans kare | P1 |
| 16 | Keyframe (ihtiyaç 7) | Yok | Orta | Önce düzenlenebilir motion preset (plan bunu öneriyor). Gerçek keyframe Faz 4'te: parametre başına `[{t, v, ease}]` | — | Y | 0 | UI karmaşıklığı | — | P3 |
| 17 | Transform / kadraj / 9:16 dönüşüm (ihtiyaç 8) | Yok (yalnızca çıktı oranı değişiyor) | Orta | Klip başına isteğe bağlı `transform {x, y, scale, crop}`: migrasyon gerekmez (Choice placement alanlarındaki gibi). Güvenli alan rehberi. Otomatik takip P2 | MediaPipe Apache-2.0 → **owner istisnası olmadan kullanılmaz** | O | 0 | Önizleme/export eşitliği | referans kare | **P1** |
| 18 | Cinema / renk look (MP §5) | Kısmen | Yüksek: GL stage hazır | Sıcaklık, tint, vignette ve LUT benzeri look'lar shader geçişi olarak eklenir. 6 look | Yeni port gerekirse yalnızca MIT shader + `THIRD_PARTY_NOTICES` satırı | O | 0 | GPU'suz cihaz (fallback: CSS filter) | referans kare | P1 |
| 19 | Geçişler (6 hedef) | Çalışıyor (5 tür) | Tam | 1–2 tür daha (ör. blur/whip) | — | D | 0 | Düşük | — | P1 |
| 20 | Efekt kartı standardı: arama, favori, son kullanılanlar, sürüm ve parametre şeması (MP §5) | Kısmen | Yüksek: Choice kütüphanesindeki favori/son kullanılan deseni (`choiceStudio/library.ts`) taşınabilir | `fx.ts` tanımlarına `version`, `tier`, `params` şeması; tek ortak kütüphane bileşeni | — | O | 0 | Düşük | — | P1 |
| 21 | Bütünsel tarz paketleri (ihtiyaç 10, MP §6) | Yok | Yüksek | Tarz = mevcut efekt, renk, geçiş ve overlay stillerinin **referanslarını** bir araya getiren veri (kopya kod yok). Apply to clip / scenes / project; seçmeli uygulama; tek undo adımı (`beginGesture`/`endGesture` mevcut). Elle değiştirilen alanlar ezilmez | — | O–Y | 0 | "Elle ayarı ezme" kuralı için alan bazında takip gerekir | undo + apply kapsamı | P1–P2 |
| 22 | Şablonlar ve örnek projeler (MP §2, §6) | Yok | Orta: #4'teki proje dosyası formatına bağlı | Şablon = sürümlü proje JSON'u + medya yer tutucuları. **Mevcut "offline clip → Locate file" akışı** "medyayı değiştir" olarak yeniden kullanılabilir | — | O–Y | Örnek medya barındırma: CDN trafiği (Vercel bant genişliği) | Örnek medya, font ve müzik lisansları; trafik maliyeti | şablon aç → değiştir → export | P2 (Faz 3) |
| 23 | Home / Examples (MP §2) | Yok | Yüksek (UI) | Yeni giriş ekranı. Mevcut editör aynen kalır | — | O | Örnek videolar → CDN | §4 tasarım sistemi güncellemesi | UI | P2 |
| 24 | Altyazı: SRT/VTT içe ve dışa aktarma | Yok | Tam | Kendi küçük parser'ımız ile `subtitle` overlay'lerine dönüştürme | Ek paket gerekmez | D | 0 | Düşük | — | P1 |
| 25 | Yerel ASR, kelime zamanları (ihtiyaç 3, P2) | Yok | Orta | Prototip: whisper.cpp WASM (**MIT**) + Whisper ağırlıkları (MIT). Transformers.js Apache-2.0 → istisna gerekir | whisper.cpp MIT | Y | Model dosyası CDN'den (~75–150 MB): trafik maliyeti; cihaz yükü | Türkçe doğruluğu, hız, bellek | 60 sn TR/EN pilotu | P2 |
| 26 | B-roll (ihtiyaç 4) | Kısmen (kullanıcı medyası) | Yüksek | Etiketli hazır insert paketleri = şablon/asset paketi. AI üretimi yok | — | O | CDN | İçerik lisansı | — | P2 |
| 27 | Küçük ekran düzeni (MP §4) | Yok | Orta | Panelleri açılır/çekmece yap; 1100 px alt sınırı kalkar | — | O | 0 | Timeline etkileşimleri dokunmatikte | UI | P2 |
| 28 | Dosya boyutu doğrulama (MP §8) | Kısmen | Tam | Boyut ve süre uyarısı, bellek ön kontrolü | — | D | 0 | — | — | P1 |
| 29 | İnteraktif yayınlama (MP §7) | Yok | Düşük | Backend, depolama ve hosting gerekir (mimari karar) | — | Y | Depolama + trafik | Maliyet | — | P3 (Faz 4) |
| 30 | Optional AI (BYOK / local) | Yok (import çalışıyor) | — | Kapsam dışı (plan). AI çıktıları normal medya olarak zaten içe aktarılıyor | — | — | 0 | — | — | P3 (Faz 5) |

---

## 4. Analiz §5–6'daki kütüphane adaylarının değerlendirmesi

CLAUDE.md §3: **yalnızca MIT/ISC.** BSD, MPL, Apache, LGPL/GPL ve AGPL lisanslı paketler owner istisnası olmadan eklenmez.

| Aday | Lisans | Gerekli mi? | Karar |
|---|---|---|---|
| Motion | MIT | Zaten var (`framer-motion`) | Kullanılmaya devam. CLAUDE.md gereği `motion` paketine geçilmez. Export'ta kullanılan animasyonlar `fxFrame` gibi deterministik olmalı |
| Konva | MIT | **Hayır** | Canvas seçme, sürükleme ve resize, Choice Studio'da ve overlay'lerde DOM ile zaten yapılıyor. Konva ikinci bir sahne modeli getirir ve export'la çakışır |
| PixiJS | MIT | **Hayır** | Ortak WebGL stage (`lib/gl/stage.ts`) ve pixi-filters portları zaten var. Tam Pixi, büyük bir bundle ve ikinci bir renderer demek |
| Lottie-web | MIT | Belki (P2) | Yalnızca hazır vektör animasyon paketleri istenirse. Export için kare kare `goToAndStop` + canvas gerekir; her `.json` asset'in lisansı ayrıca kontrol edilmeli |
| wavesurfer.js | BSD-3 | **Hayır** | Lisans kuralına aykırı. Waveform peak çıkarımı ve çizimi zaten var |
| OpenCut | MIT | Referans | Fork yok, yalnızca mimari referans |
| WebCodecs | Tarayıcı API'si | Zaten var | Korunur |
| Mediabunny | MPL-2.0 | **Hayır** | Kurala aykırı. `mp4-muxer` (MIT) zaten kullanılıyor. *Risk notu:* `mp4-muxer` geliştiricisinin bu paketi Mediabunny lehine bırakmış olduğu biliniyor (npm sayfasından doğrulanmalı). Paket kararlı ve çalışıyor, ama ileride güvenlik ve bakım için izlenmeli |
| FFmpeg(.wasm) | LGPL/GPL | **Hayır** | Kurala aykırı. Mevcut export hattı yeterli |
| whisper.cpp | MIT | P2 prototip | Uygun |
| Transformers.js | Apache-2.0 | Hayır (istisna olmadan) | whisper.cpp tercih edilir |
| MediaPipe | Apache-2.0 | Hayır (istisna olmadan) | Otomatik reframe P2'de, owner kararıyla |
| Remotion | Özel lisans | **Hayır** | Ticari kısıtlar |
| Essentia.js | AGPL-3.0 | **Hayır** | Beat analizi kendi basit onset kodumuzla yapılır |
| Vitest | MIT | Evet (dev) | P0 test altyapısı |

**Sonuç:** P0 ve P1 için **yeni çalışma zamanı bağımlılığı gerekmiyor.** Yalnızca geliştirme bağımlılığı olarak Vitest öneriliyor ve `@webav/av-cliper` kaldırılmalı.

---

## 5. Gerçekten gerekli mimari değişiklikler

Bu tablo, ekleme ile değişikliği ayırıyor. Render motoru, state kütüphanesi ve Story Flow/Choice Design **olduğu gibi kalır.**

| # | Değişiklik | Neden şart | Kapsam | Geri dönüş stratejisi |
|---|---|---|---|---|
| A | Proje kalıcılığını IndexedDB'ye taşıma + proje dosyası + çoklu proje | P0 proje kaybı, şablonlar ve "My Projects" buna bağlı | `store/project.ts` storage adaptörü + yeni küçük `projects` deposu | Eski `localStorage` anahtarı silinmez, ilk açılışta kopyalanır |
| B | Medya türü: görsel + ayrı ses kanalı | Kişisel anı ve reklam senaryoları fotoğraf ve müzik istiyor | `Clip.kind`, `audioTracks[]`; `SequenceVideo`, `exporter`, `importer` | persist v11 migrasyonu: mevcut klipler `kind: 'video'` |
| C | Klip başına isteğe bağlı `transform` | 9:16 dönüşüm, fotoğraf pan, ürün kadrajı | İsteğe bağlı alan, migrasyon yok | Alan yoksa bugünkü davranış |
| D | Preset/tarz kayıt defteri (veri katmanı) | Tarz paketleri, Free/Pro etiketi, sürüm ve parametre şeması | `lib/fx.ts` ve geçiş/renk tanımlarına meta alanlar + yeni `lib/styles.ts` | Saf ekleme |
| E | Workspace modu (yalnızca UI) | Easy/Creator/Pro | Ayar + görünürlük kuralları. Veri modeline dokunmaz | Varsayılan "Professional" = bugünkü görünüm |

**Gerekmeyenler:** Render motoru yeniden yazımı, Konva/Pixi, backend (Faz 4'e kadar), yeni state kütüphanesi, Story Flow'un yeniden yazımı.

---

## 6. Risk ve maliyet matrisi

| Risk | Olasılık | Etki | Önlem |
|---|---|---|---|
| `localStorage` kotası → sessiz kayıt kaybı (thumbnail, waveform ve logo data URL'leri de bu alanda) — *Faz 0 ölçümüyle düzeltildi: ≈14 KB/klip, kota pratikte düşük risk; asıl riskler tek proje, dosya yedeği yok, çoklu sekme ve kalıcı olmayan depolama (bkz. Faz0_Olcum_ve_Uygulama_Plani.md §1.3)* | Düşük | Yüksek | A + kullanıcıya görünür uyarı |
| Test yok → yeni özelliklerle regresyon | Yüksek | Yüksek | P0-2, önce migrasyon ve `sequence` testleri |
| Lisans: kurulu BSD-3 paket | Kesin | Orta (dağıtıma girmiyor, yine de kurala aykırı) | P0-1 |
| Export süresi (kare başı seek) uzun videolarda | Orta | Orta | Ölç, gerekirse sıralı okuma |
| Typography animasyonlarının export'ta farklı görünmesi | Orta | Yüksek | Zamanın saf fonksiyonu + referans kare testi |
| Örnek medya, font ve müzik lisansları (şablonlar) | Orta | Yüksek | Asset başına kaynak/izin kaydı (MP §6) |
| CDN trafiği (örnek videolar, ASR modeli) | Orta | Orta (işletme gideri) | Kısa, sıkıştırılmış örnekler; model indirmeyi isteğe bağla |
| §4 tasarım sistemi (CLAUDE.md) ile planın yeni yerleşimi çakışıyor (sol araç navigasyonu, Home, modlar) | Kesin | Orta | Owner kararı ve CLAUDE.md güncellemesi kodlamadan önce |
| Tarayıcı desteği: WebCodecs H.264 ve File System Access Chromium dışında kısıtlı | Orta | Orta | Export ön kontrolü mevcut. Desteklenen tarayıcı listesi yayınlanmalı |

**İşletme gideri özeti:** P0–P1'in tamamı istemci tarafında çalışır, API gideri **$0**. Ek gider yalnızca statik barındırma ve trafik (Vercel), P2'de örnek medya ve ASR model dağıtımı (CDN). Faz 4'te ödeme komisyonu, backend ve depolama.

---

## 7. Önceliklendirilmiş geliştirme planı

Her madde küçük ve tek başına doğrulanabilir. Hiçbiri owner onayı olmadan başlatılmaz.

### P0 — Kararlılık ve Faz 0'ın kapanışı
1. **Lisans temizliği:** `@webav/av-cliper` kaldır · `package.json`, `package-lock.json` · kabul: `npm ls @webav/mp4box.js` boş, build ✓.
2. **Git + test iskeleti:** `git init`, Vitest; `sequence.ts`, `fx.ts`, persist v1→v10 migrasyonu ve `normalizeDesign` testleri · kabul: testler yeşil.
3. **Deployment doğrulaması:** owner'dan Vercel log erişimi, kök neden raporu.
4. **Proje güvenliği (A):** IndexedDB storage adaptörü, kayıt durumu göstergesi, kota uyarısı, `.json` kaydet/aç · `store/project.ts`, `lib/mediaDb.ts`, `Header.tsx` · kabul: yenile/kapat/aç senaryosunda kayıp yok, eski proje açılıyor.
5. **Ölçüm temeli:** Analiz §7'deki üç benchmark + referans kare karşılaştırması; ilk hedef sayılar.
6. **Free/Pro veri etiketi + export ön kontrol ekranı** (ödeme yok).

### P1 — İlk yaratıcı paket (Faz 1–2)
7. Workspace modları (E) + Basic/Advanced Inspector · Story Flow yalnızca interaktif modda.
8. Snapping + dosya boyutu doğrulama.
9. Görsel medya ve müzik kanalı (B).
10. Transform/kadraj (C) + güvenli alan rehberi.
11. Typography Studio: Choice Design metin motorunu overlay'lere taşıma (deterministik export ile).
12. Motion presetleri (pop, bounce, slide, pan + easing), 6 renk look'u (GL), 6. geçiş.
13. Ortak efekt kütüphanesi: arama, favori, son kullanılanlar, sürüm ve parametre şeması (D).
14. SRT/VTT içe ve dışa aktarma.

### P2 — Şablonlar ve doğrulama (Faz 3)
15. Tarz paketleri (Apply to clip / scenes / project, seçmeli, tek undo).
16. Şablon formatı + "medyayı değiştir" (offline relink akışının yeniden kullanımı) + 5 örnek proje.
17. Home / Examples ekranı.
18. Manuel beat marker → basit otomatik onset; yerel ASR prototipi (whisper.cpp); küçük ekran düzeni.

### P3 — Pro ve yayın (Faz 4–5)
19. Keyframe, gelişmiş renk ve ses, interaktif yayınlama ve ödeme (backend kararı), Optional AI (BYOK/local).

---

## 8. Owner kararı gereken konular

1. `@webav/av-cliper` kaldırılsın mı? (öneri: evet)
2. Lisans kuralı (yalnızca MIT/ISC) dev araçları için de geçerli mi? (Vitest MIT, sorun yok. Playwright Apache-2.0 olduğu için paket eklemeden MCP ile kullanılması öneriliyor.)
3. CLAUDE.md §4 tasarım sistemi: plandaki yeni düzen (sol araç navigasyonu, Home, modlar) için güncellensin mi?
4. Ürün adı: "Interactive Studio" mu kalacak, yoksa geçici "Creative Studio" adı mı kullanılacak?
5. Vercel projesine ve loglarına erişim.
6. Örnek medya, font ve müzik kaynağı ile lisans politikası (şablonlardan önce).
