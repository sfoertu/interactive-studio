# Faz 1 — Kullanıcı Deneyimi ve Arayüz Modernizasyonu: Ekran Yapısı, Akışlar ve Uygulama Planı

Sürüm 1.0 · 23 Aralık 2026 · Durum: **tasarım onayı bekliyor**. Bu belgede kod değişikliği yok.

Kapsam (owner, 23 Aralık 2026):

1. Görsel proje kategorileri ve modern başlangıç ekranı
2. Easy, Creator ve Professional çalışma modları
3. Uzun menülerin kaldırılması ve bağlama duyarlı araç panelleri
4. Canlı önizlemeli efekt ve animasyon kütüphanesi
5. Timeline, Story Flow ve Choice Design'ın korunması

Sabit kurallar: CLAUDE.md §4 tasarım sistemi (48 px üst çubuk, 260 px sol panel, 300 px sağ panel, renkler, Inter,
8 px ızgara), arayüz dili İngilizce, yeni çalışma zamanı bağımlılığı yok (framer-motion, lucide-react ve mevcut
WebGL sahnesi yeterli), render motoru ve persist şeması v10 değişmez.

---

## 1. Bugünkü durum: ölçülen sorunlar

| Alan | Bugün | Sorun |
|---|---|---|
| Açılış | Doğrudan Editor açılıyor; boşsa ortada içe aktarma alanı var | Proje türü seçilemiyor, son projeler görünmüyor. Projeler yalnızca üst çubuktaki küçük Projects penceresinden açılıyor |
| Inspector | Tek kaydırmalı panelde 7 bölüm: başlık, Start Scene, In/Out, Speed, Audio, Effects, Color, Interactive Choices, Transition (551 satır) | Seçilen klip için her şey alt alta duruyor. Bölümler kapalı olsa da liste uzun; geçiş seçilince ayrı bir panel açılıyor ama klip paneliyle aynı kalıbı kullanmıyor |
| Çift tık menüsü | 7 komut + hız seçici | Bazı komutlar (Trim, Color, Effects) yalnızca Inspector'da bir bölümü açıyor; menü ile panel aynı işi iki yoldan yapıyor |
| Araç çubuğu | Play, Split, Mark In, Mark Out, Effects, Audio, zoom | Seçime göre değişmiyor; overlay ya da efekt seçiliyken de klip araçları görünüyor |
| Efekt kütüphanesi | 11 efekt kartı; üzerine gelince monitörde önizleme | Kartlarda seçili klibin görüntüsü yok. Geçişler, yazı animasyonları ve başlık stilleri ayrı yerlerde (Inspector, Choice Design) |
| Zorluk seviyesi | Herkese aynı arayüz | Yeni kullanıcı için çok seçenek var; uzman için kısayollar ve sayısal girişler dağınık |

---

## 2. Bilgi mimarisi (önerilen)

```
Home (başlangıç ekranı)
├── Create: kategori kartları → yeni proje
├── Recent projects (proje kütüphanesi)
├── Open from file… · Recovery points
└── Mode: Easy · Creator · Professional

Workspace (bugünkü düzen korunur: 48 / 260 / esnek / 300)
├── Header: Home · proje adı + kayıt durumu · Editor | Story Flow · mod seçici · Preview · Export · Settings
├── Left panel: Media | Library (Effects · Transitions · Titles · Choice styles)
├── Center: Monitor + bağlama duyarlı araç çubuğu + Timeline   |   Story Flow
├── Right panel: bağlama duyarlı Inspector (seçime göre tek konu, sekmeli)
└── Overlay'ler: Preview · Choice Design Studio · Export · Settings
```

Ana kural: **modlar ve paneller yalnızca neyin görüneceğini değiştirir, veriyi değiştirmez.** Professional modda
yapılan bir ayar Easy modda silinmez, sıfırlanmaz ve sessizce gizlenmez. Panel bunu "2 advanced settings ·
Show in Professional" gibi küçük bir etiketle belirtir.

