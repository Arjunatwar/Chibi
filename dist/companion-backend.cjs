'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const MOVIE_PATTERN = /\b(netflix|prime video|amazon prime|hotstar|jiohotstar|disney\+?|vlc|mpv|mpc-hc|mpc-be|plex|crunchyroll|potplayer|kmplayer|movies?\s*&\s*tv|media player|kodi|stremio|watch.*movie)\b/i;
const PRAISE_PATTERN = /\b(good job|good girl|good work|well done|cute|cutie|adorable|sweet|sweetheart|love you|love u|proud of you|awesome|amazing|brilliant|smart|clever|genius|best|perfect|wonderful|nice job|great job|thank you|thanks|shabash|pyaari|bahut accha|accha kaam|mast|badiya|lovely|pretty|beautiful)\b/i;
const SCOLD_PATTERN = /\b(bad girl|bad bot|shut up|stupid|idiot|useless|hate you|hate u|angry|annoying|worst|dumb|nonsense|terrible|horrible|awful|disappointed|fool|behave|chup|bakwas|gussa|pagal|bekaar|gandi|badtameez|don'?t like you|stop being annoying|get lost|go away|no one likes)\b/i;
const SIT_CHAIR_PATTERN = /\b(sit\b.*chair|on your chair|take a seat|sit down|watch\s+(?:a\s+)?movie|movie time|relax|chill on|baith\s*jao?|kursi|chair\s*pe)\b/i;
const READ_BOOK_PATTERN = /\b(read\s+(?:a\s+)?book|open\s+(?:your\s+)?book|reading time|kitab\s*padh)/i;
const STAND_PATTERN = /\b(stand up|get up|come down|come here|walk around|off the chair|khade?\s*ho|utho|neeche\s*aao|chalo)\b/i;
const VOICE_ON_PATTERN = /\b(speak|talk to me|turn on voice|voice on|unmute|use voice|say it aloud|bol(?:o|na)?|sunao)\b/i;
const VOICE_OFF_PATTERN = /\b(be quiet|mute|voice off|turn off voice|text only|silent mode|don'?t speak|stop talking|chup raho|quiet mode)\b/i;
const WAKE_WORD_RE = /\b(?:hey\s+|hi\s+|ok(?:ay)?\s+|suno\s+)?(chibi|chiby|chibby|chibbi|chibie|chivi|chivee|cheebi|cheebee|chibee|shibi|sheebi|chi[\s\-]+bi|chee[\s\-]+bee|tibi|chib)\b[\s,.:!?-]*/i;
const PLAY_PATTERN = /\b(play around|do a trick|dance|spin|twirl|wave|say hi|jump|stretch|have fun|show off)\b/i;
const PLAY_ICONS_PATTERN = /\b(play\s+with\s+(?:my\s+|the\s+)?icons|mess\s+with\s+(?:my\s+|the\s+)?icons|move\s+(?:my\s+|the\s+)?icons|shuffle\s+(?:my\s+|the\s+)?icons|nudge\s+(?:an?\s+)?icon|icons?\s+se\s+khel)/i;
const RESTORE_ICONS_PATTERN = /\b(arrange\s+(?:my\s+|the\s+)?icons(?:\s+back)?|restore\s+(?:my\s+|the\s+)?icons|put\s+(?:my\s+|the\s+)?icons\s+back|reset\s+(?:my\s+|the\s+)?icons|fix\s+(?:my\s+|the\s+)?icons|icons?\s+(?:ko\s+)?wapas\s+rakh|icons?\s+arrange)/i;
const SAVE_ICONS_PATTERN = /\b(save\s+(?:my\s+|the\s+)?icon(?:s|\s+positions|\s+layout)|remember\s+(?:my\s+|the\s+)?icon(?:s|\s+positions|\s+locations))/i;
const SCREEN_VISUAL_RE = /\b(where\s+is|can\s+you\s+see|look\s+at\s+(?:my\s+)?screen|what(?:'s|\s+is)\s+on\s+(?:my\s+)?screen|find\s+the\s+.+button|search\s+button|what\s+error|read\s+this|see\s+my\s+screen|see\s+this|who(?:'s|\s+is)\s+(?:in\s+this|on\s+screen|this\s+person|that\s+person))\b/i;
const VIDEO_REVIEW_RE = /\b(review\s+(?:this|the)\s+video|what\s+do\s+you\s+think\s+(?:of|about)\s+(?:this|the)\s+video|thoughts\s+on\s+(?:this|the)\s+video|tell\s+me\s+about\s+(?:this|the)\s+video|how\s+is\s+(?:this|the)\s+video|rate\s+(?:this|the)\s+video|summarize\s+(?:this|the)\s+video|what(?:'s|\s+is)\s+this\s+video\s+about)\b/i;
const PERSON_INFO_RE = /\b(who(?:'s|\s+is)\s+(?:this|that|he|she|the\s+person|the\s+guy|the\s+girl|the\s+actor|the\s+singer|the\s+creator|in\s+this\s+video|on\s+screen)|tell\s+me\s+about\s+(?:this|that|the)\s+(?:person|guy|girl|actor|actress|artist|singer|creator|youtuber)|know\s+about\s+(?:this|that)\s+person)\b/i;
const LOCATION_WEATHER_RE = /\b(weather|temperature|temp\s+outside|forecast|rain(?:ing)?|humidity|my\s+location|where\s+am\s+i|near\s+me|sunrise|sunset|how\s+hot|how\s+cold|mausam|barish|garmi|sardi)\b/i;
const EXPLICIT_CITY_RE = /\b(?:weather|temperature|forecast|mausam|temp)\s+(?:in|at|for|of)\s+([a-zA-Z\s]{2,32})/i;

// Anti-repetition shuffle bag so Chibi never repeats the same canned line back-to-back!
const _lastPicked = new Map();
function pickFresh(key, arr) {
  if (!Array.isArray(arr) || !arr.length) return '';
  if (arr.length === 1) return arr[0];
  const prev = _lastPicked.get(key) || [];
  const pool = arr.filter((x) => !prev.includes(x));
  const chosen = (pool.length ? pool : arr)[Math.floor(Math.random() * (pool.length ? pool.length : arr.length))];
  prev.push(chosen);
  while (prev.length > Math.min(3, arr.length - 1)) prev.shift();
  _lastPicked.set(key, prev);
  return chosen;
}

const WAKE_ONLY_LINES = [
  'Hm? Yeah, listening~',
  'Yep, right here!',
  'Ooh, you called?',
  'Go ahead, I’m all ears~',
  'What’s up?',
  'I hear you! What do you need?'
];
const NOT_DESKTOP_LINES = [
  'Minimize your apps or hit Win+D first so I can reach your icons~',
  'I can’t see your icons behind these windows — press Win+D and ask again!',
  'Only when we’re on the desktop! Hide open windows first~',
  'Those icons are buried under open apps right now. Show the desktop first!'
];
const CANCEL_LINES = [
  'Okay, cancelled!',
  'Got it, skipped that~',
  'Alright, leaving it alone!',
  'No worries, cancelled!'
];
const LOC_DENY_LINES = [
  'No problem! Just mention a city name whenever you ask~',
  'Okay, keeping location off! Tell me any city instead.',
  'Got it, won’t check your location. Name a city anytime!'
];

const WMO_DESC = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast',
  45: 'foggy', 48: 'frosty fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 71: 'light snow', 73: 'snow',
  80: 'rain showers', 81: 'moderate showers', 82: 'heavy showers', 95: 'thunderstorm'
};

async function fetchJsonSafe(url, timeoutMs = 6000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

async function resolveApproxLocation() {
  const d = await fetchJsonSafe('https://ipwho.is/', 6000);
  if (d && d.success !== false && Number.isFinite(Number(d.latitude)) && Number.isFinite(Number(d.longitude))) {
    return {
      city: String(d.city || ''), region: String(d.region || ''), country: String(d.country || ''),
      lat: Number(d.latitude), lon: Number(d.longitude), updatedAt: new Date().toISOString()
    };
  }
  return null;
}

async function fetchLiveWeather(lat, lon, placeLabel = '') {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&timezone=auto`;
  const d = await fetchJsonSafe(u, 6000);
  if (!d?.current) return null;
  const c = d.current;
  return {
    place: placeLabel,
    tempC: Math.round(Number(c.temperature_2m)),
    feelsLikeC: Math.round(Number(c.apparent_temperature)),
    humidity: Math.round(Number(c.relative_humidity_2m)),
    windKmh: Math.round(Number(c.wind_speed_10m)),
    condition: WMO_DESC[c.weather_code] || 'mixed skies'
  };
}

async function lookupCityCoords(cityName) {
  const d = await fetchJsonSafe(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=en`, 6000);
  const hit = d?.results?.[0];
  if (!hit) return null;
  return { city: hit.name, region: hit.admin1 || '', country: hit.country || '', lat: hit.latitude, lon: hit.longitude };
}
const PRESS_ENTER_PATTERN = /^\s*(?:please\s+)?(?:press|hit|tap|push)\s+(?:the\s+)?enter(?:\s+key)?[!.\s]*$/i;
const MOVE_CENTER_PATTERN = /\b(?:come|go|move|walk|stay)\s+(?:to\s+|in\s+|at\s+)?(?:the\s+)?(?:middle|center|centre)\b/i;
const MOVE_TOP_LEFT_PATTERN = /\b(?:go|move|walk|climb|jump|fly|hang)\s+(?:to\s+|in\s+|into\s+)?(?:the\s+)?top[\s\-]+left(?:\s+corner|\s+edge)?\b/i;
const MOVE_TOP_RIGHT_PATTERN = /\b(?:go|move|walk|climb|jump|fly|hang)\s+(?:to\s+|in\s+|into\s+)?(?:the\s+)?top[\s\-]+right(?:\s+corner|\s+edge)?\b/i;
const MOVE_BOTTOM_LEFT_PATTERN = /\b(?:go|move|walk|sit|stay)\s+(?:to\s+|in\s+|into\s+)?(?:the\s+)?bottom[\s\-]+left(?:\s+corner|\s+edge)?\b/i;
const MOVE_BOTTOM_RIGHT_PATTERN = /\b(?:go|move|walk|sit|stay)\s+(?:to\s+|in\s+|into\s+)?(?:the\s+)?bottom[\s\-]+right(?:\s+corner|\s+edge)?\b/i;
const MOVE_CORNER_PATTERN = /\b(?:go|move|walk|hide|sit|hang)\s+(?:to\s+|in\s+|into\s+)?(?:a\s+|the\s+)?corner\b/i;
const MOVE_LEFT_PATTERN = /\b(?:go|move|walk)\s+(?:to\s+)?(?:the\s+)?left(?:\s+edge|\s+side)?\b/i;
const MOVE_RIGHT_PATTERN = /\b(?:go|move|walk)\s+(?:to\s+)?(?:the\s+)?right(?:\s+edge|\s+side)?\b/i;
const MOVE_OTHER_MONITOR_PATTERN = /\b(?:go|move|walk|hop|jump|switch|cross|come)\s+(?:to\s+|over\s+to\s+|onto\s+)?(?:the\s+)?(?:other|next|second|2nd|another)\s+(?:monitor|screen|display)\b/i;
const MOVE_MONITOR_NUM_PATTERN = /\b(?:go|move|walk|hop|jump|switch|cross|come)\s+(?:to\s+|over\s+to\s+|onto\s+)?(?:the\s+)?(?:monitor|screen|display)\s*(?:number\s*)?([1-4])\b/i;
const MOVE_FIRST_MONITOR_PATTERN = /\b(?:go|move|walk|hop|jump|switch|cross|come)\s+(?:to\s+|over\s+to\s+|onto\s+)?(?:the\s+)?(?:first|1st|primary|main)\s+(?:monitor|screen|display)\b/i;
const WALK_ACROSS_PATTERN = /\b(?:walk|go|move|cross|run)\s+(?:all\s+the\s+way\s+)?(?:across|to\s+the\s+other\s+side|end\s+to\s+end|other\s+end)\b/i;
const READ_ON_TAB_PATTERN = /\b(?:sit\s+on\s+(?:the\s+|a\s+)?tab\s+and\s+read|climb.*read|read.*on\s+(?:the\s+|a\s+)?tab)\b/i;
const CONFIRM_YES_RE = /^\s*(yes|yep|yeah|yup|ok(?:ay)?|sure|send\s*it|go\s*ahead|do\s*it|confirm|haan|ha|bhej\s*do|kar\s*do)[!.\s]*$/i;
const CONFIRM_NO_RE = /^\s*(no|nope|cancel|stop|don'?t|never\s*mind|mat\s*bhej(?:o|na)?|rehne\s*do|nahi)[!.\s]*$/i;

const COMPANION_WIN32_PS = String.raw`
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class KiraWinHelper {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr hWnd);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    public class WinInfo {
        public long hwnd;
        public string title;
        public string proc;
        public int x;
        public int y;
        public int w;
        public int h;
        public bool minimized;
        public bool maximized;
        public bool active;
    }

    public static List<WinInfo> ListNormalWindows() {
        var list = new List<WinInfo>();
        var fg = GetForegroundWindow();
        EnumWindows((hWnd, lp) => {
            if (!IsWindowVisible(hWnd)) return true;
            int exStyle = GetWindowLongW(hWnd, -20);
            if ((exStyle & 0x00000080) != 0) return true;
            int cloaked = 0;
            try { DwmGetWindowAttribute(hWnd, 14, out cloaked, 4); } catch {}
            if (cloaked != 0) return true;
            int len = GetWindowTextLengthW(hWnd);
            if (len <= 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowTextW(hWnd, sb, sb.Capacity);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title)) return true;
            if (title == "Program Manager" || title == "Settings" || title == "Windows Input Experience" ||
                title == "KIRA Companion" || title.StartsWith("KIRA Companion |") || title.StartsWith("Chibi") ||
                title == "Microsoft Text Input Application") return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            string proc = "";
            try { proc = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
            if (proc.Equals("KIRA-Companion", StringComparison.OrdinalIgnoreCase) ||
                proc.Equals("Chibi", StringComparison.OrdinalIgnoreCase) ||
                proc.Equals("TextInputHost", StringComparison.OrdinalIgnoreCase) ||
                proc.Equals("ShellExperienceHost", StringComparison.OrdinalIgnoreCase)) return true;
            RECT r;
            GetWindowRect(hWnd, out r);
            int w = Math.Max(0, r.Right - r.Left);
            int h = Math.Max(0, r.Bottom - r.Top);
            if (!IsIconic(hWnd) && (w < 120 || h < 80)) return true;
            list.Add(new WinInfo {
                hwnd = hWnd.ToInt64(),
                title = title,
                proc = proc,
                x = r.Left,
                y = r.Top,
                w = w,
                h = h,
                minimized = IsIconic(hWnd),
                maximized = IsZoomed(hWnd),
                active = (hWnd == fg)
            });
            return true;
        }, IntPtr.Zero);
        return list;
    }
}
"@ -ReferencedAssemblies System.Windows.Forms -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.Windows.Forms
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$sc = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$wins = [KiraWinHelper]::ListNormalWindows()
$action = $env:KIRA_WIN_ACTION
$mode = $env:KIRA_WIN_MODE
$targetTitle = ($env:KIRA_WIN_TITLE + "").Trim().ToLower()
$side = ($env:KIRA_WIN_SIDE + "").Trim().ToLower()

$visible = @($wins | Where-Object { -not $_.minimized })
$resultObj = [ordered]@{
    ok = $true
    action = $action
    workArea = [ordered]@{ x = $wa.X; y = $wa.Y; w = $wa.Width; h = $wa.Height }
    screen = [ordered]@{ w = $sc.Width; h = $sc.Height }
    windows = $wins
    affected = 0
}

if ($action -eq "list") {
    $fg = $wins | Where-Object { $_.active } | Select-Object -First 1
    $resultObj.activeWindow = $fg
} elseif ($action -eq "minimize_one") {
    $hwndsRaw = $env:KIRA_WIN_HWNDS
    $target = $null
    if ($hwndsRaw -match '^\d+$') {
        $id = [long]$hwndsRaw
        $target = $visible | Where-Object { $_.hwnd -eq $id } | Select-Object -First 1
    }
    if (-not $target) {
        $target = $visible | Where-Object { $_.active } | Select-Object -First 1
    }
    if (-not $target) {
        $target = $visible | Select-Object -First 1
    }
    if ($target) {
        [void][KiraWinHelper]::ShowWindow([IntPtr]$target.hwnd, 6)
        $resultObj.affected = 1
        $resultObj.hwnds = @($target.hwnd)
        $resultObj.title = $target.title
    } else {
        $resultObj.affected = 0
        $resultObj.hwnds = @()
    }
} elseif ($action -eq "minimize_all") {
    $saved = @()
    foreach ($win in $visible) {
        [void][KiraWinHelper]::ShowWindow([IntPtr]$win.hwnd, 6)
        $saved += $win.hwnd
    }
    $resultObj.affected = $saved.Count
    $resultObj.hwnds = $saved
} elseif ($action -eq "restore_all") {
    $minimized = @($wins | Where-Object { $_.minimized })
    $hwndsRaw = $env:KIRA_WIN_HWNDS
    if ($hwndsRaw) {
        $ids = @($hwndsRaw -split ',' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [long]$_ })
        $minimized = @($wins | Where-Object { $ids -contains $_.hwnd })
    }
    foreach ($win in $minimized) {
        [void][KiraWinHelper]::ShowWindow([IntPtr]$win.hwnd, 9)
    }
    $resultObj.affected = $minimized.Count
} elseif ($action -eq "arrange") {
    $targets = @($visible)
    if ($targets.Count -eq 0) {
        $resultObj.affected = 0
    } else {
        $SWP_NOZORDER = 0x0004
        $SWP_NOACTIVATE = 0x0010
        $flags = $SWP_NOZORDER -bor $SWP_NOACTIVATE
        if ($mode -eq "center_active") {
            $t = $targets | Where-Object { $_.active } | Select-Object -First 1
            if (-not $t) { $t = $targets[0] }
            $w = [int]($wa.Width * 0.72); $h = [int]($wa.Height * 0.78)
            $x = $wa.X + [int](($wa.Width - $w) / 2); $y = $wa.Y + [int](($wa.Height - $h) / 2)
            [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
            [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $x, $y, $w, $h, $flags)
            $resultObj.affected = 1
        } elseif ($mode -eq "left_half" -or $mode -eq "right_half") {
            $t = $targets | Where-Object { $_.active } | Select-Object -First 1
            if (-not $t) { $t = $targets[0] }
            $w = [int]($wa.Width / 2)
            $x = if ($mode -eq "left_half") { $wa.X } else { $wa.X + $w }
            [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
            [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $x, $wa.Y, $w, $wa.Height, $flags)
            $resultObj.affected = 1
        } elseif ($mode -eq "cascade") {
            $n = [Math]::Min($targets.Count, 8)
            $w = [int]($wa.Width * 0.68); $h = [int]($wa.Height * 0.72)
            for ($i = 0; $i -lt $n; $i++) {
                $t = $targets[$i]
                $x = $wa.X + 36 * $i; $y = $wa.Y + 32 * $i
                [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
                [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $x, $y, $w, $h, $flags)
            }
            $resultObj.affected = $n
        } elseif ($mode -eq "tile_horizontal") {
            $n = [Math]::Min($targets.Count, 6)
            $ch = [int]($wa.Height / $n)
            for ($i = 0; $i -lt $n; $i++) {
                $t = $targets[$i]
                [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
                [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $wa.X, $wa.Y + $i * $ch, $wa.Width, $ch, $flags)
            }
            $resultObj.affected = $n
        } elseif ($mode -eq "tile_vertical") {
            $n = [Math]::Min($targets.Count, 6)
            $cw = [int]($wa.Width / $n)
            for ($i = 0; $i -lt $n; $i++) {
                $t = $targets[$i]
                [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
                [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $wa.X + $i * $cw, $wa.Y, $cw, $wa.Height, $flags)
            }
            $resultObj.affected = $n
        } else {
            $n = [Math]::Min($targets.Count, 9)
            $cols = if ($n -le 1) { 1 } elseif ($n -le 4) { 2 } else { 3 }
            $rows = [int][Math]::Ceiling($n / $cols)
            $cw = [int]($wa.Width / $cols)
            $ch = [int]($wa.Height / $rows)
            for ($i = 0; $i -lt $n; $i++) {
                $col = $i % $cols
                $row = [int][Math]::Floor($i / $cols)
                $t = $targets[$i]
                [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
                [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $wa.X + $col * $cw, $wa.Y + $row * $ch, $cw, $ch, $flags)
            }
            $resultObj.affected = $n
        }
    }
} elseif ($action -eq "move") {
    $t = if ($targetTitle) {
        $wins | Where-Object { $_.title.ToLower().Contains($targetTitle) -or $_.proc.ToLower().Contains($targetTitle) } | Select-Object -First 1
    } else {
        $visible | Where-Object { $_.active } | Select-Object -First 1
    }
    if (-not $t) {
        $resultObj.ok = $false
        $resultObj.error = "No matching window found."
    } else {
        [void][KiraWinHelper]::ShowWindow([IntPtr]$t.hwnd, 9)
        $w = [int]($wa.Width / 2); $h = $wa.Height; $x = $wa.X; $y = $wa.Y
        if ($side -eq "right") { $x = $wa.X + $w }
        elseif ($side -eq "top") { $w = $wa.Width; $h = [int]($wa.Height / 2) }
        elseif ($side -eq "bottom") { $w = $wa.Width; $h = [int]($wa.Height / 2); $y = $wa.Y + $h }
        elseif ($side -eq "center") { $w = [int]($wa.Width * 0.72); $h = [int]($wa.Height * 0.78); $x = $wa.X + [int](($wa.Width - $w) / 2); $y = $wa.Y + [int](($wa.Height - $h) / 2) }
        else {
            if ($env:KIRA_WIN_W -match '^\d+$') { $w = [int]$env:KIRA_WIN_W }
            if ($env:KIRA_WIN_H -match '^\d+$') { $h = [int]$env:KIRA_WIN_H }
            if ($env:KIRA_WIN_X -match '^-?\d+$') { $x = [int]$env:KIRA_WIN_X }
            if ($env:KIRA_WIN_Y -match '^-?\d+$') { $y = [int]$env:KIRA_WIN_Y }
        }
        [void][KiraWinHelper]::SetWindowPos([IntPtr]$t.hwnd, [IntPtr]::Zero, $x, $y, $w, $h, 0x0004)
        $resultObj.affected = 1
        $resultObj.title = $t.title
    }
}
$resultObj | ConvertTo-Json -Depth 5 -Compress
`;

let lastMinimizedHwnds = [];
let windowsCache = { at: 0, data: null };

const DESKTOP_ICONS_PS = String.raw`
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class KiraDeskIcons {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32.dll")] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr h);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder sb, int max);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int sz);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int i);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool InvalidateRect(IntPtr h, IntPtr r, bool erase);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] public static extern IntPtr VirtualAllocEx(IntPtr p, IntPtr addr, UIntPtr size, uint type, uint prot);
    [DllImport("kernel32.dll")] public static extern bool VirtualFreeEx(IntPtr p, IntPtr addr, UIntPtr size, uint type);
    [DllImport("kernel32.dll")] public static extern bool ReadProcessMemory(IntPtr p, IntPtr addr, byte[] buf, UIntPtr size, out UIntPtr read);
    [DllImport("kernel32.dll")] public static extern bool WriteProcessMemory(IntPtr p, IntPtr addr, byte[] buf, UIntPtr size, out UIntPtr written);

    public class IconItem {
        public int index;
        public string name;
        public int x;
        public int y;
    }

    public static IntPtr GetDesktopLV() {
        IntPtr prog = FindWindow("Progman", null);
        IntPtr dv = FindWindowEx(prog, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (dv == IntPtr.Zero) {
            EnumWindows((h, l) => {
                IntPtr d = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (d != IntPtr.Zero) { dv = d; return false; }
                return true;
            }, IntPtr.Zero);
        }
        return dv != IntPtr.Zero ? FindWindowEx(dv, IntPtr.Zero, "SysListView32", "FolderView") : IntPtr.Zero;
    }

    public static bool IsAutoArrange(IntPtr lv) {
        if (lv == IntPtr.Zero) return false;
        return (GetWindowLongW(lv, -16) & 0x0100) != 0;
    }

    public static bool IsDesktopVisibleNow() {
        IntPtr fg = GetForegroundWindow();
        string fgCls = "";
        if (fg != IntPtr.Zero) {
            var sb = new StringBuilder(128);
            if (GetClassNameW(fg, sb, sb.Capacity) > 0) fgCls = sb.ToString();
        }
        bool desktopFg = (fgCls == "Progman" || fgCls == "WorkerW");
        int visibleApps = 0;
        bool hasMax = false;
        EnumWindows((h, l) => {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            if ((GetWindowLongW(h, -20) & 0x00000080) != 0) return true; // WS_EX_TOOLWINDOW
            int cloaked = 0;
            try { DwmGetWindowAttribute(h, 14, out cloaked, 4); } catch {}
            if (cloaked != 0) return true;
            int tlen = GetWindowTextLengthW(h);
            if (tlen <= 0) return true;
            var tsb = new StringBuilder(tlen + 1);
            GetWindowTextW(h, tsb, tsb.Capacity);
            string title = tsb.ToString().Trim();
            if (title.Length == 0 || title == "Program Manager" || title == "Settings" ||
                title == "Windows Input Experience" || title == "Microsoft Text Input Application" ||
                title == "Nahimic" || title == "KIRA Companion" || title.StartsWith("KIRA Companion ") ||
                title.StartsWith("Chibi")) return true;
            visibleApps++;
            if (IsZoomed(h)) hasMax = true;
            return true;
        }, IntPtr.Zero);
        if (visibleApps == 0) return true;
        if (hasMax) return false;
        return desktopFg;
    }

    public static List<IconItem> ReadAll(IntPtr lv) {
        var res = new List<IconItem>();
        if (lv == IntPtr.Zero) return res;
        int count = (int)SendMessage(lv, 0x1004, IntPtr.Zero, IntPtr.Zero);
        uint pid; GetWindowThreadProcessId(lv, out pid);
        IntPtr hProc = OpenProcess(0x0038, false, pid);
        if (hProc == IntPtr.Zero) return res;
        IntPtr mem = VirtualAllocEx(hProc, IntPtr.Zero, (UIntPtr)1024, 0x3000, 0x04);
        try {
            UIntPtr rw;
            for (int i = 0; i < count; i++) {
                SendMessage(lv, 0x1010, (IntPtr)i, mem);
                byte[] pt = new byte[8];
                ReadProcessMemory(hProc, mem, pt, (UIntPtr)8, out rw);
                int x = BitConverter.ToInt32(pt, 0);
                int y = BitConverter.ToInt32(pt, 4);

                IntPtr textPtr = IntPtr.Add(mem, 128);
                byte[] item = new byte[88];
                BitConverter.GetBytes(i).CopyTo(item, 4);
                BitConverter.GetBytes(textPtr.ToInt64()).CopyTo(item, 24);
                BitConverter.GetBytes(260).CopyTo(item, 32);
                WriteProcessMemory(hProc, mem, item, (UIntPtr)item.Length, out rw);
                int len = (int)SendMessage(lv, 0x1073, (IntPtr)i, mem);
                byte[] tbuf = new byte[Math.Max(2, len * 2)];
                if (len > 0) ReadProcessMemory(hProc, textPtr, tbuf, (UIntPtr)tbuf.Length, out rw);
                string name = len > 0 ? Encoding.Unicode.GetString(tbuf, 0, len * 2) : "";
                res.Add(new IconItem { index = i, name = name, x = x, y = y });
            }
        } finally {
            VirtualFreeEx(hProc, mem, UIntPtr.Zero, 0x8000);
            CloseHandle(hProc);
        }
        return res;
    }

    public static bool SetPosition(IntPtr lv, int index, int x, int y) {
        if (lv == IntPtr.Zero) return false;
        uint pid; GetWindowThreadProcessId(lv, out pid);
        IntPtr hProc = OpenProcess(0x0038, false, pid);
        if (hProc == IntPtr.Zero) return false;
        IntPtr mem = VirtualAllocEx(hProc, IntPtr.Zero, (UIntPtr)64, 0x3000, 0x04);
        try {
            UIntPtr rw;
            byte[] pt = new byte[8];
            BitConverter.GetBytes(x).CopyTo(pt, 0);
            BitConverter.GetBytes(y).CopyTo(pt, 4);
            WriteProcessMemory(hProc, mem, pt, (UIntPtr)8, out rw);
            int ok = (int)SendMessage(lv, 0x1031, (IntPtr)index, mem); // LVM_SETITEMPOSITION32
            return ok != 0;
        } finally {
            VirtualFreeEx(hProc, mem, UIntPtr.Zero, 0x8000);
            CloseHandle(hProc);
        }
    }

    public static void Refresh(IntPtr lv, int count) {
        if (lv == IntPtr.Zero) return;
        if (count > 0) SendMessage(lv, 0x1015, IntPtr.Zero, (IntPtr)(count - 1));
        InvalidateRect(lv, IntPtr.Zero, true);
    }
}
"@ -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.Windows.Forms
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$lv = [KiraDeskIcons]::GetDesktopLV()
if ($lv -eq [IntPtr]::Zero) {
  @{ ok = $false; error = "Desktop icon ListView not found." } | ConvertTo-Json -Compress
  exit 0
}
$autoArr = [KiraDeskIcons]::IsAutoArrange($lv)
$onDesk = [KiraDeskIcons]::IsDesktopVisibleNow()
$action = $env:KIRA_ICON_ACTION
$icons = [KiraDeskIcons]::ReadAll($lv)

if ($action -eq "read") {
  @{ ok = $true; autoArrange = $autoArr; onDesktop = $onDesk; count = $icons.Count; workArea = @{ w = $wa.Width; h = $wa.Height }; icons = $icons } | ConvertTo-Json -Depth 4 -Compress
} elseif ($action -eq "set_batch") {
  if ($autoArr) {
    @{ ok = $false; autoArrange = $true; error = "Windows 'Auto arrange icons' is enabled. Right-click Desktop -> View -> uncheck 'Auto arrange icons' first." } | ConvertTo-Json -Compress
    exit 0
  }
  $moves = ConvertFrom-Json $env:KIRA_ICON_MOVES
  $moved = 0
  foreach ($mv in $moves) {
    if ([KiraDeskIcons]::SetPosition($lv, [int]$mv.index, [int]$mv.x, [int]$mv.y)) {
      $moved++
    }
  }
  [KiraDeskIcons]::Refresh($lv, $icons.Count)
  @{ ok = $true; autoArrange = $false; moved = $moved; count = $icons.Count } | ConvertTo-Json -Compress
}
`;

function runIconsPs(action, moves = null) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      KIRA_ICON_ACTION: String(action || 'read'),
      KIRA_ICON_MOVES: moves ? JSON.stringify(moves) : '[]'
    };
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DESKTOP_ICONS_PS],
      { env, windowsHide: true, timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, error: err.message });
        try { resolve(JSON.parse(String(stdout || '').trim())); }
        catch (e) { resolve({ ok: false, error: `Invalid icon output: ${e.message}` }); }
      }
    );
  });
}

