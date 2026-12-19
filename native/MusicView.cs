using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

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
    static string home, script, panels;
    static Rectangle bounds;
    static bool visible, reading, failed, armed, muted;

    [STAThread]
    static void Main(string[] args) {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        parent = new IntPtr(long.Parse(args[0]));
        home = args[1] == "spotify" ? "https://open.spotify.com/" : "https://music.apple.com/";
        script = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "controls.js"));
        panels = File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "panels.js"));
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
            main.CoreWebView2.NavigationCompleted += (s,e) => {
                if (e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled) return;
                failed=!e.IsSuccess;
                Console.WriteLine(failed ? "failed" : "loaded");
            };
            main.CoreWebView2.Navigate(home);
            Console.WriteLine("ready");
            var timer = new Timer {Interval=650};
            timer.Tick += async (s,e) => {
                if (!IsWindow(parent)) { Application.ExitThread(); return; }
                RaisePlayer();
                if (reading || failed) return;
                reading = true;
                try { await Execute("read",0); } catch (Exception) { }
                finally { reading=false; }
            };
            timer.Start();
            using (var reader = new StreamReader(Console.OpenStandardInput())) {
                string line;
                while ((line = await reader.ReadLineAsync()) != null && line != "close") {
                    try { await Command(line.Split(' ')); }
                    catch (Exception) { Console.WriteLine("unavailable"); }
                }
            }
            timer.Stop();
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
            case "mute":muted=!muted;main.CoreWebView2.IsMuted=!armed || muted;break;
            case "name":case "search":
                await Execute(command,0,args[1]);
                return;
            case "recommend":
            case "like":case "unlike":case "currentMore":case "pause":
            case "sync":case "more":case "manage":case "create":case "choose":case "dismiss":
            case "lyrics":case "translate":case "line":case "login":case "pick":
            case "previous":case "toggle":case "next":case "seek":case "volume":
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
        string state=await view.ExecuteScriptAsync("("+script+")('"+command+"',"+amount+","+(muted?"true":"false")+",'"+query+"',("+panels+"),"+(armed?"true":"false")+")");
        if(state.StartsWith("{")) Console.WriteLine(state);
    }
}
