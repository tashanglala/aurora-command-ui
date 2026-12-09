param(
    [int]$ParentProcessId,
    [ValidateSet("wake", "commands")]
    [string]$Mode = "wake",
    [switch]$SelfTest
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

function Send-SpeechEvent {
    param([hashtable]$EventData)
    [Console]::WriteLine((ConvertTo-Json -InputObject $EventData -Compress))
}

function Start-TranscriptReplay {
    param([hashtable]$Replay, $Result, [int]$Utterance)

    if (-not $Replay.Engine -or $Replay.Input -or -not $Result) { return $false }

    $stream = $null
    try {
        $audio = $Result.Audio
        if (-not $audio) { return $false }
        $duration = $audio.Duration.TotalSeconds
        if ($duration -le 0 -or $duration -gt 8 -or $duration * $audio.Format.AverageBytesPerSecond -gt 1MB) {
            return $false
        }

        $stream = [System.IO.MemoryStream]::new()
        $audio.WriteToWaveStream($stream)
        $stream.Position = 0
        $Replay.Engine.SetInputToWaveStream($stream)
        $Replay.Engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Single)
        $Replay.Input = $stream
        $Replay.Utterance = $Utterance
        return $true
    } catch {
        if ($stream) {
            try { $Replay.Engine.SetInputToNull() } catch { }
            $stream.Dispose()
        }
        return $false
    }
}

$engine = $null
$recognizing = $false
$utterance = 0
$replay = @{ Engine = $null; Input = $null; Utterance = 0 }
$replayCompletedEvent = "TranscriptReplayCompleted"
$events = @("SpeechDetected", "SpeechRecognized", "SpeechRecognitionRejected", "RecognizeCompleted")
$errorCode = "language-not-supported"
try {
    Add-Type -AssemblyName System.Speech
    $englishRecognizers = @(
        [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
            Where-Object { $_.Culture.TwoLetterISOLanguageName -eq "en" }
    )
    $recognizer = $englishRecognizers | Where-Object { $_.Culture.Name -eq "en-US" } | Select-Object -First 1
    if (-not $recognizer) { $recognizer = $englishRecognizers | Select-Object -First 1 }
    if (-not $recognizer) { throw "No Windows English speech recognizer is installed." }

    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($recognizer.Id)
    if ($Mode -eq "wake") {
        $phrases = [System.Speech.Recognition.Choices]::new([string[]]@(
            "Aurora I'm here wake up",
            "Aurora I am here wake up",
            "Aurora wake up I'm here",
            "Aurora wake up I am here"
        ))
        $wakeBuilder = [System.Speech.Recognition.GrammarBuilder]::new()
        $wakeBuilder.Culture = $recognizer.Culture
        $wakeBuilder.Append($phrases)
        $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($wakeBuilder))
        $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(800)
        $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(800)

        # A separate local recognizer can transcribe rejected audio without affecting wake detection.
        try {
            $replay.Engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($recognizer.Id)
            $replay.Engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
            $null = Register-ObjectEvent -InputObject $replay.Engine -EventName RecognizeCompleted -SourceIdentifier $replayCompletedEvent
        } catch {
            if ($replay.Engine) { $replay.Engine.Dispose() }
            $replay.Engine = $null
        }
    } else {
        $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
    }

    if ($SelfTest) {
        Send-SpeechEvent @{ type = "self-test"; language = $recognizer.Culture.Name; mode = $Mode; transcriptReplay = [bool]$replay.Engine }
        return
    }

    $errorCode = "service-not-allowed"
    $parentProcess = [System.Diagnostics.Process]::GetProcessById($ParentProcessId)
    if ($parentProcess.HasExited) { return }
    $errorCode = "audio-capture"
    $engine.SetInputToDefaultAudioDevice()

    foreach ($eventName in $events) {
        $null = Register-ObjectEvent -InputObject $engine -EventName $eventName -SourceIdentifier $eventName
    }
    $engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
    $recognizing = $true
    Send-SpeechEvent @{ type = "start" }

    while (-not $parentProcess.HasExited) {
        $speechEvent = Wait-Event -Timeout 1
        if (-not $speechEvent) { continue }
        Remove-Event -EventIdentifier $speechEvent.EventIdentifier
        switch ($speechEvent.SourceIdentifier) {
            "SpeechDetected" {
                $utterance++
                Send-SpeechEvent @{ type = "speech" }
            }
            "SpeechRecognized" {
                $result = $speechEvent.SourceEventArgs.Result
                if ($Mode -eq "wake" -and $result.Confidence -lt 0.60) {
                    if (-not (Start-TranscriptReplay $replay $result $utterance)) {
                        Send-SpeechEvent @{ type = "unrecognized" }
                    }
                } elseif ($result.Text) {
                    Send-SpeechEvent @{ type = "result"; text = $result.Text }
                }
            }
            "SpeechRecognitionRejected" {
                if (-not (Start-TranscriptReplay $replay $speechEvent.SourceEventArgs.Result $utterance)) {
                    Send-SpeechEvent @{ type = "unrecognized" }
                }
            }
            "TranscriptReplayCompleted" {
                $completed = $speechEvent.SourceEventArgs
                try { $replay.Engine.SetInputToNull() } catch { }
                $replay.Input.Dispose()
                $replay.Input = $null
                if ($replay.Utterance -eq $utterance) {
                    $message = @{ type = "unrecognized" }
                    if (-not $completed.Error -and -not $completed.Cancelled -and $completed.Result.Text) {
                        $message.text = $completed.Result.Text
                    }
                    Send-SpeechEvent $message
                }
            }
            "RecognizeCompleted" {
                $recognizing = $false
                if ($parentProcess.HasExited) { return }
                throw "Windows stopped voice recognition."
            }
        }
    }
} catch {
    Send-SpeechEvent @{ type = "error"; error = $errorCode }
    exit 1
} finally {
    Unregister-Event -SourceIdentifier $replayCompletedEvent -ErrorAction SilentlyContinue
    if ($replay.Engine) {
        if ($replay.Input) { $replay.Engine.RecognizeAsyncCancel() }
        $replay.Engine.Dispose()
        if ($replay.Input) { $replay.Input.Dispose() }
    }
    foreach ($eventName in $events) {
        Unregister-Event -SourceIdentifier $eventName -ErrorAction SilentlyContinue
    }
    if ($engine) {
        if ($recognizing) { $engine.RecognizeAsyncCancel() }
        $engine.Dispose()
    }
}
