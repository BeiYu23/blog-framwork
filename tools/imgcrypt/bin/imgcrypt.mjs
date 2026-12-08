#!/usr/bin/env node
/**
 * imgcrypt — hide one image behind another.
 *
 *   imgcrypt hide   --secret private.png --cover public.webp --out photo.imgc.webp [--password X]
 *   imgcrypt reveal --in photo.imgc.webp --out private.png            [--password X]
 *   imgcrypt info   --in photo.imgc.webp
 *
 * `--password` is accepted for scripting but should usually be omitted: the CLI then prompts, so the
 * password does not land in the shell history. `BLOGIFY_KEY_DEFAULT` is read as a fallback, which
 * keeps it consistent with the article encryption.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { readTrailer } from '../src/format.js';
import { hideImage, revealImage } from '../src/index.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

async function promptPassword(prompt) {
  // Hide the typed password: echoing it would put it on screen and in a recorded terminal session.
  const rl = createInterface({ input, output, terminal: true });
  const originalWrite = output.write.bind(output);
  output.write = (chunk, ...rest) => {
    // Suppress everything while the user types; the prompt itself was already printed.
    if (String(chunk).includes('\n')) return originalWrite(chunk, ...rest);
    return true;
  };
  try {
    const value = await rl.question(prompt);
    return value;
  } finally {
    output.write = originalWrite;
    rl.close();
  }
}

async function resolvePassword(args) {
  if (typeof args.password === 'string') return args.password;
  if (process.env.BLOGIFY_KEY_DEFAULT) return process.env.BLOGIFY_KEY_DEFAULT;
  const value = await promptPassword('密码: ');
  if (!value) throw new Error('密码不能为空');
  return value;
}

function require_(args, ...names) {
  for (const name of names) {
    if (typeof args[name] !== 'string') throw new Error(`缺少 --${name}`);
    return args[name];
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);

  if (command === 'hide') {
    const secretPath = require_(args, 'secret');
    const coverPath = require_(args, 'cover');
    const outPath = require_(args, 'out');
    const [secret, cover] = await Promise.all([readFile(secretPath), readFile(coverPath)]);
    const password = await resolvePassword(args);

    const wrapped = await hideImage({ secret: new Uint8Array(secret), cover: new Uint8Array(cover), password });
    await writeFile(outPath, wrapped);
    console.log(`✓ ${outPath}  (${(wrapped.length / 1024).toFixed(1)} KB，封面 ${(cover.length / 1024).toFixed(1)} KB)`);
    return;
  }

  if (command === 'reveal') {
    const inPath = require_(args, 'in');
    const outPath = require_(args, 'out');
    const bytes = new Uint8Array(await readFile(inPath));
    const password = await resolvePassword(args);

    const result = await revealImage(bytes, password);
    if (!result) {
      console.error('✗ 密码错误，或该文件没有加密内容');
      process.exitCode = 1;
      return;
    }
    await writeFile(outPath, result.bytes);
    console.log(`✓ ${outPath}  (${result.mime}，${(result.bytes.length / 1024).toFixed(1)} KB)`);
    return;
  }

  if (command === 'info') {
    const inPath = require_(args, 'in');
    const bytes = new Uint8Array(await readFile(inPath));
    const found = readTrailer(bytes);
    if (!found) {
      console.log('普通图片，没有加密内容');
      return;
    }
    const { header } = found;
    console.log(`加密图片
  封面:      ${(found.coverLength / 1024).toFixed(1)} KB
  隐藏图片:  ${header.mime}，${(header.payloadLength / 1024).toFixed(1)} KB（密文）
  KDF:       PBKDF2-SHA256 × ${header.kdfIterations}
  版本:      ${header.version}`);
    return;
  }

  console.error(
    [
      '用法:',
      '  imgcrypt hide   --secret <图> --cover <封面> --out <输出> [--password <密码>]',
      '  imgcrypt reveal --in <加密图> --out <输出> [--password <密码>]',
      '  imgcrypt info   --in <文件>',
      '',
      '不传 --password 时会提示输入，避免密码进入 shell 历史。',
      '也可以用环境变量 BLOGIFY_KEY_DEFAULT。',
    ].join('\n'),
  );
  process.exitCode = command ? 1 : 0;
}

main().catch((error) => {
  console.error(`✗ ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
