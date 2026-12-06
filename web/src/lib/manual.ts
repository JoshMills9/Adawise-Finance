// In-app user manual content. Plain English for everyday savers in Ghana.
// Kept as structured data (not JSX) so it can be edited without touching layout.
// Screens/Manual.tsx renders it. Sections are addressable by `id` for deep-linking.
//
// Wording is reused verbatim from what users already see on screen — AdawiseTerms,
// partnerGuide, EmergencyPocket "How it works" and CircleDetail "Circle rules" — so the
// manual matches the app. It describes CURRENT behaviour; the demo payment step and the
// locked-goal part of an emergency withdrawal are marked plainly where they occur.

/** A link from one block to another manual section (by id). */
export type SectionLink = { to: string; label: string }

export type ManualBlock =
  | { kind: 'p'; text: string; link?: SectionLink }
  | { kind: 'subhead'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'steps'; items: string[] }
  | { kind: 'note'; text: string }
  | { kind: 'warning'; text: string; link?: SectionLink }
  | { kind: 'glossary'; items: { term: string; def: string }[] }

export type ManualSection = { id: string; title: string; blocks: ManualBlock[] }

export const MANUAL: ManualSection[] = [
  {
    id: 'welcome',
    title: 'Welcome to Adawise',
    blocks: [
      { kind: 'p', text: 'Adawise helps you save towards a goal, keep your money safe until you need it, and stay motivated with people you trust.' },
      { kind: 'p', text: 'Set savings goals, save with people you trust and earn interest every time you hit a milestone.' },
      {
        kind: 'list',
        items: [
          'Goals — save towards something, your way.',
          'WiseCircles — save together with friends and family.',
          'An emergency pocket — a little put aside for when life happens.',
          'Accountability partners — people who cheer you on.',
        ],
      },
      { kind: 'note', text: 'Your Adawise savings are linked to your MoMo number.' },
      { kind: 'subhead', text: 'Words we use' },
      {
        kind: 'glossary',
        items: [
          { term: 'WiseCircle', def: 'A group of people saving together, each towards their own goal.' },
          { term: 'WiseBadges', def: 'Rewards you earn for keeping a goal going — at 3, 6, 9 and 12 months.' },
          { term: 'Save Me', def: "A way to ask an accountability partner to help cover a saving you can't make. It's support, not a loan." },
          { term: 'Safety slice', def: 'A small part of each payment, like 10%, that goes into your emergency pocket instead of your goal.' },
          { term: 'Emergency pocket', def: 'One shared fund for all your goals that you can use any time life happens.' },
          { term: 'Accountability partner', def: 'Someone you trust who follows your progress and can help through Save Me.' },
        ],
      },
    ],
  },
  {
    id: 'getting-started',
    title: 'Getting started',
    blocks: [
      { kind: 'p', text: 'The first time you open Adawise from MoMo, there are a few quick steps.' },
      {
        kind: 'steps',
        items: [
          'Read and agree to the Adawise Terms and Conditions, then tap Next.',
          'Sign in with your MoMo number and your name. Your Adawise savings are linked to your MoMo number.',
          'Set up your first goal (or a WiseCircle) and make a first saving. Adawise opens once your first saving is in.',
        ],
      },
      { kind: 'p', text: 'Adawise works best with a goal. Set yours up in under a minute.' },
      { kind: 'p', text: "If you started a goal before but never made its first saving, Adawise offers to finish that one rather than start again." },
      { kind: 'note', text: 'This version runs as a demo. Approving a payment updates your Adawise savings, but it does not move real money from MoMo yet.' },
    ],
  },
  {
    id: 'create-goal',
    title: 'Create a savings goal',
    blocks: [
      { kind: 'p', text: 'To start a goal, tap New goal (the first time, it is called Start saving). You can set it up in two ways:' },
      {
        kind: 'list',
        items: [
          'Chat — answer a few short questions, like a conversation.',
          'Use form — fill in the steps yourself. Tap Use form to switch, or Chat to switch back.',
        ],
      },
      { kind: 'p', text: 'Either way, you choose:' },
      {
        kind: 'list',
        items: [
          'A name and a target amount. Minimum GHS 10.',
          'A savings style: Flexible, Goal-locked or Time-locked.',
          'How long to save for and how often (daily, weekly or monthly). Adawise works out how much to put aside each time.',
          'Whether to put a safety slice of each payment into your emergency pocket.',
          'Up to 2 accountability partners. This is optional.',
          'A first saving to start the goal.',
        ],
      },
      {
        kind: 'warning',
        text: "Choose how strict your goal should be. You can't change this later.",
        link: { to: 'savings-styles', label: 'See how each savings style works' },
      },
    ],
  },
  {
    id: 'savings-styles',
    title: 'Savings styles',
    blocks: [
      { kind: 'p', text: 'Your savings style decides when you can take your money out. You choose it when you create a goal, and it cannot be changed afterwards.' },
      { kind: 'subhead', text: 'Flexible' },
      { kind: 'p', text: 'Save at your own pace without locking your money away.' },
      { kind: 'p', text: 'Flexible savings can be withdrawn to your MoMo wallet at any time.' },
      { kind: 'subhead', text: 'Goal-locked' },
      { kind: 'p', text: 'Stay committed. Your money stays locked until you hit your target.' },
      { kind: 'p', text: 'Goal-locked savings stay locked until you reach your target. You can keep adding money while you save.' },
      { kind: 'subhead', text: 'Time-locked' },
      { kind: 'p', text: 'Lock your savings for a set period. Keep adding money any time.' },
      { kind: 'p', text: 'Time-locked savings stay locked until the date you choose. You pick the length when you set up the goal: 3, 6, 9 or 12 months.' },
    ],
  },
  {
    id: 'adding-money',
    title: 'Adding money and your plan',
    blocks: [
      { kind: 'p', text: 'Open a goal and tap Add money to save towards it. Choose an amount, then approve the payment from your MoMo wallet.' },
      { kind: 'p', text: 'You can save automatically or by hand:' },
      {
        kind: 'list',
        items: [
          'Auto-save from MoMo moves your planned amount every saving day.',
          'Reminders give you a nudge before each saving day.',
          "You can turn both on or off any time from the goal's settings.",
        ],
      },
      { kind: 'p', text: 'Your plan shows how much to save each day, week or month to reach your goal on time. You can add extra whenever you like, up to your target.' },
      { kind: 'note', text: 'This version runs as a demo: approving a payment updates your goal, but it does not move real money from MoMo yet.' },
    ],
  },
  {
    id: 'withdrawing',
    title: 'Withdrawing your money',
    blocks: [
      { kind: 'p', text: 'Open a goal and tap Withdraw to send money to your MoMo wallet. When you can withdraw depends on your savings style:' },
      {
        kind: 'list',
        items: [
          'Flexible — any time.',
          'Goal-locked — once you reach your target.',
          'Time-locked — once your chosen date has passed.',
        ],
      },
      { kind: 'p', text: 'There are no fees or penalties for withdrawing your own money.' },
      { kind: 'subhead', text: 'Your withdrawal PIN' },
      { kind: 'p', text: "You'll use 4 digits to approve every withdrawal. It's separate from your MoMo PIN. You create it the first time you withdraw." },
      { kind: 'subhead', text: 'Closing a goal' },
      { kind: 'p', text: "When you close a goal, Adawise sends the money in it to your MoMo wallet, then closes it. Its plan and reminders stop. This can't be undone." },
      { kind: 'p', text: "You can't close a locked goal while it still has money in it." },
      { kind: 'note', text: 'This version runs as a demo: a withdrawal updates your Adawise savings, but it does not move real money to MoMo yet.' },
    ],
  },
  {
    id: 'emergencies',
    title: 'Emergencies and your pocket',
    blocks: [
      { kind: 'p', text: 'Your emergency pocket is one shared fund for all your goals, for when life happens.' },
      { kind: 'subhead', text: 'The safety slice' },
      { kind: 'p', text: 'Each goal can send a safety slice (5, 10, 15 or 20%) of every payment here. One payment, one schedule.' },
      { kind: 'p', text: 'The recommended slice is 10%. You can change it, or turn it off, for each goal.' },
      { kind: 'subhead', text: 'Your pocket limit' },
      { kind: 'p', text: 'One pocket for all your goals. It stops growing at your limit; after that, 100% goes to your goals.' },
      { kind: 'p', text: 'The limit starts at GHS 500. You can change it, from GHS 10 up to GHS 10,000.' },
      { kind: 'subhead', text: 'Taking money out' },
      { kind: 'p', text: 'If life happens, the pocket pays first, instantly. Your goals stay whole.' },
      { kind: 'p', text: "Tap Withdraw from pocket to send money from your pocket to MoMo. You'll confirm with your withdrawal PIN." },
      { kind: 'subhead', text: 'When your goal is locked' },
      { kind: 'p', text: 'We will use your emergency pocket first, so your goal stays as whole as possible.' },
      { kind: 'p', text: 'If you still need more, you can declare an emergency on the goal. The money from the goal waits 24 hours, a cooling-off, so you have time to be sure. You can cancel any time before then. This is the one emergency withdrawal for each goal.' },
      { kind: 'p', text: "A declared emergency pauses your saving streak: missed savings won't count against you, and your WiseBadges stay." },
      { kind: 'note', text: 'In this version, only the pocket part reaches your MoMo wallet. Taking money out of a locked goal is not available yet, so the goal keeps its money for now.' },
    ],
  },
  {
    id: 'partners-save-me',
    title: 'Accountability partners and Save Me',
    blocks: [
      { kind: 'subhead', text: 'Accountability partners' },
      { kind: 'p', text: 'Add up to 2 people you trust to keep you on track. They follow your progress, cheer you on, and can help through Save Me.' },
      { kind: 'p', text: 'Your partners never see how much you have saved. They only see your progress.' },
      { kind: 'p', text: "Invites go out by SMS with a link to join. You can send the invite again or cancel it if they haven't accepted, and you can remove a partner later." },
      { kind: 'subhead', text: 'How to choose a partner' },
      {
        kind: 'list',
        items: [
          "Who do you turn to when you're facing financial difficulties or need to borrow money?",
          'Who do you trust with your personal goals?',
          'Who encourages you and keeps you accountable?',
          'Who genuinely wants to see you succeed at your financial goals?',
        ],
      },
      { kind: 'p', text: 'Choose someone you trust and who will support you on your savings journey.' },
      { kind: 'subhead', text: 'Save Me' },
      { kind: 'p', text: 'Need money for something unexpected? Save Me lets a partner help you cover a contribution without breaking your goal.' },
      {
        kind: 'list',
        items: [
          'Save Me contributions are support, not loans. They are not paid back.',
          'You can receive up to 3 successful rescues per calendar year.',
          "A rescue covers a saving you can't make, up to your next contribution.",
          'Your partner approves the payment through MoMo and their Save Me PIN.',
          "Declined requests don't use up a Save Me.",
        ],
      },
      { kind: 'note', text: 'Your 3 rescues reset on 1 January.' },
    ],
  },
  {
    id: 'circles',
    title: 'Saving together: WiseCircles',
    blocks: [
      { kind: 'p', text: 'A WiseCircle is a group of people saving together, each towards their own goal.' },
      { kind: 'p', text: 'To start one, tap New circle. You set a name, a target for each member, how long to save for, how often, and whether members can see amounts.' },
      { kind: 'subhead', text: 'How a circle works' },
      {
        kind: 'list',
        items: [
          'Everyone saves towards their own target by the end date.',
          "Each person owns their savings. No one can touch anyone else's money.",
          'Members can see each other’s progress, which keeps the whole group motivated.',
          "You choose whether members see amounts, or only each other’s % progress.",
          'A circle can have up to 10 people, including you.',
        ],
      },
      { kind: 'subhead', text: 'Leaving a circle' },
      { kind: 'p', text: "If you leave a circle, your savings stay yours: they move into a personal goal with the circle's name. You'll stop seeing the others' progress, and you'd need a new invite to come back." },
    ],
  },
  {
    id: 'badges',
    title: 'WiseBadges and interest',
    blocks: [
      { kind: 'p', text: 'WiseBadges reward you for sticking with a goal. You earn a badge for keeping a goal going for 3, 6, 9 and 12 months.' },
      { kind: 'p', text: 'At 3, 6, 9 and 12 months, qualifying savings move into a fixed deposit and the interest is paid upfront.' },
      { kind: 'p', text: 'Interest rates may change. We will tell you when they do.' },
      { kind: 'note', text: 'See your WiseBadges any time from your Profile.' },
    ],
  },
  {
    id: 'profile',
    title: 'Your profile and help',
    blocks: [
      { kind: 'p', text: 'Your Profile shows your total saved, your WiseBadges, and how many goals and circles you have.' },
      { kind: 'p', text: 'From here you can:' },
      {
        kind: 'list',
        items: [
          'Open your emergency pocket.',
          'See your WiseBadges.',
          'Check how many Save Me rescues you have left this year.',
          'Open Help & Support.',
          'Tap Back to MoMo to leave Adawise. This signs you out of Adawise.',
        ],
      },
      { kind: 'subhead', text: 'Getting help' },
      { kind: 'p', text: 'For anything else, open Help & Support from your Profile to reach the Adawise team.' },
    ],
  },
  {
    id: 'problems',
    title: 'Common problems',
    blocks: [
      { kind: 'subhead', text: 'Withdrawals are paused' },
      { kind: 'p', text: 'Too many wrong PINs pauses withdrawals for a short while. This keeps your money safe if someone else is guessing your PIN. Try again a little later.' },
      { kind: 'subhead', text: "You can't close a goal" },
      { kind: 'p', text: "You can't close a locked goal while it still has money in it. Wait until it unlocks or reaches its target, or withdraw the money first." },
      { kind: 'subhead', text: "A partner hasn't joined yet" },
      { kind: 'p', text: 'Partners join from an SMS link. If someone has not accepted, open their invite to send it again or cancel it.' },
      { kind: 'subhead', text: 'Your pocket stopped filling up' },
      { kind: 'p', text: 'Your emergency pocket stops growing once it reaches your limit. After that, 100% of each payment goes to your goals. Raise your pocket limit if you want it to keep filling.' },
    ],
  },
]
