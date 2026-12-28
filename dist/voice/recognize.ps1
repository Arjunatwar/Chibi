# Persistent Windows recognizer. Audio travels over stdin and stays in memory.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$rec = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
  Where-Object { $_.Culture.TwoLetterISOLanguageName -eq 'en' } | Select-Object -First 1
if (!$rec) { throw 'Install English Speech Recognition in Windows Language settings.' }
function New-Recognizer([bool]$follow, [bool]$keywordOnly = $false) {
  $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($rec)
  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(560)
  $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(750)
  $wake = [System.Speech.Recognition.Choices]::new([string[]]@(
    'Chibi','Hey Chibi','Hi Chibi','Okay Chibi','Chibi Chibi','Chee Bee','Hey Chee Bee'
  ))
  $commands = [System.Speech.Recognition.Choices]::new([string[]]$vocabulary)
  foreach ($mode in @('wake','command','free')) {
    if ($keywordOnly -and $mode -ne 'wake') { continue }
    $g = [System.Speech.Recognition.GrammarBuilder]::new()
    $g.Culture = $rec.Culture
    if ($mode -eq 'wake' -or !$follow) { $g.Append($wake) }
    elseif ($mode -eq 'command') { $g.Append($wake,0,1) }
    if ($mode -eq 'command') { $g.Append($commands) }
    if ($mode -eq 'free') { $g.AppendDictation() }
    $grammar = [System.Speech.Recognition.Grammar]::new($g)
    $grammar.Name = $mode
    $engine.LoadGrammar($grammar)
  }
  if (!$follow -and !$keywordOnly) {
    # Let ordinary speech compete with the wake grammar.
    $dict = [System.Speech.Recognition.DictationGrammar]::new()
    $dict.Name = 'ambient'
    $engine.LoadGrammar($dict)
  }
  return $engine
}
$vocabulary = [Console]::ReadLine() | ConvertFrom-Json
$engines = @{}
try {
  while ($null -ne ($line = [Console]::ReadLine())) {
    try {
      $follow = $line[0] -eq '1'
      if (!$engines.ContainsKey($follow)) { $engines[$follow] = New-Recognizer $follow }
      $engine = $engines[$follow]
      $wav = [IO.MemoryStream]::new([Convert]::FromBase64String($line.Substring(1)), $false)
      try {
        $engine.SetInputToWaveStream($wav)
        $r = $engine.Recognize()
        if (!$r -and !$follow -and $wav.Length -lt 85000) {
          $engine.SetInputToNull()
          $wav.Position = 0
          if (!$engines.ContainsKey('keyword')) { $engines['keyword'] = New-Recognizer $false $true }
          $engine = $engines['keyword']
          $engine.SetInputToWaveStream($wav)
          $r = $engine.Recognize()
        }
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
} finally { foreach ($engine in $engines.Values) { $engine.Dispose() } }
