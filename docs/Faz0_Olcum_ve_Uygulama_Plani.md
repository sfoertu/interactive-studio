# Faz 0 — Mevcut Durum Ölçümleri ve Uygulama Planı

**Tarih:** 22 Aralık 2026 · **Dayanak:** Teknik Karşılanabilirlik Denetimi V1.0, Product Master Plan V2.0 §9–10, İhtiyaç ve Karşılanabilirlik Analizi V1.0 §7–8
**Durum:** Ölçüm yapıldı, plan onay bekliyor. Proje kodunda değişiklik, `git init`, commit, push, deploy veya paket kurulumu **yapılmadı**.

Bu turda proje dışında yapılanlar:
- Proje klasörünün dışına zip yedeği alındı (§1).
- Kullanıcının zaten çalışan dev sunucusuna (`localhost:5173`) karşı, geçici profilli headless Edge ile ölçüm yapıldı. Ölçüm betiği scratchpad'de duruyor, projeye eklenmedi.
- Vercel ve npm kayıtları salt okunur komutlarla sorgulandı.

---

## 0. Ölçüm ortamı

| | |
|---|---|
| Cihaz | Intel Core i5-1245U, Intel Iris Xe, 32 GB RAM, Windows 11 Pro (orta sınıf dizüstü) |
| Tarayıcı | Microsoft Edge 158, headless, temiz geçici profil |
| Uygulama | Vite dev sunucusu (dev build: üretim build'inden biraz yavaş olabilir) |
| Test medyası | Tarayıcıda üretilmiş 3 sentetik klip: 1280×720, 30 fps, 10 s, H.264 + AAC (2,0–2,9 MB). Gerçek kamera ve AI klipleri **henüz ölçülmedi** |
| Tekrar | Tüm senaryo iki kez çalıştırıldı (iki ayrı profil). Tabloda aralık verildi |

**Kısıt:** Headless ölçüm, ekrana gerçek çizim yapmadığı için oynatma akıcılığında iyimser olabilir. Export süreleri gerçekçidir. Analiz V1.0 §7'deki üç benchmark (gerçek medya, fotoğraf, müzik) Faz 0'da gerçek dosyalarla tekrarlanacak (görev M-2). Fotoğraf ve müzik bugün desteklenmiyor, bu yüzden 60 sn kişisel hikâye senaryosu şu an kurulamıyor.

## 1. Mevcut durum ölçümleri

### 1.1 Tarayıcıdaki çalışma durumu

| Ölçüm | Sonuç | Değerlendirme |
|---|---|---|
| İlk açılış (DOMContentLoaded / FCP) | 1,13 s / 1,28 s (dev sunucusu) | İyi |
| Boş durum | "Add a clip to get started" görünüyor; Preview ve Export **devre dışı** | SOP §5.1 ile uyumlu |
| WebCodecs / File System Access | İkisi de var (Edge) | — |
| İçe aktarma (3 klip: probe + thumbnail + waveform + IndexedDB kopyası) | 1,10–1,11 s; waveform ile 1,21–1,23 s | İyi |
| Editör oynatma (6 s) | 0 düşen kare, 163–165 çözülmüş kare, arayüz 48–51 fps, en uzun kare aralığı 52–56 ms | Kabul edilebilir. Gerçek ekranda tekrar ölçülmeli |
| Scrub (40 ardışık seek) | Seek başına 17,6–19,7 ms (≈ 1 kare) | İyi |
| Konsol hata ve uyarıları | **0** | — |
| Yenileme sonrası kurtarma | 3 klip, 3 öğe, 2 efekt, 1 overlay, crossfade korundu; 3/3 medya otomatik çevrimiçi | Tek sekmede çalışıyor |

### 1.2 Export performansı (1080p, 30 fps, H.264 High + AAC)

| Senaryo | Süre | Çalışma / gerçek zaman | Kodlama hızı | Çıktı |
|---|---|---|---|---|
| A: 30 s, 3 klip, düz kesme, 16:9 | 33,1–35,6 s | 0,84–0,91× | 25–27 fps | 10,6 MB |
| B: + 1 s crossfade, WebGL Bloom, Glitch, başlık | 26,4–35,6 s | 0,82–1,10× | 24–33 fps | 13,6 MB |
| C: B ile aynı, 9:16 (1080×1920) | 27,6–32,1 s | 0,90–1,05× | 27–32 fps | 6,7 MB |

- Ses miksi 0,1–0,15 s sürüyor; neredeyse tüm süre kare kare seek, çizim ve kodlamaya gidiyor.
- **Sonuç: export yaklaşık gerçek zamanlı** (30 sn video ≈ 30 sn). Kısa sosyal ve reklam videoları için yeterli. 5 dakikalık bir film yaklaşık 5–6 dakika sürer.
- **Doğrulanması gereken bulgu:** JS heap ardışık export'larda 31 → 63 → 95 MB büyüdü (her export'tan sonra ≈ 32 MB kaldı). Çöp toplama zamanlamasından da kaynaklanabilir, export sonrası tutulan bir referanstan da. Görev M-3 bunu ayırt edecek. Render motoru değiştirilmeyecek.

