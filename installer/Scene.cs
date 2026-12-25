using System;
using System.Collections.Generic;

/// <summary>
/// The setup window's picture, drawn pixel by pixel: a streamer's room at night that comes to life
/// as the install really advances. Everything, buttons included, lives on one small grid that is
/// enlarged by a whole number.
/// </summary>
sealed class Scene {
    internal const int W = 216, H = 154, Room = 112;
    internal readonly int[] Pixels = new int[W * H];
    readonly bool[] glows = new bool[W * H];
    bool glow;

    // What the window wants shown.
    internal int Goal;          // 0 waiting, 1..4 steps under way, 5 done
    internal bool Failed;
    internal bool Still;        // Windows asks for no motion
    internal string Heading = "", Action = "", Version = "", Language = "";
    internal int Hot = -1, Down = -1, Focus = -1;   // 0 action, 1 language, 2 minimize, 3 close
    internal bool Busy, Turkish;

    // Where the room is.
    internal int Level;
    int tick, since;

    // Button places, shared with the window.
    internal static readonly int[][] Hits = {
        new[] { 122, 122, 84, 22 }, new[] { 158, 4, 18, 13 }, new[] { 179, 4, 13, 13 }, new[] { 195, 4, 13, 13 }
    };

    const int Night = 0x070A10, Wall = 0x263039, WallDark = 0x1F2830, Line = 0x18202A;
    const int Green = 0x53FC18, Leaf = 0x2FA30F, Moss = 0x175208, Red = 0xFF3B4E, Wine = 0x7A1322;
    const int White = 0xF2F6F0, Grey = 0x8C99A0, Steel = 0x47535C, Coal = 0x12181E, Ink = 0x0A0E13;
    const int Wood = 0x7B4C31, WoodLight = 0x9C6440, WoodDark = 0x4D2F20;

    internal void Advance() {
        tick++;
        since++;
        // Each step gets its moment, even when the disk is faster than the show.
        if (Level < Goal && (since > (Level == 0 ? 2 : Level == 1 ? 16 : 7) || Still)) { Level++; since = 0; }
        if (Level > Goal) { Level = Goal; since = 0; }
        if (Still) { Level = Goal; since = 99; tick = 40; }
        Draw();
    }

    // ---------------------------------------------------------------- tools

