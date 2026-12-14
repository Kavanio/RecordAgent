#!/usr/bin/env node

/**
 * 将 Tauri 各平台构建产物归档为固定文件名的 Release 资产，
 * 确保 GitHub Releases 的 `releases/latest/download/<文件名>` 直链跨版本稳定可用。
 *
 * 用法：
 *   node scripts/stage-release-assets.mjs --platform <macos-arm64|macos-x64|windows-x64|linux-x64> [--bundle-dir <dir>] [--out-dir <dir>]
 */
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultBundleDir = path.join(rootDir, 'agent-frontend', 'src-tauri', 'target', 'release', 'bundle');
const defaultOutDir = path.join(rootDir, 'dist-release');

const PLATFORM_SPECS = {
  'macos-arm64': [
    { subdir: 'dmg', match: (name) => name.endsWith('.dmg'), targetName: 'RecordAgent-macos-arm64.dmg' },
  ],
  'macos-x64': [
    { subdir: 'dmg', match: (name) => name.endsWith('.dmg'), targetName: 'RecordAgent-macos-x64.dmg' },
  ],
  'windows-x64': [
    {
      subdir: 'nsis',
      match: (name) => name.endsWith('-setup.exe') || name.endsWith('.exe'),
      prefer: (name) => name.endsWith('-setup.exe'),
      targetName: 'RecordAgent-windows-x64-setup.exe',
    },
    { subdir: 'msi', match: (name) => name.endsWith('.msi'), targetName: 'RecordAgent-windows-x64.msi' },
  ],
  'linux-x64': [
    { subdir: 'deb', match: (name) => name.endsWith('.deb'), targetName: 'RecordAgent-linux-amd64.deb' },
    { subdir: 'appimage', match: (name) => name.endsWith('.AppImage'), targetName: 'RecordAgent-linux-amd64.AppImage' },
  ],
};

function parseArgs(argv) {
  let platform = '';
  let bundleDir = defaultBundleDir;
  let outDir = defaultOutDir;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--platform') {
      platform = argv[i + 1] ?? '';
      i += 1;
    } else if (arg === '--bundle-dir') {
      bundleDir = path.resolve(argv[i + 1] ?? '');
      i += 1;
    } else if (arg === '--out-dir') {
      outDir = path.resolve(argv[i + 1] ?? '');
      i += 1;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }

  if (!platform || !Object.hasOwn(PLATFORM_SPECS, platform)) {
    throw new Error(
      `请通过 --platform 指定有效平台（可选：${Object.keys(PLATFORM_SPECS).join(', ')}），实际为：${JSON.stringify(platform)}`,
    );
  }
  return { platform, bundleDir, outDir };
}

const { platform, bundleDir, outDir } = parseArgs(process.argv.slice(2));
const specs = PLATFORM_SPECS[platform];

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

for (const spec of specs) {
  const dirPath = path.join(bundleDir, spec.subdir);
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    throw new Error(`未找到安装包输出目录 ${dirPath}：${error instanceof Error ? error.message : String(error)}`);
  }

  let candidates = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && spec.match(entry.name))
    .map((entry) => entry.name)
    .sort();

  if (spec.prefer && candidates.length > 1) {
    const preferred = candidates.filter((name) => spec.prefer(name));
    if (preferred.length === 1) {
      candidates = preferred;
    }
  }

  if (candidates.length !== 1) {
    throw new Error(
      `期望在 ${dirPath} 中找到唯一安装包，实际匹配 ${candidates.length} 个：${JSON.stringify(candidates)}`,
    );
  }

  const sourcePath = path.join(dirPath, candidates[0]);
  const info = await stat(sourcePath);
  if (info.size <= 0) {
    throw new Error(`安装包文件为空：${sourcePath}`);
  }

  const targetPath = path.join(outDir, spec.targetName);
  await copyFile(sourcePath, targetPath);
  const sizeMiB = (info.size / (1024 * 1024)).toFixed(2);
  console.log(`已归档 [${platform}] ${candidates[0]} -> ${spec.targetName} (${sizeMiB} MiB)`);
}
