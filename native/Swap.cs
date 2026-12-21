// Puts a new version in the place of the old one, once the old one lets go.
//
//   Swap.exe <new file> <program> <start: 1 or 0> [arguments for the program]
//
// The portable exe keeps its own file locked until everything it unpacked has
// ended, so the player cannot do this itself: it starts this and quits. Nothing
// is shown and nothing is loaded here; the player has checked the file before.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;

static class Swap {
  /** How long the old one may take to close. */
  const int Patience = 90000;

  static int Main(string[] args) {
    if (args.Length < 3) return 2;
    string fresh = args[0], place = args[1], old = place + ".old";
    var clock = Stopwatch.StartNew();
    var done = false;
    while (!(done = Try(fresh, place, old)) && File.Exists(fresh) && clock.ElapsedMilliseconds < Patience)
      Thread.Sleep(200);
    if (args[2] == "1") {
      var rest = args.Skip(3).Concat(done ? new string[0] : new[] { "--update-failed" });
      try {
        // through the shell: started directly, the new one would inherit what the
        // old one had open, its network connections included
        Process.Start(new ProcessStartInfo(place, string.Join(" ", rest.Select(Quote))) {
          UseShellExecute = true,
          WorkingDirectory = Path.GetDirectoryName(place)
        });
      } catch (Exception) { return 3; }
    }
    return done ? 0 : 1;
  }

  /** All or nothing: the program is never left without a file. */
  static bool Try(string fresh, string place, string old) {
    try {
      if (!File.Exists(fresh)) return false;
      File.Delete(old);
      File.Move(place, old);
    } catch (Exception) { return false; }
    try {
      File.Move(fresh, place);
    } catch (Exception) {
      try { File.Move(old, place); } catch (Exception) { }
      return false;
    }
    // if it is still looked at, the next start takes it away
    try { File.Delete(old); } catch (Exception) { }
    return true;
  }

  static string Quote(string text) {
    text = Regex.Replace(text, "(\\\\*)\"", "$1$1\\\"");
    return '"' + Regex.Replace(text, "(\\\\+)$", "$1$1") + '"';
  }
}