    void P(int x, int y, int c) {
        if (x < 0 || y < 0 || x >= W || y >= H) return;
        Pixels[y * W + x] = c;
        glows[y * W + x] = glow;
    }
    void R(int x, int y, int w, int h, int c) {
        for (int j = y; j < y + h; j++) for (int i = x; i < x + w; i++) P(i, j, c);
    }
    /// <summary>A box without its corner pixels: the round corner of this grid.</summary>
    void B(int x, int y, int w, int h, int c) {
        R(x + 1, y, w - 2, h, c);
        R(x, y + 1, w, h - 2, c);
    }
    static int Mix(int a, int b, double t) {
        int r = (int)(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
        int g = (int)(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
        int l = (int)((a & 255) * (1 - t) + (b & 255) * t);
        return r << 16 | g << 8 | l;
    }
    static int Hash(int n) {
        unchecked { n = (n ^ 61) ^ (n >> 16); n *= 9; n ^= n >> 4; n *= 0x27d4eb2d; n ^= n >> 15; return n & 0x7fffffff; }
    }
    void Sprite(int x, int y, string[] rows, string keys, params int[] colors) {
        for (int j = 0; j < rows.Length; j++)
            for (int i = 0; i < rows[j].Length; i++) {
                int k = keys.IndexOf(rows[j][i]);
                if (k >= 0) P(x + i, y + j, colors[k]);
            }
    }

    // ---------------------------------------------------------------- letters

    static readonly Dictionary<char, string> Font = new Dictionary<char, string> {
        {'A',"0E11111F111111"},{'B',"1E11111E11111E"},{'C',"0E11101010110E"},{'D',"1E11111111111E"},{'E',"1F10101E10101F"},
        {'F',"1F10101E101010"},{'G',"0E11101711110F"},{'H',"1111111F111111"},{'I',"0E04040404040E"},{'J',"0702020202120C"},
        {'K',"11121418141211"},{'L',"1010101010101F"},{'M',"111B1515111111"},{'N',"11191513111111"},{'O',"0E11111111110E"},
        {'P',"1E11111E101010"},{'Q',"0E11111115120D"},{'R',"1E11111E141211"},{'S',"0F10100E01011E"},{'T',"1F040404040404"},
        {'U',"1111111111110E"},{'V',"11111111110A04"},{'W',"11111115151B11"},{'X',"11110A040A1111"},{'Y',"11110A04040404"},
        {'Z',"1F01020408101F"},{'0',"0E11131519110E"},{'1',"040C040404040E"},{'2',"0E11010608101F"},{'3',"1F02040201110E"},
        {'4',"02060A121F0202"},{'5',"1F101E0101110E"},{'6',"0608101E11110E"},{'7',"1F010204080808"},{'8',"0E11110E11110E"},
        {'9',"0E11110F01020C"},{'.',"00000000000004"},{'\'',"04040800000000"},{'/',"01010204081010"},{'!',"04040404040004"},{'-',"0000000E000000"}
    };
    static int Wide(string s, int k) { return s.Length * 6 * k - k; }

    void Text(int x, int y, string s, int c, int k = 1) {
        foreach (char raw in s) {
            char ch = raw;
            int above = 0, higher = 0, below = 0;
            switch (raw) {
                case 'İ': ch = 'I'; above = 0x04; break;
                case 'Ö': ch = 'O'; above = 0x0A; break;
                case 'Ü': ch = 'U'; above = 0x0A; break;
                case 'Ğ': ch = 'G'; higher = 0x11; above = 0x0E; break;
                case 'Ş': ch = 'S'; below = 0x04; break;
                case 'Ç': ch = 'C'; below = 0x04; break;
            }
            string glyph;
            if (Font.TryGetValue(ch, out glyph))
                for (int j = 0; j < 7; j++) Bits(x, y + j * k, Convert.ToInt32(glyph.Substring(j * 2, 2), 16), c, k);
            Bits(x, y - 3 * k, higher, c, k);
            Bits(x, y - 2 * k, above, c, k);
            Bits(x, y + 7 * k, below, c, k);
            Bits(x, y + 8 * k, below == 0 ? 0 : 0x08, c, k);
            x += 6 * k;
        }
    }
    void Bits(int x, int y, int bits, int c, int k) {
        for (int i = 0; i < 5; i++) if ((bits >> (4 - i) & 1) == 1) R(x + i * k, y, k, k, c);
    }

    // The app's own mark, small enough for a screen inside the picture.
    static readonly string[] Logo = {
        "ww.............",
        "www............",
        "wws............",
        "wws..lgl.......",
        "wws.lggggl.....",
        "wws.gggggggl...",
        "wwslggg.Dggggl.",
        "wwlgggl...Dgggg",
        "wlggggggl...ggD",
        "wgggggggggl....",
        "wwggwww.ggg....",
        "wws.swww.......",
        "wws..ws........",
        "wws............",
        "wws............",
        "ss.............",
    };

    // ---------------------------------------------------------------- the picture

    void Draw() {
        glow = false;
        Array.Clear(glows, 0, glows.Length);
        Backdrop();
        Window_();
        Shelf();
        Neon();
        Sign();
        Desk();
        Tower();
        Screen();
        Chat();
        Cat();
        if (Level >= 1) Streamer();
        Plant();
        Light();
        if (Level == 5 && !Failed) Party();
        Panel();
        Frame();
    }

    void Backdrop() {
        for (int y = 0; y < 100; y++)
            for (int x = 0; x < W; x++) {
                // Brick courses, only hinted at.
                bool joint = y % 8 == 0 || (x + (y / 8 % 2) * 8) % 16 == 0;
                P(x, y, joint ? WallDark : Wall);
            }
        for (int y = 100; y < Room; y++)
            for (int x = 0; x < W; x++) P(x, y, (y - 100) % 4 == 0 || (x + (y / 4) * 23) % 40 == 0 ? 0x2B1C16 : 0x3A261C);
        R(0, 98, W, 2, 0x151B21);
        // Rug
        for (int y = 104; y < 111; y++) R(62 + Math.Abs(107 - y), y, 92 - 2 * Math.Abs(107 - y), 1, y % 3 == 0 ? Moss : 0x1F6B0C);
    }

    void Window_() {
        const int x = 10, y = 24, w = 44, h = 42;
        R(x - 2, y - 2, w + 4, h + 4, WoodDark);
        glow = true;
        for (int j = 0; j < h; j++) R(x, y + j, w, 1, j < 12 ? 0x120F33 : j < 22 ? 0x1D1750 : j < 31 ? 0x33216E : 0x58307F);
        for (int i = 0; i < 16; i++) {
            int sx = x + Hash(i * 7) % w, sy = y + Hash(i * 13 + 1) % 20;
            if ((tick / 6 + i) % 7 != 0) P(sx, sy, i % 3 == 0 ? White : 0x8E86C8);
        }
        // Moon
        B(x + 31, y + 4, 8, 8, 0xF6F0C4);
        P(x + 34, y + 6, 0xD8CF98); P(x + 36, y + 9, 0xD8CF98); P(x + 33, y + 9, 0xD8CF98);
        // A cloud on its way
        int cx = x + (tick / 9) % (w + 20) - 14;
        for (int i = 0; i < 14; i++) for (int j = 0; j < 3; j++)
            if (cx + i >= x && cx + i < x + w && !(j == 0 && (i < 3 || i > 9)) && !(j == 2 && i > 11)) P(cx + i, y + 13 + j, 0x3A3278);
        // City
        for (int b = 0; b < 7; b++) {
            int bx = x + b * 7 - 2, bh = 9 + Hash(b * 31 + 5) % 16;
            for (int j = 0; j < bh; j++) for (int i = 0; i < 6; i++) {
                int px = bx + i, py = y + h - 1 - j;
                if (px < x || px >= x + w) continue;
                bool lit = i % 2 == 1 && j % 3 == 1 && j < bh - 1 && Hash(b * 100 + i * 10 + j + tick / 40) % 3 != 0;
                P(px, py, lit ? (Hash(b + i + j) % 4 == 0 ? Green : 0xFFC85A) : 0x0D0B24);
            }
        }
        glow = false;
        R(x + w / 2 - 1, y, 2, h, WoodDark);
        R(x, y + 20, w, 1, WoodDark);
        R(x - 4, y + h + 2, w + 8, 3, Wood);
        R(x - 4, y + h + 2, w + 8, 1, WoodLight);
    }

    void Shelf() {
        R(164, 40, 44, 2, WoodLight); R(164, 42, 44, 1, WoodDark);
        // Books, a trophy, a cube
        int[] spine = { 0xB23A48, 0x3E7CB1, 0xE0B040, 0x5B8C3A, 0x8C5BA8 };
        for (int i = 0; i < 5; i++) R(167 + i * 3, 30 + i % 2, 2, 10 - i % 2, spine[i]);
        R(187, 32, 5, 4, 0xF0C24A); P(186, 33, 0xF0C24A); P(192, 33, 0xF0C24A); R(189, 36, 1, 2, 0xB98A20); R(187, 38, 5, 2, 0xB98A20);
        R(197, 34, 7, 6, Leaf); R(197, 34, 7, 1, Green); R(199, 36, 1, 2, Ink); R(201, 36, 1, 2, Ink);
    }

    void Neon() {
        // Off and on again the way an old tube starts.
        bool on = Still || tick > 14 || tick == 4 || tick == 5 || tick > 8 && tick < 11;
        const string name = "KICKFLEX";
        int x = (W - Wide(name, 2)) / 2, y = 10;
        glow = on;
        if (on) for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 2; dx++) Text(x + dx, y + dy, name, Moss, 2);
        else Text(x + 1, y + 1, name, Line, 2);
        Text(x + 1, y, name, on ? Green : Steel, 2);
        Text(x, y, name, on ? Green : Steel, 2);
        if (on) for (int i = x; i < x + Wide(name, 2); i++) if (Pixels[y * W + i] == Green) P(i, y, 0xC4FF9E);
        glow = false;
        R(x - 6, y + 18, Wide(name, 2) + 12, 1, on ? Moss : Line);
    }

    void Sign() {
        bool live = Level == 5 && !Failed;
        string s = live ? (Turkish ? "CANLI" : "LIVE") : Turkish ? "KAPALI" : "OFFLINE";
        int w = Wide(s, 1) + 8, x = 186 - w / 2, y = 50;
        R(x + 3, y - 4, 1, 4, Steel); R(x + w - 4, y - 4, 1, 4, Steel);
        glow = live;
        B(x, y, w, 13, live ? Red : 0x5A6771);
        B(x + 1, y + 1, w - 2, 11, live ? (tick % 12 < 9 ? 0xC81F35 : Wine) : 0x161C21);
        Text(x + 4, y + 3, s, live ? White : Grey);
        glow = false;
    }

    void Desk() {
        R(6, 82, 178, 3, WoodLight); R(6, 85, 178, 3, Wood); R(6, 88, 178, 1, WoodDark);
        R(12, 89, 5, 19, WoodDark); R(172, 89, 5, 19, WoodDark);
        R(144, 89, 26, 14, Wood); R(144, 89, 26, 1, WoodDark); R(145, 95, 24, 1, WoodDark); R(155, 92, 4, 1, 0xC79A6A); R(155, 98, 4, 1, 0xC79A6A);
        // LED strip under the edge
        if (Level >= 2) { glow = true; for (int i = 18; i < 142; i++) if ((i + tick / 2) % 9 < 7) P(i, 89, i % 9 < 4 ? Green : Leaf); glow = false; }
        // Keyboard, cup, mouse
        R(91, 80, 34, 2, 0x20282F); for (int i = 0; i < 16; i++) P(92 + i * 2, 80, Level >= 2 && (i + tick) % 8 == 0 ? Green : Steel);
        R(130, 79, 4, 3, Grey);
        R(176, 76, 6, 6, 0xD9E0DA); P(182, 78, 0xD9E0DA); P(182, 79, 0xD9E0DA); R(177, 78, 3, 2, Leaf);
        if (tick % 16 < 8) { P(178, 73, Grey); P(179, 72, Grey); P(178, 70, Steel); } else { P(179, 74, Grey); P(178, 72, Grey); P(179, 71, Steel); }
    }

    void Tower() {
        bool on = Level >= 2;
        const int x = 41, y = 54;
        R(x, y, 19, 28, Coal); R(x, y, 19, 1, Steel); R(x + 18, y, 1, 28, 0x232C33); R(x + 2, y + 2, 14, 24, Ink);
        for (int f = 0; f < 2; f++) {
            int fx = x + 4, fy = y + 3 + f * 12;
            glow = on;
            int ring = on ? (f == 0 ? Green : 0x35C9FF) : 0x232C33;
            R(fx + 2, fy, 6, 1, ring); R(fx + 2, fy + 9, 6, 1, ring); R(fx, fy + 2, 1, 6, ring); R(fx + 9, fy + 2, 1, 6, ring);
            P(fx + 1, fy + 1, ring); P(fx + 8, fy + 1, ring); P(fx + 1, fy + 8, ring); P(fx + 8, fy + 8, ring);
            bool turn = on && (tick + f) % 2 == 0;
            int blade = on ? Mix(ring, Night, 0.45) : 0x1A2127;
            if (turn) { R(fx + 4, fy + 2, 2, 6, blade); R(fx + 2, fy + 4, 6, 2, blade); }
            else for (int i = 0; i < 6; i++) { P(fx + 2 + i, fy + 2 + i, blade); P(fx + 7 - i, fy + 2 + i, blade); }
            P(fx + 4, fy + 4, on ? White : Steel); P(fx + 5, fy + 5, on ? White : Steel);
            glow = false;
        }
    }

    void Screen() {
        const int x = 68, y = 34, w = 80, h = 42;
        R(x + 34, y + h, 12, 4, Steel); R(x + 26, y + h + 4, 28, 2, Steel);
        B(x - 2, y - 2, w + 4, h + 4, 0x2A333B); R(x - 1, y - 1, w + 2, h + 2, Ink);
        glow = true;
        if (Failed) {
            R(x, y, w, h, 0x2A060C);
            for (int j = tick % 5; j < h; j += 5) R(x, y + j, w, 1, 0x3C0A13);
            B(x + 5, y + 6, 17, 17, Red); R(x + 12, y + 9, 3, 7, White); R(x + 12, y + 18, 3, 3, White);
            R(x + 28, y + 8, 42, 2, Wine); R(x + 28, y + 13, 34, 2, Wine); R(x + 28, y + 18, 38, 2, Wine);
        } else if (Level < 3) {
            // The bouncing sign every old screen knew.
            R(x, y, w, h, 0x05080B);
            int bx = Fold(tick, w - 15), by = Fold(tick * 2 / 3, h - 16);
            Sprite(x + bx, y + by, Logo, "wsglD", White, 0xA9BDD0, Green, 0xB6F51A, Leaf);
        } else if (Level == 3) {
            R(x, y, w, h, 0x07120A);
            for (int i = 0; i < Math.Min(5, since / 2 + 1); i++) R(x + 5, y + 5 + i * 4, 14 + Hash(i * 3) % 36, 1, Leaf);
            R(x + 5, y + h - 9, w - 10, 5, Moss);
            R(x + 6, y + h - 8, (w - 12) * Math.Min(8, since + 1) / 8, 3, Green);
        } else {
            // KickFlex itself: sidebar, picture, a line of controls.
            R(x, y, w, h, 0x0B0E11);
            R(x, y, w, 4, 0x14191E); R(x + 2, y + 1, 7, 2, Green); R(x + 28, y + 1, 22, 2, 0x2A333B);
            for (int i = 0; i < 6; i++) { R(x + 2, y + 7 + i * 6, 3, 3, i % 2 == 0 ? Red : Grey); R(x + 6, y + 8 + i * 6, 5, 1, Steel); }
            int gx = x + 13, gy = y + 6;
            R(gx, gy, 65, 28, 0x1D1750); R(gx, gy + 14, 65, 14, 0x3A1F66);
            // On the stream: a runner jumping over blocks
            for (int i = 0; i < 9; i++) P(gx + (Hash(i * 5) + 65 * 9 - tick) % 65, gy + 2 + Hash(i) % 10, White);
            R(gx, gy + 24, 65, 4, Leaf); R(gx, gy + 24, 65, 1, Green);
            int block = 64 - tick * 2 % 80;
            if (block >= 0 && block < 61) R(gx + block, gy + 20, 4, 4, Red);
            int jump = block > 2 && block < 26 ? new[] { 3, 6, 8, 8, 6, 3 }[Math.Min(5, (25 - block) / 4)] : 0;
            R(gx + 13, gy + 18 - jump, 5, 4, 0xFFC53D); R(gx + 13, gy + 22 - jump, 2, 2, 0xE08A20); R(gx + 16, gy + 22 - jump, 2, 2, 0xE08A20); P(gx + 16, gy + 19 - jump, Ink);
            R(x + 13, y + 36, 65, 1, 0x2A333B); R(x + 13, y + 36, 10 + tick / 3 % 50, 1, Green);
            B(x + 42, y + 38, 7, 3, Green); R(x + 14, y + 39, 8, 1, Steel); R(x + 66, y + 39, 11, 1, Steel);
        }
        glow = false;
    }

    static int Fold(int n, int span) { n %= span * 2; return n < span ? n : span * 2 - n; }

    void Chat() {
        const int x = 153, y = 66, w = 18, h = 12;
        // A small screen of its own, on the desk beside the big one.
        R(x + 7, y + h, 4, 3, Steel); R(x + 4, y + h + 3, 10, 1, Steel);
        B(x - 1, y - 1, w + 2, h + 2, 0x2A333B);
        bool on = Level >= 4 && !Failed;
        glow = on;
        R(x, y, w, h, on ? 0x0E1317 : 0x05080B);
        int[] who = { Green, 0x35C9FF, 0xFF7AB6, 0xFFC53D, 0xB07CFF };
        if (on) for (int i = 0; i < 6; i++) {
            int step = Level == 5 ? 2 : 5, n = tick / step + i, row = i * 2 + 1;
            R(x + 1, y + row, 3, 1, who[Hash(n) % 5]);
            R(x + 5, y + row, 3 + Hash(n * 7) % 10, 1, Grey);
        }
        glow = false;
    }

    void Cat() {
        bool awake = Level >= 3;
        int hop = Level == 5 && !Failed && tick % 10 < 4 ? 2 : 0;
        const int x = 14;
        int y = 75 - hop;
        const int fur = 0xE8893A, dark = 0xB65E1E;
        string eyes = awake ? "g" : "-";
        Sprite(x, y, new[] {
            "..........o...o.",
            "..........oo.oo.",
            ".oooooooooooooo.",
            "ooOooOooOoo" + eyes + "o" + eyes + "o.",
            "ooOooOooOooopoo.",
            "oooooooooooowwo.",
            ".oooooooooooooo.",
        }, "oO-gpw", fur, dark, Ink, tick % 30 == 0 ? fur : 0x9DFF6E, 0xFF9FB0, 0xFBE3C8);
        // Tail
        int sway = awake ? (tick / 3 % 4 == 0 ? 0 : tick / 3 % 4 == 2 ? 2 : 1) : 1;
        P(x - 1, y + 4, dark); P(x - 2, y + 3, dark); P(x - 3 + sway / 2, y + 2, dark); P(x - 3 + sway, y + 1, fur);
        if (!awake) for (int i = 0; i < 2; i++) {
            int up = (tick / 2 + i * 7) % 14;
            if (up < 11) Text4(x + 17 + i * 2 + up / 5, y - 1 - up, Grey);
        }
    }
    void Text4(int x, int y, int c) { R(x, y, 3, 1, c); P(x + 1, y + 1, c); R(x, y + 2, 3, 1, c); }

    void Streamer() {
        // Rolls in from the right on the chair.
        double t = Level > 1 || Still ? 1 : Math.Min(1, since / 14.0);
        int cx = 108 + (int)Math.Round(118 * (1 - t) * (1 - t));
        bool cheer = Level == 5 && !Failed;
        int bob = cheer ? (tick % 6 < 3 ? -2 : 0) : tick % 24 < 12 ? 0 : 1;
        const int hoodie = 0x2C8F16, hoodieDark = 0x1C640C, skin = 0xE3A578, hair = 0x4A2C1A;
        // Chair
        R(cx - 1, 100, 3, 6, Steel); R(cx - 9, 106, 19, 2, Coal); P(cx - 9, 108, Grey); P(cx, 108, Grey); P(cx + 9, 108, Grey);
        // Shoulders and arms
        B(cx - 15, 73 + bob, 31, 14, hoodie);
        R(cx - 15, 80 + bob, 2, 7, hoodieDark); R(cx + 14, 80 + bob, 2, 7, hoodieDark);
        if (cheer) {
            foreach (int s in new[] { -1, 1 }) {
                int ax = cx + s * 16;
                R(ax - 2, 60 + bob, 4, 15, hoodie); R(ax - 2, 60 + bob, 1, 15, hoodieDark);
                B(ax - 2, 55 + bob, 5, 5, skin);
            }
        } else {
            int tap = Level >= 2 ? tick % 4 < 2 ? 0 : 1 : 0;
            B(cx - 18, 76 + bob, 5, 6, hoodie); B(cx + 14, 76 + bob, 5, 6, hoodie);
            R(cx - 17, 79 + tap, 4, 2, skin); R(cx + 14, 80 - tap, 4, 2, skin);
        }
        // Chair back
        B(cx - 11, 76, 23, 25, 0x1A2128); B(cx - 9, 78, 19, 21, 0x242D35);
        R(cx - 7, 79, 2, 19, Leaf); R(cx + 6, 79, 2, 19, Leaf);
        R(cx - 3, 83, 7, 1, 0x1A2128); R(cx - 3, 88, 7, 1, 0x1A2128); R(cx - 3, 93, 7, 1, 0x1A2128);
        // Head from behind
        int hy = 57 + bob;
        R(cx - 3, hy + 14, 7, 4, skin);
        R(cx - 5, hy, 11, 1, hair); R(cx - 7, hy + 1, 15, 3, hair); R(cx - 8, hy + 4, 17, 8, hair); R(cx - 7, hy + 12, 15, 2, hair); R(cx - 4, hy + 14, 9, 1, hair);
        R(cx - 4, hy + 3, 2, 5, 0x643E26); R(cx + 1, hy + 4, 2, 6, 0x643E26); P(cx - 6, hy + 7, 0x643E26);
        // Headphones
        R(cx - 6, hy - 2, 13, 1, White); R(cx - 8, hy - 1, 3, 1, White); R(cx + 6, hy - 1, 3, 1, White); R(cx - 9, hy, 2, 5, White); R(cx + 8, hy, 2, 5, White);
        glow = Level >= 2;
        B(cx - 11, hy + 4, 4, 8, Level >= 2 ? Green : Steel); B(cx + 8, hy + 4, 4, 8, Level >= 2 ? Green : Steel);
        glow = false;
    }

    void Plant() {
        B(191, 95, 15, 12, 0xC4683E); R(190, 94, 17, 3, 0xDE8355); R(193, 107, 11, 1, 0x7E3F22);
        int s = tick / 10 % 2;
        foreach (int i in new[] { 0, 1, 2, 3, 4 }) {
            int top = new[] { 80, 72, 68, 73, 81 }[i], x = 192 + i * 3, lean = i < 2 ? -1 : i > 2 ? 1 : 0;
            for (int y = top; y < 95; y++) {
                int bend = lean * (95 - y) / 6 + (y < top + 6 ? s * (i % 2) : 0);
                R(x + bend, y, 3, 1, i % 2 == 0 ? 0x2F8F3A : 0x46B84A);
                P(x + bend + 1, y, 0x7BE07A);
            }
        }
    }

    static readonly int[] Bayer = { 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 };

    /// <summary>Night falls on everything that doesn't shine, in four steps mixed by a dither.</summary>
    void Light() {
        double screen = Failed ? 0.55 : Level >= 4 ? 1 : Level == 3 ? 0.75 : 0.45;
        double tube = Still || tick > 14 ? 1 : 0.1;
        double party = Level == 5 && !Failed ? 0.5 : 0;
        for (int y = 0; y < Room; y++)
            for (int x = 0; x < W; x++) {
                int at = y * W + x;
                if (glows[at]) continue;
                double l = 0.3 + Fall(x, y, 108, 56, 88) * screen * 0.85 + Fall(x, y * 1.4, 108, 24, 80) * tube * 0.55
                    + Fall(x, y, 30, 66, 46) * 0.6 + Fall(x, y, 186, 56, 40) * party + (Level >= 2 ? Fall(x, y, 50, 68, 34) * 0.4 : 0);
                double step = l * 4 + (Bayer[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
                int n = Math.Max(0, Math.Min(4, (int)Math.Round(step)));
                Pixels[at] = Mix(Mix(Pixels[at], Night, 0.8), Pixels[at], n / 4.0);
            }
    }
    static double Fall(double x, double y, int cx, int cy, double reach) {
        double d = Math.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / reach;
        return d >= 1 ? 0 : 1 - d;
    }

    void Party() {
        glow = true;
        int[] paper = { Green, 0xFFC53D, 0x35C9FF, 0xFF7AB6, White };
        for (int i = 0; i < 90; i++) {
            int fall = since * (1 + i % 2) + Hash(i) % 90 - 90 + (Still ? 60 : 0);
            if (!Still && since > 90) fall = (fall + 90) % 200 - 90;
            if (fall < 2 || fall > Room - 3) continue;
            int x = (Hash(i * 17) % (W - 8)) + 4 + (since / 3 + i) % 3;
            R(x, fall, 1 + (since / 2 + i) % 2, 1 + i % 2, paper[i % 5]);
        }
        // Hearts from the chat
        for (int i = 0; i < 4; i++) {
            int up = (since + i * 9) % 36;
            int x = 158 + i * 5 + (up / 6 % 2), y = 62 - up;
            if (y > 4) Sprite(x, y, new[] { "x.x", "xxx", ".x." }, "x", i % 2 == 0 ? Red : 0xFF7AB6);
        }
        glow = false;
    }

    // ---------------------------------------------------------------- below the room

    void Panel() {
        R(0, Room, W, H - Room, 0x0C1116);
        R(0, Room, W, 1, Green); R(0, Room + 1, W, 1, Moss);
        for (int x = 0; x < W; x += 4) P(x + (tick / 4 % 4), Room + 1, Leaf);
        Text(10, Room + 9, Heading, Moss); Text(9, Room + 8, Heading, Failed ? 0xFF8B97 : White);
        if (Busy) {
            // Ten blocks for five steps; the newest one breathes while its step runs.
            const int x = 122, y = 127;
            B(x, y, 84, 13, 0x25303A); R(x + 1, y + 1, 82, 11, Ink);
            int done = Math.Min(10, Goal * 2);
            for (int i = 0; i < 10; i++) {
                bool now = i >= done && i < done + 2;
                R(x + 3 + i * 8, y + 3, 6, 7, i < done ? Green : now && tick % 8 < 4 ? Leaf : 0x18210F);
                if (i < done) R(x + 3 + i * 8, y + 3, 6, 1, 0xB4FF8E);
            }
        } else {
            int[] b = Hits[0];
            int sink = Down == 0 ? 2 : 0;
            if (Focus == 0) { B(b[0] - 2, b[1] - 2, b[2] + 4, b[3] + 4, White); B(b[0] - 1, b[1] - 1, b[2] + 2, b[3] + 2, 0x0C1116); }
            B(b[0], b[1] + 3, b[2], b[3] - 3, Moss);
            B(b[0], b[1] + sink, b[2], b[3] - 3, Hot == 0 ? 0x8BFF5C : Green);
            R(b[0] + 2, b[1] + sink, b[2] - 4, 1, 0xC4FF9E);
            Text(b[0] + (b[2] - Wide(Action, 1)) / 2 + 1, b[1] + 6 + sink, Action, 0x0A2203);
        }
    }

    void Frame() {
        Text(8, 7, Version, Night); Text(7, 6, Version, Grey);
        for (int i = 1; i < 4; i++) {
            int[] b = Hits[i];
            bool off = i == 3 && Busy;
            int face = Hot == i && !off ? (i == 3 ? Red : Leaf) : 0x161D23;
            if (Focus == i) B(b[0] - 1, b[1] - 1, b[2] + 2, b[3] + 2, White);
            B(b[0], b[1], b[2], b[3], face);
            int ink = off ? Steel : White, x = b[0], y = b[1];
            if (i == 1) Text(x + 4, y + 3, Language, ink);
            if (i == 2) R(x + 3, y + 8, 7, 2, ink);
            if (i == 3) for (int k = 0; k < 7; k++) { P(x + 3 + k, y + 3 + k, ink); P(x + 9 - k, y + 3 + k, ink); }
        }
        R(0, 0, W, 1, Moss); R(0, H - 1, W, 1, Moss); R(0, 0, 1, H, Moss); R(W - 1, 0, 1, H, Moss);
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
            int i = y * W + x;
            int ex = Math.Min(x, W - 1 - x), ey = Math.Min(y, H - 1 - y);
            bool cut = ex + ey < 2;
            if (ex + ey == 2) Pixels[i] = Moss;
            Pixels[i] = cut ? 0 : Pixels[i] | unchecked((int)0xFF000000);
        }
    }
}
