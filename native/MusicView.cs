using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// The sound of one program and the processes it has started, as Windows hands it to
// whoever asks for that program (10 2004 and later). It goes to the player's window in
// pieces of 15 ms and is forgotten there; nothing is written down.
class ProcessEar {
    [ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAgile {}
    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IOperation { void GetResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object client); }
    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDone { void Completed(IOperation operation); }
    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IClient {
        void Initialize(int share, uint flags, long buffer, long period, ref Format format, IntPtr session);
        void Skip1(); void Skip2(); void Skip3(); void Skip4(); void Skip5(); void Skip6();
        void Start(); void Stop(); void Skip7(); void Skip8();
        void GetService(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }
    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICapture {
        void GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong position, out ulong time);
        void ReleaseBuffer(uint frames);
        void GetNextPacketSize(out uint frames);
    }
    [StructLayout(LayoutKind.Sequential, Pack=2)]
    struct Format { public ushort Tag, Channels; public uint Rate, Bytes; public ushort Align, Bits, Extra; }
    class Done : IDone, IAgile {
        public readonly ManualResetEvent Event = new ManualResetEvent(false);
        public void Completed(IOperation operation) { Event.Set(); }
    }
    [DllImport("Mmdevapi.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void ActivateAudioInterfaceAsync(string path, ref Guid id, IntPtr options, IDone done, out IOperation operation);

    const int Rate=24000, Piece=360;
    volatile int turn;
    int process;
    // Follows `wanted`, or nobody when that is 0. `deaf` is told if Windows cannot do it.
    public void Run(int wanted, Action deaf) {
        if (wanted==process) return;
        process=wanted;
        var mine=++turn;
        if (wanted==0) return;
        var thread=new Thread(()=>{
            try { Hear(wanted,mine); }
            catch (Exception) { if (turn==mine) deaf(); }
        });
        thread.IsBackground=true;
        thread.Start();
    }
    static IClient Open(int process) {
        IntPtr options=Marshal.AllocHGlobal(12), variant=Marshal.AllocHGlobal(24);
        try {
            Marshal.WriteInt32(options,0,1);        // process loopback
            Marshal.WriteInt32(options,4,process);
            Marshal.WriteInt32(options,8,0);        // with the processes it started
            for (var i=0;i<24;i++) Marshal.WriteByte(variant,i,0);
            Marshal.WriteInt16(variant,0,65);       // VT_BLOB
            Marshal.WriteInt32(variant,8,12);
            Marshal.WriteIntPtr(variant,16,options);
            var id=typeof(IClient).GUID;
            var done=new Done();
            IOperation operation; int result; object client;
            ActivateAudioInterfaceAsync("VAD\\Process_Loopback",ref id,variant,done,out operation);
            if (!done.Event.WaitOne(4000)) throw new TimeoutException();
            operation.GetResult(out result,out client);
            Marshal.ThrowExceptionForHR(result);
            return (IClient)client;
        } finally { Marshal.FreeHGlobal(variant); Marshal.FreeHGlobal(options); }
    }
    void Hear(int process, int mine) {
        var client=Open(process);
        var format=new Format {Tag=3,Channels=1,Rate=Rate,Bits=32,Align=4,Bytes=Rate*4};
        client.Initialize(0,0x20000,2000000,0,ref format,IntPtr.Zero);
        var id=typeof(ICapture).GUID;
        object service;
        client.GetService(ref id,out service);
        var capture=(ICapture)service;
        client.Start();
        var piece=new float[Piece];
        var bytes=new byte[Piece*4];
        var filled=0;
        var sound=false;
        long at=0;
        try {
            while (turn==mine) {
                uint frames, flags; IntPtr data; ulong position, time;
                capture.GetNextPacketSize(out frames);
                if (frames==0) { Thread.Sleep(4); continue; }
                capture.GetBuffer(out data,out frames,out flags,out position,out time);
                var packet=new float[frames];
                if ((flags&2)==0) Marshal.Copy(data,packet,0,packet.Length);
                capture.ReleaseBuffer(frames);
                foreach (var sample in packet) {
                    piece[filled++]=sample;
                    if (sample!=0) sound=true;
                    if (filled<Piece) continue;
                    // silence is not worth a line; the counter tells that it was there
                    if (sound) {
                        Buffer.BlockCopy(piece,0,bytes,0,bytes.Length);
                        Console.WriteLine("sound "+at+" "+Convert.ToBase64String(bytes));
                    }
                    at+=Piece; filled=0; sound=false;
                }
            }
        } finally { client.Stop(); }
    }
}

// Where Windows is too old for that: how loud the web player is, from the meter that Windows keeps for each program's
// sound. Only the sessions of the given processes are looked at, and nothing is
// recorded: a reading is one number.
class LoudnessMeter {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices {}
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevices { void Skip1(); void GetDefault(int flow, int role, out IDevice device); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { void Activate(ref Guid id, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object result); }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IManager { void Skip1(); void Skip2(); void GetSessions(out ISessions sessions); }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessions { void GetCount(out int count); void GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session); }
    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISession {
        void Skip1(); void Skip2(); void Skip3(); void Skip4(); void Skip5(); void Skip6(); void Skip7(); void Skip8(); void Skip9();
        void Skip10(); void Skip11(); [PreserveSig] int GetProcessId(out uint id);
    }
    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMeter { void GetPeak(out float peak); }

    public volatile HashSet<int> Processes = new HashSet<int>();
    bool on;
    volatile int turn;
    public void Run(bool wanted) {
        if (wanted==on) return;
        on=wanted;
        var mine=++turn;
        if (!on) return;
        var thread=new Thread(()=>Read(mine));
        thread.IsBackground=true;
        thread.Start();
    }
    List<IMeter> Find() {
        var found=new List<IMeter>();
        IDevice device; object manager; ISessions sessions; int count;
        ((IDevices)new Devices()).GetDefault(0,1,out device);
        var id=typeof(IManager).GUID;
        device.Activate(ref id,23,IntPtr.Zero,out manager);
        ((IManager)manager).GetSessions(out sessions);
        sessions.GetCount(out count);
        for (var i=0;i<count;i++) {
            object session; uint process;
            sessions.GetSession(i,out session);
            if (((ISession)session).GetProcessId(out process)>=0 && Processes.Contains((int)process)) found.Add((IMeter)session);
        }
        return found;
    }
    void Read(int mine) {
        List<IMeter> meters=null;
        for (var n=0;turn==mine;n++) {
            float peak=0;
            try {
                if (meters==null || n%64==0) meters=Find();
                foreach (var meter in meters) { float one; meter.GetPeak(out one); peak=Math.Max(peak,one); }
            } catch (Exception) { meters=null; Thread.Sleep(500); }
            Console.WriteLine("level "+peak.ToString("0.0000",CultureInfo.InvariantCulture));
            Thread.Sleep(15);
        }
    }
}

// A windowed WebView2 child of Electron's HWND. Only stdin accepts host commands.
class MusicView {
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string name, string title);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
    static IntPtr parent;
    static CoreWebView2Environment environment;
    static CoreWebView2Controller main, login;
    static string home, script, panels, places, repairs="";
    static Rectangle bounds;
    static bool visible, reading, failed, armed, muted, listening, fading, singing;
    static DateTime asked;
    static int silences;
    static volatile bool deaf;
    static readonly ProcessEar ear = new ProcessEar();
    static readonly LoudnessMeter meter = new LoudnessMeter();

    [STAThread]
    static void Main(string[] args) {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        parent = new IntPtr(long.Parse(args[0]));
        home = args[1] == "spotify" ? "https://open.spotify.com/" : "https://music.apple.com/";
        script = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "controls.js"));
        panels = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "panels.js"));
        places = Convert.ToBase64String(File.ReadAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "places.json")));
        using (var dispatch = new Control()) {
            dispatch.CreateControl();
            dispatch.BeginInvoke(new Action(() => Start(args[2])));
            Application.Run();
        }
    }

    static async void Start(string profile) {
        try {
            environment = await CoreWebView2Environment.CreateAsync(null, profile);
            main = await Create();
            main.CoreWebView2.IsMuted=true;
            Layout();
            main.CoreWebView2.NewWindowRequested += OpenLogin;
            main.CoreWebView2.ProcessFailed += (s,e) => {
                if (e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited) { Application.ExitThread(); return; }
                var gone=e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited;
                // a page that does not answer often comes back by itself
                if (!gone && (e.ProcessFailedKind!=CoreWebView2ProcessFailedKind.RenderProcessUnresponsive || ++silences<2)) return;
                silences=0;
                reading=false;
                try { main.CoreWebView2.Reload(); } catch (Exception) { Application.ExitThread(); }
            };
            main.CoreWebView2.NavigationCompleted += (s,e) => {
                if (e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled) return;
                failed=!e.IsSuccess;
                Console.WriteLine(failed ? "failed" : "loaded");
            };
            main.CoreWebView2.Navigate(home);
            Console.WriteLine("ready");
            var timer = new System.Windows.Forms.Timer {Interval=650};
            timer.Tick += async (s,e) => {
                if (!IsWindow(parent)) { Application.ExitThread(); return; }
                RaisePlayer();
                if (listening) Listen();
                // an answer that never comes must not be the last one asked for
                if (failed || reading && (DateTime.UtcNow-asked).TotalSeconds<10) return;
                reading = true;
                var turn = asked = DateTime.UtcNow;
                try { await Execute("read",0); silences=0; } catch (Exception) { }
                finally { if (turn==asked) reading=false; }
            };
            timer.Start();
            // the line that is sung must not wait for that: while there are words,
            // one short question tells whether it is another one
            var follow = new System.Windows.Forms.Timer {Interval=100};
            var asking=false;
            var last="";
            follow.Tick += async (s,e) => {
                if (!singing || asking || failed || login!=null) return;
                asking=true;
                try {
                    var line=await main.CoreWebView2.ExecuteScriptAsync("window.__signalMusic&&window.__signalMusic.sung?window.__signalMusic.sung():-1");
                    if (line!=last) { last=line; await Execute("sung",0); }
                } catch (Exception) { }
                finally { asking=false; }
            };
            follow.Start();
            using (var reader = new StreamReader(Console.OpenStandardInput())) {
                string line;
                while ((line = await reader.ReadLineAsync()) != null && line != "close") {
                    try { await Command(line.Split(' ')); }
                    catch (Exception) { Console.WriteLine("unavailable"); }
                }
            }
            timer.Stop();
            follow.Stop();
            listening=false;
            Listen();
            if (login != null) login.Close();
            main.Close();
        } catch (Exception e) {
            Console.Error.WriteLine(e.GetType().Name+" "+e.HResult);
        } finally { Application.ExitThread(); }
    }

    static async Task<CoreWebView2Controller> Create() {
        var controller = await environment.CreateCoreWebView2ControllerAsync(parent);
        controller.IsVisible=false;
        var view=controller.CoreWebView2;
        view.Settings.AreHostObjectsAllowed=false;
        view.Settings.IsWebMessageEnabled=false;
        view.Settings.AreDevToolsEnabled=false;
        view.Settings.AreDefaultContextMenusEnabled=false;
        view.DownloadStarting += (s,e)=>e.Cancel=true;
        view.NavigationStarting += (s,e)=>{
            Uri target;
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out target) || (target.Scheme!="https" && e.Uri!="about:blank"))
                e.Cancel=true;
        };
        return controller;
    }

    static void Layout() {
        // Keep playback active outside the client area. Apple suspends hidden pages.
        main.Bounds = visible && login==null ? bounds : new Rectangle(-1800,0,1680,1050);
        main.IsVisible = true;
        main.NotifyParentWindowPositionChanged();
        if (login!=null) {
            if (visible) login.Bounds=bounds;
            login.IsVisible=visible;
            login.NotifyParentWindowPositionChanged();
        }
        RaisePlayer();
    }

    // Electron's D3D surface can move above the WebView after a resize.
    static void RaisePlayer() {
        if (!visible) return;
        var child=IntPtr.Zero;
        while ((child=FindWindowEx(parent,child,"Chrome_WidgetWin_0",null))!=IntPtr.Zero) {
            if (!IsWindowVisible(child)) continue;
            if (GetWindow(parent,5)!=child) SetWindowPos(child,IntPtr.Zero,0,0,0,0,0x13);
            break;
        }
    }
    // The browser plays sound in a process that it starts itself. Called again and
    // again, as a browser that has failed comes back as another process.
    static void Listen() {
        try {
            var hear=listening && !deaf;
            ear.Run(hear ? (int)main.CoreWebView2.BrowserProcessId : 0,()=>deaf=true);
            meter.Run(listening && deaf);
            if (!listening || !deaf) return;
            // an old runtime cannot name its processes; then nothing is heard, and the
            // ring keeps its own time
            var ids=new HashSet<int>();
            foreach (var process in environment.GetProcessInfos()) ids.Add(process.ProcessId);
            meter.Processes=ids;
        } catch (Exception) { }
    }
    static void CloseLogin() {
        if (login==null) return;
        var child=login;
        login=null;
        child.Close();
        Layout();
    }
    static async void OpenLogin(object sender, CoreWebView2NewWindowRequestedEventArgs e) {
        e.Handled=true;
        if (login!=null || !e.IsUserInitiated) return;
        var wait=e.GetDeferral();
        try {
            login=await Create();
            login.CoreWebView2.NewWindowRequested+=(s,a)=>a.Handled=true;
            login.CoreWebView2.WindowCloseRequested+=(s,a)=>CloseLogin();
            e.NewWindow=login.CoreWebView2;
            Layout();
        } catch(Exception) { CloseLogin(); }
        finally { wait.Complete(); }
    }

    static async Task Command(string[] args) {
        var command=args[0];
        var view=(login??main).CoreWebView2;
        if (!armed && (command=="pick" || command=="toggle" || command=="previous" || command=="next")) {
            armed=true;
            main.CoreWebView2.IsMuted=muted;
        }
        switch(command) {
            case "bounds":
                bounds=new Rectangle(int.Parse(args[1]),int.Parse(args[2]),int.Parse(args[3]),int.Parse(args[4]));
                visible=bounds.Width>0 && bounds.Height>0;
                Layout();
                return;
            case "back":
                if(login!=null) CloseLogin();
                else if(view.CanGoBack)view.GoBack();
                return;
            case "home":
                CloseLogin();
                main.CoreWebView2.Navigate(home);
                return;
            case "reload":view.Reload();return;
            case "listen":
                listening=args[1]=="1";
                Listen();
                return;
            case "fade":fading=args[1]=="1";break;
            // where things have moved to on the page (desktop/places.cjs): text that the
            // script reads, and never a part of the script
            case "places":
                if (System.Text.RegularExpressions.Regex.IsMatch(args[1],"^[A-Za-z0-9+/=]{0,60000}$")) repairs=args[1];
                break;
            case "mute":muted=!muted;main.CoreWebView2.IsMuted=!armed || muted;break;
            case "name":case "search":
                await Execute(command,0,args[1]);
                return;
            case "recommend":
            case "like":case "unlike":case "currentMore":case "pause":
            case "sync":case "more":case "manage":case "create":case "choose":case "dismiss":
            case "lyrics":case "translate":case "line":case "login":case "pick":
            case "previous":case "toggle":case "next":case "seek":case "volume":case "repeat":case "shuffle":
                await Execute(command,int.Parse(args[1]));
                return;
        }
        await Execute("read",0);
    }
    static async Task Execute(string command,int amount,string query="") {
        var view=main.CoreWebView2;
        var current=new Uri((login??main).CoreWebView2.Source);
        if (login!=null || current.Host!=new Uri(home).Host) {
            Console.WriteLine("auth "+current.Host);
            return;
        }
        string state=await view.ExecuteScriptAsync("("+script+")('"+command+"',"+amount+","+(muted?"true":"false")+",'"+query+"',("+panels+"),"+(armed?"true":"false")+","+(fading?"true":"false")+",'"+places+"','"+repairs+"')");
        if(!state.StartsWith("{")) return;
        singing=state.Contains("\"lines\":[{");
        Console.WriteLine(state);
    }
}
