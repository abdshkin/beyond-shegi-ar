# CREDITS / Атрибуция

Здесь перечислены все сторонние материалы проекта **BEYOND: ШЕГІ**. При добавлении модели, звука, шрифта или изображения обновляйте этот файл.

## 3D-модели

### Беркут — `public/models/eagle.glb`

- Название: **animated EAGLE**
- Автор: **Asim3d** — https://sketchfab.com/Asim3d
- Источник: https://sketchfab.com/3d-models/animated-eagle-8fb150270adb45aa9653e857f3fa351b
- Лицензия: **Creative Commons Attribution 4.0 International (CC BY 4.0)** — https://creativecommons.org/licenses/by/4.0/
- Файл в проекте: `public/models/eagle.glb` (3 307 436 байт; 3 858 треугольников; клип `motion4`, 86 суставов).
- Изменения в проекте: модель центрируется и масштабируется кодом, разворачивается «лицом» к зрителю (+Z); прозрачность материала переведена с `BLEND` на `alphaTest`; анимация замедляется через `timeScale = 0.25`; стык цикла сшивается перекрёстным затуханием двух действий `AnimationAction` (исходный файл не изменяется).
- Атрибуция также встроена в metadata самого GLB (`asset.extras.author`, `license`, `source`).

## Шрифты

Шрифты лежат локально в `public/fonts/` (WOFF2, вариативные, латиница + кириллица + расширенная кириллица). Покрытие казахских букв **Ө Қ І Ғ Ү Ұ Ң Ә Һ** (заглавные и строчные) проверено программно по таблице `cmap` каждого семейства (fontkit): пропусков нет.

- **Montserrat** — дисплейный шрифт (заголовки, кнопки, интерфейс). Copyright 2024 The Montserrat.Git Project Authors (https://github.com/JulietaUla/Montserrat), лицензия **SIL Open Font License 1.1** — `public/fonts/OFL-Montserrat.txt`. Файлы: `montserrat-{cyrillic-ext,cyrillic,latin-ext,latin}.woff2`.
- **Inter** — основной текстовый шрифт. Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter), лицензия **SIL Open Font License 1.1** — `public/fonts/OFL-Inter.txt`. Файлы: `inter-{cyr-ext,cyr,lat-ext,lat}.woff2`.

## Маркеры и библиотеки

- **MindAR 1.2.5** — https://github.com/hiukim/mind-ar-js, лицензия MIT (Copyright (c) 2021 hiukim). В проекте: вендорная сборка `src/vendor/mindar/*` из npm-пакета `mind-ar@1.2.5` (см. `src/vendor/mindar/LICENSE`).
- **Three.js 0.161.0** — https://threejs.org, лицензия MIT (Copyright © 2010–2024 three.js authors).
- **GSAP 3.13.0** — https://gsap.com, лицензия GreenSock Standard «No Charge» (см. условия на gsap.com/licensing).
- **Vite 7.1.7** — https://vite.dev, лицензия MIT.
- **TypeScript 5.9.3** — https://www.typescriptlang.org, лицензия Apache-2.0.

## Временные материалы (PLACEHOLDER)

- **`PLACEHOLDER-card.png` / `PLACEHOLDER-card.mind`** — тестовая карточка из примеров MindAR (`examples/image-tracking/assets/card-example/`), репозиторий https://github.com/hiukim/mind-ar-js, тег `v1.2.5`, лицензия MIT. Используется только для прототипа трекинга до получения финального `assets-src/poster.png`. В финальной сборке должна быть заменена на `public/targets/poster.mind`, скомпилированный из финального плаката.
- **Процедурный макет плаката** (`src/scene/posterBoard.ts`) — авторская графика проекта, временная подложка fallback-режима, пока нет `public/targets/poster.png`. Не является финальным плакатом и не содержит настоящего QR-кода.
- **Процедурные орнамент, портал, город, степь, трава, всадники, частицы и звук** — созданы для этого проекта в коде; внешние ассеты и аудиофайлы не используются. Координаты кольца-портала в `src/app/config.ts` — предварительные (PLACEHOLDER) до сверки с финальным плакатом.

## Хостинг

- Сайт публикуется на **GitHub Pages**: https://abdshkin.github.io/beyond-shegi-ar/ (репозиторий https://github.com/abdshkin/beyond-shegi-ar, ветка `gh-pages`). GitHub Pages предоставляет HTTPS-адрес для камеры и будущего QR-кода.
