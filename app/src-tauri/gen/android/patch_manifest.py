"""
Updates app/src-tauri/gen/android/app/src/main/AndroidManifest.xml for this round. Safe to run twice.

1. App icon picker (IconSwitcher.kt): MainActivity's launcher entry moves to an alias ".Icon_usual" (same
   icon as before), and 12 more aliases are added, switched off, one per companion face.
2. Lock-screen timer (LiveTimer.kt): the Android 16 permission that lets it be a status-bar chip
   (POST_PROMOTED_NOTIFICATIONS; not a pop-up, nothing for the person to approve).
3. Send to Anki (FileBridge.kt): a <queries> entry so the app may see whether AnkiDroid is installed.
4. Pairing with the PC (PairLinks.kt): the phone's camera opens fuwafocus://pair links from the PC's QR code.
5. Task deep link (fuwa-focus://start): owned by tauri.conf.json; drop duplicate intent-filters if a rebuild added another.
"""
import re
import sys

p = sys.argv[1]
s = open(p, encoding='utf-8').read()
changed = []

# 3. AnkiDroid query
if 'com.ichi2.anki' not in s:
    s = s.replace('<application', '<queries>\n        <package android:name="com.ichi2.anki" />\n    </queries>\n\n    <application', 1)
    changed.append('AnkiDroid query')

# 2. Live Updates permission
if 'POST_PROMOTED_NOTIFICATIONS' not in s:
    s = s.replace('<application', '<!-- Fuwa Focus: lets the lock-screen timer show as a status-bar chip on Android 16 (LiveTimer.kt). -->\n    <uses-permission android:name="android.permission.POST_PROMOTED_NOTIFICATIONS" />\n\n    <application', 1)
    changed.append('promoted notifications permission')

# 1. Icon aliases
if 'Icon_usual' not in s:
    m = re.search(r'<activity\b[^>]*android:name="\.MainActivity"[^>]*>(.*?)</activity>', s, re.S)
    assert m, 'MainActivity not found'
    body = m.group(1)
    f = re.search(r'\s*<intent-filter>(?:(?!</intent-filter>).)*android\.intent\.category\.LAUNCHER(?:(?!</intent-filter>).)*</intent-filter>', body, re.S)
    assert f, 'launcher intent-filter not found'
    launcher = f.group(0).strip()
    new_body = body.replace(f.group(0), '\n            <!-- Fuwa Focus: the launcher entries are the .Icon_* aliases below (IconSwitcher.kt). -->', 1)
    s = s[: m.start(1)] + new_body + s[m.end(1):]
    end = s.index('</activity>', m.start()) + len('</activity>')
    ids = [f'{c}_{f2}' for c in ('default', 'aoi', 'mochi') for f2 in ('open', 'calm', 'joy', 'oh')]
    indent = '\n        '
    aliases = [
        '',
        '<!-- Fuwa Focus: app icons to pick from (Settings → App icon, IconSwitcher.kt). Exactly one is enabled. -->',
        f'<activity-alias android:name=".Icon_usual" android:targetActivity=".MainActivity" android:enabled="true" android:exported="true" android:icon="@mipmap/ic_launcher">{indent}    {launcher}{indent}</activity-alias>',
    ]
    plain = re.sub(r'\s*<category android:name="android.intent.category.LEANBACK_LAUNCHER"\s*/>', '', launcher)
    plain = re.sub(r'\s*<!--[^>]*-->', '', plain)
    for i in ids:
        aliases.append(f'<activity-alias android:name=".Icon_{i}" android:targetActivity=".MainActivity" android:enabled="false" android:exported="true" android:icon="@mipmap/fuwa_icon_{i}" android:roundIcon="@mipmap/fuwa_icon_{i}">{indent}    {plain}{indent}</activity-alias>')
    s = s[:end] + indent.join(aliases) + s[end:]
    changed.append('13 icon aliases')

# 4. Pairing links
if 'android:scheme="fuwafocus"' not in s:
    m = re.search(r'<activity\b[^>]*android:name="\.MainActivity"[^>]*>', s)
    assert m, 'MainActivity not found'
    end = s.index('</activity>', m.end())
    link = '''    <!-- Fuwa Focus: the PC's pairing QR code is a fuwafocus://pair link; the camera opens it here (PairLinks.kt). -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="fuwafocus" android:host="pair" />
            </intent-filter>
        '''
    s = s[:end] + link + s[end:]
    changed.append('pairing link')

# 5. fuwa-focus://start — single source is plugins.deep-link in tauri.conf.json
_START = re.compile(
    r'(?:\s*<!--[^\n>]*fuwa-focus://start[^\n>]*-->\s*)?'
    r'<intent-filter>\s*'
    r'<action android:name="android.intent.action.VIEW"\s*/>\s*'
    r'<category android:name="android.intent.category.DEFAULT"\s*/>\s*'
    r'<category android:name="android.intent.category.BROWSABLE"\s*/>\s*'
    r'<data android:scheme="fuwa-focus"\s+android:host="start"\s*/>\s*'
    r'</intent-filter>',
    re.S,
)
start_hits = list(_START.finditer(s))
if len(start_hits) > 1:
    for m in reversed(start_hits[1:]):
        s = s[: m.start()] + s[m.end() :]
    changed.append('deduped fuwa-focus://start')

open(p, 'w', encoding='utf-8').write(s)
print('changed: ' + (', '.join(changed) if changed else 'nothing (already done)'))
