param([int]$Index,[int]$MaxDim)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class ChibiScreen { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][ChibiScreen]::SetProcessDPIAware()
$monitors=[System.Windows.Forms.Screen]::AllScreens
if($Index -lt 0 -or $Index -ge $monitors.Length){throw 'Monitor unavailable'}
$bounds=$monitors[$Index].Bounds
$src=[Drawing.Bitmap]::new($bounds.Width,$bounds.Height)
try {
  $g=[Drawing.Graphics]::FromImage($src)
  try { $g.CopyFromScreen($bounds.Location,[Drawing.Point]::Empty,$bounds.Size) } finally { $g.Dispose() }
  $ratio=[Math]::Min(1.0,$MaxDim/[Math]::Max($src.Width,$src.Height))
  $dst=[Drawing.Bitmap]::new($src,[int]($src.Width*$ratio),[int]($src.Height*$ratio))
  $data=[IO.MemoryStream]::new()
  try {
    $dst.Save($data,[Drawing.Imaging.ImageFormat]::Jpeg)
    [Console]::Write([Convert]::ToBase64String($data.ToArray()))
  } finally { $dst.Dispose(); $data.Dispose() }
} finally { $src.Dispose() }