### 1.3 Kalıcılık ölçümleri (V1.0 denetimindeki tahminin düzeltmesi)

| Ölçüm | Sonuç |
|---|---|
| 3 klipli projenin `localStorage` boyutu | 41–42 KB (≈ 14 KB/klip: thumbnail ≈ 4,5 KB, waveform ≈ 1,6 KB) |
| `localStorage` boş alan (Edge) | ≈ 9,5 MB |
| IndexedDB kullanımı / kota | 7,5 MB / ≈ 10 GB |
| `navigator.storage.persisted()` | **false** |

**Düzeltme:** V1.0 denetimi, kota dolmasını orta olasılıklı bir risk olarak göstermişti. Ölçülen boyutta kota pratikte yalnızca çok sayıda logo (her biri en fazla 480 px PNG data URL) ile dolar. **Gerçek kayıp riskleri şunlar:**

1. **Tek proje:** "Yeni proje" ya da proje listesi yok. Yeni bir işe başlamak için mevcut projenin elle silinmesi gerekiyor.
2. **Dosya yedeği yok:** Tarayıcı verilerini temizlemek ya da profili değiştirmek her şeyi siler.
3. **Depolama kalıcı değil** (`persisted: false`): Disk baskısı altında tarayıcı IndexedDB'deki medya kopyalarını silebilir.
4. **Çoklu sekme:** Aynı proje iki sekmede açılırsa son yazan kazanır, öbür sekmenin değişiklikleri sessizce ezilir (zustand `persist` sekmeler arası eşitleme yapmıyor).
5. **Yazma hatası sessiz:** Yalnızca `console.warn` çağrılıyor (`store/project.ts`, `safeStorage`).
6. **Geri dönülecek sürüm yok:** Undo yalnızca oturum içinde çalışıyor; yanlış bir toplu işlemden sonra kaydedilmiş bir önceki sürüm yok.

### 1.4 Git, yedek ve uzak depo

