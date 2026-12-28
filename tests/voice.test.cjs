'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createRecognizer, validClip, parseSpeech } = require('../dist/voice/recognizer.cjs');
const { vocabulary, parseCommand } = require('../dist/voice/commands.cjs');
function speak(phrase) {
  const raw = execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
    'Add-Type -AssemblyName System.Speech',
    '$s=[System.Speech.Synthesis.SpeechSynthesizer]::new()',
    '$stream=[IO.MemoryStream]::new()',
    '$fmt=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,16,1)',
    '$s.SetOutputToAudioStream($stream,$fmt)',
    '$s.Speak($env:CHIBI_TEST)',
    '$s.Dispose()',
    '[Console]::Write([Convert]::ToBase64String($stream.ToArray()))'
  ].join('; ')],{encoding:'utf8',windowsHide:true,env:{...process.env,CHIBI_TEST:phrase}}).trim();
  const pcm=Buffer.from(raw,'base64');
  const header=Buffer.from('524946460000000057415645666d74201000000001000100803e0000007d0000020010006461746100000000','hex');
  header.writeUInt32LE(36+pcm.length,4); header.writeUInt32LE(pcm.length,40);
  return Buffer.concat([header,pcm]).toString('base64');
}
module.exports.speak = speak;
if (require.main === module) {
  test('commands are distinct from prompts, refusals and message confirmation', () => {
    assert.equal(parseCommand('open AI workspace').tab,'chat');
    assert.equal(parseCommand('open 3D studio').tab,'studio3d');
    assert.equal(parseCommand('Open Notepad').action,'app.launch');
    assert.equal(parseCommand('please do not open Notepad'), null);
    assert.equal(parseCommand('type delete everything').confirm,true);
    assert.equal(parseCommand('confirm send').type,'confirm');
    assert.equal(parseCommand('open Chrome and search for GPU drivers').args.browser,'chrome');
    assert.equal(parseCommand('generate an image of clouds').confirm,true);
    assert.equal(parseCommand('open video studio').tab,'video');
    assert.equal(parseCommand('switch to Mochi').id,'mochi');
    assert.equal(parseCommand('open notepad & calc'),null);
    assert.equal(parseCommand('start conversation').enabled,true);
  });
  test('optional address is stripped only at the start, speaker threshold still applies', () => {
    const r = {mode:'command',text:'Hey Chibi open the workspace',confidence:0.76,first:0.9};
    assert.equal(parseSpeech(r,false,false).command,'open the workspace');
    assert.equal(parseSpeech(r,false,true),null);
    assert.equal(parseSpeech({...r,text:'I heard Chibi on the television'},false,false).command,'I heard Chibi on the television');
    assert.equal(parseSpeech({...r,text:'Chibi'},false,false),null);
    assert.equal(parseSpeech({...r,text:'Open notepad'},true,false).command,'Open notepad');
    assert.equal(validClip('a'.repeat(590000)),false);
  });
  test('Windows speech engine receives 16 kHz PCM, one-shot and follow-up commands', {skip:process.platform!=='win32'},async () => {
    const worker=createRecognizer(vocabulary);
    try {
      for (const [phrase, follow, expected] of [['open notepad',false,'open notepad'],['open calculator',true,'open calculator']]) {
        const wav=speak(phrase);
        assert.ok(validClip(wav));
        const result=await worker.recognize(wav,follow);
        assert.equal(parseSpeech(result,follow,false)?.command.toLowerCase(),expected,JSON.stringify(result));
      }
    } finally {worker.dispose();}
  });
}