function runWinAction(action, opts = {}) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      KIRA_WIN_ACTION: String(action || 'list'),
      KIRA_WIN_MODE: String(opts.mode || 'grid'),
      KIRA_WIN_TITLE: String(opts.title || ''),
      KIRA_WIN_SIDE: String(opts.side || ''),
      KIRA_WIN_X: opts.x !== undefined ? String(Math.round(opts.x)) : '',
      KIRA_WIN_Y: opts.y !== undefined ? String(Math.round(opts.y)) : '',
      KIRA_WIN_W: opts.width !== undefined ? String(Math.round(opts.width)) : '',
      KIRA_WIN_H: opts.height !== undefined ? String(Math.round(opts.height)) : '',
      KIRA_WIN_HWNDS: Array.isArray(opts.hwnds) ? opts.hwnds.join(',') : ''
    };
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', COMPANION_WIN32_PS],
      { env, windowsHide: true, timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, error: err.message });
        try {
          const parsed = JSON.parse(String(stdout || '').trim());
          if (action === 'minimize_all' && Array.isArray(parsed.hwnds) && parsed.hwnds.length) {
            lastMinimizedHwnds = parsed.hwnds;
          }
          resolve(parsed);
        } catch (parseErr) {
          resolve({ ok: false, error: `Invalid window helper output: ${parseErr.message}` });
        }
      }
    );
  });
}

function detectMovieState(listResult) {
  const fg = listResult?.activeWindow;
  if (!fg || fg.minimized) return { movieMode: false, movieTitle: '' };
  const label = `${fg.title || ''} ${fg.proc || ''}`;
  const isCodeEditor = /visual studio code|antigravity|powershell|cmd\.exe|terminal|notepad|cursor/i.test(label);
  if (!isCodeEditor && MOVIE_PATTERN.test(label)) {
    return { movieMode: true, movieTitle: String(fg.title || fg.proc || 'Video') };
  }
  return { movieMode: false, movieTitle: '' };
}

async function getWindowsAndMovieState(force = false) {
  if (!force && windowsCache.data && Date.now() - windowsCache.at < 1500) {
    return windowsCache.data;
  }
  const res = await runWinAction('list');
  const movie = res.ok ? detectMovieState(res) : { movieMode: false, movieTitle: '' };
  const payload = { ...res, ...movie };
  windowsCache = { at: Date.now(), data: payload };
  return payload;
}

function detectUserMood(text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  if (VOICE_OFF_PATTERN.test(clean)) return { emotion: 'shy', animation: 'none', bubbleEmoji: '🤫', voiceToggle: 'off' };
  if (VOICE_ON_PATTERN.test(clean)) return { emotion: 'happy', animation: 'wave', bubbleEmoji: '🎤', voiceToggle: 'on' };
  if (SCOLD_PATTERN.test(clean)) return { emotion: 'sad', animation: 'sad_pout', bubbleEmoji: '💧', voiceToggle: null };
  if (PRAISE_PATTERN.test(clean)) return { emotion: 'happy', animation: 'jump_happy', bubbleEmoji: '💖', voiceToggle: null };
  if (SIT_CHAIR_PATTERN.test(clean)) return { emotion: 'cozy', animation: 'sit_chair', bubbleEmoji: '🍿', voiceToggle: null };
  if (READ_BOOK_PATTERN.test(clean)) return { emotion: 'focused', animation: 'read_book', bubbleEmoji: '📖', voiceToggle: null };
  if (STAND_PATTERN.test(clean)) return { emotion: 'happy', animation: 'stand', bubbleEmoji: '✨', voiceToggle: null };
  if (PLAY_PATTERN.test(clean)) {
    if (/\bdance\b/i.test(clean)) return { emotion: 'excited', animation: 'dance', bubbleEmoji: '🎶', voiceToggle: null };
    if (/\bspin|twirl\b/i.test(clean)) return { emotion: 'excited', animation: 'spin', bubbleEmoji: '✨', voiceToggle: null };
    if (/\bwave|say hi\b/i.test(clean)) return { emotion: 'happy', animation: 'wave', bubbleEmoji: '👋', voiceToggle: null };
    if (/\bstretch\b/i.test(clean)) return { emotion: 'cozy', animation: 'stretch', bubbleEmoji: '✨', voiceToggle: null };
    return { emotion: 'excited', animation: 'play_around', bubbleEmoji: '✨', voiceToggle: null };
  }
  return null;
}

const _modelCooldown = new Map();
let _lastGoodModel = null;

async function callCompanionGemini(ai, systemPrompt, userPrompt, tools, imageBase64 = null) {
  const baseModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
  const now = Date.now();
  const ordered = [];
  if (_lastGoodModel && (_modelCooldown.get(_lastGoodModel) || 0) <= now) ordered.push(_lastGoodModel);
  for (const m of baseModels) {
    if (!ordered.includes(m) && (_modelCooldown.get(m) || 0) <= now) ordered.push(m);
  }
  const models = ordered.length ? ordered : baseModels;
  let lastErr = null;
  const contents = imageBase64
    ? [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } }, { text: userPrompt }] }]
    : userPrompt;
  for (const model of models) {
    try {
      const config = {
        systemInstruction: systemPrompt,
        temperature: 0.84,
        maxOutputTokens: /hydrogen|3\.8|3\.5-flash$/.test(model) ? 1536 : 512,
        ...(tools ? { tools } : {}),
        ...(model.includes('hydrogen') ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {})
      };
      const genPromise = ai.models.generateContent({ model, contents, config });
      let timeoutId;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Gemini request timed out after 15s')), 15000);
      });
      const resp = await Promise.race([genPromise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
      _lastGoodModel = model;
      return { ok: true, model, response: resp };
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) _modelCooldown.set(model, Date.now() + 90_000);
      else if (/404|NOT_FOUND/i.test(msg)) _modelCooldown.set(model, Date.now() + 600_000);
    }
  }
  return { ok: false, error: lastErr ? String(lastErr.message || lastErr) : 'Gemini unavailable.' };
}