| Kontrol | Sonuç |
|---|---|
| `interactive-studio` git deposu mu? | **Hayır** (üst klasörlerde de `.git` yok) |
| `.gitignore` | **Yok** (`git init`'ten önce gerekli: `node_modules/`, `dist/`) |
| Uzak depo | Bu projeye ait kayıt yok. Aynı GitHub hesabında `thy-irops` ve `upgrade_sfo` var. `github.com/sfoertu/interactive-studio` kimlik doğrulaması istiyor; bu yanıt deponun özel olduğu anlamına da gelebilir, hiç olmadığı anlamına da. `gh` CLI kurulu değil, bu yüzden **doğrulanamadı** |
| Yedek | ✅ `C:\Projects\_backups\interactive-studio-2026-12-22-faz0-oncesi.zip`: 138 dosya, 20,9 MB, `node_modules` ve `dist` hariç. SHA-256 `3d6004a5de29fc61a37b966fa7f5f56f7d43ec5b06cac6712f8ff7444044791d` |

### 1.5 Bağımlılık ve lisans doğrulaması (üretim ağacı, 37 paket)

| Paket | Lisans | Kullanım | Bulgu |
|---|---|---|---|
| `@webav/av-cliper` 1.2.8 | `package.json`'da alan yok (LICENSE dosyası MIT) | **0 import** | Kullanılmıyor, kaldırılmalı |
| ↳ `@webav/mp4box.js` 0.5.7 | **BSD-3-Clause** | — | CLAUDE.md §3 ihlali (yalnızca kurulu, bundle'a girmiyor) |
| ↳ `@webav/internal-utils`, `opfs-tools` 0.7.5 | **Belirtilmemiş** | — | Lisansı bilinmeyen paket. Kaldırınca gider |
| ↳ `wave-resampler` | MIT | — | Kaldırınca gider |
| `@xyflow/react` → `d3-zoom` → `d3-transition` → **`d3-ease` 3.0.2** | **BSD-3-Clause** | Story Flow chunk'ında **dağıtılıyor** (cubic easing kodu `dist/assets/StoryFlow-*.js` içinde doğrulandı) | BSD-3, ikili dağıtımda lisans metninin verilmesini şart koşuyor; `THIRD_PARTY_NOTICES.md`'de **yok**. Ayrıca CLAUDE.md §3'teki "strictly MIT/ISC" ifadesiyle çelişiyor |
| Diğer 31 paket | MIT (22) / ISC (9) | — | Uygun |

**Karar gerekiyor:** `d3-ease`'den kurtulmak için Story Flow'un `@xyflow/react` kütüphanesini bırakması gerekir; bu gereksiz bir yeniden yazım olur. Öneri: CLAUDE.md §3'e "zorunlu geçişli (transitive) bağımlılıklarda BSD-2/BSD-3 lisansı, notice ile kabul edilir" istisnası eklenmesi ve `THIRD_PARTY_NOTICES.md`'ye d3-ease metninin konması.

### 1.6 Vercel teşhisi

| Kontrol | Sonuç |
|---|---|
| Vercel CLI 68.9 oturumu | Açık (tek ekip, Hobby plan) |
| Bu ekipteki projeler | `thy-irops-supebase`, `upgrade-sfo`, `bitbit-web`, `thy-irops`. **`interactive-studio` yok** |
| Proje klasöründe `.vercel/` veya `vercel.json` | Yok |
| Git entegrasyonu | Mümkün değil: klasör bir git deposu değil |
| Yerel üretim build'i | ✅ `npm run build` başarılı (yalnızca uyarılar) |
| Linux build riski: Windows'ta üretilen lockfile'da Linux native paketleri | ✅ rolldown, lightningcss, tailwind oxide ve TypeScript 7 için `linux-x64` kayıtları var |
| Node uyumu | Vite 8 için Node `^20.19 \|\| >=22.12` gerekiyor; Vercel projelerinizde Node 24.x var ✅ |

**Teşhis:** Bu hesapta bu uygulamaya ait bir deployment **hiç yok**, okunacak bir hata logu da yok. Yani "başarısız deploy", bu hesapta bir build hatası değil. Ya proje Vercel'e hiç bağlanmamış, ya da başka bir hesaptan veya ekipten denenmiş. Kod tarafında bilinen bir engel yok. Kesin sonuç için **owner'ın şu soruyu yanıtlaması gerekiyor: deploy hangi hesaptan veya hangi URL'den denendi?**

### 1.7 mp4-muxer bakım riski (risk kaydı)

| Alan | Kayıt |
|---|---|
| Durum | npm'de `deprecated: "This library is superseded by Mediabunny. Please migrate to it."`; son güncelleme 2 Temmuz 2025; kullanılan sürüm 5.2.2 (en son sürüm) |
| Bugünkü etkisi | Yok: export ölçümlerde sorunsuz çalıştı (§1.2) |
| Riskler | Güvenlik ve uyumluluk düzeltmesi gelmeyecek; ileride WebCodecs veya tarayıcı değişikliklerinde kırılabilir |
| Bağlılık yüzeyi | Yalnızca `src/lib/export/exporter.ts` (1 dosya, `Muxer` + `ArrayBufferTarget`). Değiştirme maliyeti düşük |
| Alternatifler | Mediabunny (MPL-2.0 → CLAUDE.md §3 gereği istisna gerekir), uygulamaya özel küçük bir MP4 muxer, mevcut sürümü dondurmak |
| Karar | **Render motoru ve muxer değiştirilmez.** Sürüm `5.2.2` olarak sabitlenir (`^` kaldırılır), export smoke testi her build'de koşar |
| Yeniden değerlendirme tetikleyicileri | (1) Export smoke testinin bir tarayıcı sürümünde kırılması, (2) güvenlik bildirimi, (3) fragmented MP4, HEVC veya bölüm desteği ihtiyacı |

---

## 2. Faz 0 uygulama planı

Kurallar:
- Her görev tek başına onaylanabilir, geri alınabilir ve kabul testiyle kapanır.
- Proje kodunu değiştiren her görev ✋ ile işaretli ve **ayrı onay** ister.
- Render motoru (`SequenceVideo`, `exporter`, GL stage) değiştirilmez.

### İş 1 — Git ve geri dönüş güvencesi

| # | Görev | Dosyalar | Kabul testi | Geri dönüş |
|---|---|---|---|---|
| G-1 ✅ | Proje dışı zip yedeği | `C:\Projects\_backups\…zip` | Arşiv 138 dosya, SHA-256 kayıtlı | — |
| G-2 ✋ | `.gitignore` (`node_modules/`, `dist/`, `.vercel/`, `*.local`, `.claude/settings.local.json`) | `.gitignore` | `git status` içinde `node_modules` görünmüyor | Dosyayı sil |
| G-3 ✋ | `git init` + baseline commit + `faz0-baseline` etiketi | `.git/` | `git log` 1 commit, `npm run build` ✓ | `.git` klasörünü sil |
| G-4 ✋ | GitHub'da **özel** depo + ilk push (owner adına; `gh` kurulu olmadığı için web arayüzü ya da owner'ın vereceği URL ile) | — | `git ls-remote` etiketi gösteriyor | Uzak depoyu sil |
| G-5 ✋ | Çalışma kuralı: her Faz 0 görevi ayrı bir dalda, küçük commit'lerle; `main`'e yalnızca onayla | — | — | `git revert` |

### İş 2 — Ölçüm temeli

| # | Görev | Kabul |
|---|---|---|
| M-1 ✅ | Sentetik ölçüm (§1) | Bu rapor |
| M-2 | Analiz §7 benchmark'ları **gerçek medyayla**: owner'ın vereceği 15 sn reklam klipleri ve 6 AI klip. Fotoğraf ve müzik senaryosu Faz 1'deki medya desteğinden sonra | Süre, fps, düşen kare, bellek tablosu; hedef sayılar buradan belirlenir |
| M-3 | Export sonrası heap büyümesi: zorunlu çöp toplama ile 5 ardışık export | Tutulan bellek < 5 MB/export ise "sorun yok", değilse kaynağın tespiti (yalnızca rapor) |
| M-4 | Gerçek ekranda (headed) oynatma akıcılığı | Düşen kare ve en uzun kare aralığı |

### İş 3 — Bağımlılık ve lisans

| # | Görev | Dosyalar | Kabul | Geri dönüş |
|---|---|---|---|---|
| L-1 ✋ | `@webav/av-cliper` kaldır | `package.json`, `package-lock.json` | `npm ls @webav/mp4box.js opfs-tools` boş; build ✓; export smoke ✓ | `git revert` |
| L-2 ✋ | `d3-ease` BSD-3 metnini `THIRD_PARTY_NOTICES.md`'ye ekle (karar §1.5'e bağlı) | `THIRD_PARTY_NOTICES.md` | `dist/THIRD_PARTY_NOTICES.md` metni içeriyor | `git revert` |
| L-3 ✋ | Owner kararıyla CLAUDE.md §3'e geçişli BSD istisnası | `CLAUDE.md` | — | `git revert` |
| L-4 ✋ | Bağımlılıksız lisans denetim betiği (`scripts/check-licenses.mjs`, `npm run licenses`): izin listesi dışındaki lisansta hata verir | `scripts/`, `package.json` | Bugünkü ağaçta yalnızca d3-ease için istisna kaydıyla geçer; `av-cliper` geri eklenirse hata verir | Betiği sil |
| L-5 ✋ | `mp4-muxer` sürümünü `5.2.2` olarak sabitle + risk kaydını CLAUDE.md §6'ya ekle | `package.json`, `CLAUDE.md` | build ✓ | `git revert` |