---

## 3. Ekran yapısı

### 3.1 Home: başlangıç ekranı

Üst çubuk aynı yerde kalır (48 px). Altında, ortalanmış tek sütun (en fazla 1120 px):

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ▶ Interactive Studio                                   [Creator ▾]  ⚙        │ 48 px
├──────────────────────────────────────────────────────────────────────────────┤
│  Create a new story                                                          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │ [görsel] │ │ [görsel] │ │ [görsel] │ │ [görsel] │ │ [görsel] │ │   +    │ │
│  │ Product  │ │Cinematic │ │ Personal │ │ Social   │ │ Learning │ │ Blank  │ │
│  │ ad 16:9  │ │ story    │ │ & vlog   │ │ vertical │ │ & quiz   │ │project │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────┘ │
│                                                                              │
│  Recent projects                                   Open from file…  Recovery │
│  ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐     │
│  │  [thumbnail]  │ │  [thumbnail]  │ │  [thumbnail]  │ │  [thumbnail]  │     │
│  │ Launch teaser │ │ Summer vlog   │ │ …             │ │ …             │     │
│  │ 4 clips·0:42  │ │ 9 clips·2:10  │ │               │ │               │     │
│  │ Edited today  │ │ Open in other │ │               │ │               │     │
│  └───────────────┘ └───────────────┘ └───────────────┘ └───────────────┘     │
│  (boşsa:) No projects yet — pick a category above to start.                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Kategori kartı:** görsel + ad + bir satır açıklama + biçim etiketi (16:9 / 9:16). Üzerine gelince kart hafifçe
  yükselir ve o kategorinin seçim düğmesi stili canlı oynar (gerçek `ChoiceButtons`, `still` değil). Reduced motion
  açıksa hareket olmaz.
- **Kategori görselleri:** stok fotoğraf ya da örnek video kullanılmaz (CLAUDE.md §1 ve §4). Satır içi SVG
  çizimler kullanılır: koyu yüzey üstünde soyut sahne ve dal biçimleri, vurgu rengi `#3B82F6` ve kategoriye özgü tek
  bir ikinci ton. Bağımlılık ve dosya eklenmez.
- **Son projeler:** Paket 3 kütüphanesinden gelir (küçük resim, ad, klip sayısı, süre, düzenlenme zamanı,
  "Open in another tab" rozeti). Kartın ⋯ menüsünde Rename, Duplicate, Save to file…, Delete bulunur.
- **Projects penceresi:** Home'a taşınır. Kurtarma noktaları ve dosya işlemleri aynı işlevlerle Home'da kalır
  (`store/library.ts` değişmez).

### 3.2 Kategoriler: ne ayarlarlar

Bir kategori yalnızca **başlangıç ayarı ve rehberlik** verir. Sahte klip, örnek metin ya da örnek medya eklemez,
çünkü klipler gerçek videolardır.

