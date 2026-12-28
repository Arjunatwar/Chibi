// Loaded only inside Chibi's Windows worker. Only the Google tab opened for
// this request can be clicked, typed into and submitted.
using System;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using System.Windows;
public static class ChibiChromeSearch {
    [StructLayout(LayoutKind.Sequential)] struct XY { public int X,Y; }
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int X,Y; public uint data,flags,time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct Key { public ushort vk,scan; public uint flags,time; public UIntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct Payload {
        [FieldOffset(0)] public Key key;
        [FieldOffset(0)] public Mouse mouse;
    }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint type; public Payload payload; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(XY point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,int flags);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out XY point);
    [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] inputs,int size);

    static bool Same(AutomationElement node,AutomationElement parent) {
        for(int i=0;node!=null&&i<5;i++) {
            if(Automation.Compare(node,parent))return true;
            node=TreeWalker.RawViewWalker.GetParent(node);
        }
        return false;
    }
    static bool Ready(IntPtr window) {
        foreach(int key in new int[]{1,2,16,17,18,27,91,92})if(GetAsyncKeyState(key)<0)return false;
        return window==GetForegroundWindow();
    }
    static string Value(AutomationElement e) {
        return e.GetCurrentPropertyValue(ValuePattern.ValueProperty,true) as string;
    }
    static bool Send(Input[] input) {
        return SendInput((uint)input.Length,input,Marshal.SizeOf(typeof(Input)))==input.Length;
    }
    static Input Keyboard(ushort vk,ushort scan,uint flags) {
        return new Input{type=1,payload=new Payload{key=new Key{vk=vk,scan=scan,flags=flags}}};
    }
    static Uri Google(AutomationElement doc) {
        Uri u;
        if(!Uri.TryCreate(Value(doc),UriKind.Absolute,out u)||u.Scheme!="https"||
            u.Host!="www.google.com"||!u.IsDefaultPort||u.UserInfo!="")return null;
        return u;
    }
    static bool OnForm(AutomationElement doc,string token) {
        Uri u=Google(doc);
        return u!=null&&(u.AbsolutePath=="/"||u.AbsolutePath=="/webhp")&&
            (u.Fragment=="#chibi-"+token||u.Fragment=="#chibi-"+token+"=");
    }
    static bool HasResults(AutomationElement doc,string query) {
        Uri u=Google(doc);
        if(u==null||u.AbsolutePath!="/search")return false;
        var q=Regex.Match(u.Query,@"[?&]q=([^&]*)");
        if(!q.Success||!String.Equals(Uri.UnescapeDataString(q.Groups[1].Value.Replace("+"," ")),query,StringComparison.OrdinalIgnoreCase))return false;
        return doc.Current.Name.StartsWith(query+" - Google Search",StringComparison.OrdinalIgnoreCase);
    }
    static AutomationElement GetField(AutomationElement doc) {
        var match=new AndCondition(
            new PropertyCondition(AutomationElement.NameProperty,"Search"),
            new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox),
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Edit)));
        return doc.FindFirst(TreeScope.Descendants,match);
    }
    public static string Step(IntPtr window,string step,string token,string query,string expectedField) {
        try {
            if(!Regex.IsMatch(token,@"\A[a-f0-9]{24}\z")||String.IsNullOrWhiteSpace(query)||
                query.Length>240||Regex.IsMatch(query,@"[\p{Cc}\p{Cf}]"))return "query";
            if(window!=GetForegroundWindow())return "focus_changed";
            var root=AutomationElement.FromHandle(window);
            var doc=root.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document));
            if(doc==null||doc.Current.IsOffscreen)return "loading";
            if(step=="results")return HasResults(doc,query)&&window==GetForegroundWindow()?"ok":"results_pending";
            if(!OnForm(doc,token))return "page";
            var field=GetField(doc);
            if(field==null||!field.Current.IsEnabled||field.Current.IsOffscreen||field.Current.IsPassword)return "search_field";
            string id=String.Join(".",field.GetRuntimeId());
            if(step=="locate")return String.IsNullOrEmpty(Value(field))?"field:"+id:"occupied";
            if(id!=expectedField)return "field_changed";
            if(step=="click") {
                var b=field.Current.BoundingRectangle;
                if(b.IsEmpty||b.Width<30||b.Height<8||!String.IsNullOrEmpty(Value(field)))return "occupied";
                int x=0,y=(int)(b.Y+b.Height/2);
                bool hit=false,top=false;
                XY pt=new XY();
                foreach(double ratio in new double[]{.5,.3,.7,.2,.6}) {
                    x=(int)(b.X+b.Width*ratio); pt=new XY{X=x,Y=y};
                    if(GetAncestor(WindowFromPoint(pt),2)!=window)continue;
                    top=true;
                    if(Same(AutomationElement.FromPoint(new Point(x,y)),field)){hit=true;break;}
                }
                if(!hit)return top?"hit_test":"window_covered";
                if(!Ready(window)||!SetCursorPos(x,y))return "busy";
                if(!OnForm(doc,token))return "tab_changed";
                if(!Same(AutomationElement.FromPoint(new Point(x,y)),field))return "hit_moved";
                if(!GetCursorPos(out pt)||pt.X!=x||pt.Y!=y||GetAncestor(WindowFromPoint(pt),2)!=window||!Ready(window))return "busy";
                var click=new Input[2];
                click[0].payload.mouse.flags=2;
                click[1].payload.mouse.flags=4;
                return Send(click)?"ok":"input_failed";
            }
            if(!Same(AutomationElement.FocusedElement,field))return "field_focus";
            if(step=="type") {
                if(!String.IsNullOrEmpty(Value(field)))return "occupied";
                var typed=new Input[query.Length*2];
                for(int i=0;i<query.Length;i++){
                    typed[2*i]=Keyboard(0,query[i],4);
                    typed[2*i+1]=Keyboard(0,query[i],6);
                }
                if(!OnForm(doc,token)||!Same(AutomationElement.FocusedElement,field)||!Ready(window))return "focus_changed";
                return Send(typed)?"ok":"input_failed";
            }
            if(step=="submit"){
                if(Value(field)!=query)return "text_changed";
                if(!OnForm(doc,token)||!Same(AutomationElement.FocusedElement,field)||!Ready(window))return "focus_changed";
                return Send(new[]{Keyboard(13,0,0),Keyboard(13,0,2)})?"ok":"input_failed";
            }
            return "action";
        }catch(ElementNotAvailableException){return "unavailable";}
        catch(Exception){return "automation";}
    }
}
