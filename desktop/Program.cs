using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace TypeWords.Desktop;

internal static class Program
{
    private const int LocalPort = 5576;
    internal static string Origin { get; } = $"http://localhost:{LocalPort}";

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        using var instance = new Mutex(false, @"Local\TypeWords.Desktop.5576", out var firstInstance);
        if (!firstInstance)
        {
            MessageBox.Show("TypeWords 已经打开，请切换到现有窗口。切换版本时请先关闭旧窗口。",
                "TypeWords", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        DirectoryInfo? assets = null;
        WebApplication? site = null;
        try
        {
            using var archive = Assembly.GetExecutingAssembly().GetManifestResourceStream("TypeWords.Web.zip")
                ?? throw new InvalidOperationException("找不到内置网页文件。请运行 Windows 打包脚本。");
            assets = Directory.CreateTempSubdirectory("TypeWords-");
            using (var zip = new ZipArchive(archive, ZipArchiveMode.Read))
            {
                zip.ExtractToDirectory(assets.FullName);
            }

            site = BuildLocalSite(assets.FullName);
            site.StartAsync().GetAwaiter().GetResult();

            using var window = new TypeWordsWindow();
            Application.Run(window);
        }
        catch (IOException error) when (error.InnerException is Microsoft.AspNetCore.Connections.AddressInUseException)
        {
            ShowError($"本地端口 {LocalPort} 已被占用。如果旧版 TypeWords 正在运行，请先关闭旧窗口再打开此版本。");
        }
        catch (Exception error)
        {
            ShowError(error.Message);
        }
        finally
        {
            site?.DisposeAsync().AsTask().GetAwaiter().GetResult();
            if (assets is not null)
            {
                try
                {
                    assets.Delete(recursive: true);
                }
                catch (Exception error) when (error is IOException or UnauthorizedAccessException)
                {
                    // Windows may still have a media file open as WebView2 exits.
                }
            }
        }
    }

    internal static void ShowError(string message) =>
        MessageBox.Show(message, "TypeWords", MessageBoxButtons.OK, MessageBoxIcon.Error);

    private static WebApplication BuildLocalSite(string assetsPath)
    {
        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions
        {
            Args = [],
            ContentRootPath = assetsPath,
            WebRootPath = assetsPath
        });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(server =>
        {
            server.AddServerHeader = false;
            server.ListenLocalhost(LocalPort);
        });
        var site = builder.Build();
        site.Use(async (context, next) =>
        {
            if (!string.Equals(context.Request.Host.Host, "localhost", StringComparison.OrdinalIgnoreCase))
            {
                context.Response.StatusCode = StatusCodes.Status400BadRequest;
                return;
            }
            await next(context);
        });
        site.UseDefaultFiles();
        // 不同版本共用本地地址，只对入口、书单和课文禁用持久缓存。
        site.UseStaticFiles(new StaticFileOptions
        {
            OnPrepareResponse = context =>
            {
                var path = context.Context.Request.Path;
                if (path.StartsWithSegments("/list") ||
                    (path.StartsWithSegments("/dicts") && path.Value!.Contains("/article/", StringComparison.OrdinalIgnoreCase)) ||
                    context.File.Name.EndsWith(".html", StringComparison.OrdinalIgnoreCase))
                    context.Context.Response.Headers.CacheControl = "no-store";
            }
        });
        site.MapFallbackToFile("200.html");
        return site;
    }
}

internal sealed class TypeWordsWindow : Form
{
    private static readonly Uri LocalOrigin = new(Program.Origin);
    private readonly WebView2 webView = new() { Dock = DockStyle.Fill };
    private readonly ArticleSpeech articleSpeech = new();

    internal TypeWordsWindow()
    {
        Text = "TypeWords";
        Size = new Size(1280, 860);
        MinimumSize = new Size(720, 500);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(webView);
        Shown += InitializeBrowser;
        FormClosed += (_, _) => articleSpeech.Stop();
    }

    private async void InitializeBrowser(object? sender, EventArgs args)
    {
        try
        {
            string profilePath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "TypeWords", "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profilePath);
            if (IsDisposed) return;
            await webView.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;

            var browser = webView.CoreWebView2;
            var savedBorder = FormBorderStyle;
            var savedState = WindowState;
            browser.ContainsFullScreenElementChanged += (_, _) =>
            {
                if (browser.ContainsFullScreenElement)
                {
                    savedBorder = FormBorderStyle;
                    savedState = WindowState;
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = FormBorderStyle.None;
                    WindowState = FormWindowState.Maximized;
                }
                else
                {
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = savedBorder;
                    WindowState = savedState;
                }
            };
            browser.Settings.IsWebMessageEnabled = true;
            BindPracticeShortcut(browser);
            browser.WebMessageReceived += (_, message) =>
            {
                if (IsLocalPage(message.Source)) articleSpeech.Receive(browser, message.WebMessageAsJson);
            };
            browser.NavigationStarting += (_, navigation) =>
            {
                if (IsLocalPage(navigation.Uri)) return;
                navigation.Cancel = true;
                if (navigation.IsUserInitiated) OpenExternal(navigation.Uri);
            };
            browser.NewWindowRequested += (_, popup) =>
            {
                popup.Handled = true;
                if (IsLocalPage(popup.Uri))
                {
                    browser.Navigate(popup.Uri);
                }
                else if (popup.IsUserInitiated)
                {
                    OpenExternal(popup.Uri);
                }
            };

            // 启动时直接进入单词学习主页，避免经过宣传落地页
            browser.Navigate(new Uri(LocalOrigin, "/words").AbsoluteUri);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Program.ShowError("请安装 Microsoft Edge WebView2 Runtime 后重新启动 TypeWords。");
            Close();
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            Program.ShowError(error.Message);
            Close();
        }
    }

    private void BindPracticeShortcut(CoreWebView2 browser)
    {
        bool inPractice = false;
        bool pressed = false;
        browser.SourceChanged += (_, _) =>
        {
            inPractice = IsLocalPage(browser.Source) &&
                new Uri(browser.Source).AbsolutePath.StartsWith("/practice-articles/", StringComparison.Ordinal);
            pressed = false;
        };
        webView.LostFocus += (_, _) => pressed = false;
        webView.KeyUp += (_, e) =>
        {
            if (e.KeyCode is Keys.OemSemicolon or Keys.ControlKey) pressed = false;
        };
        webView.KeyDown += (_, e) =>
        {
            if (!inPractice || e.KeyData != (Keys.Control | Keys.OemSemicolon)) return;
            // 宿主接管后不再派发同一次网页按键，长按只转发一次。
            e.Handled = true;
            if (pressed) return;
            pressed = true;
            // 等 WebView2 结束同步按键回调后再与页面通信。
            BeginInvoke(() =>
            {
                if (inPractice && !IsDisposed && !webView.IsDisposed)
                    browser.PostWebMessageAsString("typewords:ctrl-semicolon");
            });
        };
    }

    private static bool IsLocalPage(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
        uri.Scheme == LocalOrigin.Scheme && uri.Host == LocalOrigin.Host && uri.Port == LocalOrigin.Port;

    private static void OpenExternal(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)) return;
        try
        {
            using var process = Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }
        catch (System.ComponentModel.Win32Exception error)
        {
            Program.ShowError(error.Message);
        }
    }
}
