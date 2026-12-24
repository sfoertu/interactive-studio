# Third-party notices

## Bundled npm packages (besides the UI stack in package.json)

| Package | Use | License |
|---|---|---|
| [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) 5.2.2 | MP4 container for the export | MIT, Copyright (c) 2023 Vanilagy |
| [d3-ease](https://github.com/d3/d3-ease) 3.0.2 | Easing curves, pulled in by `@xyflow/react` (via `d3-zoom` → `d3-transition`) for Story Flow pan / zoom | BSD-3-Clause, Copyright 2010-2026 Mike Bostock; Copyright 2001 Robert Penner (limited exception, see CLAUDE.md §3) |


Interactive Studio includes shader code adapted from the open-source projects below. Each is used under
the MIT License; the full notices are reproduced here as the license requires. No PixiJS / pixi-filters
package is installed: the GLSL was ported into `src/lib/gl/shaders.ts` and the transition formulas into
`src/lib/sequence.ts` (each with a header naming its source).

| Feature | Source file | Author / copyright | License |
|---|---|---|---|
| Bloom | [src/advanced-bloom/advanced-bloom.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/advanced-bloom/advanced-bloom.frag), [extract-brightness.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/advanced-bloom/extract-brightness.frag) | Mathew Groves, Chad Engler (pixi-filters) | MIT |
| Shockwave | [src/shockwave/shockwave.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/shockwave/shockwave.frag) | Mathew Groves, Chad Engler (pixi-filters) | MIT |
| Zoom Blur | [src/zoom-blur/zoom-blur.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/zoom-blur/zoom-blur.frag) | Mathew Groves, Chad Engler (pixi-filters); `rand()` from byteblacksmith.com as credited in the file | MIT |
| CRT | [src/crt/crt.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/crt/crt.frag) | Mathew Groves, Chad Engler (pixi-filters) | MIT |
| Pixelate | [src/pixelate/pixelate.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/pixelate/pixelate.frag) | Mathew Groves, Chad Engler (pixi-filters) | MIT |
| Vintage Film (sepia, vignette, scratches, noise) | [src/old-film/old-film.frag](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/old-film/old-film.frag) | Mathew Groves, Chad Engler (pixi-filters); file has no other credited upstream | MIT |
| Directional Wipe transition | [transitions/DirectionalWipe.glsl](https://github.com/gl-transitions/gl-transitions/blob/ae34704d1239beb3a951c97f166865986557e074/transitions/DirectionalWipe.glsl) | gre (file header: `License: MIT`) | MIT |
| Zoom transition | [transitions/SimpleZoom.glsl](https://github.com/gl-transitions/gl-transitions/blob/ae34704d1239beb3a951c97f166865986557e074/transitions/SimpleZoom.glsl) | 0gust1 (file header: `License: MIT`) | MIT |
| Whip Pan transition | [transitions/WhipPan.glsl](https://github.com/gl-transitions/gl-transitions/blob/938f483816ad85bfb93d5ea20201e9be211f3d07/transitions/WhipPan.glsl) | gre (file header: `License: MIT`); no other credited upstream | MIT |
| Light Streaks transition | [transitions/LightStreaks.glsl](https://github.com/gl-transitions/gl-transitions/blob/938f483816ad85bfb93d5ea20201e9be211f3d07/transitions/LightStreaks.glsl) | gre (file header: `License: MIT`); no other credited upstream | MIT |

Repositories checked at the commits linked above: pixijs/filters `bbad64d` (package `pixi-filters` 6.1.5,
`"license": "MIT"`) and gl-transitions/gl-transitions `ae34704` and `938f483` (repository LICENSE: MIT;
individual transitions may name their own license in the header — all four files used here say MIT).

---

## pixi-filters — https://github.com/pixijs/filters

The MIT License

Copyright (c) 2013-2025 Mathew Groves, Chad Engler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

---

## gl-transitions — https://github.com/gl-transitions/gl-transitions

MIT License

Copyright (c) 2017-present gl-transitions contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Note: Individual transitions in the transitions/ directory may have their own
license specified in their file header comments. When no license is specified,
the transition is covered by this MIT license.

---

## mp4-muxer — https://github.com/Vanilagy/mp4-muxer

MIT License

Copyright (c) 2023 Vanilagy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## d3-ease — https://github.com/d3/d3-ease

Copyright 2010-2026 Mike Bostock
Copyright 2001 Robert Penner
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
