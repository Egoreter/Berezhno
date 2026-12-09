// «Бережливый кабинет» одним файлом: внутри exe вшит dist/index.html.
// При запуске распаковывает его в %LOCALAPPDATA% и открывает окном Edge без вкладок;
// нет Edge — открывает в браузере по умолчанию. Сборка: npm run exe
// (csc из .NET Framework 4, есть в любой Windows; синтаксис — C# 5).
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

static class Launcher
{
    const string Title = "Бережливый кабинет";

    [STAThread]
    static void Main()
    {
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BerezhlivyKabinet");
            Directory.CreateDirectory(dir);
            // Постоянный путь: сохранённое в браузере (пройдено ли обучение) не теряется между запусками.
            string html = Path.Combine(dir, "index.html");
            using (Stream src = Assembly.GetExecutingAssembly().GetManifestResourceStream("game.html"))
            using (FileStream dst = File.Create(html))
            {
                src.CopyTo(dst);
            }

            string edge = FindEdge();
            if (edge != null)
                Process.Start(edge, "--app=\"" + new Uri(html).AbsoluteUri + "\" --start-maximized");
            else
                Process.Start(html);
        }
        catch (Exception e)
        {
            MessageBox.Show("Не удалось запустить игру:\n" + e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    static string FindEdge()
    {
        foreach (string root in new[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") })
        {
            if (root == null) continue;
            string path = Path.Combine(root, @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(path)) return path;
        }
        return null;
    }
}
