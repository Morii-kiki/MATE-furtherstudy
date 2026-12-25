param(
  [Parameter(Mandatory=$true)][string]$ScriptPath,
  [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$lesson = Get-Content -LiteralPath $ScriptPath -Raw -Encoding UTF8 | ConvertFrom-Json
$null = New-Item -ItemType Directory -Path $OutputDirectory -Force
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $index = 0
  foreach ($beat in $lesson.beats) {
    $target = Join-Path $OutputDirectory ('{0:D2}.wav' -f $index)
    $voiceName = if ($beat.voice -eq 'en') { 'Microsoft Zira Desktop' } else { 'Microsoft Huihui Desktop' }
    $speechBytes = [System.Text.Encoding]::UTF8.GetBytes($voiceName + '|' + [string]$beat.speech)
    $speechHash = [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($speechBytes))
    $hashPath = $target + '.sha256'
    $cachedHash = if (Test-Path -LiteralPath $hashPath) { [System.IO.File]::ReadAllText($hashPath).Trim() } else { '' }
    if ((-not (Test-Path -LiteralPath $target)) -or $cachedHash -ne $speechHash) {
      $synth.SelectVoice($voiceName)
      $synth.Rate = if ($beat.voice -eq 'en') { -1 } else { 0 }
      $synth.Volume = 100
      $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
      $synth.SetOutputToWaveFile($target, $format)
      $synth.Speak([string]$beat.speech)
      $synth.SetOutputToNull()
      [System.IO.File]::WriteAllText($hashPath, $speechHash)
    }
    Write-Output ('Voice {0}/{1}: {2}' -f ($index + 1), $lesson.beats.Count, $beat.key)
    $index++
  }
} finally { $synth.Dispose() }