### İş 4 — Proje kaybını önleme (IndexedDB, otomatik kayıt, kurtarma, proje listesi, dosyaya kaydet/aç)

**Tasarım ilkeleri**
- Proje verisinin şekli (persist v10) **değişmez**. Yalnızca nerede saklandığı değişir. Zustand `persist` korunur, depolama adaptörü değişir.
- Medya veritabanı (`interactive-studio-media` v2) **değişmez**. Projeler ayrı bir veritabanında tutulur: `interactive-studio-projects` v1, store'lar `projects`, `snapshots`, `meta`. Böylece medya DB'sinde sürüm yükseltme riski olmaz.
- Eski `localStorage` anahtarı (`interactive-studio:project`) **silinmez.** İlk açılışta kopyalanır ve salt okunur yedek olarak kalır. Eski bir build'e dönülürse o build bu anahtarı okumaya devam eder.
- Medya dosyaları proje dosyasına gömülmez. Dosyada klip adı ve boyutu bulunur; mevcut "Locate file / ad + boyut eşleştirme" akışı medyayı yeniden bağlar.

| # | Görev | Ana dosyalar | Kabul testi |
|---|---|---|---|
| P-1 ✋ | `lib/projectDb.ts`: IndexedDB katmanı (`projects`: id, title, updatedAt, schemaVersion, data; `snapshots`; `meta.currentProjectId`). Bu aşamada UI'ya bağlanmaz | yeni dosya | Birim testi: yaz/oku/listele/sil, kayıt sayısı, hata yolu |
| P-2 ✋ | **Eski proje göçü:** IDB boşsa ve `localStorage` anahtarı varsa, `{state, version}` olduğu gibi proje #1 olarak kopyalanır; zustand `migrate` (v1→v10) normal şekilde çalışır. `localStorage` anahtarına dokunulmaz | `projectDb.ts`, `store/project.ts` | v1, v3, v6, v9 ve v10 fikstürleri → göç → beklenen v10 durumu; kaynak anahtar baytı baytına aynı |
| P-3 ✋ | Zustand `persist` için async IndexedDB adaptörü (500 ms debounce). Uygulama hidrasyon bitene kadar kısa bir yükleme durumu gösterir; `restoreLinks` / `restoreStoredMedia` hidrasyondan **sonra** çalışır (`main.tsx` başlatma sırası) | `store/project.ts`, `main.tsx`, `App.tsx` | Yenile → aynı proje; medya otomatik bağlanıyor (§1.1'deki senaryo); konsol temiz |
| P-4 ✋ | **Kayıt durumu göstergesi** (Saved / Saving… / Not saved) + yazma hatasında görünür uyarı ve "Save to file" önerisi. `console.warn`'dan ibaret sessiz yol kalkar | `Header.tsx`, `store/media.ts` (notice) | IDB yazma hatası taklit edilince uyarı görünüyor |
| P-5 ✋ | `navigator.storage.persist()` isteği (ilk kayıtta) + Settings'te durum gösterimi | `SettingsDialog.tsx` | `persisted()` sonucu Settings'te görünüyor |
| P-6 ✋ | **Çoklu sekme koruması:** Web Locks (`navigator.locks`) ile proje kilidi; ikinci sekme "Bu proje başka bir sekmede açık" uyarısı ve salt okunur açılış | `store/project.ts`, `App.tsx` | İki sekme testi: ikinci sekme yazmıyor, veri ezilmiyor |
| P-7 ✋ | **Kurtarma noktaları:** değişiklik varken 60 sn'de bir, ayrıca dosya açma, göç ve proje silme gibi riskli işlemlerden önce snapshot (proje başına son 10). "Restore previous version" listesi | `projectDb.ts`, yeni küçük dialog | Snapshot'tan geri yükleme verinin aynısını getiriyor; 11. snapshot en eskisini siliyor |
| P-8 ✋ | **Proje listesi (My Projects dialog):** New, Open, Rename, Duplicate, Delete (onay + snapshot). Sıralama `updatedAt`'e göre, ilk klibin thumbnail'i gösterilir. Home ekranı Faz 1'e kalır | yeni `ProjectsDialog.tsx`, `Header.tsx` | Yeni proje → boş durum; eski projeye dönüş verisiyle birlikte |
| P-9 ✋ | Medya yönetiminde **projeler arası referans:** Settings → "Remove copy", klip başka bir projede kullanılıyorsa uyarır | `SettingsDialog.tsx`, `store/keep.ts` | İki projede kullanılan kopya, uyarısız silinmiyor |
| P-10 ✋ | **Dosyaya kaydet / aç:** `.isproj.json` = `{ format: 'interactive-studio-project', formatVersion: 1, schemaVersion: 10, savedAt, project }`. Kayıt `showSaveFilePicker` ile, yoksa indirme ile; açma her zaman **yeni proje** olarak yapılır, mevcut proje ezilmez. Daha yeni bir şema sürümü reddedilir (açık mesajla), eski sürümler göçten geçer | yeni `lib/projectFile.ts`, `Header.tsx` | Kaydet → sil → aç = aynı veri; medya ad + boyut ile otomatik eşleşiyor; bozuk ve yeni sürüm dosyaları reddediliyor |

**Bu işin riskleri:**
- Asenkron hidrasyon başlatma sırasını değiştirir. Medya geri yükleme, proje verisi gelmeden çalışırsa klipler "offline" görünür. Önlem: P-3 kabul testi + smoke testi.
- Tek veri kaynağı değişikliği. Önlem: `localStorage` yedeği ve P-2 fikstürleri.
- Faz 1'de medya modeli değiştiğinde (fotoğraf ve ses) şema v11 olacak. P-10'daki `schemaVersion` alanı bunu taşıyacak şekilde tasarlandı.

### İş 5 — Vercel

| # | Görev | Kabul |
|---|---|---|
| V-1 | **Owner bilgisi:** deploy hangi hesap, ekip veya URL üzerinden denendi? (Bu hesapta proje yok) | Yanıt |
| V-2 ✋ | G-3/G-4'ten sonra Vercel'de proje oluşturma ve GitHub bağlantısı (Framework: Vite, Build: `npm run build`, Output: `dist`, Node 24.x). Owner onayıyla, preview deploy | Preview URL açılıyor, konsol temiz |
| V-3 | Preview'da smoke testi (açılış, boş durum, import, export) | T-6 betiği preview URL'de geçiyor |
| V-4 | Gerekirse `vercel.json` (yalnızca SPA rewrite ve cache header'ları için; uygulamada router olmadığından büyük olasılıkla gerekmez) | — |

### İş 6 — Regresyon test planı

İlke: Mümkün olduğunca **sıfır yeni bağımlılık.** Tek öneri Vitest (MIT, yalnızca geliştirme aracı). Tarayıcı testleri, Playwright yerine kurulu Edge/Chrome üzerinde bu turdaki ölçüm betiği gibi CDP ile, paketsiz yürütülür.

| # | Görev | Kapsam | Kabul |
|---|---|---|---|
| T-1 ✋ | Vitest kurulumu (dev) + `npm test` | — | Boş test seti yeşil |
| T-2 ✋ | `lib/sequence.ts` birim testleri | `buildLayout`, `computeFrame`, `itemAt`, `splitCheck`, `boundaryAt`, `fadeGain`, `transitionStyle` (crossfade, dip, slide, wipe, zoom) | Testler yeşil |
| T-3 ✋ | Store kuralları | `normalizeTransitions` (trim, hız, silme, sıralama ve split sonrası), `setOverlap`, `splitItem`, `addFx` kırpma, ripple | Testler yeşil |
| T-4 ✋ | **Eski proje fikstürleri** | v1…v10 persist JSON örnekleri → `migrate` → beklenen v10 + `normalizeDesign`, bilinmeyen stamp temizliği | Testler yeşil; P-2 bu fikstürleri kullanır |
| T-5 ✋ | `fxFrame` determinizmi ve undo/redo | Aynı `u` → aynı çıktı; history jest birleştirme | Testler yeşil |
| T-6 ✋ | **Tarayıcı smoke testi** (`scripts/smoke.mjs`, paketsiz CDP): açılış + boş durum, sentetik import, oynatma, yenileme sonrası kurtarma, export A/C (süre, kare sayısı, codec, boyut > 0) | Bu turun ölçüm betiğinin sadeleştirilmiş hâli | Dev sunucusunda ve preview URL'de geçiyor |
| T-7 ✋ | Interaktif yönlendirme | `playableChoices`, Start scene, choice cut/crossfade, sahne ve proje varsayılanı (birim testi + smoke'ta Preview açılışı) | Testler yeşil |
| T-8 | Referans kare karşılaştırması (önizleme ↔ export) | Faz 1–2 kabul ölçütü için: sabit bir projede belirli zamanlarda ekran görüntüsü ve export karesi farkı | Faz 1'e kayıtlı (Faz 0'da yalnızca tasarım) |

### İş 7 — mp4-muxer
§1.7 risk kaydı + L-5. Ek görev yok; render motoru değişmez.

---

## 3. Önerilen sıra ve onay paketleri

| Paket | Görevler | Süre tahmini | Not |
|---|---|---|---|
| **Onay 1: güvenlik ağı** | G-2, G-3, (G-4), L-1, L-5 | Kısa (yarım gün) | Diğer her şeyden önce: geri dönüş noktası ve temiz bağımlılık ağacı |
| **Onay 2: test temeli** | T-1…T-6, L-4 | 1–2 gün | P işlerinden önce: göç fikstürleri hazır olsun |
| **Onay 3: proje güvenliği** | P-1 → P-2 → P-3 → P-4 → P-5 → P-6 → P-7 → P-8 → P-10 → P-9 | 4–6 gün | Her biri ayrı commit ve ayrı kabul testi |
| **Onay 4: deploy** | V-1 yanıtı → V-2 → V-3 | Kısa | Owner hesap bilgisine bağlı |
| Karar | L-2/L-3 (BSD istisnası), M-2 için gerçek medya | — | — |

## 3a. Durum — Paket 1 tamamlandı (22 Aralık 2026)

Owner kararları: yerel git (uzak depo daha sonra, özel); `d3-ease` için sınırlı BSD-3 istisnası; `av-cliper` kaldırılsın; `mp4-muxer` 5.2.2'de sabitlensin; Vercel geliştirme bitene kadar beklesin; M-2'de reklam, sinematik ve kişisel video örnekleri kullanılsın.

| Görev | Sonuç | Commit |
|---|---|---|
| Yedek doğrulaması | SHA-256 eşleşti; çıkarılan arşiv proje ile aynı (fark yalnızca sonradan yazılan iki rapor) | — |
| G-2 / G-3 | `.gitignore`, yerel git, baseline commit + `faz0-baseline` etiketi; ayrıca `.gitattributes` (LF) | `c36a129`, `8472c97` |
| L-1 | `@webav/av-cliper` kaldırıldı (`mp4box.js`, `opfs-tools`, `internal-utils`, `wave-resampler` ile birlikte) | `faz0/paket-1` |
| L-5 | `mp4-muxer` tam `5.2.2`; risk kaydı CLAUDE.md §3'te | `faz0/paket-1` |
| L-2 / L-3 | `d3-ease` BSD-3 istisnası CLAUDE.md §3'te; lisans metni `THIRD_PARTY_NOTICES.md`'de ve `dist/`'te | `faz0/paket-1` |
| Doğrulama | Her adımdan sonra typecheck ✓, build ✓, tarayıcı smoke testi **7/7**: boş durum, import, Story Flow düğüm + bağlantı, Choice Design Studio (7 kategori), dallanan Preview'da seçim, 1080p export (301 kare, H.264 + AAC), temiz konsol | — |
| Üretim lisans ağacı | 21 MIT, 9 ISC, 1 BSD-3 (istisna) | — |

Push, uzak depo oluşturma ve deploy yapılmadı. `faz0/paket-1` owner onayıyla `main`'e birleştirildi (23 Aralık 2026).

## 3b. Durum — Paket 2 tamamlandı (23 Aralık 2026)

| Görev | Sonuç |
|---|---|
| Birleştirme | `faz0/paket-1` → `main` (fast-forward). Paket 2 `faz0/paket-2` dalında |
| T-1 | Vitest 5.1.2 (MIT) yalnızca geliştirme bağımlılığı, sürüm sabit. Yeni gelen 16 geliştirme paketi: 15 MIT, 1 Apache-2.0 (`expect-type`, TypeScript gibi dağıtılmayan araç). **Üretim ağacı değişmedi** (31 paket) |
| T-2…T-5, T-7 | 5 dosyada **61 birim testi**, Node'da ≈ 0,4 s: `sequence.ts` (layout, kare, geçiş stilleri, wipe matematiği, split ve sınırlar), store kuralları (ripple, kopya başına trim, crossfade kırpma, en fazla iki klibin üst üste binmesi, hız, fade, split, efektler), persist göçü (v1, v3, v6, v8, v10 fikstürleri + `localStorage`'dan gerçek yükleme), `fxFrame` determinizmi, undo/redo (jest, tasarım ve metin, silinmiş medyanın geri gelmemesi), interaktif yönlendirme (oynatılabilir seçimler, Cut varsayılanı, sahne ve proje tasarımı) |
| Test kalitesi | Koddaki iki kural geçici olarak bozulunca 4 test kırmızıya döndü; kod geri alındı |
| T-6 | `scripts/smoke.mjs` (paketsiz, geçici profil): **8/8** — boş durum, import, Story Flow, Choice Design Studio, dallanan Preview, 1080p export, yenileme sonrası kurtarma, temiz konsol |
| L-4 | `scripts/check-licenses.mjs`: geçiyor (21 MIT, 9 ISC, 1 onaylı BSD-3). Bildirim silinince hata veriyor (negatif kontrol) |
| Build | typecheck ✓ (test dosyaları dahil), build ✓ |

Henüz kapsanmayanlar (sonraki paketler): asenkron depolama ve çoklu proje (Paket 3 bu testlerin üstüne kurulacak), önizleme ↔ export referans kare karşılaştırması (T-8, Faz 1), gerçek medyayla ölçüm (M-2), export sonrası bellek (M-3).

## 3c. Durum — Paket 3 tamamlandı (23 Aralık 2026, owner onayıyla `main`e birleştirildi)

| Görev | Sonuç |
|---|---|
| Proje kayıt sistemi | IndexedDB `interactive-studio-projects` v1 (projeler, kurtarma noktaları, meta). Persist şeması v10 ve göçleri aynen kaldı; yalnızca depolama adaptörü değişti |
| Otomatik kayıt | ~400 ms gecikmeli yazım; üst çubukta Saved / Saving… / Not saved / Read-only; sekme gizlenirken ve kapanırken bekleyen yazım boşaltılır; hata olursa sonraki değişiklikte yeniden denenir |
| Proje listesi | Projects penceresi: Open, Rename, Duplicate, Delete (silinen projenin kurtarma noktası kalır), New project |
| Kurtarma noktaları | Açılışta, değişiklik varsa 5 dakikada bir, geçiş / geri yükleme / silme / sürüm yükseltme öncesinde; proje başına en yeni 20 |
| Çoklu sekme | Proje başına Web Lock; ikinci sekme salt okunur açılır, yazamaz (Try again / Make a copy) |
| Dosyaya kaydet / aç | `.isproj.json`, `mediaIncluded: false`; Save to file ekranı "Video files are not included" der ve videoları listeler; açılan dosya yeni proje olur, eksik videolar Locate files ile bağlanır |
| Medya yeniden ilişkilendirme | Proje değişince bağlantı ve kopyalar yeniden açılır; kopyalanan projeler aynı klip kimliklerini paylaşır; medya yalnızca hiçbir proje ya da kurtarma noktası kullanmıyorsa temizlenir (önceden açık proje dışındakiler siliniyordu) |
| Eski projeler | `localStorage` projesi bir kez içe aktarılır, anahtar bayt bayt korunur, "Imported from browser storage" + "Before upgrade" kurtarma noktaları |
| Yeni sürüm reddi | Daha yeni şemalı kayıt / dosya göç ettirilmez ve üzerine yazılmaz (salt okunur + uyarı ya da bildirim) |
| Lisans | Apache-2.0 `expect-type` ve derleme araçlarındaki diğer geliştirme lisansları (`typescript`, `detect-libc`, `lightningcss`, `graceful-fs`, `source-map-js`, `tslib`) owner onayıyla yalnızca geliştirme ortamı istisnası olarak CLAUDE.md §3'e yazıldı; üretim ağacı değişmedi |

## 4. Owner'dan beklenenler

1. **Onay 1** paketine izin (`.gitignore`, `git init` + baseline commit, `av-cliper` kaldırma, `mp4-muxer` sabitleme).
2. GitHub'da `interactive-studio` adında bir depo var mı? Yoksa özel depo oluşturulsun mu? (`gh` kurulu olmadığı için depo URL'si owner'dan gelmeli ya da web arayüzünden açılmalı.)
3. Vercel deploy'u hangi hesaptan veya hangi URL'den denendi?
4. `d3-ease` (BSD-3, Story Flow'un zorunlu geçişli bağımlılığı) için notice ile istisna kabul edilsin mi?
5. M-2 için örnek gerçek medya: 3 ürün klibi ve 6 AI klip.
6. Vitest (MIT, yalnızca geliştirme aracı) eklenmesine izin.
