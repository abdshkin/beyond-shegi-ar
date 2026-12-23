// Публикация собранного сайта (dist/) в ветку gh-pages текущего репозитория.
// Запуск: npm run deploy (сначала собирает проект).
// Требуется настроенный git-доступ к origin (например, gh auth setup-git).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('Не найдена сборка dist/index.html. Сначала выполните npm run build.');
  process.exit(1);
}

const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });

const repoUrl =
  process.env.DEPLOY_REMOTE ||
  execFileSync('git', ['remote', 'get-url', 'origin'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();

const work = join(tmpdir(), `beyond-shegi-pages-${process.pid}`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

try {
  cpSync(dist, work, { recursive: true });
  // Отключает обработку Jekyll на GitHub Pages: файлы отдаются как есть.
  writeFileSync(join(work, '.nojekyll'), '');

  run('git', ['init', '-b', 'gh-pages'], work);
  run('git', ['add', '-A'], work);
  run('git', ['commit', '-m', 'Deploy BEYOND: ШЕГІ'], work);
  run('git', ['push', '--force', repoUrl, 'gh-pages:gh-pages'], work);
  console.log('Готово: ветка gh-pages обновлена, сайт опубликован.');
} finally {
  rmSync(work, { recursive: true, force: true });
}
