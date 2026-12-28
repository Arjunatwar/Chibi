$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Drawing,System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ChibiInput {
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,int flags);
 [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(System.Drawing.Point p);
 [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h,int flags);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] public static extern void mouse_event(int flags,int x,int y,int data,int extra);
}
"@ -ReferencedAssemblies System.Drawing
[void][ChibiInput]::SetProcessDPIAware()
$UI=[System.Windows.Automation.AutomationElement]
$passwordField=[System.Windows.Automation.PropertyCondition]::new($UI::IsPasswordProperty,$true)
$private='(?i)password|sign[ -]?in|log[ -]?in|security code|banking|payment|checkout|credit card|verification code|private browsing|incognito|inprivate|api key|private key|one.time pass|wallet|authenticator'
$deny='(?i)^(?:cmd|pwsh|powershell.*|windowsterminal|conhost|mintty|wsl|regedit|taskmgr|mmc|code|codex|cursor|devenv|rundll32|explorer|control|systemsettings|mstsc|anydesk|teamviewer.*|wscript|cscript|mshta)$'
function Get-ActiveContext {
 $h=[ChibiInput]::GetForegroundWindow()
 if ($h -eq [IntPtr]::Zero -or [ChibiInput]::IsIconic($h) -or ![ChibiInput]::IsWindowVisible($h)){throw 'no_window'}
 $procId=0
 [void][ChibiInput]::GetWindowThreadProcessId($h,[ref]$procId)
 $app=(Get-Process -Id $procId).ProcessName
 if($app -match '^(?:kira-companion|chibi|credentialui.*|consent|lockapp|logonui|1password.*|keepass.*|bitwarden.*|dashlane.*|lastpass.*|authenticator.*|screenclippinghost|shellexperiencehost|startmenuexperiencehost)$'){throw 'private'}
 $root=$UI::FromHandle($h)
 $focused=$UI::FocusedElement
 if(!$focused -or !$root -or $root.Current.Name -match $private -or $focused.Current.IsPassword -or $focused.Current.Name -match $private){throw 'private'}
 $r=New-Object ChibiInput+Rect
 if(![ChibiInput]::GetWindowRect($h,[ref]$r)){throw 'no_window'}
 $w=$r.right-$r.left
 $height=$r.bottom-$r.top
 if($w -lt 80 -or $height -lt 50 -or $w*$height -gt 26000000){throw 'no_window'}
 $id=($h.ToInt64(),$procId,$r.left,$r.top,$w,$height) -join ':'
 return @{handle=$h;app=$app;hwnd=[string]($h.ToInt64());id=$id;root=$root;r=$r;w=$w;height=$height;focused=$focused;focus=($focused.Current.ControlType.ProgrammaticName -split '\.')[-1];focusId=($focused.GetRuntimeId() -join '.')}
}
function Read-Controls($ctx){
 $nodes=$ctx.root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
 $count=0
 foreach($node in $nodes){
  try{
   $e=$node.Current
   $type=($e.ControlType.ProgrammaticName -split '\.')[-1]
   if($e.IsPassword -and !$e.IsOffscreen){throw 'private'}
   if($count -ge 85 -or $type -notmatch '^(Button|Edit|TabItem|ListItem|TreeItem|Hyperlink|ComboBox|MenuItem|RadioButton)$' -or !$e.IsEnabled -or $e.IsOffscreen -or !$e.Name -or $e.Name.Length -gt 96){continue}
   $b=$e.BoundingRectangle
   $x=[int]($b.X+$b.Width/2)
   $y=[int]($b.Y+$b.Height/2)
   if($x -lt $ctx.r.left -or $x -ge $ctx.r.right -or $y -lt $ctx.r.top -or $y -ge $ctx.r.bottom){continue}
   @{x=$x;y=$y;name=$e.Name;type=$type}
   $count++
  }catch{if($_.Exception.Message -eq 'private'){throw}}
 }
}
function Read-Frame($ctx,$q){
 $controls=@()
 # Fail closed if an app exposes a password editor outside the focused field.
 $protected=$ctx.root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$passwordField)
 if($protected -and !$protected.Current.IsOffscreen){throw 'private'}
 if($q.inspect){
  if($ctx.app -match $deny){throw 'protected_app'}
  $controls=@(Read-Controls $ctx)
 }
 $bmp=[Drawing.Bitmap]::new($ctx.w,$ctx.height)
 try{
  $g=[Drawing.Graphics]::FromImage($bmp)
  try{
   $dc=$g.GetHdc()
   try{if(![ChibiInput]::PrintWindow($ctx.handle,$dc,2)){throw 'capture'}}finally{$g.ReleaseHdc($dc)}
  }finally{$g.Dispose()}
  $size=if($q.inspect){1280}else{920}
  $scale=[Math]::Min(1.0,$size/[Math]::Max($ctx.w,$ctx.height))
  $small=[Drawing.Bitmap]::new($bmp,[int]($ctx.w*$scale),[int]($ctx.height*$scale))
  $stream=[IO.MemoryStream]::new()
  try{
   $small.Save($stream,[Drawing.Imaging.ImageFormat]::Jpeg)
   $image=[Convert]::ToBase64String($stream.ToArray())
  }finally{$stream.Dispose();$small.Dispose()}
 }finally{$bmp.Dispose()}
 $now=Get-ActiveContext
 if($now.id -ne $ctx.id -or $now.focusId -ne $ctx.focusId){throw 'focus_changed'}
 return @{ok=$true;image=$image;id=$ctx.id;hwnd=$ctx.hwnd;focus=$ctx.focus;focusId=$ctx.focusId;controls=$controls}
}
function Assert-Ready($ctx){
 if([ChibiInput]::GetForegroundWindow() -ne $ctx.handle){throw 'focus_changed'}
 foreach($vk in 1,2,16,17,18,27,91,92){if([ChibiInput]::GetAsyncKeyState($vk) -lt 0){throw 'busy'}}
}
function Invoke-GuardedInput($ctx,$q){
 if($ctx.id -cne $q.id -or !$ctx.focusId -or $ctx.focusId -cne $q.focusId){throw 'focus_changed'}
 if($ctx.app -match $deny){throw 'protected_app'}
 Assert-Ready $ctx
 if($q.action -in 'click','move','scroll'){
  if($q.action -eq 'click'){
   $x=[int]$q.x;$y=[int]$q.y
   $el=$UI::FromPoint([Windows.Point]::new($x,$y))
   for($i=0;$i -lt 3 -and $el -and $el.Current.ControlType.ProgrammaticName -eq 'ControlType.Text';$i++){
    $el=[System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($el)
   }
   if(!$el -or !$el.Current.IsEnabled -or $el.Current.IsPassword -or $el.Current.Name -cne $q.name -or $el.Current.Name -match $private -or $el.Current.ControlType.ProgrammaticName -ne ('ControlType.'+$q.kind)){throw 'stale_control'}
  }else{
   $x=$ctx.r.left+[int](($ctx.w-1)*$q.x/1000)
   $y=$ctx.r.top+[int](($ctx.height-1)*$q.y/1000)
  }
  $point=[Drawing.Point]::new($x,$y)
  if([ChibiInput]::GetAncestor([ChibiInput]::WindowFromPoint($point),2) -ne $ctx.handle){throw 'covered'}
  Assert-Ready $ctx
  if(![ChibiInput]::SetCursorPos($x,$y)){throw 'covered'}
  Assert-Ready $ctx
  if([Windows.Forms.Cursor]::Position -ne $point -or [ChibiInput]::GetAncestor([ChibiInput]::WindowFromPoint($point),2) -ne $ctx.handle){throw 'covered'}
  if($q.action -eq 'click'){[ChibiInput]::mouse_event(6,0,0,0,0)}
  if($q.action -eq 'scroll'){[ChibiInput]::mouse_event(2048,0,0,[int]$q.delta,0)}
 }elseif($q.action -eq 'key'){
  $keys=@{tab='{TAB}';backtab='+{TAB}';left='{LEFT}';right='{RIGHT}';up='{UP}';down='{DOWN}';home='{HOME}';end='{END}';find='^f';escape='{ESC}'}
  if(!$keys[$q.key]){throw 'key'}
  [Windows.Forms.SendKeys]::SendWait($keys[$q.key])
 }elseif($q.action -eq 'type'){
  $field=$ctx.focused.Current
  if(($ctx.focus -ne 'Edit' -and !($ctx.focus -eq 'Document' -and $ctx.app -in 'notepad','winword')) -or $field.Name -match 'address|location bar|url|command|terminal|console|code|pin|card|account|secret' -or !$q.text -or $q.text.Length -gt 450 -or $q.text -match '[\x00-\x1f]'){throw 'field'}
  $selection=$null
  if($ctx.focused.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern,[ref]$selection)){
   foreach($range in $selection.GetSelection()){if($range.GetText(1).Length -gt 0){throw 'field'}}
  }
  $escaped=[regex]::Replace($q.text,'[+^%~(){}\[\]]',{'{'+$args[0].Value+'}'})
  if(($UI::FocusedElement.GetRuntimeId() -join '.') -ne $ctx.focusId){throw 'focus_changed'}
  Assert-Ready $ctx
  [Windows.Forms.SendKeys]::SendWait($escaped)
 }else{throw 'action'}
 return @{ok=$true}
}
while($null -ne ($line=[Console]::ReadLine())){
 try{
  $q=$line|ConvertFrom-Json
  if($q.action -in 'chromeSearch','chromeCheck' -and !('ChibiChromeSearch' -as [type])){
   $refs=@('System.dll','System.Core.dll',[Windows.Point].Assembly.Location,$UI.Assembly.Location,[System.Windows.Automation.ControlType].Assembly.Location)
   Add-Type -Path (Join-Path $PSScriptRoot 'ChromeSearch.cs') -ReferencedAssemblies $refs
  }
  if($q.action -in 'ping','chromeCheck'){$result=@{ok=$true}}else{
   $ctx=Get-ActiveContext
   if($q.hwnd -and $ctx.hwnd -ne $q.hwnd){throw 'other_window'}
   if($q.action -eq 'chromeSearch'){
    if($ctx.app -ne 'chrome'){throw 'other_window'}
    if($q.id -and $q.id -cne $ctx.id){throw 'focus_changed'}
    $outcome=[ChibiChromeSearch]::Step($ctx.handle,$q.step,$q.token,$q.query,$q.field)
    if($outcome -like 'field:*'){$result=@{ok=$true;id=$ctx.id;hwnd=$ctx.hwnd;field=$outcome.Substring(6)}}
    elseif($outcome -eq 'ok'){$result=@{ok=$true}}
    else{$result=@{ok=$false;reason=$outcome}}
   }elseif($q.action -eq 'frame'){$result=Read-Frame $ctx $q}else{$result=Invoke-GuardedInput $ctx $q}
  }
 }catch{
  $reason=$_.Exception.Message
  if($reason -notmatch '^(private|no_window|capture|other_window|protected_app|busy|stale_control|covered|focus_changed|field|action|key)$'){$reason='unavailable'}
  $result=@{ok=$false;reason=$reason}
 }
 [Console]::WriteLine(($result|ConvertTo-Json -Compress -Depth 4))
 $result=$null;$ctx=$null;$q=$null
}
