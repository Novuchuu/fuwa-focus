/**
 * "What's new", shown once on each device the first time the app opens after an update (WhatsNew.svelte).
 * Newest version first. Add an entry when a release has something people would want to know about; a release
 * without an entry shows nothing. Keep each to a title and one or two short sentences.
 */
export interface NewsItem {
  icon: string;
  title: string;
  text: string;
}

export const NEWS: { v: string; items: NewsItem[] }[] = [
  {
    v: '0.10.9',
    items: [
      {
        icon: '📶',
        title: 'Wi-Fi pairing',
        text: 'Try the QR code or six digits again. If your device stays hidden, enter its local address along with the code.'
      }
    ]
  },
  {
    v: '0.10.8',
    items: [
      { icon: '🛠️', title: 'Away folder and Google Drive', text: 'The away folder now writes to Google Drive on Android, and if it can’t, Sync shows the real reason.' },
    ]
  },
  {
    v: '0.10.7',
    items: [
      { icon: '🛠️', title: 'Away folder crash fixed', text: 'On Android, a problem with the away folder could close the app shortly after opening. It stays open now.' },
    ]
  },
  {
    v: '0.10.6',
    items: [
      { icon: '☁️', title: 'Away folder syncs', text: 'The away folder now writes after every save and every few minutes. Pick your Drive Fuwa folder once and each app uses its own subfolder. Both devices need the same key code.' },
    ]
  },
  {
    v: '0.10.5',
    items: [
      { icon: '☁️', title: 'Away folder', text: 'Optional: sync through a folder you pick, like Google Drive. Everything is encrypted before it leaves your device. Use the key code to add a new device.' },
    ]
  },
  {
    v: '0.10.4',
    items: [
      { icon: '🏠', title: 'Fuwa Hub', text: 'Fuwa Hub on your PC can start a session and see today. It stays on your devices.' },
      { icon: '⏰', title: 'On time', text: 'Timers and reminders use exact alarms on Android, with a fallback.' }
    ]
  },
  {
    v: '0.10.3',
    items: [
      { icon: '🔗', title: 'Pairing finds the right address', text: 'On a computer with Docker or virtual machines, the pairing code now uses your real home network address, so your phone can connect and sync.' }
    ]
  },
  {
    v: '0.10.2',
    items: [
      { icon: '🤫', title: 'Background sync stays open', text: 'On Android, turning on background sync no longer closes the app. If something blocks it, you see a short note and sync stays off.' },
      { icon: '↓', title: 'Smarter update notices', text: 'Version banners only compare other Fuwa Focus devices, not every Fuwa app on your network.' },
      { icon: '🔗', title: 'One entry per device', text: 'The Sync page no longer lists the same paired phone twice after you pair again.' }
    ]
  },
  {
    v: '0.10.1',
    items: [
      { icon: '✿', title: 'Petals from focus', text: 'Petals come only from minutes you focus. The petals you already have stay.' },
      { icon: '📅', title: 'Day by day', text: 'Looking back shows each habit and each program, one day at a time.' },
      { icon: '→', title: 'Open on a task', text: 'A link can open Focus with the task name already filled in.' },
      { icon: '♪', title: 'Music on your phone', text: 'The music strip can show what\'s playing. It explains notification access first, and the song title stays on the phone.' },
      { icon: '▣', title: 'Apps during focus', text: 'On Android you can record which app was in front during a focus session. Usage access is optional, and you can say no.' },
      { icon: '↓', title: 'A checked update', text: 'An installer from a paired phone or from GitHub opens only after its signature checks out. You choose when to install it.' },
      { icon: '🔄', title: 'Several devices, one result', text: 'A habit renamed on one device and recolored on another both stick. Minutes, ticks and petals still add up. A device on 0.7.1 needs this update before it can sync.' },
      { icon: '🤫', title: 'Quiet sync', text: 'Background sync and the away-from-home folder stay off until you turn them on. On Windows a small helper can sync while Focus is closed. No notification.' },
      { icon: '📍', title: 'Only places you trust', text: 'You can type a hotspot or a USB address. A public address is refused, and a lost device is not introduced again.' },
      { icon: '🧪', title: 'A local helper for other apps', text: 'On the computer, Settings can turn on a local MCP server. It listens only on this computer, and it stays off until you ask.' }
    ]
  },
  {
    v: '0.10.0',
    items: [
      { icon: '🔄', title: 'Several devices, one result', text: 'A habit renamed on one device and recolored on another both stick. Minutes, ticks and petals still add up. A device on 0.9.0 needs this update before it can sync.' },
      { icon: '🤫', title: 'Quiet sync', text: 'Paired devices sync when they can see each other. Background sync and the away-from-home folder stay off until you turn them on. No notification.' },
      { icon: '🧪', title: 'A local helper for AI apps', text: 'On the computer, Settings can turn on a local MCP server. It listens only on this computer, and it stays off until you ask.' }
    ]
  },
  {
    v: '0.9.0',
    items: [
      { icon: '↓', title: 'Updates on Windows', text: 'Settings can look for a signed update from this app\'s GitHub releases. It stays off until you turn it on, and it only checks when you ask.' },
      { icon: '♪', title: 'Music on your phone', text: 'The music strip can show what\'s playing. It explains notification access first, and the song title stays on the phone.' },
      { icon: '▣', title: 'Apps during focus', text: 'On Android you can record which app was in front during a focus session. Usage access is optional, and you can say no.' }
    ]
  },
  {
    v: '0.8.0',
    items: [
      { icon: '✿', title: 'Petals from focus', text: 'Petals come only from minutes you focus. The petals you already have stay.' },
      { icon: '📅', title: 'Day by day', text: 'Looking back shows each habit and each program, one day at a time.' },
      { icon: '→', title: 'Open on a task', text: 'Fuwa Plan can open Focus with the task name already filled in.' }
    ]
  },
  {
    v: '0.7.1',
    items: [
      { icon: '🩹', title: 'Opens again', text: 'Fuwa Focus no longer closes the moment it launches on Android.' }
    ]
  },
  {
    v: '0.7.0',
    items: [
      { icon: '🌙', title: 'Midnight', text: 'Start, Today and Week move on at midnight without opening the app.' },
      { icon: '🎲', title: 'A random note', text: 'The home screen can show a note from your notebooks, a different one each day.' },
      { icon: '🔄', title: 'Sync format 4', text: 'The sync format is 4, the same as 0.6.0, so a paired device on 0.6.0 can keep syncing.' },
      { icon: '💾', title: 'Shared saving', text: 'Saving and syncing now use the same shared code as the other Fuwa apps.' }
    ]
  },
  {
    v: '0.6.0',
    items: [
      { icon: '○', title: 'Tasks', text: 'For things you finish once, like Lab 4. Add them in Habits, and pick one on the Timer.' },
      { icon: '🔄', title: 'Update your other devices', text: 'Tasks changed how syncing works. Update Fuwa Focus on your phone and PC so they keep syncing.' },
      { icon: '🌸', title: 'Personalize', text: 'Themes, companions and sounds are in Settings › Personalize now.' }
    ]
  },
  {
    v: '0.5.0',
    items: [
      { icon: '📱', title: 'Phone to phone', text: 'Two phones can pair and sync now: Settings → Sync → Show a code.' },
      { icon: '🔄', title: 'See what synced', text: 'A card drops down from the top when a sync brings something.' },
      { icon: '🖼', title: 'Paste pictures', text: 'Paste a photo straight into a note.' },
      { icon: '🩹', title: 'Notes come back', text: "If the app closes while you're writing, your note is still there when you return." }
    ]
  },
  {
    v: '0.4.1',
    items: [
      { icon: '📅', title: 'Three new Timer looks', text: 'A flip calendar, a bookmark ribbon and a round window. See them all in Settings → Timer look.' },
      { icon: '↕', title: 'Rearrange', text: 'Hold a habit or notebook and slide it where you want it, or tap Rearrange and drag the ≡ handles.' },
      { icon: '💌', title: 'Shared with you', text: 'Companions and sounds from friends now open in one place, at the bottom of the Garden.' },
      { icon: '🤫', title: 'Quiet companions', text: 'Your own companions can say as many lines as you like, and stay quiet where you leave them blank.' }
    ]
  },
  {
    v: '0.4.0',
    items: [
      { icon: '🏷', title: 'A fresh Timer', text: 'A paper slip with a little 集中 stamp, and a strip that fills as you go. Miss the flowers? Settings → Timer look.' },
      { icon: '↕', title: 'Move things around', text: 'Hold a habit or notebook until its menu pops up, then slide it where you want it. Or tap Rearrange.' },
      { icon: '👆', title: 'Holding works on phones', text: 'A hold opens the menu now, even with a wobbly thumb.' },
      { icon: '📱', title: 'The right device', text: 'The update banner names the device that needs updating, and the phone can update straight from the PC.' },
      { icon: '🔔', title: 'Updates, everywhere', text: 'Each of your devices tells you when another one has a newer version.' },
      { icon: '🔗', title: 'Merging for everyone', text: 'Moving and merging notebooks is out of Experimental now.' },
      { icon: '🟩', title: 'Tidy squares', text: 'The Grid view no longer cuts off its top row.' }
    ]
  },
  {
    v: '0.3.0',
    items: [
      { icon: '🔗', title: 'Merge habits', text: 'Two habits that are really one, like Study and School? Merge them and keep every day, minute and note.' },
      { icon: '👆', title: 'Hold for more', text: 'Press and hold a habit, notebook or note for its menu. Hold and drag to change the order.' },
      { icon: '↩', title: 'Back works', text: "Your phone's back gesture closes menus and goes back a step." },
      { icon: '🌙', title: 'Late nights count right', text: 'A session past midnight is split between both days.' }
    ]
  },
  {
    v: '0.2.0',
    items: [
      { icon: '🔄', title: 'Sync knows its versions', text: "If one device is behind, it says which to update. Your phone can get the update from your PC over Wi-Fi." },
      { icon: '📓', title: 'Hide a notebook', text: "⋯ in a notebook's corner → Hide from the shelf. It still opens, and still gets your notes." },
      { icon: '🍅', title: 'Pomodoro dots', text: 'Four dots under the clock show where you are in the round.' },
      { icon: '↑', title: 'Count up on the Timer', text: 'Flowtime moved here: tap ↑ Count up, and press Finish when your focus fades.' },
      { icon: '🌙', title: 'Dark mode in Settings', text: 'Right at the top now. More themes are in the Garden.' },
      { icon: '🎞', title: 'Videos in backups', text: 'Tick "Include videos from notes" when you make a backup.' }
    ]
  }
];

/** The newest version that has notes. */
export const NEWS_VERSION = NEWS[0].v;
