'use strict';
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');

function validClip(audio) {
  if (typeof audio !== 'string' || audio.length > 560000 || audio.length < 512) return false;
  const b = Buffer.from(audio, 'base64');
  return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 16) === 'WAVEfmt ' &&
    b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 && b.readUInt32LE(24) === 16000 &&
    b.readUInt16LE(34) === 16 && b.toString('ascii', 36, 40) === 'data' && b.readUInt32LE(40) === b.length - 44;
}

function createRecognizer(vocabulary) {
  let child, pending, idle;
  const unavailable = { mode: 'error' };
  function dispose() {
    const worker = child;
    child = null;
    clearTimeout(idle);
    worker?.kill();
    pending?.(unavailable);
  }
  function recognize(audio, follow = false) {
    if (!validClip(audio)) return Promise.resolve({ mode: 'empty' });
    if (pending) return Promise.resolve({ mode: 'busy' });
    clearTimeout(idle);
    if (!child) {
      const worker = child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive',
        '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'recognize.ps1')],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      const failed = () => { if (worker === child) dispose(); };
      worker.on('error', failed).on('exit', failed);
      worker.stdin.on('error', failed);
      createInterface({ input: worker.stdout }).on('line', line => {
        if (worker !== child) return;
        try { pending?.(JSON.parse(line)); } catch { dispose(); }
      });
      worker.stdin.write(JSON.stringify(vocabulary) + '\n');
    }
    return new Promise(resolve => {
      const timer = setTimeout(dispose, 8000);
      pending = result => {
        pending = null;
        clearTimeout(timer);
        if (child) idle = setTimeout(dispose, 90000).unref();
        resolve(result);
      };
      child.stdin.write((follow ? '1' : '0') + audio + '\n');
    });
  }
  return { recognize, dispose };
}

const wake = /^(?:(?:hey|hi|ok(?:ay)?|suno)\s+)?(?:chibi|chiby|chibby|chibbi|chivi|cheebi|cheebee|chibee|shibi|chi[\s-]+bi|chee[\s-]+bee)\b[\s,.:!?-]*/i;
function parseSpeech(result, follow, speaker) {
  const text = String(result.text || '').trim();
  const prefix = wake.test(text);
  if (!text || (!prefix && !follow) || !Number.isFinite(result.confidence)) return null;
  const fixed = result.mode === 'command' || result.mode === 'wake';
  const minimum = speaker ? (fixed ? 0.82 : 0.68) : (fixed ? 0.62 : 0.39);
  if (result.confidence < minimum || (prefix && result.first < (speaker ? 0.65 : 0.35))) return null;
  const command = prefix ? text.replace(wake, '').replace(wake, '').trim() : text;
  if (command.length > 600 || (!prefix && !command)) return null;
  return { command, fixed, prefix };
}
module.exports = { createRecognizer, parseSpeech, validClip };