| Kategori | Biçim | Seçim stili (mevcut preset) | Yazı animasyonu | Rehber kartı (Editor'de kapatılabilir) |
|---|---|---|---|---|
| Product ad | 16:9 | Editorial | Slide Up | Hook → ürün → iki seçenek → CTA |
| Cinematic story | 16:9 | Cinema Glass | Fade | Açılış sahnesi → karar → iki dal → sonlar |
| Personal & vlog | 16:9 | Minimal Line | Word Reveal | Klipleri sıraya koy, başlık ekle |
| Social vertical | 9:16 | Sticker Tag | Pop | İlk 2 saniye kanca, kısa seçim, karar süresi açık |
| Learning & quiz | 16:9 | Numbered Pill | Typewriter | Soru sahnesi → doğru / yanlış dalı → özet |
| Interactive adventure | 16:9 | Tactical HUD | Glitch | Başlangıç → çoklu dal → sonlar |
| Blank project | 16:9 | (varsayılan) | (varsayılan) | — |

Veri: proje durumunda isteğe bağlı `category` alanı. Daha önce `offsetX` / `scale` gibi isteğe bağlı alanlarda olduğu
gibi alan yoksa "blank" sayılır ve **persist sürümü v10 kalır**. Persist'e fikstür testi eklenir. Kategori daha sonra
proje ayarlarından değiştirilebilir; değiştirmek mevcut tasarımı ezmez, yalnızca rehber kartını değiştirir.

### 3.3 Çalışma modları

Mod seçici üst çubukta, Settings'in solunda küçük bir açılır menü olarak durur (`Creator ▾`). Home'da da ilk
açılışta sorulur. Mod **bir tarayıcı tercihidir** (localStorage'da ayrı anahtar, projeye yazılmaz; Choice Design
favorileri ve ses tercihiyle aynı yöntem). Klavye: Ctrl/⌘+1·2·3 (yazı alanlarında devre dışı).

| Özellik | Easy | Creator (varsayılan) | Professional |
|---|---|---|---|
| Import, sıralama, sürükle bırak, trim tutamakları | ✓ | ✓ | ✓ |
| In/Out sayısal giriş, Mark In/Out (I/O) | — (yalnızca tutamaklar) | ✓ | ✓ |
| Split, Delete, Undo/Redo | ✓ | ✓ | ✓ |
| Hız | 0.5× / 1× / 2× | 0.5× / 1× / 2× | 0.5× / 1× / 2× |
| Ses | Volume + Mute | + Fade In/Out | + Fade In/Out |
| Renk | Presetler (Black & White, Cinematic, Reset) | + 3 kaydırıcı | + 3 kaydırıcı, sayısal değer |
| Geçişler | Crossfade, Dip to Black | Tüm türler | Tüm türler + yön, yumuşaklık, zoom payı |
| Efektler | Kütüphaneden uygula, şiddet | + başlangıç / süre | + efekte özgü parametreler |
| Overlay'ler (başlık, altyazı, logo) | Başlık + altyazı, hazır konumlar | Tümü | Tümü + % konum |
| Seçimler | Etiket + hedef, stil kartları | + Choice Design Studio | + Studio'nun tüm kategorileri |
| Story Flow | ✓ | ✓ | ✓ |
| Download Last Frame, Manage stored media | — | ✓ | ✓ |
| Zaman çizelgesi izleri | V1 + A1; overlay / efekt izi yalnızca içerik varsa | Tüm izler | Tüm izler + kısayol yardımı (?) |
| Export | MP4 1080p | MP4 1080p | MP4 1080p (ayarlar sonraki fazda) |

Kurallar:

- Easy modda gizlenen bir ayar kullanılmışsa panelde "Advanced: Fade In 0.5 s · Show in Professional" satırı çıkar
  (değer görünür, düzenlemek için tek tık). Sessizce gizlenmez, sıfırlanmaz.
- Easy modda zaman çizelgesinde içerik taşıyan bir iz asla gizlenmez.
- Mod değişince seçim, oynatma kafası ve açık paneller korunur.
- Klavye kısayollarının hepsi her modda çalışır. Easy modda yalnızca ipuçları gösterilmez.

### 3.4 Bağlama duyarlı Inspector (sağ panel, 300 px)

Panel aynı anda tek bir konu gösterir. Konuyu seçim belirler, başlıkta neyin seçili olduğu yazar. Uzun kaydırma
yerine başlığın altında **sekmeler** (segmented control) bulunur:

```
┌ Inspector ───────────────────────────┐
│ [thumb] smoke-1 · Copy 2 of 2        │  ← seçili öğe
│ ┌──────┬───────┬───────┬─────┬──────┐ │
│ │ Clip │ Audio │ Color │ FX  │Choice│ │  ← sekmeler (moda göre)
│ └──────┴───────┴───────┴─────┴──────┘ │
│  (yalnızca seçili sekmenin içeriği)  │
│                                      │
│  Advanced: 1 setting · Show          │  ← Easy modda gizlenen değer varsa
└──────────────────────────────────────┘
```

| Seçim | Panel | Sekmeler |
|---|---|---|
| Hiçbir şey | Project | Format (16:9 / 9:16), Start scene, Category, Story summary (sahne / seçim sayısı, sonlar) |
| Zaman çizelgesindeki klip kopyası | Clip | Clip (ad, In/Out, hız, Start scene) · Audio · Color · Effects · Choices |
| Media'daki klip (zaman çizelgesinde yok) | Clip (kaynak) | Clip · Choices ("Add to timeline" düğmesiyle) |
| Geçiş bandı | Transition | Tür kartları (canlı küçük önizleme) + ayarlar |
| Efekt şeridi | Effect | Intensity, Start, Duration, parametreler |
| Overlay | Title / Subtitle / Logo | Content · Style · Position · Timing |
| Story Flow düğümü | Clip | Choices sekmesi önde açılır |

- `focusInspector(section)` korunur ve doğru sekmeyi açar. Çift tık menüsü ve araç çubuğu düğmeleri doğrudan sekmeye
  gider.
- Son kullanılan sekme seçim türüne göre oturum boyunca hatırlanır.
- Mevcut bileşenler parçalanarak taşınır (Inspector.tsx 551 satır → sekme başına bir dosya). Mantık ve store
  çağrıları değişmez.

### 3.5 Bağlama duyarlı araç çubuğu ve kısaltılmış menüler

Araç çubuğu (zaman çizelgesinin üstünde) seçime göre değişir. Sol grup sabit (Play, Undo, Redo), orta grup bağlama
göre değişir, sağ grup sabit (zoom, Fit):

| Seçim | Orta grup |
|---|---|
| Klip kopyası | Split · Trim · Speed ▾ · Effects · Audio · Color |
| Geçiş | Type ▾ · Duration · Remove |
| Efekt | Intensity · Duplicate · Delete |
| Overlay | Edit text · Style · Delete |
| Hiçbir şey | Add title · Add subtitle · Add logo · Effects |

Çift tık menüsü 7 komuttan **en sık 4 komut + More ▸** düzenine iner: Split, Speed, Effects, Delete; More altında Trim,
Color, Download Last Frame. Easy modda More altında yalnızca Color kalır. Mevcut kurallar (Split'in devre dışı
kalma koşulları, Esc ile kapanma, oynatma kafasının yerinde kalması) aynen korunur.

### 3.6 Library: canlı önizlemeli efekt ve animasyon kütüphanesi (sol panel)

Sol panelde iki sekme olur: **Media | Library**. Bugünkü "Effects" sekmesi Library'ye dönüşür. Library'nin üstünde
arama alanı ve dört kategori çipi bulunur:

```
┌ Media  Library ──────────────┐
│ [🔍 Search effects…        ] │
│ (Effects)(Transitions)(Titles)(Choice styles) │
│ ┌─────────┐ ┌─────────┐      │
│ │ [canlı] │ │ [canlı] │      │  ← seçili klibin karesi üstünde efekt
│ │ Zoom In │ │ Shake   │      │
│ └─────────┘ └─────────┘      │
│ Shader effects · WebGL       │
│ ┌─────────┐ ┌─────────┐      │
│ │ Bloom   │ │ CRT     │ …    │
│ └─────────┘ └─────────┘      │
│ ★ Favorites · Recent         │
└──────────────────────────────┘
```

- **Canlı önizleme:** her kart, seçili kopyanın (yoksa oynatma kafasının altındaki klibin) **gerçek bir karesini**
  gösterir. Kare `lib/frameGrab.ts` ile bir kez alınıp ≤ 240 px'e küçültülür ve oturumda önbelleğe alınır. Kart
  durağanken efektin orta noktası (u = 0.5) **statik** olarak çizilir. Üzerine gelince ya da odaklanınca efekt
  `fxFrame(effects, u)` ile döngüde oynar. Shader efektleri paylaşılan WebGL sahnesiyle (`lib/gl/stage.ts`) çizilir.
  **Aynı anda yalnızca üzerine gelinen kart canlıdır**; böylece onlarca video ya da WebGL bağlamı açılmaz. Mevcut
  monitör önizlemesi (hover → monitörde dene) korunur.
- **Transitions:** Crossfade, Dip to Black, Slide, Directional Wipe, Zoom. Karta iki komşu klibin kareleri ile
  `transitionStyle` uygulanarak canlı geçiş oynatılır. Tıklayınca seçili geçişin türü değişir; geçiş seçili değilse
  "Select a crossfade on the timeline" ipucu çıkar. Sürükle bırak ile iki klibin birleşim noktasına bırakma Faz 1'in
  ikinci yarısındadır (bkz. F1-6).
- **Titles:** başlık / altyazı stilleri (font, Text effect ve yazı animasyonu birleşimleri, ör. "Cinema Gold · Fade",
  "Neon Tube · Neon Flicker"). Bunlar Choice Design'daki mevcut tarifleri (`TEXT_EFFECT_RECIPES`, text animation)
  yeniden kullanır. Tıklayınca oynatma kafasında başlık overlay'i ekler. Not: overlay'lerin bugün yazı animasyonu
  yok; bu Faz 1'de yeni bir özellik olur (bkz. Karar 5).
- **Choice styles:** mevcut 26 preset aynı kart bileşenleriyle (`PRESET_TRAITS` küçük resimleri). Tıklayınca seçili
  sahnenin tasarımına uygular; ayrıntılı düzenleme için "Open Choice Design Studio" düğmesi bulunur. Studio aynen kalır.
- **Erişilebilirlik:** kartlar düğme olarak çalışır (Enter / Space uygular, odaklanınca önizler), `prefers-reduced-motion`
  açıksa yalnızca statik kare gösterilir.

### 3.7 Korunan ekranlar

| Ekran | Faz 1'de değişen | Değişmeyen |
|---|---|---|
| Timeline | Araç çubuğu bağlama duyarlı; Easy modda boş izler gizli | Ölçek, sürükleme, crossfade, ripple, izler, kısayollar, `SequenceVideo` |
| Story Flow | Düğüm seçilince Inspector Choices sekmesi | Düğüm kartları, kenarlar, bağlantı düzenleme |
| Choice Design Studio | Library'den açılabilir | 7 kategori, sahne, tüm presetler ve animasyonlar |
| Preview, Export | — | Tamamı |
| Proje kütüphanesi | Arayüzü Home'a taşınır | `store/library.ts`, otomatik kayıt, kurtarma noktaları, kilitler |

---

## 4. Kullanıcı akışları

**A. İlk açılış (proje yok)**
1. Home açılır. Mod sorusu çıkar: "How do you like to work?" Easy / Creator / Professional, her birinde bir satır
   açıklama; sonradan değiştirilebilir.
2. Kullanıcı kategori kartına tıklar (ör. Social vertical) → proje 9:16 ve Sticker Tag ile oluşur → Editor açılır,
   içe aktarma alanı görünür, rehber kartı Media panelinin üstündedir.
3. Videolar sürükleniyor → zaman çizelgesine sırayla eklenir (bugünkü kural).

**B. Geri dönen kullanıcı**
1. Uygulama son projeyi doğrudan açar (bugünkü davranış, hızlı başlangıç).
2. Home'a logo ya da Home düğmesiyle dönülür. Son projeler orada listelenir; başka sekmede açık olan proje rozetlidir.
   (Alternatif: her açılışta Home. Bkz. Karar 1.)

**C. Düz kurgu (Easy)**
Import → sırala → tutamaklarla kırp → Library'den efekt / geçiş → başlık ekle → Preview → Export.
Inspector'da en fazla 3 sekme görünür (Clip · Audio · Color).

**D. Dallanan hikâye (Creator)**
Import → Story Flow'da düğümleri bağla (seçim oluşur) → Inspector Choices sekmesi: etiket, hedef, geçiş →
Library › Choice styles'dan stil → gerekirse Choice Design Studio → Preview'da seçimleri dene → Export (düz kurgu
notu).

**E. Hassas düzenleme (Professional)**
Klip seç → araç çubuğunda Trim → In/Out sayısal giriş veya I/O → geçiş seç → yön / yumuşaklık → efekt şeridi →
parametreler → S ile böl, Delete ile kaldır.

**F. Mod değiştirme**
Creator'dan Easy'ye geçilince seçili klip ve sekme korunur. Gizlenen bir değer kullanılıyorsa "Advanced" satırı
görünür → "Show in Professional" ile tek tıkla moda geçilir.

**G. Efekt deneme**
Klip seçili → Library › Effects → kartlar seçili klibin karesini gösterir → üzerine gel: kart canlı oynar, monitör
önizler → tıkla: oynatma kafasında uygulanır, efekt şeridi seçilir, Inspector Effect paneline geçer → Ctrl+Z geri
alır.

---

## 5. Uygulama planı (onaydan sonra)

Her paket ayrı dalda yapılır, sonunda typecheck, build, birim testleri, lisans kontrolü ve smoke testi bir kez
çalıştırılır. Her paketin sonunda onay alınır, push ya da deploy yapılmaz.

| Paket | İçerik | Testler | Tahmini büyüklük | Risk |
|---|---|---|---|---|
| **F1-0** Tasarım temeli | Ortak bileşenler: `Tabs` (segmented), `Card`, `Chip`, `SearchField`, `Popover` menü; `ui.tsx` ve mevcut desenlerle (RowAction, dialog çerçevesi). Ekran görüntüsü tabanlı görsel kontrol betiği (smoke'un yardımcısı) | Bileşen birim testleri yok (DOM yok); smoke ekran görüntüleri | Küçük | Düşük |
| **F1-1** Mod altyapısı | `store/ui.ts`: mod tercihi (localStorage ayrı anahtar), `useFeature(key)` kapısı, mod seçici, Ctrl+1/2/3, "Advanced" satırı bileşeni. Arayüz henüz değişmez; Creator = bugünkü görünüm | Birim: tercih okuma / yazma, özellik matrisi. Smoke: mod değişince veri aynı | Küçük | Düşük |
| **F1-2** Bağlama duyarlı Inspector | Inspector'ı Project / Clip / Transition / Effect / Overlay panellerine ve sekmelere böl; `focusInspector` → sekme; mod kapıları; Easy'deki "Advanced" satırları | Smoke: her seçim türünde doğru panel; In/Out iki yönlü bağ; mevcut testid'ler korunur | Orta-büyük | Orta: en çok kullanılan panel. Mantık taşınmaz, yalnızca yerleşim değişir |
| **F1-3** Araç çubuğu ve menüler | Bağlama duyarlı araç çubuğu, 4 + More çift tık menüsü, Easy'de boş izlerin gizlenmesi (içerikliler her zaman görünür) | Smoke: Split / Delete / Download Last Frame yolları, kısayollar | Orta | Düşük-orta |
| **F1-4** Home ve kategoriler | Home ekranı, kategori kartları (SVG çizimler), son projeler (Paket 3 kütüphanesi), ilk açılış mod sorusu, isteğe bağlı `category` alanı + fikstür, rehber kartı | Birim: kategori → başlangıç ayarı, eksik alan = blank. Smoke: kategoriden proje, son projeden açma, Projects işlevleri Home'da | Orta | Orta: CLAUDE.md §5.1 açılış kuralı değişir (Karar 1) |
| **F1-5** Library — efektler | Arama, kategori çipleri, favoriler / son kullanılanlar (tarayıcı tercihi), seçili klibin karesiyle statik kart + tek canlı kart, WebGL efektleri paylaşılan sahnede | Birim: kare önbelleği anahtarı, filtre / arama. Smoke: kart önizlemesi veriyi değiştirmez, uygulama tek undo adımı, aynı anda tek WebGL bağlamı | Orta-büyük | Orta: performans; ölçüm M-3 ile birlikte (bellek) |
| **F1-6** Library — geçişler, başlıklar, seçim stilleri | Geçiş kartları (iki komşu kare), birleşim noktasına sürükle bırak, başlık stilleri (overlay'e yazı animasyonu: Karar 5), Choice styles kartları | Birim: overlay animasyonu `fxFrame` gibi saf ve deterministik; export aynı kareyi üretir. Smoke: export kare sayısı ve konsol | Büyük | Orta-yüksek: overlay animasyonu export'a da girmeli (render motoru değişmez, yalnızca overlay çizimi genişler) |
| **F1-7** Cila ve doğrulama | Odak sırası, klavye, reduced motion, boş durum metinleri, ui-consistency doğrulaması, gerçek medyayla ölçüm (M-2: reklam, sinematik, kişisel örnekler) | Tam smoke + yeni senaryolar, ekran görüntüsü karşılaştırması | Küçük-orta | Düşük |

Sıra: F1-0 → F1-1 → F1-2 → F1-3 → F1-4 → F1-5 → F1-6 → F1-7. Home (F1-4) bağımsızdır ve istenirse öne alınabilir.

Ortak koruma kuralları:
- Persist v10 değişmez. Yeni alanlar isteğe bağlıdır ve fikstür testiyle eklenir.
- Mevcut `data-testid`'ler korunur; smoke testinin 15 senaryosu her pakette geçmelidir.
- Undo / redo kapsamı değişmez; Library'den uygulama ve stil değişikliği tek adımdır.
- Preview ve Export kodu değişmez (yalnızca F1-6'daki overlay animasyonu, onay alınırsa, monitör ve export'ta aynı saf
  fonksiyonla çizilir).

---

## 6. Owner kararı gereken konular

1. **Açılış:** CLAUDE.md §5.1 "Editor'de boş durumla açılır" der.
   **Öneri:** ilk açılışta ve proje yokken Home açılsın; aksi halde son proje doğrudan açılsın ve Home logo / düğmeyle
   açılsın. Alternatif: her açılışta Home.
2. **Varsayılan mod:** **Öneri:** Creator (bugünkü özellik seti), ilk açılışta seçim sorulur. Alternatif: Easy.
3. **Easy modda panel genişlikleri:** §4 260 / 300 px panelleri sabit tutar. **Öneri:** genişlikler her modda aynı
   kalsın, yalnızca içerik azalsın.
4. **Kategori listesi:** önerilen 6 kategori + Blank uygun mu? (Product ad, Cinematic story, Personal & vlog, Social
   vertical, Learning & quiz, Interactive adventure.)
5. **Overlay yazı animasyonu (F1-6):** Titles kütüphanesinin anlamlı olması için başlık overlay'lerine yazı animasyonu
   gerekir. Bu yeni bir özellik ve export'u da etkiler. Faz 1'e alınsın mı, yoksa Titles yalnızca statik stillerle mi
   başlasın?
6. **Kategori görselleri:** satır içi SVG soyut çizimler (öneri) mi, yoksa owner'ın sağlayacağı özgün görseller mi?
   Stok görsel kullanılmayacak.
7. **Projects penceresi:** işlevleri Home'a taşınınca pencere kaldırılsın mı (öneri), yoksa hızlı erişim için kalsın mı?

Onaydan sonra F1-0 ile başlanır. İstenirse geliştirmeden önce ana ekranların (Home, Inspector sekmeleri, Library)
tıklanabilir statik tasarımları hazırlanabilir; bunlar mevcut uygulamayı değiştirmeden ayrı bir dosyada yapılır.
