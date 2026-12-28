# Persistent Windows recognizer. Audio travels over stdin and stays in memory.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$rec = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
  Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' } | Select-Object -First 1
if (!$rec) { throw 'Install English Speech Recognition in Windows Language settings.' }
function New-Recognizer {
  $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($rec)
  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(560)
  $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(750)
  $commands = [System.Speech.Recognition.Choices]::new([string[]]$vocabulary)
  foreach ($mode in @('command','free')) {
    $g = [System.Speech.Recognition.GrammarBuilder]::new()
    $g.Culture = $rec.Culture
    if ($mode -eq 'command') { $g.Append($commands) }
    if ($mode -eq 'free') { $g.AppendDictation() }
    $grammar = [System.Speech.Recognition.Grammar]::new($g)
    $grammar.Name = $mode
    $engine.LoadGrammar($grammar)
  }
  return $engine
}
$vocabulary = [Console]::ReadLine() | ConvertFrom-Json
$engine = New-Recognizer
try {
  while ($null -ne ($line = [Console]::ReadLine())) {
    try {
      $wav = [IO.MemoryStream]::new([Convert]::FromBase64String($line.Substring(1)), $false)
      try {
        $engine.SetInputToWaveStream($wav)
        $r = $engine.Recognize()
        $out = if (!$r) { @{mode='empty'} } else {
          @{mode=$r.Grammar.Name; text=$r.Text; confidence=$r.Confidence; first=$r.Words[0].Confidence}
        }
      } finally {
        $engine.SetInputToNull()
        $wav.Dispose()
      }
      [Console]::WriteLine(($out | ConvertTo-Json -Compress))
    } catch {
      [Console]::WriteLine((@{mode='error'; reason=$_.Exception.GetType().Name} | ConvertTo-Json -Compress))
    }
  }
} finally { $engine.Dispose() }