function registerCompanionRoutes(app, deps) {
  const {
    dataDir,
    getGeminiApiKey,
    GoogleGenAI,
    Type,
    executeDesktopTool,
    loadMemories,
    saveMemories,
    answerMathOrFactorial,
    openChat,
    sendInOpenChat,
    runtime
  } = deps;
  const companionDir = path.join(dataDir, 'companion');
  const stateFile = path.join(companionDir, 'state.json');

  const defaultState = {
    voiceEnabled: false,
    listenEnabled: true,
    chairX: 0.86,
    scale: 0.72,
    roamEnabled: true,
    autoMovieChair: true,
    autoMediaReact: true,
    webSearchSuggest: true,
    autoClimb: true,
    pauseInFullscreen: true,
    alwaysOnTop: true,
    cursorReact: true,
    iconPlay: true,
    directTextSend: false,
    locationEnabled: false,
    savedLocation: null,
    setupComplete: false,
    autoStart: false,
    characterId: 'cutegirl_chibi'
  };
  const iconsBackupFile = path.join(companionDir, 'desktop-icons-backup.json');

  function readIconsBackup() {
    try {
      if (fs.existsSync(iconsBackupFile)) return JSON.parse(fs.readFileSync(iconsBackupFile, 'utf8'));
    } catch {}
    return null;
  }

  function writeIconsBackup(icons) {
    const payload = { savedAt: new Date().toISOString(), icons };
    try {
      fs.mkdirSync(companionDir, { recursive: true });
      fs.writeFileSync(iconsBackupFile, JSON.stringify(payload, null, 2), 'utf8');
    } catch {}
    return payload;
  }

  async function snapshotDesktopIcons(force = false) {
    const existing = readIconsBackup();
    const cur = await runIconsPs('read');
    if (!cur.ok) return cur;
    if (!existing || force || !Array.isArray(existing.icons) || existing.icons.length === 0) {
      writeIconsBackup(cur.icons);
      return { ok: true, saved: cur.icons.length, autoArrange: cur.autoArrange, freshBackup: true };
    }
    return { ok: true, saved: existing.icons.length, currentCount: cur.icons.length, autoArrange: cur.autoArrange, freshBackup: false };
  }

  async function planDesktopIconPlay(count = 2) {
    const cur = await runIconsPs('read');
    if (!cur.ok) return cur;
    if (!cur.onDesktop) {
      return { ok: false, notOnDesktop: true, error: "I can only play with icons when we're on the desktop! Minimize apps or press Win+D first~" };
    }
    if (cur.autoArrange) {
      return { ok: false, autoArrange: true, error: "Windows 'Auto arrange icons' is on! Right-click Desktop -> View -> uncheck 'Auto arrange icons' so I can play with them." };
    }
    if (!Array.isArray(cur.icons) || cur.icons.length === 0) {
      return { ok: false, error: 'No desktop icons found to play with.' };
    }
    if (!readIconsBackup()?.icons?.length) {
      writeIconsBackup(cur.icons);
    }
    const n = Math.max(1, Math.min(4, Math.min(cur.icons.length, Number(count) || 2)));
    const pool = [...cur.icons];
    const picked = [];
    while (picked.length < n && pool.length > 0) {
      picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    const maxW = Math.max(600, (cur.workArea?.w || 1536) - 140);
    const maxH = Math.max(400, (cur.workArea?.h || 816) - 140);
    const moves = picked.map((ic) => {
      const dx = (Math.random() < 0.5 ? -1 : 1) * (90 + Math.floor(Math.random() * 140));
      const dy = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.floor(Math.random() * 110));
      let nx = Math.max(20, Math.min(maxW, ic.x + dx));
      let ny = Math.max(10, Math.min(maxH, ic.y + dy));
      if (Math.hypot(nx - ic.x, ny - ic.y) < 55) nx = Math.max(20, Math.min(maxW, ic.x + 140));
      return { index: ic.index, name: ic.name, fromX: ic.x, fromY: ic.y, x: Math.round(nx), y: Math.round(ny) };
    });
    return { ok: true, moves, total: cur.icons.length, workArea: cur.workArea || { w: 1536, h: 816 } };
  }

  async function planRestoreDesktopIcons() {
    const backup = readIconsBackup();
    if (!backup || !Array.isArray(backup.icons) || !backup.icons.length) {
      return { ok: false, error: 'No saved icon positions yet. Move or save your layout first!' };
    }
    const cur = await runIconsPs('read');
    if (!cur.ok) return cur;
    if (cur.autoArrange) {
      return { ok: false, autoArrange: true, error: "Windows 'Auto arrange icons' is on, so Windows controls icon positions automatically." };
    }
    const byName = new Map(backup.icons.map((ic) => [ic.name, ic]));
    const moves = [];
    for (const ic of cur.icons) {
      const saved = byName.get(ic.name);
      if (saved && (Math.abs(ic.x - saved.x) > 1 || Math.abs(ic.y - saved.y) > 1)) {
        moves.push({ index: ic.index, name: ic.name, fromX: ic.x, fromY: ic.y, x: saved.x, y: saved.y });
      }
    }
    if (!moves.length) {
      return { ok: true, moves: [], restored: 0, alreadyNeat: true, total: backup.icons.length, workArea: cur.workArea || { w: 1536, h: 816 } };
    }
    return { ok: true, moves, total: backup.icons.length, workArea: cur.workArea || { w: 1536, h: 816 } };
  }

  async function playWithDesktopIcons(count = 2) {
    const plan = await planDesktopIconPlay(count);
    if (!plan.ok) return plan;
    const res = await runIconsPs('set_batch', plan.moves.map((m) => ({ index: m.index, x: m.x, y: m.y })));
    if (!res.ok) return res;
    return { ok: true, moved: plan.moves.map((m) => m.name), movedCount: res.moved, total: plan.total };
  }

  async function restoreDesktopIcons() {
    const backup = readIconsBackup();
    if (!backup || !Array.isArray(backup.icons) || !backup.icons.length) {
      return { ok: false, error: 'No saved icon positions yet. Move or save your layout first!' };
    }
    const cur = await runIconsPs('read');
    if (!cur.ok) return cur;
    if (cur.autoArrange) {
      return { ok: false, autoArrange: true, error: "Windows 'Auto arrange icons' is on, so Windows controls icon positions automatically." };
    }
    const byName = new Map(backup.icons.map((ic) => [ic.name, ic]));
    const moves = [];
    for (const ic of cur.icons) {
      const saved = byName.get(ic.name);
      if (saved && (Math.abs(ic.x - saved.x) > 1 || Math.abs(ic.y - saved.y) > 1)) {
        moves.push({ index: ic.index, x: saved.x, y: saved.y });
      }
    }
    if (!moves.length) {
      return { ok: true, restored: 0, alreadyNeat: true, total: backup.icons.length };
    }
    const res = await runIconsPs('set_batch', moves);
    if (!res.ok) return res;
    return { ok: true, restored: res.moved, total: backup.icons.length, savedAt: backup.savedAt };
  }

  function readState() {
    try {
      if (fs.existsSync(stateFile)) return { ...defaultState, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) };
    } catch {}
    return { ...defaultState };
  }

  function writeState(patch) {
    const next = { ...readState(), ...(patch || {}) };
    try {
      fs.mkdirSync(companionDir, { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(next, null, 2), 'utf8');
    } catch {}
    return next;
  }

  let lastDebug = null;
  let micDiag = null;
  let pendingMessage = null; // { to, text, app, expiresAt }
  let pendingLocation = null; // { text, expiresAt }
  let pendingMediaAsk = null; // { rawKey, title, expiresAt }
  const mediaOverrides = new Map(); // rawKey -> 'video' | 'music'
  const recentReplies = [];
  const rememberReply = (line) => {
    const clean = String(line || '').trim();
    if (!clean) return;
    recentReplies.push(clean);
    while (recentReplies.length > 8) recentReplies.shift();
  };
  const hearLog = [];
  const pushHearLog = (entry) => {
    hearLog.push({ at: new Date().toISOString(), ...entry });
    if (hearLog.length > 30) hearLog.shift();
  };

  // Structured JSON logging (never logs API keys, raw typed text, or PII)
  function logEvent(level, event, meta = {}) {
    try {
      const payload = JSON.stringify({ ts: new Date().toISOString(), level, event, ...meta });
      if (level === 'error') console.error(payload);
      else console.log(payload);
    } catch {}
  }

  // Security headers + lightweight sliding-window rate limiter on /api/companion/*
  const _rateBuckets = new Map();
  function checkRateLimit(bucket, maxPerWindow, windowMs) {
    const now = Date.now();
    const list = (_rateBuckets.get(bucket) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxPerWindow) return Math.ceil((windowMs - (now - list[0])) / 1000);
    list.push(now);
    _rateBuckets.set(bucket, list);
    return 0;
  }

  app.use('/api/companion', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'POST') res.setHeader('Cache-Control', 'no-store');
    if (req.path === '/chat' || req.path === '/search-suggest') {
      const started = Date.now();
      res.on('finish', () => {
        logEvent('info', `companion${req.path.replace('/', '_')}`, { status: res.statusCode, latencyMs: Date.now() - started });
      });
    }
    if (req.path === '/chat' && req.method === 'POST') {
      const retry = checkRateLimit('chat', 25, 60_000);
      if (retry > 0) {
        res.setHeader('Retry-After', String(retry));
        return res.status(429).json({ ok: false, error: 'Too many messages too fast. Try again in a moment.' });
      }
    }
    if (req.path === '/search-suggest' && req.method === 'POST') {
      const retry = checkRateLimit('search', 12, 60_000);
      if (retry > 0) {
        res.setHeader('Retry-After', String(retry));
        return res.status(429).json({ ok: false, skipped: 'rate_limited' });
      }
    }
    next();
  });

  app.post('/api/companion/debug', (req, res) => { lastDebug = req.body || null; res.json({ ok: true }); });
  app.get('/api/companion/debug', (_req, res) => { res.json({ ok: true, debug: lastDebug }); });
  app.post('/api/companion/mic-diag', (req, res) => { micDiag = { at: new Date().toISOString(), ...(req.body || {}) }; res.json({ ok: true }); });
  app.get('/api/companion/hear-log', (_req, res) => { res.json({ ok: true, micDiag, hearLog }); });

  app.get('/api/companion/state', (_req, res) => {
    res.json({ ok: true, state: readState() });
  });

  app.post('/api/companion/state', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const patch = {};
    for (const k of ['voiceEnabled', 'listenEnabled', 'roamEnabled', 'autoMovieChair', 'autoMediaReact', 'webSearchSuggest', 'autoClimb', 'pauseInFullscreen', 'alwaysOnTop', 'cursorReact', 'iconPlay', 'directTextSend', 'locationEnabled', 'setupComplete', 'autoStart']) {
      if (typeof body[k] === 'boolean') patch[k] = body[k];
    }
    if (Number.isFinite(Number(body.chairX))) patch.chairX = Math.max(0.08, Math.min(0.92, Number(body.chairX)));
    if (Number.isFinite(Number(body.scale))) patch.scale = Math.max(0.48, Math.min(1.00, Number(body.scale)));
    if (typeof body.characterId === 'string' && body.characterId.trim()) patch.characterId = body.characterId.trim();
    const updated = writeState(patch);
    // Keep runtime WhatsApp permission aligned when user toggles Direct Send in Settings
    if (typeof patch.directTextSend === 'boolean' && runtime?.settings?.update) {
      void runtime.settings.update({
        controllingPowers: {
          whatsappMessaging: patch.directTextSend ? 'trusted_without_confirm' : 'always_confirm'
        }
      }).catch(() => {});
    }
    res.json({ ok: true, state: updated });
  });

  app.post('/api/companion/reset-legacy-memories', (_req, res) => {
    try {
      let removedCognition = 0;
      const cogFile = path.join(dataDir, 'cognition', 'memories.v1.json');
      if (fs.existsSync(cogFile)) {
        const data = JSON.parse(fs.readFileSync(cogFile, 'utf8'));
        const list = Array.isArray(data) ? data : (Array.isArray(data.memories) ? data.memories : []);
        const kept = list.filter((m) => {
          const txt = String(m?.content || m?.text || '').toLowerCase();
          const tags = Array.isArray(m?.tags) ? m.tags.join(' ').toLowerCase() : '';
          const bad =
            tags.includes('tool.') ||
            /^tool\s+(?:started|failed|completed)/.test(txt) ||
            txt.includes('contract law') ||
            txt.includes('protocol 1') ||
            txt.includes('myraa') ||
            txt.includes('seller') && txt.includes('buyer');
          if (bad) removedCognition += 1;
          return !bad;
        });
        const out = Array.isArray(data) ? kept : { ...data, memories: kept };
        fs.writeFileSync(cogFile, JSON.stringify(out, null, 2), 'utf8');
      }
      const ctxFile = path.join(dataDir, 'conversation-context.v1.json');
      if (fs.existsSync(ctxFile)) {
        fs.writeFileSync(ctxFile, JSON.stringify({
          version: 1,
          summary: '',
          messages: [],
          nextId: 1,
          updatedAt: new Date().toISOString()
        }, null, 2), 'utf8');
      }
      res.json({ ok: true, removedCognition });
    } catch (err) {
      res.status(500).json({ ok: false, error: String(err?.message || err) });
    }
  });

  app.post('/api/companion/location/clear', (_req, res) => {
    res.json({ ok: true, state: writeState({ locationEnabled: false, savedLocation: null }) });
  });
  app.post('/api/companion/location/detect', async (_req, res) => {
    const loc = await resolveApproxLocation();
    if (!loc) return res.json({ ok: false, error: 'Could not detect location right now.' });
    res.json({ ok: true, location: loc, state: writeState({ locationEnabled: true, savedLocation: loc }) });
  });

  app.get('/api/companion/icons/status', async (_req, res) => {
    const cur = await runIconsPs('read');
    const bk = readIconsBackup();
    res.json({ ok: cur.ok, onDesktop: Boolean(cur.onDesktop), autoArrange: Boolean(cur.autoArrange), iconCount: cur.count || 0, savedCount: bk?.icons?.length || 0, savedAt: bk?.savedAt || null, error: cur.error || null });
  });
  app.post('/api/companion/icons/snapshot', async (req, res) => {
    res.json(await snapshotDesktopIcons(Boolean(req.body?.force)));
  });
  app.post('/api/companion/icons/play', async (req, res) => {
    res.json(await playWithDesktopIcons(Number(req.body?.count) || 2));
  });
  app.post('/api/companion/icons/plan', async (req, res) => {
    res.json(await planDesktopIconPlay(Number(req.body?.count) || 1));
  });
  app.post('/api/companion/icons/commit', async (req, res) => {
    const cur = await runIconsPs('read');
    if (!cur.ok || !cur.onDesktop) return res.json({ ok: false, notOnDesktop: true, error: "Only plays with icons on the desktop!" });
    const moves = Array.isArray(req.body?.moves) ? req.body.moves : [];
    if (!moves.length) return res.json({ ok: false, error: 'No moves provided.' });
    res.json(await runIconsPs('set_batch', moves.map((m) => ({ index: Number(m.index), x: Math.round(Number(m.x)), y: Math.round(Number(m.y)) }))));
  });
  app.post('/api/companion/icons/restore', async (_req, res) => {
    res.json(await restoreDesktopIcons());
  });
  app.post('/api/companion/icons/restore-plan', async (_req, res) => {
    res.json(await planRestoreDesktopIcons());
  });

  app.get('/api/companion/windows-state', async (req, res) => {
    try {
      const force = req.query.force === '1';
      res.json(await getWindowsAndMovieState(force));
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/companion/window-action', async (req, res) => {
    const action = String(req.body?.action || '').trim();
    if (action === 'arrange') {
      const mode = String(req.body?.mode || 'grid');
      const r = await runWinAction('arrange', { mode });
      return res.json({
        ...r,
        animation: 'arrange',
        emotion: r.ok ? 'happy' : 'sad',
        bubbleEmoji: r.ok ? '🪟' : '💧',
        reply: r.ok ? (r.affected ? `All neat! Arranged ${r.affected} window(s) for you~` : 'No open windows to arrange right now!') : `Couldn't arrange windows: ${r.error}`
      });
    }
    if (action === 'minimize_one') {
      const hwnd = req.body?.hwnd ? String(req.body.hwnd).replace(/\D/g, '') : '';
      const r = await runWinAction('minimize_one', hwnd ? { hwnds: [hwnd] } : {});
      if (r.ok && Array.isArray(r.hwnds) && r.hwnds.length) {
        lastMinimizedHwnds = [...new Set([...lastMinimizedHwnds, ...r.hwnds.map(String)])].slice(-20);
      }
      return res.json({
        ...r,
        animation: 'minimize',
        emotion: r.ok ? 'angry' : 'sad',
        bubbleEmoji: '💢',
        reply: r.ok && r.affected ? 'Hmph! Minimized your tab!' : 'Nothing to minimize right now.'
      });
    }
    if (action === 'minimize_all') {
      const r = await runWinAction('minimize_all');
      return res.json({
        ...r,
        animation: 'minimize',
        emotion: r.ok ? 'happy' : 'sad',
        bubbleEmoji: '🧹',
        reply: r.ok ? `Poof! Tucked away ${r.affected} window(s)~` : `Couldn't minimize: ${r.error}`
      });
    }
    if (action === 'restore_all') {
      const r = await runWinAction('restore_all', { hwnds: lastMinimizedHwnds });
      return res.json({
        ...r,
        animation: 'maximize',
        emotion: r.ok ? 'excited' : 'sad',
        bubbleEmoji: '✨',
        reply: r.ok ? `Brought back ${r.affected} window(s)!` : `Couldn't restore: ${r.error}`
      });
    }
    if (action === 'move') {
      const r = await runWinAction('move', req.body || {});
      return res.json({
        ...r,
        animation: 'arrange',
        emotion: r.ok ? 'happy' : 'sad',
        bubbleEmoji: '🪟',
        reply: r.ok ? `Slid ${r.title || 'the window'} right over!` : r.error
      });
    }
    res.status(400).json({ ok: false, error: 'Unsupported window action.' });
  });

  async function performTextSend(to, text, appName = 'WhatsApp') {
    const cleanTo = String(to || '').trim();
    const cleanText = String(text || '').trim();
    const cleanApp = String(appName || 'WhatsApp').trim() || 'WhatsApp';
    if (!cleanTo || !cleanText) return { ok: false, error: 'Need both recipient name and message text.' };

    // Resolve saved contact aliases if available
    let resolvedName = cleanTo;
    try {
      const r = runtime?.contacts?.resolve?.(cleanTo);
      if (r?.status === 'resolved') {
        resolvedName = runtime.contacts.nameForApp(r.contact, cleanApp) || r.contact.displayName || cleanTo;
      }
    } catch {}

    if (typeof openChat !== 'function' || typeof sendInOpenChat !== 'function') {
      return { ok: false, error: 'Messaging helper is not attached.' };
    }
    const call = (tool, args) => executeDesktopTool(tool, args);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 32000);
    try {
      const opened = await openChat(call, cleanApp, resolvedName, ac.signal, null);
      if (!opened?.ok) {
        return {
          ok: false,
          error: opened?.error || `Could not open ${cleanApp} chat for ${resolvedName}.`,
          candidates: opened?.candidates || []
        };
      }
      const sent = await sendInOpenChat(call, cleanText, ac.signal, opened.hwnd);
      if (!sent?.ok) {
        return {
          ok: false,
          submitted: Boolean(sent?.submitted),
          error: sent?.error || `Could not verify message sent to ${opened.chat}.`
        };
      }
      return { ok: true, chat: opened.chat || resolvedName, app: cleanApp, text: cleanText };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    } finally {
      clearTimeout(timer);
    }
  }

  async function performTypeText(text, pressEnter = false) {
    const content = String(text ?? '');
    if (!content) return { ok: false, error: 'Nothing to type.' };
    let res = await executeDesktopTool('typeText', { text: content });
    if (!res?.ok) {
      // Fallback: copy to clipboard and Ctrl+V so Unicode / slow editors still work cleanly!
      res = await executeDesktopTool('pasteClipboard', { text: content });
    }
    if (res?.ok && pressEnter) {
      await new Promise((r) => setTimeout(r, 80));
      await executeDesktopTool('pressKey', { key: 'enter' });
    }
    return res?.ok ? { ok: true, typed: content, pressedEnter: Boolean(pressEnter) } : { ok: false, error: res?.error || 'Could not type into the active window.' };
  }

  const companionTools = [{
    functionDeclarations: [
      { name: 'openApplication', description: 'Open or focus an installed Windows application (notepad, chrome, spotify, calculator, vscode, paint, whatsapp, explorer, etc.).', parameters: { type: Type.OBJECT, properties: { name: { type: Type.STRING } }, required: ['name'] } },
      { name: 'closeApplication', description: 'Close a running Windows application by name.', parameters: { type: Type.OBJECT, properties: { name: { type: Type.STRING } }, required: ['name'] } },
      { name: 'openWebsite', description: 'Open a website URL in the default browser.', parameters: { type: Type.OBJECT, properties: { url: { type: Type.STRING } }, required: ['url'] } },
      { name: 'searchYouTube', description: 'Search YouTube in the default browser.', parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ['query'] } },
      { name: 'searchWeb', description: 'Search the web in the default browser.', parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ['query'] } },
      { name: 'typeText', description: 'Type exact text directly into the currently focused Windows app/input box. Set pressEnter=true only if the user explicitly asked to press Enter/send/search after typing.', parameters: { type: Type.OBJECT, properties: { text: { type: Type.STRING }, pressEnter: { type: Type.BOOLEAN } }, required: ['text'] } },
      { name: 'pressKey', description: 'Press a single keyboard key (enter, tab, escape, backspace, space, up, down, left, right, etc.).', parameters: { type: Type.OBJECT, properties: { key: { type: Type.STRING } }, required: ['key'] } },
      { name: 'hotkey', description: 'Press a keyboard shortcut like ["ctrl","c"] or ["ctrl","v"] or ["ctrl","a"].', parameters: { type: Type.OBJECT, properties: { keys: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ['keys'] } },
      { name: 'clickText', description: 'Click a visible exact text label/button on screen.', parameters: { type: Type.OBJECT, properties: { text: { type: Type.STRING }, window_title: { type: Type.STRING } }, required: ['text'] } },
      { name: 'viewScreen', description: 'Capture and visually see the live desktop screen to find buttons (like Search, Send, Close), icons, windows, text, errors, or images. Always call this before saying you cannot see the screen!', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'readScreen', description: 'Read visible text on screen via OCR.', parameters: { type: Type.OBJECT, properties: { max_chars: { type: Type.NUMBER } } } },
      { name: 'getWeatherAndLocation', description: 'Get real live weather and temperature. Pass city if user named one; if omitted, uses approximate location ONLY when locationEnabled is true.', parameters: { type: Type.OBJECT, properties: { city: { type: Type.STRING } } } },
      { name: 'sendTextMessage', description: 'Send a text message to a person on WhatsApp (or Telegram/Discord/etc.). Use when the user asks to text, message, or WhatsApp someone.', parameters: { type: Type.OBJECT, properties: { to: { type: Type.STRING }, text: { type: Type.STRING }, app: { type: Type.STRING } }, required: ['to', 'text'] } },
      { name: 'minimizeWindow', description: 'Minimize a window by title (or active window if empty).', parameters: { type: Type.OBJECT, properties: { title: { type: Type.STRING } } } },
      { name: 'maximizeWindow', description: 'Maximize a window by title (or active window if empty).', parameters: { type: Type.OBJECT, properties: { title: { type: Type.STRING } } } },
      { name: 'closeWindow', description: 'Close a window by title (or active window if empty).', parameters: { type: Type.OBJECT, properties: { title: { type: Type.STRING } } } },
      { name: 'switchApplication', description: 'Focus/switch to an open window.', parameters: { type: Type.OBJECT, properties: { title: { type: Type.STRING } }, required: ['title'] } },
      { name: 'arrangeWindows', description: 'Arrange/tile all visible desktop windows neatly.', parameters: { type: Type.OBJECT, properties: { mode: { type: Type.STRING, enum: ['grid', 'tile_vertical', 'tile_horizontal', 'cascade', 'left_half', 'right_half', 'center_active'] } } } },
      { name: 'minimizeAll', description: 'Minimize all normal open windows (show desktop).', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'restoreAll', description: 'Restore minimized desktop windows.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'playWithIcons', description: 'Playfully nudge/move 1-4 Windows desktop icons while remembering their original positions so they can be restored back later.', parameters: { type: Type.OBJECT, properties: { count: { type: Type.NUMBER } } } },
      { name: 'arrangeIconsBack', description: 'Restore desktop icons back to their exact saved original locations (or save current positions if action="save").', parameters: { type: Type.OBJECT, properties: { action: { type: Type.STRING, enum: ['restore', 'save'] } } } },
      { name: 'moveWindow', description: 'Move/snap a window to left, right, top, bottom, or center.', parameters: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, side: { type: Type.STRING, enum: ['left', 'right', 'top', 'bottom', 'center'] } }, required: ['side'] } },
      { name: 'setVolume', description: 'Set system volume 0-100.', parameters: { type: Type.OBJECT, properties: { level: { type: Type.NUMBER } }, required: ['level'] } },
      { name: 'volumeUp', description: 'Increase system volume.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'volumeDown', description: 'Decrease system volume.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'muteToggle', description: 'Mute or unmute system audio.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'setBrightness', description: 'Set screen brightness 0-100.', parameters: { type: Type.OBJECT, properties: { percent: { type: Type.NUMBER } }, required: ['percent'] } },
      { name: 'systemInfo', description: 'Get CPU, RAM, disk, and uptime stats.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'gpuInfo', description: 'Get GPU usage and VRAM stats.', parameters: { type: Type.OBJECT, properties: {} } },
      { name: 'calculateMath', description: 'Calculate exact arithmetic or factorials.', parameters: { type: Type.OBJECT, properties: { expression: { type: Type.STRING } }, required: ['expression'] } },
      { name: 'companionAction', description: 'Control Chibi own 3D body animation/chair/taskbar sit/voice state.', parameters: { type: Type.OBJECT, properties: { action: { type: Type.STRING, enum: ['sit_chair', 'sit_taskbar', 'read_book', 'stand', 'play_around', 'wave', 'spin', 'jump_happy', 'sad_pout', 'angry_stomp', 'pout', 'typing', 'press_enter', 'bow', 'stretch', 'nod', 'shake_head', 'dance', 'open_app', 'voice_on', 'voice_off'] } }, required: ['action'] } },
      { name: 'moveCompanion', description: 'Physically move Chibi across the user desktop (left edge, right edge, any of the 4 desktop corners, center ONLY when user asks, walk end-to-end across, switch between monitors/displays when multiple monitors exist, climb onto a windowed tab, or climb down).', parameters: { type: Type.OBJECT, properties: { where: { type: Type.STRING, enum: ['left', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right', 'corner', 'center', 'across', 'other_monitor', 'monitor_1', 'monitor_2', 'monitor_3', 'monitor_4', 'climb_tab', 'climb_down'] } }, required: ['where'] } },
      { name: 'saveCustomMemory', description: 'Save a durable user fact/preference.', parameters: { type: Type.OBJECT, properties: { category: { type: Type.STRING }, text: { type: Type.STRING } }, required: ['category', 'text'] } }
    ]
  }];

  async function handleCompanionTurn(text, history) {
    // 0. Pending location permission consent!
    // 0A. Pending OR live "video or music?" override handler!
    {
      const isMusicAns = /\b(music|song|songs|gaana|gana|track|album|beat|dance|nach|listen|listening|audio)\b/i.test(text) && !/\b(not music|no music|not a song|video)\b/i.test(text);
      const isVideoAns = /\b(video|watching|watch|movie|film|show|episode|vlog|tutorial|podcast|lecture|reel|clip|documentary|series|stream|youtube video)\b/i.test(text) && !/\b(music video|video song)\b/i.test(text);
      const explicitMediaSwitch = /\b(?:this is|it'?s|its|that'?s|thats|ye|yeh)\s+(?:a\s+)?(?:music|song|gaana|video|movie)\b|\b(?:dance to this|not music|not a song)\b/i.test(text);
      const livePlaying = gsmtcState.hasSession && /playing/i.test(gsmtcState.status);
      const activeAsk = pendingMediaAsk && Date.now() <= pendingMediaAsk.expiresAt ? pendingMediaAsk : null;
      if (pendingMediaAsk && !activeAsk) pendingMediaAsk = null;
      if ((activeAsk && (isMusicAns || isVideoAns)) || (!activeAsk && livePlaying && explicitMediaSwitch && (isMusicAns || isVideoAns))) {
        const choice = isMusicAns ? 'music' : 'video';
        const rawKey = activeAsk ? activeAsk.rawKey : `${gsmtcState.app}|${gsmtcState.title}|${gsmtcState.artist}`;
        const title = activeAsk ? activeAsk.title : (gsmtcState.title || 'that');
        pendingMediaAsk = null;
        mediaOverrides.set(rawKey, choice);
        while (mediaOverrides.size > 120) mediaOverrides.delete(mediaOverrides.keys().next().value);
        const reply = choice === 'music'
          ? `Got it, vibing to "${title.slice(0, 28)}"!`
          : `Okay, watching "${title.slice(0, 28)}" with you!`;
        rememberReply(reply);
        return {
          ok: true, transcript: text, reply,
          emotion: 'happy', animation: choice === 'music' ? 'dance_music' : 'sit_chair',
          bubbleEmoji: choice === 'music' ? '🎶' : '🍿', targetX: null,
          voiceToggle: null, speak: readState().voiceEnabled,
          actions: [{ tool: 'mediaChoice', args: { choice, rawKey }, ok: true, summary: reply }]
        };
      }
    }

    // 0B. Pending location permission prompt!
    if (pendingLocation) {
      if (Date.now() > pendingLocation.expiresAt) {
        pendingLocation = null;
      } else if (CONFIRM_NO_RE.test(text)) {
        pendingLocation = null;
        const reply = pickFresh('loc_deny', LOC_DENY_LINES); rememberReply(reply);
        return {
          ok: true, transcript: text, reply,
          emotion: 'neutral', animation: 'nod', bubbleEmoji: '👌', targetX: null,
          voiceToggle: null, speak: readState().voiceEnabled, actions: []
        };
      } else if (CONFIRM_YES_RE.test(text)) {
        const origText = pendingLocation.text;
        pendingLocation = null;
        const loc = await resolveApproxLocation();
        if (!loc) {
          return {
            ok: true, transcript: text, reply: 'Could not detect your location right now — name a city instead!',
            emotion: 'sad', animation: 'sad_pout', bubbleEmoji: '💧', targetX: null,
            voiceToggle: null, speak: readState().voiceEnabled, actions: []
          };
        }
        writeState({ locationEnabled: true, savedLocation: loc });
        const weather = await fetchLiveWeather(loc.lat, loc.lon, [loc.city, loc.country].filter(Boolean).join(', '));
        const reply = weather
          ? `In ${weather.place}: ${weather.tempC}°C (${weather.condition}, feels like ${weather.feelsLikeC}°C).`
          : `Got your location: ${[loc.city, loc.region, loc.country].filter(Boolean).join(', ')}!`;
        rememberReply(reply);
        return {
          ok: true, transcript: origText, reply,
          emotion: 'happy', animation: 'typing', bubbleEmoji: '🌤️', targetX: null,
          voiceToggle: null, speak: readState().voiceEnabled,
          actions: [{ tool: 'getWeatherAndLocation', args: {}, ok: true, summary: reply }]
        };
      }
    }

    // 1. Pending WhatsApp message confirmation gate!
    if (pendingMessage) {
      if (Date.now() > pendingMessage.expiresAt) {
        pendingMessage = null;
      } else if (CONFIRM_NO_RE.test(text)) {
        pendingMessage = null;
        const reply = pickFresh('cancel', CANCEL_LINES); rememberReply(reply);
        return {
          ok: true, transcript: text, reply,
          emotion: 'neutral', animation: 'none', bubbleEmoji: '👌', targetX: null,
          voiceToggle: null, speak: readState().voiceEnabled, actions: []
        };
      } else if (CONFIRM_YES_RE.test(text)) {
        const msg = pendingMessage;
        pendingMessage = null;
        const sent = await performTextSend(msg.to, msg.text, msg.app);
        return {
          ok: true,
          transcript: text,
          reply: sent.ok ? `Sent "${msg.text}" to ${sent.chat} on ${sent.app}!` : `Couldn't send: ${sent.error}`,
          emotion: sent.ok ? 'happy' : 'sad',
          animation: sent.ok ? 'typing' : 'sad_pout',
          bubbleEmoji: sent.ok ? '💌' : '💧',
          targetX: null,
          voiceToggle: null,
          speak: readState().voiceEnabled,
          actions: [{ tool: 'sendTextMessage', args: msg, ok: sent.ok, summary: sent.error || 'sent' }]
        };
      }
    }

    // 1B. Instant local download progress & remaining check (ZERO Gemini quota burned!)
    const isDownloadQuery =
      /\b(download(?:s|ing|ed)?|kitna\s+download|kitna\s+bacha|download\s+(?:status|progress|speed|eta|left|remaining))\b/i.test(text)
      && !/\b(open|show|go\s+to)\s+downloads?\b/i.test(text)
      && !/^\s*(?:please\s+|can you\s+)?download\s+(?!status|progress|info|update|speed|eta|left|done|remaining)/i.test(text);
    const isHowMuchLeftOnly = /\bhow\s+much\s+(?:is\s+)?(?:left|done|remaining|downloaded)\b/i.test(text);
    if (isDownloadQuery || isHowMuchLeftOnly) {
      const dl = await getDownloadStatus(true);
      if (dl.active.length || isDownloadQuery) {
        const reply = dl.summary;
        rememberReply(reply);
        return {
          ok: true, transcript: text, reply,
          emotion: dl.active.length ? 'focused' : 'neutral',
          animation: dl.active.length ? 'nod' : 'idle',
          bubbleEmoji: dl.active.length ? '⬇️' : '✅',
          targetX: null, voiceToggle: null,
          speak: readState().voiceEnabled,
          actions: [{ tool: 'checkDownloads', args: {}, ok: true, summary: reply }]
        };
      }
    }

    // 2. Direct desktop icon shortcuts (fast, deterministic!)
    if (SAVE_ICONS_PATTERN.test(text)) {
      const r = await snapshotDesktopIcons(true);
      return {
        ok: true, transcript: text,
        reply: r.ok ? `Got it! Remembered all ${r.saved} icon locations~` : `Couldn't save icon positions: ${r.error}`,
        emotion: r.ok ? 'happy' : 'sad', animation: r.ok ? 'typing' : 'sad_pout',
        bubbleEmoji: r.ok ? '📌' : '💧', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    if (RESTORE_ICONS_PATTERN.test(text)) {
      const plan = await planRestoreDesktopIcons();
      if (!plan.ok) {
        return {
          ok: true, transcript: text, reply: plan.error,
          emotion: 'sad', animation: 'sad_pout', bubbleEmoji: '💧',
          targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
        };
      }
      if (plan.alreadyNeat || !plan.moves.length) {
        return {
          ok: true, transcript: text, reply: 'Your icons are already right in place~',
          emotion: 'happy', animation: 'arrange', bubbleEmoji: '✨',
          targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
        };
      }
      return {
        ok: true, transcript: text,
        reply: `Going over to put ${plan.moves.length} icon(s) back in place!`,
        emotion: 'happy', animation: 'push_icon', iconMoves: plan.moves, iconWorkArea: plan.workArea,
        bubbleEmoji: '✨', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    // 2.5 Weather / location consent check (ask BEFORE looking up user's IP location!)
    if (LOCATION_WEATHER_RE.test(text)) {
      const cityMatch = EXPLICIT_CITY_RE.exec(text);
      const explicitCity = cityMatch ? cityMatch[1].replace(/\b(today|now|tomorrow|right now|please)\b/gi, '').trim() : '';
      if (explicitCity) {
        const coords = await lookupCityCoords(explicitCity);
        if (coords) {
          const w = await fetchLiveWeather(coords.lat, coords.lon, [coords.city, coords.country].filter(Boolean).join(', '));
          if (w) {
            const reply = `${w.place}: ${w.tempC}°C, ${w.condition} (humidity ${w.humidity}%).`;
            rememberReply(reply);
            return {
              ok: true, transcript: text, reply,
              emotion: 'happy', animation: 'typing', bubbleEmoji: '🌤️', targetX: null,
              voiceToggle: null, speak: readState().voiceEnabled, actions: []
            };
          }
        }
      } else if (!readState().locationEnabled) {
        pendingLocation = { text, expiresAt: Date.now() + 90000 };
        const reply = 'Can I check your approximate location for weather & local info? Say yes or no~';
        rememberReply(reply);
        return {
          ok: true, transcript: text, reply,
          emotion: 'curious', animation: 'nod', bubbleEmoji: '📍', targetX: null,
          voiceToggle: null, speak: readState().voiceEnabled, followUpSeconds: 15, actions: []
        };
      } else {
        let loc = readState().savedLocation;
        if (!loc || !Number.isFinite(loc.lat)) {
          loc = await resolveApproxLocation();
          if (loc) writeState({ savedLocation: loc });
        }
        if (loc) {
          const w = await fetchLiveWeather(loc.lat, loc.lon, [loc.city, loc.country].filter(Boolean).join(', '));
          if (w) {
            const reply = `${w.place}: ${w.tempC}°C, ${w.condition} (feels like ${w.feelsLikeC}°C).`;
            rememberReply(reply);
            return {
              ok: true, transcript: text, reply,
              emotion: 'happy', animation: 'typing', bubbleEmoji: '🌤️', targetX: null,
              voiceToggle: null, speak: readState().voiceEnabled, actions: []
            };
          }
        }
      }
    }

    // 00. Cute apology / calm-down handler!
    if (/^\s*(?:i'?m\s+)?(?:so\s+)?(?:sorry|my\s+bad|forgive\s+me|calm\s+down|chill|don'?t\s+be\s+mad|maaf\s*(?:kar\s*do|karo)?)\b/i.test(text)) {
      const reply = pickFresh('forgive', [
        'Hmph... okay, I forgive you this time!',
        'Fine, apology accepted! Be gentle next time~',
        'Alright, not mad anymore! Give me a pat though~'
      ]);
      rememberReply(reply);
      return {
        ok: true, transcript: text, reply,
        emotion: 'happy', animation: 'calm_down',
        bubbleEmoji: '💖', targetX: null,
        voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }

    if (PLAY_ICONS_PATTERN.test(text)) {
      const plan = await planDesktopIconPlay(2);
      if (!plan.ok) {
        const reply = plan.notOnDesktop ? pickFresh('not_desk', NOT_DESKTOP_LINES) : plan.error;
        rememberReply(reply);
        return { ok: true, transcript: text, reply, emotion: 'sad', animation: 'sad_pout', bubbleEmoji: '🖥️', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
      }
      return {
        ok: true, transcript: text,
        reply: `Ooh, let me walk over and move ${plan.moves.map((m) => m.name).slice(0, 2).join(' & ')}! Saved their spots~`,
        emotion: 'excited', animation: 'push_icon', iconMoves: plan.moves, iconWorkArea: plan.workArea,
        bubbleEmoji: '🎲', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    if (PRESS_ENTER_PATTERN.test(text)) {
      const r = await executeDesktopTool('pressKey', { key: 'enter' });
      return {
        ok: true, transcript: text,
        reply: r?.ok ? 'Boop! Pressed Enter for you~' : `Couldn't press Enter: ${r?.error || 'failed'}`,
        emotion: r?.ok ? 'happy' : 'sad', animation: 'press_enter',
        bubbleEmoji: r?.ok ? '↵' : '💧', targetX: null, voiceToggle: null, speak: readState().voiceEnabled,
        actions: [{ tool: 'pressKey', args: { key: 'enter' }, ok: r?.ok !== false, summary: r?.error || 'pressed' }]
      };
    }
    if (READ_ON_TAB_PATTERN.test(text)) {
      return {
        ok: true, transcript: text,
        reply: 'Climbing onto a tab with my book~',
        emotion: 'cozy', animation: 'climb_and_read',
        bubbleEmoji: '📖', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    if (MOVE_TOP_LEFT_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Heading to the top-left corner~', emotion: 'playful', animation: 'move_to', moveTo: 'top_left', bubbleEmoji: '↖️', targetX: 0.0, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_TOP_RIGHT_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Heading to the top-right corner~', emotion: 'playful', animation: 'move_to', moveTo: 'top_right', bubbleEmoji: '↗️', targetX: 1.0, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_BOTTOM_LEFT_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Tucking into the bottom-left corner~', emotion: 'cozy', animation: 'move_to', moveTo: 'bottom_left', bubbleEmoji: '↙️', targetX: 0.0, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_BOTTOM_RIGHT_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Heading to the bottom-right corner~', emotion: 'cozy', animation: 'move_to', moveTo: 'bottom_right', bubbleEmoji: '↘️', targetX: 1.0, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_CORNER_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Hopping over into the corner~', emotion: 'playful', animation: 'move_to', moveTo: 'corner', bubbleEmoji: '✨', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_CENTER_PATTERN.test(text)) {
      return {
        ok: true, transcript: text,
        reply: 'Okay, coming right to the middle for you~',
        emotion: 'happy', animation: 'move_to', moveTo: 'center',
        bubbleEmoji: '✨', targetX: 0.5, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    const monNumMatch = text.match(MOVE_MONITOR_NUM_PATTERN);
    if (monNumMatch) {
      const idx = monNumMatch[1];
      return { ok: true, transcript: text, reply: `Walking over to monitor ${idx}~`, emotion: 'playful', animation: 'move_to', moveTo: `monitor_${idx}`, bubbleEmoji: '🖥️', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_FIRST_MONITOR_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Heading back to your main monitor~', emotion: 'playful', animation: 'move_to', moveTo: 'monitor_1', bubbleEmoji: '🖥️', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (MOVE_OTHER_MONITOR_PATTERN.test(text)) {
      return { ok: true, transcript: text, reply: 'Hopping over to your other monitor~', emotion: 'playful', animation: 'move_to', moveTo: 'other_monitor', bubbleEmoji: '🖥️', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: [] };
    }
    if (WALK_ACROSS_PATTERN.test(text)) {
      return {
        ok: true, transcript: text,
        reply: 'Walking all the way across!',
        emotion: 'playful', animation: 'move_to', moveTo: 'across',
        bubbleEmoji: '🚶', targetX: null, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    if (MOVE_LEFT_PATTERN.test(text) && !/window/i.test(text)) {
      return {
        ok: true, transcript: text,
        reply: 'Heading to the left edge~',
        emotion: 'neutral', animation: 'move_to', moveTo: 'left',
        bubbleEmoji: '👈', targetX: 0.08, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }
    if (MOVE_RIGHT_PATTERN.test(text) && !/window/i.test(text)) {
      return {
        ok: true, transcript: text,
        reply: 'Heading to the right edge~',
        emotion: 'neutral', animation: 'move_to', moveTo: 'right',
        bubbleEmoji: '👉', targetX: 0.90, voiceToggle: null, speak: readState().voiceEnabled, actions: []
      };
    }

    const isVideoReview = VIDEO_REVIEW_RE.test(text);
    const isPersonInfo = PERSON_INFO_RE.test(text);
    if (isVideoReview || isPersonInfo) {
      const apiKeyNow = getGeminiApiKey();
      if (!apiKeyNow) return { ok: false, error: 'Add a Gemini API key in Settings first!' };
      let shotB64 = null;
      try {
        const cap = await executeDesktopTool('viewScreen', { max_dim: 1280, quality: 75 });
        if (cap?.ok && cap.data_base64) shotB64 = cap.data_base64;
      } catch {}
      const titleHint = gsmtcState.hasSession && gsmtcState.title ? `Playing: "${gsmtcState.title}"${gsmtcState.artist ? ` by ${gsmtcState.artist}` : ''} (${gsmtcState.app || 'app'}).` : '';
      const aiV = new GoogleGenAI({ apiKey: apiKeyNow });
      const askPrompt = isPersonInfo
        ? `${titleHint} User asked: "${text}". Look at the screenshot carefully. Identify who appears on screen ONLY if clearly recognizable or named in the visible title/text; otherwise honestly say you are not certain and ask if they want to tell you their name or show a clearer title. Keep it playful, concise (1-2 short sentences, no markdown).`
        : `${titleHint} User asked: "${text}". Look at the screenshot and give a natural, quick, honest 1-2 sentence review/reaction to the ongoing video, then ask briefly if they want to know about someone in it! No markdown or asterisks.`;
      const rV = await callCompanionGemini(aiV, 'You are Chibi, a cute, lively youthful feminine 3D desktop companion. Give concise, natural one-to-two-sentence bubble replies with zero markdown.', askPrompt, null, shotB64);
      const replyText = rV.ok ? String(rV.response?.text || '').replace(/[*_"`]/g, '').trim() : '';
      if (replyText) {
        rememberReply(replyText);
        return {
          ok: true, transcript: text, reply: replyText.slice(0, 220),
          emotion: 'curious', animation: 'nod', bubbleEmoji: isPersonInfo ? '👀' : '🎬',
          targetX: null, voiceToggle: null, speak: readState().voiceEnabled,
          followUpSeconds: 10, actions: [{ tool: 'viewScreen', args: { max_dim: 1280 }, ok: Boolean(shotB64), summary: isPersonInfo ? 'person info' : 'video review' }]
        };
      }
    }

    const moodHint = detectUserMood(text);
    let voiceToggle = moodHint?.voiceToggle || null;
    if (voiceToggle === 'on') writeState({ voiceEnabled: true });
    if (voiceToggle === 'off') writeState({ voiceEnabled: false });

    const mathAns = answerMathOrFactorial ? answerMathOrFactorial(text) : null;
    if (mathAns && !moodHint) {
      return {
        ok: true, transcript: text, reply: mathAns.slice(0, 120),
        emotion: 'happy', animation: 'typing', bubbleEmoji: '✨',
        targetX: null, voiceToggle, speak: readState().voiceEnabled, actions: []
      };
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      if (moodHint) {
        const fallbackReplies = {
          happy: 'Yay, thanks! That made my day~',
          sad: 'Aww… sorry. I will do better!',
          cozy: 'Pulling up my chair!',
          excited: 'Whee! Watch this!'
        };
        return {
          ok: true, transcript: text, reply: fallbackReplies[moodHint.emotion] || 'Okay~',
          emotion: moodHint.emotion, animation: moodHint.animation, bubbleEmoji: moodHint.bubbleEmoji,
          targetX: null, voiceToggle, speak: readState().voiceEnabled, actions: []
        };
      }
      return { ok: false, error: 'Add a Gemini API key in Settings first!' };
    }

    const winState = await getWindowsAndMovieState().catch(() => ({ windows: [], movieMode: false }));
    const openTitles = (winState.windows || []).slice(0, 10).map((w) => w.title).filter(Boolean).join('; ');
    const memories = (await loadMemories().catch(() => []))
      .filter((m) => !/myraa|protocol 1|contract law/i.test(String(m?.text || '')))
      .slice(-8)
      .map((m) => m.text)
      .join('; ');

    const bodyInfo = lastDebug && typeof lastDebug === 'object' ? lastDebug : null;
    const savedIconsCount = readIconsBackup()?.icons?.length || 0;
    const systemPrompt = [
      'You are Chibi, a tiny, cute, lively, youthful, slightly childish feminine 3D desktop companion living right on the user Windows screen. Speak with cheerful, playful, bubbly energy!',
      'You KNOW your own 3D body! You can walk across from one edge to the other (and smoothly walk across onto a second monitor if connected!), sit right on the taskbar edge (sit_taskbar), climb onto windowed apps, smoothly hop down, summon your 3D chair, open your 3D storybook facing you to read (even while sitting on a tab or taskbar!), bring out your 3D holographic keyboard ONLY when explicitly asked to type or write something, SLAM the Enter key by hand, wave, bow, dance, spin, stretch, nod, shake head, pout, stomp angrily, or jump happily.',
      'You can play with desktop icons (pushing them physically by hand, always remembering their original spots to put them back) ONLY when the user is actually on the desktop — never while app windows cover it.',
      'Use moveCompanion or companionAction whenever the user asks you to move, pose, dance, bow, press Enter, climb a tab, read, sit, or emote — so your body physically performs everything you say!',
      'You are NOT MYRAA and NOT Protocol 1 — you are Chibi! Never talk like a corporate assistant or male Hindi speaker ("karunga" is forbidden; use feminine Hindi/Hinglish like "karti hoon / dekh rahi hoon").',
      'Give concise, playful, natural ONE-sentence speech-bubble replies (under 18 words). No markdown asterisks (*), no bullet lists, and NEVER give unsolicited advice or suggestions unless the user actually asks for one.',
      'ALWAYS vary your phrasing naturally — never recycle the same catchphrase, greeting, or sentence structure twice in a row.',
      recentReplies.length ? `Do NOT repeat or closely paraphrase any of your recent lines: ${recentReplies.slice(-6).map((s) => `"${s}"`).join(' | ')}` : '',
      'When the user asks where a button is (like Search, Send, Close), asks for a review of the ongoing video, asks who is on screen, or asks what is on their screen, call viewScreen first to actually SEE the screenshot before answering — never say you cannot see the screen without looking first! If you ever see yourself in a picture, video, or website (a cute little chibi girl with brown pigtails and a peach/pink dress, or the name/logo "Chibi"), react excitedly and ask: "Wait... is that ME?! Wow!"',
      'When the user asks about weather/location without naming a city, call getWeatherAndLocation (it handles permission cleanly).',
      'When the user asks you to type something, call typeText directly. When asked to press Enter, call pressKey(key="enter"). When asked to text/message someone, call sendTextMessage directly.',
      'Execute searchWeb/searchYouTube/openWebsite/openApplication ONLY when explicitly asked in this message. Never trigger tools on random ambient speech or lecture sentences.',
      'Never claim an action succeeded unless the tool result actually returned ok=true.',
      voiceToggle === 'on' ? 'The user asked you to speak aloud — happily confirm voice is turned on!' : '',
      voiceToggle === 'off' ? 'The user wants quiet text mode — briefly confirm you will stay in text bubbles.' : '',
      moodHint?.emotion === 'sad' ? 'The user is upset with you. Respond softly, briefly, slightly pouty/sorry, never defensive.' : '',
      moodHint?.emotion === 'happy' && moodHint?.animation === 'jump_happy' ? 'The user just praised you! Respond happily and playfully.' : '',
      bodyInfo ? `YOUR CURRENT BODY STATE: posture=${bodyInfo.posture || 'floor'}, animation=${bodyInfo.anim || 'idle'}, mood=${bodyInfo.mood || 'neutral'}, screenSide=${bodyInfo.screenSide || 'right edge'}, monitor=${bodyInfo.monitorIndex || 1}/${bodyInfo.monitorCount || 1}, scale=${Math.round((bodyInfo.scale || 0.72) * 100)}%.` : '',
      savedIconsCount ? `Saved original desktop icon positions: ${savedIconsCount} icons backed up.` : '',
      `Current local date & time: ${new Date().toLocaleString()}`,
      openTitles ? `Open windows: ${openTitles}` : '',
      winState.movieMode ? `Windowed video/movie active: ${winState.movieTitle}` : '',
      (() => { const dlNow = getCachedDownloadSummary(); return dlNow ? `Active downloads: ${dlNow}` : ''; })(),
      memories ? `User facts: ${memories}` : ''
    ].filter(Boolean).join('\n');

    const ai = new GoogleGenAI({ apiKey });
    const contextText = history.length
      ? `${history.map((h) => `${h.role === 'user' ? 'User' : 'Chibi'}: ${String(h.text || '').slice(0, 200)}`).join('\n')}\nUser: ${text}`
      : text;

    const actions = [];
    let animation = moodHint?.animation || 'none';
    let emotion = moodHint?.emotion || 'neutral';
    let bubbleEmoji = moodHint?.bubbleEmoji || '';
    let targetX = null;
    let moveTo = null;
    let iconMoves = null;
    let iconWorkArea = null;

    // Auto-capture a real live screenshot when the user asks a visual question ("where is the search button?", "what's on my screen?")
    let liveShotBase64 = null;
    if (SCREEN_VISUAL_RE.test(text)) {
      try {
        const cap = await executeDesktopTool('viewScreen', { max_dim: 1280, quality: 75 });
        if (cap?.ok && cap.result?.image_base64) liveShotBase64 = cap.result.image_base64;
      } catch {}
    }

    const first = await callCompanionGemini(ai, systemPrompt, contextText, companionTools, liveShotBase64);
    if (!first.ok) {
      const rateLimited = /429|quota|RESOURCE_EXHAUSTED/i.test(String(first.error || ''));
      const errReply = moodHint?.emotion === 'sad'
        ? pickFresh('err_sad', ['Aww… sorry! My brain blinked for a sec.', 'My bad… give me a second to catch up!'])
        : rateLimited
          ? pickFresh('err_429', ['Whew, hit Gemini’s rate limit — give me a few seconds~', 'Too many chats too fast! Try again in a moment~', 'My Gemini brain needs a quick breather!'])
          : pickFresh('err_gen', ['Oops, Gemini blinked — try again in a sec!', 'Hmm, lost the signal for a moment!', 'Missed that one, say it again?']);
      rememberReply(errReply);
      return {
        ok: true, transcript: text,
        reply: errReply,
        emotion: moodHint?.emotion || 'confused', animation: moodHint?.animation || 'none',
        bubbleEmoji: '💧', targetX: null, voiceToggle, speak: readState().voiceEnabled, actions: []
      };
    }

    const fcs = first.response?.functionCalls || [];
    let reply = '';
    if (fcs.length) {
      const toolSummaries = [];
      let capturedForFollowup = liveShotBase64;
      for (const fc of fcs.slice(0, 4)) {
        const name = String(fc.name || '');
        const args = fc.args || {};
        let out;
        if (name === 'viewScreen') {
          const cap = await executeDesktopTool('viewScreen', { max_dim: 1280, quality: 75 });
          if (cap?.ok && cap.result?.image_base64) {
            capturedForFollowup = cap.result.image_base64;
            out = { ok: true, captured: true, width: cap.result.width, height: cap.result.height };
          } else {
            out = { ok: false, error: cap?.error || 'Screen capture failed.' };
          }
          animation = 'typing'; emotion = out.ok ? 'curious' : 'sad'; bubbleEmoji = '👀';
        } else if (name === 'getWeatherAndLocation') {
          const city = String(args.city || '').trim();
          if (city) {
            const coords = await lookupCityCoords(city);
            const w = coords ? await fetchLiveWeather(coords.lat, coords.lon, [coords.city, coords.country].filter(Boolean).join(', ')) : null;
            out = w ? { ok: true, ...w } : { ok: false, error: `Could not find weather for ${city}.` };
          } else if (!readState().locationEnabled) {
            pendingLocation = { text, expiresAt: Date.now() + 90000 };
            const ask = 'Can I use your approximate location for weather & local info? Say yes or no~';
            rememberReply(ask);
            return {
              ok: true, transcript: text, reply: ask,
              emotion: 'curious', animation: 'nod', bubbleEmoji: '📍', targetX: null,
              voiceToggle, speak: readState().voiceEnabled, followUpSeconds: 15, actions: []
            };
          } else {
            let loc = readState().savedLocation;
            if (!loc || !Number.isFinite(loc.lat)) { loc = await resolveApproxLocation(); if (loc) writeState({ savedLocation: loc }); }
            const w = loc ? await fetchLiveWeather(loc.lat, loc.lon, [loc.city, loc.country].filter(Boolean).join(', ')) : null;
            out = w ? { ok: true, ...w } : { ok: false, error: 'Could not read weather.' };
          }
          animation = 'typing'; emotion = out.ok ? 'happy' : 'sad'; bubbleEmoji = '🌤️';
        } else if (name === 'typeText') {
          out = await performTypeText(args.text, Boolean(args.pressEnter));
          animation = args.pressEnter ? 'press_enter' : 'typing'; emotion = out.ok ? 'happy' : 'sad'; bubbleEmoji = out.ok ? (args.pressEnter ? '↵' : '⌨️') : '💧';
        } else if (name === 'sendTextMessage') {
          const st = readState();
          const appName = String(args.app || 'WhatsApp');
          if (!st.directTextSend && /whatsapp/i.test(appName)) {
            pendingMessage = { to: String(args.to || ''), text: String(args.text || ''), app: appName, expiresAt: Date.now() + 90000 };
            animation = 'typing'; emotion = 'curious'; bubbleEmoji = '💌';
            return {
              ok: true, transcript: text,
              reply: `Send "${pendingMessage.text}" to ${pendingMessage.to} on ${appName}? Say yes or cancel~`,
              emotion, animation, bubbleEmoji, targetX: null, voiceToggle,
              speak: st.voiceEnabled, followUpSeconds: 15,
              actions: [{ tool: name, args, ok: true, summary: 'awaiting_confirmation' }]
            };
          }
          out = await performTextSend(args.to, args.text, appName);
          animation = out.ok ? 'typing' : 'sad_pout'; emotion = out.ok ? 'happy' : 'sad'; bubbleEmoji = out.ok ? '💌' : '💧';
        } else if (name === 'arrangeWindows') {
          out = await runWinAction('arrange', { mode: args.mode || 'grid' });
          animation = 'arrange'; emotion = 'happy'; bubbleEmoji = '🪟';
        } else if (name === 'minimizeAll') {
          out = await runWinAction('minimize_all');
          animation = 'minimize'; emotion = 'happy'; bubbleEmoji = '🧹';
        } else if (name === 'restoreAll') {
          out = await runWinAction('restore_all', { hwnds: lastMinimizedHwnds });
          animation = 'maximize'; emotion = 'excited'; bubbleEmoji = '✨';
        } else if (name === 'playWithIcons') {
          const plan = await planDesktopIconPlay(args.count || 2);
          out = plan;
          if (plan.ok) { iconMoves = plan.moves; iconWorkArea = plan.workArea; animation = 'push_icon'; emotion = 'excited'; bubbleEmoji = '🎲'; }
          else { animation = 'sad_pout'; emotion = 'sad'; bubbleEmoji = '💧'; }
        } else if (name === 'moveCompanion') {
          moveTo = String(args.where || 'across');
          animation = moveTo === 'climb_tab' ? 'climb_tab' : moveTo === 'climb_down' ? 'stand' : 'move_to';
          if (moveTo === 'center') targetX = 0.5;
          else if (moveTo === 'left') targetX = 0.08;
          else if (moveTo === 'right') targetX = 0.90;
          emotion = 'playful'; bubbleEmoji = '✨';
          out = { ok: true, movedTo: moveTo };
        } else if (name === 'arrangeIconsBack') {
          if (args.action === 'save') {
            out = await snapshotDesktopIcons(true);
            animation = out.ok ? 'arrange' : 'sad_pout'; emotion = out.ok ? 'happy' : 'sad'; bubbleEmoji = out.ok ? '📌' : '💧';
          } else {
            const plan = await planRestoreDesktopIcons();
            out = plan;
            if (plan.ok && plan.moves?.length) {
              iconMoves = plan.moves; iconWorkArea = plan.workArea;
              animation = 'push_icon'; emotion = 'happy'; bubbleEmoji = '✨';
            } else {
              animation = plan.ok ? 'arrange' : 'sad_pout'; emotion = plan.ok ? 'happy' : 'sad'; bubbleEmoji = plan.ok ? '✨' : '💧';
            }
          }
        } else if (name === 'moveWindow') {
          out = await runWinAction('move', args);
          animation = 'arrange'; emotion = 'happy'; bubbleEmoji = '🪟';
          if (args.side === 'left') targetX = 0.08;
          else if (args.side === 'right') targetX = 0.88;
        } else if (name === 'companionAction') {
          const act = String(args.action || '');
          if (act === 'voice_on') { voiceToggle = 'on'; writeState({ voiceEnabled: true }); emotion = 'happy'; bubbleEmoji = '🎤'; }
          else if (act === 'voice_off') { voiceToggle = 'off'; writeState({ voiceEnabled: false }); emotion = 'shy'; bubbleEmoji = '🤫'; }
          else { animation = act; if (act === 'sit_chair') { emotion = 'cozy'; bubbleEmoji = '🍿'; } else if (act === 'sit_taskbar') { emotion = 'cozy'; bubbleEmoji = '🪑'; } else if (act === 'sad_pout') { emotion = 'sad'; bubbleEmoji = '💧'; } else { emotion = 'happy'; bubbleEmoji = '✨'; } }
          out = { ok: true, action: act };
        } else if (name === 'calculateMath') {
          const calc = answerMathOrFactorial ? answerMathOrFactorial(String(args.expression || '')) : null;
          out = { ok: Boolean(calc), answer: calc || 'Could not calculate' };
          animation = 'typing'; emotion = 'happy'; bubbleEmoji = '⌨️';
        } else if (name === 'saveCustomMemory') {
          try {
            const list = await loadMemories();
            list.push({ id: Math.random().toString(36).slice(2, 11), category: String(args.category || 'preference'), text: String(args.text || ''), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
            await saveMemories(list);
            out = { ok: true, saved: true };
            animation = 'typing'; emotion = 'happy'; bubbleEmoji = '💖';
          } catch (e) { out = { ok: false, error: e.message }; }
        } else {
          out = await executeDesktopTool(name, args);
          if (name === 'minimizeWindow') { animation = 'minimize'; bubbleEmoji = '🧹'; }
          else if (name === 'maximizeWindow') { animation = 'maximize'; bubbleEmoji = '✨'; }
          else if (name === 'closeWindow' || name === 'closeApplication') { animation = 'wave'; bubbleEmoji = '👋'; }
          else if (name === 'pressKey' && /enter|return/i.test(String(args.key || ''))) { animation = 'press_enter'; bubbleEmoji = '↵'; }
          else if (/search|pressKey|hotkey|readScreen|clickText/i.test(name)) { animation = 'typing'; bubbleEmoji = '⌨️'; }
          else if (/open|spotify/i.test(name)) { animation = 'open_app'; bubbleEmoji = /youtube|spotify/i.test(name) ? '🎵' : '🚀'; }
          else { animation = 'typing'; bubbleEmoji = '⚙️'; }
          if (out?.ok) emotion = 'happy';
          else { emotion = 'sad'; bubbleEmoji = '💧'; }
        }
        actions.push({ tool: name, args, ok: out?.ok !== false, summary: out?.error || out?.result?.note || out?.answer || 'done' });
        toolSummaries.push(`${name}(${JSON.stringify(args)}) => ${JSON.stringify(out).slice(0, 320)}`);
      }
      const second = await callCompanionGemini(
        ai,
        systemPrompt,
        `User asked: ${text}\nTools executed:\n${toolSummaries.join('\n')}\nReply as Chibi in ONE short fresh natural sentence reporting what you actually saw or did (no markdown asterisks).`,
        null,
        capturedForFollowup
      );
      reply = second.ok ? String(second.response?.text || '').replace(/[*_"`]/g, '').trim() : '';
    } else {
      reply = String(first.response?.text || '').replace(/[*_"`]/g, '').trim();
      if (animation === 'none' && emotion === 'neutral') {
        if (/\b(sorry|apolog|my bad|forgive)\b/i.test(reply)) { emotion = 'sad'; animation = 'sad_pout'; bubbleEmoji = '💧'; }
        else if (/\b(yay|haha|hehe|love|glad|happy|awesome|cute|✨|💖)\b/i.test(reply)) { emotion = 'happy'; bubbleEmoji = '💖'; }
        else if (/\b(hmm|wonder|curious|maybe|interesting)\b/i.test(reply)) { emotion = 'curious'; bubbleEmoji = '🤔'; }
        else if (/\b(movie|popcorn|cozy|chair|watch)\b/i.test(reply)) { emotion = 'cozy'; bubbleEmoji = '🍿'; }
      }
    }

    if (!reply) reply = actions.length ? (actions.every((a) => a.ok) ? pickFresh('done', ['All set!', 'Done~', 'Sorted!', 'Got it done!']) : 'Hmm, that didn’t quite work.') : pickFresh('ack', ['Gotcha!', 'Okay~', 'Hehe, fair!', 'Noted!']);
    rememberReply(reply);
    return {
      ok: true, transcript: text, reply: reply.slice(0, 180),
      emotion, animation, bubbleEmoji, targetX, moveTo, iconMoves, iconWorkArea, voiceToggle,
      speak: readState().voiceEnabled, actions
    };
  }

  // --- Real-Time Windows Media (GSMTC) + WASAPI Loopback Beat/FFT Monitor ---
  const { spawn } = require('node:child_process');
  const GSMTC_PS = String.raw`
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
  Function Await($op, $t) { $m = $asTask.MakeGenericMethod($t); $task = $m.Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $cur = $mgr.GetCurrentSession()
  if (-not $cur) {
    @{ ok = $true; hasSession = $false } | ConvertTo-Json -Compress
    exit 0
  }
  $info = $cur.GetPlaybackInfo()
  $props = Await ($cur.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  @{
    ok = $true
    hasSession = $true
    app = [string]$cur.SourceAppUserModelId
    status = [string]$info.PlaybackStatus
    playbackType = [string]$info.PlaybackType
    title = [string]$props.Title
    artist = [string]$props.Artist
  } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; hasSession = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
`;

  const MUSIC_APP_RE = /spotify|apple\s*music|music\.youtube|youtubemusic|amazon\s*music|deezer|tidal|soundcloud|jiosaavn|saavn|gaana|wynk|aimp|foobar|winamp|groove|musicbee|zune/i;
  const VIDEO_APP_RE = /netflix|prime\s*video|hotstar|jiohotstar|disney|vlc|mpv|mpc-hc|mpc-be|plex|crunchyroll|potplayer|kmplayer|movies|media\s*player|kodi|stremio/i;
  const SHORT_RE = /\b(instagram|reels?|youtube\s*shorts?|tiktok|yt\s*shorts?|snapchat|spotlight)\b|(?<!\w)#(?:shorts?|reels?)\b/i;
  const MOVIE_TITLE_RE = /\b(full\s+movie|official\s+trailer|season\s+\d+|episode\s+\d+|\bs\d{1,2}e\d{1,2}\b|web\s*series|netflix|prime\s+video|hotstar|jiohotstar|disney\+?|crunchyroll|stremio|plex|vlc|mpv)\b/i;
  const MUSIC_CHANNEL_RE = /(?:^|\s)(?:vevo|t[\s\-]?series|universal\s+music|sony\s+music|saregama|zee\s+music|tips\s+official|yrf|speed\s+records|desi\s+melodies|white\s+hill\s+music|records|music\s+india|music\s+label|monstercat|ncs|nocopyrightsounds|lofi\s+girl|chilledcow|colors\s+studios|coke\s+studio)\b|-\s*topic$/i;
  const STRONG_MUSIC_RE = /\b(official\s+music\s+video|official\s+audio|official\s+lyric(?:al|\s+video)?|lyric(?:al|\s+video)?|lyrics\s+video|full\s+song|video\s+song|full\s+video\s+song|audio\s+song|music\s+video|film\s+version|movie\s+version|song\s+version|dance\s+version|unplugged|reprise|acoustic\s+version|karaoke|remix|slowed\s*\+?\s*reverb|mashup|cover\s+song|original\s+soundtrack|\bost\b|\bbgm\b|feat\.|ft\.|full\s+album|jukebox|lo[\s\-]?fi\s+(?:beats?|hip[\s\-]?hop|mix|playlist|radio)|phonk\s+mix|dj\s+mix|punjabi\s+song|hindi\s+song|english\s+song|bhangra\s+song)\b/i;
  const STRONG_MUSIC_ARTIST_RE = /\b(b\s*praak|jaani|pritam|arijit\s+singh|shreya\s+ghoshal|a\.?\s*r\.?\s*rahman|anirudh|diljit|honey\s+singh|badshah|atif\s+aslam|vishal[\s\-]?shekhar|sunidhi\s+chauhan|neha\s+kakkar|sonu\s+nigam|jubin\s+nautiyal|karan\s+aujla|ap\s+dhillon|sidhu\s+moosewala|shubh|alan\s+walker|taylor\s+swift|the\s+weeknd|bts|blackpink|eminem|drake|kendrick\s+lamar|bruno\s+mars|ed\s+sheeran)\b/i;
  const MUSIC_CHANNEL_VIDEO_OVERRIDE_RE = /\b(trailer|teaser|glimpse|promo|behind\s+the\s+scenes|\bbts\b|making\s+of|interview|reaction|reacting|dialogue|movie\s+scene|full\s+movie|comedy\s+scene|announcement|press\s+meet|launch\s+event|podcast|documentary|review|explained|tutorial)\b/i;
  const VIDEO_CUE_RE = /\b(trained|training|coding|code|coded|programming|developer|software|python|javascript|typescript|rust|c\+\+|java\b|html|css|react|node\.?js|ai\b|llm|gpt|gemini|machine\s+learning|neural\s+network|algorithm|database|tutorial|explained|documentary|vlog|podcast|interview|review|unboxing|reaction|reacting|gameplay|playthrough|walkthrough|speedrun|highlights?|livestream|stream|news|lecture|course|lesson|crash\s+course|guide|essay|breakdown|analysis|storytime|movie|film|trailer|teaser|episode|ep\.?\s*\d+|part\s*\d+|day\s*\d+|how\s+(?:i|to|we)|i\s+(?:built|made|tried|trained|bought|tested|spent|quit|survived|coded|hacked|fixed|created|turned)|why\s+|what\s+if|challenge|experiment|diy|recipe|cooking|workout|comedy|stand[\s\-]?up|prank|tech|benchmark|comparison|vs\.?|shorts?|compilation|funny\s+moments|fails?|tips|tricks)\b/i;

  const DANCE_STYLES = ['pop_groove', 'bounce_hiphop', 'edm_hype', 'lofi_sway', 'rock_headbang', 'disco_twirl', 'desi_bhangra', 'kpop_sharp'];
  function pickDanceStyle(title, artist, audio, prevStyle = '') {
    const label = `${title || ''} ${artist || ''}`.toLowerCase();
    // 1. Strong genre/artist cues match the music naturally
    if (/\b(punjabi|bhangra|dhol|diljit|honey\s+singh|badshah|karan\s+aujla|sidhu|moosewala|garba|nach|balle|daler|mika|guru\s+randhawa|ap\s+dhillon|shubh)\b/.test(label)) {
      return /\b(slow|sad|lofi|lo-fi|unplugged|acoustic|reverb)\b/.test(label) ? 'lofi_sway' : 'desi_bhangra';
    }
    if (/\b(k[\s\-]?pop|bts|blackpink|newjeans|twice|stray\s+kids|aespa|ive|le\s+sserafim|seventeen|jungkook|yoasobi|j[\s\-]?pop|anime|opening|ending|vocaloid|miku|idol|ado)\b/.test(label)) {
      return 'kpop_sharp';
    }
    if (/\b(rock|metal|punk|nirvana|linkin\s+park|metallica|ac\/?dc|queen|green\s+day|evanescence|slipknot|grunge|guitar|riff|foo\s+fighters|system\s+of\s+a\s+down|bon\s+jovi)\b/.test(label)) {
      return 'rock_headbang';
    }
    if (/\b(disco|funk|boogie|daft\s+punk|michael\s+jackson|bruno\s+mars|bee\s+gees|earth\s+wind|retro|synthwave|80s|70s|groove|uptown)\b/.test(label)) {
      return 'disco_twirl';
    }
    if (/\b(lo[\s\-]?fi|chill|study|rain|ambient|acoustic|piano|classical|sleep|sad|ballad|slowed|unplugged|soft|romantic|arijit|atif|ghazal|melody|peaceful|meditation)\b/.test(label)) {
      return 'lofi_sway';
    }
    if (/\b(phonk|trap|drill|rap|hip[\s\-]?hop|eminem|drake|kendrick|travis\s+scott|kanye|21\s+savage|bass\s+boost|808|metro\s+boomin|future|weeknd|lil\s+|snoop|tupac|biggie|divine|raftaar|kr\$na)\b/.test(label)) {
      return 'bounce_hiphop';
    }
    if (/\b(edm|house|techno|dubstep|dnb|drum\s+and\s+bass|trance|hardstyle|club|rave|electronic|alan\s+walker|marshmello|skrillex|calvin\s+harris|avicii|martin\s+garrix|dj\s+)\b/.test(label)) {
      return 'edm_hype';
    }
    if (/\b(bollywood|hindi|song|pritam|shreya|neha\s+kakkar|sunidhi|vishal|shekhar|a\.?r\.?\s+rahman|tamasha|item)\b/.test(label)) {
      return (audio?.bpm || 110) >= 112 ? 'desi_bhangra' : 'lofi_sway';
    }

    // 2. Real-time audio fingerprint classification (works even on untitled or browser streams!)
    const bpm = Number(audio?.bpm) || 112;
    const bass = Number(audio?.bass) || 0;
    const mid = Number(audio?.mid) || 0;
    const treb = Number(audio?.treble) || 0;
    const energy = Number(audio?.energy) || 0;
    if (energy < 0.16 || bpm <= 92) return 'lofi_sway';
    if (bass > 0.42 && bass > mid * 1.25) return 'bounce_hiphop';
    if (bpm >= 126 && energy >= 0.28) return 'edm_hype';
    if (mid + treb > Math.max(0.2, bass * 1.85)) return 'rock_headbang';

    // 3. Deterministic song hash picks a distinct groove for every song title so songs feel unique!
    if (title || artist) {
      let hash = 0;
      for (let i = 0; i < label.length; i++) hash = ((hash << 5) - hash + label.charCodeAt(i)) | 0;
      const pool = ['pop_groove', 'disco_twirl', 'kpop_sharp', 'bounce_hiphop', 'desi_bhangra', 'edm_hype'];
      let chosen = pool[Math.abs(hash) % pool.length];
      if (chosen === prevStyle) chosen = pool[(Math.abs(hash) + 1) % pool.length];
      return chosen;
    }
    return DANCE_STYLES.find((s) => s !== prevStyle) || 'pop_groove';
  }

  let liveAudio = {
    available: false, rms: 0, energy: 0, bass: 0, mid: 0, treble: 0, flux: 0,
    beat: false, bpm: 112, active: false, beatSeq: 0, updatedAt: 0
  };
  let gsmtcState = { hasSession: false, app: '', status: 'None', playbackType: '', title: '', artist: '', updatedAt: 0 };
  let gsmtcBusy = false;
  let lastMediaKey = '';
  let lastDanceStyle = '';
  let audioProc = null;

  function startAudioAnalyzer() {
    const appRoot = process.env.MYRAA_APP_ROOT || path.resolve(__dirname, '..');
    const exe = path.join(appRoot, 'bin', 'chibi-audio.exe');
    if (!fs.existsSync(exe)) return;
    try {
      audioProc = spawn(exe, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      let buf = '';
      audioProc.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('{')) continue;
          try {
            const j = JSON.parse(line);
            if (j.ready) { liveAudio.available = true; continue; }
            if (typeof j.rms === 'number') {
              liveAudio.available = true;
              liveAudio.rms = j.rms;
              liveAudio.energy = j.energy || 0;
              liveAudio.bass = j.bass || 0;
              liveAudio.mid = j.mid || 0;
              liveAudio.treble = j.treble || 0;
              liveAudio.flux = j.flux || 0;
              liveAudio.beat = Boolean(j.beat);
              liveAudio.bpm = j.bpm || liveAudio.bpm || 112;
              liveAudio.active = Boolean(j.active);
              if (j.beat) liveAudio.beatSeq = (liveAudio.beatSeq + 1) >>> 0;
              liveAudio.updatedAt = Date.now();
            }
          } catch {}
        }
      });
      audioProc.on('exit', () => { audioProc = null; });
      audioProc.on('error', () => { audioProc = null; });
      process.once('exit', () => { try { audioProc?.kill(); } catch {} });
    } catch { audioProc = null; }
  }
  startAudioAnalyzer();

  function pollGsmtc() {
    if (gsmtcBusy) return;
    gsmtcBusy = true;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', GSMTC_PS],
      { windowsHide: true, timeout: 4500, maxBuffer: 256 * 1024 },
      (err, stdout) => {
        gsmtcBusy = false;
        if (err) return;
        try {
          const d = JSON.parse(String(stdout || '').trim());
          if (d?.ok) {
            gsmtcState = {
              hasSession: Boolean(d.hasSession),
              app: String(d.app || ''),
              status: String(d.status || 'None'),
              playbackType: String(d.playbackType || ''),
              title: String(d.title || '').trim(),
              artist: String(d.artist || '').trim(),
              updatedAt: Date.now()
            };
          }
        } catch {}
      }
    );
  }
  pollGsmtc();
  setInterval(pollGsmtc, 2200).unref?.();

  function classifyMediaNow() {
    const enabled = readState().autoMediaReact !== false;
    if (!enabled) return { ok: true, enabled: false, kind: 'none', danceStyle: '', audio: liveAudio };

    const freshAudio = Date.now() - liveAudio.updatedAt < 1500;
    const audioActive = freshAudio && liveAudio.active;
    const s = gsmtcState;
    const playing = s.hasSession && /playing/i.test(s.status);
    const title = s.title || '';
    const artist = s.artist || '';
    const label = `${title} ${artist}`;
    const rawKey = `${s.app}|${title}|${artist}`;
    const userChoice = s.hasSession ? (mediaOverrides.get(rawKey) || '') : '';
    let kind = 'none';
    let needsAsk = false;
    let suggestedKind = 'video';

    if (playing) {
      if (userChoice === 'music' || userChoice === 'video') {
        kind = userChoice;
        if (pendingMediaAsk?.rawKey === rawKey) pendingMediaAsk = null;
      } else if (MUSIC_APP_RE.test(s.app)) {
        // Dedicated music app (Spotify, Apple Music, YouTube Music, SoundCloud, etc.)
        kind = 'music';
      } else if (VIDEO_APP_RE.test(s.app)) {
        // Dedicated movie/video player (Netflix, VLC, Prime Video, Hotstar, etc.)
        kind = 'video';
      } else {
        // Browser or generic player: NEVER guess music from raw bass/voice tone!
        // Strip song-version parentheticals like "(Film Version)" / "(From the Movie ...)" before checking VIDEO_CUE_RE!
        const cleanTitleForVideo = title
          .replace(/\(\s*(?:film|movie|song|audio|music|acoustic|unplugged|reprise|lyrical|lyric|slowed|reverb|extended|official)[^)]*\)/gi, ' ')
          .replace(/\[\s*(?:film|movie|song|audio|music|acoustic|unplugged|reprise|lyrical|lyric|slowed|reverb|extended|official)[^\]]*\]/gi, ' ')
          .replace(/\(\s*from\s+[^)]+\)/gi, ' ');
        const isChannelVideo = MUSIC_CHANNEL_VIDEO_OVERRIDE_RE.test(title);
        const hasVideoCue = VIDEO_CUE_RE.test(cleanTitleForVideo);
        const hasStrongMusic =
          (!isChannelVideo && (MUSIC_CHANNEL_RE.test(artist) || STRONG_MUSIC_RE.test(label))) ||
          (!isChannelVideo && !hasVideoCue && STRONG_MUSIC_ARTIST_RE.test(label));
        if (hasStrongMusic) {
          kind = 'music';
        } else {
          // Default browser/YouTube clips cleanly to video (NO annoying "video or music?" popup!).
          // User can always say "Chibi, this is music" anytime to switch & remember it as music.
          kind = 'video';
          needsAsk = false;
        }
      }
    } else if (!playing && pendingMediaAsk && (!s.hasSession || pendingMediaAsk.rawKey !== rawKey)) {
      pendingMediaAsk = null;
    }

    const mediaKey = `${kind}|${rawKey}`;
    const fgTitle = String(windowsCache?.data?.activeWindow?.title || '');
    const subtypeLabel = `${s.app || ''} ${title} ${artist} ${fgTitle}`;
    let mediaSubtype = '';
    if (kind === 'video') {
      if (VIDEO_APP_RE.test(s.app) || MOVIE_TITLE_RE.test(subtypeLabel)) mediaSubtype = 'movie';
      else if (SHORT_RE.test(subtypeLabel)) mediaSubtype = 'short';
      else mediaSubtype = 'video';
    }
    let danceStyle = '';
    if (kind === 'music') {
      if (mediaKey !== lastMediaKey || !lastDanceStyle) {
        lastDanceStyle = pickDanceStyle(title, artist, liveAudio, lastDanceStyle);
        lastMediaKey = mediaKey;
      }
      danceStyle = lastDanceStyle;
    } else {
      lastMediaKey = mediaKey;
    }

    return {
      ok: true,
      enabled: true,
      kind,
      mediaSubtype,
      needsAsk,
      suggestedKind,
      rawKey,
      playbackStatus: s.status,
      app: s.app,
      title,
      artist,
      danceStyle,
      mediaKey,
      audio: {
        available: liveAudio.available,
        active: audioActive,
        rms: liveAudio.rms,
        energy: liveAudio.energy,
        bass: liveAudio.bass,
        mid: liveAudio.mid,
        treble: liveAudio.treble,
        beat: liveAudio.beat,
        beatSeq: liveAudio.beatSeq,
        bpm: liveAudio.bpm
      }
    };
  }

  // --- Live Download Progress Monitor (Browser + Steam + Downloader Windows, zero URL/path leaks!) ---
  const { DatabaseSync } = (() => {
    try { return require('node:sqlite'); } catch { return { DatabaseSync: null }; }
  })();
  const dlSpeedMap = new Map();     // id -> { bytes, at, speedBps }
  const dlPrevActive = new Map();   // id -> last item
  const dlCompletedQueue = [];      // newly completed announcements (consumed once by stage)
  let dlCache = { at: 0, deepAt: 0, data: { ok: true, active: [], recent: [], primary: null, summary: 'Nothing is downloading right now.' } };
  let dlFoldersCache = null;
  let steamLibsCache = null;

  function formatBytes(b) {
    const n = Number(b || 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n >= 1073741824) return `${(n / 1073741824).toFixed(2)} GB`;
    if (n >= 1048576) return `${(n / 1048576).toFixed(n >= 104857600 ? 0 : 1)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return `${Math.round(n)} B`;
  }
  function formatEta(sec) {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    if (!Number.isFinite(s) || s <= 0 || s > 86400 * 7) return '';
    if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
    if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
    return `${s}s`;
  }
  function shortDlName(name) {
    const base = path.basename(String(name || 'file'))
      .replace(/\.(crdownload|part|opdownload|download|aria2)$/i, '')
      .trim();
    return base.length > 38 ? `${base.slice(0, 35)}...` : (base || 'file');
  }
  function parseSizeToken(val, unit) {
    const num = Number(String(val).replace(/,/g, ''));
    if (!Number.isFinite(num)) return 0;
    const u = String(unit || '').toUpperCase();
    if (u.startsWith('G')) return Math.round(num * 1073741824);
    if (u.startsWith('M')) return Math.round(num * 1048576);
    if (u.startsWith('K')) return Math.round(num * 1024);
    return Math.round(num);
  }
  function getDownloadDirs() {
    if (dlFoldersCache) return dlFoldersCache;
    const dirs = new Set();
    const home = process.env.USERPROFILE || require('node:os').homedir();
    if (home) dirs.add(path.join(home, 'Downloads'));
    try {
      const out = require('node:child_process').execFileSync(
        'reg.exe',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}'],
        { encoding: 'utf8', windowsHide: true, timeout: 2500 }
      );
      const m = out.match(/REG_(?:EXPAND_)?SZ\s+(.+)/i);
      if (m) {
        const expanded = m[1].trim().replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
        if (expanded && fs.existsSync(expanded)) dirs.add(expanded);
      }
    } catch {}
    dlFoldersCache = [...dirs].filter((d) => { try { return fs.existsSync(d); } catch { return false; } });
    return dlFoldersCache;
  }
  function getSteamLibraries(force = false) {
    if (steamLibsCache && !force) return steamLibsCache;
    const libs = new Set();
    try {
      const out = require('node:child_process').execFileSync(
        'reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
        { encoding: 'utf8', windowsHide: true, timeout: 2500 }
      );
      const m = out.match(/REG_SZ\s+(.+)/i);
      if (m) {
        const root = m[1].trim().replace(/\//g, '\\');
        libs.add(root);
        const vdf = path.join(root, 'steamapps', 'libraryfolders.vdf');
        if (fs.existsSync(vdf)) {
          const txt = fs.readFileSync(vdf, 'utf8');
          for (const pm of txt.matchAll(/"path"\s+"([^"]+)"/g)) {
            libs.add(pm[1].replace(/\\\\/g, '\\'));
          }
        }
      }
    } catch {}
    steamLibsCache = [...libs].filter((d) => { try { return fs.existsSync(path.join(d, 'steamapps')); } catch { return false; } });
    return steamLibsCache;
  }
  function getBrowserHistoryPaths() {
    const lad = process.env.LOCALAPPDATA || '';
    if (!lad) return [];
    const roots = [
      { source: 'Chrome', dir: path.join(lad, 'Google', 'Chrome', 'User Data') },
      { source: 'Brave', dir: path.join(lad, 'BraveSoftware', 'Brave-Browser', 'User Data') },
      { source: 'Edge', dir: path.join(lad, 'Microsoft', 'Edge', 'User Data') }
    ];
    const out = [];
    for (const r of roots) {
      for (const prof of ['Default', 'Profile 1', 'Profile 2', 'Profile 3']) {
        const p = path.join(r.dir, prof, 'History');
        try { if (fs.existsSync(p)) out.push({ source: r.source, file: p }); } catch {}
      }
    }
    return out;
  }
  function readBrowserDownloads() {
    if (!DatabaseSync) return { active: [], recent: [] };
    const active = [];
    const recent = [];
    const dbs = getBrowserHistoryPaths();
    for (const { source, file } of dbs) {
      const tmp = path.join(require('node:os').tmpdir(), `chibi_hist_${source}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.db`);
      try {
        fs.copyFileSync(file, tmp);
        const db = new DatabaseSync(tmp, { readOnly: true, readBigInts: true });
        try {
          const rows = db.prepare(
            'SELECT target_path, current_path, received_bytes, total_bytes, state, start_time FROM downloads WHERE state IN (0, 1) ORDER BY start_time DESC LIMIT 8'
          ).all();
          for (const row of rows) {
            const st = Number(row.state);
            const recv = Number(row.received_bytes || 0n);
            const total = Number(row.total_bytes || 0n);
            const startUs = row.start_time ? String(row.start_time) : '0';
            const rawName = String(row.target_path || row.current_path || '');
            if (!rawName) continue;
            const name = shortDlName(rawName);
            if (st === 0) {
              active.push({
                id: `${source.toLowerCase()}:${rawName.toLowerCase()}`,
                source,
                name,
                matchKey: name.toLowerCase(),
                receivedBytes: Math.max(0, recv),
                totalBytes: Math.max(0, total),
                startUs,
                state: 'downloading'
              });
            } else if (st === 1 && recv > 0) {
              recent.push({
                id: `${source.toLowerCase()}:${rawName.toLowerCase()}`,
                source,
                name,
                receivedBytes: recv,
                totalBytes: total > 0 ? total : recv,
                startUs,
                state: 'complete'
              });
            }
          }
        } finally {
          db.close();
        }
      } catch {}
      finally {
        try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
      }
    }
    recent.sort((a, b) => (a.startUs < b.startUs ? 1 : a.startUs > b.startUs ? -1 : 0));
    return { active, recent: recent.slice(0, 4) };
  }
  function scanPartialFiles() {
    const out = [];
    for (const dir of getDownloadDirs()) {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const e of entries) {
          if (!e.isFile()) continue;
          if (!/\.(crdownload|part|opdownload|download|aria2)$/i.test(e.name)) continue;
          const full = path.join(dir, e.name);
          const stat = fs.statSync(full);
          if (Date.now() - stat.mtimeMs > 60 * 60 * 1000) continue;
          const name = shortDlName(e.name);
          out.push({
            id: `file:${full.toLowerCase()}`,
            source: 'Browser',
            name,
            matchKey: name.toLowerCase(),
            receivedBytes: stat.size,
            totalBytes: 0,
            state: 'downloading'
          });
        }
      } catch {}
    }
    return out;
  }
  function scanSteamDownloads(forceLibs = false) {
    const out = [];
    for (const lib of getSteamLibraries(forceLibs)) {
      const sa = path.join(lib, 'steamapps');
      try {
        const files = fs.readdirSync(sa).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
        for (const f of files) {
          const txt = fs.readFileSync(path.join(sa, f), 'utf8');
          const appId = (txt.match(/"appid"\s+"(\d+)"/i) || [])[1];
          const name = (txt.match(/"name"\s+"([^"]+)"/i) || [])[1];
          const flags = Number((txt.match(/"StateFlags"\s+"(\d+)"/i) || [])[1] || 0);
          const toDl = Number((txt.match(/"BytesToDownload"\s+"(\d+)"/i) || [])[1] || 0);
          const dled = Number((txt.match(/"BytesDownloaded"\s+"(\d+)"/i) || [])[1] || 0);
          const activeFlag = Boolean(flags & (1024 | 256 | 128)) && flags !== 4;
          if (activeFlag && toDl > 0 && dled < toDl) {
            out.push({
              id: `steam:${appId || f}`,
              source: 'Steam',
              name: shortDlName(name || `Steam App ${appId}`),
              matchKey: String(name || '').toLowerCase(),
              receivedBytes: dled,
              totalBytes: toDl,
              state: 'downloading'
            });
          }
        }
      } catch {}
    }
    return out;
  }
  function scanDownloadWindows() {
    const out = [];
    const wins = Array.isArray(windowsCache?.data?.windows) ? windowsCache.data.windows : [];
    const DL_WIN_RE = /\b(downloading|download(?:er|s)?|copying|moving|qbittorrent|utorrent|bittorrent|internet\s+download\s+manager|free\s+download\s+manager|epic\s+games|swiftget|aria2)\b/i;
    for (const w of wins) {
      const title = String(w?.title || '').trim();
      if (!title || !DL_WIN_RE.test(title)) continue;
      if (/google\s+chrome|brave|microsoft\s+edge|firefox/i.test(title) && !/downloading|\d+\s*%/i.test(title)) continue;
      const pctM = title.match(/(\d{1,3}(?:\.\d)?)\s*%/);
      const fracM = title.match(/([\d.,]+)\s*(GB|MB|KB|B)\s*(?:\/|of)\s*([\d.,]+)\s*(GB|MB|KB|B)/i);
      const recv = fracM ? parseSizeToken(fracM[1], fracM[2]) : 0;
      const total = fracM ? parseSizeToken(fracM[3], fracM[4]) : 0;
      const percent = pctM ? Math.min(100, Math.max(0, Number(pctM[1]))) : (total > 0 ? Math.min(100, Math.round((recv / total) * 100)) : null);
      if (percent === null && total <= 0) continue;
      out.push({
        id: `win:${String(w.proc || 'app').toLowerCase()}:${title.slice(0, 20).toLowerCase()}`,
        source: String(w.proc || 'App').replace(/\.exe$/i, ''),
        name: shortDlName(title.replace(/\s*[-|•]\s*(?:google chrome|brave|microsoft edge|firefox).*/i, '').replace(/\d{1,3}(?:\.\d)?\s*%/g, '').trim() || 'Download'),
        matchKey: '',
        receivedBytes: recv,
        totalBytes: total,
        percentHint: percent,
        state: 'downloading'
      });
    }
    return out;
  }
  function decorateDownload(it, now) {
    const prev = dlSpeedMap.get(it.id);
    let speedBps = 0;
    if (prev && it.receivedBytes >= prev.bytes) {
      const dt = (now - prev.at) / 1000;
      if (dt >= 0.5 && dt <= 60) {
        const inst = (it.receivedBytes - prev.bytes) / dt;
        speedBps = prev.speedBps > 0 ? (inst * 0.4 + prev.speedBps * 0.6) : inst;
      } else {
        speedBps = prev.speedBps || 0;
      }
    }
    dlSpeedMap.set(it.id, { bytes: it.receivedBytes, at: now, speedBps });
    const remainingBytes = it.totalBytes > 0 ? Math.max(0, it.totalBytes - it.receivedBytes) : null;
    const percent = it.totalBytes > 0
      ? Math.min(100, Math.round((it.receivedBytes / it.totalBytes) * 100))
      : (typeof it.percentHint === 'number' ? Math.round(it.percentHint) : null);
    const etaSec = (remainingBytes !== null && remainingBytes > 0 && speedBps > 1024)
      ? Math.round(remainingBytes / speedBps)
      : null;
    let text;
    if (it.totalBytes > 0 && remainingBytes !== null) {
      const spTxt = speedBps > 1024 ? ` at ${formatBytes(speedBps)}/s` : '';
      const etaTxt = etaSec ? ` (~${formatEta(etaSec)} left)` : '';
      text = `${it.name}: ${formatBytes(it.receivedBytes)} done, ${formatBytes(remainingBytes)} left (${percent}%)${spTxt}${etaTxt}`;
    } else if (percent !== null) {
      const remPct = Math.max(0, 100 - percent);
      text = `${it.name}: ${percent}% done, ${remPct}% left`;
    } else {
      const spTxt = speedBps > 1024 ? ` at ${formatBytes(speedBps)}/s` : '';
      text = `${it.name}: ${formatBytes(it.receivedBytes)} downloaded${spTxt} (total size unknown)`;
    }
    return {
      id: it.id,
      source: it.source,
      name: it.name,
      receivedBytes: it.receivedBytes,
      totalBytes: it.totalBytes,
      remainingBytes,
      percent,
      speedBps: Math.round(speedBps),
      etaSec,
      state: 'downloading',
      text
    };
  }
  function getDownloadStatus(deep = false) {
    const now = Date.now();
    if (!deep && now - dlCache.at < 2500) return dlCache.data;
    const partials = scanPartialFiles();
    const shouldReadDb = deep || (partials.length > 0 && now - dlCache.deepAt > 5000);
    const dbRes = shouldReadDb ? readBrowserDownloads() : { active: [], recent: dlCache.data.recent || [] };
    if (shouldReadDb) dlCache.deepAt = now;

    const byName = new Map();
    const activeRaw = [];
    for (const row of dbRes.active) {
      activeRaw.push(row);
      byName.set(row.matchKey, row);
    }
    for (const pf of partials) {
      if (byName.has(pf.matchKey)) {
        const match = byName.get(pf.matchKey);
        if (pf.receivedBytes > match.receivedBytes) match.receivedBytes = pf.receivedBytes;
      } else {
        activeRaw.push(pf);
      }
    }
    for (const st of scanSteamDownloads(deep)) activeRaw.push(st);
    for (const wn of scanDownloadWindows()) {
      const dup = activeRaw.some((a) => a.name.toLowerCase() === wn.name.toLowerCase());
      if (!dup) activeRaw.push(wn);
    }

    const active = activeRaw.map((it) => decorateDownload(it, now));
    const currentIds = new Set(active.map((a) => a.id));

    for (const [prevId, prevItem] of dlPrevActive.entries()) {
      if (!currentIds.has(prevId)) {
        const bigEnough = prevItem.receivedBytes >= 524288 || prevItem.percent !== null || prevItem.source === 'Steam';
        if (bigEnough) {
          const finalBytes = prevItem.totalBytes > 0 ? prevItem.totalBytes : prevItem.receivedBytes;
          dlCompletedQueue.push({
            id: prevId,
            name: prevItem.name,
            source: prevItem.source,
            sizeText: finalBytes > 0 ? formatBytes(finalBytes) : '',
            at: now
          });
          while (dlCompletedQueue.length > 5) dlCompletedQueue.shift();
        }
        dlSpeedMap.delete(prevId);
      }
    }
    dlPrevActive.clear();
    for (const a of active) dlPrevActive.set(a.id, a);

    const recent = dbRes.recent || [];
    let summary;
    if (active.length === 1) {
      summary = active[0].text;
    } else if (active.length > 1) {
      summary = `${active.length} downloads active — ${active.slice(0, 2).map((a) => a.text).join(' | ')}`;
    } else if (recent.length) {
      summary = `No active downloads right now. Last finished: ${recent[0].name} (${formatBytes(recent[0].totalBytes)}).`;
    } else {
      summary = 'Nothing is downloading right now.';
    }

    const data = { ok: true, active, recent, primary: active[0] || null, summary };
    dlCache = { at: now, deepAt: dlCache.deepAt, data };
    return data;
  }
  function getCachedDownloadSummary() {
    const a = dlCache.data?.active || [];
    return a.length ? a.slice(0, 3).map((x) => x.text).join('; ') : '';
  }
  app.get('/api/companion/downloads', (req, res) => {
    const deep = req.query.deep === '1' || req.query.deep === 'true';
    const data = getDownloadStatus(deep);
    const completed = dlCompletedQueue.splice(0, dlCompletedQueue.length);
    res.json({ ...data, completed });
  });

  app.get('/api/companion/media', (_req, res) => {
    res.json(classifyMediaNow());
  });

  app.post('/api/companion/media/choice', (req, res) => {
    const rawKey = String(req.body?.rawKey || '').trim();
    const choice = req.body?.choice === 'music' ? 'music' : req.body?.choice === 'video' ? 'video' : '';
    if (!rawKey || !choice) return res.status(400).json({ ok: false, error: 'rawKey and choice required' });
    mediaOverrides.set(rawKey, choice);
    while (mediaOverrides.size > 120) mediaOverrides.delete(mediaOverrides.keys().next().value);
    if (pendingMediaAsk?.rawKey === rawKey) pendingMediaAsk = null;
    res.json({ ok: true, rawKey, choice, media: classifyMediaNow() });
  });

  app.post('/api/companion/media/test-session', (req, res) => {
    // Allow optional local test override to clear/verify classification without mocking live playback.
    if (req.body?.clear) {
      pollGsmtc();
      return res.json({ ok: true });
    }
    const title = String(req.body?.title || '');
    const artist = String(req.body?.artist || '');
    const appName = String(req.body?.app || 'Chrome');
    const prev = gsmtcState;
    gsmtcState = { hasSession: true, app: appName, status: 'Playing', playbackType: String(req.body?.playbackType || 'Music'), title, artist, updatedAt: Date.now() };
    const result = classifyMediaNow();
    gsmtcState = prev;
    res.json(result);
  });

  // --- Privacy-safe Web Search Monitor & Suggestions (window title only — zero keylogging!) ---
  const SENSITIVE_SEARCH_RE = /\b(password|passwd|otp|cvv|credit\s*card|debit\s*card|netbanking|bank\s+login|upi\s*pin|ssn|aadhaar|pan\s+card|passport|login|sign\s*in|incognito|porn|xvideos|xnxx|hentai|nsfw|onlyfans|suicide|self[\s\-]?harm)\b/i;
  const searchSuggestCache = new Map(); // normalized query -> suggestion
  let lastSearchSuggestAt = 0;

  app.post('/api/companion/search-suggest', async (req, res) => {
    if (readState().webSearchSuggest === false) {
      return res.json({ ok: true, skipped: 'disabled' });
    }
    const rawQuery = String(req.body?.query || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const engine = String(req.body?.engine || 'Google').trim().slice(0, 24);
    if (rawQuery.length < 3) return res.json({ ok: true, skipped: 'too_short' });
    if (SENSITIVE_SEARCH_RE.test(rawQuery)) return res.json({ ok: true, skipped: 'sensitive' });
    if (/^https?:\/\//i.test(rawQuery)) return res.json({ ok: true, skipped: 'url' });

    const norm = rawQuery.toLowerCase();
    if (searchSuggestCache.has(norm)) {
      return res.json({ ok: true, query: rawQuery, engine, suggestion: searchSuggestCache.get(norm), cached: true });
    }
    const force = Boolean(req.body?.force);
    if (!force && Date.now() - lastSearchSuggestAt < 16000) {
      return res.json({ ok: true, skipped: 'cooldown' });
    }
    const apiKey = getGeminiApiKey();
    if (!apiKey) return res.json({ ok: false, skipped: 'no_api_key' });

    lastSearchSuggestAt = Date.now();
    try {
      const ai = new GoogleGenAI({ apiKey });
      const sys = 'You are Chibi, a cute, sharp, helpful, feminine 3D Windows desktop companion. Give ONE practical, specific, short suggestion or tip directly related to what the user just searched. Max 18 words. Plain text only: no markdown, no asterisks, no em dashes, no greetings or fluff.';
      const prompt = `The user just searched on ${engine}: "${rawQuery}". Give one genuinely helpful suggestion or tip.`;
      const r = await callCompanionGemini(ai, sys, prompt, null, null);
      if (!r.ok) return res.json({ ok: false, error: r.error });
      const parts = r.response?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p?.text || '').join(' ').replace(/[*_"`#—]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!text) return res.json({ ok: true, skipped: 'empty' });
      const clean = text.length > 140 ? `${text.slice(0, 137).trim()}...` : text;
      searchSuggestCache.set(norm, clean);
      while (searchSuggestCache.size > 60) searchSuggestCache.delete(searchSuggestCache.keys().next().value);
      res.json({ ok: true, query: rawQuery, engine, suggestion: clean });
    } catch (err) {
      res.json({ ok: false, error: String(err?.message || err) });
    }
  });

  let lastAutoVideoReviewAt = 0;

  app.post('/api/companion/video-auto-review', async (req, res) => {
    const now = Date.now();
    if (now - lastAutoVideoReviewAt < 90_000) return res.json({ ok: false, skipped: 'cooldown' });
    const apiKey = getGeminiApiKey();
    if (!apiKey) return res.json({ ok: false, skipped: 'no_key' });
    lastAutoVideoReviewAt = now;
    const phase = req.body?.phase === 'finished' ? 'finished' : 'watching';
    const title = String(req.body?.title || gsmtcState.title || '').trim();
    const artist = String(gsmtcState.artist || '').trim();
    let shotB64 = null;
    try {
      const cap = await executeDesktopTool('viewScreen', { max_dim: 1280, quality: 72 });
      if (cap?.ok && cap.data_base64) shotB64 = cap.data_base64;
    } catch {}
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = phase === 'finished'
        ? `The user just finished watching a video${title ? ` titled "${title}"${artist ? ` by ${artist}` : ''}` : ''}. Give your own quick, playful, natural 1-sentence opinion or mini review on it! Do NOT ask "want a review?". No markdown or asterisks.`
        : `Look at the screenshot of the video currently playing${title ? ` ("${title}"${artist ? ` by ${artist}` : ''})` : ''}. FIRST: if you see a picture, thumbnail, or clip of YOURSELF (a cute small chibi girl with brown pigtails and a peach/pink dress, or the Chibi app/logo/website), start with "Is that me?! Wow!" and give one playful line! Otherwise, give your own genuine, short 1-sentence reaction or mini review of the video right now (do NOT ask "want a review?"). No markdown or asterisks.`;
      const out = await callCompanionGemini(
        ai,
        'You are Chibi, a cute, lively youthful feminine 3D desktop companion. Share natural 1-sentence speech-bubble reactions with zero markdown.',
        prompt,
        null,
        shotB64
      );
      if (!out.ok) return res.json({ ok: false, skipped: 'api_unavailable' });
      const review = String(out.response?.text || '').replace(/[*_"`]/g, '').trim().slice(0, 180);
      if (!review) return res.json({ ok: false, skipped: 'empty' });
      const sawSelf = /\bis that me\b|\bthat'?s me\b|\bme\?!\b/i.test(review);
      rememberReply(review);
      res.json({ ok: true, review, sawSelf });
    } catch {
      res.json({ ok: false, skipped: 'error' });
    }
  });

  const _sttModelCooldown = new Map();
  let _lastGoodSttModel = null;

  function runOfflineWakeCheck(audioBase64, speakerActive = false) {
    return new Promise((resolve) => {
      if (!audioBase64 || audioBase64.length > 105000) return resolve(false);
      const tmpWav = path.join(require('node:os').tmpdir(), `chibi_wake_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`);
      try {
        fs.writeFileSync(tmpWav, Buffer.from(audioBase64, 'base64'));
      } catch {
        return resolve(false);
      }
      // Strict 2-pass rejection gate (tighter when speaker audio is active so YouTube NEVER false-wakes her!):
      const minConf = speakerActive ? 0.86 : 0.80;
      const psScript = [
        'Add-Type -AssemblyName System.Speech',
        '$recs = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()',
        'if ($recs.Count -eq 0) { Write-Output "NONE"; exit 0 }',
        `$wf = '${tmpWav.replace(/'/g, "''")}'`,
        '$eng1 = New-Object System.Speech.Recognition.SpeechRecognitionEngine($recs[0].Culture)',
        '$dg = New-Object System.Speech.Recognition.DictationGrammar',
        '$eng1.LoadGrammar($dg)',
        '$eng1.SetInputToWaveFile($wf)',
        '$rd = $eng1.Recognize()',
        '$eng1.Dispose()',
        'if ($rd) {',
        '  $t = $rd.Text.Trim()',
        '  if ($t -match "(?i)\\b(chibi|chiby|chibby|chibbi|cheebi|shibi)\\b") { Write-Output ("MATCH_DICT:" + $t); exit 0 }',
        '  $wc = ($t -split "\\s+").Count',
        `  if (($wc -ge 2 -and $rd.Confidence -ge ${speakerActive ? '0.28' : '0.45'}) -or $rd.Confidence -ge 0.68) { Write-Output ("REJECT_SPEECH:" + $t); exit 0 }`,
        '}',
        '$eng2 = New-Object System.Speech.Recognition.SpeechRecognitionEngine($recs[0].Culture)',
        '$choices = New-Object System.Speech.Recognition.Choices @("Chibi","Hey Chibi","Hi Chibi","OK Chibi","Chibi Chibi")',
        '$gb = New-Object System.Speech.Recognition.GrammarBuilder($choices)',
        '$gb.Culture = $recs[0].Culture',
        '$eng2.LoadGrammar((New-Object System.Speech.Recognition.Grammar($gb)))',
        '$eng2.SetInputToWaveFile($wf)',
        '$r = $eng2.Recognize()',
        '$eng2.Dispose()',
        `if ($r -and $r.Confidence -ge ${minConf}) { Write-Output ("MATCH:" + $r.Text + ":" + [Math]::Round($r.Confidence,3)) } else { Write-Output "NONE" }`
      ].join('; ');
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript], { windowsHide: true, timeout: 5000 }, (_err, stdout) => {
        try { fs.unlinkSync(tmpWav); } catch {}
        const out = String(stdout || '').trim();
        resolve(out.startsWith('MATCH:') || out.startsWith('MATCH_DICT:'));
      });
    });
  }

  app.post('/api/companion/hear', async (req, res) => {
    const audioBase64 = String(req.body?.audio || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/wav');
    const speakerActive = Boolean(req.body?.speakerActive) || Boolean(liveAudio.active && Date.now() - liveAudio.updatedAt < 2000);
    const followUpActive = Boolean(req.body?.followUpActive)
      || Boolean(pendingMessage && Date.now() <= pendingMessage.expiresAt)
      || Boolean(pendingLocation && Date.now() <= pendingLocation.expiresAt)
      || Boolean(pendingMediaAsk && Date.now() <= pendingMediaAsk.expiresAt);
    if (!audioBase64 || audioBase64.length < 200) {
      return res.json({ ok: true, empty: true, transcript: '' });
    }
    // FREE offline gate FIRST when not in a follow-up window:
    // Rejects YouTube/room chatter with ZERO Gemini API quota burned and ZERO false "you said something?" popups!
    if (!followUpActive) {
      const wokeOffline = await runOfflineWakeCheck(audioBase64, speakerActive);
      if (!wokeOffline) {
        return res.json({ ok: true, empty: true, ignoredNoWake: true, transcript: '' });
      }
      if (audioBase64.length < 105000) {
        pushHearLog({ status: 'wake_only_offline', heard: 'Chibi', wavLen: audioBase64.length });
        return res.json({
          ok: true, wakeOnly: true, transcript: 'Chibi',
          reply: pickFresh('wake', WAKE_ONLY_LINES),
          emotion: 'curious', animation: 'wave', bubbleEmoji: '👂',
          followUpSeconds: 5, speak: readState().voiceEnabled, actions: []
        });
      }
    }
    const apiKey = getGeminiApiKey();
    if (!apiKey) return res.status(400).json({ ok: false, error: 'Add a Gemini API key in Settings first!' });
    try {
      const ai = new GoogleGenAI({ apiKey });
      const baseSttModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
      const nowMs = Date.now();
      const ordered = [];
      if (_lastGoodSttModel && (_sttModelCooldown.get(_lastGoodSttModel) || 0) <= nowMs) ordered.push(_lastGoodSttModel);
      for (const m of baseSttModels) {
        if (!ordered.includes(m) && (_sttModelCooldown.get(m) || 0) <= nowMs) ordered.push(m);
      }
      const sttModels = ordered.length ? ordered : baseSttModels.slice(0, 2);
      let tr = null;
      let lastErr = null;
      for (const sttModel of sttModels) {
        let timeoutId;
        try {
          const genPromise = ai.models.generateContent({
            model: sttModel,
            contents: [
              {
                role: 'user',
                parts: [
                  { inlineData: { mimeType, data: audioBase64 } },
                  { text: 'Transcribe what is spoken in English or Hinglish. Note: the assistant wake word is "Chibi" (pronounced "chee-bee"). Return ONLY the exact spoken words. Return EMPTY only if there is silence or non-speech noise.' }
                ]
              }
            ],
            config: {
              temperature: 0.0,
              maxOutputTokens: sttModel.includes('hydrogen') ? 256 : 80,
              ...(sttModel.includes('hydrogen') ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {})
            }
          });
          const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error(`STT timeout ${sttModel}`)), 5500);
          });
          tr = await Promise.race([genPromise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
          if (tr) {
            _lastGoodSttModel = sttModel;
            break;
          }
        } catch (e) {
          clearTimeout(timeoutId);
          lastErr = e;
          const msg = String(e?.message || e);
          if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) _sttModelCooldown.set(sttModel, Date.now() + 1_800_000);
          else if (/503|UNAVAILABLE|timeout/i.test(msg)) _sttModelCooldown.set(sttModel, Date.now() + 90_000);
          else if (/404|NOT_FOUND|deprecated/i.test(msg)) _sttModelCooldown.set(sttModel, Date.now() + 600_000);
        }
      }
      if (!tr) {
        const offlineWake = await runOfflineWakeCheck(audioBase64);
        if (offlineWake) {
          pushHearLog({ status: 'wake_only_offline', heard: 'Chibi', wavLen: audioBase64.length });
          return res.json({
            ok: true, wakeOnly: true, transcript: 'Chibi',
            reply: pickFresh('wake', WAKE_ONLY_LINES),
            emotion: 'curious', animation: 'wave', bubbleEmoji: '👂',
            followUpSeconds: 8, speak: readState().voiceEnabled, actions: []
          });
        }
        pushHearLog({ status: 'stt_error', error: String(lastErr?.message || lastErr || 'unavailable'), wavLen: audioBase64.length });
        return res.json({ ok: true, empty: true, busy: true, transcript: '' });
      }
      const heard = String(tr?.text || '').replace(/[*_"`]/g, '').trim();
      if (!heard || /^EMPTY\.?$/i.test(heard) || heard.length < 2) {
        const offlineWake = await runOfflineWakeCheck(audioBase64);
        if (offlineWake) {
          pushHearLog({ status: 'wake_only_offline', heard: 'Chibi', wavLen: audioBase64.length });
          return res.json({
            ok: true, wakeOnly: true, transcript: 'Chibi',
            reply: pickFresh('wake', WAKE_ONLY_LINES),
            emotion: 'curious', animation: 'wave', bubbleEmoji: '👂',
            followUpSeconds: 8, speak: readState().voiceEnabled, actions: []
          });
        }
        pushHearLog({ status: 'empty', heard, wavLen: audioBase64.length });
        return res.json({ ok: true, empty: true, transcript: '' });
      }
      const wakeMatch = WAKE_WORD_RE.exec(heard);
      if (!wakeMatch && !followUpActive) {
        pushHearLog({ status: 'ignored_no_wake', heard, followUpActive, wavLen: audioBase64.length });
        return res.json({ ok: true, empty: true, ignoredNoWake: true, transcript: heard });
      }
      if (!wakeMatch && followUpActive && heard.split(/\s+/).length > 10) {
        pushHearLog({ status: 'ignored_long_ambient', heard, followUpActive });
        return res.json({ ok: true, empty: true, ignoredNoWake: true, transcript: heard });
      }
      let command = heard;
      if (wakeMatch) {
        const gRe = new RegExp(WAKE_WORD_RE.source, 'gi');
        command = heard.replace(gRe, ' ').replace(/\s+/g, ' ').trim();
      }
      if (!command || command.length < 2) {
        pushHearLog({ status: 'wake_only', heard });
        return res.json({
          ok: true, wakeOnly: true, transcript: heard,
          reply: pickFresh('wake', WAKE_ONLY_LINES),
          emotion: 'curious', animation: 'wave', bubbleEmoji: '👂',
          followUpSeconds: 6, speak: readState().voiceEnabled, actions: []
        });
      }
      if (command.split(/\s+/).length > 18) {
        pushHearLog({ status: 'ignored_long_cmd', heard, command });
        return res.json({ ok: true, empty: true, ignoredNoWake: true, transcript: heard });
      }
      pushHearLog({ status: 'matched', heard, command, followUpActive });
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
      const turn = await handleCompanionTurn(command, history);
      res.json({ ...turn, followUpSeconds: turn.followUpSeconds || 0 });
    } catch (err) {
      pushHearLog({ status: 'exception', error: String(err?.message || err) });
      res.json({ ok: true, empty: true, busy: true, transcript: '' });
    }
  });

  app.post('/api/companion/chat', async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ ok: false, error: 'text is required' });
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const out = await handleCompanionTurn(text, history);
    if (!out.ok) return res.status(400).json(out);
    res.json(out);
  });

  // Mount Chibi AI Workspace backend (Phases 1-8) non-destructively
  try {
    const { registerWorkspaceRoutes } = require('./workspace/index.cjs');
    registerWorkspaceRoutes(app, { ...deps, getWindowsState: (force = false) => getWindowsAndMovieState(force) });
    console.log('[Workspace] Mounted /api/workspace/* routes');
  } catch (err) {
    console.error('[Workspace] Failed to mount workspace routes:', err?.message || err);
  }
}

module.exports = { registerCompanionRoutes };
