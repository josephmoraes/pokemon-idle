using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using System.Drawing;

[assembly: AssemblyTitle("Iniciar Pokémon Idle")]
[assembly: AssemblyDescription("Inicializador do repositório Pokémon Idle")]

internal static class Launcher
{
    private static int Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Splash splash = new Splash();
        splash.Show();
        splash.Refresh();
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string lockfile = Path.Combine(root, "package-lock.json");
            if (!File.Exists(Path.Combine(root, "package.json")) || !File.Exists(lockfile))
                throw new InvalidOperationException("Deixe este executável na pasta principal do repositório.");

            if (Run(root, "node.exe", "-e \"process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)\"") != 0)
                return Fail(splash, "Instale o Node.js 24 ou 26 com npm e abra novamente.");

            string modules = Path.Combine(root, "node_modules");
            string stamp = Path.Combine(modules, ".pokemon-idle-lock");
            string expected;
            using (FileStream file = File.OpenRead(lockfile))
            using (SHA256 sha = SHA256.Create())
                expected = BitConverter.ToString(sha.ComputeHash(file));

            if (!File.Exists(stamp) || File.ReadAllText(stamp) != expected ||
                !File.Exists(Path.Combine(modules, "electron", "package.json")) ||
                !File.Exists(Path.Combine(modules, "concurrently", "package.json")))
            {
                splash.SetStatus("PREPARANDO AVENTURA...");
                if (Npm(root, "ci") != 0)
                    return Fail(splash, "A instalação das dependências falhou. Consulte logs\\launcher.log.");
                File.WriteAllText(stamp, expected);
            }

