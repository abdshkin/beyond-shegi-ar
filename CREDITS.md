# CREDITS / Атрибуция

Здесь перечислены все сторонние материалы проекта **BEYOND: ШЕГІ**. При добавлении модели, звука, шрифта или изображения обновляйте этот файл.

## 3D-модели

### Беркут — `public/models/eagle.glb`

- Название: **animated EAGLE**
- Автор: **Asim3d** — https://sketchfab.com/Asim3d
- Источник: https://sketchfab.com/3d-models/animated-eagle-8fb150270adb45aa9653e857f3fa351b
- Лицензия: **Creative Commons Attribution 4.0 International (CC BY 4.0)** — https://creativecommons.org/licenses/by/4.0/
- Файл в проекте: `public/models/eagle.glb` (3 307 436 байт; 3 858 треугольников; клип `motion4`, 86 суставов).
- Изменения в проекте: масштабирование и позиционирование кодом, замедление анимации через `timeScale` (без перезаписи исходного файла); при необходимости — бесшовное сшивание цикла на этапе 6.
- Атрибуция также встроена в metadata самого GLB (`asset.extras.author`, `license`, `source`).

## Маркеры и библиотеки

- **MindAR 1.2.5** — https://github.com/hiukim/mind-ar-js, лицензия MIT (Copyright (c) 2021 hiukim). В проекте: вендорная сборка `src/vendor/mindar/*` из npm-пакета `mind-ar@1.2.5` (см. `src/vendor/mindar/LICENSE`).
- **Three.js 0.161.0** — https://threejs.org, лицензия MIT (Copyright © 2010–2024 three.js authors).
- **GSAP 3.13.0** — https://gsap.com, лицензия GreenSock Standard «No Charge» (см. условия на gsap.com/licensing).
- **Vite 7.1.7** — https://vite.dev, лицензия MIT.
- **TypeScript 5.9.3** — https://www.typescriptlang.org, лицензия Apache-2.0.

## Временные материалы (PLACEHOLDER)

- **card.png / card.mind** — тестовая карточка из примеров MindAR (`examples/image-tracking/assets/card-example/`), репозиторий https://github.com/hiukim/mind-ar-js, тег `v1.2.5`, лицензия MIT. Используется только для прототипа трекинга до получения финального `poster.png`. В финальной сборке должна быть заменена на `public/targets/poster.mind`, скомпилированный из финального плаката.

## Шрифты

Не добавлены. Будут перечислены здесь с лицензией после выбора и проверки казахских глифов.

## Звук

Внешние аудиофайлы не используются. Звук синтезируется через Web Audio API (будет уточнено на этапе 7).
