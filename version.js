/* The one place the app version lives.
 * The page reads it, and the service worker imports it to name its cache.
 * Bump VERSION, and add a line to the newest release in RELEASES (or start a new release for the new version), every time you publish a change:
 * that is what tells installed copies a new version is ready.
 */
self.DRY_VERSION = '7.0.4';
/* What's new shows only the releases newer than the version a person last saw, newest first. */
self.DRY_RELEASES = [
  { v: '7.0.4', items: [
    'On iPhone, tilting your phone to move the scene is now your choice. Turn it on in Settings, under On screen.',
    'Easier with a keyboard or VoiceOver: you keep your place after each tap, the tour holds your focus, and the curve on Plan can be moved by swiping.',
    'Last night means the right hour, even on the weekend the clocks change.'
  ] },
  { v: '7.0.3', items: [
    'The night scene stays sharp and moving after you open a sheet or change tabs.',
    'Undo is there for removing a drink from a round, Finished drinking and favourites, and it keeps anything else you changed since.',
    'If a weight, a limit or a save doesn\'t go through, the app now says so. A small accidental zoom eases back by itself.',
    'Bigger buttons, clearer text in Light, and a tidier fit on small phones.'
  ] },
  { v: '7.0.2', items: [
    'Important fix: earlier drinks merged into a round that was still going could make the next night look clear far too early. That round now ends by itself, as it should.',
    'Last night logged as two or more rounds is now worked out as one night, so alcohol that is still on board always counts.',
    'A drink with an empty strength box is no longer added as 0%. The app asks you to check it first.'
  ] },
  { v: '7.0.1', items: [
    'Starting a new night now asks properly. You can save the night first, see if you still have alcohol on board, and undo it if you change your mind.',
    'Removing a round asks the same way, and has Undo too.'
  ] },
  { v: '7.0.0', items: [
    'A whole new Tonight. Your bottle and glass now stand on the still water of the pans, with baobabs and a family of elephants on the horizon. Watch the first pour.',
    'The sky keeps time with your night: the sun sets when you start, the moon comes up, and the sun rises when you are clear.',
    'How the night plays out is now a curve you can hold. Slide your finger along it to see your level at any moment.',
    'Plan, History and You each have their own view of the pans, with clearer buttons and charts throughout.'
  ] },
  { v: '6.1.21', items: [
    'Fixed: long drink names in your stash, the Open buttons and History now wrap onto a second line instead of being cut short with dots.'
  ] },
  { v: '6.1.20', items: [
    'Fixed: drink names on the Log earlier drinks cards, such as Heineken Silver, now wrap onto a second line instead of being cut short with dots.'
  ] },
  { v: '6.1.19', items: [
    'What\'s new is now short: just the latest changes since the last version you opened, never the whole history of the app.'
  ] },
  { v: '6.1.18', items: [
    'Fixed: sheets now close the way they look like they should. Pull the little handle (or the header) down to dismiss Settings, Help, the drink list and the rest, and the page behind no longer scrolls when you drag inside a sheet.'
  ] },
  { v: '6.1.17', items: [
    'Logging earlier drinks is simpler. The sheet now opens with no drinks chosen, so you pick exactly what you had with one tap each. Set when you started and stopped with quick chips, the arrows, or by tapping the time to type it. The ring is now a calm preview of your sober time, and the button waits until you have chosen a drink.'
  ] },
  { v: '6.1.16', items: [
    'In History, the Add beer to your stash button no longer sits right against the stash card above it.'
  ] },
  { v: '6.1.15', items: [
    'The tab bar is now a solid bar, so nothing on the page shows through it.'
  ] },
  { v: '6.1.14', items: [
    'On a computer, the page no longer shows through the gap under the Log a drink dock. A soft fade sits behind it instead.'
  ] },
  { v: '6.1.13', items: [
    'On a computer, Log a drink now stays pinned to the bottom of the window, with Water break and Earlier beside it, so it is always in reach. On short windows the top of Tonight is a little more compact to make room.'
  ] },
  { v: '6.1.12', items: [
    'On a computer, the tab bar now sits as a rail at the left edge instead of floating over the bottom of the page, so it no longer covers the Log a drink button.'
  ] },
  { v: '6.1.11', items: [
    'Fixed: on a computer or any wide window, the night hills no longer stretch across the whole screen. They keep the same size and shape as on a phone, and the tab bar now blurs what passes behind it so the buttons underneath do not show through.'
  ] },
  { v: '6.1.10', items: [
    'One beer no longer reads as impaired. When you are heading for less than 0.02%, the status now says Low level: alcohol on board. From 0.02% it says impaired as before, and it still never says Clear until you are at 0.000%.'
  ] },
  { v: '6.1.9', items: [
    'History catches up: nights you saved before the last two fixes are worked out again with the improved estimate, once, so their peaks and clear times match how the app works now.'
  ] },
  { v: '6.1.8', items: [
    'Eaten something? The estimate still lowers and delays your peak, but it no longer takes 10% off your drinks. How much food really removes varies a lot from person to person, so your clear time now leans to the safe side and never comes sooner because you ate.'
  ] },
  { v: '6.1.7', items: [
    'Fixed: a very long night is now followed all the way until you are clear. Before, the estimate stopped after 96 hours and could say Clear while you were still over the limit. If a night is ever more than the model can follow, it now says it can\'t estimate, and never shows a clear time it does not have.'
  ] },
  { v: '6.1.6', items: [
    'Fixed: a new round after an earlier, bigger one now shows when it will take you back over the limit, instead of saying you are under it. The Live Island and Text a friend tell the same story. Tapping minus on a round now always takes off exactly one drink, editing a round can no longer drag it over another one so nothing is counted twice, and the pacing hint updates the moment you add another of the same drink.'
  ] },
  { v: '6.1.5', items: [
    'Fixed: History no longer says Tonight, in progress after a night has cleared and been saved. The card now says in progress, still clearing, or not saved yet, and goes away once the night is over and saved.',
    'Messages such as Taken off your stash are now a neat one line pill with the Undo button beside it, instead of wrapping into three lines.'
  ] },
  { v: '6.1.4', items: [
    'Fixed: pressing - or + quickly no longer zooms the page. Every press counts, taps respond straight away, and pinch to zoom still works.'
  ] },
  { v: '6.1.3', items: [
    'Fixed: in the add to stash sheet the count no longer prints on top of the strength; the History chart names its limit above the bars; and messages now show above an open sheet instead of dimmed behind it.'
  ] },
  { v: '6.1.2', items: [
    'Fixed: a round with a long list of drinks no longer runs underneath the Adjust times button. The list wraps onto a second line instead.'
  ] },
  { v: '6.1.1', items: [
    'Under the hood: the page is now split into separate style and script files. Nothing changes in how it looks or works.'
  ] },
  { v: '6.1.0', items: [
    'Stash polish: a drink running low (two or fewer) is flagged, with Restock on Tonight and Buy more in History to refill it in two taps. Plan now shows what you have on hand.'
  ] },
  { v: '6.0.9', items: [
    'A calmer Tonight screen: one status pill, one card for your level, peak, time under the limit, session and blackout risk, and the night hills sit lower behind the drinks. The long note under the status is one line you can open, and it stays open when you are over the limit.'
  ] },
  { v: '6.0.8', items: [
    'Fixed: after you tap Finished drinking, the app no longer asks how many you opened since. Your stash stays, and a new drink starts a new night.',
    'Messages fade out again instead of vanishing, and phones without 3D now get a readable, shorter Tonight screen.'
  ] },
  { v: '6.0.7', items: [
    'A stash for more than one drink: 2 Corona and 4 Silver can sit side by side. The newest opens first, and you can open any of them from the stash card on Tonight.',
    'Bought more beer? Add it from History at any time. Tonight and History show the same numbers, and what you have left now stays after the night ends.'
  ] },
  { v: '6.0.6', items: [
    'Logging more than one at a time now always asks if you had them all at once or are opening one and saving the rest, not only at the start of the night. Saving more of the same drink adds to your stash.'
  ] },
  { v: '6.0.5', items: [
    'A little life in the night scene: the stars twinkle and the sun slowly breathes. It costs almost no battery and turns off with Reduce Motion.'
  ] },
  { v: '6.0.4', items: [
    'A short opening sequence: the sky fades in, your status and clear time rise into place, the bottle and glass are set down, and the buttons arrive last. It skips itself when Reduce Motion is on.'
  ] },
  { v: '6.0.3', items: [
    'Tonight now shows both buttons, Another and Log a drink, above the tab bar without scrolling. The risk chip is shorter and the countdown sits on one line.'
  ] },
  { v: '6.0.2', items: [
    'A livelier gauge: the ring springs to your level, a dot rides its end, and the over the limit zone is tinted. Your level and times glide and flip instead of jumping.',
    'The Round 1 label on the night scene no longer sits on top of the gauge.'
  ] },
  { v: '6.0.1', items: [
    'A shorter Tonight hero: your clear time, level, bottle, glass and the one tap button now fit on the first screen.',
    'Smoother on your phone: the night scene and the countdown do less work in the background.'
  ] },
  { v: '6.0.0', items: [
    'A new look: midnight navy and cream, with a floating bar to move between Tonight, Plan, History and You.',
    'Tonight now leads with a blood alcohol gauge, your risk level, session time and quick actions.',
    'A faster drink picker: category chips, compact cards and a one-tap add.'
  ] },
  { v: '6.0.1', items: [
    'History now shows totals, a peak chart and your nights grouped by month. Your Favourites live under You, ready to log in one tap.'
  ] },
  { v: '6.0.0', items: [
    'Smoother screens and sheets, a gentle fade when you switch Light and Dark, and a more readable Light theme.',
    'Status messages now appear at the top of the screen.'
  ] }
];
self.DRY_CHANGES = self.DRY_RELEASES.reduce((all, r) => all.concat(r.items), []);