            splash.SetStatus("CONECTANDO A KANTO...");
            string statusFile = Path.Combine(root, "logs", "launcher-status.txt");
            Directory.CreateDirectory(Path.GetDirectoryName(statusFile));
            if (File.Exists(statusFile)) File.Delete(statusFile);
            Process game = StartGame(root, statusFile);
            if (!WaitForGame(root, statusFile, game, splash))
                return Fail(splash, "Não foi possível iniciar o jogo. Consulte logs\\launcher.log.");
            splash.Close();
            return 0;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return Fail(splash, "Não foi possível executar o Node.js. Instale o Node.js 24 ou 26 com npm e abra novamente.");
        }
        catch (Exception error)
        {
            return Fail(splash, error.Message);
        }
    }

    private static int Npm(string root, string args)
    {
        return Run(root, Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c npm.cmd " + args);
    }

    private static int Run(string root, string command, string args)
    {
        var start = new ProcessStartInfo(command, args) {
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        using (Process process = Process.Start(start))
        {
            process.WaitForExit();
            return process.ExitCode;
        }
    }

    private static Process StartGame(string root, string statusFile)
    {
        string log = Path.Combine(root, "logs", "launcher.log");
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c npm.cmd run dev >> \"" + log + "\" 2>&1") {
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        start.EnvironmentVariables["POKEMON_IDLE_LAUNCH_STATUS"] = statusFile;
        Process process = new Process { StartInfo = start, EnableRaisingEvents = true };
        process.Start();
        return process;
    }

    private static bool WaitForGame(string root, string statusFile, Process game, Splash splash)
    {
        DateTime deadline = DateTime.UtcNow.AddSeconds(90);
        while (DateTime.UtcNow < deadline) {
            Application.DoEvents();
            if (game.HasExited) return false;
            if (HttpReady("http://127.0.0.1:3001/api/health") && HttpReady("http://127.0.0.1:5175")) splash.SetProgress(88);
            if (File.Exists(statusFile)) {
                string state = File.ReadAllText(statusFile).Trim();
                if (state == "shown") { splash.SetProgress(100); Thread.Sleep(180); return true; }
                if (state.StartsWith("error:")) return false;
            }
            Thread.Sleep(100);
        }
        return false;
    }

    private static bool HttpReady(string url)
    {
        try {
            var request = (System.Net.HttpWebRequest)System.Net.WebRequest.Create(url);
            request.Timeout = 350;
            request.ReadWriteTimeout = 350;
            using (var response = (System.Net.HttpWebResponse)request.GetResponse()) return ((int)response.StatusCode >= 200 && (int)response.StatusCode < 400);
        } catch { return false; }
    }

    private static int Fail(Splash splash, string message)
    {
        splash.Close();
        MessageBox.Show(message, "Pokémon Idle", MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
    }

    private sealed class Splash : Form
    {
        private int progress = 8;
        private string status = "LOADING KANTO...";
        public Splash() {
            ClientSize = new Size(900, 506); FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen;
            ShowInTaskbar = true; DoubleBuffered = true; BackColor = Color.FromArgb(6, 13, 35); Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        }
        public void SetProgress(int value) { progress = Math.Max(progress, Math.Min(100, value)); Invalidate(); Application.DoEvents(); }
        public void SetStatus(string value) { status = value; Invalidate(); Application.DoEvents(); }
        protected override void OnPaint(PaintEventArgs e) {
            Graphics g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.None;
            g.Clear(Color.FromArgb(7, 15, 39));
            for (int y = 0; y < Height; y += 4) { int a = 12 + (y * 28 / Height); using (Brush b = new SolidBrush(Color.FromArgb(a, 47, 66, 132))) g.FillRectangle(b, 0, y, Width, 4); }
            Rectangle p = new Rectangle(60, 50, 780, 405); DrawFrame(g, p);
            DrawNight(g, p);
            DrawBall(g, 450, 200, 105);
            DrawTitle(g, "POKÉMON IDLE", new Rectangle(140, 310, 620, 60), 38, Color.FromArgb(255, 202, 91));
            using (Pen line = new Pen(Color.FromArgb(251, 202, 105), 3)) { g.DrawLine(line, 225, 378, 400, 378); g.DrawLine(line, 500, 378, 675, 378); }
            DrawBall(g, 450, 378, 14);
            Rectangle bar = new Rectangle(180, 407, 540, 40); g.FillRectangle(Brushes.Black, bar); g.DrawRectangle(new Pen(Color.FromArgb(108, 90, 144), 5), bar);
            int fill = Math.Max(6, (bar.Width - 14) * progress / 100); using (Brush b = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(bar.X + 7, bar.Y + 7, fill, 26), Color.FromArgb(82, 244, 122), Color.FromArgb(25, 213, 229), 0f)) g.FillRectangle(b, bar.X + 7, bar.Y + 7, fill, 26);
            DrawTitle(g, status, new Rectangle(180, 454, 540, 28), 18, Color.White); DrawTitle(g, "v1.0", new Rectangle(738, 455, 74, 25), 17, Color.FromArgb(176, 151, 250));
        }
        private static void DrawFrame(Graphics g, Rectangle p) { using (Pen a = new Pen(Color.FromArgb(7, 11, 28), 9)) g.DrawRectangle(a, p); using (Pen b = new Pen(Color.FromArgb(49, 67, 125), 6)) g.DrawRectangle(b, Rectangle.Inflate(p, -6, -6)); using (Pen c = new Pen(Color.FromArgb(253, 202, 93), 6)) g.DrawRectangle(c, Rectangle.Inflate(p, -17, -17)); using (Pen d = new Pen(Color.FromArgb(255, 239, 165), 2)) g.DrawRectangle(d, Rectangle.Inflate(p, -23, -23)); }
        private static void DrawNight(Graphics g, Rectangle p) { using (Brush sky = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(p.X + 30, p.Y + 30, p.Width - 60, 270), Color.FromArgb(11, 27, 74), Color.FromArgb(25, 46, 109), 90)) g.FillRectangle(sky, p.X + 30, p.Y + 30, p.Width - 60, 270); using (Brush hill = new SolidBrush(Color.FromArgb(12, 31, 59))) { g.FillRectangle(hill, p.X + 30, p.Bottom - 105, p.Width - 60, 65); for (int x = p.X + 30; x < p.Right - 30; x += 26) g.FillEllipse(hill, x, p.Bottom - 125 - ((x / 26) % 3) * 12, 54, 54); } using (Brush cloud = new SolidBrush(Color.FromArgb(71, 89, 165))) { g.FillRectangle(cloud, 130, 165, 120, 12); g.FillEllipse(cloud, 155, 145, 40, 35); g.FillEllipse(cloud, 187, 130, 52, 48); g.FillRectangle(cloud, 600, 166, 125, 10); g.FillEllipse(cloud, 630, 144, 45, 32); } }
        private static void DrawBall(Graphics g, int x, int y, int r) { using (Brush glow = new SolidBrush(Color.FromArgb(45, 255, 199, 63))) g.FillEllipse(glow, x-r-18, y-r-18, (r+18)*2, (r+18)*2); Rectangle o = new Rectangle(x-r, y-r, r*2, r*2); g.FillEllipse(Brushes.WhiteSmoke, o); g.FillPie(new SolidBrush(Color.FromArgb(235, 47, 64)), o, 180, 180); using (Pen p = new Pen(Color.FromArgb(9, 16, 38), 9)) { g.DrawEllipse(p, o); g.DrawLine(p, x-r, y, x+r, y); } g.FillEllipse(new SolidBrush(Color.FromArgb(255, 207, 92)), x-r/3, y-r/3, r*2/3, r*2/3); g.DrawEllipse(new Pen(Color.FromArgb(9,16,38), 6), x-r/3, y-r/3, r*2/3, r*2/3); g.FillEllipse(Brushes.White, x-r/8, y-r/8, r/4, r/4); }
        private static void DrawTitle(Graphics g, string text, Rectangle box, int size, Color color) { using (Font f = new Font("Consolas", size, FontStyle.Bold, GraphicsUnit.Pixel)) using (StringFormat sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }) { g.DrawString(text, f, Brushes.Black, new Rectangle(box.X+3, box.Y+4, box.Width, box.Height), sf); using (Brush b = new SolidBrush(color)) g.DrawString(text, f, b, box, sf); } }
    }
}
