/**
 * The pages about the law: what the game stores, the terms of use, and how an account is deleted. They say in plain words
 * what the code does. Whoever changes one of the two changes the other as well, and the date in `facts.ts`.
 */
export const en = {
  page: {
    play: 'Play',
    contents: 'Contents',
    skip: 'Skip to the text',
    others: 'Other pages',
    guide: 'Player guide',
    asOf: 'As of {date}',
    history: 'Earlier versions of this page',
    /** Stands where only the owner of the game can write something. */
    gap: 'Not filled in yet',
  },
  owner: {
    title: 'Who is responsible',
    text: 'One person makes COLONYTE, runs its server and answers for both: whoever holds this account on GitHub.',
    account: 'GitHub account',
    name: 'Legal name',
    address: 'Postal address',
    email: 'E-mail address',
    contact: 'Contact',
    contactLink: 'Write on GitHub',
    contactNote: 'Everybody can read what you write there. Leave out anything private.',
  },

  privacy: {
    title: 'Privacy policy',
    description: 'What COLONYTE stores about its players, what for, how long, and how you can delete it.',
    intro:
      'In COLONYTE you live as a bee or a hornet, in a world that you share with other people. This page says what the game knows about you, what that is good for, how long it stays, and how you get rid of it.',
    short: [
      'You need no e-mail address, no password and no real name.',
      'There is no advertising, and your data is not for sale.',
      'You can switch the statistics off. Children are never counted.',
      'You can delete everything yourself, at once and for good.',
    ],
    storedTitle: 'What the server stores',
    stored: { what: 'What', purpose: 'What for', time: 'How long' },
    rows: [
      {
        name: 'Your account',
        what: 'The name you have chosen, your bee and your hornet with their place and condition, your points, lineage, abilities, look and notebook, the cards of your lives, your goals, the time you have played, your last visit, and who may invite you.',
        purpose: 'You find everything as you left it, on all your devices.',
        time: 'Until you delete the account. One without points goes after {accountDays} days without a visit.',
      },
      {
        name: 'Keys and codes',
        what: 'A key for every browser in which your account is open, and the codes for other devices. The server keeps only their fingerprints, which do not reveal the key.',
        purpose: 'They take the place of a password.',
        time: 'Until you sign a device out or delete the account. A code for another device ends after ten minutes.',
      },
      {
        name: 'You and the others',
        what: 'Friends, players you have blocked, your party, your bonds with others and the stories you have played together, your family and its chronicle, and your place in the results of each week and year.',
        purpose: 'You find each other again.',
        time: 'Until you end it or delete the account.',
      },
      {
        name: 'Visits',
        what: 'When you came and went, your internet address (IP), your country and language, the kind of device and of browser or app, and what led you here, as far as your browser tells it: a page, an app, a campaign or the link of a friend.',
        purpose:
          'To find out who spoils the game for others, to protect the server, and to see how people learn of the game.',
        time: '{visitDays} days. How you found the game the first time stays with your account.',
      },
      {
        name: 'Chat',
        what: 'What you write, to whom, under which name and when. The owner of the game can read all of it, also what you write to your party and your family.',
        purpose: 'The others can read it, and nobody has to put up with insults.',
        time: 'The last {chatMessages} messages, for {chatHours} hours at most. They are never written to a disk.',
      },
      {
        name: 'Reports',
        what: 'The message or the name that somebody has reported, whose it is, who has reported it, and what was decided.',
        purpose: 'The owner looks at reports, within {reportHours} hours if possible.',
        time: 'Until the report is settled, and {reportDays} days longer. A name that was taken away stays noted in the account, so that it does not come back.',
      },
      {
        name: 'Your age group',
        what: 'Before your first message you say in which year you were born. Only the group is sent and stored, for example “16 or 17”, with the day of your answer.',
        purpose: 'The law allows the chat only from a certain age.',
        time: 'As long as the account.',
      },
      {
        name: 'Bans and mutes',
        what: 'The account, its name, the reason and the end. For the ban of a network a code is made from the address, and the address itself is not stored. Of a mute in the chat only the end is stored.',
        purpose: 'Whoever spoils the game stays out.',
        time: 'Until the ban or the mute ends.',
      },
      {
        name: 'The last day',
        what: 'A list of what has just happened: who has come, left, died or been reported, with the address and the kind of device.',
        purpose: 'The owner sees when something goes wrong.',
        time: '{journalHours} hours. It is never written to a disk.',
      },
      {
        name: 'Copies',
        what: 'A copy of the whole database, every {backupHours} hours.',
        purpose: 'A mistake or a broken file does not cost everybody their progress.',
        time: '{backupDays} days. Deleted accounts do not come back from it.',
      },
    ],
    othersTitle: 'What others see',
    others: [
      'Whoever plays sees your name, your bee and where it is, your look and the level of your lineage. The honey league shows the name, the points and the level of the {board} best to everybody who opens the page. Your friends and your family also see when you are in the game, and the chronicle of the family tells them what you have reached.',
      'Choose a name that does not say who you are.',
    ],
    browserTitle: 'What stays in your browser',
    browser: [
      'The keys of your accounts, your name and your settings. By them the game knows you.',
      'One cookie, {cookie}. It is a second copy of the keys that only the server can read. When the browser empties its storage, it brings your bee back. It ends {cookieDays} days after your last visit.',
      'While the statistics are on: a random number for PostHog, and the cookies of Google, whose names begin with _ga. When you switch the statistics off, both are deleted.',
    ],
    statisticsTitle: 'Statistics',
    statistics: [
      'Google Analytics and PostHog count how the game is used. This is on from the beginning, and one press ends it: on the start page, or later in the settings under “Account”.',
      'What is counted are steps of the game, such as the first flight, a finished task or the end of a life, the time in the game, how smoothly the picture runs, and errors. With them go the kind of device, of browser or app and of screen, the language, the page that led you here, and your internet address, from which the two services work out the country.',
      'Your name, your account and your messages are never sent. The functions for advertising are switched off. PostHog works in the United States, and Google in other countries as well.',
    ],
    statisticsLinks: { google: 'How Google uses the data', posthog: 'How PostHog uses the data' },
    partnersTitle: 'Who else is involved',
    partners: [
      'Cloudflare: every connection to the game goes through its network, which protects the server. It sees your internet address.',
      'A hosting company: the server of the game stands in one of its data centres in Germany.',
      'Google and PostHog: only for the statistics.',
      'GitHub: when you write there.',
      'Nobody else gets anything, unless the law demands it.',
    ],
    ageTitle: 'Children and age',
    age: [
      'The chat is open from the age of {age}. In countries where people decide about their own data only later, or where a parent has to agree, it opens later:',
      'Whoever is younger plays without the chat. Then the addresses of the visits are deleted as well, and nothing is counted.',
      'For small children there is the profile of a child, which plays beside a grown-up: without chat, invitations, league and statistics, with a name from a list, and with visits that are stored without an address. A grown-up can delete it in the settings.',
    ],
    ageFrom: 'From {n}',
    rightsTitle: 'Your rights',
    rights: [
      'You can change your name on the start page, switch the statistics off in the settings, and delete your account with everything that belongs to it, in the settings or on the page “Delete account”.',
      'Laws such as the GDPR in the European Union and the KVKK in Türkiye also give you the right to ask what is stored about you, to get a copy of it, to have mistakes corrected, to object, and to complain to the data protection authority of your country.',
      'Use the contact above for that. Say what your bee is called and when you played last. An account knows no e-mail address, so you will be asked for something that shows that it is yours.',
    ],
    changesTitle: 'Changes',
    changes: 'When the game begins to store something else, this page changes with it and gets a new date.',
  },

  terms: {
    title: 'Terms of use',
    description:
      'The rules of COLONYTE: who can play, how to treat others, what happens to whoever breaks the rules, and what the game does not promise.',
    intro: 'These rules are for everybody who plays COLONYTE. Whoever plays agrees to them.',
    short: [
      'In the browser the game is free, without advertising and without purchases.',
      'Be kind, in the chat and with your name.',
      'Play yourself, and play fair.',
      'The game can change, break or end.',
    ],
    whoTitle: 'Who can play',
    who: [
      'The game is made for people from the age of {age}. Younger children play beside a grown-up, with the profile of a child.',
      'In some countries the chat opens later. The privacy policy lists them.',
    ],
    accountTitle: 'Your account',
    account: [
      'An account begins with your first life. The key in your browser opens it, and nobody asks for an address or a password.',
      'Get a code in the pause menu under “Other devices” and write it down. Without a key and without a code nobody can bring an account back.',
      'Keep the code to yourself: whoever has it has your account.',
    ],
    rulesTitle: 'How we treat each other',
    rules: 'These are the rules of the chat. They also apply to the names of players and families.',
    fairTitle: 'Playing fair',
    fair: [
      'Play yourself. Programs that play for you, and connections without a player, are not allowed.',
      'Do not use mistakes of the game to your advantage. Report them.',
      'Do not attack or overload the game, and leave the accounts of others alone.',
    ],
    otherwiseTitle: 'When somebody breaks the rules',
    otherwise: [
      'The owner can delete messages, take a name away, mute somebody in the chat, and ban an account or a network, for a time or for good.',
      'The game also acts by itself: it covers swear words, mutes whoever is reported by several players, and shuts out connections that flood it.',
      'You think that it was a mistake? Write to the contact above.',
    ],
    ownTitle: 'What you write',
    own: 'What you write stays yours. So that the others can read it, the game shows it to them and keeps it for as long as the privacy policy says.',
    gameTitle: 'What belongs to the game',
    game: 'The game belongs to its owner, with its name, pictures, sounds and code. Everybody can read the source code, but it is not open source: the license says what you may do with it.',
    license: 'The license',
    promiseTitle: 'No guarantee',
    promise: [
      'You get the game as it is. It can have mistakes, be away for a while, change or end, and progress can be lost.',
      'The owner is liable for damage only as far as the law demands it. Rights that the law gives you, and that nobody can take away, stay as they are.',
    ],
    endTitle: 'When you want to stop',
    end: 'You can stop at any time and delete your account.',
    changesTitle: 'Changes',
    changes: 'When a rule changes, this page gets a new date. What stands here applies.',
  },

  erase: {
    title: 'Delete account',
    description: 'How you delete your COLONYTE account and everything that belongs to it, on this page or in the game.',
    intro:
      'Your COLONYTE account is deleted with everything that belongs to it: at once, on every device, and for good. Nobody can bring it back.',
    hereTitle: 'Delete it here',
    open: 'These accounts are open in this browser:',
    none: 'No account is open in this browser. With a code you can delete one all the same.',
    about: 'Level {level} · Life {life}',
    child: 'This is the profile of a child. A grown-up deletes it in the game.',
    now: 'Delete for good',
    sure: 'Really delete?',
    code: 'Code of an account from another device',
    codeNote:
      'You see it there in the pause menu under “Other devices”. The code that you have written down works as well.',
    find: 'Find the account',
    done: 'The account of {name} is deleted.',
    wrong: 'This code is wrong, used or too old.',
    many: 'These were too many attempts. Wait a few minutes.',
    offline: 'The server does not answer. Try again in a moment.',
    noScript: 'This needs JavaScript. You can also delete the account in the game.',
    gameTitle: 'Delete it in the game',
    steps: [
      { title: 'Open the settings', text: 'With the gear on the start page or in the pause menu.' },
      { title: 'Choose “Account”', text: 'There you also find the codes for your other devices.' },
      { title: 'Press “Delete…”', text: 'The window says what goes. Then press “Delete for good” twice.' },
    ],
    goneTitle: 'What is deleted',
    keys: 'Your name and the keys of all your browsers',
    staysTitle: 'What stays for a while',
    stays: [
      {
        name: 'Copies of the database',
        text: '{backupDays} days. If one of them is ever needed, your account is deleted from it at once.',
      },
      {
        name: 'The number of the account',
        text: '{erasedDays} days, without a name, so that exactly this can happen.',
      },
      {
        name: 'The ban of a network',
        text: 'Until it ends, as a code without your name.',
      },
      {
        name: 'Statistics',
        text: 'They have never known your account. In this browser you end them in the settings.',
      },
    ],
    helpTitle: 'Neither works',
    help: 'Then use the contact below. Say what your bee is called and when you played last.',
  },
};
