/* 打包「迟到名单机房内网版」:一个免安装 Node 的单文件服务 + 前端静态文件 + bat 脚本。
 * 产物在 release-lan/迟到名单机房版/ (已 gitignore,不进仓库),整个文件夹拷到机房电脑即可。
 * 用法: npm run build:lan   (先确保 npm run build:late 已产出 apps/late/dist)
 *
 * 做法:用 esbuild 把 lan/server.mjs(连同 worker/index.js)打成单个 CJS,
 * 再用 Node 20 自带的 SEA(Single Executable Application)注入到 node.exe 副本里,
 * 得到约 80MB 的 late-server.exe;运行时资源与数据都放在 exe 同级的 www/、data/、config.json。
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lateDist = join(root, 'apps', 'late', 'dist');
const out = join(root, 'release-lan', '迟到名单机房版');
const exeName = 'late-server.exe';

if (!existsSync(join(lateDist, 'index.html'))) {
  console.error('缺少 apps/late/dist:先跑 npm run build:late(或 npm run build)。');
  process.exit(1);
}
const postjectCli = join(root, 'node_modules', 'postject', 'dist', 'cli.js');
if (!existsSync(postjectCli)) {
  console.error('缺少 postject:先跑 npm install。');
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), 'ai-fxb-lan-'));
try {
  const bundlePath = join(tmp, 'lan-server.cjs');
  const blobPath = join(tmp, 'sea-prep.blob');
  const seaConfigPath = join(tmp, 'sea-config.json');

  console.log('1/4 打包服务端脚本(esbuild)…');
  await build({
    entryPoints: [join(root, 'lan', 'server.mjs')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: bundlePath,
    logLevel: 'warning'
  });

  console.log('2/4 生成 SEA blob…');
  writeFileSync(seaConfigPath, JSON.stringify({
    main: bundlePath,
    output: blobPath,
    disableExperimentalSEAWarning: true
  }));
  execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], { stdio: 'inherit' });

  console.log('3/4 组装 ' + exeName + '(node.exe + SEA blob)…');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'www'), { recursive: true });
  const exePath = join(out, exeName);
  cpSync(process.execPath, exePath);
  execFileSync(process.execPath, [
    postjectCli, exePath, 'NODE_SEA_BLOB', blobPath,
    '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'
  ], { stdio: 'inherit' });

  console.log('4/4 拷贝前端与 bat 脚本…');
  cpSync(lateDist, join(out, 'www', 'late'), { recursive: true });
  // bat/说明文本在 Windows 资源管理器与 cmd 里需要 CRLF
  const batDir = join(root, 'lan', 'bat');
  for (const name of ['启动服务.bat', '更新迟到名单.bat', '安装开机自启.bat', '卸载开机自启.bat', '说明.txt']) {
    const text = readFileSync(join(batDir, name), 'utf8').replace(/\r?\n/g, '\r\n');
    writeFileSync(join(out, name), text, 'utf8');
  }

  const exeMB = (statSync(exePath).size / 1024 / 1024).toFixed(1);
  console.log('发布目录:' + out);
  console.log('  ' + exeName + '  ' + exeMB + ' MB');
  console.log('  www/late/  迟到名单前端');
  console.log('  启动服务.bat / 更新迟到名单.bat / 安装开机自启.bat / 卸载开机自启.bat / 说明.txt');
  console.log('把整个「迟到名单机房版」文件夹拷到机房电脑即可。');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
